"use client";

import { useState } from "react";
import { IconLoader2, IconPlus, IconTrash } from "@tabler/icons-react";
import { PhieuChiTiet, PhieuDong, fmtQty, luuChiaNgay } from "./khoApi";
import { chiaTheoNgay, kiemChiaNgay } from "./khoChiaNgay";
import { BTN_LINE, BTN_MAIN } from "./KhoWebUi";

// Ngày nhập của từng mã trong chi tiết yêu cầu xuất (03/12/2026): mỗi ngày 1 dòng (không cộng dồn), phần tồn không đủ ghi "Thiếu".
// Người duyệt sửa được cách chia (trước / sau duyệt, rồi in lại).

export const ngayVn = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");
const so = (raw: string) => {
  const t = raw.trim().replace(/\s/g, "").replace(",", ".");
  return t && /^\d+(\.\d+)?$/.test(t) ? Math.round(Number(t) * 1000) / 1000 : NaN;
};

export function NgayNhapO({ d, suaDuoc, onSua }: { d: PhieuDong; suaDuoc: boolean; onSua: () => void }) {
  const ds = d.ngay || [];
  if (!ds.length) return <span className="text-[#8A948F]">—</span>;
  return (
    <span className="block space-y-0.5">
      {ds.map((x) => (
        <span key={x.ngay || "thieu"} className="flex items-baseline justify-between gap-3 whitespace-nowrap text-[13.5px]">
          {x.ngay ? <span className="tabular-nums">{ngayVn(x.ngay)}</span> : <span className="font-semibold text-[#B42318]">{d.tonNgay && d.tonNgay.length ? "Thiếu (tồn không đủ)" : "Thiếu (chưa có tem)"}</span>}
          <b className={`tabular-nums ${x.ngay ? "" : "text-[#B42318]"}`}>
            {fmtQty(x.sl)}
            {x.daXuat > 0 && <span className="ml-1 font-normal text-[#0E7A43]">(đã xuất {fmtQty(x.daXuat)})</span>}
          </b>
        </span>
      ))}
      {suaDuoc && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSua();
          }}
          className="-ml-1 inline-flex min-h-9 items-center px-1 text-[12.5px] font-semibold text-[#0B6B3A] hover:underline"
        >
          Sửa cách chia{d.ngayLuu ? "" : " (máy tự chia)"}
        </button>
      )}
    </span>
  );
}

