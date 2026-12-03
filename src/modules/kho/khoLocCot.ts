// Lọc theo cột kiểu Excel (03/12/2026) — phần tính thuần, không React, có test riêng (tests/kho/loc-cot.test.mjs).
// Mỗi cột cho 1 hoặc nhiều giá trị chữ / dòng (VD phiếu nhiều SO, nhiều Project). Dòng khớp cột khi có ít nhất 1 giá trị nằm
// trong danh sách đã tick. Các cột cộng dồn (AND). Danh sách giá trị của 1 cột lấy từ các dòng đã qua lọc của CÁC CỘT KHÁC
// (như Excel), cộng thêm các giá trị đang tick để bỏ tick được.

export const TRONG = "(Trống)";

export type CotLoc<T> = {
  key: string;
  ten: string;
  giaTri: (r: T) => string[];
  // Khoá sắp xếp A→Z (mặc định: giá trị đầu tiên). Số thì so theo số.
  sapXep?: (r: T) => string | number;
};
export type BoLoc = { chon: Record<string, string[]>; sapXep: { key: string; tang: boolean } | null };
export const LOC_TRONG: BoLoc = { chon: {}, sapXep: null };

const gtCua = <T>(cot: CotLoc<T>, r: T) => {
  const ds = cot.giaTri(r).map((x) => String(x ?? "").trim()).filter(Boolean);
  return ds.length ? [...new Set(ds)] : [TRONG];
};
const soSanh = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });
const cmp = (a: string | number, b: string | number) => (typeof a === "number" && typeof b === "number" ? a - b : soSanh.compare(String(a), String(b)));

// Dòng qua hết các cột đang lọc, trừ cột boQua (dùng để dựng danh sách giá trị của chính cột đó).
export function locDong<T>(rows: T[], cots: CotLoc<T>[], loc: BoLoc, boQua?: string): T[] {
  const dang = cots.filter((c) => c.key !== boQua && (loc.chon[c.key] || []).length > 0).map((c) => ({ c, set: new Set(loc.chon[c.key]) }));
  if (!dang.length) return rows;
  return rows.filter((r) => dang.every(({ c, set }) => gtCua(c, r).some((v) => set.has(v))));
}

// Lọc + sắp xếp (ổn định: bằng nhau giữ thứ tự cũ).
export function apDungLoc<T>(rows: T[], cots: CotLoc<T>[], loc: BoLoc): T[] {
  const out = locDong(rows, cots, loc);
  const s = loc.sapXep;
  const cot = s && cots.find((c) => c.key === s.key);
  if (!s || !cot) return out;
  const khoa = (r: T) => (cot.sapXep ? cot.sapXep(r) : gtCua(cot, r)[0]);
  return out
    .map((r, i) => ({ r, i, k: khoa(r) }))
    .sort((a, b) => {
      // Trống luôn xuống cuối, cả A→Z lẫn Z→A.
      const ta = a.k === TRONG || a.k === "", tb = b.k === TRONG || b.k === "";
      if (ta !== tb) return ta ? 1 : -1;
      return (s.tang ? cmp(a.k, b.k) : cmp(b.k, a.k)) || a.i - b.i;
    })
    .map((x) => x.r);
}

// Giá trị của 1 cột kèm số dòng, A→Z, "(Trống)" cuối.
export function giaTriCot<T>(rows: T[], cots: CotLoc<T>[], loc: BoLoc, key: string): { v: string; n: number }[] {
  const cot = cots.find((c) => c.key === key);
  if (!cot) return [];
  const m = new Map<string, number>();
  for (const r of locDong(rows, cots, loc, key)) for (const v of gtCua(cot, r)) m.set(v, (m.get(v) || 0) + 1);
  for (const v of loc.chon[key] || []) if (!m.has(v)) m.set(v, 0);
  return [...m.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => (a.v === TRONG ? 1 : b.v === TRONG ? -1 : cmp(a.v, b.v)));
}

// Đặt lọc 1 cột: tick đủ mọi giá trị (hoặc không tick gì) = bỏ lọc cột đó.
export function datLocCot(loc: BoLoc, key: string, chon: string[], tatCa: string[]): BoLoc {
  const c = { ...loc.chon };
  const set = new Set(chon);
  if (!set.size || tatCa.every((v) => set.has(v))) delete c[key];
  else c[key] = [...set];
  return { ...loc, chon: c };
}

export const soCotDangLoc = (loc: BoLoc) => Object.values(loc.chon).filter((x) => x.length).length;

// Đọc bộ lọc đã nhớ (localStorage có thể bị chặn / hỏng → bộ lọc trống).
export function docLoc(raw: string | null): BoLoc {
  try {
    const j = raw ? JSON.parse(raw) : null;
    if (!j || typeof j !== "object") return LOC_TRONG;
    const chon: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(j.chon || {})) if (Array.isArray(v) && v.length) chon[k] = v.map(String).slice(0, 500);
    const s = j.sapXep && typeof j.sapXep.key === "string" ? { key: j.sapXep.key, tang: !!j.sapXep.tang } : null;
    return { chon, sapXep: s };
  } catch {
    return LOC_TRONG;
  }
}
