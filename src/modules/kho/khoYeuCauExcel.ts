import * as XLSX from "xlsx";
import type { YcDongGui } from "./khoApi";
import { so } from "./khoNhapExcel";

// Đọc yêu cầu xuất (4/11/2026) — file TEMPLATE của bộ phận mẫu (sheet "TEMPLATE", dòng tiêu đề có cột Material) hoặc dữ liệu
// dán: dòng copy từ TEMPLATE (có hay không có dòng tiêu đề) hoặc gọn 3 cột Mã SAP | Số lượng | ĐVT. Cột ĐơnVị / MÃ THAY THẾ của
// file là công thức — đọc giá trị đã tính trong file ("-" = không có mã thay thế).

export const MA_SAP_RE = /^[A-Z0-9]{3}[A-Z]{2}[A-Z0-9]{5}$/;
type Cot = keyof YcDongGui | "wc" | "so";
// Tên cột đã bỏ dấu, viết hoa, bỏ khoảng trắng → trường.
const TEN_COT: [Cot, RegExp][] = [
  ["ma", /^(MATERIAL|MASAP|MAVT|MAVATTU|SAP|SAPCODE)$/],
  ["sl", /^(SOLUONG|SL|QTY|QUANTITY|SLYEUCAU)$/],
  ["dvt", /^(DONVI|DVT|UNIT|UOM)$/],
  ["grid", /^(GRIDSIZE|SIZE)$/],
  ["text", /^TEXT$/],
  // File nhu cầu (02/12/2026, tab "nhu cầu…" của Template_ZMB21): cột SO thay cho Text — chỉ dùng khi không có cột Text.
  ["so", /^SO$/],
  ["sn", /^SN$/],
  ["mua", /^MUA$/],
  ["mauSo", /^MAU#?$/],
  ["project", /^PROJECT$/],
  ["color", /^COLOU?R$/],
  ["nguoiDeNghi", /^NGUOIDENGHI$/],
  ["maThayThe", /^MATHAYTHE$/],
  ["wc", /^WORKCENTER$/],
];
// Cột của dòng copy từ TEMPLATE không kèm tiêu đề (đúng thứ tự file mẫu): Base date | Plant | G/L | Cost Center | Work Center |
// (PVSX) | Material | Số Lượng | ĐơnVị | Grid size | Text | SN | MÙA | Mẫu # | Project | COLOR | NGƯỜI ĐỀ NGHỊ | MÃ THAY THẾ.
const VI_TRI_TEMPLATE: Partial<Record<Cot, number>> = {
  wc: 4, ma: 6, sl: 7, dvt: 8, grid: 9, text: 10, sn: 11, mua: 12, mauSo: 13, project: 14, color: 15, nguoiDeNghi: 16, maThayThe: 17,
};

const boDau = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "D")
    .toUpperCase()
    .replace(/\s+/g, "");
const chu = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const ma10 = (v: unknown) => String(v ?? "").replace(/\s+/g, "").toUpperCase();
// Mã thay thế: "-" / trống / #N/A = không có; "KhôngSD" giữ nguyên để máy chủ báo.
const thayThe = (v: unknown) => {
  const t = chu(v);
  return !t || t === "-" || /^#N\/?A$/i.test(t) ? "" : t;
};

// bang (6/11/2026): sheet + dòng tiêu đề + cột mã / Text (SO) / mã thay thế của file — để lưu file gốc, máy chủ vẽ ảnh gửi Zalo.
export type YcDoc = {
  dong: YcDongGui[];
  workCenter: string;
  boQua: number;
  nguon: string;
  sheets?: string[]; // các sheet đọc được của file (02/12/2026) — đổi sheet khi máy chọn sai
  bang?: { sheet: string; hang: number; cot: { ma?: number; text?: number; maThayThe?: number } };
};

function tuBang(aoa: unknown[][], cot: Partial<Record<Cot, number>>, tu: number): YcDoc {
  const dong: YcDongGui[] = [];
  let workCenter = "";
  let boQua = 0;
  const lay = (r: unknown[], k: Cot) => (cot[k] == null ? "" : r[cot[k] as number]);
  for (const r of aoa.slice(tu)) {
    const ma = ma10(lay(r, "ma"));
    // File nhu cầu dạng H / I (02/12/2026): Work Center nằm ở dòng H (đầu phiếu, không có mã) phía trên các dòng mã.
    // Dòng không mã chỉ nhận Work Center dạng mã ngắn (VP02, MAUVP2) — bỏ dòng hướng dẫn kiểu "Ghi tên của Workcenter…".
    const wc = chu(lay(r, "wc"));
    if (!workCenter && (ma || /^[A-Z0-9_.-]{2,12}$/i.test(wc))) workCenter = wc;
    if (!ma) continue;
    // Dòng tổng / ghi chú lẫn trong bảng (không phải mã SAP, không có số lượng) thì bỏ.
    const sl = so(lay(r, "sl"));
    if (!MA_SAP_RE.test(ma) && sl == null) {
      boQua++;
      continue;
    }
    dong.push({
      ma,
      sl: sl ?? 0,
      dvt: chu(lay(r, "dvt")).toUpperCase(),
      grid: chu(lay(r, "grid")),
      text: chu(lay(r, "text")),
      sn: chu(lay(r, "sn")),
      mua: chu(lay(r, "mua")),
      mauSo: chu(lay(r, "mauSo")),
      project: chu(lay(r, "project")),
      color: chu(lay(r, "color")),
      nguoiDeNghi: chu(lay(r, "nguoiDeNghi")),
      maThayThe: thayThe(lay(r, "maThayThe")),
    });
  }
  return { dong, workCenter, boQua, nguon: "" };
}

