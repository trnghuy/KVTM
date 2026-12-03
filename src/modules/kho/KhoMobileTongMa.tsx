"use client";

import { useState } from "react";
import { IconLoader2, IconPencil } from "@tabler/icons-react";
import { TemTon, TongMa, TongMaNhom, fmtQty, suaTongMa } from "./khoApi";
import { CODE } from "./khoFonts";
import { ErrorBox, FOCUS, Notify } from "./KhoMobileUi";

// Tổng của mã (27/11/2026, bạn chốt khi nạp tồn SAP 27/11 làm tồn đầu kỳ 28/11): web lưu tồn theo tem (mỗi cây 1 tem), SAP chỉ
// có tổng của mã. Khung Xuất ngay trừ trên tổng của mã (máy tự trừ tem nhập trước); khung Nhập kho hiện tổng để người quét xem
// trước khi gõ số (gõ số = cộng dồn), sửa được số tổng nếu sai (giảm thì trừ tem nhập trước, tăng thì cộng vào tem này / tem
// nhập sau cùng — lịch sử ghi "Điều chỉnh tổng mã", không báo Zalo).

export const r3 = (n: number) => Math.round(n * 1000) / 1000;
const so = (raw: string) => {
  const t = raw.trim().replace(/\s/g, "").replace(",", ".");
  return t && /^\d+(\.\d+)?$/.test(t) ? r3(Number(t)) : null;
};
const tenDv = (dv: string) => (/^M$/i.test(dv.trim()) ? "M" : dv || "");

// Trừ n vào các tem, mỗi tem tối đa tồn của nó. Thứ tự: tem đang quét (cây đang cầm) trước, rồi theo danh sách máy chủ trả (tem
// tồn đầu kỳ / tem tạm SAP trước, rồi tem nhập trước) — 27/11/2026.
export function phanBoTem(tems: TemTon[], n: number, truoc?: string): { temId: string; soLuong: number }[] {
  const out: { temId: string; soLuong: number }[] = [];
  let con = n;
  const thuTu = truoc ? [...tems.filter((t) => t.id === truoc), ...tems.filter((t) => t.id !== truoc)] : tems;
  for (const t of thuTu) {
    if (con <= 0.0005) break;
    const lay = r3(Math.min(t.ton, con));
    if (lay > 0) out.push({ temId: t.id, soLuong: lay });
    con = r3(con - lay);
  }
  return out;
}

// Nhóm đơn vị dùng cho tem đang quét: cùng đơn vị với tem, không có thì nhóm lớn nhất.
export const nhomCuaTem = (tm: TongMa | null, dvt: string | null | undefined): TongMaNhom | null =>
  !tm || !tm.nhom.length ? null : tm.nhom.find((g) => g.dvt === (dvt || "")) || tm.nhom[0];

