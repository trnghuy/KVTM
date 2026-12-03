// Theo dõi xuất – 2 file Excel cho kế toán (01/12/2026):
//  • Chi tiết xuất: đúng cột file TEMPLATE người lập tải lên; cột Số Lượng thành 3 cột nền vàng Requirement / Removed /
//    Difference Quantity, dòng trên chữ đỏ "KẾ TOÁN CẦN THÊM" (như file mẫu kế toán), + Mã phiếu / Số XK SAP / Trạng thái.
//  • Tổng theo mã SAP: 1 dòng = 1 mã (khác Cost Center / Work Center thì tách dòng), cộng tổng các phiếu đang hiện.
// exceljs import động (chỉ tải khi bấm) để tô màu như mẫu.
import type ExcelJS from "exceljs";
import { DongTong, DongXuat } from "./khoTheoDoiXuatChia";

const SO = "#,##0.000";
const NEN_TIEU_DE = "FFE6B8B7";
const NEN_VANG = "FFFFFF00";
const DO = "FFFF0000";
const XANH_MA = "FF00B050";

type Cot<T> = { ten: string; rong: number; lay: (d: T) => string | number | null; so?: boolean; vang?: boolean; mau?: string };

const COT_CHI_TIET: Cot<DongXuat>[] = [
  { ten: "Base date", rong: 11, lay: (d) => d.baseDate },
  { ten: "Plant", rong: 8, lay: (d) => d.plant },
  { ten: "G/L Account", rong: 12, lay: (d) => d.gl },
  { ten: "Cost Center", rong: 12, lay: (d) => d.costCenter },
  { ten: "Work Center", rong: 12, lay: (d) => d.workCenter },
  { ten: "", rong: 8, lay: (d) => d.pvsx },
  { ten: "Material", rong: 14, lay: (d) => d.material, mau: XANH_MA },
  { ten: "Requirement Quantity", rong: 14, lay: (d) => d.requirement, so: true, vang: true },
  { ten: "Removed quantity", rong: 14, lay: (d) => d.removed, so: true, vang: true },
  { ten: "Difference Quantity", rong: 14, lay: (d) => d.difference, so: true, vang: true },
  { ten: "ĐơnVị", rong: 8, lay: (d) => d.dvt },
  { ten: "Grid size", rong: 8, lay: (d) => d.grid },
  { ten: "Text", rong: 24, lay: (d) => d.text },
  { ten: "SN", rong: 14, lay: (d) => d.sn },
  { ten: "MÙA", rong: 7, lay: (d) => d.mua },
  { ten: "Mẫu #", rong: 7, lay: (d) => d.mauSo },
  { ten: "Project", rong: 16, lay: (d) => d.project },
  { ten: "COLOR", rong: 9, lay: (d) => d.color },
  { ten: "NGƯỜI ĐỀ NGHỊ", rong: 14, lay: (d) => d.nguoiDeNghi },
  { ten: "MÃ THAY THẾ", rong: 13, lay: (d) => d.maThayThe || "-" },
  { ten: "Mã phiếu", rong: 16, lay: (d) => d.maPhieu },
  { ten: "Số XK SAP", rong: 14, lay: (d) => d.soXkSap },
  { ten: "Trạng thái", rong: 16, lay: (d) => d.trangThai },
];

const COT_TONG: Cot<DongTong>[] = [
  { ten: "Plant", rong: 8, lay: (d) => d.plant },
  { ten: "G/L Account", rong: 12, lay: (d) => d.gl },
  { ten: "Cost Center", rong: 12, lay: (d) => d.costCenter },
  { ten: "Work Center", rong: 12, lay: (d) => d.workCenter },
  { ten: "Material", rong: 14, lay: (d) => d.ma, mau: XANH_MA },
  { ten: "Tên vật tư", rong: 40, lay: (d) => d.ten },
  { ten: "ĐơnVị", rong: 8, lay: (d) => d.dvt },
  { ten: "Requirement Quantity", rong: 14, lay: (d) => d.requirement, so: true, vang: true },
  { ten: "Removed quantity", rong: 14, lay: (d) => d.removed, so: true, vang: true },
  { ten: "Difference Quantity", rong: 14, lay: (d) => d.difference, so: true, vang: true },
  { ten: "Số phiếu", rong: 9, lay: (d) => d.soPhieu },
  { ten: "Mã phiếu", rong: 30, lay: (d) => d.maPhieu },
  { ten: "SO", rong: 30, lay: (d) => d.so },
];

function ngayVn() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return `${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}`;
}

// Sheet: dòng 1 = tiêu đề + "KẾ TOÁN CẦN THÊM" trên 3 cột vàng; dòng 2 = tên cột (bộ lọc); dữ liệu từ dòng 3.
function veSheet<T>(wb: ExcelJS.Workbook, ten: string, tieuDe: string, cot: Cot<T>[], ds: T[]) {
  const ws = wb.addWorksheet(ten, { views: [{ state: "frozen", ySplit: 2 }] });
  ws.columns = cot.map((c) => ({ width: c.rong }));
  ws.getCell(1, 1).value = tieuDe;
  ws.getCell(1, 1).font = { bold: true, size: 13 };
  const vang = cot.map((c, i) => (c.vang ? i + 1 : 0)).filter(Boolean);
  if (vang.length) {
    ws.mergeCells(1, vang[0], 1, vang[vang.length - 1]);
    const o = ws.getCell(1, vang[0]);
    o.value = "KẾ TOÁN CẦN THÊM";
    o.font = { bold: true, color: { argb: DO } };
    o.alignment = { horizontal: "center" };
  }
  const h = ws.getRow(2);
  cot.forEach((c, i) => {
    const o = h.getCell(i + 1);
    o.value = c.ten;
    o.font = { bold: true, color: c.vang ? { argb: DO } : undefined };
    o.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.vang ? NEN_VANG : NEN_TIEU_DE } };
    o.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    o.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
  });
  h.height = 30;
  for (const d of ds) {
    const r = ws.addRow(cot.map((c) => c.lay(d)));
    cot.forEach((c, i) => {
      const o = r.getCell(i + 1);
      if (c.so) o.numFmt = SO;
      if (c.mau) o.font = { color: { argb: c.mau } };
      if (c.vang) o.border = { left: { style: "dotted" }, right: { style: "dotted" } };
    });
  }
  ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: cot.length } };
}

async function ghi(wb: ExcelJS.Workbook, tenFile: string) {
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = tenFile;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function taiExcelChiTietXuat(ds: DongXuat[]) {
  const XL = (await import("exceljs")).default;
  const wb = new XL.Workbook();
  veSheet(wb, "Chi tiết xuất", `CHI TIẾT XUẤT KHO – ${ngayVn()}`, COT_CHI_TIET, ds);
  await ghi(wb, `Chi tiet xuat kho ${ngayVn()}.xlsx`);
}

export async function taiExcelTongTheoMa(ds: DongTong[]) {
  const XL = (await import("exceljs")).default;
  const wb = new XL.Workbook();
  veSheet(wb, "Tổng theo mã", `TỔNG XUẤT THEO MÃ SAP – ${ngayVn()}`, COT_TONG, ds);
  await ghi(wb, `Tong xuat theo ma ${ngayVn()}.xlsx`);
}
