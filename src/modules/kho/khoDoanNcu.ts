import { NcuBiet, fetchNcuBiet } from "./khoApi";

// Đoán NCU cho dòng trống (28/10/2026 — khách yêu cầu tem nào cũng có NCU; file nguồn chỉ có NCU cho ít mã). Chạy trên trang
// web lúc tải file tồn kho / file Excel in tem (không bắt máy chủ dựng chỉ mục cả nghìn dòng). Cách đoán giống lần điền
// production 28/10/2026 (scratchpad ncu/doan_ncu.js), theo thứ tự:
//   0. Mã đó đã có NCU (danh mục / tem — kể cả NCU kho gán tay) → dùng luôn.
//   1. Cùng phần đầu tên với các mã đã biết, các mã đó chỉ về 1 NCU.
//   2. Tên giống nhất: cộng trọng số từ chung (từ hiếm nặng hơn, bỏ từ màu / đơn vị).
//   3. Không trùng từ nào → NCU hay gặp nhất trong nhóm hàng (rồi 2 chữ đầu nhóm, rồi cả kho).
// Kiểm thử trên 191 mã có NCU thật (file VTM): đúng 92% (cách 1: 100%, cách 2: 82%, cách 3: thấp).

export type NcuDoan = { ten: string; ma: string; cach: "Theo mã" | "Cùng phần đầu tên" | "Tên giống nhất" | "Nhóm hàng" };

const keyTen = (ten: string) => {
  let s = (ten || "").toUpperCase().split("_")[0];
  s = s.replace(/\b\d{2}-\d{4}\s*(TPX|TPG|TCX|TSX|TN)?\b.*$/, "").replace(/\d{2,3}(\.\d+)?\s*("|''|”).*$/, "");
  return s.replace(/(^|\s)\d+(\.\d+)?(\s*-\s*\d+(\.\d+)?)?\s*MM\b/g, " ").replace(/[^A-Z0-9]+/g, " ").trim();
};
const STOP = new Set("TCX TPX TPG TSX BLK BLACK WHITE WHT NAVY GREY GRAY RED BLUE GREEN PINK BROWN NAT NATURAL YDS ROL ROLL ANY COLOR THE AND FOR WITH".split(" "));
const toks = (ten: string) =>
  new Set(
    (ten || "")
      .toUpperCase()
      .split("_")[0]
      .split(/[^A-Z0-9]+/)
      .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !STOP.has(w))
  );

export function taoDoanNcu(biet: NcuBiet[]): (ma: string, ten: string, nhom: string) => NcuDoan | null {
  type K = { ma: string; n: string; t: Set<string>; nhom: string; ten: string };
  const theoMa = new Map<string, string>();
  const ks: K[] = [];
  for (const [ma, ten, nhom, nccTen, nccMa] of biet) {
    if (theoMa.has(ma) || !(nccTen || nccMa)) continue;
    const n = `${nccTen}|${nccMa}`;
    theoMa.set(ma, n);
    ks.push({ ma, n, t: toks(ten), nhom, ten });
  }
  const byKey = new Map<string, Set<string>>();
  const df = new Map<string, number>();
  const inv = new Map<string, number[]>();
  ks.forEach((x, i) => {
    const k = keyTen(x.ten);
    if (k) (byKey.get(k) || byKey.set(k, new Set()).get(k)!).add(x.n);
    x.t.forEach((w) => {
      df.set(w, (df.get(w) || 0) + 1);
      (inv.get(w) || inv.set(w, []).get(w)!).push(i);
    });
  });
  const idf = (w: string) => Math.log((ks.length + 1) / ((df.get(w) || 0) + 1));
  const top = (pred: (x: K) => boolean) => {
    const c = new Map<string, number>();
    for (const x of ks) if (pred(x)) c.set(x.n, (c.get(x.n) || 0) + 1);
    return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  };
  const nhomCache = new Map<string, string | null>();
  const theoNhom = (nhom: string) => {
    if (!nhomCache.has(nhom)) nhomCache.set(nhom, top((x) => x.nhom === nhom) || top((x) => !!nhom && x.nhom.slice(0, 2) === nhom.slice(0, 2)) || top(() => true));
    return nhomCache.get(nhom)!;
  };
  const ra = (n: string | null, cach: NcuDoan["cach"]): NcuDoan | null => {
    if (!n) return null;
    const [ten, ma] = n.split("|");
    return { ten, ma, cach };
  };
  return (ma, ten, nhom) => {
    if (theoMa.has(ma)) return ra(theoMa.get(ma)!, "Theo mã");
    const k = keyTen(ten);
    const s = k ? byKey.get(k) : undefined;
    if (s && s.size === 1) return ra([...s][0], "Cùng phần đầu tên");
    const sc = new Map<number, number>();
    for (const w of toks(ten)) for (const i of inv.get(w) || []) sc.set(i, (sc.get(i) || 0) + idf(w));
    if (sc.size) {
      // NCU có mã giống nhất điểm cao nhất; hoà điểm → NCU có nhiều mã đạt điểm đó hơn
      const best = new Map<string, { v: number; c: number }>();
      for (const [i, v] of sc) {
        const b = best.get(ks[i].n) || { v: 0, c: 0 };
        if (v > b.v + 1e-9) best.set(ks[i].n, { v, c: 1 });
        else if (Math.abs(v - b.v) < 1e-9) best.set(ks[i].n, { v: b.v, c: b.c + 1 });
      }
      return ra([...best].sort((a, z) => z[1].v - a[1].v || z[1].c - a[1].c)[0][0], "Tên giống nhất");
    }
    return ra(theoNhom(nhom), "Nhóm hàng");
  };
}

// Tải danh sách mã đã biết NCU rồi dựng hàm đoán (thêm các dòng có NCU trong chính file đang tải).
export async function layDoanNcu(themBiet: NcuBiet[] = []) {
  return taoDoanNcu([...themBiet, ...(await fetchNcuBiet())]);
}
