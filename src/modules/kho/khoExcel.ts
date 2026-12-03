import * as XLSX from "xlsx";
import type { ImportRow } from "./khoApi";

// File Excel in tem SAP — mẫu TẠM (24/10/2026, kho chưa có file chuẩn; sau này chốt cột chuẩn thì sửa COLUMNS).
// Nhận cột theo TÊN (không phân biệt hoa thường / dấu, thứ tự tuỳ ý); cột lạ vẫn lưu kèm tem (hiện ở trang thông
// tin tem) để không mất dữ liệu khi file thật có thêm cột.

type ColumnKey = Exclude<keyof ImportRow, "rowNo" | "extra" | "nguonKey"> | "fullCode";

const COLUMNS: { key: ColumnKey; header: string; note: string; aliases: string[] }[] = [
  { key: "sapCode", header: "Mã SAP", note: "Đủ 10 ký tự (VD: P12ST1CO75), hoặc 3 ký tự đầu (P12) nếu tách 3 cột", aliases: ["ma sap", "sap", "mtr code", "material"] },
  { key: "maHang", header: "Mã hàng", note: "2 ký tự tiếp theo (VD: SN)", aliases: ["ma hang"] },
  { key: "code", header: "Code", note: "5 ký tự cuối (VD: 3AK35)", aliases: ["code", "ma code"] },
  { key: "labelDate", header: "Ngày nhập", note: "dd/mm/yyyy — in trên tem; để trống = ngày in", aliases: ["ngay nhap", "ngay tren tem", "ngay", "ngay in"] },
  { key: "copies", header: "Số tem cần in", note: "Để trống = 1 tem", aliases: ["so tem can in", "so tem", "so luong tem"] },
  { key: "tenVatTu", header: "Tên vật tư", note: "", aliases: ["ten vat tu", "ten hang", "vat tu", "mo ta"] },
  { key: "soLuong", header: "Số lượng / tem", note: "Số lượng vật tư trên mỗi tem — gợi ý sẵn khi quét Nhập kho", aliases: ["so luong / tem", "so luong/tem", "so luong", "sl"] },
  { key: "dvt", header: "ĐVT", note: "Đơn vị tính (đôi, m, kg, cuộn…)", aliases: ["dvt", "don vi tinh", "don vi"] },
  { key: "viTri", header: "Vị trí kho", note: "Dùng để kiểm kê theo vị trí (VD: Kệ A-01)", aliases: ["vi tri kho", "vi tri"] },
  { key: "nhaCungCap", header: "Nhà cung ứng", note: "Tên NCU (VD: SHENG HUANG)", aliases: ["nha cung cap", "ncc", "nha cung ung", "ncu", "ten ncu", "ten nha cung ung"] },
  { key: "nccMa", header: "Mã NCU", note: "VD: 41000012", aliases: ["ma ncu", "ma ncc", "ma nha cung ung", "ma nha cung cap"] },
  { key: "mau", header: "Màu", note: "VD: 14-3803 TPG", aliases: ["mau", "color", "mau sac"] },
  { key: "soPo", header: "Số PO", note: "", aliases: ["so po", "po"] },
  { key: "ghiChu", header: "Ghi chú", note: "", aliases: ["ghi chu"] },
];
// Không có trong file mẫu nhưng vẫn nhận: 1 cột mã đầy đủ 10 ký tự thay cho 3 cột Mã SAP / Mã hàng / Code.
const FULL_CODE_ALIASES = ["ma tren tem", "ma tem", "ma day du", "ma hang day du"];
const SKIP_HEADERS = ["stt", "tt", "no"];

const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9/ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function keyOfHeader(h: unknown): ColumnKey | "skip" | null {
  const n = norm(h);
  if (!n) return null;
  if (SKIP_HEADERS.includes(n)) return "skip";
  if (FULL_CODE_ALIASES.includes(n)) return "fullCode";
  const col = COLUMNS.find((c) => c.aliases.includes(n) || norm(c.header) === n);
  return col ? col.key : null;
}

