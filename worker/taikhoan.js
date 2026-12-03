// Đăng nhập, tài khoản và quyền dùng từng chức năng trên web.
//   /api/auth/*            đăng nhập, đổi mật khẩu (trang /login, /tai-khoan)
//   /api/kho/nguoi-dung/*  quản lý người dùng (Kho vật tư → Cài đặt → Người dùng web, chỉ nhóm quản trị)
//   /api/kho/man-hinh      các chức năng web người đang đăng nhập được dùng
// Bảng D1: users, sys_users (họ tên, phòng ban, chức vụ, vai trò — phần Kho đọc 2 bảng này), tk_mat_khau (mật khẩu đã băm),
// tk_man_hinh (chức năng web của từng người).
// Lần đầu (chưa có tài khoản nào) máy tự tạo tài khoản ADMIN, mật khẩu ADMIN_MAT_KHAU_DAU (không đặt thì 123456), bắt đổi ở lần
// đăng nhập đầu.
const ENC = new TextEncoder();
// Số vòng băm PBKDF2. Gói Workers miễn phí giới hạn ~10 ms CPU mỗi lượt gọi nên mặc định 10.000; gói trả phí đặt MAT_KHAU_VONG
// (tối đa 100.000). Mật khẩu ban đầu (bắt đổi khi đăng nhập, quản trị cấp hàng loạt) băm 1.000 vòng.
const vongCua = (env) => Math.min(100000, Math.max(10000, Number(env.MAT_KHAU_VONG) || 10000));
const VONG_DAU = 1000;
const SAI_TOI_DA = 5;
const KHOA_PHUT = 15;
const PHIEN_GIAY = 30 * 24 * 3600;
const QUAN_TRI = "QUAN_TRI";
const COOKIE = "kho_dang_nhap";
const MOI_LAN_TOI_DA = 25; // người tạo mỗi lượt gọi (giao diện tự chia nhỏ)
const MA_RE = /^[0-9A-Z][0-9A-Z-]{2,29}$/; // cùng dạng mã nhân viên app kho điện thoại nhận
const TAB_DUYET = ["duyet-xuat", "uu-tien-xuat", "theo-doi-xuat"]; // đi cùng quyền Duyệt yêu cầu xuất (kho_quyen 'duyet')

const json = (o, status = 200, them = {}) =>
  new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...them } });
const loi = (message, status = 400) => json({ success: false, error: message, message }, status);
const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const tuB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const khoaHmac = (secret, dung) => crypto.subtle.importKey("raw", ENC.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [dung]);
const gon = (v, max = 120) => String(v == null ? "" : v).normalize("NFC").replace(/\s+/g, " ").trim().slice(0, max);
const chuanMa = (v) => gon(v, 30).toUpperCase();
const hoatDong = (status) => String(status || "ACTIVE").toUpperCase() === "ACTIVE"; // trống = đang dùng
// Mật khẩu ngẫu nhiên 8 ký tự, bỏ các chữ dễ nhầm (0 O 1 l I).
function matKhauNgauNhien() {
  const A = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return [...crypto.getRandomValues(new Uint8Array(8))].map((x) => A[x % A.length]).join("");
}

export async function kyToken(payload, secret) {
  if (!secret) throw new Error("Chưa cấu hình JWT_SECRET");
  const d = `${b64url(ENC.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })))}.${b64url(ENC.encode(JSON.stringify(payload)))}`;
  return `${d}.${b64url(await crypto.subtle.sign("HMAC", await khoaHmac(secret, "sign"), ENC.encode(d)))}`;
}
export async function docToken(token, secret) {
  try {
    const [h, p, s] = String(token || "").split(".");
    if (!secret || !s) return null;
    if (JSON.parse(new TextDecoder().decode(tuB64url(h))).alg !== "HS256") return null;
    if (!(await crypto.subtle.verify("HMAC", await khoaHmac(secret, "verify"), tuB64url(s), ENC.encode(`${h}.${p}`)))) return null;
    const x = JSON.parse(new TextDecoder().decode(tuB64url(p)));
    return x && x.empCode && x.exp > Date.now() / 1000 ? x : null;
  } catch {
    return null;
  }
}
export const laQuanTri = (_empCode, roleCode) => String(roleCode || "").toUpperCase() === QUAN_TRI;

