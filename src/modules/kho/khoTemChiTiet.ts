import { GiaoDich, TemDetail, fmtDate, fmtDateTime, fmtQty, mauHien, nhomVatTu, tenNgan, tenNhomVt } from "./khoApi";

// Các dòng ở trang chi tiết 1 tem (28/10/2026) — dùng chung cho trang Thông tin tem trên điện thoại và ngăn Chi tiết tem
// trên web: mục Vật tư (nhóm hàng, khổ, độ dày, ngày nhập + nằm kho, các trường của tem) và mục Theo dõi (còn lại, nhập /
// xuất gần nhất, cất vào kệ, kiểm kê). Dòng trống thì bỏ, trừ các dòng ghi rõ "chưa…".

export type ChiTietDong = { k: string; v: string; tone?: "warn" | "muted" };

// Khổ (54", 58''YD) và độ dày (1.5MM, 1.4-1.6MM) tách từ tên SAP — tem in đã bỏ 2 thông tin này cho gọn (tenTrenTem).
export function khoVaDay(ten: string | null | undefined): { kho: string; doDay: string } {
  const s = ten || "";
  const k = s.match(/(?<![A-Za-z0-9.])(\d{2,3}(?:\.\d+)?)\s*(?:"|''|”|″)/);
  const d = s.match(/(?<![A-Za-z0-9.,]|\+-)(\d+(?:[.,]\d+)?)(?:\s*-\s*(\d+(?:[.,]\d+)?))?\s*MM(?![A-Za-z])/i);
  const so = (v: string) => v.replace(",", ".");
  return { kho: k ? `${k[1]}"` : "", doDay: d ? `${so(d[1])}${d[2] ? `–${so(d[2])}` : ""} mm` : "" };
}

// "nằm kho 7 tháng" tính từ ngày nhập (YYYY-MM-DD) tới hôm nay.
export function namKho(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00+07:00`);
  const ngay = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (isNaN(ngay) || ngay < 0) return "";
  if (ngay === 0) return "nhập hôm nay";
  if (ngay < 31) return `nằm kho ${ngay} ngày`;
  const thang = Math.floor(ngay / 30.44);
  if (thang < 12) return `nằm kho ${thang} tháng`;
  const nam = Math.floor(thang / 12);
  return `nằm kho ${nam} năm${thang % 12 ? ` ${thang % 12} tháng` : ""}`;
}

const tonDauKy = (tem: TemDetail) => (tem.ghiChu || "").startsWith("Tồn đầu kỳ");
const ai = (g: GiaoDich) => `${g.empName}, ${fmtDateTime(g.createdAt)}`;

export function dongVatTu(tem: TemDetail): ChiTietDong[] {
  const t = tem.them;
  const { kho, doDay } = khoVaDay(tem.tenVatTu);
  const ngay = t ? t.ngayNhap : tem.labelDate;
  const rows: ChiTietDong[] = [
    { k: "Nhóm vật tư", v: `${tenNhomVt(nhomVatTu(tem.labelCode))}${t?.nhom ? ` (nhóm SAP ${t.nhom})` : ""}` },
    { k: "Khổ", v: kho },
    { k: "Độ dày", v: doDay },
    ngay ? { k: "Ngày nhập", v: [fmtDate(ngay), namKho(ngay)].filter(Boolean).join(", ") } : { k: "Ngày nhập", v: "Chưa ghi", tone: "muted" },
    { k: "Mã tem", v: tem.id },
    // Tên / màu đầy đủ trong file — chỉ hiện khi khác bản rút gọn ở thẻ trên.
    { k: "Tên đầy đủ", v: tenNgan(tem.tenVatTu) === (tem.tenVatTu || "").trim() ? "" : tem.tenVatTu },
    { k: "Màu trong file", v: mauHien(tem.mau, tem.tenVatTu).text === (tem.mau || "").trim() ? "" : tem.mau },
    { k: "Số lượng mỗi tem", v: tem.soLuong == null ? "" : `${fmtQty(tem.soLuong)} ${tem.dvt}` },
    { k: "Số PO", v: tem.soPo },
    { k: "Ghi chú", v: tem.ghiChu },
    ...Object.entries(tem.extra || {}).map(([k, v]) => ({ k, v })),
    { k: "In tem", v: `${tem.createdByName}, ${fmtDateTime(tem.createdAt)}` },
  ];
  return rows.filter((r) => r.v && r.v.trim());
}

// Thanh "Còn lại": tồn so với tổng đã nhập. null = tem chưa nhập kho.
export function conLai(tem: TemDetail): { pct: number; text: string } | null {
  if (!(tem.nhapTotal > 0)) return null;
  return {
    pct: Math.max(0, Math.min(100, Math.round((tem.ton / tem.nhapTotal) * 100))),
    text: `Đã xuất ${fmtQty(tem.xuatTotal)} / đã nhập ${fmtQty(tem.nhapTotal)} ${tem.dvt}`,
  };
}

export function dongTheoDoi(tem: TemDetail): ChiTietDong[] {
  const t = tem.them;
  if (!t) return [{ k: "Kiểm kê gần nhất", v: fmtDateTime(tem.lastKiemKeAt) }].filter((r) => r.v);
  const rows: ChiTietDong[] = [];
  // Tem tồn đầu kỳ tạo từ file — chưa có lượt nhập nào trong app.
  if (t.nhap) rows.push({ k: "Nhập gần nhất", v: `+${fmtQty(t.nhap.soLuong)} ${tem.dvt}, ${ai(t.nhap)}` });
  else if (tem.nhapTotal > 0) rows.push({ k: "Nhập gần nhất", v: `${tonDauKy(tem) ? "Tồn đầu kỳ" : "Đã nhập"} ${fmtQty(tem.nhapTotal)} ${tem.dvt} (file ${fmtDate(tem.createdAt)})` });
  else rows.push({ k: "Nhập gần nhất", v: "Chưa nhập kho", tone: "muted" });
  rows.push(t.xuat ? { k: "Xuất gần nhất", v: `−${fmtQty(t.xuat.soLuong)} ${tem.dvt}, ${ai(t.xuat)}` } : { k: "Xuất gần nhất", v: "Chưa xuất lần nào", tone: "muted" });
  if (t.chuyen) rows.push({ k: "Cất vào kệ", v: `${t.chuyen.viTri}, ${ai(t.chuyen)}` });
  else if (tem.viTri) rows.push({ k: "Cất vào kệ", v: tonDauKy(tem) ? "Theo file tồn kho" : "Ghi lúc in tem", tone: "muted" });
  else rows.push({ k: "Cất vào kệ", v: "Chưa cất vào kệ", tone: "muted" });
  if (t.kiemKeSot) {
    rows.push({ k: "Kiểm kê", v: `Không thấy khi kiểm kê ${t.kiemKeSot.viTri} lúc ${fmtDateTime(t.kiemKeSot.finishedAt)} (${t.kiemKeSot.empName})`, tone: "warn" });
  } else if (t.kiemKe) {
    const kk = t.kiemKe;
    rows.push({
      k: "Kiểm kê",
      v: `${kk.dungKe ? "Đúng kệ" : "Lạ vị trí khi kiểm kê"} ${kk.viTri}, ${ai(kk)}${kk.ghiChu ? `. ${kk.ghiChu}` : ""}`,
      tone: kk.dungKe ? undefined : "warn",
    });
  } else rows.push({ k: "Kiểm kê", v: "Chưa kiểm kê lần nào", tone: "muted" });
  return rows;
}
