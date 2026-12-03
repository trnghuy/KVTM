// Dữ liệu GIẢ để chạy thử: 2 người dùng mẫu, 3 kệ, danh mục 8 mã vật tư, tem đã nhập / xuất / chuyển kệ, yêu cầu xuất, 1 phiên kiểm kê.
// Tạo qua đúng API mà web và app dùng. chay-thu.mjs tự gọi lần đầu (khi chưa có dữ liệu kho).
// Xong thì trả tài khoản admin về mật khẩu ban đầu 123456 (đăng nhập lần đầu phải đổi), như khi mới cài thật.
export const TAI_KHOAN_DAU = { empCode: "admin", password: "123456" };
const MAT_KHAU_MAU = "123456"; // mật khẩu ban đầu của người dùng mẫu (đăng nhập lần đầu phải đổi)
const NGUOI = [
  { empCode: "NV0001", name: "THỦ KHO THỬ", department: "Kho vật tư", title: "Thủ kho", quyen: ["nhap", "xuat", "chuyen", "kiemke", "ke"],
    manHinh: ["in-tem", "danh-muc", "phieu-nhap", "ton-kho", "giao-dich", "kiem-ke", "vi-tri", "phong-3d"] },
  { empCode: "NV0002", name: "NGƯỜI DUYỆT THỬ", department: "Kế hoạch", title: "Trưởng nhóm", quyen: ["phieu"],
    manHinh: ["tong-quan", "xnt", "yeu-cau-xuat", "uu-tien-xuat", "duyet-xuat", "theo-doi-xuat"] },
];
// Mã SAP mẫu đúng dạng 10 ký tự (3 chữ/số + 2 chữ + 5 chữ/số). Tên, nhà cung ứng đều là tên giả.
const VAT_TU = [
  ["M01VT00001", "Vải lưới mẫu 1", "Vải", "M", 120, "NCU01", "Công ty Mẫu A", "Đen", "K1 T1 Ô1"],
  ["M01VT00002", "Vải lưới mẫu 2", "Vải", "M", 80, "NCU01", "Công ty Mẫu A", "Trắng", "K1 T1 Ô2"],
  ["M02DA00001", "Da tổng hợp mẫu", "Da", "YD", 45, "NCU02", "Công ty Mẫu B", "Nâu", "K1 T2 Ô1"],
  ["M03CH00001", "Chỉ may mẫu", "Chỉ", "CON", 300, "NCU03", "Công ty Mẫu C", "Xám", "K2 T1 Ô1"],
  ["M03CH00002", "Chỉ may mẫu", "Chỉ", "CON", 150, "NCU03", "Công ty Mẫu C", "Đỏ", "K2 T1 Ô2"],
  ["M04DE00001", "Đế cao su mẫu", "Đế", "DOI", 60, "NCU02", "Công ty Mẫu B", "Đen", "K2 T2 Ô1"],
  ["M05KH00001", "Khoen kim loại mẫu", "Phụ liệu", "CAI", 1000, "NCU04", "Công ty Mẫu D", "Bạc", "K3 T1 Ô1"],
  ["M05DY00001", "Dây giày mẫu", "Phụ liệu", "DOI", 400, "NCU04", "Công ty Mẫu D", "Trắng", "K3 T1 Ô2"],
];

