import { BO_PHAN_TEN, PhieuChiTiet, boPhanPhieu, fmtQty, nhomVatTu, tenNhomVt } from "./khoApi";
import { qrPath } from "./temLabel";

// In PHIẾU XUẤT KHO của yêu cầu xuất (4/11/2026) — khổ A4 đứng, cùng khung phiếu xuất kho SAP kho đang dùng (TT, Mã VT Cty, Kho,
// Mô tả Nhóm, Danh mục VT, Quy cách, Màu, Pantone, Mã VT KH, Đvt, Tổng yêu cầu, Tổng thực xuất, Ghi chú). Góc phải có QR
// <origin>/kho?v=xuat&px=<id>: thủ kho quét bằng app kho là mở đúng phiếu, gõ số thực xuất từng mã (máy tự trừ tem). Không có dữ
// liệu thì để trống (Mã VT KH; Mô tả Nhóm khi chưa biết nhóm hàng). Tổng thực xuất: số đã xuất (in lại sau khi xuất thì có số).

export const qrPhieuUrl = (origin: string, id: string) => `${origin}/kho?v=xuat&px=${id}`;

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
// Mã Pantone trong chữ màu (VD "Blackened Pearl 19-3917 TPG" → 19-3917 TPG).
const pantoneCua = (mau: string) => (mau.match(/\b\d{2}-\d{4}(?:\s*(?:TPG|TPX|TCX|TN|C))?\b/i) || [""])[0].toUpperCase();
const mauBo = (mau: string, pt: string) => (pt ? mau.replace(new RegExp(pt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "").replace(/\s+/g, " ").replace(/[\s,;/-]+$/, "").trim() : mau);
const gioVn = (iso: string | null | undefined) => {
  if (!iso) return null;
  const d = new Date(String(iso).includes("T") ? iso : `${String(iso).replace(" ", "T")}Z`);
  return isNaN(d.getTime()) ? null : new Date(d.getTime() + 7 * 3600 * 1000);
};
const p2 = (n: number) => String(n).padStart(2, "0");
const ngayVn = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : esc(iso));

