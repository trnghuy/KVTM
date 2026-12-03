import * as XLSX from "xlsx";

// Đọc chứng từ nhập của NCU (invoice / packing list / bảng kê giao hàng — .xls, .xlsx) ngay trên trình duyệt (31/10/2026).
// Mỗi NCU 1 mẫu: dòng tiêu đề nằm chỗ khác nhau, tên cột khác nhau (SAP CODE / SAP / MÃ SAP; Order Q'ty / Qty / S.LƯỢNG…).
// Máy dò dòng tiêu đề + cột theo tên; mẫu lạ không dò được thì người dùng ghép cột tay — cách ghép lưu trên máy chủ theo chữ
// ký dòng tiêu đề, lần sau tự dùng. Số chứng từ, ngày chứng từ dò trong các ô phía trên bảng ("INVOICE NO.:…", ô dưới nhãn
// "Invoice No. and Date", "(Số: …)") và cả cuối trang (bảng kê ghi "Ngày 22 tháng 10 năm 2026"). Yard đổi sang mét
// (× 0,9144, 2 số lẻ), giữ số gốc để đối chiếu. Giá (đơn giá, thành tiền) đọc để lưu riêng cho nhóm quản trị.
// 2/11/2026 — chứng từ nội địa: "Phiếu xuất kho" mẫu 02-VT (MISA) của NCU trong nước: không có cột mã SAP (cột "Mã số" là mã
// riêng của NCU), mã SAP ghi trong ngoặc ở tên hàng "(P12ST2DH94)" → lấy mã trong tên; số chứng từ "Số: KG-53" (bỏ "Mẫu số");
// "Đơn đặt hàng" là PO; ghi chú "1c" = 1 cây; bỏ dòng đánh số cột A / B / C / 1 / 2…; khổ đọc từ tên (k44").
// 3/11/2026 — chứng từ của các NCU khác (HAIFEI, JinLing, Redway, DLR, AN, BQ, 享笙, Aosion…): mỗi nơi đặt mã SAP một kiểu
// (cột không tên, cột REMARK / 備注, cột "Lot NO", ghi chung ô với PO "3120111191-S / P12SS12072", tiêu đề đặt nhầm PO ↔ SAP)
// → khi dò theo tên cột không ra mã nào thì dò theo NỘI DUNG: cột có nhiều mã SAP nhất là cột mã, cột có số PO 31xxxxxxxx là
// cột PO; dòng tiêu đề là dòng phía trên dòng mã đầu tiên khớp được nhiều tên cột nhất, ghép cả dòng tiêu đề phụ bên dưới
// ("Q'TY" + "YARDS", "數 量(SF)"). Tên cột số lượng nhận thêm kiểu kèm đơn vị ("Qty (yd)", "Số lượng (Y)", "CTN QTY", cột "Yard");
// đơn vị đọc cả trong tên cột; LM = mét, SQFT = SF. Bỏ dòng phí (dyeing fee, FOB cost) và dòng tổng không có mã.
// 4/11/2026 — chứng từ "file Phần 2": tiêu đề "Q'ty" gộp nhiều ô (số lượng ở ô bên cạnh, ô đầu ghi đơn vị 54"xYd) → dời cột;
// bảng không có dòng tiêu đề (bảng kê "BẢNG CHI TIẾT XH") → đoán cột theo nội dung; "QUANT."; da thuộc lấy cột "(SQ.FT)" thay
// "QTY (SKIN)"; dòng "COLOR : …" lấy tên hàng / PO ở dòng phía trên; đơn vị ghi ở dòng tổng ("3YD"); giá "$2.61"; mã SAP phải có
// ít nhất 2 chữ số ("WATERPROOF" không phải mã). File không có mã SAP nào vẫn mở bảng (dòng đỏ "Thiếu mã SAP", gõ mã thì lưu).
// PDF có chữ đọc bằng pdf.js (khoNhapPdf.ts: dựng lại bảng theo toạ độ chữ, mỗi trang 1 sheet); PDF scan / ảnh chụp: báo dùng
// Dán dữ liệu. File TEMPLATE yêu cầu xuất: báo nhầm mục.

export const NHAP_COT = [
  ["ma", "Mã SAP", true],
  ["sl", "Số lượng", true],
  ["dvt", "Đơn vị tính", false],
  ["po", "PO / đơn hàng", false],
  ["ten", "Tên hàng", false],
  ["mau", "Màu", false],
  ["kho", "Khổ", false],
  ["lot", "Lot nhuộm", false],
  ["soCay", "Số cây / cuộn", false],
  ["donGia", "Đơn giá", false],
  ["thanhTien", "Thành tiền", false],
  // 7/11/2026: cột "NCU GỐC" ở rìa phải chứng từ của NCU trung gian (FUJIAN FAYU) — NCU thật của từng dòng.
  ["nccGoc", "NCU gốc", false],
  // 7/11/2026: cột Size (invoice HANG TAI — cùng mã nhiều size, mỗi size 1 dòng).
  ["size", "Size", false],
] as const;
export type NhapCot = (typeof NHAP_COT)[number][0];
// sub = số dòng tiêu đề phụ ngay dưới dòng tiêu đề (ghép vào tên cột, không phải dòng hàng).
export type NhapMap = { header: number; sub?: number; cols: Partial<Record<NhapCot, number>> };
// map null = không dò được dòng tiêu đề / cột bắt buộc → ghép tay. daLuu: dùng cách ghép đã lưu.
// soMaDvt = số dòng có mã SAP và có đơn vị (để chọn sheet invoice có đơn vị thay vì packing list không ghi đơn vị).
// soP12 = số dòng có mã SAP bắt đầu P12 (mã của công ty) — sheet có mã P12 được chọn trước sheet chỉ có mã riêng NCU trùng dạng.
export type NhapSheet = { name: string; aoa: unknown[][]; map: NhapMap | null; daLuu: boolean; soMa: number; soMaDvt?: number; soP12?: number };
export type NhapDong = {
  dongExcel: number;
  po: string;
  ma: string;
  loi: string;
  tenCt: string;
  mau: string;
  slGoc: number;
  dvtGoc: string;
  sl: number;
  dvt: string;
  kho: string;
  lot: string;
  soCay: number | null;
  donGia: number | null;
  thanhTien: number | null;
  tienTe: string;
  nccGoc: string;
  size: string;
  // Cột có tiêu đề mà máy chưa ghép (Composition, Remark…) — chỉ hiện ở bảng xem lại, không lưu (7/11/2026).
  them: Record<string, string>;
};
export type NhapThongTin = { soChungTu: string; ngay: string; nccFile: string };
export type NhapMau = { sig: string; map: NhapMap; nccTen: string };

// Mã SAP: 10 ký tự, ký tự 4–5 là chữ, có ít nhất 2 chữ số (mọi mã trong kho đều vậy — chữ "WATERPROOF" không phải mã).
export const MA_SAP_RE = /^(?=(?:[A-Z]*\d){2})[A-Z0-9]{3}[A-Z]{2}[A-Z0-9]{5}$/;
const YARD_M = 0.9144;
const QUET_DONG = 80; // số dòng đầu sheet dò tìm dòng tiêu đề

