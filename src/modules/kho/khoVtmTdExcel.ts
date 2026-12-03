import * as XLSX from "xlsx";
import type { TdDongGui } from "./khoApi";

// Đọc file VTM hằng tuần (VD "THÔNG TIN VTM W45-L1") cho mục Tiến độ VTM (6/11/2026) ngay trên trình duyệt: dòng tiêu đề có SO#
// và MTR CODE, dòng ngay dưới là tiêu đề phụ (SUPPLIER CODE / NAME, ĐM SX/∑SL, MŨ&TC, GC, PLM, SOCKBED, ETA VT W45-L1…). Cột
// COLOR đầu tiên là màu giày, COLOR sau MTR CODE là màu vật tư. Mỗi dòng có SO# = 1 dòng tiến độ (mã SAP 10 ký tự, hoặc giữ chữ
// ở MTR CODE — NEW, LÓT TẨY… — là "Chưa có mã"; dòng đầu SO không có vật tư thì bỏ). Ô tình trạng là ngày thì đổi ra YYYY-MM-DD.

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
function ngay(v: unknown): string {
  if (typeof v === "number") {
    if (v < 20000 || v > 80000) return "";
    const d = XLSX.SSF.parse_date_code(v);
    return d && d.y > 1900 ? `${d.y}-${pad2(d.m)}-${pad2(d.d)}` : "";
  }
  const s = text(v);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad2(+m[2])}-${pad2(+m[3])}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  return m ? `${m[3]}-${pad2(+m[2])}-${pad2(+m[1])}` : "";
}
// Ô tình trạng / ngày: ngày → YYYY-MM-DD, chữ giữ nguyên (OK, CTT, CXL, ghi chú…), số lạ bỏ.
const oTt = (v: unknown) => ngay(v) || (typeof v === "number" ? "" : text(v));
const so = (v: unknown): number | null => {
  if (typeof v === "number") return isFinite(v) ? v : null;
  const s = text(v).replace(/,/g, ".");
  return s && isFinite(Number(s)) ? Number(s) : null;
};

export type TdParsed = { fileName: string; etaCot: string; rows: TdDongGui[]; stats: { dong: number; so: number; ma: number; chuaMa: number } };

