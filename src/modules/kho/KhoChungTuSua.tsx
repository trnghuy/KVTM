"use client";

import { useEffect, useMemo, useState } from "react";
import { IconAlertTriangle, IconLoader2 } from "@tabler/icons-react";
import { Ncc, PhieuNhapChiTiet, PhieuNhapDong, PhieuNhapGoiY, TuNhapBaoThieu, fetchNcc, fetchPhieuNhapChiTiet, fmtDateTime, fmtQty, goiYPhieuNhap, nccText, suaPhieuNhap } from "./khoApi";
import { CODE } from "./khoFonts";
import { MA_SAP_RE, NhapDong, donVi } from "./khoNhapExcel";
import { ngayTrenTem } from "./temLabel";
import { Bao, Modal, Spin } from "./KhoPhieuXuatView";
import { BTN_LINE, BTN_MAIN, FilterSelect, NgayInput } from "./KhoWebUi";

// Sửa chứng từ nhập của NCU (31/10/2026; mục Tải chứng từ ở web kho + link /chung-tu). Bảng dòng sửa được dùng cả lúc xem lại
// trước khi lưu (TaiChungTuModal) lẫn sau khi lưu (SuaChungTuModal): mã SAP, tên, màu, PO, số lượng như trên chứng từ (yard tự
// quy ra mét), khổ, lot, số cây, số tem dự kiến, giá (khi được xem giá); thêm / xoá dòng. Dòng đã in tem sửa được hết, tem đổi
// theo — đổi mã / tên / màu / ngày (in trên tem) thì tem cần in lại, bên kho in ở web kho. Xoá dòng: tem chưa nhập kho xoá
// theo, dòng có tem đã nhập kho thì không xoá được. Mỗi lần lưu ghi lịch sử + báo bên kho (máy chủ).

const YARD_M = 0.9144;
const ngayVN = (iso: string | null | undefined) => (iso ? ngayTrenTem(iso) : "");

export type DongSua = {
  key: string;
  thuTu: number | null; // dòng đã lưu; null = dòng đọc từ file lúc xem lại / dòng thêm tay
  dongExcel: number | null;
  tuFile: boolean;
  loiFile: string; // dòng file thiếu / sai mã SAP: bỏ qua khi lưu, gõ đúng mã thì lấy
  goc: { ma: string; ten: string; mau: string } | null; // dòng đã lưu: mã / tên / màu đang in trên tem
  po: string;
  ma: string;
  ten: string | null; // null = theo danh mục (danh mục không có thì tên trên chứng từ)
  tenTay: boolean;
  tenCt: string;
  mau: string;
  slGoc: string;
  dvtGoc: string;
  dvtCu: string; // chứng từ không ghi đơn vị: ĐVT đã lưu (theo danh mục lúc tải)
  kho: string;
  lot: string;
  soCay: string;
  soTem: string;
  donGia: string;
  thanhTien: string;
  tienTe: string;
  nccGoc: string; // 7/11/2026: cột NCU GỐC của chứng từ (NCU thật của dòng, VD FAYU ZE SHENG); "" = theo NCU của chứng từ
  size: string; // 7/11/2026: cột Size
  them: Record<string, string>; // cột có tiêu đề máy chưa ghép — chỉ hiện, không lưu
  daIn: number;
  daNhap: number;
  xoa: boolean; // dòng đã lưu đánh dấu xoá — bấm Lưu mới xoá
};