// Mã băm lưu dạng "p<số vòng>$<băm>" để đổi số vòng về sau vẫn kiểm được mật khẩu cũ.
async function bam(matKhau, salt, vong) {
  const k = await crypto.subtle.importKey("raw", ENC.encode(matKhau), "PBKDF2", false, ["deriveBits"]);
  return `p${vong}$` + b64url(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: ENC.encode(salt), iterations: vong }, k, 256));
}
async function dungMatKhau(matKhau, r) {
  const m = /^p(\d+)\$/.exec(r.hash || "");
  return !!m && (await bam(String(matKhau || "").slice(0, 100), r.salt, Number(m[1]))) === r.hash;
}
// doiMk = 1: mật khẩu do quản trị cấp, người dùng phải đổi ở lần đăng nhập tới (băm nhẹ hơn vì chỉ dùng 1 lần).
// chiThem: chỉ thêm khi người này chưa có mật khẩu (tạo tài khoản), không ghi đè.
async function lenhMatKhau(env, ma, matKhau, doiMk, chiThem = false) {
  const salt = crypto.randomUUID();
  const lenh = chiThem
    ? "INSERT INTO tk_mat_khau (emp_code, hash, salt, phien, sai, khoa_den, doi_mk) VALUES (?, ?, ?, ?, 0, 0, ?) ON CONFLICT(emp_code) DO NOTHING"
    : "INSERT OR REPLACE INTO tk_mat_khau (emp_code, hash, salt, phien, sai, khoa_den, doi_mk) VALUES (?, ?, ?, ?, 0, 0, ?)";
  return env.DB.prepare(lenh).bind(
    ma, await bam(matKhau, salt, doiMk ? VONG_DAU : vongCua(env)), salt, crypto.randomUUID(), doiMk ? 1 : 0
  );
}
// Mật khẩu người dùng tự đặt: từ 8 ký tự. Mật khẩu ban đầu do quản trị cấp (phải đổi khi đăng nhập): từ 6 ký tự.
const kiemMatKhau = (v, toiThieu = 8) => (typeof v === "string" && v.length >= toiThieu && v.length <= 100 ? null : `Mật khẩu từ ${toiThieu} ký tự`);

let daTaoBang = false;
export async function taoBangTaiKhoan(env) {
  if (daTaoBang) return;
  const cot =
    "name TEXT, email TEXT, phone TEXT, title TEXT, department TEXT, role_code TEXT, status TEXT DEFAULT 'ACTIVE', vtcv_hien_tai TEXT, bo_phan_moi TEXT, phong_ban_hien_tai TEXT";
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS users (emp_code TEXT PRIMARY KEY, ${cot}, password_hash TEXT, updated_at TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS sys_users (id TEXT PRIMARY KEY, emp_code TEXT UNIQUE, ${cot})`),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS tk_mat_khau (emp_code TEXT PRIMARY KEY, hash TEXT NOT NULL, salt TEXT NOT NULL, phien TEXT NOT NULL, sai INTEGER NOT NULL DEFAULT 0, khoa_den INTEGER NOT NULL DEFAULT 0, doi_mk INTEGER NOT NULL DEFAULT 0)"
    ),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS tk_man_hinh (emp_code TEXT PRIMARY KEY, ds TEXT NOT NULL DEFAULT '[]', updated_by TEXT, updated_at TEXT)"),
  ]);
  if (!(await env.DB.prepare("SELECT 1 AS c FROM tk_mat_khau LIMIT 1").first())) {
    const mk = String(env.ADMIN_MAT_KHAU_DAU || "") || "123456";
    await env.DB.batch(await lenhNguoi(env, { empCode: "ADMIN", name: "QUẢN TRỊ", quanTri: true }, mk));
  }
  daTaoBang = true;
}

// Ghi hồ sơ (users + sys_users) và mật khẩu ban đầu. Đã có hồ sơ (VD tạo ở trang App điện thoại) thì chỉ điền ô đang trống,
// không đổi vai trò / trạng thái.
async function lenhNguoi(env, n, matKhau) {
  const ma = chuanMa(n.empCode);
  const du = [gon(n.name), gon(n.department), gon(n.department), gon(n.title), gon(n.title), n.quanTri ? QUAN_TRI : "CBCNV"];
  const set = ["name", "department", "bo_phan_moi", "title", "vtcv_hien_tai"].map((c) => `${c} = COALESCE(NULLIF(${c}, ''), excluded.${c})`).join(", ");
  const cot = "name, department, bo_phan_moi, title, vtcv_hien_tai, role_code, status";
  return [
    env.DB.prepare(`INSERT INTO users (emp_code, ${cot}) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE') ON CONFLICT(emp_code) DO UPDATE SET ${set}`).bind(ma, ...du),
    env.DB.prepare(`INSERT INTO sys_users (id, emp_code, ${cot}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE') ON CONFLICT(emp_code) DO UPDATE SET ${set}`).bind(`tk_${ma}`, ma, ...du),
    await lenhMatKhau(env, ma, matKhau, true, true),
  ];
}