export function downloadTemplate() {
  const wb = XLSX.utils.book_new();
  const data = XLSX.utils.aoa_to_sheet([["STT", ...COLUMNS.map((c) => c.header)]]);
  data["!cols"] = [{ wch: 5 }, ...COLUMNS.map((c) => ({ wch: Math.max(12, c.header.length + 4) }))];
  XLSX.utils.book_append_sheet(wb, data, "Tem SAP");
  const guide = XLSX.utils.aoa_to_sheet([
    ["Cột", "Ý nghĩa", "Ví dụ"],
    ...COLUMNS.map((c) => [c.header, c.note, EXAMPLE[c.key] ?? ""]),
    [],
    ["Ghi chú", "Mỗi dòng = 1 loại tem; in đủ số tem ở cột \"Số tem cần in\". Mã SAP ghi đủ 10 ký tự (VD: P12ST1CO75) — hệ thống tự tách 3 + 2 + 5.", ""],
    ["", "Hoặc tách thành 3 cột Mã SAP (3 ký tự) / Mã hàng (2 ký tự) / Code (5 ký tự).", ""],
    ["", "Được thêm cột khác tuỳ ý — sẽ lưu kèm tem và hiện khi quét QR.", ""],
  ]);
  guide["!cols"] = [{ wch: 18 }, { wch: 70 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, guide, "Hướng dẫn");
  XLSX.writeFile(wb, "Mau_In_Tem_SAP.xlsx");
}

const EXAMPLE: Partial<Record<ColumnKey, string>> = {
  sapCode: "P12ST1CO75",
  maHang: "",
  code: "",
  labelDate: "23/10/2026",
  copies: "2",
  tenVatTu: "Vải lót",
  soLuong: "100",
  dvt: "m",
  viTri: "Kệ A-01",
  nhaCungCap: "SHENG HUANG",
  nccMa: "41000012",
  mau: "14-3803 TPG",
  soPo: "PO-001",
};

export type ParsedRow = ImportRow & { errors: string[]; warnings: string[] };

const pad2 = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function parseDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    return d && d.y > 1900 ? `${d.y}-${pad2(d.m)}-${pad2(d.d)}` : null;
  }
  const s = String(v).trim();
  if (!s) return "";
  const full = (y: number) => (y < 100 ? 2000 + y : y);
  const ok = (y: number, m: number, d: number) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ok(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return ok(full(+m[3]), +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s](\d{2}|\d{4})$/);
  if (m && MONTHS.includes(m[2].toLowerCase())) return ok(full(+m[3]), MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  return null;
}

