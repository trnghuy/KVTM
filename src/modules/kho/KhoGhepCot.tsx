"use client";

import { useMemo, useState } from "react";
import { IconLoader2, IconSparkles } from "@tabler/icons-react";
import { NHAP_COT, NhapCot, NhapMap, NhapSheet, cotChu, doanDongTieuDe } from "./khoNhapExcel";
import { BTN_LINE, BTN_MAIN } from "./KhoWebUi";

// Ghép cột tay cho file chứng từ (6/11/2026, thay bảng chọn cũ khó dùng): bảng xem trước ~10 dòng của file như Excel, các thẻ
// trường (Mã SAP, Số lượng…) kéo thả lên cột, hoặc chọn trường ngay ở đầu cột (điện thoại / khi kéo khó). Cột đã ghép tô xanh.
// AI (Cloudflare Workers AI) đề xuất cách ghép khi máy tự dò không ra / bấm "Nhờ AI ghép" — chỉ là đề xuất, sửa xong mới bấm Dùng.
export type AiDeXuat = { map: NhapMap; soChungTu: string; ngay: string; nccTen: string };
const SO_DONG = 10;
const txt = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const TEN: Record<NhapCot, string> = Object.fromEntries(NHAP_COT.map(([k, t]) => [k, t])) as Record<NhapCot, string>;