export function phieuXuatHtml(p: PhieuChiTiet, origin: string): string {
  const lap = gioVn(p.createdAt) || new Date(Date.now() + 7 * 3600 * 1000);
  const nay = new Date(Date.now() + 7 * 3600 * 1000);
  const { size, d } = qrPath(qrPhieuUrl(origin, p.id));
  // 03/12/2026 (phương án 3A): cột Ngày nhập sau Mã VT Cty; mã có nhiều ngày nhập tách nhiều dòng (mỗi ngày số yêu cầu / thực xuất
  // riêng), các ô chung của mã gộp dọc. Phần tồn không đủ: dòng "Thiếu". Phiếu cũ chưa có chia ngày: 1 dòng như trước.
  const dong = p.dong
    .map((x, i) => {
      const mau = x.mau || "";
      const pt = pantoneCua(mau);
      const ngay = x.ngay && x.ngay.length ? x.ngay : [{ ngay: "", sl: x.dinhMuc, daXuat: x.daXuat, cu: true }];
      const rs = ngay.length > 1 ? ` rowspan="${ngay.length}"` : "";
      const oNgay = (n: { ngay: string; cu?: boolean }) => (n.ngay ? ngayVn(n.ngay) : "cu" in n ? "" : `<span class="thieu">Thiếu</span>`);
      const so = (n: { sl: number; daXuat: number }) => `<td class="r b">${fmtQty(n.sl)}</td><td class="r b">${n.daXuat > 0 ? fmtQty(n.daXuat) : ""}</td>`;
      const dau = `<tr class="${ngay.length > 1 ? "nhom" : ""}">
<td class="c"${rs}>${i + 1}</td><td class="ma"${rs}>${esc(x.ma)}</td><td class="c nn">${oNgay(ngay[0])}</td><td class="c"${rs}>1000</td><td${rs}>${esc(nhomVatTu(x.ma) === "KHAC" ? "" : tenNhomVt(nhomVatTu(x.ma)))}</td>
<td${rs}>${esc(x.ten)}</td><td${rs}>${esc(x.quyCach || "")}</td><td${rs}>${esc(mauBo(mau, pt))}</td><td class="pt"${rs}>${esc(pt)}</td><td${rs}></td><td class="c"${rs}>${esc(x.dvt)}</td>
${so(ngay[0])}<td${rs}>${esc(x.ghiChu || "")}</td></tr>`;
      // Mỗi mã 1 tbody: mã nhiều ngày không bị cắt ngang trang (mất ô gộp dọc).
      return `<tbody>${dau}${ngay.slice(1).map((n) => `<tr class="tiep"><td class="c nn">${oNgay(n)}</td>${so(n)}</tr>`).join("")}</tbody>`;
    })
    .join("");
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu xuất kho ${esc(p.maPhieu)}</title><style>
@page { size: A4 portrait; margin: 10mm 9mm 12mm; @bottom-left { content: "BM: Giấy - Ngày in: ${p2(nay.getUTCDate())}.${p2(nay.getUTCMonth() + 1)}.${nay.getUTCFullYear()} ${p2(nay.getUTCHours())}:${p2(nay.getUTCMinutes())}"; font: 9pt Arial, sans-serif; } @bottom-right { content: "Trang: " counter(page) " / " counter(pages); font: 9pt Arial, sans-serif; } }
* { box-sizing: border-box; }
body { margin: 0; font: 9.5pt Arial, Helvetica, sans-serif; color: #000; }
.dau { display: grid; grid-template-columns: 30mm 1fr 30mm; align-items: start; gap: 4mm; }
.logo { font: 900 20pt Arial Black, Arial, sans-serif; letter-spacing: -0.5pt; line-height: 1; }
.logo small { display: block; font: 700 7pt Arial, sans-serif; letter-spacing: 1.5pt; margin-top: 1mm; }
.tieu { text-align: center; }
.tieu h1 { margin: 0 0 1.5mm; font-size: 17pt; letter-spacing: 0.5pt; }
.tieu div { font-size: 10pt; line-height: 1.5; }
.qr { text-align: center; font-size: 7.5pt; line-height: 1.25; }
.qr svg { display: block; width: 26mm; height: 26mm; margin: 0 auto 1mm; }
.tt { display: grid; grid-auto-flow: row dense; grid-template-columns: 1fr 1fr; gap: 0 8mm; margin: 4mm 0 3mm; font-size: 10pt; }
.tt div { display: grid; grid-template-columns: 34mm 1fr; padding: 0.6mm 0; }
.tt b { font-weight: 700; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th, td { border: 0.6pt solid #000; padding: 1.2mm 1mm; vertical-align: top; word-wrap: break-word; }
th { font-size: 8.5pt; background: #F2F2F2; }
td { font-size: 8.5pt; }
td.pt { white-space: nowrap; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
tbody { break-inside: avoid; }
td.nn { white-space: nowrap; font-size: 8pt; }
.thieu { font-weight: 700; }
.sap { grid-column: 2; display: grid; grid-template-columns: 34mm 1fr; align-items: center; border: 1.4pt solid #000; padding: 1.2mm 2mm !important; margin-bottom: 1mm; }
.sap span { font-size: 14pt; font-weight: 700; letter-spacing: 0.3pt; }
.sap span.trong { display: block; min-height: 6mm; }
.c { text-align: center; } .r { text-align: right; } .b { font-weight: 700; } .ma { font-weight: 700; white-space: nowrap; }
.ky { display: grid; grid-template-columns: repeat(4, 1fr); text-align: center; margin-top: 6mm; font-size: 10pt; break-inside: avoid; }
.ky b { display: block; margin-bottom: 18mm; }
</style></head><body>
<div class="dau">
  <div class="logo">TBS<small>GROUP</small></div>
  <div class="tieu"><h1>PHIẾU XUẤT KHO</h1>
    <div>Lập ngày ${p2(lap.getUTCDate())} tháng ${p2(lap.getUTCMonth() + 1)} năm ${lap.getUTCFullYear()}</div>
    <div>Giờ lập phiếu: ${p2(lap.getUTCHours())}:${p2(lap.getUTCMinutes())}:${p2(lap.getUTCSeconds())}</div>
  </div>
  <div class="qr"><svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path d="${d}" fill="#000"/></svg><b>${esc(p.maPhieu)}</b><br>Quét bằng app kho để xuất</div>
</div>
<div class="tt">
  <div class="sap"><b>Số XK SAP:</b><span class="${p.soXkSap ? "" : "trong"}">${esc(p.soXkSap)}</span></div>
  <div><b>Số SO:</b><span class="b">${esc(p.so)}${boPhanPhieu(p).length ? ` (${esc(boPhanPhieu(p).map((b) => BO_PHAN_TEN[b]).join(", "))})` : ""}</span></div>
  <div><b>Project:</b><span>${esc(p.project)}</span></div>
  <div><b>Đơn vị nhận hàng:</b><span>${esc(p.donViNhan)}</span></div>
  <div><b>Ngày xuất:</b><span class="b">${p.ngayXuat ? ngayVn(p.ngayXuat) : ""}</span></div>
  <div><b>Lý do xuất:</b><span>${esc(p.lyDo)}</span></div>
  <div><b>Người lập:</b><span>${esc(p.createdByName)}</span></div>
  <div><b>Xuất tại kho:</b><span>${esc(p.xuatTaiKho || "Kho NVL SP")}</span></div>
  <div><b>Work center:</b><span>${esc(p.workCenter || "-")}</span></div>
  <div><b>Người duyệt:</b><span>${esc(p.duyetByName)}</span></div>
  <div><b>Ghi chú:</b><span>${esc(p.ghiChu)}</span></div>
</div>
<table>
  <colgroup><col style="width:6mm"><col style="width:20mm"><col style="width:16mm"><col style="width:9mm"><col style="width:16mm"><col><col style="width:14mm"><col style="width:18mm"><col style="width:19mm"><col style="width:9mm"><col style="width:9mm"><col style="width:14mm"><col style="width:14mm"><col style="width:16mm"></colgroup>
  <thead><tr><th>TT</th><th>Mã VT Cty</th><th>Ngày nhập</th><th>Kho</th><th>Mô tả Nhóm</th><th>Danh mục VT</th><th>Quy cách</th><th>Màu</th><th>Pantone</th><th>Mã VT KH</th><th>Đvt</th><th>Tổng yêu cầu</th><th>Tổng thực xuất</th><th>Ghi chú</th></tr></thead>
  ${dong}
</table>
<div class="ky"><div><b>Người lập phiếu</b>${esc(p.createdByName)}</div><div><b>Người duyệt</b>${esc(p.duyetByName)}</div><div><b>Thủ kho</b></div><div><b>Người nhận hàng</b></div></div>
</body></html>`;
}

// In qua iframe ẩn (giống in tem): trang in riêng chỉ có phiếu.
export function inPhieuXuat(p: PhieuChiTiet, origin: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
  document.body.appendChild(frame);
  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  if (!win || !doc) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(phieuXuatHtml(p, origin));
  doc.close();
  win.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 1000), { once: true });
  setTimeout(() => {
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 120000);
  }, 300);
}