const docCookie = (request) => {
  const m = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
};
// Người đang gọi API bằng phiên web (cookie đăng nhập hoặc Authorization: Bearer). Đổi mật khẩu / khoá tài khoản thì phiên cũ hết
// hiệu lực. Tài khoản còn mật khẩu ban đầu (phải đổi) không dùng được gì cho tới khi đổi.
export async function nguoiDangNhap(request, env) {
  const chua = { authenticated: false };
  const a = request.headers.get("Authorization") || "";
  const p = await docToken(a.startsWith("Bearer ") ? a.slice(7).trim() : docCookie(request), env.JWT_SECRET);
  if (!p || p.scope !== "web") return chua;
  const r = await env.DB.prepare(
    "SELECT s.name, s.role_code, s.department, s.title, s.status, m.phien, m.doi_mk FROM sys_users s JOIN tk_mat_khau m ON m.emp_code = s.emp_code WHERE s.emp_code = ?"
  ).bind(p.empCode).first();
  if (!r || r.phien !== p.phien || r.doi_mk || !hoatDong(r.status)) return chua;
  return {
    authenticated: true, empCode: p.empCode, name: r.name || p.empCode, department: r.department || "", title: r.title || "",
    roleCode: r.role_code, isExecutiveOrAdmin: laQuanTri(p.empCode, r.role_code),
  };
}

