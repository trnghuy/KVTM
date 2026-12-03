// Chặn quyền trước khi vào API kho (/api/kho/*). Có 3 loại phiên:
//   web      đăng nhập bằng mật khẩu ở /login (cookie kho_dang_nhap / Bearer)
//   lien-ket link riêng /kho-vat-tu, /chung-tu, /duyet-xuat (cookie riêng, cấp từ phiên web, gắn với mật khẩu)
//   app      app điện thoại /kho (mã nhân viên + PIN, cookie kho_token)
// Web và link riêng: người không phải quản trị chỉ thấy chức năng được giao (Cài đặt → Người dùng web), máy chủ chặn thao tác
// GHI của nhóm chức năng không được giao. App: chỉ được ghi qua các đường app dùng; quyền từng việc do máy chủ kho kiểm (kho_quyen).
// Tên chức năng = id các mục trong menu kho (KhoModule.tsx, TABS).
const NHAP = ["in-tem", "danh-muc", "chung-tu", "phieu-nhap", "file-chuan"];
const XUAT = ["yeu-cau-xuat", "duyet-xuat", "uu-tien-xuat", "theo-doi-xuat"];
const TON = ["ton-kho", "giao-dich", "lich-su", "kiem-ke", "vi-tri", "phong-3d"];

// [đường dẫn API sau /api/kho, các chức năng được ghi]. Theo thứ tự, dòng đầu khớp được dùng.
const GHI = [
  [/^\/tem\/da-in-lai$/, [...NHAP, "ton-kho"]],
  [/^\/tem\/theo-nguon$/, NHAP],
  // Web chỉ nhập tem / quay tem về đầu ở màn In tem (nhập số thực tế). Xuất, chuyển, sửa tổng mã chỉ làm trên app (theo quyền app)
  // — trên web chỉ nhóm quản trị gọi được ([] = không chức năng nào mở).
  [/^\/tem\/(nhieu\/)?(xuat|chuyen)$|^\/tem\/[^/]+\/(xuat|chuyen|sua-tong)$/, []],
  [/^\/tem\/(nhieu\/)?(nhap|quay-ve-dau)$|^\/tem\/[^/]+\/(nhap|quay-ve-dau)$/, NHAP],
  [/^\/tem\/[^/]+\/ngay$/, [...NHAP, "ton-kho"]],
  [/^\/tem\//, [...TON, ...NHAP]],
  [/^\/(batches|danh-muc|phieu-nhap|file-nhap|ncc|ncu|vat-tu)(\/|$)/, NHAP],
  [/^\/(yeu-cau-xuat|phieu-xuat|noi-nhan)(\/|$)/, XUAT],
  [/^\/so(\/|$)/, [...XUAT, "so-vat-tu"]],
  [/^\/(vi-tri|kiem-ke|so-do-3d)(\/|$)/, TON],
  [/^\/file$/, [...NHAP, ...XUAT]],
  [/^\/vtm-td(\/|$)/, ["tien-do-vtm", "chung-tu"]],
];
// Ai cũng gọi được (đăng nhập link riêng, thông báo, quyền của chính mình). Mục quản trị (/quyen, /zalo, /cai-dat) máy chủ kho tự chặn.
const LUON_DUOC = /^\/(mobile|web|ct|dx)\/|^\/(thong-bao|push|chuong|man-hinh)(\/|$)|^\/quyen\/me$/;
// App điện thoại chỉ ghi qua các đường này (khoApi.ts: mobileLogin, nhapTemApp, moveTemsNhieu, chuyenTem, kiểm kê, kệ, thông báo…).
const APP_GHI = /^\/(mobile|push)\/|^\/thong-bao\/doc$|^\/(vi-tri|kiem-ke)(\/|$)|^\/tem\//;
// App điện thoại không vào các mục quản trị / quản lý người dùng, kể cả chỉ đọc.
const APP_CAM = /^\/(quyen\/(?!me$)|quyen$|zalo|cai-dat|nguoi-dung|man-hinh)/;

// Trả câu báo lỗi nếu không được làm, null nếu được. ds = chức năng được giao (null = tất cả).
export function kiemQuyenWeb(sub, method, ds) {
  if (ds === null || LUON_DUOC.test(sub)) return null;
  if (!ds.length) return "Bạn chưa được giao chức năng nào trên web kho. Liên hệ quản trị.";
  if (method === "GET" || method === "HEAD") return null;
  const dong = GHI.find(([re]) => re.test(sub));
  if (dong && !dong[1].some((x) => ds.includes(x))) return "Bạn không được giao chức năng này. Liên hệ quản trị.";
  return null;
}
export function kiemQuyenApp(sub, method) {
  if (APP_CAM.test(sub)) return "Mục này chỉ làm trên web, đăng nhập bằng mật khẩu.";
  if (method === "GET" || method === "HEAD" || APP_GHI.test(sub)) return null;
  return "Thao tác này làm trên web, đăng nhập bằng mật khẩu.";
}
