import * as XLSX from "xlsx";
import { keChinh, type TonKhoUploadRow } from "./khoApi";

// Đọc file danh mục vật tư ngay trên trình duyệt. Từ 26/10/2026 danh mục CHỈ dùng file tồn kho TemTonKho (ghép từ tồn SAP
// MB52 + thông tin VTM + file kệ): sheet đầu có dòng tiêu đề Mã SAP, Tên vật tư, Nhóm hàng, ĐVT, Số lượng / tem, Mã NCU,
// Nhà cung ứng, Màu, Ngày nhập, Vị trí kho — mỗi dòng 1 lô (mã lặp = nhiều dòng). Sheet "Kiểm tra" / "Ghi chú" bỏ qua.
// File MB52 / VTM gốc không nhận nữa (danh mục cũ đã thay bằng file tồn kho).

const MA_SAP_RE = /^[A-Z0-9]{3}[A-Z]{2}[A-Z0-9]{5}$/;
// Lô nhập trước năm 2024 không đưa vào kho nữa (chốt 28/10/2026 — tem 2021–2023 đã xoá khỏi hệ thống); dòng không ghi
// ngày nhập vẫn nhận. Máy chủ cũng chặn lại (KHO_TON_KHO_TU ở worker).
export const NGAY_NHAP_TU = "2024-01-01";

const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9/ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const text = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
// Mã SAP gõ tay hay dính khoảng trắng, dấu nháy cuối ("P12SN2F488'") — bỏ đi rồi mới kiểm tra.
const maSap = (v: unknown) => String(v ?? "").toUpperCase().replace(/[\s'’`"]/g, "");
const pad2 = (n: number) => String(n).padStart(2, "0");

function dateOf(v: unknown): string | null {
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    return d && d.y > 1900 ? `${d.y}-${pad2(d.m)}-${pad2(d.d)}` : null;
  }
  const s = text(v);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${pad2(+m[2])}-${pad2(+m[3])}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${pad2(+m[2])}-${pad2(+m[1])}`;
  return null;
}
const numOf = (v: unknown): number | null => {
  if (typeof v === "number") return isFinite(v) ? v : null;
  const s = text(v).replace(/,/g, ".");
  return s && isFinite(Number(s)) ? Number(s) : null;
};

export type TonKhoParsed = {
  kind: "TONKHO";
  fileName: string;
  rows: TonKhoUploadRow[];
  stats: { dong: number; sai: number; cu: number; ma: number; viTri: number; ke: number; ngay: number; ncc: number; mau: number };
};

type Aoa = unknown[][];

function findTonKho(aoa: Aoa, fileName: string): TonKhoParsed | null {
  const h = aoa.slice(0, 10).findIndex((r) => (r || []).some((c) => norm(c) === "ma sap") && (r || []).some((c) => norm(c) === "vi tri kho"));
  if (h < 0) return null;
  const head = (aoa[h] || []).map(norm);
  const col = (...names: string[]) => head.findIndex((c) => names.includes(c));
  const c = {
    ma: col("ma sap"),
    ten: col("ten vat tu"),
    nhom: col("nhom hang"),
    dvt: col("dvt"),
    sl: col("so luong / tem", "so luong/tem", "so luong"),
    nccMa: col("ma ncu"),
    nccTen: col("nha cung ung"),
    mau: col("mau"),
    ngay: col("ngay nhap"),
    viTri: col("vi tri kho"),
    ghiChuVt: col("ghi chu vi tri"),
  };
  const get = (r: unknown[], i: number) => (i >= 0 ? r[i] : "");
  const rows: TonKhoUploadRow[] = [];
  const stats = { dong: 0, sai: 0, cu: 0, ma: 0, viTri: 0, ke: 0, ngay: 0, ncc: 0, mau: 0 };
  const kes = new Set<string>();
  for (let i = h + 1; i < aoa.length; i++) {
    const r = aoa[i] || [];
    if (!r.some((v) => text(v))) continue;
    stats.dong++;
    const ma = maSap(get(r, c.ma));
    if (!MA_SAP_RE.test(ma)) {
      stats.sai++;
      continue;
    }
    const viTri = text(get(r, c.viTri));
    const row: TonKhoUploadRow = [
      ma,
      text(get(r, c.ten)),
      text(get(r, c.nhom)),
      text(get(r, c.dvt)),
      numOf(get(r, c.sl)),
      text(get(r, c.nccMa)),
      text(get(r, c.nccTen)).toUpperCase(),
      text(get(r, c.mau)),
      dateOf(get(r, c.ngay)) || "",
      viTri,
      text(get(r, c.ghiChuVt)),
    ];
    if (row[8] && row[8] < NGAY_NHAP_TU) {
      stats.cu++;
      continue;
    }
    rows.push(row);
    if (viTri) {
      stats.viTri++;
      viTri.split(", ").forEach((p) => kes.add(keChinh(p)));
    }
    if (row[8]) stats.ngay++;
    if (row[6]) stats.ncc++;
    if (row[7]) stats.mau++;
  }
  stats.ma = new Set(rows.map((r) => r[0])).size;
  stats.ke = kes.size;
  return { kind: "TONKHO", fileName, rows, stats };
}

export async function parseDanhMucFile(file: File): Promise<TonKhoParsed> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  let cu = false;
  for (const name of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: "" });
    const parsed = findTonKho(aoa, file.name);
    if (parsed) return parsed;
    const heads = aoa.slice(0, 20).flatMap((r) => (r || []).map(norm));
    if (heads.includes("mtr code") || (heads.includes("material") && heads.includes("material description"))) cu = true;
  }
  throw new Error(
    cu
      ? "Đây là file MB52 hoặc VTM gốc. Danh mục giờ chỉ dùng file tồn kho TemTonKho (có cột Mã SAP … Vị trí kho)."
      : "Không nhận ra file. Cần file tồn kho TemTonKho có dòng tiêu đề Mã SAP, Tên vật tư, …, Ngày nhập, Vị trí kho."
  );
}