type DongSua = { ngay: string; sl: string };
export function SuaChiaNgay({ phieuId, d, onXong, onHuy }: { phieuId: string; d: PhieuDong; onXong: (p: PhieuChiTiet) => void; onHuy: () => void }) {
  const tonNgay = d.tonNgay || [];
  const [ds, setDs] = useState<DongSua[]>(() => (d.ngay || []).filter((x) => x.sl > 0.0005).map((x) => ({ ngay: x.ngay, sl: String(x.sl).replace(".", ",") })));
  const [busy, setBusy] = useState(false);
  const [loi, setLoi] = useState<string | null>(null);
  const tonCua = (ngay: string) => tonNgay.find((t) => t.ngay === ngay)?.ton;
  const gui = ds.map((x) => ({ ngay: x.ngay, sl: so(x.sl) }));
  const kt = kiemChiaNgay(d.dinhMuc, gui);
  const tong = Math.round(gui.reduce((n, x) => n + (Number.isFinite(x.sl) ? x.sl : 0), 0) * 1000) / 1000;
  const vuotTon = gui.some((x) => x.ngay && Number.isFinite(x.sl) && x.sl > (tonCua(x.ngay) ?? 0) + 0.0005);
  const datDong = (i: number, v: Partial<DongSua>) => setDs((a) => a.map((x, k) => (k === i ? { ...x, ...v } : x)));
  const ngayChua = (i: number) => (v: string) => !ds.some((x, k) => k !== i && x.ngay === v);
  async function luu() {
    if ("loi" in kt) return;
    setBusy(true);
    setLoi(null);
    try {
      onXong(await luuChiaNgay(phieuId, d.ma, kt.ds));
    } catch (e) {
      setLoi(e instanceof Error ? e.message : "Không lưu được");
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2.5 rounded-xl border border-[#BFDCCB] bg-white p-3" onClick={(e) => e.stopPropagation()}>
      <div className="text-[14px] text-[#3F4A44]">
        Chia <b>{fmtQty(d.dinhMuc)}</b> {d.dvt} của <b>{d.ma}</b> theo ngày nhập. Tồn theo ngày:{" "}
        {tonNgay.length ? tonNgay.map((t) => `${ngayVn(t.ngay)}: ${fmtQty(t.ton)}`).join(" · ") : "không có tồn"}.
      </div>
      <ul className="space-y-2">
        {ds.map((x, i) => {
          const ton = x.ngay ? tonCua(x.ngay) : undefined;
          return (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <select
                value={x.ngay}
                onChange={(e) => datDong(i, { ngay: e.target.value })}
                aria-label={`Ngày nhập dòng ${i + 1}`}
                className="min-h-10 rounded-lg border border-[#D5DDD8] bg-white px-2 text-[14px]"
              >
                {tonNgay.map((t) => t.ngay).filter(ngayChua(i)).map((n) => (
                  <option key={n} value={n}>
                    Nhập {ngayVn(n)}
                  </option>
                ))}
                {x.ngay && !tonNgay.some((t) => t.ngay === x.ngay) && <option value={x.ngay}>Nhập {ngayVn(x.ngay)} (hết tồn)</option>}
                {ngayChua(i)("") && <option value="">Thiếu (chưa đủ tồn)</option>}
              </select>
              <input
                value={x.sl}
                onChange={(e) => datDong(i, { sl: e.target.value })}
                inputMode="decimal"
                aria-label={`Số lượng dòng ${i + 1}`}
                className={`min-h-10 w-28 rounded-lg border px-2 text-right text-[14px] font-semibold tabular-nums ${x.ngay && ton != null && so(x.sl) > ton + 0.0005 ? "border-[#E5484D]" : "border-[#D5DDD8]"}`}
              />
              <span className="text-[13px] text-[#5B6660]">{d.dvt}</span>
              {x.ngay && ton != null && so(x.sl) > ton + 0.0005 && <span className="text-[13px] font-semibold text-[#B42318]">quá tồn {fmtQty(ton)}</span>}
              <button type="button" onClick={() => setDs((a) => a.filter((_, k) => k !== i))} aria-label={`Bỏ dòng ${i + 1}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-[#B42318] hover:bg-[#FEF3F2]">
                <IconTrash size={17} />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {(() => {
          const moi = [...tonNgay.map((t) => t.ngay), ""].find((n) => !ds.some((x) => x.ngay === n));
          return (
            moi !== undefined && (
              <button type="button" onClick={() => setDs((a) => [...a, { ngay: moi, sl: "" }])} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-[13.5px] font-semibold text-[#0B6B3A] hover:bg-[#EEF7F1]">
                <IconPlus size={16} /> Thêm ngày
              </button>
            )
          );
        })()}
        <button
          type="button"
          onClick={() => setDs(chiaTheoNgay(d.dinhMuc, tonNgay).map((x) => ({ ngay: x.ngay, sl: String(x.sl).replace(".", ",") })))}
          className="inline-flex min-h-9 items-center rounded-lg px-2 text-[13.5px] font-semibold text-[#3F4A44] hover:bg-[#F2F5F3]"
        >
          Máy chia lại (ngày cũ trước)
        </button>
        <span className={`ml-auto text-[13.5px] font-semibold ${Math.abs(tong - d.dinhMuc) > 0.0005 ? "text-[#B42318]" : "text-[#0E7A43]"}`}>
          Tổng {fmtQty(tong)} / {fmtQty(d.dinhMuc)}
        </span>
      </div>
      {"loi" in kt && ds.length > 0 && <p className="text-[13.5px] text-[#B42318]">{kt.loi}</p>}
      {vuotTon && !("loi" in kt) && <p className="text-[13.5px] text-[#B45309]">Có ngày ghi quá tồn của ngày đó — vẫn lưu được, kho xuất bù ngày khác.</p>}
      {loi && <p className="text-[13.5px] text-[#B42318]">{loi}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onHuy} className={BTN_LINE}>
          Huỷ
        </button>
        <button type="button" disabled={"loi" in kt || busy} onClick={luu} className={BTN_MAIN}>
          {busy && <IconLoader2 size={18} className="animate-spin" />} Lưu cách chia
        </button>
      </div>
    </div>
  );
}