// Số trong ô: dấu phẩy thập phân (cách viết Việt Nam), gõ dấu chấm cũng được.
const chuSo = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
export function docSo(s: string): number | null {
  const t = s.replace(/\s+/g, "");
  return /^\d+(?:[.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : null;
}

let dem = 0;
const DONG_TRONG: Omit<DongSua, "key"> = {
  thuTu: null,
  dongExcel: null,
  tuFile: false,
  loiFile: "",
  goc: null,
  po: "",
  ma: "",
  ten: null,
  tenTay: false,
  tenCt: "",
  mau: "",
  slGoc: "",
  dvtGoc: "",
  dvtCu: "",
  kho: "",
  lot: "",
  soCay: "",
  soTem: "1",
  donGia: "",
  thanhTien: "",
  tienTe: "",
  nccGoc: "",
  size: "",
  them: {},
  daIn: 0,
  daNhap: 0,
  xoa: false,
};

export function tuNhapDong(d: NhapDong): DongSua {
  return {
    ...DONG_TRONG,
    key: `f${d.dongExcel}`,
    dongExcel: d.dongExcel,
    tuFile: true,
    loiFile: d.loi,
    po: d.po,
    ma: d.ma,
    tenCt: d.tenCt,
    mau: d.mau,
    slGoc: chuSo(d.slGoc),
    dvtGoc: d.dvtGoc,
    kho: d.kho,
    lot: d.lot,
    soCay: chuSo(d.soCay),
    // 18/11/2026: chứng từ nhập luôn 1 tem / dòng (số lượng tổng); số cây chỉ để xem.
    soTem: "1",
    donGia: chuSo(d.donGia),
    thanhTien: chuSo(d.thanhTien),
    tienTe: d.tienTe,
    nccGoc: d.nccGoc,
    size: d.size,
    them: d.them,
  };
}

function tuPhieuDong(d: PhieuNhapDong): DongSua {
  return {
    ...DONG_TRONG,
    key: `s${d.thuTu}`,
    thuTu: d.thuTu,
    dongExcel: d.dongExcel,
    goc: { ma: d.ma, ten: d.ten, mau: d.mau },
    po: d.po,
    ma: d.ma,
    ten: d.ten,
    tenCt: d.tenCt,
    mau: d.mau,
    slGoc: chuSo(d.slGoc ?? d.sl),
    dvtGoc: d.dvtGoc,
    dvtCu: d.dvtGoc ? "" : d.dvt,
    kho: d.kho,
    lot: d.lot,
    soCay: chuSo(d.soCay),
    soTem: "1",
    donGia: chuSo(d.donGia),
    thanhTien: chuSo(d.thanhTien),
    tienTe: d.tienTe || "",
    nccGoc: d.nccTen || "",
    size: d.size || "",
    daIn: d.soTem,
    daNhap: d.soTemNhap,
  };
}

// Số lượng lưu: yard quy ra mét (× 0,9144, 2 số lẻ) như lúc đọc file; chứng từ không ghi đơn vị thì ĐVT cũ / theo danh mục.
export function quyRa(r: DongSua, dvtDm: string): { sl: number | null; dvt: string } {
  const g = docSo(r.slGoc);
  const u = donVi(r.dvtGoc) || r.dvtGoc.trim().toUpperCase();
  if (u === "YD") return { sl: g == null ? null : Math.round(g * YARD_M * 100) / 100, dvt: "M" };
  return { sl: g, dvt: u || r.dvtCu || dvtDm };
}

const tenCua = (r: DongSua, goiY: PhieuNhapGoiY | null) => (r.ten ?? goiY?.ma[r.ma]?.ten ?? "").trim();

// Dòng file đọc ra không có mã SAP đúng dạng (VD dòng "NEW") — bỏ qua khi lưu cho tới khi gõ đúng mã.
export const boQua = (r: DongSua) => r.tuFile && !!r.loiFile && !MA_SAP_RE.test(r.ma);

function loiDong(r: DongSua, xemGia: boolean): string {
  if (!MA_SAP_RE.test(r.ma)) return "mã SAP phải đủ 10 ký tự";
  if (!((docSo(r.slGoc) ?? 0) > 0)) return "số lượng phải lớn hơn 0";
  const t = Number(r.soTem);
  if (!/^\d{1,2}$/.test(r.soTem.trim()) || t < 1 || t > 50) return "số tem dự kiến từ 1 đến 50";
  if (r.soCay.trim() && !((docSo(r.soCay) ?? 0) > 0)) return "số cây không đúng";
  if (xemGia && [r.donGia, r.thanhTien].some((s) => s.trim() && docSo(s) == null)) return "giá phải là số";
  return "";
}

// Các dòng sẽ lưu (bỏ dòng đánh dấu xoá, dòng file thiếu mã) + lỗi đầu tiên — "Dòng N" theo cột # của bảng.
export function kiemTra(rows: DongSua[], xemGia: boolean): { gui: DongSua[]; loi: string } {
  const gui = rows.filter((r) => !r.xoa && !boQua(r));
  for (const [i, r] of gui.entries()) {
    const l = loiDong(r, xemGia);
    if (l) return { gui, loi: `Dòng ${i + 1}${r.ma ? ` (${r.ma})` : ""}: ${l}` };
  }
  return { gui, loi: "" };
}

export function dongGui(r: DongSua, goiY: PhieuNhapGoiY | null) {
  const q = quyRa(r, goiY?.ma[r.ma]?.dvt || "");
  const cay = docSo(r.soCay);
  return {
    po: r.po.trim(),
    ma: r.ma,
    ten: tenCua(r, goiY),
    mau: r.mau.trim(),
    slGoc: docSo(r.slGoc),
    dvtGoc: donVi(r.dvtGoc) || r.dvtGoc.trim().toUpperCase(),
    sl: q.sl ?? 0,
    dvt: q.dvt,
    kho: r.kho.trim(),
    lot: r.lot.trim(),
    soCay: cay && cay > 0 ? Math.round(cay) : null,
    soTem: parseInt(r.soTem, 10) || 1,
    donGia: docSo(r.donGia),
    thanhTien: docSo(r.thanhTien),
    tienTe: r.tienTe.trim().toUpperCase(),
    nccGoc: r.nccGoc.trim(),
    size: r.size.trim(),
  };
}

// Dòng đã in tem đổi thứ in trên tem (mã, tên, màu) → tem phải in lại. Đổi ngày chứng từ thì mọi tem đã in (tính ở form).
const doiTrenTem = (r: DongSua, goiY: PhieuNhapGoiY | null) =>
  !!r.goc && r.daIn > 0 && !r.xoa && (r.ma !== r.goc.ma || tenCua(r, goiY) !== r.goc.ten.trim() || r.mau.trim() !== r.goc.mau.trim());

// Sửa màu khác số màu trong tên vật tư (27/11/2026, ZY20261116T: định sửa dòng 14 mà sửa nhầm dòng 4 — tên DE30 ghi
// "CARAMEN CAFÉ 18-1148", màu bị đổi thành 18-1408). Chỉ dòng đã lưu đổi màu, màu mới có số màu (18-1148) mà tên / tên
// chứng từ có số màu khác → trả số màu trong tên để cảnh báo; không chặn lưu (tên danh mục cũng có thể sai).
const SO_MAU_RE = /(^|\D)(\d{2})-\s?(\d{4})(?!\d)/g;
const soMau = (s: string) => [...(s || "").matchAll(SO_MAU_RE)].map((m) => `${m[2]}-${m[3]}`);
export function mauLechTen(r: DongSua, goiY: PhieuNhapGoiY | null): string {
  if (!r.goc || r.xoa || r.mau.trim() === r.goc.mau.trim()) return "";
  const moi = soMau(r.mau);
  const ten = [...new Set([...soMau(tenCua(r, goiY)), ...soMau(r.tenCt)])];
  if (!moi.length || !ten.length || moi.some((m) => ten.includes(m))) return "";
  return ten.join(", ");
}

// ---- NCU: giá trị ô chọn "mã|tên" ----
export const nccVal = (ma: string, ten: string) => `${ma}|${ten}`;
export const nccTach = (v: string) => {
  const i = v.indexOf("|");
  return i < 0 ? { ma: "", ten: v } : { ma: v.slice(0, i), ten: v.slice(i + 1) };
};
// Tự chọn NCU (6/11/2026, người tải hay phải sửa): tên công ty trên file khớp tên trong danh mục (bỏ CO., LTD, COMPANY…) thì chọn
// NCU đó; không thì NCU theo mã SAP đã có, chỉ khi chắc (≥ 60% số mã biết NCU, hơn hẳn NCU thứ hai); còn lại để trống.
const CHU_CTY = new Set("co ltd limited company corp corporation inc llc trading industrial industry vietnam viet nam jsc joint stock cong ty tnhh cty international group enterprise the of and".split(" "));
const loiTen = (s: string) =>
  ` ${(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !CHU_CTY.has(w))
    .join(" ")} `;
// 10/11/2026 (file NGUỒN NCU version2): các NCU con FAYU cùng tên thanh toán "FUJIAN FAYU IMPORT AND EXPORT TRADING CO., LTD" —
// nhiều NCU cùng nhóm khớp dài như nhau thì chọn NCU chung của nhóm ("FAYU - 41000163"), không lấy NCU con đầu tiên theo ABC.
export function khopNccFile(nccFile: string | undefined, ds: Ncc[]): Ncc | null {
  const f = loiTen(nccFile || "");
  // 14/11/2026: tên viết liền / tách khác nhau ("SOUNDWORLD ENTERPRISE" trên file, "SOUND WORLD" trong danh mục) — so thêm bản bỏ
  // dấu cách (tên ≥ 5 chữ cái để không khớp bừa tên ngắn).
  const fLien = f.replace(/ /g, "");
  let best: Ncc[] = [];
  let dai = 0;
  for (const n of ds) {
    let k = 0;
    for (const x of [loiTen(n.ten), loiTen(n.tenDayDu || "")]) {
      if (x.trim().length >= 3 && f.includes(x) && x.length > k) k = x.length;
      const lien = x.replace(/ /g, "");
      if (lien.length >= 5 && fLien.includes(lien) && x.length > k) k = x.length;
    }
    if (!k || k < dai) continue;
    if (k > dai) best = [n];
    else best.push(n);
    dai = k;
  }
  if (best.length < 2) return best[0] || null;
  const nhom = (best[0].nhom || "").trim();
  if (nhom && best.every((n) => (n.nhom || "").trim() === nhom)) {
    const chung = ds.find((n) => (n.nhom || "").trim() === nhom && loiTen(n.ten) === loiTen(nhom));
    if (chung) return chung;
  }
  return best[0];
}
export function nccChac(ds: PhieuNhapGoiY["ncc"] | undefined): { ma: string; ten: string } | null {
  if (!ds?.length) return null;
  const tong = ds.reduce((s, n) => s + n.n, 0);
  return ds[0].n >= tong * 0.6 && (ds.length < 2 || ds[0].n > ds[1].n) ? ds[0] : null;
}
export function nccLuaChon(goiY: PhieuNhapGoiY | null, dsNcc: Ncc[], ncc: string) {
  const seen = new Set<string>();
  const out: { value: string; label: string }[] = [];
  for (const n of [...(goiY?.ncc || []), ...dsNcc]) {
    if (!n.ten && !n.ma) continue;
    const v = nccVal(n.ma || "", n.ten || "");
    if (seen.has(v)) continue;
    seen.add(v);
    out.push({ value: v, label: nccText(n.ten, n.ma) });
  }
  if (ncc && !seen.has(ncc)) out.unshift({ value: ncc, label: nccText(nccTach(ncc).ten, nccTach(ncc).ma) });
  return out;
}

// ───────────────────────── Bảng dòng sửa được ─────────────────────────
// Bảng rộng hơn khung trên màn hình nhỏ: cột #, Mã SAP ghim bên trái, nút Xoá ghim bên phải khi cuộn ngang.
const O = "h-9 rounded-lg border border-[#D5DDD8] bg-white px-2 text-[14px] focus:border-[#0B6B3A] focus:outline-none disabled:bg-[#F3F5F4] disabled:text-[#8A948F]";
const O_LOI = "border-[#E8A27A] bg-[#FFF5EC]";
const TH_S = "whitespace-nowrap px-1.5 py-3 text-left text-[13px] font-semibold text-[#5B6660]";
const GHIM_TRAI = "sticky z-[1] bg-inherit";
const GHIM_PHAI = "sticky right-0 z-[1] bg-inherit shadow-[inset_1px_0_0_#E3E8E5]";
type CotChu = "po" | "mau" | "slGoc" | "dvtGoc" | "kho" | "lot" | "soCay" | "soTem" | "donGia" | "thanhTien" | "tienTe" | "nccGoc" | "size";

export function BangSuaDong({
  rows,
  onChange,
  xemGia,
  goiY,
  dsNcc = [],
}: {
  rows: DongSua[];
  onChange: (rows: DongSua[]) => void;
  xemGia: boolean;
  goiY: PhieuNhapGoiY | null;
  dsNcc?: Ncc[];
}) {
  const sua = (key: string, f: (r: DongSua) => DongSua) => onChange(rows.map((r) => (r.key === key ? f(r) : r)));
  const dat = (key: string, k: CotChu, v: string) => sua(key, (r) => ({ ...r, [k]: v }));
  // Đổi mã: tên chưa gõ tay thì theo danh mục của mã mới (về lại mã cũ thì tên cũ).
  const doiMa = (key: string, v: string) =>
    sua(key, (r) => {
      const ma = v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
      return { ...r, ma, ten: r.tenTay ? r.ten : r.goc && ma === r.goc.ma ? r.goc.ten : null };
    });
  const them = () => {
    const cuoi = rows[rows.length - 1];
    onChange([...rows, { ...DONG_TRONG, key: `m${++dem}`, dvtGoc: cuoi?.dvtGoc || "", tienTe: cuoi?.tienTe || "" }]);
  };
  const xoa = (r: DongSua) => (r.thuTu == null ? onChange(rows.filter((x) => x.key !== r.key)) : sua(r.key, (x) => ({ ...x, xoa: !x.xoa })));
  // Cột NCU gốc (7/11/2026): hiện khi chứng từ có cột NCU GỐC (có dòng ghi); tên không có trong danh mục NCU thì viền cam.
  const coGoc = rows.some((r) => r.nccGoc.trim());
  // Cột Size (7/11/2026) khi có dòng ghi size; cột thêm = tiêu đề các cột chưa ghép có dữ liệu (chỉ xem).
  const coSize = rows.some((r) => r.size.trim());
  const cotThem = [...new Set(rows.flatMap((r) => Object.keys(r.them || {})))];
  const tenNcc = new Set(dsNcc.flatMap((n) => [n.ten, n.tenDayDu || ""]).map((t) => t.trim().toUpperCase()).filter(Boolean));

  const cot: [string, boolean][] = [
    ["#", true],
    ["Mã SAP", false],
    ["Tên vật tư", false],
    ...(coGoc ? ([["NCU gốc", false]] as [string, boolean][]) : []),
    ["Màu", false],
    ...(coSize ? ([["Size", false]] as [string, boolean][]) : []),
    ["PO", false],
    ["SL chứng từ", true],
    ["ĐVT", false],
    ["Quy ra", true],
    ["Khổ", false],
    ["Lot", false],
    ["Số cây", true],
    ...(xemGia ? ([["Đơn giá", true], ["Thành tiền", true], ["Tiền tệ", false]] as [string, boolean][]) : []),
    ...cotThem.map((h) => [h, false] as [string, boolean]),
    ["", false],
  ];
  let stt = 0;
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-xl border border-[#E3E8E5]">
        <table className="w-full min-w-max">
          <thead>
            <tr className="bg-[#F6F8F7]">
              {cot.map(([h, phai], i) => (
                <th
                  key={`${h}${i}`}
                  className={`${TH_S} ${phai ? "text-right" : ""} ${
                    i === 0 ? `${GHIM_TRAI} left-0 w-9 pl-3` : i === 1 ? `${GHIM_TRAI} left-9 shadow-[inset_-1px_0_0_#E3E8E5]` : i === cot.length - 1 ? GHIM_PHAI : ""
                  }`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const bo = boQua(r);
              const so = r.xoa || bo ? null : ++stt;
              const dm = goiY?.ma[r.ma];
              const q = quyRa(r, dm?.dvt || "");
              const loi = so ? loiDong(r, xemGia) : "";
              const ten = r.ten ?? dm?.ten ?? "";
              // 10/11/2026: mã chưa có tên trong danh mục (vật tư mới về) → ô hiện sẵn tên trên chứng từ (chữ đậm như ô thường, trước đây
              // là chữ gợi ý xám — người dùng tưởng hệ thống không đọc được). Chỉ đổi cách hiện: ô vẫn trống thì lưu ra tên chứng từ.
              const tenHien = ten || (r.ten == null ? r.tenCt : "");
              const off = r.xoa;
              const mauLech = mauLechTen(r, goiY);
              const o = (k: CotChu, w: string, label: string, opt: { phai?: boolean; loi?: boolean; so?: boolean; list?: string } = {}) => (
                <input
                  value={r[k]}
                  onChange={(e) => dat(r.key, k, e.target.value.slice(0, k === "mau" || k === "nccGoc" ? 120 : 60))}
                  disabled={off}
                  inputMode={opt.so ? "decimal" : undefined}
                  list={opt.list}
                  aria-label={`${label} dòng ${so ?? ""} ${r.ma}`.trim()}
                  className={`${O} ${w} ${opt.phai ? "text-right tabular-nums" : ""} ${opt.loi && !off ? O_LOI : ""}`}
                />
              );
              return (
                <tr key={r.key} className={`border-t border-[#EEF1EF] align-top ${bo ? "bg-[#FFF5F3]" : off ? "bg-[#F6F7F6]" : "bg-white"}`}>
                  <td className={`${GHIM_TRAI} left-0 w-9 py-3.5 pl-3 pr-1.5 text-right text-[13px] tabular-nums text-[#5B6660]`}>{so ?? ""}</td>
                  <td className={`${GHIM_TRAI} left-9 px-1.5 py-1.5 shadow-[inset_-1px_0_0_#E3E8E5]`}>
                    <input
                      value={r.ma}
                      onChange={(e) => doiMa(r.key, e.target.value)}
                      disabled={off}
                      placeholder="Mã 10 ký tự"
                      aria-label={`Mã SAP dòng ${so ?? ""}`.trim()}
                      className={`${O} ${CODE} w-[124px] text-[16px] font-bold placeholder:font-normal ${off ? "line-through" : ""} ${!MA_SAP_RE.test(r.ma) && !off ? O_LOI : ""}`}
                    />
                    <span className="mt-1 block max-w-[124px] text-[12px] leading-snug text-[#5B6660]">
                      {bo ? (
                        <span className="font-semibold text-[#B42318]">{r.loiFile}, bỏ qua — gõ đúng mã để lấy dòng này</span>
                      ) : off ? (
                        <span className="font-semibold text-[#9A3412]">Xoá khi lưu{r.daIn ? `, kèm ${r.daIn} tem đã in` : ""}</span>
                      ) : r.thuTu != null ? (
                        r.daIn ? (
                          `Đã in ${r.daIn} tem${r.daNhap ? `, ${r.daNhap} đã nhập kho` : ""}`
                        ) : (
                          "Chưa in tem"
                        )
                      ) : r.tuFile ? (
                        `Dòng ${r.dongExcel} trên file`
                      ) : (
                        "Dòng thêm"
                      )}
                      {loi && <span className="block font-semibold text-[#B42318]">{loi.charAt(0).toUpperCase() + loi.slice(1)}</span>}
                      {doiTrenTem(r, goiY) && <span className="block font-semibold text-[#B45309]">{r.daIn} tem cần in lại</span>}
                    </span>
                  </td>
                  <td className="px-1.5 py-1.5">
                    <input
                      value={tenHien}
                      onChange={(e) => sua(r.key, (x) => ({ ...x, ten: e.target.value.slice(0, 300), tenTay: true }))}
                      disabled={off}
                      placeholder={r.tenCt || "Tên vật tư"}
                      title={tenHien}
                      aria-label={`Tên vật tư dòng ${so ?? ""}`.trim()}
                      className={`${O} w-[200px]`}
                    />
                    {r.tenCt && r.tenCt !== tenHien && (
                      <span className="mt-1 block max-w-[200px] truncate text-[12px] text-[#5B6660]" title={r.tenCt}>
                        Chứng từ: {r.tenCt}
                      </span>
                    )}
                  </td>
                  {coGoc && (
                    <td className="px-1.5 py-1.5">
                      {o("nccGoc", "w-[170px]", "NCU gốc", { list: "kho-ncc-goc", loi: !!r.nccGoc.trim() && !tenNcc.has(r.nccGoc.trim().toUpperCase()) })}
                      {!!r.nccGoc.trim() && !tenNcc.has(r.nccGoc.trim().toUpperCase()) && !off && (
                        <span className="mt-1 block max-w-[170px] text-[12px] font-semibold text-[#B45309]">Chưa có trong danh mục NCU</span>
                      )}
                    </td>
                  )}
                  <td className="px-1.5 py-1.5">
                    {o("mau", "w-[120px]", "Màu", { loi: !!mauLech })}
                    {mauLech && !off && (
                      <span className="mt-1 block max-w-[120px] text-[12px] font-semibold leading-snug text-[#B45309]">Tên vật tư ghi màu {mauLech}, kiểm tra có sửa nhầm dòng</span>
                    )}
                  </td>
                  {coSize && <td className="px-1.5 py-1.5">{o("size", "w-[64px]", "Size")}</td>}
                  <td className="px-1.5 py-1.5">{o("po", "w-[112px]", "PO")}</td>
                  <td className="px-1.5 py-1.5">{o("slGoc", "w-[88px]", "Số lượng chứng từ", { phai: true, so: true, loi: !((docSo(r.slGoc) ?? 0) > 0) })}</td>
                  <td className="px-1.5 py-1.5">{o("dvtGoc", "w-[58px]", "Đơn vị", { list: "kho-dvt" })}</td>
                  <td className="whitespace-nowrap px-1.5 py-3 text-right text-[14px] tabular-nums">
                    {q.sl != null && (
                      <>
                        <b>{fmtQty(q.sl)}</b> <span className="text-[12.5px] text-[#5B6660]">{q.dvt}</span>
                      </>
                    )}
                    {!r.dvtGoc.trim() && q.dvt && <span className="block text-[12px] text-[#5B6660]">ĐVT theo danh mục</span>}
                  </td>
                  <td className="px-1.5 py-1.5">{o("kho", "w-[64px]", "Khổ")}</td>
                  <td className="px-1.5 py-1.5">{o("lot", "w-[84px]", "Lot")}</td>
                  <td className="px-1.5 py-1.5">{o("soCay", "w-[56px]", "Số cây", { phai: true, so: true, loi: !!r.soCay.trim() && !((docSo(r.soCay) ?? 0) > 0) })}</td>
                  {xemGia && <td className="px-1.5 py-1.5">{o("donGia", "w-[90px]", "Đơn giá", { phai: true, so: true, loi: !!r.donGia.trim() && docSo(r.donGia) == null })}</td>}
                  {xemGia && <td className="px-1.5 py-1.5">{o("thanhTien", "w-[104px]", "Thành tiền", { phai: true, so: true, loi: !!r.thanhTien.trim() && docSo(r.thanhTien) == null })}</td>}
                  {xemGia && <td className="px-1.5 py-1.5">{o("tienTe", "w-[58px]", "Tiền tệ", { list: "kho-tien-te" })}</td>}
                  {cotThem.map((h) => (
                    <td key={h} className="max-w-[220px] px-2 py-3 text-[13px] text-[#3F4A44]" title={r.them?.[h] || ""}>
                      <span className="line-clamp-2">{r.them?.[h] || ""}</span>
                    </td>
                  ))}
                  <td className={`${GHIM_PHAI} px-1.5 py-1.5 pr-3 text-right`}>
                    <button
                      type="button"
                      onClick={() => xoa(r)}
                      disabled={!off && r.daNhap > 0}
                      title={!off && r.daNhap > 0 ? "Dòng có tem đã nhập kho, không xoá được" : undefined}
                      className={`min-h-9 whitespace-nowrap rounded-lg px-2.5 text-[13.5px] font-semibold disabled:cursor-not-allowed disabled:text-[#A7B0AB] disabled:hover:bg-transparent ${
                        off ? "text-[#0B6B3A] hover:bg-[#EEF7F1]" : "text-[#9A3412] hover:bg-[#FFF5EC]"
                      }`}
                    >
                      {off ? "Hoàn tác" : "Xoá"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="px-5 py-6 text-center text-[14px] text-[#5B6660]">Chưa có dòng nào. Bấm Thêm dòng để gõ mã SAP và số lượng.</p>}
      </div>
      <button type="button" onClick={them} className={`${BTN_LINE} min-h-10 px-4 text-[14px]`}>
        Thêm dòng
      </button>
      <datalist id="kho-dvt">
        {["M", "YD", "KG", "PCS", "ROLL", "SET", "PR"].map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
      <datalist id="kho-tien-te">
        {["USD", "VND"].map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
      {coGoc && (
        <datalist id="kho-ncc-goc">
          {[...new Set(dsNcc.map((n) => n.ten))].map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      )}
    </div>
  );
}

// ───────────────────────── Sửa chứng từ đã lưu ─────────────────────────
export function SuaChungTuModal({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: (p: PhieuNhapChiTiet, inLai: number, khongDoi: boolean, tuNhap: TuNhapBaoThieu[]) => void }) {
  const [p, setP] = useState<PhieuNhapChiTiet | null>(null);
  const [dsNcc, setDsNcc] = useState<Ncc[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([fetchPhieuNhapChiTiet(id), fetchNcc().catch(() => [] as Ncc[])])
      .then(([x, n]) => {
        setP(x);
        setDsNcc(n);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được chứng từ"));
  }, [id]);
  return (
    <Modal label={`Sửa chứng từ ${p?.soChungTu || ""}`.trim()} onClose={onClose} full>
      {p ? (
        <SuaForm p={p} dsNcc={dsNcc} onClose={onClose} onSaved={onSaved} />
      ) : (
        <div className="p-5">{error ? <Bao loi>{error}</Bao> : <Spin />}</div>
      )}
    </Modal>
  );
}

function SuaForm({ p, dsNcc, onClose, onSaved }: { p: PhieuNhapChiTiet; dsNcc: Ncc[]; onClose: () => void; onSaved: (p: PhieuNhapChiTiet, inLai: number, khongDoi: boolean, tuNhap: TuNhapBaoThieu[]) => void }) {
  const xemGia = p.xemGia;
  const [soCt, setSoCt] = useState(p.soChungTu);
  const [ngay, setNgay] = useState(p.ngayChungTu || "");
  const [ncc, setNcc] = useState(p.nccTen || p.nccMa ? nccVal(p.nccMa, p.nccTen) : "");
  const [ghiChu, setGhiChu] = useState(p.ghiChu || "");
  const [rows, setRows] = useState<DongSua[]>(() => p.dong.map(tuPhieuDong));
  const [goiY, setGoiY] = useState<PhieuNhapGoiY | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tên / ĐVT theo danh mục cho mã đang gõ + kiểm tra trùng mã invoice với chứng từ khác.
  const masKey = [...new Set(rows.filter((r) => MA_SAP_RE.test(r.ma)).map((r) => r.ma))].join(",");
  useEffect(() => {
    if (!masKey) return;
    const t = setTimeout(() => {
      const n = ncc ? nccTach(ncc) : null;
      goiYPhieuNhap({ mas: masKey.split(","), soChungTu: soCt.trim(), ...(n ? { nccMa: n.ma, nccTen: n.ten } : {}) })
        .then(setGoiY)
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [masKey, soCt, ncc]);
  const nccOptions = useMemo(() => nccLuaChon(goiY, dsNcc, ncc), [goiY, dsNcc, ncc]);

  const trung = goiY?.trung && goiY.trung.id !== p.id ? goiY.trung : null;
  const { gui, loi } = kiemTra(rows, xemGia);
  const thieu = !soCt.trim() ? "Nhập mã invoice" : !/^\d{4}-\d{2}-\d{2}$/.test(ngay) ? "Chọn ngày chứng từ" : !gui.length ? "Chứng từ phải còn ít nhất 1 dòng" : loi;
  // Ngày in trên tem đã đổi riêng ở Phiếu nhập thì đổi ngày chứng từ không đụng tem.
  const ngayRieng = !!p.ngayTem && p.ngayTem !== p.ngayChungTu;
  const doiNgay = ngay !== (p.ngayChungTu || "") && !ngayRieng;
  const soInLai = rows.filter((r) => !r.xoa && r.daIn > 0 && (doiNgay || doiTrenTem(r, goiY))).reduce((s, r) => s + r.daIn, 0);
  const xoaDong = rows.filter((r) => r.xoa);

  async function luu() {
    if (thieu || trung || busy) return;
    const canh = [
      ...gui
        .map((r, i) => ({ r, i, ten: mauLechTen(r, goiY) }))
        .filter((x) => x.ten)
        .map((x) => `• Dòng ${x.i + 1} ${x.r.ma}: màu mới ${x.r.mau.trim()} nhưng tên vật tư ghi màu ${x.ten}. Có sửa nhầm dòng không?`),
      ...xoaDong.filter((r) => r.daIn > 0).map((r) => `• Xoá dòng ${r.goc?.ma || r.ma} kèm ${r.daIn} tem đã in (chưa nhập kho)`),
      ...(soInLai ? [`• ${soInLai} tem đã in đổi mã / tên / màu / ngày: bên kho cần in lại`] : []),
    ];
    if (canh.length && !confirm(`Lưu thay đổi chứng từ ${soCt.trim()}?\n\n${canh.join("\n")}`)) return;
    setBusy(true);
    setError(null);
    try {
      const n = nccTach(ncc);
      const r = await suaPhieuNhap(p.id, {
        soChungTu: soCt.trim(),
        ngayChungTu: ngay,
        nccMa: n.ma,
        nccTen: n.ten,
        ghiChu: ghiChu.trim(),
        dong: gui.map((x) => ({ thuTu: x.thuTu, ...dongGui(x, goiY) })),
      });
      onSaved(r.phieu, r.inLai, r.khongDoi, r.tuNhap);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
      setBusy(false);
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <p className="text-[14px] text-[#3F4A44]">
          Phiếu <b className={`${CODE} text-[16px]`}>{p.maPhieu}</b>
          {p.fileName ? `, file ${p.fileName}` : ""}. Tải lên: {p.createdByName}, {fmtDateTime(p.createdAt)}.
          {p.soTem > 0 && ` Đã in ${p.soTem} tem, ${p.soTemNhap} tem đã nhập kho.`}
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="text-[13px] font-semibold text-[#3F4A44]">
              Mã invoice (số chứng từ)<span className="text-[#C2410C]"> *</span>
            </span>
            <input
              value={soCt}
              onChange={(e) => setSoCt(e.target.value.slice(0, 80))}
              aria-invalid={!soCt.trim()}
              className={`mt-1 min-h-10 w-full rounded-xl border bg-white px-3.5 text-[14px] font-semibold focus:outline-none ${soCt.trim() ? "border-[#D5DDD8] focus:border-[#0B6B3A]" : "border-2 border-[#E8A27A] bg-[#FFF5EC]"}`}
            />
          </label>
          <label className="block">
            <span className="text-[13px] font-semibold text-[#3F4A44]">
              Ngày chứng từ<span className="text-[#C2410C]"> *</span>
            </span>
            <NgayInput
              value={ngay}
              onChange={setNgay}
              className="mt-1 min-h-10 w-full rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[14px] focus:border-[#0B6B3A] focus:outline-none"
            />
            <span className={`mt-1 block text-[12.5px] ${doiNgay && p.soTem ? "font-semibold text-[#B45309]" : "text-[#5B6660]"}`}>
              {ngayRieng ? `Tem in ngày riêng ${ngayVN(p.ngayTem)} (đổi ở Phiếu nhập)` : ngay ? `In dưới QR: ${ngayVN(ngay)}` : ""}
              {doiNgay && p.soTem ? ", tem đã in cần in lại" : ""}
            </span>
          </label>
          <div className="block">
            <span className="text-[13px] font-semibold text-[#3F4A44]">Nhà cung ứng</span>
            <FilterSelect value={ncc} onChange={setNcc} label="Nhà cung ứng" options={nccOptions} allLabel="Chọn nhà cung ứng" className="mt-1 w-full" onTay={(q) => setNcc(nccVal("", q.toUpperCase()))} />
          </div>
          <label className="block">
            <span className="text-[13px] font-semibold text-[#3F4A44]">Ghi chú</span>
            <input
              value={ghiChu}
              onChange={(e) => setGhiChu(e.target.value.slice(0, 300))}
              placeholder="Không bắt buộc"
              className="mt-1 min-h-10 w-full rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[14px] focus:border-[#0B6B3A] focus:outline-none"
            />
          </label>
        </div>

        {trung && (
          <div className="flex items-start gap-2 rounded-xl border border-[#F3C9A8] bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">
            <IconAlertTriangle size={18} className="mt-px shrink-0" />
            Chứng từ {soCt.trim()} của {nccText(nccTach(ncc).ten, nccTach(ncc).ma) || "NCU này"} đã có (phiếu {trung.maPhieu}, {trung.createdByName}). Đổi mã invoice hoặc NCU
            khác mới lưu được.
          </div>
        )}

        <BangSuaDong rows={rows} onChange={setRows} xemGia={xemGia} goiY={goiY} dsNcc={dsNcc} />
        <p className="text-[13px] text-[#5B6660]">
          Số lượng ghi như trên chứng từ, yard tự quy ra mét (× 0,9144). Dòng đã in tem: tem đổi theo; đổi mã SAP, tên, màu hoặc ngày thì tem cần in lại (bên kho in
          ở web kho). Xoá dòng: tem chưa nhập kho xoá theo, dòng có tem đã nhập kho không xoá được.
        </p>
        {error && <Bao loi>{error}</Bao>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E3E8E5] px-5 py-3.5">
        <span className="mr-auto text-[13.5px] text-[#3F4A44]">
          <b>{gui.length}</b> dòng
          {xoaDong.length > 0 && <span className="font-semibold text-[#9A3412]">, xoá {xoaDong.length} dòng</span>}
          {soInLai > 0 && <span className="font-semibold text-[#B45309]">, {soInLai} tem sẽ cần in lại</span>}
          {thieu && !trung && <span className="text-[#B45309]">. {thieu}</span>}
        </span>
        <button type="button" onClick={onClose} className={BTN_LINE}>
          Huỷ
        </button>
        <button type="button" onClick={luu} disabled={!!thieu || !!trung || busy} className={BTN_MAIN}>
          {busy && <IconLoader2 size={18} className="animate-spin" />} Lưu
        </button>
      </div>
    </>
  );
}
