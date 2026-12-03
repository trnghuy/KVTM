#!/usr/bin/env node
// Kiểm tra phân quyền trên máy chạy thử (npm run chay-thu phải đang chạy, dữ liệu mẫu mới tạo — admin còn mật khẩu 123456).
//   node tests/bao-mat.mjs
// Đổi mật khẩu admin thành MAT_KHAU_ADMIN (mặc định QuanTri#2026) và tạo vài người thử NV03xx–NV05xx.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GOC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const B = process.env.WEB || "http://127.0.0.1:8787";
const MK_ADMIN = process.env.MAT_KHAU_ADMIN || "QuanTri#2026";
const PIN = fs.readFileSync(path.join(GOC, ".dev.vars"), "utf8").match(/^KHO_PIN_MAC_DINH=(\d+)/m)[1];
const kq = [];
const rec = (ten, ok, chiTiet = "") => {
  kq.push(ok);
  console.log(`${ok ? "ĐẠT" : "LỖI"} ${ten}${chiTiet ? " — " + chiTiet : ""}`);
};
// Gọi API; o.cookie / o.token / o.app (header X-Kho-App). Trả { s, j, cookie }.
async function goi(method, duong, body, o = {}) {
  const r = await fetch(B + duong, {
    method,
    redirect: "manual",
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}),
      ...(o.cookie ? { Cookie: o.cookie } : {}),
      ...(o.app ? { "X-Kho-App": o.app } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  return { s: r.status, j, cookie: sc.map((c) => c.split(";")[0]).join("; ") };
}
const dangNhapWeb = async (ma, mk, mkMoi) => {
  let r = await goi("POST", "/api/auth/login", { empCode: ma, password: mk });
  if (r.j.ve) r = await goi("POST", "/api/auth/dat-mat-khau-dau", { ve: r.j.ve, moi: mkMoi });
  return r.j.token;
};
const dangNhapApp = async (ma, pin = PIN) => (await goi("POST", "/api/kho/mobile/session", { empCode: ma, pin }, { app: "mobile" })).cookie;

// admin còn 123456 (dữ liệu mẫu mới) thì đổi sang MAT_KHAU_ADMIN; đã đổi rồi thì đăng nhập bằng MAT_KHAU_ADMIN.
const admin = (await dangNhapWeb("admin", "123456", MK_ADMIN)) || (await dangNhapWeb("admin", MK_ADMIN));
if (!admin) {
  console.log("Không đăng nhập được admin. Chạy lại từ đầu: npm run xoa-du-lieu-thu rồi npm run chay-thu.");
  process.exit(2);
}

// 1. Phiên PIN (app điện thoại) không dùng như phiên web, không vào mục quản trị.
const appAdmin = await dangNhapApp("ADMIN");
rec("App: admin đăng nhập bằng PIN được", !!appAdmin);
for (const [ten, m, d, app] of [
  ["xem danh sách người dùng", "GET", "/api/kho/nguoi-dung", "mobile"],
  ["xem danh sách người dùng (không header)", "GET", "/api/kho/nguoi-dung", ""],
  ["đặt lại mật khẩu người khác", "POST", "/api/kho/nguoi-dung/mat-khau", "mobile"],
  ["phân quyền app (/quyen)", "GET", "/api/kho/quyen", "mobile"],
  ["phân quyền app (không header)", "GET", "/api/kho/quyen", ""],
  ["cài đặt Zalo", "GET", "/api/kho/zalo", "mobile"],
]) {
  const r = await goi(m, d, m === "GET" ? undefined : { empCode: "NV0001", password: "abcdef12" }, { cookie: appAdmin, app });
  rec(`Phiên PIN bị chặn: ${ten}`, r.s === 401 || r.s === 403, `HTTP ${r.s}`);
}
for (const app of ["foo", ""]) {
  const r = await goi("GET", "/api/kho/nguoi-dung", undefined, { cookie: appAdmin, app });
  const q = await goi("GET", "/api/kho/quyen", undefined, { cookie: appAdmin, app });
  rec(`Phiên PIN + header ${app ? `lạ "${app}"` : "trống"}: không vào được mục quản trị`, r.s === 401 && q.s >= 400, `nguoi-dung ${r.s}, quyen ${q.s}`);
}
const ws = await goi("POST", "/api/kho/web/session", {}, { cookie: appAdmin, app: "web" });
rec("Phiên PIN không đổi được sang phiên link riêng /kho-vat-tu", ws.s === 401, `HTTP ${ws.s}`);

// 2. Header mobile không lách chặn ghi theo chức năng web.
const appNv2 = await dangNhapApp("NV0002");
for (const [ten, d, b] of [["in tem (batches)", "/api/kho/batches", { rows: [] }], ["thay danh mục MB52", "/api/kho/danh-muc/mb52", { rows: [] }], ["tạo phiếu nhập", "/api/kho/phieu-nhap", {}]]) {
  const r = await goi("POST", d, b, { cookie: appNv2, app: "mobile" });
  rec(`App không gọi được API web: ${ten}`, r.s === 403, `HTTP ${r.s} ${r.j.error || ""}`);
}
for (const app of ["", "foo"]) {
  const r = await goi("POST", "/api/kho/tem/ZZZZZZZZ/nhap", { soLuong: 1 }, { cookie: appNv2, app });
  rec(`Phiên PIN NV0002 (không có quyền Nhập) + header ${app ? `"${app}"` : "trống"}: không nhập tem được`, r.s === 401 || r.s === 403, `HTTP ${r.s} ${r.j.error || ""}`);
}
const appNv1 = await dangNhapApp("NV0001");
const ke = await goi("POST", "/api/kho/vi-tri", { ten: "K8" }, { cookie: appNv1, app: "mobile" });
rec("App vẫn làm việc của app: thủ kho thêm kệ", ke.s === 200, `HTTP ${ke.s} ${ke.j.error || ""}`);
const tk = await goi("GET", "/api/kho/ton-kho?trangThai=tat-ca", undefined, { cookie: appNv1, app: "mobile" });
rec("App vẫn xem tồn kho", tk.s === 200, `HTTP ${tk.s}`);

// 3. Người còn mật khẩu ban đầu không dùng được web (kể cả qua PIN).
const lg2 = await goi("POST", "/api/auth/login", { empCode: "NV0002", password: "123456" });
rec("Còn mật khẩu ban đầu: đăng nhập chỉ nhận vé đổi mật khẩu", !lg2.j.token && !!lg2.j.ve);

// 4. Chặn ghi theo chức năng (web): NV0001 chỉ có nhóm nhập + tồn kho.
const nv1 = await dangNhapWeb("NV0001", "123456", "ThuKho#2026");
for (const [ten, d, b, cho] of [
  ["tạo yêu cầu xuất", "/api/kho/yeu-cau-xuat", { dong: [] }, false],
  ["xuất tem", "/api/kho/tem/ABCDEFGH/xuat", { soLuong: 1 }, false],
  ["đổi ngày tem (Tồn kho / Phiếu nhập)", "/api/kho/tem/ABCDEFGH/ngay", { ngay: "2026-12-01" }, true],
  ["nhập tem (In tem)", "/api/kho/tem/ABCDEFGH/nhap", { soLuong: 1 }, true],
]) {
  const r = await goi("POST", d, b, { token: nv1 });
  const bi = r.s === 403 && /giao/.test(r.j.error || "");
  rec(`Web NV0001 ${cho ? "được" : "bị chặn"}: ${ten}`, cho ? !bi : bi, `HTTP ${r.s} ${r.j.error || ""}`);
}

// 5. Phiên link riêng hết hiệu lực khi quản trị đặt lại mật khẩu.
const lk = await goi("POST", "/api/kho/web/session", {}, { token: nv1, app: "web" });
const me1 = await goi("GET", "/api/kho/web/me", undefined, { cookie: lk.cookie, app: "web" });
await goi("POST", "/api/kho/nguoi-dung/mat-khau", { empCode: "NV0001", password: "DatLai1" }, { token: admin });
const me2 = await goi("GET", "/api/kho/web/me", undefined, { cookie: lk.cookie, app: "web" });
rec("Link riêng /kho-vat-tu: vào được, đặt lại mật khẩu là phiên cũ hết", lk.s === 200 && me1.s === 200 && me2.s === 401, `cấp ${lk.s}, trước ${me1.s}, sau ${me2.s}`);
const web1 = await goi("GET", "/api/auth/me", undefined, { token: nv1 });
rec("Phiên web cũ cũng hết sau khi đặt lại mật khẩu", web1.s === 401, `HTTP ${web1.s}`);

// 6. Quyền duyệt đồng bộ 2 chiều.
const mh = async (tok) => (await goi("GET", "/api/kho/man-hinh", undefined, { token: tok })).j.data.ds;
const nv2 = await dangNhapWeb("NV0002", "123456", "Duyet#2026");
const xt = await goi("POST", "/api/kho/tem/ZZZZZZZZ/xuat", { soLuong: 1 }, { token: nv2 });
rec("Web: người có nhóm Xuất kho cũng không xuất tem thẳng (xuất làm trên app)", xt.s === 403, `HTTP ${xt.s} ${xt.j.error || ""}`);
rec("NV0002 được giao Duyệt → có cả Thứ tự ưu tiên, Theo dõi xuất", (await mh(nv2)).includes("duyet-xuat"));
await goi("PATCH", "/api/kho/quyen/NV0002", { quyen: ["phieu"] }, { token: admin });
rec("Gỡ quyền Duyệt ở trang App điện thoại → web hết mục Duyệt", !(await mh(nv2)).includes("duyet-xuat"));
await goi("PATCH", "/api/kho/quyen/NV0002", { quyen: ["phieu", "duyet"] }, { token: admin });
await goi("POST", "/api/kho/nguoi-dung/quyen", { ma: ["NV0001", "NV0002"], ds: ["ton-kho"] }, { token: admin });
rec("Giao nhiều người không tích Duyệt → không gỡ quyền Duyệt sẵn có", (await mh(nv2)).includes("duyet-xuat"));
await goi("POST", "/api/kho/nguoi-dung/quyen", { ma: ["NV0002"], ds: ["ton-kho"] }, { token: admin });
rec("Giao 1 người bỏ tích Duyệt → gỡ quyền Duyệt", !(await mh(nv2)).includes("duyet-xuat"));

// 7. Tạo người: mật khẩu ngẫu nhiên, không ghi đè hồ sơ, mã có chữ.
const nh = await goi("POST", "/api/kho/nguoi-dung/nhap", { nguoi: [{ empCode: "nv0301", name: "NGƯỜI THỬ BA" }], matKhau: "" }, { token: admin });
const mk = nh.j.data && nh.j.data.tao[0] && nh.j.data.tao[0].matKhau;
const lg3 = await goi("POST", "/api/auth/login", { empCode: "NV0301", password: mk });
rec("Mật khẩu ban đầu ngẫu nhiên 8 ký tự, đăng nhập được và bị bắt đổi", /^[A-Za-z0-9]{8}$/.test(mk || "") && !!lg3.j.ve, `HTTP ${nh.s}`);
const tao = await goi("POST", "/api/kho/quyen/tao", { empCode: "nv0401", ten: "Người bốn", phongBan: "Kho A", chucVu: "Thủ kho", quyen: ["nhap"], pin: "4321" }, { token: admin });
rec("Trang App: tạo tài khoản mã có chữ (nv0401)", tao.s === 200, `HTTP ${tao.s} ${tao.j.error || ""}`);
await goi("POST", "/api/kho/nguoi-dung/nhap", { nguoi: [{ empCode: "NV0401", name: "NGƯỜI BỐN" }], matKhau: "BonBon1" }, { token: admin });
const ds = (await goi("GET", "/api/kho/nguoi-dung", undefined, { token: admin })).j.data;
const n4 = ds.find((x) => x.empCode === "NV0401");
rec("Tạo tài khoản web cho người đã có hồ sơ: giữ phòng ban, chức vụ", n4 && n4.department === "Kho A" && n4.title === "Thủ kho" && n4.coMatKhau, JSON.stringify(n4 && { pb: n4.department, cv: n4.title }));
const ko = await goi("POST", "/api/kho/nguoi-dung/trang-thai", { empCode: "KHONGCO99", hoatDong: false }, { token: admin });
rec("Khoá người không có → báo không tìm thấy", ko.s === 404, `HTTP ${ko.s}`);
const qua = await goi("POST", "/api/kho/nguoi-dung/nhap", { nguoi: Array.from({ length: 26 }, (_, i) => ({ empCode: `NV05${String(i).padStart(2, "0")}`, name: "X" })), matKhau: "" }, { token: admin });
rec("Quá 25 người một lượt → báo lỗi (giao diện tự chia đợt)", qua.s === 400, `HTTP ${qua.s}`);

console.log(`\nKẾT QUẢ: ${kq.filter(Boolean).length}/${kq.length} đạt`);
process.exit(kq.every(Boolean) ? 0 : 1);
