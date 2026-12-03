"use client";

import { useEffect, useMemo, useState } from "react";
import { IconAlertTriangle, IconLoader2, IconX } from "@tabler/icons-react";
import { Ncc, PhieuNhapGoiY, fetchNcc, fmtDateTime, fmtQty, goiYPhieuNhap, nccText, taoPhieuNhap } from "./khoApi";
import { CODE } from "./khoFonts";
import { MA_SAP_RE, donVi, khoVai, norm, so, tachTsv } from "./khoNhapExcel";
import { loadPrintSettings, ngayTrenTem, printLabels } from "./temLabel";
import { Bao, Modal } from "./KhoPhieuXuatView";
import { BTN_LINE, BTN_MAIN, FilterSelect, TH, NgayInput } from "./KhoWebUi";

// "Dán dữ liệu" ở tab Phiếu nhập (31/10/2026): bảng cột y như file Excel kho đang dùng (FILE SÁP MỚI) — MÃ SÁP, TÊN VẬT TƯ,
// COLOR, CODE COLOR, DVT, QUI CÁCH + SỐ LƯỢNG (không bắt buộc; từ 18/11/2026 mỗi dòng 1 tem). Copy vài dòng trong Excel, dán vào ô nào thì điền từ
// ô đó sang phải / xuống dưới (như Excel; lỡ copy cả dòng tiêu đề thì bỏ), bấm tạo → 1 phiếu nhập (nguồn DAN) + in tem ngay.
// Ô trống lấy theo mã đã có (danh mục / lần dán trước — hiện chữ xám). DVT lẫn khổ ("54"YD") tự tách; SỐ LƯỢNG theo yard đổi
// ra mét. NCU theo danh mục, mã chưa có NCU dùng NCU chung. Máy chủ nhớ mã đã dán (danh mục in tem, nguồn TAY).