const docDs = (s) => {
  try {
    const ds = JSON.parse(s || "[]");
    return Array.isArray(ds) ? ds.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};
// Có quyền Duyệt yêu cầu xuất ở bảng quyền kho không (bảng chưa có = không).
async function coDuyet(env, ma) {
  const r = await env.DB.prepare("SELECT quyen FROM kho_quyen WHERE emp_code = ?").bind(ma).first().catch(() => null);
  return !!r && docDs(r.quyen).includes("duyet");
}
// Chức năng web đang có hiệu lực: danh sách đã giao, riêng "Duyệt yêu cầu xuất" theo quyền Duyệt của kho (có quyền Duyệt thì có cả
// Thứ tự ưu tiên và Theo dõi xuất). Như vậy đổi quyền Duyệt ở trang App điện thoại hay ở đây đều khớp nhau.
function hieuLuc(ds, duyet) {
  const s = new Set(ds.filter((x) => x !== "duyet-xuat"));
  if (duyet) TAB_DUYET.forEach((x) => s.add(x));
  return [...s];
}
// null = tất cả (nhóm quản trị).
export async function manHinhCua(env, user) {
  if (user.isExecutiveOrAdmin) return null;
  const r = await env.DB.prepare("SELECT ds FROM tk_man_hinh WHERE emp_code = ?").bind(user.empCode).first();
  return hieuLuc(docDs(r && r.ds), await coDuyet(env, user.empCode));
}

async function phienMoi(request, env, ma, r) {
  const token = await kyToken({ empCode: ma, scope: "web", phien: r.phien, exp: Math.floor(Date.now() / 1000) + PHIEN_GIAY }, env.JWT_SECRET);
  const https = new URL(request.url).protocol === "https:" ? " Secure;" : "";
  return json(
    { success: true, token, user: { empCode: ma, name: r.name, title: r.title || "", department: r.department || "", quanTri: laQuanTri(ma, r.role_code) } },
    200,
    { "Set-Cookie": `${COOKIE}=${token}; Path=/; HttpOnly;${https} SameSite=Lax; Max-Age=${PHIEN_GIAY}` }
  );
}
const dongTk = (env, ma) =>
  env.DB.prepare("SELECT m.*, s.name, s.status, s.title, s.department, s.role_code FROM tk_mat_khau m JOIN sys_users s ON s.emp_code = m.emp_code WHERE m.emp_code = ?")
    .bind(ma)
    .first();

// ---- /api/auth/* ----
export async function xuLyTaiKhoan(request, env, pathname) {
  if (!env.JWT_SECRET) return loi("Máy chủ chưa cấu hình JWT_SECRET", 500);
  await taoBangTaiKhoan(env);
  const viec = `${request.method} ${pathname.slice("/api/auth".length)}`;
  const body = request.method === "GET" ? {} : (await request.json().catch(() => null)) || {};

  if (viec === "POST /login") {
    const ma = chuanMa(body.empCode);
    const r = await dongTk(env, ma);
    const sai = "Sai mã nhân viên hoặc mật khẩu";
    if (!r) return loi(sai, 401);
    if (r.khoa_den > Date.now()) return loi(`Nhập sai quá ${SAI_TOI_DA} lần, thử lại sau ${Math.ceil((r.khoa_den - Date.now()) / 60000)} phút`, 423);
    if (!(await dungMatKhau(body.password, r))) {
      await env.DB.prepare(
        `UPDATE tk_mat_khau SET khoa_den = CASE WHEN sai + 1 >= ${SAI_TOI_DA} THEN ? ELSE 0 END, sai = CASE WHEN sai + 1 >= ${SAI_TOI_DA} THEN 0 ELSE sai + 1 END WHERE emp_code = ?`
      ).bind(Date.now() + KHOA_PHUT * 60000, ma).run();
      return loi(sai, 401);
    }
    if (!hoatDong(r.status)) return loi("Tài khoản đã bị khoá", 403);
    if (r.sai || r.khoa_den) await env.DB.prepare("UPDATE tk_mat_khau SET sai = 0, khoa_den = 0 WHERE emp_code = ?").bind(ma).run();
    // Còn mật khẩu ban đầu: chưa cấp phiên, chỉ cấp vé 10 phút để đặt mật khẩu mới.
    if (r.doi_mk) {
      const ve = await kyToken({ empCode: ma, scope: "doi-mk", phien: r.phien, exp: Math.floor(Date.now() / 1000) + 600 }, env.JWT_SECRET);
      return json({ success: true, mustChangePwd: true, ve, message: "Đây là mật khẩu ban đầu. Đặt mật khẩu mới ở trang đăng nhập (/login) trước." });
    }
    return phienMoi(request, env, ma, r);
  }
  if (viec === "POST /dat-mat-khau-dau") {
    const ve = await docToken(body.ve, env.JWT_SECRET);
    const r = ve && ve.scope === "doi-mk" ? await dongTk(env, ve.empCode) : null;
    if (!r || r.phien !== ve.phien || !r.doi_mk) return loi("Phiên đổi mật khẩu đã hết hạn. Đăng nhập lại.", 401);
    const l = kiemMatKhau(body.moi);
    if (l) return loi(l);
    if (await dungMatKhau(body.moi, r)) return loi("Mật khẩu mới phải khác mật khẩu ban đầu");
    await (await lenhMatKhau(env, ve.empCode, body.moi, false)).run();
    return phienMoi(request, env, ve.empCode, await dongTk(env, ve.empCode));
  }
  if (viec === "POST /logout") return json({ success: true }, 200, { "Set-Cookie": `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` });

  const toi = await nguoiDangNhap(request, env);
  if (!toi.authenticated) return loi("Vui lòng đăng nhập", 401);
  if (viec === "GET /me") {
    return json({ success: true, user: { empCode: toi.empCode, name: toi.name, title: toi.title, department: toi.department, quanTri: toi.isExecutiveOrAdmin } });
  }
  if (viec === "POST /doi-mat-khau") {
    const r = await dongTk(env, toi.empCode);
    if (!(await dungMatKhau(body.cu, r))) return loi("Mật khẩu hiện tại không đúng");
    const l = kiemMatKhau(body.moi);
    if (l) return loi(l);
    await (await lenhMatKhau(env, toi.empCode, body.moi, false)).run();
    return json({ success: true });
  }
  return loi("Không tìm thấy", 404);
}

// ---- /api/kho/nguoi-dung/* (nhóm quản trị) và /api/kho/man-hinh ---- user: người đăng nhập web / link riêng (không nhận phiên PIN).
export async function xuLyNguoiDung(request, env, sub, user) {
  if (!user || !user.authenticated) return loi("Vui lòng đăng nhập bằng mật khẩu", 401);
  if (sub === "/man-hinh") {
    const ds = await manHinhCua(env, user);
    return json({ success: true, data: { tatCa: ds === null, ds: ds || [] } });
  }
  if (!user.isExecutiveOrAdmin) return loi("Chỉ nhóm quản trị dùng được mục này", 403);
  const viec = `${request.method} ${sub.slice("/nguoi-dung".length) || "/"}`;
  const body = request.method === "GET" ? {} : (await request.json().catch(() => null)) || {};
  const nguoiSua = user.name || user.empCode;

  if (viec === "GET /") {
    const [{ results }, kq] = await Promise.all([
      env.DB.prepare(
        `SELECT s.emp_code AS empCode, s.name, s.department, s.title, s.role_code, s.status, m.emp_code IS NOT NULL AS coMatKhau, COALESCE(m.doi_mk, 0) AS doiMk, h.ds
         FROM sys_users s LEFT JOIN tk_mat_khau m ON m.emp_code = s.emp_code LEFT JOIN tk_man_hinh h ON h.emp_code = s.emp_code ORDER BY s.name, s.emp_code`
      ).all(),
      env.DB.prepare("SELECT emp_code, quyen FROM kho_quyen").all().catch(() => ({ results: [] })),
    ]);
    const duyet = new Set((kq.results || []).filter((r) => docDs(r.quyen).includes("duyet")).map((r) => r.emp_code));
    return json({
      success: true,
      data: (results || []).map((r) => ({
        empCode: r.empCode, name: r.name || "", department: r.department || "", title: r.title || "", quanTri: laQuanTri(r.empCode, r.role_code),
        hoatDong: hoatDong(r.status), coMatKhau: !!r.coMatKhau, doiMk: !!r.doiMk, manHinh: hieuLuc(docDs(r.ds), duyet.has(r.empCode)),
      })),
    });
  }
  // Tạo nhiều người (từ file) hoặc 1 người, tối đa MOI_LAN_TOI_DA mỗi lượt. Người đã có tài khoản web thì bỏ qua (không đổi mật
  // khẩu của họ). matKhau trống = mỗi người 1 mật khẩu ngẫu nhiên, trả về để quản trị tải file gửi từng người.
  if (viec === "POST /nhap") {
    const chung = String(body.matKhau || "");
    if (chung) {
      const l = kiemMatKhau(chung, 6);
      if (l) return loi(`Mật khẩu ban đầu: ${l.toLowerCase()}`);
    }
    const ds = Array.isArray(body.nguoi) ? body.nguoi : [];
    if (!ds.length) return loi("Chưa có người nào");
    if (ds.length > MOI_LAN_TOI_DA) return loi(`Tối đa ${MOI_LAN_TOI_DA} người mỗi lượt gửi`);
    const daCo = new Set(((await env.DB.prepare("SELECT emp_code FROM tk_mat_khau").all()).results || []).map((r) => r.emp_code));
    const ketQua = { tao: [], daCo: [], loi: [] };
    const lenh = []; // mỗi người 3 lệnh, lệnh thứ 3 là mật khẩu
    for (const [i, n] of ds.entries()) {
      const ma = chuanMa(n && n.empCode);
      const dong = Number(n && n.dong) || i + 1;
      if (!MA_RE.test(ma)) ketQua.loi.push({ dong, empCode: ma, loi: "Mã nhân viên chỉ gồm chữ không dấu, số, dấu -, từ 3 ký tự" });
      else if (!gon(n.name)) ketQua.loi.push({ dong, empCode: ma, loi: "Thiếu họ tên" });
      else if (daCo.has(ma)) ketQua.daCo.push(ma);
      else {
        daCo.add(ma);
        const matKhau = chung || matKhauNgauNhien();
        lenh.push(...(await lenhNguoi(env, { ...n, empCode: ma, quanTri: false }, matKhau)));
        ketQua.tao.push({ empCode: ma, name: gon(n.name), matKhau: chung ? "" : matKhau });
      }
    }
    if (lenh.length) {
      // Người vừa được ai đó tạo cùng lúc (mật khẩu không ghi được) → chuyển sang "đã có", không trả mật khẩu sai.
      const kq = await env.DB.batch(lenh);
      const tao = ketQua.tao;
      ketQua.tao = tao.filter((_, i) => (kq[i * 3 + 2].meta || {}).changes);
      ketQua.daCo.push(...tao.filter((x) => !ketQua.tao.includes(x)).map((x) => x.empCode));
    }
    return json({ success: true, data: ketQua });
  }
  const ma = chuanMa(body.empCode);
  const coNguoi = async () => !!(await env.DB.prepare("SELECT 1 AS c FROM sys_users WHERE emp_code = ?").bind(ma).first());
  if (viec === "POST /mat-khau") {
    const l = kiemMatKhau(body.password, 6);
    if (l) return loi(l);
    if (!(await coNguoi())) return loi("Không tìm thấy người này", 404);
    await (await lenhMatKhau(env, ma, body.password, true)).run();
    return json({ success: true });
  }
  if (viec === "POST /trang-thai") {
    if (ma === user.empCode) return loi("Không tự khoá tài khoản của mình");
    if (!(await coNguoi())) return loi("Không tìm thấy người này", 404);
    await env.DB.batch(["users", "sys_users"].map((b) => env.DB.prepare(`UPDATE ${b} SET status = ? WHERE emp_code = ?`).bind(body.hoatDong ? "ACTIVE" : "INACTIVE", ma)));
    return json({ success: true });
  }
  // Giao chức năng web cho 1 hoặc nhiều người (thay danh sách cũ). quanTri chỉ đổi khi giao cho đúng 1 người.
  // "Duyệt yêu cầu xuất" đi cùng quyền Duyệt của kho (kho_quyen): giao cho 1 người thì thêm / gỡ theo ô tích; giao nhiều người một
  // lần thì chỉ thêm, không gỡ (tránh gỡ nhầm quyền duyệt của người được cấp ở trang App điện thoại).
  if (viec === "POST /quyen") {
    const mas = [...new Set((Array.isArray(body.ma) ? body.ma : []).map(chuanMa).filter((x) => MA_RE.test(x)))].slice(0, 500);
    if (!mas.length) return loi("Chưa chọn người");
    const ds = [...new Set((Array.isArray(body.ds) ? body.ds : []).filter((x) => typeof x === "string" && /^[a-z0-9-]{2,30}$/.test(x)))].slice(0, 60);
    const motNguoi = mas.length === 1;
    if (typeof body.quanTri === "boolean" && motNguoi) {
      if (mas[0] === user.empCode && !body.quanTri) return loi("Không tự bỏ quyền quản trị của mình");
      await env.DB.batch(["users", "sys_users"].map((b) => env.DB.prepare(`UPDATE ${b} SET role_code = ? WHERE emp_code = ?`).bind(body.quanTri ? QUAN_TRI : "CBCNV", mas[0])));
    }
    const duyet = ds.includes("duyet-xuat");
    const lenh = [];
    for (const m of mas) {
      lenh.push(
        env.DB.prepare("INSERT OR REPLACE INTO tk_man_hinh (emp_code, ds, updated_by, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)").bind(m, JSON.stringify(ds), nguoiSua)
      );
      const r = await env.DB.prepare("SELECT quyen FROM kho_quyen WHERE emp_code = ?").bind(m).first().catch(() => undefined);
      if (r === undefined) continue; // bảng kho chưa tạo (chưa ai mở kho)
      const q = docDs(r && r.quyen);
      const moi = duyet ? [...new Set([...q, "duyet"])] : motNguoi ? q.filter((x) => x !== "duyet") : q;
      if (r && JSON.stringify(moi) !== JSON.stringify(q)) {
        lenh.push(env.DB.prepare("UPDATE kho_quyen SET quyen = ?, updated_by_name = ?, updated_at = CURRENT_TIMESTAMP WHERE emp_code = ?").bind(JSON.stringify(moi), nguoiSua, m));
      } else if (!r && duyet) {
        // Chưa dùng app điện thoại: thêm dòng quyền với PIN ngẫu nhiên (chưa đăng nhập app được cho tới khi quản lý đặt PIN).
        const n = await env.DB.prepare("SELECT name, department FROM sys_users WHERE emp_code = ?").bind(m).first();
        const salt = crypto.randomUUID();
        const pinHash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", ENC.encode(`${salt}:${crypto.randomUUID()}`)))].map((b) => b.toString(16).padStart(2, "0")).join("");
        lenh.push(
          env.DB.prepare(
            "INSERT INTO kho_quyen (emp_code, ten, phong_ban, quyen, pin_hash, pin_salt, pin_mac_dinh, created_by_name, updated_by_name) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)"
          ).bind(m, (n && n.name) || "", (n && n.department) || "", JSON.stringify(["duyet"]), pinHash, salt, nguoiSua, nguoiSua)
        );
      }
    }
    await env.DB.batch(lenh);
    return json({ success: true });
  }
  return loi("Không tìm thấy", 404);
}
