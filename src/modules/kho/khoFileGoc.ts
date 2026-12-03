import * as XLSX from "xlsx";
import { FileGocBang, luuFileGoc } from "./khoApi";

// File gốc (6/11/2026): tạo phiếu xong thì gửi file người dùng vừa tải + bảng sheet đã đọc (chữ như Excel hiển thị — ngày, số
// đúng định dạng của file) lên máy chủ. Máy chủ vẽ ảnh từ bảng này (bỏ cột giá, tô đỏ dòng thiếu) để gửi nhóm Zalo. Chứng từ
// PDF: kèm ảnh trang đã chọn (vẽ bằng pdf.js ở đây). Lưu lỗi thì bỏ qua — phiếu vẫn tạo bình thường, chỉ thiếu file gốc.

// Sheet theo tên → bảng chữ (raw: false). Cùng vùng sheet với bảng máy đọc (raw: true) nên chỉ số dòng khớp dòng Excel đã lưu.
// ngayVn (01/12/2026, yêu cầu xuất): ô định dạng ngày mặc định của Excel ra dd.mm.yyyy thay cho kiểu Mỹ "12/1/26".
async function bangExcel(file: File, sheet: string, ngayVn = false): Promise<string[][] | null> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", ...(ngayVn ? { dateNF: "dd.mm.yyyy" } : {}) });
  const ws = wb.Sheets[sheet];
  if (!ws) return null;
  return XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: "", ...(ngayVn ? { dateNF: "dd.mm.yyyy" } : {}) }).map((r) => (r || []).map((c) => String(c ?? "")));
}

// 1 trang PDF → ảnh PNG rộng khoảng 1600 điểm ảnh.
async function anhTrangPdf(file: File, trang: number): Promise<Blob | null> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/kho/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  try {
    const page = await doc.getPage(Math.min(Math.max(1, trang), doc.numPages));
    const goc = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2.5, 1600 / goc.width) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  } finally {
    await doc.destroy();
  }
}

// Chứng từ: sheet (Excel) / trang (PDF: "PDF" = 1 trang, "Trang n") đã chọn; aoa = bảng máy đọc (PDF dùng luôn); gia = cột giá
// máy đã ghép.
export async function luuFileChungTu(phieuId: string, file: File, sheet: string, aoa: unknown[][], header: number, gia: (number | undefined)[]) {
  try {
    const pdf = /\.pdf$/i.test(file.name);
    const chu = pdf ? aoa.map((r) => (r || []).map((c) => String(c ?? ""))) : await bangExcel(file, sheet);
    const bang: FileGocBang | null = chu ? { sheet, aoa: chu, header, gia: gia.filter((c): c is number => c !== undefined) } : null;
    const trang = pdf ? await anhTrangPdf(file, Number((sheet.match(/\d+/) || ["1"])[0])).catch(() => null) : null;
    await luuFileGoc("CT", [phieuId], file, bang, trang);
  } catch (e) {
    console.warn("[kho] lưu file gốc chứng từ", e);
  }
}

// Yêu cầu xuất: file TEMPLATE + sheet / dòng tiêu đề / cột mã, SO (Text), mã thay thế mà bộ đọc đã dò.
export async function luuFileYeuCau(phieuIds: string[], file: File, doc: { sheet: string; hang: number; cot: { ma?: number; text?: number; maThayThe?: number } }) {
  try {
    const chu = await bangExcel(file, doc.sheet, true);
    await luuFileGoc("YC", phieuIds, file, chu ? { sheet: doc.sheet, aoa: chu, header: doc.hang, cot: doc.cot, ngayVn: true } : null);
  } catch (e) {
    console.warn("[kho] lưu file gốc yêu cầu xuất", e);
  }
}
