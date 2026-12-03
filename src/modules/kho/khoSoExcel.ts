import * as XLSX from "xlsx";
import type { SoFileRow } from "./khoApi";

// Đọc file VTM / Spec sheet (VD "THÔNG TIN VTM W43-L2-CN") ngay trên trình duyệt để lấy SO cho phiếu xuất (30/10/2026):
// dòng tiêu đề có SO#, PROJECT#, COLOR (cột màu giày — cột đầu tiên tên COLOR), Q'TY, ETD, CHI TIẾT, MTR CODE, MATERIAL
// DESCRIPTION, UNIT; dòng ngay dưới có "ĐM SX/ ∑ SL" (tổng định mức SO cần của mã đó) dưới ô NHU CẦU. Mỗi dòng = 1 SO × 1 chi
// tiết × 1 mã — máy chủ cộng dồn định mức các chi tiết dùng chung 1 mã. Dòng không có mã SAP 10 ký tự (GIA CÔNG, NEW SAP,
// trống…) bỏ qua.

const MA_SAP_RE = /^[A-Z0-9]{3}[A-Z]{2}[A-Z0-9]{5}$/;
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
const pad2 = (n: number) => String(n).padStart(2, "0");
function dateOf(v: unknown): string {
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    return d && d.y > 1900 ? `${d.y}-${pad2(d.m)}-${pad2(d.d)}` : "";
  }
  const s = text(v);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad2(+m[2])}-${pad2(+m[3])}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  return m ? `${m[3]}-${pad2(+m[2])}-${pad2(+m[1])}` : "";
}
const numOf = (v: unknown): number => {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  const s = text(v).replace(/,/g, ".");
  return s && isFinite(Number(s)) ? Number(s) : 0;
};

export type SoParsed = { fileName: string; rows: SoFileRow[]; stats: { dong: number; hopLe: number; so: number; ma: number; boQua: number } };

export async function parseSoFile(file: File): Promise<SoParsed> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  for (const name of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: "" });
    const h = aoa.slice(0, 15).findIndex((r) => (r || []).some((c) => norm(c) === "so") && (r || []).some((c) => norm(c) === "mtr code"));
    if (h < 0) continue;
    const head = (aoa[h] || []).map(norm);
    const sub = (aoa[h + 1] || []).map(norm);
    const col = (...names: string[]) => head.findIndex((c) => names.includes(c));
    const c = {
      so: col("so"),
      project: col("project"),
      mau: col("color"),
      soDoi: col("q ty", "qty"),
      etd: col("etd"),
      mua: col("ss"),
      loaiMau: col("mau"),
      chiTiet: col("chi tiet"),
      ma: col("mtr code"),
      ten: col("material description", "material"),
      dvt: head.findIndex((x) => x.startsWith("unit")),
      dinhMuc: sub.findIndex((x) => x.startsWith("dm sx")),
    };
    if (c.dinhMuc < 0) {
      const nhuCau = col("nhu cau");
      if (nhuCau >= 0) c.dinhMuc = nhuCau + 1;
    }
    if (c.dinhMuc < 0) throw new Error(`Sheet "${name}" có cột SO# và MTR CODE nhưng không thấy cột "ĐM SX/ ∑ SL" (định mức) dưới ô NHU CẦU.`);
    const get = (r: unknown[], i: number) => (i >= 0 ? r[i] : "");
    const rows: SoFileRow[] = [];
    let dong = 0;
    for (const r of aoa.slice(h + 2)) {
      if (!r || !text(get(r, c.so))) continue;
      dong++;
      const ma = String(get(r, c.ma) ?? "").toUpperCase().replace(/[\s'’`"]/g, "");
      if (!MA_SAP_RE.test(ma)) continue;
      rows.push({
        so: String(get(r, c.so) ?? "").replace(/\s+/g, "").toUpperCase(),
        project: text(get(r, c.project)),
        mauGiay: text(get(r, c.mau)),
        soDoi: numOf(get(r, c.soDoi)) || null,
        etd: dateOf(get(r, c.etd)),
        mua: text(get(r, c.mua)),
        loaiMau: text(get(r, c.loaiMau)),
        ma,
        ten: text(get(r, c.ten)),
        dvt: text(get(r, c.dvt)),
        dinhMuc: numOf(get(r, c.dinhMuc)),
        chiTiet: text(get(r, c.chiTiet)),
      });
    }
    if (!rows.length) throw new Error(`Sheet "${name}" không có dòng nào có SO# và mã SAP (MTR CODE) 10 ký tự.`);
    return {
      fileName: file.name,
      rows,
      stats: { dong, hopLe: rows.length, so: new Set(rows.map((r) => r.so)).size, ma: new Set(rows.map((r) => r.ma)).size, boQua: dong - rows.length },
    };
  }
  throw new Error("Không nhận ra file. Cần file VTM / Spec sheet có dòng tiêu đề SO#, MTR CODE và cột định mức ĐM SX/ ∑ SL.");
}