export async function taoDuLieuMau(web) {
  const goi = async (method, duong, body, token) => {
    const r = await fetch(web + duong, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) throw new Error(`${method} ${duong}: ${j.error || j.message || r.status}`);
    return j.data !== undefined ? j.data : j;
  };
  const ngay = (lui) => new Date(Date.now() + 7 * 3600e3 - lui * 864e5).toISOString().slice(0, 10);

  // admin / 123456 → đặt tạm 1 mật khẩu để lấy phiên làm dữ liệu.
  const dau = await goi("POST", "/api/auth/login", TAI_KHOAN_DAU);
  if (!dau.ve) throw new Error("Tài khoản admin không còn mật khẩu ban đầu, bỏ qua dữ liệu mẫu");
  const { token } = await goi("POST", "/api/auth/dat-mat-khau-dau", { ve: dau.ve, moi: `tam-${Date.now()}-${Math.random()}` });

  await goi("POST", "/api/kho/nguoi-dung/nhap", { nguoi: NGUOI, matKhau: MAT_KHAU_MAU }, token);
  // Quyền app điện thoại. PIN = KHO_PIN_MAC_DINH trong .dev.vars (chay-thu in ra màn hình).
  await goi("POST", "/api/kho/quyen", { empCode: "ADMIN", quyen: ["nhap", "xuat", "chuyen", "kiemke", "ke", "phieu", "duyet"] }, token);
  for (const n of NGUOI) {
    await goi("POST", "/api/kho/quyen", { empCode: n.empCode, quyen: n.quyen }, token);
    await goi("POST", "/api/kho/nguoi-dung/quyen", { ma: [n.empCode], ds: n.manHinh }, token);
  }

  for (const ten of ["K1", "K2", "K3"]) await goi("POST", "/api/kho/vi-tri", { ten, soTang: 3, soO: 3 }, token);
  await goi("POST", "/api/kho/danh-muc/ton-kho", { fileName: "Danh muc mau.xlsx", rows: VAT_TU.map((v, i) => [...v.slice(0, 8), ngay(20 - i), v[8]]) }, token);

  // Mỗi mã 2 tem (2 lần giao hàng khác ngày).
  const rows = VAT_TU.flatMap((v, i) =>
    [0, 1].map((k) => ({
      rowNo: i * 2 + k + 1, sapCode: v[0].slice(0, 3), maHang: v[0].slice(3, 5), code: v[0].slice(5), labelDate: ngay(10 - k * 5), copies: 1,
      tenVatTu: v[1], soLuong: Math.round(v[4] / 2), dvt: v[3], viTri: v[8], nhaCungCap: v[6], soPo: `PO-MAU-${100 + i}`, ghiChu: "Dữ liệu mẫu", extra: {},
    }))
  );
  const lo = await goi("POST", "/api/kho/batches", { fileName: "Tem mau.xlsx", rows }, token);
  const tems = (await goi("GET", `/api/kho/tem?batchId=${lo.batch.id}&limit=100`, undefined, token)).sort((a, b) => a.rowNo - b.rowNo);
  // Nhập kho tất cả trừ 2 tem cuối (để có tem "chưa nhập").
  for (const t of tems.slice(0, -2)) await goi("POST", `/api/kho/tem/${t.id}/nhap`, { soLuong: t.soLuong, ghiChu: "Nhập mẫu" }, token);
  await goi("POST", `/api/kho/tem/${tems[0].id}/xuat`, { soLuong: 10, ghiChu: "Xuất mẫu cho chuyền may" }, token);
  await goi("POST", `/api/kho/tem/${tems[6].id}/xuat`, { soLuong: 50, ghiChu: "Xuất mẫu" }, token);
  await goi("POST", `/api/kho/tem/${tems[3].id}/chuyen`, { viTri: "K3 T2 Ô1", ghiChu: "Dời kệ mẫu" }, token);

  // Yêu cầu xuất: 1 cái đã duyệt và xuất 1 phần, 1 cái đang chờ duyệt.
  const yc1 = await goi("POST", "/api/kho/yeu-cau-xuat", { donViNhan: "Xưởng mẫu", lyDo: "Làm mẫu đơn hàng thử", workCenter: "XUONG01", dong: [{ ma: "M01VT00001", sl: 20, dvt: "M", text: "SOMAU001" }, { ma: "M03CH00001", sl: 30, dvt: "CON", text: "SOMAU001" }] }, token);
  await goi("POST", `/api/kho/phieu-xuat/${yc1.id}/duyet`, { soXkSap: "XK-MAU-0001" }, token);
  await goi("POST", `/api/kho/tem/${tems[1].id}/xuat`, { soLuong: 15, ghiChu: "Xuất theo yêu cầu", phieuXuatId: yc1.id }, token);
  await goi("POST", "/api/kho/yeu-cau-xuat", { donViNhan: "Xưởng mẫu", lyDo: "Bổ sung vật tư", workCenter: "XUONG01", dong: [{ ma: "M05KH00001", sl: 200, dvt: "CAI", text: "SOMAU002" }, { ma: "M04DE00001", sl: 10, dvt: "DOI", text: "SOMAU002" }] }, token);

  // Kiểm kê kệ K1: quét các tem đang ở kệ rồi chốt.
  const phien = await goi("POST", "/api/kho/kiem-ke", { viTri: "K1" }, token);
  const id = phien.id || (phien.phien && phien.phien.id);
  for (const t of tems.slice(0, 6)) await goi("POST", `/api/kho/kiem-ke/${id}/scan`, { temId: t.id, tang: null, o: null }, token).catch(() => {});
  await goi("POST", `/api/kho/kiem-ke/${id}/finish`, {}, token);

  // Trả admin về mật khẩu ban đầu, lần đăng nhập đầu phải đổi.
  await goi("POST", "/api/kho/nguoi-dung/mat-khau", { empCode: "ADMIN", password: TAI_KHOAN_DAU.password }, token);
}
