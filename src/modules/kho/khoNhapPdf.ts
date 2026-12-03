// Đọc chứng từ PDF có chữ (4/11/2026; PDF xuất từ máy — invoice Marc Steven Leather…) thành bảng như sheet Excel để bộ đọc
// khoNhapExcel dò cột như thường: pdf.js lấy từng mẩu chữ + toạ độ; mẩu cùng độ cao (±2pt) là 1 dòng; cột dựng từ các dòng
// nhiều ô (dòng hàng): khoảng x của các ô chồng nhau gộp thành 1 cột, mọi mẩu chữ (cả tiêu đề nhiều tầng so le) xếp vào cột
// chồng nhiều nhất / gần nhất. Mỗi trang 1 sheet. PDF scan (không có chữ) → trang rỗng, bên gọi báo.
// pdf.js nặng (~1MB + worker) nên chỉ tải khi chọn file PDF; worker phục vụ tĩnh ở /kho/pdf.worker.min.mjs.

// h: cỡ chữ (pt) — khe giữa 2 chữ của cùng 1 ô nhỏ hơn ~0,8 cỡ chữ, khe giữa 2 cột rộng hơn nhiều.
type Manh = { s: string; x0: number; x1: number; y: number; h: number };

// Mẩu chữ trên 1 trang → các dòng (trên xuống), mỗi dòng các mẩu theo x; mẩu sát nhau ghép thành 1 ô (PDF ghi từng chữ 1 mẩu:
// "DESERT" + "BROWN", "UNIT" + "PRICE").
function thanhDong(manh: Manh[]): Manh[][] {
  const xep = [...manh].sort((a, b) => b.y - a.y || a.x0 - b.x0);
  const dong: { y: number; o: Manh[] }[] = [];
  for (const m of xep) {
    const d = dong.find((x) => Math.abs(x.y - m.y) <= 2);
    if (d) d.o.push(m);
    else dong.push({ y: m.y, o: [m] });
  }
  return dong.map((d) => {
    const o = d.o.sort((a, b) => a.x0 - b.x0);
    const gop: Manh[] = [];
    for (const m of o) {
      const t = gop[gop.length - 1];
      if (t && m.x0 - t.x1 < Math.max(2, 0.8 * Math.min(t.h, m.h))) {
        gop[gop.length - 1] = { s: `${t.s}${m.x0 - t.x1 > 0.5 ? " " : ""}${m.s}`, x0: t.x0, x1: Math.max(t.x1, m.x1), y: t.y, h: t.h };
      } else gop.push({ ...m });
    }
    return gop;
  });
}

// Cột: khoảng x của ô ở các dòng bảng (nhiều ô nhất: ≥ 4 ô và ≥ 60% số ô của dòng nhiều ô nhất — dòng địa chỉ dài "THAI BINH
// KIEN GIANG JOINT STOCK COMPANY" không được gộp mất cột) gộp lại khi chồng nhau. Không có dòng bảng → mỗi dòng giữ ô theo thứ tự.
function dungCot(dong: Manh[][]): [number, number][] {
  const nguong = Math.max(4, Math.ceil(0.6 * Math.max(0, ...dong.map((d) => d.length))));
  const khoang = dong
    .filter((d) => d.length >= nguong)
    .flat()
    .map((m) => [m.x0, m.x1] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const cot: [number, number][] = [];
  for (const [a, b] of khoang) {
    const t = cot[cot.length - 1];
    if (t && a <= t[1] + 1) t[1] = Math.max(t[1], b);
    else cot.push([a, b]);
  }
  return cot;
}

function vaoCot(m: Manh, cot: [number, number][]): number {
  let best = -1;
  let chong = 0;
  cot.forEach(([a, b], i) => {
    const c = Math.min(b, m.x1) - Math.max(a, m.x0);
    if (c > chong) {
      chong = c;
      best = i;
    }
  });
  if (best >= 0) return best;
  const giua = (m.x0 + m.x1) / 2;
  let gan = 0;
  cot.forEach(([a, b], i) => {
    if (Math.abs((a + b) / 2 - giua) < Math.abs((cot[gan][0] + cot[gan][1]) / 2 - giua)) gan = i;
  });
  return gan;
}

// Mã SAP (cùng dạng khoNhapExcel.MA_SAP_RE — không import để khỏi vòng phụ thuộc).
const MA_SAP = /^(?=(?:[A-Z]*\d){2})[A-Z0-9]{3}[A-Z]{2}[A-Z0-9]{5}$/;
const laSo = (s: string) => /^[$]?[\d.,]+(\s*[A-Za-z]{1,6}\.?)?$/.test(s.trim()) || /^[\d.,]+\s*(USD|VND)$/i.test(s.trim());

// Ô chữ dài bị xuống dòng trong ô hẹp (COSMO: "3120123699_S/P12ST" + dòng dưới "23718"; tên hàng 2 dòng): dòng ngay dưới dòng
// hàng (dòng có số) chỉ có chữ ở các cột dòng hàng đang ghi chữ → nối vào ô phía trên; nối liền thành mã SAP thì không cách.
function noiDongXuong(aoa: string[][]): string[][] {
  const out: string[][] = [];
  let hang: string[] | null = null;
  let noi = 0;
  for (const row of aoa) {
    const co = row.map((c, i) => [i, c] as const).filter(([, c]) => c);
    const laTiep = hang && noi < 2 && co.length > 0 && co.every(([i]) => hang![i] && !laSo(hang![i]));
    if (laTiep) {
      for (const [i, c] of co) {
        const truoc = hang![i];
        const cuoi = (truoc.match(/[A-Z0-9]+$/) || [""])[0];
        const dau = (c.match(/^[A-Z0-9]+/) || [""])[0];
        hang![i] = cuoi && dau && MA_SAP.test(cuoi + dau) ? truoc + c : `${truoc} ${c}`;
      }
      noi++;
      continue;
    }
    out.push(row);
    hang = row.some((c) => c && laSo(c)) ? row : null;
    noi = 0;
  }
  return out;
}

// workerSrc: đường dẫn worker của pdf.js (trình duyệt: file tĩnh /kho/pdf.worker.min.mjs; chạy thử bằng Node: file trong
// node_modules).
export async function docPdfBang(data: ArrayBuffer, workerSrc = "/kho/pdf.worker.min.mjs"): Promise<{ name: string; aoa: string[][] }[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;
  const out: { name: string; aoa: string[][] }[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const manh: Manh[] = [];
    for (const it of tc.items) {
      if (!("str" in it) || !it.str.trim()) continue;
      const x0 = it.transform[4];
      const h = Math.hypot(it.transform[2], it.transform[3]) || it.height || 8;
      manh.push({ s: it.str.replace(/\s+/g, " ").trim(), x0, x1: x0 + (it.width || it.str.length * 4), y: it.transform[5], h });
    }
    const dong = thanhDong(manh);
    const cot = dungCot(dong);
    const aoa = dong.map((d) => {
      if (!cot.length) return d.map((m) => m.s);
      const row: string[] = Array(cot.length).fill("");
      for (const m of d) {
        const c = vaoCot(m, cot);
        row[c] = row[c] ? `${row[c]} ${m.s}` : m.s;
      }
      return row;
    });
    out.push({ name: doc.numPages > 1 ? `Trang ${p}` : "PDF", aoa: noiDongXuong(aoa) });
  }
  await doc.destroy();
  return out;
}
