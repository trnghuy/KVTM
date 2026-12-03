import { fmtQty } from "./khoApi";

// Nhập số thực tế theo Mét + Yard (2/11/2026): mỗi tem 2 ô Mét / Yard, gõ ô nào ô kia tự đổi (1 yard = 0,9144 m, làm tròn 2 số
// lẻ); số lưu là mét — kể cả PCS / KG… (tem nhập xong mang đơn vị M).
// 4/11/2026: dòng file ghi FT2 (chỉ chữ "FT2" / "Ft2"; SF, SQF… vẫn là đơn vị khác) chỉ 1 ô FT2, lưu đúng số ft2, tem giữ FT2.
// Tem không có dòng file thì theo đơn vị trên tem.
// Số trên file hiện đúng như file (100 YD); thiếu / thừa tính theo đơn vị trên file: YD so bằng yard, M (hoặc file không ghi
// đơn vị) so bằng mét, FT2 so bằng ft2, đơn vị khác (PCS, KG…) không so được ("—").

export const YARD_M = 0.9144;
const r2 = (n: number) => Math.round(n * 100) / 100;
export const mSangYd = (m: number) => r2(m / YARD_M);
export const ydSangM = (yd: number) => r2(yd * YARD_M);

const chuan = (dvt: string | null | undefined) => String(dvt || "").toUpperCase().replace(/[\s.]/g, "");
// "YD", "Yards", "54\"YD" (khổ dính trước đơn vị).
export const laYard = (dvt: string | null | undefined) => /(^|[^A-Z])(Y|YD|YDS|YARD|YARDS)$/.test(chuan(dvt));
export const laMet = (dvt: string | null | undefined) => /^(M|MET|MTR|MTRS|METER|METERS|METRE|METRES|MÉT)?$/.test(chuan(dvt));
export const laFt2 = (dvt: string | null | undefined) => chuan(dvt) === "FT2";
// Ô số khi xuất (4/11/2026), theo đơn vị trên tem: M (hoặc không ghi) → 2 ô Mét / Yard, lưu mét; FT2 → 1 ô ft2; đơn vị khác
// (PAA, Z5, EA…) → 1 ô theo đơn vị tem.
export const kieuOXuat = (dvt: string | null | undefined): "my" | "mot" => (laMet(dvt) ? "my" : "mot");

// Số + đơn vị đúng như file của 1 dòng phiếu nhập (dòng yard đã đổi sang mét khi tải: số gốc nằm ở slGoc / dvtGoc).
export function soTrenFile(d: { sl: number | null; dvt: string; slGoc?: number | null; dvtGoc?: string }) {
  if (d.slGoc != null) return { sl: d.slGoc, dvt: d.dvtGoc || d.dvt };
  return { sl: d.sl, dvt: d.dvt };
}
export const soTrenFileText = (d: Parameters<typeof soTrenFile>[0]) => {
  const f = soTrenFile(d);
  return f.sl == null ? "" : `${fmtQty(f.sl)}${f.dvt ? ` ${f.dvt}` : ""}`;
};

// Đơn vị đem so thiếu / thừa: "YD" | "M" | "FT2" | null (không so được).
export function dvSo(dvtFile: string): "YD" | "M" | "FT2" | null {
  if (laYard(dvtFile)) return "YD";
  if (laFt2(dvtFile)) return "FT2";
  if (laMet(dvtFile)) return "M";
  return null;
}

// Thiếu (dương) / thừa (âm) của 1 dòng theo đơn vị trên file; tongMet: tổng số thực tế (số được lưu: mét, dòng FT2 là ft2).
// tongYd: tổng theo ô Yard (đã gõ / tự đổi) — dùng khi file ghi yard để khỏi lệch do làm tròn. null = không so được.
export function thieuTheoFile(
  d: Parameters<typeof soTrenFile>[0],
  tongMet: number,
  tongYd?: number
): { thieu: number; dv: string } | null {
  const f = soTrenFile(d);
  const dv = dvSo(f.dvt);
  if (f.sl == null || !dv) return null;
  const thuc = dv === "YD" ? (tongYd ?? tongMet / YARD_M) : tongMet;
  return { thieu: r2(f.sl - thuc), dv: f.dvt || dv };
}