const text = (v: unknown) => String(v ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
export const norm = (v: unknown) =>
  text(v)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const pad2 = (n: number) => String(n).padStart(2, "0");
const round2 = (n: number) => Math.round(n * 100) / 100;
export const cotChu = (c: number) => XLSX.utils.encode_col(c);

export function so(v: unknown): number | null {
  if (typeof v === "number") return isFinite(v) ? v : null;
  // Bỏ ký hiệu tiền ("$2.61", "US$ 433.52", "433.52 USD") — PDF ghi giá kèm ký hiệu.
  let s = text(v).replace(/\s/g, "").replace(/^(?:US\$|\$|USD|VND|¥|€)/i, "").replace(/(?:USD|VND|₫|đ)$/i, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/,/g, "");
  else s = s.replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

// Số lượng ghi kèm đơn vị trong cùng ô ("20.00 YD", "505.5SF" — PDF COSMO): số + đơn vị (đơn vị "" khi ô chỉ có số).
function soVaDv(v: unknown): { n: number | null; dv: string } {
  const n = so(v);
  if (n != null) return { n, dv: "" };
  const m = text(v).match(/^([\d.,]+)\s*([A-Za-z]{1,6}\.?)$/);
  return m ? { n: so(m[1]), dv: donVi(m[2]) } : { n: null, dv: "" };
}
const laSoDuong = (v: unknown) => (soVaDv(v).n ?? 0) > 0;

// Tên cột (đã bỏ dấu, chữ thường) → loại cột. Thứ tự quan trọng: giá trước đơn vị ("unit price" không phải "unit").
const ALIAS: [NhapCot, RegExp][] = [
  ["nccGoc", /^(ncu goc|ncc goc|nha cung ung goc|nha cung cap goc)$/],
  ["size", /^(size|sizes|size no|kich co|co giay)$/],
  ["ma", /^(sap|sap code|sap no|sap ma|ma sap|ma vat tu|mtr code|material code|item code|sap material|code sap|sap number|art no sap|mat code)$/],
  ["sl", /^(order q ty|q ty|qty|quantity|quant|qnty|s luong|so luong|sl|ship q ty|ship qty|shipped qty|delivery q ty|ctn qty)\b/],
  ["po", /^(order no|ord no|order number|don hang|don dat hang|so don hang|po|po no|so po|purchase order|p o|p o no|cust po mat po)$/],
  ["donGia", /^(unit price|don gia|d gia|price)\b/],
  ["thanhTien", /^(total amount|amount|thanh tien|subtotal|sub total)\b/],
  // "ROLL NO." là số thứ tự cuộn (1, 2, 6…), không phải số cây.
  ["soCay", /^(s cay|so cay|cay|rolls?(?! no\b)|rollers?|no roll|so cuon|cuon)\b/],
  ["lot", /^(lot nhuom|lot|dye lot|lot no)$/],
  ["kho", /^(k vai|kho vai|kho|width)\b|^spec width$|^(quy cach|qui cach)$/],
  ["dvt", /^(unit|dvt|don vi|don vi tinh|uom|u t)$/],
  ["mau", /^(colou?r|mau( sac)?|pantone|surface colou?r)\b/],
  ["ten", /^(material(?! composition)( color| description| name)?|descriptions? of goods|description|ten hang( mau)?|ten vat tu|ten san pham|san pham|item(?! code)|article|name of commodity)\b|^ten nhan hieu\b/],
];
// Cột chỉ ghi đơn vị ("Yard", "Mét") là cột số lượng — dùng khi không có cột tên kiểu Qty / Số lượng.
const SL_DON_VI = /^(yard|yards|yds|yd|meter|meters|met|mets|so met)\b/;
// Tên cột chữ Hán (phiếu giao hàng Yuda: 料号 | 品名规格 | 单位 | 数量) — so trên chữ gốc vì norm() bỏ chữ Hán.
const ALIAS_HAN: [NhapCot, RegExp][] = [
  ["ma", /料號|料号|物料編碼|物料编码|品號|品号/],
  ["ten", /品名|貨物名稱|货物名称/],
  ["dvt", /^(單位|单位)$/],
  ["sl", /數量|数量/],
];

// head: tên cột đã chuẩn hoá; goc: chữ gốc của ô tiêu đề (để dò tên cột chữ Hán).
function doCot(head: string[], goc: string[] = []): Partial<Record<NhapCot, number>> {
  const cols: Partial<Record<NhapCot, number>> = {};
  for (const [cot, re] of ALIAS) {
    const c = head.findIndex((h, i) => h && re.test(h) && !Object.values(cols).includes(i));
    if (c >= 0) cols[cot] = c;
  }
  for (const [cot, re] of ALIAS_HAN) {
    if (cols[cot] !== undefined) continue;
    const c = goc.findIndex((h, i) => h && re.test(h) && !Object.values(cols).includes(i));
    if (c >= 0) cols[cot] = c;
  }
  if (cols.sl === undefined) {
    const c = head.findIndex((h, i) => h && SL_DON_VI.test(h) && !Object.values(cols).includes(i));
    if (c >= 0) cols.sl = c;
  }
  // Da thuộc (Marc Steven Leather): "QTY (SKIN)" là số tấm, số lượng tính tiền ở cột "(SQ.FT)" → lấy cột SF.
  const cotSf = head.findIndex((h, i) => h && /\b(sq ft|sqft|sft)\b/.test(h) && !Object.values(cols).includes(i));
  if (cotSf >= 0 && (cols.sl === undefined || /\b(skins?|pcs|pc|hides?|tam)\b/.test(head[cols.sl]))) cols.sl = cotSf;
  // Màu nằm ở cột không tên ngay sau cột tên hàng ("Material & Color", "TÊN HÀNG - MÀU" gộp 2 ô) — ô tiêu đề thật sự trống (không
  // phải chữ Hán bị norm() bỏ, như 单位) và cột chưa dùng.
  if (cols.mau === undefined && cols.ten !== undefined && !head[cols.ten + 1] && !goc[cols.ten + 1] && !Object.values(cols).includes(cols.ten + 1)) {
    cols.mau = cols.ten + 1;
  }
  // Phiếu xuất kho nội địa: ghi chú "1c" / "2 cây" là số cây.
  if (cols.soCay === undefined) {
    const gc = head.findIndex((h, i) => h === "ghi chu" && !Object.values(cols).includes(i));
    if (gc >= 0) cols.soCay = gc;
  }
  return cols;
}

// Mã SAP ghi lẫn trong chữ ("Vải B10 k44" … (P12ST2DH94)"): token 10 ký tự đúng dạng, ưu tiên mã bắt đầu P12.
export function maTrong(v: unknown): string {
  const ds = (text(v).toUpperCase().match(/[A-Z0-9]+/g) || []).filter((t) => MA_SAP_RE.test(t));
  return ds.find((t) => t.startsWith("P12")) || ds[0] || "";
}
// Tên hàng bỏ phần mã SAP đã tách ra: "(P12ST2DH94)" / "P12ST2DH94" (cả dấu nối còn thừa: "PHOENIX-P12SL38362" → "PHOENIX").
const boMa = (ten: string, ma: string) =>
  ten
    .replace(new RegExp(`\\(\\s*${ma}\\s*\\)`, "i"), " ")
    .replace(new RegExp(`(?<![A-Z0-9])${ma}(?![A-Z0-9])`, "i"), " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-_/,;:]+|[\s\-_/,;:]+$/g, "")
    .trim();
// Dòng đánh số cột dưới tiêu đề (mẫu 02-VT: A | B | C | D | 1 | 2 | 3 | 4) — bỏ.
const laDongDanhSo = (row: unknown[]) => {
  const o = row.map(text).filter(Boolean);
  return o.length >= 3 && o.every((t) => /^[A-Z0-9]{1,2}$/i.test(t)) && o.some((t) => /^[A-Z]$/i.test(t));
};
// Số cây: số, hoặc chữ ghi chú "1c", "2 cây", "3 cuộn", "2 rolls".
function soCayCua(v: unknown): number | null {
  const n = so(v);
  // Số cây là số nguyên, không ký hiệu tiền ("$110.10983" ở cột ghi chú YUCHENG 6/11/2026 không phải số cây).
  if (n != null) return Number.isInteger(n) && !/[$¥€]/.test(text(v)) ? n : null;
  const m = text(v).match(/^(\d+)\s*(?:c|cay|cây|cuon|cuộn|roll|rolls)\.?$/i);
  return m ? Number(m[1]) : null;
}

// Tên cột = ô dòng tiêu đề + các ô dòng tiêu đề phụ bên dưới (đã chuẩn hoá; goc = true: chữ gốc, giữ chữ Hán).
function gopTieuDe(aoa: unknown[][], header: number, sub = 0, goc = false): string[] {
  const rows = aoa.slice(Math.max(0, header), header + 1 + sub);
  const n = Math.max(0, ...rows.map((r) => (r || []).length));
  return Array.from({ length: n }, (_, c) =>
    rows
      .map((r) => (typeof (r || [])[c] === "number" ? "" : goc ? text((r || [])[c]) : norm((r || [])[c])))
      .filter(Boolean)
      .join(" ")
  );
}

// Mã SAP trong 1 ô: cả ô đúng dạng, hoặc mã P12… lẫn trong chữ ngắn ("3120111191-S / P12SS12072").
function maTrongO(v: unknown): string {
  const t = text(v);
  if (!t || t.length > 60) return "";
  const goc = t.toUpperCase().replace(/[\s'’`"]/g, "");
  if (MA_SAP_RE.test(goc)) return goc;
  const m = maTrong(t);
  return m.startsWith("P12") ? m : "";
}
const PO_RE = /(^|[^0-9])3\d{9}([^0-9]|$)/;

// Dò bảng theo nội dung (khi dò theo tên cột không ra mã): cột mã = cột có nhiều ô mã SAP nhất; dòng tiêu đề = dòng phía trên
// dòng mã đầu tiên (tối đa 8 dòng) mà tên cột (ghép dòng tiêu đề phụ) khớp nhiều loại cột nhất, phải có cột số lượng.
function doTheoNoiDung(aoa: unknown[][]): NhapMap | null {
  const n = Math.min(aoa.length, 600);
  const dem = new Map<number, number>();
  const dau = new Map<number, number>();
  for (let r = 0; r < n; r++) {
    (aoa[r] || []).forEach((v, c) => {
      if (!maTrongO(v)) return;
      dem.set(c, (dem.get(c) || 0) + 1);
      if (!dau.has(c)) dau.set(c, r);
    });
  }
  if (!dem.size) return null;
  const cotMa = [...dem.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  const f = dau.get(cotMa)!;
  let best: { h: number; sub: number; cols: Partial<Record<NhapCot, number>>; score: number } | null = null;
  for (let h = f - 1; h >= Math.max(0, f - 8); h--) {
    if ((aoa[h] || []).filter((v) => text(v)).length < 2) continue;
    // Tiêu đề phụ = các dòng chữ liền dưới dòng tiêu đề; dừng ở dòng có số (dòng hàng chưa có mã "NEW", hoặc mã nằm trong ô chữ
    // dài) — dòng đó là dòng hàng, không ghép vào tên cột.
    let sub = 0;
    while (h + 1 + sub < f && !(aoa[h + 1 + sub] || []).some(laSoDuong)) sub++;
    const cols = doCot(gopTieuDe(aoa, h, sub), gopTieuDe(aoa, h, sub, true));
    if (cols.sl === undefined || cols.sl === cotMa) continue;
    const score = Object.keys(cols).length;
    if (!best || score > best.score) best = { h, sub, cols, score };
  }
  if (!best) return khongTieuDe(aoa, cotMa, f);
  const cols = { ...best.cols };
  for (const k of Object.keys(cols) as NhapCot[]) if (k !== "ten" && cols[k] === cotMa) delete cols[k];
  cols.ma = cotMa;
  // Cột PO theo nội dung (số 31xxxxxxxx) khi tên cột không ra hoặc cột đó không có số PO.
  const vung = aoa.slice(f, f + 60);
  const coPo = (c: number) => vung.filter((row) => PO_RE.test(text((row || [])[c]))).length;
  if (cols.po === undefined || !coPo(cols.po)) {
    const rong = Math.max(0, ...vung.map((r) => (r || []).length));
    const ung = [...Array(rong).keys()]
      .filter((c) => c !== cotMa && !Object.values(cols).includes(c))
      .map((c) => [c, coPo(c)] as const)
      .filter(([, k]) => k > 0)
      .sort((a, b) => b[1] - a[1])[0];
    if (ung) cols.po = ung[0];
    // PO ghi chung ô với mã ("3120111191-S / P12SS12072") → cột PO là chính cột mã.
    else if (coPo(cotMa)) cols.po = cotMa;
  }
  return { header: best.h, ...(best.sub > 0 ? { sub: best.sub } : {}), cols };
}

// Bảng không có dòng tiêu đề (bảng kê "BẢNG CHI TIẾT XH": mã SAP ngay từ dòng 1) → đoán cột theo nội dung các dòng có mã: số
// lượng = cột số đầu tiên bên phải cột mã; đơn vị = cột chữ ngắn ngay sau; đơn giá + thành tiền = 2 cột số kế tiếp khi thành
// tiền ≈ số lượng × đơn giá; tên + màu = 2 cột chữ bên phải cột mã; PO = cột có số 31xxxxxxxx. header = dòng trước dòng mã đầu.
function khongTieuDe(aoa: unknown[][], cotMa: number, f: number): NhapMap | null {
  const dong = aoa.slice(f, f + 200).filter((row) => maTrongO((row || [])[cotMa]));
  if (!dong.length) return null;
  const rong = Math.max(...dong.map((r) => r.length));
  const ty = (c: number, dk: (v: unknown) => boolean) => dong.filter((r) => dk(r[c])).length / dong.length;
  const laSo = laSoDuong;
  const phai = [...Array(rong).keys()].filter((c) => c > cotMa);
  const sl = phai.find((c) => ty(c, laSo) >= 0.8);
  if (sl === undefined) return null;
  const cols: Partial<Record<NhapCot, number>> = { ma: cotMa, sl };
  if (ty(sl + 1, (v) => !laSo(v) && !!donVi(v)) >= 0.8) cols.dvt = sl + 1;
  const [a, b] = phai.filter((c) => c > (cols.dvt ?? sl) && ty(c, laSo) >= 0.8);
  if (a !== undefined && b !== undefined && dong.every((r) => Math.abs((so(r[sl]) ?? 0) * (so(r[a]) ?? 0) - (so(r[b]) ?? 0)) <= Math.max(1, 0.02 * (so(r[b]) ?? 0)))) {
    cols.donGia = a;
    cols.thanhTien = b;
  }
  const [ten, mau] = phai.filter((c) => c < sl && ty(c, (v) => !!text(v) && !laSo(v)) >= 0.8);
  if (ten !== undefined) cols.ten = ten;
  if (mau !== undefined) cols.mau = mau;
  const po = [...Array(rong).keys()].find((c) => c !== cotMa && ty(c, (v) => PO_RE.test(text(v))) >= 0.8);
  if (po !== undefined) cols.po = po;
  return { header: f - 1, cols };
}

// Tiêu đề "Q'ty" gộp nhiều ô: cột theo tiêu đề không có số (ô đầu ghi đơn vị 54"xYd, số lượng nằm ở ô bên cạnh) → dời cột số lượng
// sang cột kế bên có số; ô tiêu đề cũ ghi đơn vị thì làm cột đơn vị.
function chinhCotSl(aoa: unknown[][], map: NhapMap): NhapMap {
  const { cols } = map;
  if (cols.sl === undefined) return map;
  const sl = cols.sl;
  const tu = map.header + 1 + (map.sub || 0);
  // Các dòng hàng: từ dưới tiêu đề tới dòng tổng đầu tiên (bỏ dòng phí; phía dưới là thông tin ngân hàng, ghi chú…).
  const vung = aoa.slice(tu, tu + 200);
  const het = vung.findIndex((row) => laDongTong(row || []) || /^(total|totally|grand total|tong cong)\b/.test(norm((row || []).find((v) => text(v)) ?? "")));
  const dong = (het >= 0 ? vung.slice(0, het) : vung).filter(
    (row) => row && (text(row[cols.ma ?? -1]) || text(row[cols.ten ?? -1])) && !laDongTongPhi(row)
  );
  if (!dong.length) return map;
  const nua = Math.ceil(dong.length / 2);
  const coSo = (c: number) => dong.filter((row) => laSoDuong(row[c])).length;
  const coChu = (c: number) => dong.filter((row) => text(row[c]) && soVaDv(row[c]).n == null).length;
  const dung = new Set(Object.values(cols));
  const moi: Partial<Record<NhapCot, number>> = { ...cols };
  if (!coSo(sl)) {
    const ke = [sl + 1, sl + 2, sl - 1].find((c) => c >= 0 && !dung.has(c) && coSo(c) >= nua);
    if (ke !== undefined) {
      moi.sl = ke;
      if (moi.dvt === undefined && dong.filter((row) => donVi(row[sl])).length >= nua) moi.dvt = sl;
    }
  }
  const head = gopTieuDe(aoa, map.header, map.sub || 0);
  // Chỉ xét các dòng hàng có số lượng (sheet dài như DLR có nhiều dòng khác bên dưới bảng).
  const coSl = dong.filter((row) => laSoDuong(row[moi.sl!]));
  // Cột PO theo nội dung (số 31xxxxxxxx) khi tên cột không ra ("SAMPLE PO#") hoặc cột đó không có số PO.
  const coPo = (c: number) => coSl.filter((row) => PO_RE.test(text(row[c]))).length;
  if (moi.po === undefined || !coPo(moi.po)) {
    const rong = Math.max(0, ...coSl.map((r) => r.length));
    const ung = [...Array(rong).keys()]
      .filter((c) => !Object.values(moi).includes(c))
      .map((c) => [c, coPo(c)] as const)
      .filter(([, k]) => k > 0)
      .sort((a, b) => b[1] - a[1])[0];
    if (ung) moi.po = ung[0];
  }
  // Cột "tên" theo tiêu đề chỉ ghi số thứ tự ("ITEM NO" = 1, 2… — Faure, hợp đồng HENAN) → cột tên khác (DESCRIPTION); không có
  // thì tên nằm chung ô với mã. Cột mã đang là cột tên (file không có mã SAP) thì đổi theo.
  if (moi.ten !== undefined && coSl.length && coSl.filter((row) => /^\d{1,3}$/.test(text(row[moi.ten!]))).length * 2 > coSl.length) {
    const reTen = ALIAS.find(([k]) => k === "ten")![1];
    const khac = head.findIndex((h, i) => h && i !== moi.ten && reTen.test(h) && !Object.values(moi).includes(i));
    const cu = moi.ten;
    if (khac >= 0) moi.ten = khac;
    else if (moi.ma !== undefined && moi.ma !== cu) moi.ten = moi.ma;
    if (moi.ma === cu && moi.ten !== cu) moi.ma = moi.ten;
  }
  // Ô màu không tên ngay sau tên hàng trống, màu thật ở cột kế tiếp ("Material & Color" gộp 3 ô) → dời cột màu.
  if (moi.mau !== undefined && !coChu(moi.mau) && !head[moi.mau + 1] && !Object.values(moi).includes(moi.mau + 1) && coChu(moi.mau + 1) >= nua) moi.mau += 1;
  // Cột "số cây" mà các dòng hàng ghi số tăng đều 1, 2, 3… là số thứ tự cuộn (18/11/2026, invoice MSL 2611038: tiêu đề "ROLL" /
  // "NO." tách 2 dòng, máy chỉ đọc chữ "ROLL" → 15 dòng thành 1+2+…+15 = 120 tem). Bỏ cột đó, mỗi dòng mặc định 1 cây.
  if (moi.soCay !== undefined && coSl.length >= 3) {
    const ds = coSl.map((row) => soCayCua(row[moi.soCay!]));
    if (ds.every((n, i) => n != null && (i === 0 || n === ds[i - 1]! + 1))) delete moi.soCay;
  }
  return { ...map, cols: moi };
}

export function chuKy(aoa: unknown[][], header: number): string {
  return (aoa[header] || [])
    .map((v, c) => [c, norm(v)] as const)
    .filter(([, v]) => v)
    .map(([c, v]) => `${c}:${v}`)
    .join("|")
    .slice(0, 2000);
}

// Dòng tiêu đề + cột: cách ghép đã lưu (khớp chữ ký) → dò theo tên cột → không có thì null.
function doMap(aoa: unknown[][], mau: NhapMau[]): { map: NhapMap | null; daLuu: boolean } {
  const n = Math.min(QUET_DONG, aoa.length);
  const daLuu = new Map(mau.map((m) => [m.sig, m.map]));
  for (let r = 0; r < n; r++) {
    const m = daLuu.get(chuKy(aoa, r));
    if (m) {
      // Cách ghép đã lưu trước khi có cột NCU GỐC (7/11/2026): vẫn nhận cột đó theo tên.
      const cols = { ...m.cols };
      if (cols.nccGoc === undefined) {
        const c = (aoa[r] || []).map(norm).findIndex((h, i) => h && ALIAS[0][1].test(h) && !Object.values(cols).includes(i));
        if (c >= 0) cols.nccGoc = c;
      }
      return { map: { header: r, cols }, daLuu: true };
    }
  }
  let theoTen: NhapMap | null = null;
  // File không có cột / ô mã SAP nào (4/11/2026): dòng tiêu đề đầu tiên có cột số lượng + tên hàng → vẫn đọc các dòng hàng (cột
  // mã = cột tên, dòng nào cũng "Thiếu mã SAP" — người dùng gõ mã ở bảng xem lại).
  let khongMa: NhapMap | null = null;
  for (let r = 0; r < n && !theoTen; r++) {
    const head = (aoa[r] || []).map(norm);
    const cols = doCot(head, (aoa[r] || []).map(text));
    if (cols.ma !== undefined && cols.sl !== undefined) theoTen = { header: r, cols };
    // Không có cột mã SAP nhưng tên hàng phía dưới có mã trong ngoặc (phiếu xuất kho nội địa) → lấy mã từ cột tên.
    else if (cols.ma === undefined && cols.sl !== undefined && cols.ten !== undefined && aoa.slice(r + 1, r + 40).some((row) => maTrong((row || [])[cols.ten!]))) {
      theoTen = { header: r, cols: { ...cols, ma: cols.ten } };
    } else if (!khongMa && cols.ma === undefined && cols.sl !== undefined && cols.ten !== undefined) khongMa = { header: r, cols: { ...cols, ma: cols.ten } };
  }
  // Dò theo tên cột ra mã thì dùng; không thì dò theo nội dung. Mã SAP của công ty đều bắt đầu P12 — cột có mã P12 được ưu tiên
  // hơn cột mã riêng của NCU trùng dạng mã SAP ("02KSHEM033").
  const coMa = (m: NhapMap, p12 = false) => docDong({ name: "", aoa, map: m, daLuu: false, soMa: 0 }, m).some((d) => !d.loi && (!p12 || d.ma.startsWith("P12")));
  const soDongMa = (m: NhapMap) => docDong({ name: "", aoa, map: m, daLuu: false, soMa: 0 }, m).filter((d) => !d.loi).length;
  if (theoTen) theoTen = chinhCotSl(aoa, theoTen);
  let theoNoiDung = doTheoNoiDung(aoa);
  if (theoNoiDung) theoNoiDung = chinhCotSl(aoa, theoNoiDung);
  if (theoTen && coMa(theoTen, true)) {
    // Tiêu đề nhiều tầng (PDF: "UNIT PRICE" / "(USD)" ở dòng khác) — dò theo nội dung ghép đủ các tầng; ra nhiều cột hơn mà không
    // ít dòng mã hơn thì dùng.
    if (theoNoiDung && coMa(theoNoiDung, true) && Object.keys(theoNoiDung.cols).length > Object.keys(theoTen.cols).length && soDongMa(theoNoiDung) >= soDongMa(theoTen)) {
      return { map: theoNoiDung, daLuu: false };
    }
    return { map: theoTen, daLuu: false };
  }
  if (theoNoiDung && coMa(theoNoiDung, true)) return { map: theoNoiDung, daLuu: false };
  if (theoTen && coMa(theoTen)) return { map: theoTen, daLuu: false };
  if (theoNoiDung && coMa(theoNoiDung)) return { map: theoNoiDung, daLuu: false };
  return { map: theoTen || theoNoiDung || (khongMa && chinhCotSl(aoa, khongMa)), daLuu: false };
}

// Đoán dòng tiêu đề cho bước ghép tay: dòng có ≥ 3 ô chữ ngay trên dòng đầu tiên có mã SAP.
export function doanDongTieuDe(aoa: unknown[][]): number {
  const n = Math.min(QUET_DONG, aoa.length);
  for (let r = 0; r < n; r++) {
    if ((aoa[r] || []).some((v) => MA_SAP_RE.test(text(v).toUpperCase().replace(/\s/g, "")))) {
      for (let h = r - 1; h >= Math.max(0, r - 6); h--) if ((aoa[h] || []).filter((v) => text(v)).length >= 3) return h;
      return Math.max(0, r - 1);
    }
  }
  return 0;
}

// Đơn vị: bỏ phần khổ (52", 57"x) → YD | M | mã khác viết hoa (PCS, KG…); "" = không rõ.
export function donVi(v: unknown): string {
  const s = text(v)
    .toUpperCase()
    .replace(/\d+(?:[.,]\d+)?\s*(?:"|''|”|″|INCH(?:ES)?\b|IN\b)\s*X?\s*/g, "")
    .replace(/[()]/g, " ")
    .trim();
  if (!s) return "";
  if (/^(Y|YD|YDS|YARD|YARDS)$/.test(s)) return "YD";
  if (/^(M|MET|MÉT|MTR|MTS|METER|METERS|METRE|METRES|LM|L\/M|LINEAR M)$/.test(s)) return "M";
  if (/^(SF|SQFT|SQ FT|SQ\.FT|SQ\. FT|SFT)$/.test(s)) return "SF";
  // Ô chỉ có số (YANI 9/11/2026: cột "ĐƠN VỊ" ghi lại số lượng 5) không phải đơn vị.
  return /^[A-Z0-9]{1,6}$/.test(s) && /[A-Z]/.test(s) ? s : "";
}
// Đơn vị ghi lệch cột (YANI 9/11/2026: chữ YARD nằm ở cột "KG"): ô đúng chữ yard / mét / SF ở cột chưa ghép của dòng. Không nhận
// "M" đứng một mình (dễ là size).
function dvtTrongHang(row: unknown[], dung: Set<number>): string {
  for (const [c, v] of row.entries()) {
    if (dung.has(c)) continue;
    const t = text(v).toUpperCase().replace(/[\s.]/g, "");
    if (/^(Y|YD|YDS|YARD|YARDS)$/.test(t)) return "YD";
    if (/^(MTR|MTRS|MTS|MET|METER|METERS|METRE|METRES)$/.test(t)) return "M";
    if (/^(SF|SQFT|SFT)$/.test(t)) return "SF";
  }
  return "";
}
export function khoVai(v: unknown): string {
  const m = text(v).match(/(\d+(?:[.,]\d+)?)\s*(?:"|''|”|″)/);
  if (m) return `${m[1].replace(",", ".")}"`;
  // Quy cách "độ dày*khổ" (YUCHENG: 0.8*54 → 54").
  const q = text(v).match(/^\s*\d+(?:[.,]\d+)?\s*[*xX×]\s*(\d{2})\s*$/);
  return q && Number(q[1]) >= 30 && Number(q[1]) <= 80 ? `${q[1]}"` : "";
}
// Dòng tổng ("Sub total:", "合計：", "Tổng cộng") — bỏ.
function laDongTong(row: unknown[]): boolean {
  return row.some((v) => {
    const t = text(v);
    if (!t || t.length > 30) return false;
    return /合計|合计|小计|小計/.test(t) || /^(tong cong|tong|cong|total|sub total|subtotal|say total|grand total)$/.test(norm(t));
  });
}
// Dòng không có mã SAP: dòng tổng dài ("TOTAL CX003 : PU leather 54"", "TOTALLY", "Amount:") hoặc dòng phí (Dyeing fee, FOB
// cost, surcharge, delivery fee, "Above Color's dying charge") — bỏ, không báo thiếu mã.
function laDongTongPhi(row: unknown[]): boolean {
  const dau = norm(row.find((v) => text(v)) ?? "");
  if (/^(total|totally|sub total|subtotal|grand total|tong cong|tong|amount)\b/.test(dau)) return true;
  return row.some((v) => typeof v === "string" && /\b(dyeing|dying|fee|surcharge|freight|cost|phi|charges?)\b/.test(norm(v)));
}
// Đơn vị ghi ở dòng tổng ("Total | 3YD") — dùng khi các dòng hàng không ghi đơn vị. Chỉ nhận YD / M / SF.
function dvtDongTong(aoa: unknown[][], tu: number): string {
  for (let r = tu; r < aoa.length; r++) {
    const row = aoa[r] || [];
    if (!/^(total|totally|sub total|subtotal|grand total|tong cong|tong)\b/.test(norm(row.find((v) => text(v)) ?? ""))) continue;
    for (const v of row) {
      const m = text(v).match(/^[\d.,]+\s*([A-Za-z.]{1,6})$/);
      const dv = m ? donVi(m[1]) : "";
      if (dv === "YD" || dv === "M" || dv === "SF") return dv;
    }
  }
  return "";
}

export function docDong(sheet: NhapSheet, map: NhapMap): NhapDong[] {
  const { aoa } = sheet;
  const { cols } = map;
  const head = gopTieuDe(aoa, map.header, map.sub || 0);
  const dung = new Set(Object.values(cols));
  // Dòng đơn vị ngay dưới tiêu đề mà chưa ghép làm tiêu đề phụ (18/11/2026, invoice MSL: "QTY" / "(SQ.FT)", "UNIT PRICE" / "(USD)"):
  // tối đa 3 dòng liền dưới, chưa tới dòng hàng (ô số lượng không có số, ô mã không có mã) → ghép chữ vào tên cột để lấy đơn vị /
  // tiền tệ. Không đổi cột đã ghép.
  const tuDau = map.header + 1 + (map.sub || 0);
  const phu: unknown[][] = [];
  for (const row of aoa.slice(tuDau, tuDau + 3)) {
    const r = row || [];
    if (cols.sl !== undefined && laSoDuong(r[cols.sl])) break;
    if (cols.ma !== undefined && maTrongO(r[cols.ma])) break;
    phu.push(r);
  }
  const headDv = head.map((h, c) => [h, ...phu.map((r) => (typeof r[c] === "string" && /[a-z]/i.test(r[c] as string) ? norm(r[c]) : ""))].filter(Boolean).join(" "));
  const tienTe = [cols.donGia, cols.thanhTien]
    .map((c) => (c === undefined ? "" : headDv[c] || ""))
    .map((h) => (/\busd\b/.test(h) ? "USD" : /\bvnd\b/.test(h) ? "VND" : ""))
    .find(Boolean) || "";
  const o = (row: unknown[], c: number | undefined) => (c === undefined ? "" : text(row[c]));
  const out: NhapDong[] = [];
  if (cols.ma === undefined || cols.sl === undefined) return out;
  // Đơn vị ghi ở tên cột số lượng ("Số mét", "quantity(Y)") — dùng khi dòng không ghi đơn vị.
  const hSl = headDv[cols.sl] || "";
  const dvtTieuDe = /\b(met|mets|meter|meters|mtr|lm)\b/.test(hSl)
    ? "M"
    : /\b(y|yd|yds|yard|yards|xyd)\b/.test(hSl)
      ? "YD"
      : // Da thuộc MSL ghi "QTY" / "(SQ.FT)" (18/11/2026, kho xác nhận là ft2) → FT2; tên cột ghi "SF" giữ SF như trước.
        /\b(sqft|sq ft|sft|ft2)\b/.test(hSl)
        ? "FT2"
        : /\bsf\b/.test(hSl)
          ? "SF"
          : "";
  const tu = tuDau;
  const dvtTong = dvtDongTong(aoa, tu);
  // Cột có tiêu đề chưa ghép (bỏ cột giá / tiền) — hiện thêm ở bảng xem lại.
  const tenGoc = gopTieuDe(aoa, map.header, map.sub || 0, true);
  const cotThem = head
    .map((h, i) => ({ h, i, ten: tenGoc[i] || "" }))
    .filter((x) => x.h && x.ten && !dung.has(x.i) && !/\b(price|amount|gia|thanh tien|tien|usd|vnd|total|tong)\b/.test(x.h));
  // Dòng không có số lượng phía trên: tên hàng / PO làm ngữ cảnh cho dòng "COLOR : …" (invoice Yee Chain: "P/O NO: 31…",
  // "YH-C12A 44''", rồi các dòng "COLOR : 17-0208TPG | 5").
  let tenNhom = "";
  // PO ghi ở dòng tiêu đề phụ ("PO:3120119042_S" ngay dưới tiêu đề — Faure, Zhuoran) làm PO ban đầu.
  let poNhom = (aoa.slice(Math.max(0, map.header + 1), tu).map((r) => (r || []).map(text).join(" ")).join(" ").match(/\b3\d{9}(?:[_-]?S)?\b/i) || [""])[0];
  for (let r = tu; r < aoa.length; r++) {
    const row = aoa[r] || [];
    if (laDongTong(row) || laDongDanhSo(row)) continue;
    const { n: slGoc, dv: dvtTrongSl } = soVaDv(row[cols.sl]);
    if (!slGoc || !(slGoc > 0)) {
      const p = row.map(text).join(" ").match(/\b3\d{9}(?:[_-]?S)?\b/i);
      if (p) poNhom = p[0];
      else if (o(row, cols.ten)) tenNhom = o(row, cols.ten);
      continue;
    }
    const oMa = o(row, cols.ma);
    // Cột mã chính là cột tên (mã SAP trong ngoặc ở tên, hoặc file không có mã SAP) → chỉ lấy mã SAP lẫn trong tên.
    let ma = cols.ma === cols.ten ? "" : oMa.toUpperCase().replace(/[\s'’`"]/g, "");
    let tenCt = o(row, cols.ten);
    let mauCt = o(row, cols.mau);
    // Mã không đúng dạng ở cột mã (hoặc cột mã chính là cột tên) → tìm mã SAP lẫn trong ô đó / tên hàng.
    if (!MA_SAP_RE.test(ma)) ma = maTrong(oMa) || (cols.ten !== cols.ma ? maTrong(tenCt) : "") || ma;
    if (MA_SAP_RE.test(ma) && tenCt) tenCt = boMa(tenCt, ma);
    if (!MA_SAP_RE.test(ma) && laDongTongPhi(row)) continue;
    // Mẫu cắt / card gửi kèm ("SWATCH", "HEADER CARD") ở cột mã — không phải hàng nhập kho.
    if (!MA_SAP_RE.test(ma) && /^(swatch|swatches|sample|samples|header|hanger|card)\b/i.test(oMa)) continue;
    const mauDong = tenCt.match(/^colou?r\s*[:：]\s*(.+)$/i);
    if (mauDong && tenNhom) {
      mauCt = mauCt || mauDong[1].trim();
      tenCt = tenNhom;
    }
    let po = o(row, cols.po);
    // PO ghi chung ô với mã SAP ("3120111191-S / P12SS12072") → bỏ phần mã.
    if (po && cols.po === cols.ma && MA_SAP_RE.test(ma)) po = boMa(po, ma).replace(/[\s/,;|-]+$/, "").trim();
    // "PO# 3110272067_S", "P/O NO: 31…" → chỉ giữ số PO.
    po = po.replace(/^p\.?\s*\/?\s*o\.?\s*(?:no\.?|#)?\s*[:：#]?\s*(?=3\d{9})/i, "");
    if (!ma && !tenCt && !po) continue;
    // Không có cột PO: PO ghi ở dòng riêng phía trên ("PO:3120119042_S").
    if (!po && cols.po === undefined) po = poNhom;
    // Cột tên lại ghi số PO ("3120116202_S" — Pony Leather): PO lấy từ đó, tên là phần chữ sau mã trong ô mã (dòng chưa có mã SAP:
    // cả ô mã — mô tả của NCU).
    if (/^3\d{9}(?:[_-]?S)?$/i.test(tenCt)) {
      if (!po) po = tenCt;
      tenCt = cols.ma === cols.ten ? "" : MA_SAP_RE.test(ma) ? boMa(oMa, ma) : oMa;
    }
    // Đơn vị ở cột đơn vị, hoặc ô không tên ngay sau cột số lượng (invoice ghi "20 | Y"), hoặc ngay trong ô số lượng ("20.00 YD").
    const cellDvt = o(row, cols.dvt);
    // Ô ngay sau cột số lượng: cột không tên, hoặc cột có tên nhưng ô ghi đúng đơn vị (YUCHENG 6/11/2026: cột "Yard" ghi 52"YD).
    const oSauSl = !dung.has(cols.sl + 1) ? text(row[cols.sl + 1]) : "";
    const sauSl = oSauSl && (!head[cols.sl + 1] || /^(YD|M|SF)$/.test(donVi(oSauSl))) ? oSauSl : "";
    const dvtGoc = donVi(cellDvt) || donVi(sauSl) || dvtTrongSl || dvtTieuDe || dvtTong || dvtTrongHang(row, dung);
    const yard = dvtGoc === "YD";
    const soCay = soCayCua(row[cols.soCay ?? -1]);
    out.push({
      dongExcel: r + 1,
      po,
      ma,
      loi: MA_SAP_RE.test(ma) ? "" : !ma || /^NEW$/.test(ma) ? "Thiếu mã SAP" : "Mã SAP không đúng dạng 10 ký tự",
      tenCt,
      mau: mauCt,
      slGoc,
      dvtGoc,
      sl: yard ? round2(slGoc * YARD_M) : slGoc,
      dvt: yard ? "M" : dvtGoc,
      kho: khoVai(o(row, cols.kho)) || o(row, cols.kho) || khoVai(cellDvt) || khoVai(sauSl) || (cols.kho === undefined ? khoVai(tenCt) : ""),
      lot: o(row, cols.lot),
      soCay: soCay && soCay > 0 ? Math.round(soCay) : null,
      donGia: so(row[cols.donGia ?? -1]),
      thanhTien: so(row[cols.thanhTien ?? -1]),
      tienTe,
      nccGoc: o(row, cols.nccGoc),
      size: o(row, cols.size),
      them: Object.fromEntries(cotThem.map((x) => [x.ten, text(row[x.i])]).filter(([, v]) => v)),
    });
  }
  return out;
}

// ---- Số chứng từ, ngày chứng từ, tên công ty trên file ----
function iso(y: number, m: number, d: number): string {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad2(m)}-${pad2(d)}` : "";
}
function tuSoExcel(n: number): string {
  if (!(n > 20000 && n < 80000)) return "";
  const d = XLSX.SSF.parse_date_code(n);
  return d ? iso(d.y, d.m, d.d) : "";
}
// "26/10/6" (yy/m/d), "6/10/2026", "2026-10-16"… — chọn cách hiểu hợp lệ gần hôm nay nhất (không quá 60 ngày tới).
function ngayGanNhat(a: string, b: string, c: string): string {
  const [x, y, z] = [Number(a), Number(b), Number(c)];
  const nam = (v: number, s: string) => (s.length <= 2 ? 2000 + v : v);
  const cand =
    a.length === 4
      ? [iso(x, y, z)]
      : c.length === 4
        ? [iso(z, y, x), iso(z, x, y)]
        : [iso(nam(x, a), y, z), iso(nam(z, c), y, x), iso(nam(z, c), x, y)];
  const now = Date.now();
  const ok = cand.filter(Boolean).filter((s) => Date.parse(s) <= now + 60 * 86400000);
  ok.sort((p, q) => Math.abs(Date.parse(p) - now) - Math.abs(Date.parse(q) - now));
  return ok[0] || "";
}
const THANG_EN = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const thangChu = (t: string) => THANG_EN.indexOf(t.slice(0, 3).toLowerCase()) + 1;
export function docNgay(v: unknown): string {
  if (typeof v === "number") return tuSoExcel(v);
  const s = text(v);
  let m = s.match(/ng[aà]y\s*(\d{1,2})\s*th[aá]ng\s*(\d{1,2})\s*n[aă]m\s*(\d{4})/i);
  if (m) return iso(+m[3], +m[2], +m[1]);
  // "29-Sep-2026", "29 Sep 2026"
  m = s.match(/\b(\d{1,2})[-\s/.]+([A-Za-z]{3,9})\.?[-\s/.,]+(\d{2,4})\b/);
  if (m && thangChu(m[2])) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], thangChu(m[2]), +m[1]);
  // "JUL 28th, 2026", "Sep. 26, 2025"
  m = s.match(/\b([A-Za-z]{3,9})\.?\s*(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})\b/);
  if (m && thangChu(m[1])) return iso(+m[3], thangChu(m[1]), +m[2]);
  // "10.27,2026" (tháng.ngày,năm — Redway)
  m = s.match(/\b(\d{1,2})\.(\d{1,2}),\s*(\d{4})\b/);
  if (m) return iso(+m[3], +m[1], +m[2]);
  m = s.match(/(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{1,4})/);
  if (m) return ngayGanNhat(m[1], m[2], m[3]);
  return /^\d{5}$/.test(s) ? tuSoExcel(Number(s)) : "";
}
const SO_CT_RE = [
  /invoice\s*(?:no|number|#)\.?\s*[:：]\s*([A-Za-z0-9][\w\-/.]*)/i,
  /(?:packing list|delivery note|d\/?n)\s*(?:no|#)\.?\s*[:：]\s*([A-Za-z0-9][\w\-/.]*)/i,
  /(?<!m[ẫa]u\s)\bs[ốo]\s*(?:chứng từ|ct|phiếu)?\s*[:：]\s*([A-Za-z0-9][\w\-/.]*)/i,
];
export function docThongTin(aoa: unknown[][], header: number): NhapThongTin {
  let soChungTu = "";
  let ngay = "";
  const tren = aoa.slice(0, Math.max(0, header));
  // ngày cùng dòng với số chứng từ: số ngày Excel, hoặc chữ ngày ở ô khác ("INVOICE NO.: XY20260718 | 2026.7.18")
  const ngayCungDong = (row: unknown[]) =>
    row.map((v) => (typeof v === "number" ? tuSoExcel(v) : "")).find(Boolean) ||
    row.map((v) => (typeof v === "string" && !/invoice|no\b/i.test(v) ? docNgay(v) : "")).find(Boolean) ||
    "";
  tren.forEach((row, r) => {
    (row || []).forEach((v, c) => {
      if (soChungTu) return;
      const t = text(v);
      for (const re of SO_CT_RE) {
        const m = t.match(re);
        if (m) {
          soChungTu = m[1];
          ngay = ngay || docNgay(t.slice((m.index || 0) + m[0].length)) || ngayCungDong(row || []);
          return;
        }
      }
      // Nhãn "NO:" / "Số:" đứng riêng → giá trị ở ô kế bên phải ("NO: | AN-TBKG26-17").
      if (/^(no|n[oº°]|s[ốo])\s*[.:：]$/i.test(t)) {
        const ke = (row || []).slice(c + 1).map(text).find(Boolean) || "";
        if (/\d/.test(ke) && ke.length >= 4 && !/\s/.test(ke)) {
          soChungTu = ke;
          return;
        }
      }
      // Nhãn "Invoice No. and Date" không kèm giá trị → ô ngay dưới (hoặc ô kế bên phải): "TBS92610005 26/10/6". Ô bên phải có
      // số (không phải nhãn khác) thì lấy ô bên phải ("Invoice No. | HP20261014001603", "INVOICE NO: | 2603531"); ô dưới là
      // nhãn ("P.O.NO:", "Invoice Date") thì không lấy.
      if (/^inv(?:oice|oive)?\.?\s*(no|number|#)\.?(\s*(and|&)\s*date)?\s*[:：]?$/i.test(t)) {
        const ke = (row || []).slice(c + 1).map(text).find(Boolean) || "";
        const duoi = text(aoa[r + 1]?.[c]);
        const laNhan = (x: string) => /[:：]$/.test(x) || /^(invoice|date|ngay|p\.?\s*o)\b/i.test(x);
        const val = /\d/.test(ke) && !/[:：]/.test(ke) ? ke : duoi && !laNhan(duoi) ? duoi : laNhan(ke) ? "" : ke;
        if (val) {
          const [dau, ...con] = val.split(/\s+/);
          soChungTu = dau;
          ngay = ngay || docNgay(con.join(" "));
        }
      }
    });
  });
  // Số invoice theo TBS cấp cho NCU, đứng riêng 1 ô không nhãn (14/11/2026, Soundworld: ô dưới "*NOTIFY:" ghi
  // "TBS-009 Sample/2026" + xuống dòng + ngày "12-11-2026"). Lấy cả cụm "TBS-009 Sample/2026", ngày ở phần sau.
  if (!soChungTu) {
    for (const v of tren.flat()) {
      const m = text(v).match(/^(TBS\s*-\s*\d{2,}(?:\s+samples?)?(?:\s*\/\s*\d{4})?)(?:\s+(.*))?$/i);
      if (!m) continue;
      soChungTu = m[1].replace(/\s*-\s*/, "-").replace(/\s*\/\s*/, "/");
      ngay = ngay || docNgay(m[2] || "");
      break;
    }
  }
  if (!ngay) {
    for (const row of aoa) {
      for (const v of row || []) {
        const m = text(v).match(/ng[aà]y\s*(\d{1,2})\s*th[aá]ng\s*(\d{1,2})\s*n[aă]m\s*(\d{4})/i);
        if (m) {
          ngay = iso(+m[3], +m[2], +m[1]);
          break;
        }
      }
      if (ngay) break;
    }
  }
  if (!ngay) {
    // Nhãn ngày (Date / Ngày …) phía trên bảng → giá trị bên phải hoặc ngay dưới; cuối cùng: số ngày Excel đầu tiên.
    tren.forEach((row, r) => {
      (row || []).forEach((v, c) => {
        if (ngay || !/\b(date|ngay)\b/.test(norm(v))) return;
        const ke = (row || []).slice(c + 1).find((x) => text(x));
        // ngày ghi chung ô với nhãn ("DATE : 28/10/2026", "Date :JUL 28th, 2026") → đọc ngay ô đó
        ngay = docNgay(text(v).replace(/^.*?\b(date|ngày|ngay)\b\s*[:：]?/i, "")) || docNgay(ke ?? "") || docNgay(aoa[r + 1]?.[c] ?? "");
      });
    });
  }
  if (!ngay) ngay = tren.flatMap((row) => row || []).map((v) => (typeof v === "number" ? tuSoExcel(v) : "")).find(Boolean) || "";
  // Cuối cùng: ngày nằm trong chính số chứng từ ("2026-10-21", "HT20261029") — người dùng vẫn thấy và sửa ở ô ngày.
  if (!ngay && soChungTu) {
    const m = soChungTu.match(/(20\d{2})[-.]?(\d{2})[-.]?(\d{2})/);
    if (m) ngay = iso(+m[1], +m[2], +m[3]);
  }
  const cty = tren
    .slice(0, 10)
    .flatMap((row) => row || [])
    .map((v) => text(v).split(/\s+(?:address|add|tel|fax)\b/i)[0].replace(/^[\s:：,.-]+/, "").slice(0, 80))
    .filter((t) => /(co\.?,?\s*ltd|company|corp|llc|công ty|cong ty|cty|trading)/i.test(t) && !/thai binh|thái bình|\btbs\b/i.test(t));
  const nccFile = [...new Set(cty)].slice(0, 2).join(" / ");
  return { soChungTu, ngay, nccFile };
}

// 1 bảng (sheet Excel / trang PDF): ghép cột + đếm dòng có mã SAP hợp lệ (soMa) và dòng có mã kèm đơn vị (soMaDvt).
function nhanDien(name: string, aoa: unknown[][], mau: NhapMau[]): NhapSheet {
  const { map, daLuu } = doMap(aoa, mau);
  const sheet: NhapSheet = { name, aoa, map, daLuu, soMa: 0 };
  const ok = map ? docDong(sheet, map).filter((d) => !d.loi) : [];
  sheet.soMa = ok.length;
  sheet.soMaDvt = ok.filter((d) => d.dvtGoc).length;
  sheet.soP12 = ok.filter((d) => d.ma.startsWith("P12")).length;
  return sheet;
}
// File TEMPLATE yêu cầu xuất (cột Material + MÃ THAY THẾ) tải nhầm vào chứng từ nhập.
const laTemplateXuat = (aoa: unknown[][]) =>
  aoa.slice(0, 10).some((row) => {
    const h = (row || []).map(norm);
    return h.includes("material") && h.some((x) => x.startsWith("ma thay the"));
  });

// Đọc cả file: mỗi sheet (Excel) / mỗi trang (PDF có chữ) 1 bảng dò sẵn (hoặc chưa dò được) — sheet có mã SAP được chọn trước.
// 4/11/2026: file không có mã SAP nào vẫn trả bảng (dòng "Thiếu mã SAP", gõ mã ở bảng xem lại). Ảnh chụp, PDF scan: báo.
// pdfWorker: worker pdf.js (mặc định file tĩnh /kho/pdf.worker.min.mjs; chạy thử bằng Node truyền đường dẫn trong node_modules).
export async function docFileNhap(file: File, mau: NhapMau[], pdfWorker?: string): Promise<NhapSheet[]> {
  const ten = file.name || "";
  if (/\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(ten)) {
    throw new Error("ảnh chụp chứng từ chưa đọc được. Dùng Dán dữ liệu, hoặc xin NCU file Excel / PDF xuất từ máy.");
  }
  let sheets: NhapSheet[];
  if (/\.pdf$/i.test(ten)) {
    const { docPdfBang } = await import("./khoNhapPdf");
    const trang = await docPdfBang(await file.arrayBuffer(), pdfWorker);
    if (!trang.some((t) => t.aoa.some((r) => r.some(Boolean)))) {
      throw new Error("file PDF này là ảnh scan, không có chữ để đọc. Dùng Dán dữ liệu, hoặc xin NCU file Excel / PDF xuất từ máy.");
    }
    sheets = trang.map((t) => nhanDien(t.name, t.aoa, mau));
  } else {
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
    sheets = wb.SheetNames.map((name) => nhanDien(name, XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: "" }), mau));
  }
  if (sheets.some((s) => laTemplateXuat(s.aoa))) {
    throw new Error("đây là file TEMPLATE yêu cầu xuất, không phải chứng từ nhập. Tạo yêu cầu xuất ở mục Tạo yêu cầu xuất.");
  }
  return sheets;
}
// Sheet đầu tiên có mã SAP mà dòng nào cũng có đơn vị; không có thì sheet đầu tiên có mã (packing list 享笙 không ghi đơn vị,
// sheet CI ghi YD + giá → chọn CI). Có sheet mã P12 thì sheet chỉ có mã riêng NCU trùng dạng (YUCHENG INVOICE) không được chọn trước.
export function sheetChon(sheets0: NhapSheet[]): number {
  const sheets = sheets0.some((s) => (s.soP12 ?? 0) > 0) ? sheets0.map((s) => ((s.soP12 ?? 0) > 0 ? s : { ...s, soMa: 0, soMaDvt: 0 })) : sheets0;
  const duDvt = sheets.findIndex((s) => s.soMa > 0 && s.soMaDvt === s.soMa);
  if (duDvt >= 0) return duDvt;
  const coMa = sheets.findIndex((s) => s.soMa > 0);
  if (coMa >= 0) return coMa;
  // Không sheet nào có mã: sheet có bảng, ưu tiên sheet ghi khách là TBS (Yuda: sheet "客户：TBS" thay vì sheet khách khác).
  const tbs = sheets.findIndex((s) => s.map && s.aoa.slice(0, 10).some((row) => (row || []).some((v) => /\b(TBS|THAI BINH|TBKG)\b/i.test(text(v)))));
  if (tbs >= 0) return tbs;
  const coBang = sheets.findIndex((s) => s.map);
  return coBang >= 0 ? coBang : 0;
}

// So 2 sheet cùng 1 lô hàng (27/11/2026, ZE YOU ZY20261116T: sheet P L lệch màu / số lượng 3 dòng so với CI, máy chọn P L).
// Theo từng mã SAP: màu (bỏ khoảng trắng, không phân biệt hoa thường) + tổng số lượng đúng như trên file (YD 10 so với 10).
// Hai sheet có chung dưới nửa số mã thì coi là chứng từ khác nhau, không so (trả null). Trả các mã khác nhau (rỗng = khớp).
export type SheetLech = { ma: string; a: string; b: string };
type GomMa = { mau: Set<string>; mauHien: string[]; sl: number; slM: number; dvt: Set<string> };
export function soSanhSheet(a: NhapDong[], b: NhapDong[]): SheetLech[] | null {
  const gom = (ds: NhapDong[]) => {
    const m = new Map<string, GomMa>();
    for (const d of ds) {
      if (!MA_SAP_RE.test(d.ma)) continue;
      const x = m.get(d.ma) || { mau: new Set<string>(), mauHien: [], sl: 0, slM: 0, dvt: new Set<string>() };
      const k = (d.mau || "").replace(/\s+/g, "").toUpperCase();
      if (k && !x.mau.has(k)) {
        x.mau.add(k);
        x.mauHien.push(d.mau.trim());
      }
      x.sl += Number(d.slGoc || d.sl) || 0;
      x.slM += Number(d.sl) || 0;
      x.dvt.add((d.dvtGoc || "").toUpperCase());
      m.set(d.ma, x);
    }
    return m;
  };
  const ma = gom(a);
  const mb = gom(b);
  if (!ma.size || !mb.size) return null;
  const chung = [...ma.keys()].filter((k) => mb.has(k)).length;
  // Sheet phụ chỉ vài mã (FOC / mẫu / tóm tắt) thì không so — tránh bắt tick oan (rà soát 27/11).
  if (Math.min(ma.size, mb.size) < 3 || chung * 2 < Math.min(ma.size, mb.size)) return null;
  const so = (v: number) => String(Math.round(v * 1000) / 1000).replace(".", ",");
  const hien = (x: GomMa) =>`${x.mauHien.join(", ") || "(không màu)"} · ${so(x.sl)}`;
  const out: SheetLech[] = [];
  for (const k of new Set([...ma.keys(), ...mb.keys()])) {
    const x = ma.get(k);
    const y = mb.get(k);
    if (!x || !y) {
      out.push({ ma: k, a: x ? hien(x) : "không có", b: y ? hien(y) : "không có" });
      continue;
    }
    // Một sheet không ghi màu (packing list chỉ có mã + số) thì không so màu.
    const mauKhac = x.mau.size > 0 && y.mau.size > 0 && [...x.mau].sort().join("|") !== [...y.mau].sort().join("|");
    // Hai sheet đều ghi đơn vị mà khác nhau (YD / M) thì so số đã quy ra; còn lại so số đúng như trên file.
    const dvA = [...x.dvt].join("|");
    const dvB = [...y.dvt].join("|");
    const slKhac = dvA && dvB && dvA !== dvB ? Math.abs(x.slM - y.slM) > 0.005 : Math.abs(x.sl - y.sl) > 0.005;
    if (mauKhac || slKhac) out.push({ ma: k, a: hien(x), b: hien(y) });
  }
  return out;
}

// ---- Dán dữ liệu (31/10/2026): chữ copy từ Excel — cột cách nhau bằng tab, dòng bằng xuống dòng; ô có xuống dòng / tab thì
// Excel bọc ngoặc kép ("" bên trong = "). Ô chỉ bắt đầu bằng ngoặc kép mà không đóng ngay trước tab / xuống dòng thì giữ nguyên
// (VD tên "Tem ủi "sample…"). Dòng trống bỏ.
export function tachTsv(raw: string): string[][] {
  const s = raw.replace(/\r\n?/g, "\n");
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' && cell === "") {
      let j = i + 1;
      let val = "";
      let dong = false;
      while (j < s.length) {
        if (s[j] === '"') {
          if (s[j + 1] === '"') {
            val += '"';
            j += 2;
            continue;
          }
          dong = j + 1 >= s.length || s[j + 1] === "\t" || s[j + 1] === "\n";
          break;
        }
        val += s[j];
        j++;
      }
      if (dong) {
        cell = val;
        i = j;
        continue;
      }
    }
    if (ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    out.push(row);
  }
  return out.map((r) => r.map((c) => c.replace(/\s+/g, " ").trim())).filter((r) => r.some(Boolean));
}