// Dòng tiêu đề: dòng đầu có ô "Material" (hoặc tên cột mã SAP khác) — trả vị trí các cột.
function timTieuDe(aoa: unknown[][]): { hang: number; cot: Partial<Record<Cot, number>> } | null {
  for (let i = 0; i < Math.min(aoa.length, 15); i++) {
    const cot: Partial<Record<Cot, number>> = {};
    (aoa[i] || []).forEach((c, j) => {
      const t = boDau(c);
      const hit = TEN_COT.find(([, re]) => re.test(t));
      if (hit && cot[hit[0]] == null) cot[hit[0]] = j;
    });
    if (cot.text == null && cot.so != null) cot.text = cot.so;
    if (cot.ma != null && cot.sl != null) return { hang: i, cot };
  }
  return null;
}

// Chọn sheet (02/12/2026, người dùng chốt): sheet TEMPLATE → lấy luôn; không có thì sheet tên "nhu cầu…" xếp cuối cùng (file
// Template_ZMB21 có "nhu cầu" và "nhu cầu (2)" — lấy "(2)"); không có nữa thì sheet đọc được đầu tiên như cũ. Các sheet đọc được
// trả về trong `sheets` để người tải đổi sheet nếu máy chọn sai (gọi lại với tham số sheet).
const laNhuCau = (n: string) => /^NHUCAU/.test(boDau(n));
export async function docFileYeuCau(file: File, sheet?: string): Promise<YcDoc> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
  const doc = (n: string): YcDoc | null => {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, defval: "", raw: true });
    const td = timTieuDe(aoa);
    if (!td) return null;
    const kq = tuBang(aoa, td.cot, td.hang + 1);
    if (!kq.dong.length) return null;
    return { ...kq, nguon: `sheet ${n}`, bang: { sheet: n, hang: td.hang, cot: { ma: td.cot.ma, text: td.cot.text, maThayThe: td.cot.maThayThe } } };
  };
  const doc1 = new Map<string, YcDoc>();
  for (const n of wb.SheetNames) {
    const kq = doc(n);
    if (kq) doc1.set(n, kq);
  }
  const sheets = [...doc1.keys()];
  if (!sheets.length) throw new Error("Không thấy bảng yêu cầu trong file (cần dòng tiêu đề có cột Material / MA SAP và Số Lượng / SL, như file TEMPLATE).");
  const chon =
    (sheet && doc1.has(sheet) ? sheet : "") ||
    sheets.find((n) => boDau(n) === "TEMPLATE") ||
    [...sheets].reverse().find(laNhuCau) ||
    sheets[0];
  return { ...(doc1.get(chon) as YcDoc), sheets };
}

// Dữ liệu dán: có dòng tiêu đề → theo tên cột; dòng copy từ TEMPLATE (cột thứ 7 là mã SAP) → theo vị trí file mẫu; còn lại →
// cột đầu tiên có mã SAP, số lượng là cột số kế tiếp, ĐVT là cột chữ sau đó.
export function docDanYeuCau(text: string): YcDoc {
  const aoa = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.split("\t"))
    .filter((r) => r.some((c) => c.trim()));
  if (!aoa.length) return { dong: [], workCenter: "", boQua: 0, nguon: "" };
  const td = timTieuDe(aoa);
  if (td) return { ...tuBang(aoa, td.cot, td.hang + 1), nguon: "theo dòng tiêu đề" };
  const demMa = (j: number) => aoa.filter((r) => MA_SAP_RE.test(ma10(r[j]))).length;
  if (aoa.some((r) => r.length >= 9) && demMa(6) >= Math.ceil(aoa.length / 2)) return { ...tuBang(aoa, VI_TRI_TEMPLATE, 0), nguon: "dòng copy từ TEMPLATE" };
  const rong = Math.max(...aoa.map((r) => r.length));
  let jMa = -1;
  for (let j = 0; j < rong && jMa < 0; j++) if (demMa(j) >= Math.ceil(aoa.length / 2)) jMa = j;
  if (jMa < 0) throw new Error("Không thấy cột mã SAP trong dữ liệu dán (mã 10 ký tự, VD P12ST1CK30).");
  let jSl = -1;
  for (let j = jMa + 1; j < rong && jSl < 0; j++) if (aoa.filter((r) => so(r[j]) != null).length >= Math.ceil(aoa.length / 2)) jSl = j;
  if (jSl < 0) throw new Error("Không thấy cột số lượng sau cột mã SAP.");
  const jDv = jSl + 1 < rong && aoa.some((r) => /^[A-Za-z]{1,5}\d?$/.test(chu(r[jSl + 1]))) ? jSl + 1 : -1;
  return { ...tuBang(aoa, { ma: jMa, sl: jSl, ...(jDv >= 0 ? { dvt: jDv } : {}) }, 0), nguon: "3 cột mã SAP, số lượng, ĐVT" };
}
