// Máy chủ (Cloudflare Worker): API đăng nhập, API kho, link QR trên tem / kệ, việc chạy tự động, và file giao diện trong out/.
import { handleKho, khoAuth, khoDailyVtm, khoQrPng, khoZaloQuet } from "../src/modules/kho/server.js";
import { kiemQuyenApp, kiemQuyenWeb } from "./quyen-web.js";
import { docToken, kyToken, laQuanTri, manHinhCua, nguoiDangNhap, taoBangTaiKhoan, xuLyNguoiDung, xuLyTaiKhoan } from "./taikhoan.js";

const cam = (error, status = 403) => Response.json({ success: false, error }, { status });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;

    if (p.startsWith("/api/auth/")) return xuLyTaiKhoan(request, env, p);

    if (p === "/api/kho" || p.startsWith("/api/kho/")) {
      if (!env.JWT_SECRET) return cam("Máy chủ chưa cấu hình JWT_SECRET", 500);
      await taoBangTaiKhoan(env);
      const sub = p.slice("/api/kho".length) || "/";
      const matKhauCua = (ma) => env.DB.prepare("SELECT phien, doi_mk FROM tk_mat_khau WHERE emp_code = ?").bind(String(ma || "")).first();
      // Phiên link riêng (scope kho-web) mang mã phiên của mật khẩu: đổi / đặt lại mật khẩu là phiên link riêng cũ hết hiệu lực.
      const kyKho = async (payload) => {
        if (payload && payload.scope === "kho-web") payload = { ...payload, phien: ((await matKhauCua(payload.empCode)) || {}).phien };
        return kyToken(payload, env.JWT_SECRET);
      };
      const docKho = async (token, secret) => {
        const x = await docToken(token, secret);
        if (!x || x.scope !== "kho-web") return x;
        const r = await matKhauCua(x.empCode);
        return r && r.phien === x.phien && !r.doi_mk ? x : null;
      };
      const h = { verifyServerAuth: (req) => nguoiDangNhap(req, env), verifyToken: docKho, isExecutive: laQuanTri };
      const app = request.headers.get("X-Kho-App") || "";
      const web = await nguoiDangNhap(request, env);
      // Loại phiên theo header: "mobile" = app (PIN); web / chung-tu / duyet-xuat = link riêng; còn lại (không có, hoặc giá trị lạ) =
      // web, chỉ nhận phiên đăng nhập bằng mật khẩu — không lùi sang phiên PIN như máy chủ kho gốc làm.
      const nguon = app === "mobile" ? "app" : ["web", "chung-tu", "duyet-xuat"].includes(app) ? "lien-ket" : "web";
      const user = nguon === "web" && !web.authenticated ? { authenticated: false } : await khoAuth(request, env, p, h);

      // Cấp phiên link riêng chỉ từ phiên web (đã đổi mật khẩu ban đầu), không từ phiên PIN.
      if (/^\/(web|ct|dx)\/session$/.test(sub) && !web.authenticated) return cam("Vui lòng đăng nhập bằng mật khẩu", 401);
      if (sub === "/man-hinh" || sub === "/nguoi-dung" || sub.startsWith("/nguoi-dung/")) {
        return xuLyNguoiDung(request, env, sub, nguon === "app" ? { authenticated: false } : user);
      }
      if (user.authenticated) {
        const loi = nguon === "app" ? kiemQuyenApp(sub, request.method) : kiemQuyenWeb(sub, request.method, await manHinhCua(env, user));
        if (loi) return cam(loi);
      }
      return handleKho(request, env, p, url.searchParams, async () => user, kyKho, ctx, h);
    }
    if (p.startsWith("/api/")) return cam("Không tìm thấy", 404);

    // QR trên tem: /t/<mã tem>; QR dán kệ: /k/<mã kệ>[/<tầng>[/<ô>]]; ảnh QR kệ: /k/<mã kệ>/qr.png
    let m = p.match(/^\/([tk])\/([A-Za-z0-9]{8})$/);
    if (m) return Response.redirect(`${url.origin}/kho?${m[1]}=${m[2].toUpperCase()}`, 302);
    m = p.match(/^\/k\/([A-Za-z0-9]{8})\/qr\.png$/);
    if (m) return new Response(await khoQrPng(`${url.origin}/k/${m[1].toUpperCase()}`), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
    m = p.match(/^\/k\/([A-Za-z0-9]{8})\/(\d{1,2})(?:\/(\d{1,2}))?\/?$/);
    if (m) return Response.redirect(`${url.origin}/kho?k=${m[1].toUpperCase()}&kt=${Number(m[2])}${m[3] ? `&ko=${Number(m[3])}` : ""}`, 302);

    if (p === "/") return Response.redirect(`${url.origin}/work/kho-vat-tu`, 302);
    return env.ASSETS.fetch(request);
  },

  async scheduled(event, env, ctx) {
    await taoBangTaiKhoan(env);
    if (event.cron === "0 0 * * *") ctx.waitUntil(khoDailyVtm(env)); // 7h sáng giờ VN: báo vật tư về hôm nay
    else ctx.waitUntil(khoZaloQuet(env)); // mỗi 10 phút: việc tự động của kho (không có token Zalo thì không gửi tin)
  },
};