// Khung "Mã này đang có tổng …". suaDuoc: có nút Sửa số tổng (khung Nhập kho, người có quyền nhập). sauNhap: số tổng nếu lưu số
// đang gõ (khung nhập) — hiện dòng "Sau khi nhập: …".
export function TongMaBox({
  temId,
  tm,
  dvt,
  loi,
  suaDuoc = false,
  sauNhap,
  ghiChu = "",
  notify,
  onDoi,
  onTaiLai,
}: {
  temId: string;
  tm: TongMa | null;
  dvt: string;
  loi?: string | null;
  suaDuoc?: boolean;
  sauNhap?: { tong: number; text: string } | null;
  ghiChu?: string;
  notify?: Notify;
  onDoi?: (tm: TongMa) => void;
  onTaiLai?: () => void;
}) {
  const [sua, setSua] = useState(false);
  const [moi, setMoi] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  if (loi)
    return (
      <div className="space-y-2">
        <ErrorBox text={`Không tải được tổng của mã: ${loi}`} />
        {onTaiLai && (
          <button type="button" onClick={onTaiLai} className={`min-h-[44px] w-full rounded-xl border border-[#D6DEDA] bg-white text-[15px] font-semibold ${FOCUS}`}>
            Tải lại
          </button>
        )}
      </div>
    );
  if (!tm)
    return (
      <div className="flex items-center gap-2 rounded-2xl bg-[#EEF4FF] px-3.5 py-3 text-[14px] text-[#30476F]">
        <IconLoader2 size={18} className="animate-spin" /> Đang tải tổng của mã…
      </div>
    );
  const g = nhomCuaTem(tm, dvt);
  const khac = tm.nhom.filter((x) => x !== g && x.tong > 0.0005);
  const n = so(moi);

  async function luu() {
    if (!g || n == null || busy) return;
    const giam = n < g.tong;
    if (
      !confirm(
        `Sửa tổng mã ${tm!.ma} từ ${fmtQty(g.tong)} thành ${fmtQty(n)} ${tenDv(g.dvt)}?\n${
          giam ? `Máy trừ ${fmtQty(r3(g.tong - n))} vào các tem nhập trước.` : `Máy cộng ${fmtQty(r3(n - g.tong))} vào tem này (hoặc tem nhập sau cùng).`
        }\nLịch sử ghi "Điều chỉnh tổng mã" kèm tên bạn.`
      )
    )
      return;
    setBusy(true);
    setErr(null);
    try {
      const r = await suaTongMa(temId, { dvt: g.dvt, tongCu: g.tong, tongMoi: n, ghiChu: ghiChu.trim() });
      if (r.data) onDoi?.(r.data);
      if (r.ok) {
        const msg = r.khongDoi ? "Số tổng không đổi." : `Đã sửa tổng mã ${tm!.ma} thành ${fmtQty(n)} ${tenDv(g.dvt)}.`;
        setOk(msg);
        notify?.(msg);
        setSua(false);
        setMoi("");
      } else setErr("error" in r ? r.error : "Số tổng vừa đổi");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Không lưu được. Kiểm tra mạng rồi bấm lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border-2 border-[#2F6FD6] bg-[#EEF4FF] px-3.5 py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[13px] font-bold uppercase tracking-wide text-[#2F5DB0]">Mã này đang có tổng</div>
          <div className={`${CODE} mt-1 text-[28px] font-extrabold leading-none text-[#163D80]`}>
            {fmtQty(g ? g.tong : 0)} <span className="text-[16px]">{tenDv(g ? g.dvt : dvt)}</span>
          </div>
          <div className="mt-1 text-[13.5px] leading-snug text-[#30476F]">
            {g && g.soTem ? `${g.soTem} tem còn hàng` : "Chưa có tem nào còn hàng trên web"}
            {khac.map((x) => ` · thêm ${fmtQty(x.tong)} ${tenDv(x.dvt)} (${x.soTem} tem)`).join("")}
          </div>
          {tm.danhMuc.sl > 0.0005 && (
            <div className="mt-0.5 text-[13px] leading-snug text-[#30476F]">
              Danh mục chờ in tem: <b>{fmtQty(tm.danhMuc.sl)} {tenDv(tm.danhMuc.dvt)}</b>
            </div>
          )}
        </div>
        {suaDuoc && g && !sua && (
          <button
            type="button"
            onClick={() => {
              setSua(true);
              setMoi(String(g.tong).replace(".", ","));
              setErr(null);
              setOk(null);
            }}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-[#2F6FD6] bg-white px-3 py-1.5 text-[13.5px] font-bold text-[#2F5DB0] active:bg-[#E3ECFD] ${FOCUS}`}
          >
            <IconPencil size={15} /> Sửa số tổng
          </button>
        )}
      </div>
      {ok && !sua && (
        <p role="status" className="mt-2 text-[13.5px] font-semibold text-[#1E7B4A]">
          {ok}
        </p>
      )}
      {sauNhap && <div className="mt-2 border-t border-[#C9D9F5] pt-2 text-[14px] font-semibold text-[#163D80]">{sauNhap.text}</div>}
      {sua && g && (
        <div className="mt-2.5 space-y-2 border-t border-[#C9D9F5] pt-2.5">
          <label className="flex items-center gap-2">
            <span className="shrink-0 text-[14px] font-semibold text-[#163D80]">Tổng đúng</span>
            <input
              value={moi}
              onChange={(e) => setMoi(e.target.value)}
              inputMode="decimal"
              autoFocus
              aria-label="Số tổng đúng của mã"
              style={{ outline: "none", fontSize: 22 }}
              className={`${CODE} h-11 min-w-0 flex-1 rounded-xl bg-white px-3 text-right font-bold ring-2 ring-[#2F6FD6]`}
            />
            <span className="w-[34px] shrink-0 text-[14px] font-bold text-[#163D80]">{tenDv(g.dvt)}</span>
          </label>
          {moi.trim() !== "" && n == null && <ErrorBox text="Số tổng phải là số, ví dụ 120,5." />}
          {n != null && Math.abs(n - g.tong) > 0.0005 && (
            <p className="text-[13px] leading-snug text-[#30476F]">
              {n < g.tong ? `Bớt ${fmtQty(r3(g.tong - n))}: trừ vào tem nhập trước.` : `Thêm ${fmtQty(r3(n - g.tong))}: cộng vào tem này hoặc tem nhập sau cùng.`}
            </p>
          )}
          {err && <ErrorBox text={err} />}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setSua(false);
                setErr(null);
              }}
              className={`min-h-[44px] rounded-xl border border-[#D6DEDA] bg-white px-4 text-[14.5px] font-semibold ${FOCUS}`}
            >
              Huỷ
            </button>
            <button
              type="button"
              onClick={luu}
              disabled={n == null || busy || Math.abs((n ?? 0) - g.tong) < 0.0005}
              className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#2F6FD6] text-[15px] font-bold text-white disabled:opacity-40 ${FOCUS}`}
            >
              {busy && <IconLoader2 size={17} className="animate-spin" />}
              Lưu số tổng
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