const COT = ["MÃ SÁP", "TÊN VẬT TƯ", "COLOR", "CODE COLOR", "DVT", "QUI CÁCH", "SỐ LƯỢNG"] as const;
const RONG = ["w-[130px]", "min-w-[220px]", "w-[150px]", "w-[150px]", "w-[86px]", "w-[96px]", "w-[92px]", "w-[72px]"];
const SO_COT = COT.length;
const DONG_DAU = 15;
const TOI_DA = 500;
const YARD_M = 0.9144;
const trong = () => Array<string>(SO_COT).fill("");
const homNay = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;
const laTieuDe = (r: string[]) => r.some((c) => ["ma sap", "ten vat tu", "code color", "qui cach"].includes(norm(c)));
const maCua = (v: string) => v.toUpperCase().replace(/[\s'’`"]/g, "");
const nccVal = (ma: string, ten: string) => `${ma}|${ten}`;
const nccTach = (v: string) => {
  const i = v.indexOf("|");
  return i < 0 ? { ma: "", ten: v } : { ma: v.slice(0, i), ten: v.slice(i + 1) };
};

type DanhGia = { ma: string; loi: string; sl: number | null; soTem: number };
function danhGia(c: string[]): DanhGia | null {
  if (!c.some((v) => v.trim())) return null;
  const ma = maCua(c[0]);
  const sl = c[6].trim() ? so(c[6]) : null;
  const loi = !MA_SAP_RE.test(ma)
    ? ma
      ? "Mã SAP phải đúng 10 ký tự"
      : "Thiếu mã SAP"
    : c[6].trim() && !(sl != null && sl > 0)
      ? "Số lượng phải là số lớn hơn 0"
      : "";
  // 18/11/2026: mỗi dòng 1 tem (số lượng tổng), bỏ cột SỐ TEM.
  return { ma, loi, sl, soTem: 1 };
}

export default function DanDuLieuModal({ onClose, onCreated, onOpen }: { onClose: () => void; onCreated: (id: string) => void; onOpen: (id: string) => void }) {
  const [grid, setGrid] = useState<string[][]>(() => Array.from({ length: DONG_DAU }, trong));
  const [ngay, setNgay] = useState(homNay);
  const [ncc, setNcc] = useState("");
  const [soCt, setSoCt] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [goiY, setGoiY] = useState<PhieuNhapGoiY | null>(null);
  const [dsNcc, setDsNcc] = useState<Ncc[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchNcc()
      .then(setDsNcc)
      .catch(() => setDsNcc([]));
  }, []);

  const dg = useMemo(() => grid.map(danhGia), [grid]);
  const masKey = useMemo(() => [...new Set(dg.filter((d) => d && MA_SAP_RE.test(d.ma)).map((d) => d!.ma))].sort().join(","), [dg]);
  // Tên / màu / DVT / qui cách / NCU theo mã đã có + kiểm tra trùng số chứng từ (khi có ghi).
  useEffect(() => {
    if (!masKey) return;
    const t = setTimeout(() => {
      const n = nccTach(ncc);
      goiYPhieuNhap({ mas: masKey.split(","), soChungTu: soCt.trim(), nccMa: n.ma, nccTen: n.ten })
        .then(setGoiY)
        .catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [masKey, soCt, ncc]);

  const sua = (r: number, c: number, v: string) =>
    setGrid((g) => g.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)));
  // Dán nhiều ô (có tab / xuống dòng): điền từ ô đang đứng; dán 1 ô thì để ô tự nhận chữ.
  const onPaste = (r: number, c: number) => (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.replace(/\r?\n$/, ""))) return;
    e.preventDefault();
    let rows = tachTsv(text);
    if (rows.length && laTieuDe(rows[0])) rows = rows.slice(1);
    if (!rows.length) return;
    setGrid((g) => {
      const next = g.map((x) => [...x]);
      rows.forEach((cells, i) => {
        const rr = r + i;
        if (rr >= TOI_DA) return;
        while (next.length <= rr) next.push(trong());
        cells.forEach((v, j) => {
          if (c + j < SO_COT) next[rr][c + j] = v;
        });
      });
      // Luôn chừa vài dòng trống ở cuối để dán tiếp.
      const cuoi = next.reduce((n, row, i) => (row.some(Boolean) ? i : n), -1);
      while (next.length < Math.min(TOI_DA, cuoi + 4)) next.push(trong());
      return next;
    });
  };
  // Enter / mũi tên lên xuống: sang ô cùng cột dòng dưới / trên.
  const onKey = (r: number, c: number) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    const d = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    const el = document.querySelector<HTMLInputElement>(`input[data-dan="${r + d}-${c}"]`);
    if (el) {
      e.preventDefault();
      el.focus();
    }
  };

  const chung = nccTach(ncc);
  const hieu = (c: string[], d: DanhGia) => {
    const dm = goiY?.ma[d.ma];
    const dvtRaw = c[4].trim() || dm?.dvt || "";
    const dv = donVi(dvtRaw);
    const unit = dv || (dm?.dvt ? donVi(dm.dvt) || dm.dvt : "") || "M";
    const kho = khoVai(dvtRaw) || dm?.kho || "";
    const yard = unit === "YD";
    const sl = d.sl == null ? null : yard ? round2(d.sl * YARD_M) : d.sl;
    const nccTen = dm?.nccTen || dm?.nccMa ? nccText(dm.nccTen, dm.nccMa) : "";
    return { dm, unit, kho, yard, sl, dvt: d.sl != null && yard ? "M" : unit, ncc: nccTen };
  };
  const hopLe = grid.map((c, i) => ({ c, i, d: dg[i] })).filter((x) => x.d && !x.d.loi) as { c: string[]; i: number; d: DanhGia }[];
  const soLoi = dg.filter((d) => d && d.loi).length;
  const tongTem = hopLe.reduce((n, x) => n + x.d.soTem, 0);
  const trung = soCt.trim() ? goiY?.trung || null : null;

  const nccOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: { value: string; label: string }[] = [];
    for (const n of dsNcc) {
      const v = nccVal(n.ma || "", n.ten || "");
      if ((!n.ten && !n.ma) || seen.has(v)) continue;
      seen.add(v);
      out.push({ value: v, label: nccText(n.ten, n.ma) });
    }
    return out;
  }, [dsNcc]);

  async function tao() {
    if (!hopLe.length || !ngay || trung || busy) return;
    setBusy(true);
    setError(null);
    try {
      const p = await taoPhieuNhap({
        nguon: "DAN",
        soChungTu: soCt.trim(),
        ngayChungTu: ngay,
        nccMa: chung.ma,
        nccTen: chung.ten,
        fileName: "",
        sheet: "",
        ghiChu: ghiChu.trim(),
        mau: null,
        dong: hopLe.map(({ c, i, d }) => {
          const h = hieu(c, d);
          const color = c[2].trim() || h.dm?.color || "";
          const codeColor = c[3].trim() || h.dm?.codeColor || "";
          return {
            dongExcel: i + 1,
            po: "",
            ma: d.ma,
            ten: c[1].trim() || h.dm?.ten || "",
            tenCt: c[1].trim(),
            mau: [color, codeColor].filter(Boolean).join(", "),
            slGoc: d.sl,
            dvtGoc: h.unit,
            sl: h.sl,
            dvt: h.dvt,
            kho: h.kho,
            lot: "",
            soCay: null,
            soTem: d.soTem,
            donGia: null,
            thanhTien: null,
            tienTe: "",
            quiCach: c[5].trim() || h.dm?.quiCach || "",
            color,
            codeColor,
          };
        }),
      });
      printLabels(p.tems, loadPrintSettings(), window.location.origin);
      onCreated(p.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được phiếu nhập");
      setBusy(false);
    }
  }

  const goiYO = (c: number, d: DanhGia | null) => {
    if (!d || !MA_SAP_RE.test(d.ma)) return "";
    const dm = goiY?.ma[d.ma];
    return [undefined, dm?.ten, dm?.color, dm?.codeColor, dm?.dvt, dm?.quiCach, undefined][c] || "";
  };

  return (
    <Modal label="Dán dữ liệu" onClose={onClose} rong>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="text-[13px] font-semibold text-[#3F4A44]">
              Ngày in dưới QR<span className="text-[#C2410C]"> *</span>
            </span>
            <NgayInput value={ngay} onChange={setNgay} className="mt-1 min-h-10 w-full rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[14px] focus:border-[#0B6B3A] focus:outline-none" />
            <span className="mt-1 block text-[12.5px] text-[#5B6660]">{ngay ? `Tem in: ${ngayTrenTem(ngay)}` : "Chọn ngày"}</span>
          </label>
          <div className="block">
            <span className="text-[13px] font-semibold text-[#3F4A44]">NCU chung</span>
            <FilterSelect value={ncc} onChange={setNcc} label="NCU chung" options={nccOptions} allLabel="Không chọn" className="mt-1 w-full" />
            <span className="mt-1 block text-[12.5px] text-[#5B6660]">Chỉ dùng cho mã chưa có NCU trong danh mục</span>
          </div>
          <label className="block">
            <span className="text-[13px] font-semibold text-[#3F4A44]">Số chứng từ</span>
            <input value={soCt} onChange={(e) => setSoCt(e.target.value.slice(0, 80))} placeholder="Không bắt buộc" className="mt-1 min-h-10 w-full rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[14px] focus:border-[#0B6B3A] focus:outline-none" />
          </label>
          <label className="block">
            <span className="text-[13px] font-semibold text-[#3F4A44]">Ghi chú</span>
            <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value.slice(0, 300))} placeholder="Không bắt buộc" className="mt-1 min-h-10 w-full rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[14px] focus:border-[#0B6B3A] focus:outline-none" />
          </label>
        </div>

        {trung && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F3C9A8] bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">
            <span className="flex items-start gap-2">
              <IconAlertTriangle size={18} className="mt-px shrink-0" />
              Số chứng từ {soCt.trim()} đã dùng lúc {fmtDateTime(trung.createdAt)} bởi {trung.createdByName} (phiếu {trung.maPhieu}). Đổi số chứng từ hoặc để trống.
            </span>
            <button type="button" onClick={() => onOpen(trung.id)} className={`${BTN_LINE} min-h-10`}>
              Mở phiếu {trung.maPhieu}
            </button>
          </div>
        )}

        <p className="text-[13.5px] text-[#3F4A44]">
          Copy các dòng trong Excel (từ cột MÃ SÁP tới QUI CÁCH, thêm SỐ LƯỢNG nếu có), bấm vào ô MÃ SÁP dòng 1 rồi dán (Ctrl+V). Dán ở ô nào thì điền
          từ ô đó. Ô trống có chữ xám là thông tin máy lấy theo mã đã có.
        </p>

        <div className="max-h-[52vh] overflow-auto rounded-xl border border-[#D5DDD8]">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
              <tr>
                <th className={`${TH} w-10 text-center`}>#</th>
                {COT.map((h, c) => (
                  <th key={h} className={`${TH} ${RONG[c]} border-l border-[#E3E8E5]`}>
                    {h}
                  </th>
                ))}
                <th className={`${TH} w-[190px] border-l border-[#E3E8E5]`}>Máy hiểu</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {grid.map((row, r) => {
                const d = dg[r];
                const h = d && !d.loi ? hieu(row, d) : null;
                return (
                  <tr key={r} className={`border-t border-[#E3E8E5] ${d?.loi ? "bg-[#FFF5F3]" : ""}`}>
                    <td className="px-2 text-center text-[12.5px] text-[#8A948F]">{r + 1}</td>
                    {row.map((v, c) => (
                      <td key={c} className={`border-l border-[#E3E8E5] p-0 ${c === 0 && d?.loi && d.loi.includes("SAP") ? "bg-[#FDE7E3]" : ""}`}>
                        <input
                          value={v}
                          data-dan={`${r}-${c}`}
                          onChange={(e) => sua(r, c, e.target.value)}
                          onPaste={onPaste(r, c)}
                          onKeyDown={onKey(r, c)}
                          placeholder={goiYO(c, d)}
                          aria-label={`${COT[c]} dòng ${r + 1}`}
                          inputMode={c >= 6 ? "decimal" : undefined}
                          className={`h-9 w-full bg-transparent px-2 text-[13.5px] placeholder:text-[#9AA59E] focus:bg-[#EEF7F1] focus:outline-none ${
                            c === 0 ? `${CODE} text-[15px] font-bold uppercase text-black placeholder:font-normal` : ""
                          } ${c >= 6 ? "text-right tabular-nums" : ""}`}
                        />
                      </td>
                    ))}
                    <td className="border-l border-[#E3E8E5] px-2 py-1 text-[12.5px] leading-snug text-[#3F4A44]">
                      {d?.loi ? (
                        <span className="font-semibold text-[#B42318]">{d.loi}, không in</span>
                      ) : h ? (
                        <>
                          <span className="block">
                            {h.sl != null ? `${fmtQty(h.sl)} ${h.dvt}` : h.unit}
                            {h.yard && d?.sl != null ? ` (${fmtQty(d.sl)} YD)` : ""}
                            {h.kho ? `, khổ ${h.kho}` : ""}
                          </span>
                          <span className="block truncate text-[#5B6660]">{h.ncc || (chung.ten ? `${chung.ten} (NCU chung)` : "NCU: đang cập nhật")}</span>
                        </>
                      ) : (
                        ""
                      )}
                    </td>
                    <td className="px-1 text-center">
                      {row.some(Boolean) && (
                        <button
                          type="button"
                          onClick={() => setGrid((g) => (g.length > 1 ? g.filter((_, i) => i !== r) : [trong()]))}
                          aria-label={`Xoá dòng ${r + 1}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8A948F] hover:bg-[#FFF5EC] hover:text-[#9A3412]"
                        >
                          <IconX size={16} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={grid.length >= TOI_DA}
            onClick={() => setGrid((g) => [...g, ...Array.from({ length: Math.min(10, TOI_DA - g.length) }, trong)])}
            className={`${BTN_LINE} min-h-9 px-3 text-[13.5px]`}
          >
            Thêm 10 dòng
          </button>
          <button
            type="button"
            onClick={() => grid.some((r) => r.some(Boolean)) && confirm("Xoá hết dữ liệu đã dán?") && setGrid(Array.from({ length: DONG_DAU }, trong))}
            className={`${BTN_LINE} min-h-9 px-3 text-[13.5px]`}
          >
            Xoá hết
          </button>
        </div>
        {error && <Bao loi>{error}</Bao>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E3E8E5] px-5 py-3.5">
        <span className="mr-auto text-[13.5px] text-[#3F4A44]">
          <b>{hopLe.length}</b> dòng, <b>{tongTem}</b> tem
          {soLoi > 0 && <span className="font-semibold text-[#B42318]">, {soLoi} dòng lỗi không in</span>}
        </span>
        <button type="button" onClick={onClose} className={BTN_LINE}>
          Huỷ
        </button>
        <button type="button" onClick={tao} disabled={!hopLe.length || !ngay || !!trung || busy} className={BTN_MAIN}>
          {busy && <IconLoader2 size={18} className="animate-spin" />} Tạo phiếu và in {tongTem || ""} tem
        </button>
      </div>
    </Modal>
  );
}