export async function docFileTienDo(file: File): Promise<TdParsed> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  for (const name of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: "" });
    const h = aoa.slice(0, 20).findIndex((r) => (r || []).some((c) => norm(c) === "so") && (r || []).some((c) => norm(c) === "mtr code"));
    if (h < 0) continue;
    const head = (aoa[h] || []).map(norm);
    const sub = (aoa[h + 1] || []).map(norm);
    const n = Math.max(head.length, sub.length);
    const tim = (f: (s: string) => boolean, tu = 0) => {
      for (let c = tu; c < n; c++) if (f(head[c] || "")) return c;
      return -1;
    };
    const timSub = (f: (s: string) => boolean) => {
      for (let c = 0; c < n; c++) if (f(sub[c] || "")) return c;
      return tim(f);
    };
    const ma = tim((x) => x === "mtr code");
    const sup = [...Array(n).keys()].filter((c) => head[c] === "supplier");
    const c = {
      so: tim((x) => x === "so"),
      project: tim((x) => x === "project"),
      colorGiay: tim((x) => x === "color"),
      mauSo: tim((x) => x === "mau"),
      ss: tim((x) => x === "ss"),
      etd: tim((x) => x === "etd"),
      sample: tim((x) => x === "sample"),
      classify: tim((x) => x === "classify"),
      nccMa: sup.find((i) => sub[i] === "code") ?? sup[0] ?? -1,
      nccTen: sup.find((i) => sub[i] === "name") ?? sup[1] ?? -1,
      user: tim((x) => x === "user"),
      nguonNcu: tim((x) => x === "nguon ncu"),
      chiTiet: tim((x) => x === "chi tiet"),
      ma,
      moTa: tim((x) => x === "material description" || x === "material", ma + 1),
      mau: tim((x) => x === "color", ma + 1),
      pantone: tim((x) => x === "pantone"),
      dvt: tim((x) => x.startsWith("unit")),
      dm: timSub((x) => x.startsWith("dm sx")),
      reservation: tim((x) => x === "reservation"),
      muTc: timSub((x) => x === "mu tc"),
      gc: timSub((x) => x === "gc"),
      plm: timSub((x) => x === "plm"),
      sockbed: timSub((x) => x === "sockbed"),
      eta: timSub((x) => x.startsWith("eta")),
      ghiChu: tim((x) => x.startsWith("so bill") || x.startsWith("ghi chu")),
    };
    if (c.eta < 0) throw new Error(`Sheet "${name}" có cột SO# và MTR CODE nhưng không thấy cột ETA VT (tình trạng vật tư).`);
    const etaCot = text((aoa[h + 1] || [])[c.eta]) || text((aoa[h] || [])[c.eta]);
    const g = (r: unknown[], i: number) => (i >= 0 ? r[i] : "");
    const rows: TdDongGui[] = [];
    aoa.slice(h + 2).forEach((r, i) => {
      if (!r) return;
      const soV = text(g(r, c.so)).replace(/\s+/g, "").toUpperCase();
      if (!soV || !/[A-Z0-9]{4}/.test(soV)) return;
      const maV = String(g(r, c.ma) ?? "").toUpperCase().replace(/[\s'’`"]/g, "");
      const coMa = MA_SAP_RE.test(maV);
      // Dòng đầu mỗi SO (chỉ có thông tin SO, không có vật tư) — không phải dòng vật tư.
      if (!coMa && !text(g(r, c.ma)) && !text(g(r, c.moTa))) return;
      rows.push({
        so: soV,
        stt: h + 3 + i,
        ma: coMa ? maV : "",
        maGoc: coMa ? "" : text(g(r, c.ma)),
        project: text(g(r, c.project)),
        colorGiay: text(g(r, c.colorGiay)),
        mauSo: text(g(r, c.mauSo)),
        ss: text(g(r, c.ss)),
        etd: ngay(g(r, c.etd)) || text(g(r, c.etd)),
        sample: oTt(g(r, c.sample)),
        classify: text(g(r, c.classify)),
        nccMa: text(g(r, c.nccMa)),
        nccTen: text(g(r, c.nccTen)),
        user: text(g(r, c.user)),
        nguonNcu: text(g(r, c.nguonNcu)),
        chiTiet: text(g(r, c.chiTiet)),
        moTa: text(g(r, c.moTa)),
        mau: text(g(r, c.mau)),
        pantone: text(g(r, c.pantone)),
        dvt: text(g(r, c.dvt)),
        dm: so(g(r, c.dm)),
        reservation: text(g(r, c.reservation)),
        muTc: oTt(g(r, c.muTc)),
        gc: oTt(g(r, c.gc)),
        plm: oTt(g(r, c.plm)),
        sockbed: oTt(g(r, c.sockbed)),
        eta: oTt(g(r, c.eta)),
        ghiChu: oTt(g(r, c.ghiChu)).replace(/^#(N\/A|VALUE!|REF!)$/, ""),
      });
    });
    if (!rows.length) throw new Error(`Sheet "${name}" không có dòng nào có SO#.`);
    return {
      fileName: file.name,
      etaCot,
      rows,
      stats: { dong: rows.length, so: new Set(rows.map((r) => r.so)).size, ma: new Set(rows.map((r) => r.ma).filter(Boolean)).size, chuaMa: rows.filter((r) => !r.ma).length },
    };
  }
  throw new Error("Không nhận ra file. Cần file VTM có dòng tiêu đề SO#, MTR CODE và cột ETA VT.");
}

// Chia đợt gửi: mỗi đợt ≤ max dòng, giữ trọn các dòng của 1 SO trong 1 đợt (máy chủ xoá dòng cũ của SO rồi ghi lại).
export function chiaDot(rows: TdDongGui[], max = 1500): TdDongGui[][] {
  const theoSo = new Map<string, TdDongGui[]>();
  for (const r of rows) theoSo.set(r.so, [...(theoSo.get(r.so) || []), r]);
  const dot: TdDongGui[][] = [];
  let cur: TdDongGui[] = [];
  for (const ds of theoSo.values()) {
    if (cur.length && cur.length + ds.length > max) {
      dot.push(cur);
      cur = [];
    }
    cur = cur.concat(ds);
  }
  if (cur.length) dot.push(cur);
  return dot;
}