export function GhepCot({
  sheet,
  map,
  deXuat,
  ai,
  onApply,
}: {
  sheet: NhapSheet;
  map: NhapMap | null;
  deXuat?: AiDeXuat | null;
  ai?: { dang: boolean; loi: string | null; onGoi: () => void };
  onApply: (m: NhapMap) => void;
}) {
  const { aoa } = sheet;
  const goc = deXuat?.map ?? map;
  // Bảng không có dòng tiêu đề (header -1) → bắt đầu từ dòng 1.
  const [header, setHeader] = useState(Math.max(0, goc?.header ?? doanDongTieuDe(aoa)));
  const [cols, setCols] = useState<Partial<Record<NhapCot, number>>>(goc?.cols ?? {});
  const [cam, setCam] = useState<NhapCot | null>(null);
  const [keo, setKeo] = useState<number | null>(null);
  const dongChon = useMemo(
    () =>
      aoa
        .slice(0, 60)
        .map((r, i) => ({ i, o: (r || []).map(txt).filter(Boolean) }))
        .filter((r) => r.o.length >= 2),
    [aoa]
  );
  const dongXem = useMemo(() => {
    const out: number[] = [];
    for (let r = header + 1; r < aoa.length && out.length < SO_DONG; r++) if ((aoa[r] || []).some((v) => txt(v))) out.push(r);
    return out;
  }, [aoa, header]);
  // Cột có chữ ở dòng tiêu đề hoặc ở các dòng xem trước (bỏ cột trống hẳn).
  const cotDs = useMemo(() => {
    const n = Math.max(0, ...[header, ...dongXem].map((r) => (aoa[r] || []).length));
    return Array.from({ length: n }, (_, c) => c).filter((c) => [header, ...dongXem].some((r) => txt(aoa[r]?.[c])));
  }, [aoa, header, dongXem]);
  const truongCua = (c: number) => (Object.entries(cols) as [NhapCot, number][]).find(([, v]) => v === c)?.[0];
  // 1 trường 1 cột, 1 cột 1 trường.
  const gan = (k: NhapCot | "", c: number) =>
    setCols((x) => {
      const n: Partial<Record<NhapCot, number>> = {};
      for (const [kk, v] of Object.entries(x) as [NhapCot, number][]) if (v !== c && kk !== k) n[kk] = v;
      if (k) n[k] = c;
      return n;
    });
  const ok = cols.ma !== undefined && cols.sl !== undefined;
  const thieu = NHAP_COT.filter(([k, , b]) => b && cols[k] === undefined).map(([, t]) => t);
  const docAi = deXuat
    ? [deXuat.soChungTu && `invoice ${deXuat.soChungTu}`, deXuat.ngay && `ngày ${deXuat.ngay.split("-").reverse().map(Number).join(".")}`, deXuat.nccTen && `NCU ${deXuat.nccTen}`]
        .filter(Boolean)
        .join(", ")
    : "";

  return (
    <section className="rounded-xl border border-[#D5DDD8] bg-[#F7FAF8] p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto min-w-0">
          <h3 className="text-[15px] font-bold">Ghép cột</h3>
          <p className="mt-0.5 text-[13.5px] text-[#5B6660]">
            Kéo thẻ thả lên cột của file, hoặc chọn ở ô đầu cột. Bắt buộc Mã SAP và Số lượng. Cách ghép được nhớ cho các file cùng mẫu.
          </p>
        </div>
        {ai && (
          <button type="button" onClick={ai.onGoi} disabled={ai.dang} className={`${BTN_LINE} min-h-10`}>
            {ai.dang ? <IconLoader2 size={18} className="animate-spin" /> : <IconSparkles size={18} />} {ai.dang ? "AI đang đọc file" : "Nhờ AI ghép"}
          </button>
        )}
      </div>
      {ai?.loi && <p className="mt-2 rounded-lg bg-[#FFF5EC] px-3 py-2 text-[13.5px] text-[#9A3412]">{ai.loi}</p>}
      {deXuat && (
        <p className="mt-2 rounded-lg bg-[#EEF4FB] px-3 py-2 text-[13.5px] text-[#1F3F66]">
          AI đề xuất cách ghép bên dưới{docAi ? `, đọc được ${docAi} (điền vào ô còn trống khi bấm Dùng)` : ""}. Kiểm tra từng cột, sửa nếu sai rồi bấm Dùng cách ghép
          này.
        </p>
      )}

      <label className="mt-3 flex flex-wrap items-center gap-2 text-[14px]">
        <span className="w-32 font-semibold">Dòng tiêu đề</span>
        <select value={header} onChange={(e) => setHeader(Number(e.target.value))} className="min-h-10 min-w-0 flex-1 rounded-xl border border-[#D5DDD8] bg-white px-3 text-[14px] focus:border-[#0B6B3A] focus:outline-none">
          {dongChon.map((r) => (
            <option key={r.i} value={r.i}>
              Dòng {r.i + 1}: {r.o.join(" | ").slice(0, 110)}
            </option>
          ))}
        </select>
      </label>

      <div className="mt-3 flex flex-wrap gap-2" aria-label="Các trường cần ghép">
        {NHAP_COT.map(([k, t, batBuoc]) => {
          const c = cols[k];
          return (
            <button
              key={k}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData("text/plain", k);
                e.dataTransfer.effectAllowed = "move";
                setCam(k);
              }}
              onDragEnd={() => setKeo(null)}
              onClick={() => setCam((x) => (x === k ? null : k))}
              aria-pressed={cam === k}
              title={c !== undefined ? `Đang ở cột ${cotChu(c)} — bấm rồi bấm cột khác để đổi` : "Kéo lên cột, hoặc bấm rồi bấm vào cột"}
              className={`flex min-h-9 cursor-grab items-center gap-1.5 rounded-full border px-3 text-[13.5px] font-semibold active:cursor-grabbing ${
                cam === k
                  ? "border-[#0B6B3A] bg-[#0B6B3A] text-white"
                  : c !== undefined
                    ? "border-[#9CCBAE] bg-[#E6F3EB] text-[#0B5B32]"
                    : batBuoc
                      ? "border-[#E8A27A] bg-white text-[#9A3412]"
                      : "border-[#D5DDD8] bg-white text-[#3F4A44]"
              }`}
            >
              {t}
              {batBuoc && <span aria-hidden>*</span>}
              <span className={`text-[12px] font-normal ${cam === k ? "text-white/85" : "text-[#5B6660]"}`}>{c !== undefined ? `cột ${cotChu(c)}` : "chưa ghép"}</span>
            </button>
          );
        })}
      </div>
      {cam && <p className="mt-2 text-[13px] text-[#0B5B32]">Bấm vào cột của file để đặt “{TEN[cam]}”.</p>}

      <div className="mt-3 max-h-[52vh] overflow-auto rounded-lg border border-[#D5DDD8] bg-white">
        <table className="w-max min-w-full border-collapse text-[13px]">
          <thead className="sticky top-0 z-[1]">
            <tr>
              <th className="sticky left-0 z-[2] w-10 border-b border-r border-[#E3E8E5] bg-[#F3F5F4] px-2 py-1.5 text-right font-semibold text-[#7A857F]" />
              {cotDs.map((c) => {
                const k = truongCua(c);
                return (
                  <th
                    key={c}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setKeo(c);
                    }}
                    onDragLeave={() => setKeo((x) => (x === c ? null : x))}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.getData("text/plain") as NhapCot;
                      if (f in TEN) gan(f, c);
                      setKeo(null);
                      setCam(null);
                    }}
                    className={`min-w-[120px] border-b border-r border-[#E3E8E5] px-1.5 py-1.5 text-left align-bottom ${keo === c ? "bg-[#D7EEDF]" : k ? "bg-[#E6F3EB]" : "bg-[#F3F5F4]"}`}
                  >
                    <div className="mb-1 text-[12px] font-semibold text-[#7A857F]">Cột {cotChu(c)}</div>
                    <select
                      value={k || ""}
                      onChange={(e) => gan(e.target.value as NhapCot | "", c)}
                      aria-label={`Trường của cột ${cotChu(c)}`}
                      className={`h-8 w-full rounded-md border px-1.5 text-[13px] font-semibold focus:outline-none ${k ? "border-[#0B6B3A] bg-white text-[#0B5B32]" : "border-[#D5DDD8] bg-white text-[#7A857F]"}`}
                    >
                      <option value="">Không dùng</option>
                      {NHAP_COT.map(([kk, t]) => (
                        <option key={kk} value={kk}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {[header, ...dongXem].map((r, i) => (
              <tr key={r} className={i === 0 ? "bg-[#FAFBFA] font-semibold" : ""}>
                <td className="sticky left-0 border-b border-r border-[#E3E8E5] bg-[#F3F5F4] px-2 py-1.5 text-right text-[12px] text-[#7A857F]">{r + 1}</td>
                {cotDs.map((c) => {
                  const k = truongCua(c);
                  return (
                    <td
                      key={c}
                      onClick={() => {
                        if (!cam) return;
                        gan(cam, c);
                        setCam(null);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setKeo(c);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer.getData("text/plain") as NhapCot;
                        if (f in TEN) gan(f, c);
                        setKeo(null);
                        setCam(null);
                      }}
                      className={`max-w-[240px] truncate border-b border-r border-[#EEF1EF] px-2 py-1.5 ${cam ? "cursor-pointer" : ""} ${keo === c ? "bg-[#D7EEDF]" : k ? "bg-[#F1F8F3]" : ""}`}
                      title={txt(aoa[r]?.[c])}
                    >
                      {txt(aoa[r]?.[c])}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2.5">
        {!ok && <span className="mr-auto text-[13.5px] text-[#9A3412]">Còn thiếu: {thieu.join(", ")}</span>}
        <button type="button" disabled={!ok} onClick={() => onApply({ header, cols })} className={`${BTN_MAIN} min-h-10`}>
          Dùng cách ghép này
        </button>
      </div>
    </section>
  );
}