const cellText = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export async function parseTemExcel(file: File): Promise<{ rows: ParsedRow[]; unknownHeaders: string[] }> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  for (const name of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: "" });
    // Dòng tiêu đề = dòng đầu tiên (trong 15 dòng đầu) có cột mã tem.
    const headerIdx = aoa.slice(0, 15).findIndex((r) =>
      (r || []).some((h) => ["sapCode", "maHang", "code", "fullCode"].includes(String(keyOfHeader(h))))
    );
    if (headerIdx < 0) continue;
    const header = aoa[headerIdx] || [];
    // File MB52 / VTM có dạng riêng — tải ở tab Danh mục vật tư, không phải ở đây.
    const heads = aoa.slice(0, 15).flatMap((r) => (r || []).map(norm));
    if (heads.includes("mtr code") || (heads.includes("material") && heads.includes("material description"))) {
      throw new Error("Đây là file MB52 hoặc VTM gốc. Danh mục giờ dùng file tồn kho TemTonKho: tải ở tab Danh mục vật tư, rồi chọn Tìm trong danh mục để in tem.");
    }
    const keys = header.map(keyOfHeader);
    const unknownHeaders = header.map(cellText).filter((h, i) => h && keys[i] === null);
    const rows: ParsedRow[] = [];
    for (let i = headerIdx + 1; i < aoa.length; i++) {
      const r = aoa[i] || [];
      const get = (k: ColumnKey) => {
        const idx = keys.indexOf(k);
        return idx >= 0 ? r[idx] : "";
      };
      let sapCode = cellText(get("sapCode")).toUpperCase();
      let maHang = cellText(get("maHang")).toUpperCase();
      let code = cellText(get("code")).toUpperCase();
      const fullCode = cellText(get("fullCode")).toUpperCase().replace(/\s+/g, "");
      if (!sapCode && !maHang && !code && fullCode) {
        sapCode = fullCode.slice(0, 3);
        maHang = fullCode.slice(3, 5);
        code = fullCode.slice(5);
      }
      // Cột Mã SAP ghi đủ 10 ký tự (P12ST1CO75) → tự tách 3 + 2 + 5.
      const sapFull = sapCode.replace(/\s+/g, "");
      if (sapFull.length === 10 && !maHang && !code) {
        sapCode = sapFull.slice(0, 3);
        maHang = sapFull.slice(3, 5);
        code = sapFull.slice(5);
      }
      const extra: Record<string, string> = {};
      header.forEach((h, idx) => {
        const v = cellText(r[idx]);
        if (keys[idx] === null && cellText(h) && v) extra[cellText(h)] = v;
      });
      const others = [get("tenVatTu"), get("soLuong"), get("viTri"), get("dvt")].map(cellText).join("");
      if (!sapCode && !maHang && !code && !others && !Object.keys(extra).length) continue; // dòng trống

      const errors: string[] = [];
      const warnings: string[] = [];
      if (!sapCode && !maHang && !code) errors.push("Thiếu mã (Mã SAP / Mã hàng / Code)");
      else {
        if (sapCode.length !== 3) warnings.push(`Mã SAP "${sapCode}" không đủ 3 ký tự`);
        if (maHang.length !== 2) warnings.push(`Mã hàng "${maHang}" không đủ 2 ký tự`);
        if (code.length !== 5) warnings.push(`Code "${code}" không đủ 5 ký tự`);
      }
      const labelDate = parseDate(get("labelDate"));
      if (labelDate === null) errors.push(`Ngày "${cellText(get("labelDate"))}" không đúng dạng dd/mm/yyyy`);
      const copiesRaw = cellText(get("copies"));
      const copies = copiesRaw ? Number(copiesRaw) : 1;
      if (!Number.isInteger(copies) || copies < 1 || copies > 200) errors.push(`Số tem cần in "${copiesRaw}" phải là số nguyên 1–200`);
      const qtyRaw = cellText(get("soLuong")).replace(/,/g, ".");
      const soLuong = qtyRaw ? Number(qtyRaw) : null;
      if (soLuong !== null && !(isFinite(soLuong) && soLuong >= 0)) errors.push(`Số lượng "${qtyRaw}" không phải số`);
      // 1 tem chỉ 1 vị trí (26/11/2026): chỉ cảnh báo, vẫn lưu được — tem sẽ hiện ở Lịch sử → "Tem ghi nhiều vị trí".
      if (/[,;]/.test(cellText(get("viTri")))) warnings.push(`Vị trí "${cellText(get("viTri"))}" ghi nhiều chỗ — 1 tem chỉ nên ở 1 vị trí`);

      rows.push({
        rowNo: i + 1,
        sapCode,
        maHang,
        code,
        labelDate: labelDate || "",
        copies: Number.isInteger(copies) && copies >= 1 ? Math.min(copies, 200) : 1,
        tenVatTu: cellText(get("tenVatTu")),
        soLuong: soLuong !== null && isFinite(soLuong) ? soLuong : null,
        dvt: cellText(get("dvt")),
        viTri: cellText(get("viTri")),
        nhaCungCap: cellText(get("nhaCungCap")),
        nccMa: cellText(get("nccMa")),
        mau: cellText(get("mau")),
        soPo: cellText(get("soPo")),
        ghiChu: cellText(get("ghiChu")),
        extra,
        errors,
        warnings,
      });
    }
    return { rows, unknownHeaders };
  }
  throw new Error("Không tìm thấy dòng tiêu đề có cột Mã SAP / Mã hàng / Code — vui lòng dùng file mẫu");
}
