// API /api/kho/* (Kho vật tư: web /work/kho-vat-tu, link riêng /kho-vat-tu và /chung-tu, app điện thoại /kho) và báo 7h sáng,
// chạy trong Cloudflare Worker (web/public/_worker.js import file này — cùng cách module SCM).
// Chuyển nguyên từ thkiengiangshoes ngày 4/11/2026 (dữ liệu kho_* chép sang DB của trang này). Khác bên cũ:
// - Xác thực: worker truyền helper của trang (verifyServerAuth, verifyAuthToken, authIsExecutive) qua khoAuth / handleKho;
//   họ tên + phòng ban lấy từ bảng tài khoản (users / sys_users) vì phiên đăng nhập chung của trang này không mang phòng ban.
// - App điện thoại đăng nhập bằng MSNV + PIN gửi thẳng /api/kho/mobile/session (không qua /api/auth/login).
// - Thông báo đẩy dùng khoá VAPID của trang (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).
import { create as khoQrCreate } from "qrcode/lib/core/qrcode.js";
import { chiaCoXuat, kiemChiaNgay } from "./khoChiaNgay.ts";

const SECURE_JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function mmtbJson(payload, status, extraHeaders) {
  return new Response(JSON.stringify(payload), {
    status: status || 200,
    headers: { ...SECURE_JSON_HEADERS, "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0", ...(extraHeaders || {}) },
  });
}

// Ngày hôm nay theo giờ Việt Nam (YYYY-MM-DD).
function khoTodayStr() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Dòng tài khoản theo MSNV: sys_users trước (bảng đăng nhập của trang), không có thì users.
async function khoNvRow(env, empCode) {
  const ma = String(empCode || "").trim();
  if (!ma) return null;
  return (
    (await env.DB.prepare("SELECT * FROM sys_users WHERE emp_code = ?").bind(ma).first()) ||
    (await env.DB.prepare("SELECT * FROM users WHERE emp_code = ?").bind(ma).first())
  );
}

// Người dùng kho dựng từ dòng tài khoản (null = không có / đã ngừng hoạt động).
function khoNguoiTuRow(row, h, du = {}) {
  if (!row) return null;
  if (row.status && String(row.status).toUpperCase() !== "ACTIVE") return null;
  const roleCode = String(row.role_code || du.roleCode || "CBCNV").toUpperCase();
  return {
    authenticated: true,
    empCode: row.emp_code,
    name: row.name || du.name || row.emp_code,
    roleCode,
    department: row.department || row.phong_ban_hien_tai || row.bo_phan_moi || du.department || "",
    isExecutiveOrAdmin: !!(h.isExecutive && h.isExecutive(row.emp_code, roleCode)),
  };
}

// App điện thoại: MSNV gõ ở màn đăng nhập (chưa có phiên) → người dùng, để kiểm PIN.
async function khoNguoiTheoMsnv(env, empCode, h) {
  const ma = String(empCode == null ? "" : empCode).trim().toUpperCase();
  if (!/^[0-9A-Z][0-9A-Z-]{2,29}$/.test(ma)) return null;
  return khoNguoiTuRow(await khoNvRow(env, ma), h);
}

// Ảnh QR kệ (17/11/2026): GET /k/<mã vị trí>/qr.png → PNG đen trắng chứa <origin>/k/<mã> (đúng nội dung tem dán kệ). Không cần
// đăng nhập; ảnh chỉ chứa link, không lộ dữ liệu kho.
const KHO_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function khoPngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = KHO_CRC[(c ^ out[i]) & 0xff] ^ (c >>> 8);
  dv.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
  return out;
}
export async function khoQrPng(text, scale = 10, vien = 4) {
  const { size, data } = khoQrCreate(text, { errorCorrectionLevel: "M" }).modules;
  const w = (size + vien * 2) * scale;
  const rowLen = 1 + Math.ceil(w / 8); // 1 bit / điểm ảnh (0 = đen), mỗi hàng 1 byte lọc
  const raw = new Uint8Array(rowLen * w);
  for (let y = 0; y < w; y++) {
    const my = Math.floor(y / scale) - vien;
    for (let x = 0; x < w; x++) {
      const mx = Math.floor(x / scale) - vien;
      const den = my >= 0 && my < size && mx >= 0 && mx < size && data[my * size + mx];
      if (!den) raw[y * rowLen + 1 + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  const nen = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, w);
  ihdr[8] = 1; // 1 bit
  ihdr[9] = 0; // xám
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), khoPngChunk("IHDR", ihdr), khoPngChunk("IDAT", nen), khoPngChunk("IEND", new Uint8Array(0))];
  const png = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    png.set(p, o);
    o += p.length;
  }
  return png;
}

// Ai đang gọi /api/kho — cùng thứ tự bên cũ: app điện thoại (X-Kho-App: mobile) chỉ dùng phiên kho_token; link kho riêng
// /kho-vat-tu (web) chỉ dùng kho_web_token; link /chung-tu chỉ dùng kho_ct_token, /duyet-xuat chỉ kho_dx_token; còn lại đăng nhập chung (tbs_token / Bearer),
// không có thì thử kho_token. Phiên riêng kho có chữ ký JWT_SECRET của trang, worker không nhận chúng làm đăng nhập chung.
// h: { verifyServerAuth(req), verifyToken(token, secret), isExecutive(empCode, roleCode) } do worker truyền.
export async function khoAuth(request, env, pathname, h) {
  const cookie = (ten) => {
    const m = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${ten}=([^;]+)`));
    return m ? m[1] : null;
  };
  const tuPhien = async (ten, hopLe) => {
    const token = cookie(ten);
    const payload = token ? await h.verifyToken(token, env.JWT_SECRET || "") : null;
    if (!payload || !hopLe(payload)) return null;
    const u = khoNguoiTuRow(await khoNvRow(env, payload.empCode), h, payload);
    return u ? { ...u, khoKv: Number(payload.kv || 0) } : null;
  };
  const app = request.headers.get("X-Kho-App");
  const chuaDangNhap = { authenticated: false };
  if (app === "mobile" && !pathname.endsWith("/mobile/session")) {
    return (await tuPhien("kho_token", (p) => p.scope === "kho")) || chuaDangNhap;
  }
  if (app === "web" && !pathname.endsWith("/web/session")) {
    // Phiên của link /chung-tu (muc) không dùng thay phiên link kho riêng được.
    return (await tuPhien("kho_web_token", (p) => p.scope === "kho-web" && !p.muc)) || chuaDangNhap;
  }
  if (app === "chung-tu" && !pathname.endsWith("/ct/session")) {
    const u = await tuPhien("kho_ct_token", (p) => p.scope === "kho-web" && p.muc === "chung-tu");
    return u ? { ...u, khoMuc: "chung-tu" } : chuaDangNhap;
  }
  // Link /duyet-xuat (4/11/2026): chỉ phiên kho_dx_token (người có quyền Duyệt yêu cầu xuất).
  if (app === "duyet-xuat" && !pathname.endsWith("/dx/session")) {
    const u = await tuPhien("kho_dx_token", (p) => p.scope === "kho-web" && p.muc === "duyet-xuat");
    return u ? { ...u, khoMuc: "duyet-xuat" } : chuaDangNhap;
  }
  const main = await h.verifyServerAuth(request);
  if (main && main.authenticated) {
    const row = await khoNvRow(env, main.empCode).catch(() => null);
    if (row && row.status && String(row.status).toUpperCase() !== "ACTIVE") return chuaDangNhap;
    return { ...main, name: (row && row.name) || main.name, department: (row && (row.department || row.phong_ban_hien_tai || row.bo_phan_moi)) || "" };
  }
  return (await tuPhien("kho_token", (p) => p.scope === "kho")) || main || chuaDangNhap;
}

// ════════════════════════════════════════════════════════════════
// 📦 KHO VẬT TƯ (TTPP — phân hệ Kế hoạch chuẩn bị & TTPP): tem SAP 5×4 cm in từ file Excel ở trang
// /work/kho-vat-tu, quét QR trên điện thoại (/kho) để Tra cứu / Nhập kho / Xuất kho / Kiểm kê.
// Mỗi tem in ra = 1 dòng kho_tem có mã RIÊNG 8 ký tự (in trong QR dạng <origin>/t/<mã>, xem nhánh /t/ ở
// handleRequest) — cùng mã hàng P12SN3AK35 in nhiều lần vẫn phân biệt được từng tem. Tồn tính theo từng
// tem: Nhập cộng, Xuất trừ (xuất được 1 phần). Kiểm kê theo Vị trí kho, chốt danh sách tem phải có lúc mở phiên.
// Vị trí kho có danh mục riêng (kho_vi_tri — thêm / đổi tên / xoá khi trống, in tem QR dán kệ <origin>/k/<mã>);
// vị trí lạ trong file Excel tự thêm vào danh mục. Tem chuyển kệ được (giao dịch CHUYEN, không đổi tồn).
// Xem thông tin 1 tem (GET /api/kho/tem/<mã>) không cần đăng nhập — quét bằng camera thường là xem được 5 trường (mã SAP,
// NCU, tên vật tư, màu, ngày nhập); đã đăng nhập mới thấy đủ (tồn, kệ, lịch sử). Mọi thao tác ghi đều phải đăng nhập.
// Danh mục vật tư (25/10/2026): file MB52 (tồn SAP: mã + tên chuẩn SAP + ĐVT — tải mới thay toàn bộ, KHÔNG lưu giá) và
// các dòng có ngày ở cột MŨ&TC của file VTM (mã + NCU + màu + ngày nhập — tuần mới gộp thêm). Thủ kho tìm trong danh mục
// rồi in tem; mã chỉ có trong MB52 thì thủ kho điền NCU / màu / ngày khi in, NCU + màu được nhớ theo mã cho lần sau.
// NCU + màu theo mã lấy từ MỌI dòng VTM (kể cả dòng ghi OK / CTT, 26/10/2026 — bảng kho_vtm_info) để điền sẵn khi in; mã
// trong VTM mà không có trong MB52 cũng tìm được. Ngày nhập vẫn chỉ lấy từ cột MŨ&TC.
// Nhập / xuất / cất kệ / kiểm kê trên điện thoại quét được nhiều tem 1 lần (các API .../nhieu, /scan-nhieu).
// Phân quyền APP ĐIỆN THOẠI (26/10/2026): app gửi kèm header X-Kho-App: mobile và chỉ dùng phiên riêng kho_token cấp sau
// khi nhập đúng MSNV + PIN (chỉ quản lý đổi). Quyền theo từng chức năng (kho_quyen: nhập, xuất, cất kệ /
// chuyển, kiểm kê, quản lý kệ); nhóm quản trị của site luôn đủ quyền. Web máy tính KHÔNG phân quyền (theo yêu cầu).
// Thông báo app điện thoại: lưu kho_thong_bao (chuông, giữ 30 ngày) + đẩy tới máy đã bật (khoá VAPID của trang):
// tem mới in, 7h sáng có vật tư về theo VTM, kiểm kê lệch, quyền / PIN thay đổi.
// ════════════════════════════════════════════════════════════════
let __khoSchemaReady = false;
async function khoEnsureTables(env) {
  if (__khoSchemaReady) return;
  await env.DB.batch([
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_tem_batches (
        id TEXT PRIMARY KEY,
        file_name TEXT,
        row_count INTEGER NOT NULL DEFAULT 0,
        label_count INTEGER NOT NULL DEFAULT 0,
        created_by_emp TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_tem (
        id TEXT PRIMARY KEY,
        batch_id TEXT,
        row_no INTEGER,
        copy_no INTEGER,
        sap_code TEXT,
        ma_hang TEXT,
        code TEXT,
        label_code TEXT NOT NULL,
        label_date TEXT NOT NULL,
        ten_vat_tu TEXT,
        so_luong REAL,
        dvt TEXT,
        vi_tri TEXT,
        nha_cung_cap TEXT,
        so_po TEXT,
        ghi_chu TEXT,
        extra_json TEXT,
        nhap_total REAL NOT NULL DEFAULT 0,
        xuat_total REAL NOT NULL DEFAULT 0,
        ton REAL NOT NULL DEFAULT 0,
        last_kiemke_at TEXT,
        created_by_emp TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_tem_batch ON kho_tem (batch_id, row_no, copy_no)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_tem_label ON kho_tem (label_code)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_tem_vitri ON kho_tem (vi_tri, ton)"),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_giao_dich (
        id TEXT PRIMARY KEY,
        tem_id TEXT NOT NULL,
        loai TEXT NOT NULL,
        so_luong REAL,
        ton_sau REAL,
        vi_tri TEXT,
        ghi_chu TEXT,
        phien_id TEXT,
        emp_code TEXT,
        emp_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_gd_tem ON kho_giao_dich (tem_id, created_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_gd_time ON kho_giao_dich (created_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_gd_phien ON kho_giao_dich (phien_id, tem_id)"),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_kiemke_phien (
        id TEXT PRIMARY KEY,
        vi_tri TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'OPEN',
        expected_json TEXT NOT NULL DEFAULT '[]',
        expected_count INTEGER NOT NULL DEFAULT 0,
        found_count INTEGER NOT NULL DEFAULT 0,
        missing_count INTEGER NOT NULL DEFAULT 0,
        extra_count INTEGER NOT NULL DEFAULT 0,
        emp_code TEXT,
        emp_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        finished_at TEXT
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_vi_tri (
        id TEXT PRIMARY KEY,
        ten TEXT NOT NULL,
        ten_key TEXT NOT NULL UNIQUE,
        created_by_emp TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_mb52 (
        ma TEXT PRIMARY KEY,
        ten TEXT,
        dvt TEXT,
        nhom TEXT,
        tim TEXT
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_vtm (
        id TEXT PRIMARY KEY,
        khoa TEXT NOT NULL UNIQUE,
        ma TEXT NOT NULL,
        ncc_ma TEXT,
        ncc_ten TEXT,
        mo_ta TEXT,
        mau TEXT,
        pantone TEXT,
        dvt TEXT,
        ngay_nhap TEXT NOT NULL,
        file_name TEXT,
        tim TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_vtm_ngay ON kho_vtm (ngay_nhap)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_vtm_ma ON kho_vtm (ma)"),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_ncc (
        khoa TEXT PRIMARY KEY,
        ma TEXT,
        ten TEXT NOT NULL,
        nguon TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_vtm_info (
        ma TEXT PRIMARY KEY,
        ncc_ma TEXT,
        ncc_ten TEXT,
        mau TEXT,
        pantone TEXT,
        mo_ta TEXT,
        dvt TEXT,
        file_name TEXT,
        tim TEXT,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_vat_tu_nho (
        ma TEXT PRIMARY KEY,
        ncc_ma TEXT,
        ncc_ten TEXT,
        mau TEXT,
        tim TEXT,
        updated_by_name TEXT,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_quyen (
        emp_code TEXT PRIMARY KEY,
        ten TEXT,
        phong_ban TEXT,
        quyen TEXT NOT NULL DEFAULT '[]',
        pin_hash TEXT NOT NULL,
        pin_salt TEXT NOT NULL,
        pin_mac_dinh INTEGER NOT NULL DEFAULT 1,
        pin_sai INTEGER NOT NULL DEFAULT 0,
        khoa_den TEXT,
        created_by_name TEXT,
        updated_by_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_push (
        endpoint TEXT PRIMARY KEY,
        emp_code TEXT NOT NULL,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        la_quan_tri INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_push_emp ON kho_push (emp_code)"),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_thong_bao (
        id TEXT PRIMARY KEY,
        emp_code TEXT NOT NULL,
        loai TEXT NOT NULL,
        tieu_de TEXT NOT NULL,
        noi_dung TEXT,
        link TEXT,
        da_doc INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_tb_emp ON kho_thong_bao (emp_code, created_at)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS kho_cron (job TEXT PRIMARY KEY, last_date TEXT)"),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_danh_muc_file (
        id TEXT PRIMARY KEY,
        loai TEXT NOT NULL,
        file_name TEXT,
        so_dong INTEGER NOT NULL DEFAULT 0,
        so_moi INTEGER NOT NULL DEFAULT 0,
        created_by_emp TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    // Danh mục tồn kho (file TemTonKho, 26/10/2026): mỗi dòng file = 1 dòng (mã lặp = nhiều lô). id = mã + băm nội dung
    // dòng → tải lại file có dòng giống hệt thì giữ id, cột "Đã in" vẫn đúng. ke = kệ chính của vi_tri (lọc theo kệ).
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_ton_kho (
        id TEXT PRIMARY KEY,
        stt INTEGER NOT NULL,
        ma TEXT NOT NULL,
        ten TEXT,
        nhom TEXT,
        dvt TEXT,
        so_luong REAL,
        ncc_ma TEXT,
        ncc_ten TEXT,
        mau TEXT,
        ngay_nhap TEXT,
        vi_tri TEXT,
        ke TEXT,
        file_name TEXT,
        tim TEXT
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_tk_ma ON kho_ton_kho (ma)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_tk_ke ON kho_ton_kho (ke, vi_tri)"),
    // Nhật ký thay đổi kệ (28/10/2026): thêm / đổi tên / xoá kệ, thêm / bớt tầng, ô — chuông web hiện cho mọi người.
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_ke_nhat_ky (
        id TEXT PRIMARY KEY,
        vi_tri_id TEXT,
        tieu_de TEXT NOT NULL,
        emp_code TEXT,
        emp_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_ke_nk_time ON kho_ke_nhat_ky (created_at)"),
    // Xuất theo phiếu / SO (30/10/2026): SO + vật tư từng SO lấy từ file VTM / Spec sheet (định mức = cột ĐM SX/∑SL, cộng
    // dồn các chi tiết dùng chung 1 mã); SO gõ tay lúc lập phiếu cũng lưu vào kho_so (nguon TAY). Nơi nhận do nhóm quản trị
    // khai. Phiếu xuất: Nháp → Đã duyệt → Đã xuất đủ (tự) / Đã đóng (tay); dòng phiếu = mã + định mức.
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_so (
        so TEXT PRIMARY KEY,
        project TEXT,
        mau_giay TEXT,
        so_doi REAL,
        etd TEXT,
        mua TEXT,
        loai_mau TEXT,
        nguon TEXT,
        file_name TEXT,
        updated_by_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_so_vat_tu (
        so TEXT NOT NULL,
        ma TEXT NOT NULL,
        ten TEXT,
        dvt TEXT,
        dinh_muc REAL,
        chi_tiet TEXT,
        PRIMARY KEY (so, ma)
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_so_vt_ma ON kho_so_vat_tu (ma)"),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_noi_nhan (
        id TEXT PRIMARY KEY,
        ten TEXT NOT NULL,
        ten_key TEXT NOT NULL UNIQUE,
        created_by_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_phieu_xuat (
        id TEXT PRIMARY KEY,
        ma_phieu TEXT NOT NULL UNIQUE,
        so TEXT NOT NULL,
        project TEXT,
        mau_giay TEXT,
        so_doi REAL,
        etd TEXT,
        trang_thai TEXT NOT NULL DEFAULT 'NHAP',
        ghi_chu TEXT,
        created_by_emp TEXT,
        created_by_name TEXT,
        duyet_by_emp TEXT,
        duyet_by_name TEXT,
        duyet_at TEXT,
        dong_by_name TEXT,
        dong_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_px_tt ON kho_phieu_xuat (trang_thai, created_at)"),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_phieu_xuat_dong (
        phieu_id TEXT NOT NULL,
        ma TEXT NOT NULL,
        ten TEXT,
        dvt TEXT,
        dinh_muc REAL NOT NULL,
        thu_tu INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (phieu_id, ma)
      )
    `),
    // Phiếu nhập theo chứng từ NCU (31/10/2026): invoice / bảng kê giao hàng tải lên → phiếu (số chứng từ + NCU không trùng)
    // + dòng (PO × mã SAP × số lượng chứng từ, quy ra mét nếu chứng từ ghi yard; giá chỉ nhóm quản trị xem). Tem của phiếu
    // ghi phieu_nhap_id + phieu_nhap_dong. du_at: lúc mọi tem đã nhập kho (đã báo người tải). Cách ghép cột của mẫu file lạ
    // (người dùng tự ghép) nhớ theo chữ ký dòng tiêu đề (kho_nhap_mau).
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_phieu_nhap (
        id TEXT PRIMARY KEY,
        ma_phieu TEXT NOT NULL UNIQUE,
        so_chung_tu TEXT NOT NULL,
        so_chung_tu_key TEXT NOT NULL,
        ngay_chung_tu TEXT,
        ncc_ma TEXT,
        ncc_ten TEXT,
        ncc_khoa TEXT NOT NULL,
        file_name TEXT,
        sheet TEXT,
        ghi_chu TEXT,
        batch_id TEXT,
        du_at TEXT,
        created_by_emp TEXT,
        created_by_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_kho_pn_ct ON kho_phieu_nhap (ncc_khoa, so_chung_tu_key)"),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_phieu_nhap_dong (
        phieu_id TEXT NOT NULL,
        thu_tu INTEGER NOT NULL,
        dong_excel INTEGER,
        po TEXT,
        ma TEXT NOT NULL,
        ten TEXT,
        ten_ct TEXT,
        mau TEXT,
        sl_goc REAL,
        dvt_goc TEXT,
        sl REAL,
        dvt TEXT,
        kho TEXT,
        lot TEXT,
        so_cay INTEGER,
        so_tem INTEGER NOT NULL DEFAULT 1,
        don_gia REAL,
        thanh_tien REAL,
        tien_te TEXT,
        PRIMARY KEY (phieu_id, thu_tu)
      )
    `),
    // 25/11/2026: tra đơn giá chứng từ theo mã (khoGiaSql) — thiếu chỉ mục này báo cáo đọc ~23 triệu dòng, D1 quá tải (INTERNAL_ERROR).
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_pnd_ma ON kho_phieu_nhap_dong (ma)"),
    // Mã dán tay ở "Dán dữ liệu" của tab Phiếu nhập (31/10/2026): tên / COLOR / CODE COLOR / DVT / QUI CÁCH / khổ / NCU theo
    // mã — thêm vào danh mục in tem (nguồn TAY, chỉ mã chưa có ở tồn kho / VTM / MB52), dán lại mã đó thì tự điền.
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_ma_tay (
        ma TEXT PRIMARY KEY,
        ten TEXT,
        dvt TEXT,
        mau TEXT,
        pantone TEXT,
        qui_cach TEXT,
        kho TEXT,
        ncc_ma TEXT,
        ncc_ten TEXT,
        tim TEXT,
        updated_by_name TEXT,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_nhap_mau (
        sig TEXT PRIMARY KEY,
        map_json TEXT NOT NULL,
        ncc_ten TEXT,
        updated_by_name TEXT,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    // Nhóm quản trị của web đã mở web kho / app kho (30/10/2026) — người nhận "quản lý kho" của thông báo theo vai trò.
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_quan_tri (
        emp_code TEXT PRIMARY KEY,
        ten TEXT,
        last_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    // Lịch sử sửa SỐ LƯỢNG từng tem ở "File nhập" (31/10/2026): da_nhap = 1 khi tem đã nhập kho (tồn kho đổi theo).
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_tem_sua (
        id TEXT PRIMARY KEY,
        tem_id TEXT NOT NULL,
        cu REAL,
        moi REAL,
        da_nhap INTEGER NOT NULL DEFAULT 0,
        emp_code TEXT,
        emp_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_tem_sua ON kho_tem_sua (tem_id, created_at)"),
    // Lịch sử sửa chứng từ (31/10/2026): mỗi lần bấm Lưu 1 dòng — ai, lúc nào, sửa gì (noi_dung nhiều dòng), số tem cần in lại.
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_phieu_nhap_sua (
        id TEXT PRIMARY KEY,
        phieu_id TEXT NOT NULL,
        emp_code TEXT,
        emp_name TEXT,
        noi_dung TEXT,
        so_tem_in_lai INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_pn_sua ON kho_phieu_nhap_sua (phieu_id, created_at)"),
    // Giá từng mã (5/11/2026, báo cáo theo tiền — chỉ nhóm quản trị xem): nạp từ cột GIÁ file MB52 (đồng / ĐVT MB52), ngay_file =
    // ngày của file. Cài đặt kho dạng khoá → giá trị: ty_gia_usd (tính tiền dòng chứng từ ghi USD của mã chưa có trong MB52).
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_gia (
        ma TEXT PRIMARY KEY,
        gia REAL NOT NULL,
        dvt TEXT,
        nguon TEXT,
        ngay_file TEXT,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    // Nhập xuất SAP (5/11/2026, file MB51 sheet NHAP mã 101 / XUAT mã 201 kho gửi, mình nạp): chỉ để báo cáo — không cộng trừ tồn
    // tem. id = số chứng từ + dòng (nạp lại file không trùng); sl / dvt đã quy yard → mét; sl_goc / dvt_goc như file; tien = Amount in LC.
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_sap_gd (
        id TEXT PRIMARY KEY,
        loai TEXT NOT NULL,
        mvt TEXT,
        ma TEXT NOT NULL,
        ten TEXT,
        ngay TEXT NOT NULL,
        sl REAL NOT NULL,
        dvt TEXT,
        sl_goc REAL,
        dvt_goc TEXT,
        tien REAL,
        so_ct TEXT,
        dong_ct TEXT,
        file TEXT,
        nap_luc TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_sap_gd_ngay ON kho_sap_gd (ngay)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_sap_gd_ma ON kho_sap_gd (ma, ngay)"),
    // Báo thiếu lên nhóm Zalo (5/11/2026): tin đã gửi (nhật ký), dấu đã báo (chống lặp: khoa → số thiếu), dòng nhập thiếu chờ 10 phút,
    // nhóm bot đã thấy (nút Tìm nhóm ở Cài đặt).
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS kho_zalo_tin (id TEXT PRIMARY KEY, loai TEXT NOT NULL, nhom TEXT, noi_dung TEXT, ok INTEGER NOT NULL DEFAULT 0, loi TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    ),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_zalo_tin ON kho_zalo_tin (created_at)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS kho_zalo_da_bao (khoa TEXT PRIMARY KEY, gia_tri TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS kho_zalo_cho (khoa TEXT PRIMARY KEY, phieu_id TEXT NOT NULL, thu_tu INTEGER NOT NULL, ma TEXT, sl REAL, thuc REAL, thieu REAL,
        dv TEXT, nguoi TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`
    ),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS kho_zalo_nhom (chat_id TEXT PRIMARY KEY, ten TEXT, tin_cuoi TEXT, nguoi TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"),
    // Hỏi bot (13/11/2026): câu hỏi tag bot trong nhóm + câu trả lời (id = message_id của Zalo).
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS kho_zalo_hoi (id TEXT PRIMARY KEY, nhom TEXT, nguoi_id TEXT, nguoi TEXT, cau_hoi TEXT, lenh TEXT, ai INTEGER NOT NULL DEFAULT 0,
        tra_loi TEXT, loi TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`
    ),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_zalo_hoi_nguoi ON kho_zalo_hoi (nguoi_id, created_at)"),
    // Nhật ký mọi lần Zalo gọi webhook (14/11/2026), giữ 100 dòng cuối — để biết tin tag bị bỏ ở bước nào.
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS kho_zalo_hook (id INTEGER PRIMARY KEY AUTOINCREMENT, hop_le INTEGER NOT NULL DEFAULT 0, tom_tat TEXT, ket_qua TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    ),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kho_cai_dat (
        khoa TEXT PRIMARY KEY,
        gia_tri TEXT,
        updated_by TEXT,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `),
  ]);
  // 30/10/2026: lượt xuất ghi phiếu xuất, nơi nhận và cảnh báo (vượt định mức / mã không thuộc phiếu).
  const gdCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_giao_dich)").all()).results || []).map((c) => c.name));
  for (const name of ["phieu_xuat_id", "noi_nhan", "canh_bao"]) {
    if (!gdCols.has(name)) await env.DB.prepare(`ALTER TABLE kho_giao_dich ADD COLUMN ${name} TEXT`).run().catch(() => {});
  }
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_gd_px ON kho_giao_dich (phieu_xuat_id)").run();
  // 30/10/2026: người duyệt phiếu (để báo khi kho xuất), máy đăng ký thông báo là app điện thoại hay web máy tính (nguon WEB
  // + base = đường dẫn web kho người đó dùng) — bấm thông báo trên máy tính mở đúng mục trên web.
  const pxCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_phieu_xuat)").all()).results || []).map((c) => c.name));
  if (!pxCols.has("duyet_by_emp")) await env.DB.prepare("ALTER TABLE kho_phieu_xuat ADD COLUMN duyet_by_emp TEXT").run().catch(() => {});
  // 4/11/2026: Yêu cầu xuất (loai YC — tải file TEMPLATE / dán dữ liệu ở link /chung-tu hoặc mục Phiếu xuất, duyệt ở link
  // /duyet-xuat hoặc mục Duyệt yêu cầu xuất): đơn vị nhận, lý do xuất, Số XK SAP (điền sau), work center, file gốc, trả lại
  // kèm lý do. Phiếu theo SO: loai NULL / SO. Dòng phiếu có ghi chú (thay mã); kho_phieu_xuat_ct giữ từng dòng file gốc.
  for (const name of ["loai", "don_vi_nhan", "ly_do", "xuat_tai_kho", "so_xk_sap", "work_center", "file_name", "tra_lai_ly_do", "tra_lai_by_name", "tra_lai_at", "gop_vao_id", "file_id", "sua_sau_duyet_by_name", "sua_sau_duyet_at"]) {
    if (!pxCols.has(name)) await env.DB.prepare(`ALTER TABLE kho_phieu_xuat ADD COLUMN ${name} TEXT`).run().catch(() => {});
  }
  // 03/12/2026: thứ tự ưu tiên (1 = duyệt trước) + ngày xuất dự kiến của yêu cầu chờ duyệt — tab Thứ tự ưu tiên ở /duyet-xuat.
  if (!pxCols.has("uu_tien")) await env.DB.prepare("ALTER TABLE kho_phieu_xuat ADD COLUMN uu_tien INTEGER").run().catch(() => {});
  for (const name of ["ngay_xuat", "uu_tien_by_name", "uu_tien_at"]) {
    if (!pxCols.has(name)) await env.DB.prepare(`ALTER TABLE kho_phieu_xuat ADD COLUMN ${name} TEXT`).run().catch(() => {});
  }
  // 03/12/2026: số lượng từng mã chia theo NGÀY NHẬP (ngày nhập kho thật của tem, tồn đầu kỳ = ngày in tem), lưu lúc duyệt —
  // phiếu in mỗi ngày 1 dòng, app kho trừ đúng tem của ngày đó. ngay_nhap '' = phần thiếu (tồn không đủ).
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS kho_phieu_xuat_ngay (
      phieu_id TEXT NOT NULL, ma TEXT NOT NULL, ngay_nhap TEXT NOT NULL, sl REAL NOT NULL, PRIMARY KEY (phieu_id, ma, ngay_nhap)
    )`
  ).run();
  const pxdCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_phieu_xuat_dong)").all()).results || []).map((c) => c.name));
  if (!pxdCols.has("ghi_chu")) await env.DB.prepare("ALTER TABLE kho_phieu_xuat_dong ADD COLUMN ghi_chu TEXT").run().catch(() => {});
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS kho_phieu_xuat_ct (
      phieu_id TEXT NOT NULL, stt INTEGER NOT NULL, ma TEXT NOT NULL, ma_goc TEXT, sl REAL, dvt TEXT, text TEXT, sn TEXT, mua TEXT,
      mau_so TEXT, project TEXT, color TEXT, nguoi_de_nghi TEXT, grid TEXT, PRIMARY KEY (phieu_id, stt)
    )`
  ).run();
  // 31/10/2026: phiếu nhập dán tay (nguon DAN) — dòng có qui cách, COLOR / CODE COLOR riêng, NCU theo từng mã.
  const pnCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_phieu_nhap)").all()).results || []).map((c) => c.name));
  if (!pnCols.has("nguon")) await env.DB.prepare("ALTER TABLE kho_phieu_nhap ADD COLUMN nguon TEXT").run().catch(() => {});
  // ngay_tem (31/10/2026): ngày in trên tem đổi riêng ở mục Phiếu nhập; NULL = theo ngày chứng từ (invoice giữ nguyên ngày).
  if (!pnCols.has("ngay_tem")) await env.DB.prepare("ALTER TABLE kho_phieu_nhap ADD COLUMN ngay_tem TEXT").run().catch(() => {});
  // 6/11/2026: file gốc người dùng tải lên (chứng từ NCU, file TEMPLATE yêu cầu xuất) lưu R2 ở kho/file/<id>/ — goc (file),
  // bang.json (sheet đã đọc, để vẽ ảnh), trang.png (trang PDF trình duyệt vẽ sẵn). Phiếu ghi file_id. Ảnh đã gửi nhóm Zalo
  // (kho/zalo/<id>.png) ghi kho_zalo_anh để xoá sau 30 ngày.
  if (!pnCols.has("file_id")) await env.DB.prepare("ALTER TABLE kho_phieu_nhap ADD COLUMN file_id TEXT").run().catch(() => {});
  // 7/11/2026: danh mục NCU nạp từ file NGUỒN NCU — tên đầy đủ (dò NCU trên chứng từ), người phụ trách, nhóm (FAYU: các NCU con
  // cùng mã 41000163). nguon = 'NGUON' thì file VTM / tồn kho không ghi đè tên.
  const nccCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_ncc)").all()).results || []).map((c) => c.name));
  for (const name of ["ten_day_du", "phu_trach", "nhom"]) {
    if (!nccCols.has(name)) await env.DB.prepare(`ALTER TABLE kho_ncc ADD COLUMN ${name} TEXT`).run().catch(() => {});
  }
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS kho_file (id TEXT PRIMARY KEY, loai TEXT NOT NULL, ten TEXT, mime TEXT, kich_thuoc INTEGER, kieu TEXT, co_bang INTEGER NOT NULL DEFAULT 0,
      co_trang INTEGER NOT NULL DEFAULT 0, created_by_emp TEXT, created_by_name TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`
  ).run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS kho_zalo_anh (id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  // Link trong tin Zalo (9/11/2026): mã 10 ký tự → trang nhỏ có nút — loai PN (dich = id phiếu nhập: Mở chứng từ + Tải file gốc)
  // | YC (dich = id yêu cầu xuất: Mở yêu cầu + Tải file TEMPLATE); files = JSON các kho_file.id tải được qua trang; hết hạn 7 ngày.
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS kho_zalo_link (id TEXT PRIMARY KEY, loai TEXT NOT NULL, dich TEXT NOT NULL, files TEXT, het_han TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
  ).run();
  // Báo thiếu từ màn Nhập theo invoice (9/11/2026): mỗi dòng chứng từ 1 bản ghi — số kho đếm từng ô (so_json: { temId | m:<dòng>:<cây>:
  // số }), đơn vị đã chọn, ghi chú, người + lúc báo. Kho mở lại thì số điền sẵn.
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS kho_pn_bao_thieu (phieu_id TEXT NOT NULL, thu_tu INTEGER NOT NULL, so_json TEXT, dvt TEXT, sl REAL, thuc REAL, thieu REAL, dv TEXT,
      ghi_chu TEXT, emp TEXT, nguoi TEXT, luc TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (phieu_id, thu_tu))`
  ).run();
  const zlCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_zalo_link)").all()).results || []).map((c) => c.name));
  if (!zlCols.has("files")) await env.DB.prepare("ALTER TABLE kho_zalo_link ADD COLUMN files TEXT").run().catch(() => {});
  // Tiến độ VTM (6/11/2026): file VTM hằng tuần (THÔNG TIN VTM W45-L1…) tải ở link /chung-tu — mỗi dòng 1 SO × 1 vật tư (mã SAP
  // hoặc "Chưa có mã"), tình trạng theo cột ETA VT (tt: OK / DANG_VE + eta_ngay / CTT / CXL / CHUA) và 4 cột bộ phận. Tải file mới:
  // SO có trong file thay hết dòng cũ của SO đó, SO khác giữ nguyên. kho_vtm_td_file: nhật ký các lần tải.
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS kho_vtm_td (so TEXT NOT NULL, stt INTEGER, ma TEXT NOT NULL DEFAULT '', ma_goc TEXT, project TEXT, color_giay TEXT, mau_so TEXT,
      ss TEXT, etd TEXT, sample TEXT, classify TEXT, ncc_ma TEXT, ncc_ten TEXT, user_pt TEXT, nguon_ncu TEXT, chi_tiet TEXT, mo_ta TEXT, mau TEXT,
      pantone TEXT, dvt TEXT, dm REAL, reservation TEXT, mu_tc TEXT, gc TEXT, plm TEXT, sockbed TEXT, eta TEXT, tt TEXT, eta_ngay TEXT, ghi_chu TEXT,
      file_name TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`
  ).run();
  await env.DB.batch([
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_vtm_td_so ON kho_vtm_td (so)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_vtm_td_ma ON kho_vtm_td (ma)"),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS kho_vtm_td_file (id TEXT PRIMARY KEY, file_name TEXT, eta_cot TEXT, so_so INTEGER, so_dong INTEGER, created_by_emp TEXT,
        created_by_name TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`
    ),
  ]);
  // Đánh giá nhà cung ứng (19/11/2026, đã xác nhận tạo bảng): kho_ncc_eta = lịch sử ETA từng SO × mã × NCU qua các lần tải file VTM
  // (ETA đầu tiên, ETA mới nhất, số lần dời, lúc file ghi OK); kho_ncc_cl = dòng chứng từ bị đánh giá chất lượng Không đạt (không
  // có dòng = Đạt).
  await env.DB.batch([
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS kho_ncc_eta (so TEXT NOT NULL, ma TEXT NOT NULL, ncc_ma TEXT NOT NULL DEFAULT '', ncc_ten TEXT, mo_ta TEXT, mau TEXT,
        dvt TEXT, sl REAL, etd TEXT, eta_dau TEXT NOT NULL, eta_cuoi TEXT NOT NULL, so_lan_doi INTEGER NOT NULL DEFAULT 0, ok_at TEXT,
        lan_dau_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, cap_nhat_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (so, ma, ncc_ma))`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS kho_ncc_cl (phieu_id TEXT NOT NULL, thu_tu INTEGER NOT NULL, ket_qua TEXT NOT NULL, ghi_chu TEXT, emp TEXT, nguoi TEXT,
        luc TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (phieu_id, thu_tu))`
    ),
  ]);
  // Mốc đầu: các dòng đang về có ETA trong file VTM hiện tại (chỉ chạy khi bảng còn trống).
  await env.DB.prepare(
    `INSERT OR IGNORE INTO kho_ncc_eta (so, ma, ncc_ma, ncc_ten, mo_ta, mau, dvt, sl, etd, eta_dau, eta_cuoi)
     SELECT so, ma, COALESCE(ncc_ma, ''), MAX(ncc_ten), MAX(mo_ta), MAX(mau), MAX(dvt), SUM(dm), MIN(etd), MIN(eta_ngay), MIN(eta_ngay) FROM kho_vtm_td
     WHERE tt = 'DANG_VE' AND ma != '' AND eta_ngay IS NOT NULL AND NOT EXISTS (SELECT 1 FROM kho_ncc_eta) GROUP BY so, ma, COALESCE(ncc_ma, '')`
  ).run();
  const ztCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_zalo_tin)").all()).results || []).map((c) => c.name));
  if (!ztCols.has("anh")) await env.DB.prepare("ALTER TABLE kho_zalo_tin ADD COLUMN anh TEXT").run().catch(() => {});
  const pndCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_phieu_nhap_dong)").all()).results || []).map((c) => c.name));
  // size (7/11/2026): cột Size của chứng từ (cùng mã nhiều size, mỗi size 1 dòng).
  // nhan_thieu_* (9/11/2026): xác nhận nhận thiếu — số thực nhận (đơn vị trên file), ghi chú, người, lúc.
  for (const name of ["qui_cach", "color", "code_color", "ncc_ma", "ncc_ten", "size", "nhan_thieu_ghi_chu", "nhan_thieu_emp", "nhan_thieu_by", "nhan_thieu_at"]) {
    if (!pndCols.has(name)) await env.DB.prepare(`ALTER TABLE kho_phieu_nhap_dong ADD COLUMN ${name} TEXT`).run().catch(() => {});
  }
  if (!pndCols.has("nhan_thieu_sl")) await env.DB.prepare("ALTER TABLE kho_phieu_nhap_dong ADD COLUMN nhan_thieu_sl REAL").run().catch(() => {});
  const pushCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_push)").all()).results || []).map((c) => c.name));
  for (const name of ["nguon", "base"]) {
    if (!pushCols.has(name)) await env.DB.prepare(`ALTER TABLE kho_push ADD COLUMN ${name} TEXT`).run().catch(() => {});
  }
  // Cột thêm sau (25/10/2026): mã NCU, màu, dòng danh mục đã dùng để in (V:<id dòng VTM> | M:<mã SAP>); 27/10/2026: ghi chú
  // vị trí (ghi_chu_vt) ở tem + danh mục tồn kho. Bảng có từ trước thì thêm cột; 2 máy chủ cùng thêm 1 lúc thì lệnh sau báo
  // trùng cột — bỏ qua.
  const cols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_tem)").all()).results || []).map((c) => c.name));
  // can_in_lai (31/10/2026): lúc chứng từ được sửa làm đổi mã SAP / tên / màu / ngày in trên tem → web kho nhắc in lại.
  // chua_in (31/10/2026): tem tạo lúc nhập số thực tế cho dòng chưa in tem (app / web) — đã nhập kho, chờ bên kho in.
  for (const name of ["ncc_ma", "mau", "nguon_key", "ghi_chu_vt", "phieu_nhap_id", "can_in_lai", "chua_in"]) {
    if (!cols.has(name)) await env.DB.prepare(`ALTER TABLE kho_tem ADD COLUMN ${name} TEXT`).run().catch(() => {});
  }
  // 31/10/2026: tem tạo từ phiếu nhập (chứng từ NCU) — phiếu + số thứ tự dòng chứng từ.
  if (!cols.has("phieu_nhap_dong")) await env.DB.prepare("ALTER TABLE kho_tem ADD COLUMN phieu_nhap_dong INTEGER").run().catch(() => {});
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_tem_pn ON kho_tem (phieu_nhap_id)").run();
  const tkCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_ton_kho)").all()).results || []).map((c) => c.name));
  if (!tkCols.has("ghi_chu_vt")) await env.DB.prepare("ALTER TABLE kho_ton_kho ADD COLUMN ghi_chu_vt TEXT").run().catch(() => {});
  // 28/10/2026: số tầng / số ô đã khai của kệ (NULL = chưa khai — hàng nút chọn theo số lớn nhất đang ghi trên tem).
  const vtCols = new Set(((await env.DB.prepare("PRAGMA table_info(kho_vi_tri)").all()).results || []).map((c) => c.name));
  for (const name of ["so_tang", "so_o"]) {
    if (!vtCols.has(name)) await env.DB.prepare(`ALTER TABLE kho_vi_tri ADD COLUMN ${name} INTEGER`).run().catch(() => {});
  }
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_kho_tem_nguon ON kho_tem (nguon_key)").run();
  await khoSyncViTri(env);
  __khoSchemaReady = true;
}

// Tên vị trí chuẩn hoá: gộp khoảng trắng; khoá so trùng không phân biệt hoa thường ("kệ a-01" = "Kệ A-01").
const khoViTriName = (v) => String(v == null ? "" : v).normalize("NFC").trim().replace(/\s+/g, " ").slice(0, 80);
const khoViTriKey = (v) => khoViTriName(v).toLowerCase();
// Kệ chính (26/10/2026): tem ghi đủ chỗ để — "K7 T3 Ô1" (kệ bắt buộc, tầng / ô có thể có, không theo cấp) hoặc 2 kệ
// "K5, K6" — nhưng danh mục vị trí chỉ có kệ chính (K7, K5). Xem / kiểm kê / cất vào K7 là gồm mọi tầng, ô của K7.
// Tên không có tầng / ô (VD "Kệ A-01", "KỆ TAM LUẬT") thì chính nó là kệ.
function khoKeChinh(v) {
  const s = khoViTriName(v);
  const m = s.match(/^(.+?)(?:, .*| [TÔ]\d.*)$/);
  return m ? m[1] : s;
}
const khoThuocKe = (viTri, ke) => {
  const s = khoViTriName(viTri);
  return !!ke && (s === ke || (s.startsWith(ke) && /^(?: [TÔ]\d|, )/.test(s.slice(ke.length))));
};
// Điều kiện SQL "cột vị trí thuộc kệ" — giống khoThuocKe. ke = "?" thì bind tên kệ 5 lần (khoTrongKeBinds).
const khoTrongKeSql = (col, ke = "?") =>
  `(${col} = ${ke} OR (substr(${col}, 1, length(${ke})) = ${ke} AND (substr(${col}, length(${ke}) + 1) GLOB ' [TÔ][0-9]*' OR substr(${col}, length(${ke}) + 1) GLOB ', *')))`;
const khoTrongKeBinds = (ke) => [ke, ke, ke, ke, ke];
// Tách chỗ để "K7 T3 Ô1" → { ke: "K7", tang: 3, o: 1 } (tầng / ô không có = null; "K5, K6" chỉ xét kệ đầu).
function khoTachViTri(v) {
  const s = khoViTriName(v);
  const ke = khoKeChinh(s);
  const rest = s.slice(ke.length).split(", ")[0];
  const t = rest.match(/ T(\d+)/);
  const o = rest.match(/ Ô(\d+)/);
  return { ke, tang: t ? Number(t[1]) : null, o: o ? Number(o[1]) : null };
}
// Lọc theo tầng / ô trong 1 kệ (11/11/2026, tab In tem): phần chỗ để sau tên kệ (tới dấu phẩy đầu) dạng " T1 Ô2 ".
// tang / o: số 1–99, 0 = "chưa ghi tầng / ô", null = không lọc. col = cột vị trí (đã lọc đúng kệ `ke`).
const khoSoLocTangO = (v) => (v === "0" ? 0 : khoSoTangO(v));
function khoTangOWhere(col, ke, tang, o) {
  const where = [];
  const binds = [];
  if (!ke || ke === "-") return { where, binds };
  const n = ke.length + 1;
  const seg = `(' ' || CASE WHEN instr(substr(${col}, ${n}), ',') > 0 THEN substr(${col}, ${n}, instr(substr(${col}, ${n}), ',') - 1) ELSE substr(${col}, ${n}) END || ' ')`;
  for (const [so, chu] of [
    [tang, "T"],
    [o, "Ô"],
  ]) {
    if (so === 0) where.push(`NOT ${seg} GLOB '* ${chu}[0-9]*'`);
    else if (so) {
      where.push(`${seg} GLOB ?`);
      binds.push(`* ${chu}${so} *`);
    }
  }
  return { where, binds };
}
const khoGhepViTri = (ke, tang, o) => [ke, tang ? `T${tang}` : "", o ? `Ô${o}` : ""].filter(Boolean).join(" ");
// Số tầng / ô gửi lên: số nguyên 1–99, còn lại = không chọn.
const khoSoTangO = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 99 ? n : null;
};
// Chỗ để mới khi cất / chuyển / kiểm kê tem vào kệ `ke` với tầng / ô đã chọn (null = không chọn), 28/10/2026.
// Tem từ kệ khác → đúng kệ + tầng / ô đã chọn. Tem đang ở trong kệ này: phần không chọn giữ theo chỗ cũ (đổi tầng mà không
// chọn ô thì bỏ ô cũ — ô nằm trong tầng); không có gì khác chỗ cũ → null (đã ở đó, bỏ qua).
function khoChoMoi(cur, ke, tang, o) {
  if (!cur || !khoThuocKe(cur, ke)) return khoGhepViTri(ke, tang, o);
  const c = khoTachViTri(cur);
  const t = tang != null ? tang : c.tang;
  const oo = o != null ? o : t === c.tang ? c.o : null;
  if (t === c.tang && oo === c.o) return null;
  return khoGhepViTri(ke, t, oo);
}
// Giờ VN dạng "14:32 28/10" cho thông báo.
function khoGioVn(d = new Date()) {
  const v = new Date(d.getTime() + 7 * 3600e3);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(v.getUTCHours())}:${p(v.getUTCMinutes())} ${p(v.getUTCDate())}/${p(v.getUTCMonth() + 1)}`;
}
// Băm ngắn (FNV-1a 32 bit) cho id dòng danh mục tồn kho.
function khoHash8(s) {
  let h = 0x811c9dc5;
  for (const ch of String(s)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).toUpperCase().padStart(8, "0");
}

// Trả về dòng danh mục của 1 tên vị trí, tạo mới nếu chưa có (vị trí lạ trong Excel / thủ kho thêm nhanh). Vừa tạo thì
// dòng trả về có `_moi: true` (để báo "thêm kệ").
async function khoEnsureViTri(env, name, user, soTang = null, soO = null) {
  const ten = khoViTriName(name);
  if (!ten) return null;
  const key = khoViTriKey(ten);
  const found = await env.DB.prepare("SELECT * FROM kho_vi_tri WHERE ten_key = ?").bind(key).first();
  if (found) return found;
  const r = await env.DB.prepare("INSERT OR IGNORE INTO kho_vi_tri (id, ten, ten_key, created_by_emp, created_by_name, so_tang, so_o) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(khoNewTemId(), ten, key, (user && user.empCode) || null, (user && (user.name || user.empCode)) || null, soTang, soO)
    .run();
  const row = await env.DB.prepare("SELECT * FROM kho_vi_tri WHERE ten_key = ?").bind(key).first();
  return row && r.meta && r.meta.changes ? { ...row, _moi: true } : row;
}

// Số tầng / ô lớn nhất đang ghi trên tem, theo kệ (khoá = khoViTriKey(kệ)) — kệ chưa khai số tầng / ô thì hàng nút chọn
// hiện từ 1 tới số này. ten = chỉ xét 1 kệ.
async function khoTangODung(env, ten = null) {
  const { results } = ten
    ? await env.DB.prepare(`SELECT DISTINCT vi_tri FROM kho_tem WHERE ${khoTrongKeSql("vi_tri")}`).bind(...khoTrongKeBinds(ten)).all()
    : await env.DB.prepare("SELECT DISTINCT vi_tri FROM kho_tem WHERE vi_tri GLOB '* [TÔ][0-9]*'").all();
  const map = new Map();
  for (const r of results || []) {
    const p = khoTachViTri(r.vi_tri);
    const k = khoViTriKey(p.ke);
    const m = map.get(k) || { tang: 0, o: 0 };
    map.set(k, { tang: Math.max(m.tang, p.tang || 0), o: Math.max(m.o, p.o || 0) });
  }
  return map;
}
// Tem sắp ghi vào tầng / ô lớn hơn số kệ đang có (số đã khai, hoặc số lớn nhất đang ghi trên tem) = kệ có thêm tầng / ô
// (nút "+" lúc chọn). Kệ đã khai thì nâng số khai. Trả về câu báo ("K3 có thêm T6, Ô7") hoặc null. Gọi TRƯỚC khi ghi tem.
async function khoTangOMoi(env, keRow, tang, o) {
  if (!keRow || (!tang && !o)) return null;
  const dung = (await khoTangODung(env, keRow.ten)).get(khoViTriKey(keRow.ten)) || { tang: 0, o: 0 };
  const tMax = Math.max(Number(keRow.so_tang || 0), dung.tang);
  const oMax = Math.max(Number(keRow.so_o || 0), dung.o);
  const them = [];
  const sets = [];
  const binds = [];
  if (tang && tang > tMax) {
    them.push(`T${tang}`);
    if (keRow.so_tang != null) {
      sets.push("so_tang = ?");
      binds.push(tang);
    }
  }
  if (o && o > oMax) {
    them.push(`Ô${o}`);
    if (keRow.so_o != null) {
      sets.push("so_o = ?");
      binds.push(o);
    }
  }
  if (sets.length) await env.DB.prepare(`UPDATE kho_vi_tri SET ${sets.join(", ")} WHERE id = ?`).bind(...binds, keRow.id).run();
  return them.length ? `${keRow.ten} có thêm ${them.join(", ")}` : null;
}
// NCU đang có của các mã SAP (danh mục tồn kho trước, rồi tới tem) → Map mã → { ten, ma }. Dùng để tem mới / dòng trống NCU
// lấy NCU của chính mã đó (28/10/2026 — tem nào cũng phải có NCU).
async function khoNcuTheoMa(env, mas) {
  const map = new Map();
  for (let i = 0; i < mas.length; i += 500) {
    const part = JSON.stringify(mas.slice(i, i + 500));
    const [a, b, g, c] = await Promise.all([
      env.DB.prepare(
        "SELECT ma, ncc_ten, ncc_ma FROM kho_ton_kho WHERE ma IN (SELECT value FROM json_each(?)) AND (TRIM(COALESCE(ncc_ten,'')) != '' OR TRIM(COALESCE(ncc_ma,'')) != '')"
      ).bind(part).all(),
      env.DB.prepare(
        "SELECT label_code AS ma, nha_cung_cap AS ncc_ten, ncc_ma FROM kho_tem WHERE label_code IN (SELECT value FROM json_each(?)) AND (TRIM(COALESCE(nha_cung_cap,'')) != '' OR TRIM(COALESCE(ncc_ma,'')) != '')"
      ).bind(part).all(),
      // NCU gốc ở dòng chứng từ (7/11/2026, dòng mới nhất trước).
      env.DB.prepare(
        `SELECT d.ma, d.ncc_ten, d.ncc_ma FROM kho_phieu_nhap_dong d JOIN kho_phieu_nhap p ON p.id = d.phieu_id
         WHERE d.ma IN (SELECT value FROM json_each(?)) AND TRIM(COALESCE(d.ncc_ten,'')) != '' AND COALESCE(p.nguon, '') != 'DAN' ORDER BY p.created_at DESC`
      ).bind(part).all(),
      // Mã dán tay (31/10/2026) — sau tồn kho và tem.
      env.DB.prepare(
        "SELECT ma, ncc_ten, ncc_ma FROM kho_ma_tay WHERE ma IN (SELECT value FROM json_each(?)) AND (TRIM(COALESCE(ncc_ten,'')) != '' OR TRIM(COALESCE(ncc_ma,'')) != '')"
      ).bind(part).all(),
    ]);
    // NCU gốc ghi trên chứng từ (mới nhất) đứng trước tồn kho / tem — NCU thật của mã khi mua qua NCU trung gian (FAYU).
    for (const r of [...(g.results || []), ...(a.results || []), ...(b.results || []), ...(c.results || [])]) if (!map.has(r.ma)) map.set(r.ma, { ten: r.ncc_ten || "", ma: r.ncc_ma || "" });
  }
  return map;
}
// Chỗ đích khi cất / chuyển tem: kệ theo mã (viTriId) hoặc theo tên (viTri — tên mới thì thêm vào danh mục; tên ghi kèm
// tầng / ô thì tách ra) + tầng / ô đã chọn (tang, o). bao = câu báo nếu vừa thêm kệ.
async function khoDichChuyen(env, user, body) {
  const p = body.viTriId ? null : khoTachViTri(body.viTri);
  const target = body.viTriId
    ? await env.DB.prepare("SELECT * FROM kho_vi_tri WHERE id = ?").bind(String(body.viTriId).toUpperCase()).first()
    : p.ke
      ? await khoEnsureViTri(env, p.ke, user)
      : null;
  if (!target) return null;
  const tang = khoSoTangO(body.tang) ?? (p && p.tang);
  const o = khoSoTangO(body.o) ?? (p && p.o);
  return { target, tang: tang || null, o: o || null, bao: target._moi ? `Thêm kệ ${target.ten}` : null };
}
// Thay đổi kệ (28/10/2026 — thêm / đổi tên / xoá kệ, thêm / bớt tầng, ô): ghi nhật ký (chuông web, ai cũng thấy) + thông
// báo app cho mọi người dùng app kho và nhóm quản trị đã bật thông báo, trừ người vừa làm. 1 lần lưu = 1 thông báo.
function khoKeThayDoi(env, ctx, user, viTriId, tieuDe) {
  if (!tieuDe) return;
  const empName = (user && (user.name || user.empCode)) || "";
  const empCode = (user && user.empCode) || null;
  return khoNotifyBg(ctx, async () => {
    await env.DB.prepare("INSERT INTO kho_ke_nhat_ky (id, vi_tri_id, tieu_de, emp_code, emp_name) VALUES (?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), viTriId || null, tieuDe, empCode, empName)
      .run();
    const [a, b] = await Promise.all([
      env.DB.prepare("SELECT emp_code FROM kho_quyen").all(),
      env.DB.prepare("SELECT DISTINCT emp_code FROM kho_push WHERE la_quan_tri = 1").all(),
    ]);
    const ds = [...(a.results || []), ...(b.results || [])].map((r) => r.emp_code).filter((e) => e && e !== empCode);
    await khoNotify(env, ds, { loai: "ke", tieuDe, noiDung: `${empName}, ${khoGioVn()}`, link: viTriId ? `/kho?k=${viTriId}` : "/kho?v=ton-kho&theo=ke" });
  });
}

// Vị trí đang ghi trên tem còn dùng (còn tồn / chờ nhập) mà chưa có trong danh mục → thêm vào; tên viết khác hoa
// thường so với danh mục → sửa tem theo tên chuẩn. Chạy 1 lần mỗi lần worker khởi động (dữ liệu trước khi có danh mục).
async function khoSyncViTri(env) {
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT vi_tri FROM kho_tem WHERE vi_tri IS NOT NULL AND vi_tri != '' AND (ton > 0 OR nhap_total = 0)
       AND vi_tri NOT IN (SELECT ten FROM kho_vi_tri)`
  ).all();
  if (!(results || []).length) return;
  // Tem ghi "K7 T3 Ô1": chỉ cần kệ chính K7 có trong danh mục; tên kệ viết khác hoa thường → sửa phần kệ, giữ tầng / ô.
  const known = new Map(((await env.DB.prepare("SELECT * FROM kho_vi_tri").all()).results || []).map((v) => [v.ten_key, v]));
  for (const r of results) {
    const ke = khoKeChinh(r.vi_tri);
    const row = known.get(khoViTriKey(ke)) || (await khoEnsureViTri(env, ke, null));
    if (!row) continue;
    known.set(row.ten_key, row);
    const moi = row.ten + khoViTriName(r.vi_tri).slice(ke.length);
    if (moi !== r.vi_tri) {
      await env.DB.prepare("UPDATE kho_tem SET vi_tri = ?, updated_at = CURRENT_TIMESTAMP WHERE vi_tri = ?").bind(moi, r.vi_tri).run();
    }
  }
}

const KHO_VI_TRI_COUNT_SQL = `SELECT v.*, COUNT(t.id) AS total,
    SUM(CASE WHEN t.ton > 0 THEN 1 ELSE 0 END) AS trong_kho,
    SUM(CASE WHEN t.nhap_total = 0 THEN 1 ELSE 0 END) AS cho_nhap
  FROM kho_vi_tri v LEFT JOIN kho_tem t ON ${khoTrongKeSql("t.vi_tri", "v.ten")}`;
// Dòng danh mục tồn kho (file tồn kho / file kiểm kê kệ) đang ghi ở kệ ten (12/11/2026): trang kệ hiện cùng tem — kệ đã
// nạp vị trí theo file kiểm kê nhưng tem chưa in lại / chưa cất thì quét QR kệ vẫn thấy kệ có những mã nào, ở tầng / ô nào.
async function khoTonKhoCuaKe(env, ten) {
  const { results } = await env.DB.prepare(
    `SELECT k.id, k.ma, k.ten, k.dvt, k.so_luong, k.vi_tri, k.mau, k.ncc_ten FROM kho_ton_kho k
     WHERE k.ke = ? OR ${khoTrongKeSql("k.vi_tri")} ORDER BY k.vi_tri, k.ma LIMIT 3000`
  ).bind(ten, ...khoTrongKeBinds(ten)).all();
  return (results || []).map((r) => ({
    id: r.id,
    ma: r.ma || "",
    ten: r.ten || "",
    dvt: r.dvt || "",
    soLuong: r.so_luong == null ? null : Number(r.so_luong),
    viTri: r.vi_tri || r.ke || ten,
    mau: r.mau || "",
    nccTen: r.ncc_ten || "",
  }));
}
// dung = khoTangODung(): số tầng / ô lớn nhất đang ghi trên tem. tangMax / oMax = hàng nút chọn hiện từ 1 tới số này.
function khoViTriRow(r, dung) {
  const d = (dung && dung.get(khoViTriKey(r.ten))) || { tang: 0, o: 0 };
  return {
    id: r.id,
    viTri: r.ten,
    soTang: r.so_tang == null ? null : Number(r.so_tang),
    soO: r.so_o == null ? null : Number(r.so_o),
    tangMax: Math.max(Number(r.so_tang || 0), d.tang),
    oMax: Math.max(Number(r.so_o || 0), d.o),
    total: Number(r.total || 0),
    trongKho: Number(r.trong_kho || 0),
    choNhap: Number(r.cho_nhap || 0),
    createdByName: r.created_by_name || r.created_by_emp || "",
    createdAt: r.created_at,
  };
}

// Mã SAP vật tư: 10 ký tự, VD P12ST1CO75 = P12 | ST (nhóm hàng) | 1CO75 — 5 ký tự cuối có cả chữ lẫn số.
const KHO_MA_SAP_RE = /^[A-Z0-9]{3}[A-Z]{2}[A-Z0-9]{5}$/;
// File tồn kho: lô nhập trước ngày này không nhận (chốt 28/10/2026 — tem 2021–2023 đã xoá khỏi hệ thống); dòng không ghi
// ngày nhập vẫn nhận. Trình duyệt cũng lọc sẵn (NGAY_NHAP_TU ở khoDanhMucExcel.ts).
const KHO_TON_KHO_TU = "2024-01-01";
// Chuỗi tìm kiếm: bỏ dấu, viết hoa, chỉ giữ chữ + số ("SH-9368 HABR" ~ "sh9368habr"); các phần ngăn bằng | để 1 từ khoá
// không khớp vắt qua 2 phần.
const khoTimPart = (v) =>
  String(v == null ? "" : v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "D").toUpperCase().replace(/[^A-Z0-9]/g, "");
const khoTim = (...parts) => parts.map(khoTimPart).filter(Boolean).join("|");
// Khoá NCU: mã số NCU; NCU chưa có mã ("CHƯA CODE") thì theo tên.
const khoNccMa = (v) => (/^\d{4,}$/.test(String(v == null ? "" : v).trim()) ? String(v).trim() : null);
const khoNccKhoa = (ma, ten) => khoNccMa(ma) || `TEN:${khoTimPart(ten)}`;
// Bộ phận theo mã SO (19/11/2026, theo biểu mẫu KD / CN) — cùng quy tắc với boPhanSo (khoApi.ts): SKD…, PO…, NTA…, AKS…, RSH…, ODM… = "KD";
// SKC… (SK khác) = "CN"; "" = không nhận ra. khoBoPhanSoSql: biểu thức SQL tương đương cho cột SO (lọc phía máy chủ).
function khoBoPhanSo(so) {
  const u = String(so || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^(SKD|SOSKD|KD)/.test(u)) return "KD";
  if (/^(SK|SOSK|SSK|KC|KS)/.test(u)) return "CN";
  if (/^(PO|P0|NTA|AKS|RSH|ODM)/.test(u)) return "KD";
  return "";
}
const khoBoPhanSoSql = (c) => {
  const u = `UPPER(REPLACE(REPLACE(REPLACE(TRIM(COALESCE(${c}, '')), ' ', ''), '-', ''), '.', ''))`;
  const co = (ds) => ds.map((p) => `${u} LIKE '${p}%'`).join(" OR ");
  return `(CASE WHEN ${co(["SKD", "SOSKD", "KD"])} THEN 'KD' WHEN ${co(["SK", "SOSK", "SSK", "KC", "KS"])} THEN 'CN' WHEN ${co(["PO", "P0", "NTA", "AKS", "RSH", "ODM"])} THEN 'KD' ELSE '' END)`;
};
// Màu hiện trên tem: cột COLOR, kèm PANTONE khi PANTONE chưa nằm trong COLOR ("Parisian Night, 19-4022TPG").
function khoMauText(mau, pantone) {
  const m = String(mau || "").trim();
  const p = String(pantone || "").trim();
  if (!p || (m && khoTimPart(m).includes(khoTimPart(p)))) return m;
  return m ? `${m}, ${p}` : p;
}
// Danh mục vật tư để in tem (bảng x): tồn kho TemTonKho + VTM + MB52 (2 nguồn sau đã xoá từ 26/10/2026, giữ để tương thích).
const khoVatTuFrom = (where) => `FROM (
           SELECT 'T:' || k.id AS khoa, 'TONKHO' AS nguon, k.ma, k.ten, k.dvt, k.ncc_ma, k.ncc_ten, k.mau, NULL AS pantone, k.ngay_nhap, k.tim,
             k.so_luong, k.vi_tri, k.ke, k.nhom, k.stt, k.ghi_chu_vt
           FROM kho_ton_kho k
           UNION ALL
           SELECT 'V:' || v.id, 'VTM', v.ma, COALESCE(NULLIF(m.ten, ''), v.mo_ta), COALESCE(NULLIF(m.dvt, ''), v.dvt),
             v.ncc_ma, v.ncc_ten, v.mau, v.pantone, v.ngay_nhap, v.tim || '|' || COALESCE(m.tim, ''), NULL, NULL, NULL, m.nhom, NULL, NULL
           FROM kho_vtm v LEFT JOIN kho_mb52 m ON m.ma = v.ma
           UNION ALL
           SELECT 'M:' || c.ma, 'MB52', c.ma, COALESCE(NULLIF(m.ten, ''), i.mo_ta), COALESCE(NULLIF(m.dvt, ''), i.dvt),
             CASE WHEN COALESCE(n.ncc_ten, '') != '' THEN n.ncc_ma ELSE i.ncc_ma END,
             COALESCE(NULLIF(n.ncc_ten, ''), i.ncc_ten),
             CASE WHEN COALESCE(n.mau, '') != '' THEN n.mau ELSE i.mau END,
             CASE WHEN COALESCE(n.mau, '') != '' THEN NULL ELSE i.pantone END,
             NULL,
             COALESCE(m.tim, '') || '|' || COALESCE(i.tim, '') || '|' || COALESCE(n.tim, ''),
             NULL, NULL, NULL, m.nhom, NULL, NULL
           FROM (SELECT ma FROM kho_mb52 UNION SELECT ma FROM kho_vtm_info) c
           LEFT JOIN kho_mb52 m ON m.ma = c.ma LEFT JOIN kho_vtm_info i ON i.ma = c.ma LEFT JOIN kho_vat_tu_nho n ON n.ma = c.ma
           UNION ALL
           SELECT 'N:' || a.ma, 'TAY', a.ma, a.ten, a.dvt, a.ncc_ma, a.ncc_ten, a.mau, a.pantone, NULL, a.tim, NULL, NULL, NULL, substr(a.ma, 4, 2), NULL, NULL
           FROM kho_ma_tay a
           WHERE a.ma NOT IN (SELECT ma FROM kho_ton_kho) AND a.ma NOT IN (SELECT ma FROM kho_vtm) AND a.ma NOT IN (SELECT ma FROM kho_mb52)
             AND a.ma NOT IN (SELECT ma FROM kho_vtm_info)
         ) x ${where.length ? `WHERE ${where.join(" AND ")}` : ""}`;
const KHO_CO_MAU = "(COALESCE(x.mau, '') != '' OR COALESCE(x.pantone, '') != '')";
const KHO_TT_SQL = {
  ngay: "x.ngay_nhap IS NOT NULL",
  nccmau: `x.ngay_nhap IS NULL AND COALESCE(x.ncc_ten, '') != '' AND ${KHO_CO_MAU}`,
  thieu: `x.ngay_nhap IS NULL AND (COALESCE(x.ncc_ten, '') = '' OR NOT ${KHO_CO_MAU})`,
};
const KHO_DA_IN_SQL = "EXISTS (SELECT 1 FROM kho_tem t WHERE t.nguon_key = x.khoa)";
// Điều kiện lọc danh mục theo tham số trang. bo = ô lọc bỏ qua (đếm lựa chọn của chính ô đó: ke, nhom, thang, ncc, tt, daIn);
// coQ = tính cả ô tìm kiếm.
function khoVatTuWhere(searchParams, { bo = "", coQ = true } = {}) {
  const where = [];
  const binds = [];
  if (coQ) {
    const tokens = String(searchParams.get("q") || "").split(/\s+/).map(khoTimPart).filter(Boolean).slice(0, 6);
    for (const t of tokens) {
      where.push("x.tim LIKE ?");
      binds.push(`%${t}%`);
    }
  }
  const thang = /^\d{4}-\d{2}$/.test(searchParams.get("thang") || "") ? searchParams.get("thang") : "";
  if (thang && bo !== "thang") {
    where.push("x.ngay_nhap LIKE ?");
    binds.push(`${thang}-%`);
  }
  // Nhóm vật tư theo đầu mã (5/11/2026, file "ma vat tu": Da, PU, Mesh, Sockbed…).
  const nhom = String(searchParams.get("nhom") || "").toUpperCase();
  if (KHO_NHOM_VT.includes(nhom) && bo !== "nhom") {
    where.push(`${khoNhomVtSql("x.ma")} = ?`);
    binds.push(nhom);
  }
  const nccMa = khoNccMa(searchParams.get("nccMa"));
  const nccTen = khoText(searchParams.get("nccTen"), 120);
  if (bo !== "ncc") {
    if (nccMa) {
      where.push("x.ncc_ma = ?");
      binds.push(nccMa);
    } else if (nccTen) {
      where.push("upper(trim(x.ncc_ten)) = upper(?)");
      binds.push(nccTen);
    }
  }
  const tt = searchParams.get("tt");
  if (KHO_TT_SQL[tt] && bo !== "tt") where.push(KHO_TT_SQL[tt]);
  const daInLoc = searchParams.get("daIn");
  if (bo !== "daIn") {
    if (daInLoc === "chua") where.push(`NOT ${KHO_DA_IN_SQL}`);
    else if (daInLoc === "roi") where.push(KHO_DA_IN_SQL);
  }
  // Lọc theo kệ chính của dòng tồn kho; "-" = dòng tồn kho chưa có vị trí.
  const keLoc = khoViTriName(searchParams.get("ke"));
  if (bo !== "ke") {
    if (keLoc === "-") where.push("x.nguon = 'TONKHO' AND x.ke IS NULL");
    else if (keLoc) {
      where.push("x.ke = ?");
      binds.push(keLoc);
      // Tầng / ô trong kệ đang lọc; đếm lựa chọn ô Tầng bỏ qua tầng, ô Ô bỏ qua ô.
      const to = khoTangOWhere(
        "x.vi_tri",
        keLoc,
        bo === "tang" ? null : khoSoLocTangO(searchParams.get("tang")),
        bo === "o" ? null : khoSoLocTangO(searchParams.get("o"))
      );
      where.push(...to.where);
      binds.push(...to.binds);
    }
  }
  return { where, binds, keLoc };
}
function khoVatTuRow(r, daIn) {
  return {
    khoa: r.khoa,
    nguon: r.nguon,
    ma: r.ma,
    ten: r.ten || "",
    dvt: r.dvt || "",
    nccMa: r.ncc_ma || "",
    nccTen: r.ncc_ten || "",
    mau: khoMauText(r.mau, r.pantone),
    ngayNhap: r.ngay_nhap || "",
    soLuong: r.so_luong == null ? null : khoNum(r.so_luong),
    viTri: r.vi_tri || "",
    ghiChuVt: r.ghi_chu_vt || "",
    nhom: r.nhom || "",
    daIn,
  };
}
function khoDanhMucFileRow(r) {
  return {
    id: r.id,
    loai: r.loai,
    fileName: r.file_name || "",
    soDong: Number(r.so_dong || 0),
    soMoi: Number(r.so_moi || 0),
    createdByName: r.created_by_name || r.created_by_emp || "",
    createdAt: r.created_at,
  };
}
async function khoTemsByIds(env, ids) {
  const map = new Map();
  if (!ids.length) return map;
  const { results } = await env.DB.prepare("SELECT * FROM kho_tem WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).all();
  for (const r of results || []) map.set(r.id, r);
  return map;
}
// Danh sách mã tem trong body (bỏ trùng, bỏ mã sai), tối đa 300 tem mỗi lần.
function khoTemIdList(list) {
  const out = [];
  for (const v of Array.isArray(list) ? list : []) {
    const id = String(v == null ? "" : v).trim().toUpperCase();
    if (KHO_TEM_ID_RE.test(id) && !out.includes(id)) out.push(id);
    if (out.length >= 300) break;
  }
  return out;
}

// ---- Phân quyền app điện thoại ----
// "phieu" (30/10/2026): lập / duyệt phiếu xuất trên web (bộ phận Quản trị vật tư) — không dùng trên app điện thoại.
const KHO_QUYEN = ["nhap", "xuat", "chuyen", "kiemke", "ke", "phieu", "duyet"];
const KHO_QUYEN_TEN = {
  nhap: "Nhập kho",
  xuat: "Xuất kho",
  chuyen: "Cất vào kệ, chuyển vị trí",
  kiemke: "Kiểm kê",
  ke: "Thêm, đổi tên, xoá kệ",
  phieu: "Lập / duyệt phiếu xuất",
  duyet: "Duyệt yêu cầu xuất",
};
// PIN cấp cho người mới khi quản lý để trống ô PIN. Đặt trong cấu hình KHO_PIN_MAC_DINH (không viết trong code); trống = quản lý phải tự gõ PIN.
const khoPinMacDinh = (env) => (/^\d{4,6}$/.test(String(env.KHO_PIN_MAC_DINH || "")) ? String(env.KHO_PIN_MAC_DINH) : "");
// Phiên điện thoại cấp sau khi nhập PIN mang kv = 2 — phiên cũ (trước khi có PIN) phải đăng nhập lại.
const KHO_TOKEN_KV = 2;
const KHO_PIN_SAI_TOI_DA = 5;
const KHO_PIN_KHOA_PHUT = 15;
async function khoHashPin(pin, salt) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${pin}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function khoQuyenList(json) {
  try {
    const a = JSON.parse(json || "[]");
    return KHO_QUYEN.filter((q) => Array.isArray(a) && a.includes(q));
  } catch (e) {
    return [];
  }
}
const khoQuyenRow = (env, empCode) => env.DB.prepare("SELECT * FROM kho_quyen WHERE emp_code = ?").bind(String(empCode || "")).first();
// Dòng danh sách phân quyền kèm chức vụ trong bảng tài khoản (users) — cho ô sửa thông tin ở bảng phân quyền (29/10/2026).
const KHO_QUYEN_SELECT =
  "SELECT q.*, COALESCE(s.vtcv_hien_tai, u.vtcv_hien_tai) AS u_vtcv, COALESCE(s.title, u.title) AS u_title FROM kho_quyen q " +
  "LEFT JOIN users u ON u.emp_code = q.emp_code LEFT JOIN sys_users s ON s.emp_code = q.emp_code";
const khoQuyenRowDu = (env, empCode) => env.DB.prepare(`${KHO_QUYEN_SELECT} WHERE q.emp_code = ?`).bind(String(empCode || "")).first();
// Chức danh lưu khi tài khoản không ghi chức vụ (giống trang Quản trị người dùng) — không hiện ra ô Chức vụ.
const KHO_CHUC_VU_MAC_DINH = "Cán Bộ Công Nhân Viên";
// Phòng ban mặc định của site khác, lẫn vào khi tạo tài khoản qua /api/users để trống phòng ban — không gợi ý.
const KHO_PB_SAI = "";
// Họ tên / phòng ban / chức vụ gửi lên từ bảng phân quyền (tạo tài khoản, sửa thông tin): bỏ khoảng trắng thừa, họ tên chữ
// HOA như danh sách nhân sự; phòng ban / chức vụ gõ khác hoa thường so với cái đã có thì lấy đúng cách viết đã có.
async function khoThongTinNv(env, body) {
  const gon = (v, max) => String(v == null ? "" : v).normalize("NFC").replace(/\s+/g, " ").trim().slice(0, max);
  const ten = gon(body.ten, 120).toUpperCase();
  let phongBan = gon(body.phongBan, 120);
  let chucVu = gon(body.chucVu, 80);
  if (!ten) return { loi: "Nhập họ tên" };
  if (!phongBan) return { loi: "Nhập phòng ban" };
  const [pb, cv] = await Promise.all([
    env.DB.prepare("SELECT DISTINCT department AS v FROM users WHERE TRIM(COALESCE(department, '')) != ''").all(),
    env.DB.prepare("SELECT DISTINCT title AS v FROM users WHERE TRIM(COALESCE(title, '')) != ''").all(),
  ]);
  const khop = (ds, v) => (ds.results || []).map((r) => r.v).find((x) => gon(x, 200).toUpperCase() === v.toUpperCase()) || v;
  phongBan = khop(pb, phongBan);
  if (chucVu) chucVu = khop(cv, chucVu);
  return { ten, phongBan, chucVu };
}
// Quyền trên app điện thoại: có trong danh sách → đúng các ô đã tích; nhóm quản trị của site → đủ quyền; còn lại → null.
function khoQuyenCua(row, user) {
  if (row) return khoQuyenList(row.quyen);
  return user && user.isExecutiveOrAdmin ? [...KHO_QUYEN] : null;
}
function khoQuyenJson(r) {
  return {
    empCode: r.emp_code,
    ten: r.ten || "",
    phongBan: r.phong_ban || "",
    quyen: khoQuyenList(r.quyen),
    pinMacDinh: !!r.pin_mac_dinh,
    khoaDen: r.khoa_den && r.khoa_den > new Date().toISOString() ? r.khoa_den : null,
    updatedByName: r.updated_by_name || "",
    updatedAt: r.updated_at,
    // Có khi đọc qua KHO_QUYEN_SELECT (nối bảng users).
    chucVu: r.u_vtcv || (r.u_title && r.u_title !== KHO_CHUC_VU_MAC_DINH ? r.u_title : "") || "",
  };
}
const khoQuyenText = (list) => (list.length ? list.map((q) => KHO_QUYEN_TEN[q]).join(", ") : "chỉ tra cứu");

// ---- Thông báo app điện thoại ----
// Người nhận theo quyền: người trong danh sách có tích quyền đó + người nhóm quản trị (không có trong danh sách) đã bật
// thông báo trên điện thoại.
async function khoNguoiCoQuyen(env, q) {
  const [a, b] = await Promise.all([
    env.DB.prepare("SELECT emp_code FROM kho_quyen WHERE quyen LIKE ?").bind(`%"${q}"%`).all(),
    env.DB.prepare("SELECT DISTINCT emp_code FROM kho_push WHERE la_quan_tri = 1 AND emp_code NOT IN (SELECT emp_code FROM kho_quyen)").all(),
  ]);
  return [...new Set([...(a.results || []), ...(b.results || [])].map((r) => r.emp_code))];
}
async function khoNotify(env, empCodes, msg) {
  const list = [...new Set((empCodes || []).filter(Boolean))];
  if (!list.length) return;
  await env.DB.batch(
    list.map((e) =>
      env.DB.prepare("INSERT INTO kho_thong_bao (id, emp_code, loai, tieu_de, noi_dung, link) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), e, msg.loai, msg.tieuDe, msg.noiDung || "", msg.link || "/kho")
    )
  );
  if (!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)) return;
  const { results } = await env.DB.prepare("SELECT * FROM kho_push WHERE emp_code IN (SELECT value FROM json_each(?))").bind(JSON.stringify(list)).all();
  for (const s of results || []) {
    try {
      const url = s.nguon === "WEB" ? khoLinkWeb(msg, s.base) : msg.link || "/kho";
      const r = await kzSendWebPush(env, s, { title: msg.tieuDe, body: msg.noiDung || "", url, tag: msg.tag || msg.loai });
      // 404 / 410: máy đã huỷ đăng ký (gỡ app, xoá dữ liệu trình duyệt) → bỏ.
      if (r.status === 404 || r.status === 410) await env.DB.prepare("DELETE FROM kho_push WHERE endpoint = ?").bind(s.endpoint).run();
    } catch (e) {}
  }
}
// Gửi nền (không bắt người dùng chờ); không có ctx thì vẫn chạy, lỗi không làm hỏng thao tác chính.
function khoNotifyBg(ctx, run) {
  const p = Promise.resolve().then(run).catch((e) => console.warn("[kho] thông báo", e && e.message));
  if (ctx && ctx.waitUntil) ctx.waitUntil(p);
  return p;
}
// Link app điện thoại trong thông báo → mục tương ứng trên web kho (thông báo đẩy trên máy tính). base: /kho-vat-tu (link
// kho riêng) hoặc /work/kho-vat-tu.
function khoLinkWeb(msg, base) {
  const link0 = String(msg.link || "");
  // Link /chung-tu (31/10/2026): chỉ có mục Tải chứng từ + File chuẩn — mở đúng chứng từ nếu thông báo có phiếu.
  if (base === "/chung-tu") {
    // Yêu cầu xuất (4/11/2026): mở đúng yêu cầu trong mục Tạo yêu cầu xuất (bỏ phiếu theo SO → mọi phiếu xuất là yêu cầu).
    const px = link0.match(/[?&]px=([^&]+)/);
    if (px) return `/chung-tu?tab=yeu-cau-xuat&px=${px[1]}`;
    const m = link0.match(/[?&](?:pn|inv)=([^&]+)/);
    return m ? `/chung-tu?tab=chung-tu&pn=${m[1]}` : "/chung-tu?tab=chung-tu";
  }
  // Link /duyet-xuat (4/11/2026): chỉ có mục Duyệt yêu cầu xuất.
  if (base === "/duyet-xuat") {
    const px = link0.match(/[?&]px=([^&]+)/);
    return px ? `/duyet-xuat?tab=duyet-xuat&px=${px[1]}` : "/duyet-xuat?tab=duyet-xuat";
  }
  const b = base === "/work/kho-vat-tu" ? base : "/kho-vat-tu";
  const link = String(msg.link || "");
  const q = (k) => {
    const m = link.match(new RegExp(`[?&]${k}=([^&]+)`));
    return m ? m[1] : "";
  };
  if (q("p")) return `${b}?tab=kiem-ke&phien=${q("p")}`;
  // 4/11/2026: web kho bỏ mục Phiếu xuất — phiếu (yêu cầu xuất) mở ở mục Duyệt yêu cầu xuất, xuất không theo phiếu ở Nhập – xuất.
  if (q("px")) return `${b}?tab=duyet-xuat&px=${q("px")}`;
  if (q("inv")) return `${b}?tab=phieu-nhap&inv=${q("inv")}`;
  if (q("pn")) return `${b}?tab=phieu-nhap&pn=${q("pn")}`;
  const tab = { "tem-moi": "ton-kho&status=CHUA_NHAP", "vtm-ngay": "in-tem", ke: "vi-tri", phieu: "duyet-xuat", yc: "duyet-xuat", xuat: "giao-dich", "phieu-nhap": "phieu-nhap", "file-nhap": "file-chuan", nhap: "giao-dich", chuyen: "giao-dich", "kiem-ke": "kiem-ke" }[msg.loai];
  return tab ? `${b}?tab=${tab}` : b;
}
// ---- Thông báo theo vai trò (30/10/2026): mọi việc ở kho (in tem, nhập, xuất, phiếu xuất, chuyển vị trí, kiểm kê) báo các
// bên liên quan — chuông web + chuông app + thông báo đẩy (điện thoại / máy tính đã bật). 1 lần lưu = 1 thông báo, không báo
// cho chính người vừa làm. "Nhóm quản trị" = nhóm quản trị web đã mở web kho / app kho 60 ngày qua hoặc đã bật thông báo.
function khoGhiQuanTri(env, ctx, user) {
  if (!user || !user.isExecutiveOrAdmin || !user.empCode) return;
  const p = env.DB.prepare(
    `INSERT INTO kho_quan_tri (emp_code, ten, last_seen) VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(emp_code) DO UPDATE SET ten = excluded.ten, last_seen = CURRENT_TIMESTAMP WHERE kho_quan_tri.last_seen < datetime('now', '-1 hour')`
  ).bind(user.empCode, user.name || "").run().catch(() => {});
  if (ctx && ctx.waitUntil) ctx.waitUntil(p);
}
async function khoNhomQuanTri(env) {
  const [a, b] = await Promise.all([
    env.DB.prepare("SELECT emp_code FROM kho_quan_tri WHERE last_seen >= datetime('now', '-60 days')").all(),
    env.DB.prepare("SELECT DISTINCT emp_code FROM kho_push WHERE la_quan_tri = 1").all(),
  ]);
  return [...(a.results || []), ...(b.results || [])].map((r) => r.emp_code);
}
// layNguoi: hàm async trả mảng MSNV (lồng / trùng / rỗng đều được).
function khoBaoViec(env, ctx, user, layNguoi, msg) {
  const tru = user && user.empCode;
  return khoNotifyBg(ctx, async () => {
    const ds = (await layNguoi()).flat(2).filter((e) => e && e !== tru);
    await khoNotify(env, ds, msg);
  });
}
const khoDsMa = (mas) => {
  const u = [...new Set(mas.filter(Boolean))];
  return u.slice(0, 5).join(", ") + (u.length > 5 ? ` và ${u.length - 5} mã nữa` : "");
};
// Nhập kho xong → người đã in các tem đó + nhóm quản trị (+ them: người điền số khi thủ kho nhập số khác, 31/10/2026).
function khoBaoNhap(env, ctx, user, empName, tems, chiTiet, them = []) {
  if (!tems.length) return;
  const batchIds = [...new Set(tems.map((t) => t.batch_id).filter(Boolean))];
  return khoBaoViec(
    env,
    ctx,
    user,
    async () => [
      batchIds.length
        ? ((await env.DB.prepare("SELECT DISTINCT created_by_emp FROM kho_tem_batches WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(batchIds)).all()).results || []).map(
            (r) => r.created_by_emp
          )
        : [],
      await khoNhomQuanTri(env),
      them,
    ],
    {
      loai: "nhap",
      tieuDe: tems.length === 1 ? `Đã nhập kho ${tems[0].label_code}` : `Đã nhập kho ${tems.length} tem`,
      noiDung: `${chiTiet || khoDsMa(tems.map((t) => t.label_code))} (${empName})`,
      link: "/kho?v=lich-su",
    }
  );
}
// Xuất kho theo phiếu → người lập + người duyệt phiếu + nhóm quản trị (ghi rõ cảnh báo). Phiếu vừa đủ → báo thêm người
// lập, người duyệt, người đã xuất theo phiếu. Xuất ngay không theo phiếu (4/11/2026, phieu = null) → chỉ nhóm quản trị.
function khoBaoXuat(env, ctx, user, empName, phieu, noiNhan, tems, canhBaos, chiTiet, trangThai) {
  if (!tems.length) return;
  if (phieu && phieu.loai === "YC") khoNotifyBg(ctx, () => khoZaloXuatThieu(env, phieu.id, "xuat", empName));
  if (!phieu) {
    khoBaoViec(env, ctx, user, async () => [await khoNhomQuanTri(env)], {
      loai: "xuat",
      tieuDe: `Xuất kho không theo phiếu, ${tems.length} tem`,
      noiDung: `${chiTiet || khoDsMa(tems.map((t) => t.label_code))}${noiNhan ? `, cho ${noiNhan}` : ""} (${empName}).`,
      link: "/kho?v=lich-su",
    });
    return;
  }
  const cb = [...new Set(canhBaos.filter(Boolean))];
  const soCb = canhBaos.filter(Boolean).length;
  const yc = phieu.loai === "YC";
  khoBaoViec(env, ctx, user, async () => [phieu.created_by_emp, phieu.duyet_by_emp, await khoNhomQuanTri(env)], {
    loai: "xuat",
    tieuDe: soCb ? `Xuất kho có cảnh báo, phiếu ${phieu.ma_phieu}` : `Đã xuất ${tems.length} tem, phiếu ${phieu.ma_phieu}`,
    noiDung: `${yc ? "" : `SO ${phieu.so}, `}cho ${noiNhan}: ${chiTiet || khoDsMa(tems.map((t) => t.label_code))} (${empName}).${
      soCb ? ` ${soCb} tem: ${cb.slice(0, 3).join("; ")}.` : ""
    }`,
    link: `/kho?v=xuat&px=${phieu.id}`,
  });
  if (trangThai === "DA_XUAT_DU") {
    khoBaoViec(
      env,
      ctx,
      user,
      async () => [
        phieu.created_by_emp,
        phieu.duyet_by_emp,
        ((await env.DB.prepare("SELECT DISTINCT emp_code FROM kho_giao_dich WHERE phieu_xuat_id = ?").bind(phieu.id).all()).results || []).map((r) => r.emp_code),
      ],
      {
        loai: "phieu",
        tieuDe: `Phiếu xuất ${phieu.ma_phieu} đã xuất đủ`,
        noiDung: yc ? "Mọi mã đã đủ số yêu cầu, phiếu tự đóng." : `SO ${phieu.so}: mọi mã đã đủ định mức, phiếu tự đóng.`,
        link: `/kho?v=xuat&px=${phieu.id}`,
      }
    );
  }
}
// ---- Báo thiếu lên nhóm Zalo (5/11/2026): bot riêng "Kho VT mẫu" (secret KHO_ZALO_BOT_TOKEN; KHO_ZALO_API = địa chỉ máy chủ Zalo
// khác khi thử trên máy). Nhóm nhận chọn ở Cài đặt (kho_cai_dat zalo_nhom / zalo_nhom_ten). Chỉ 2 loại tin, gửi mọi lúc:
// - Xuất thiếu: yêu cầu xuất lúc được duyệt, lúc kho mở phiếu / lưu xuất trên app — mã có tồn kho nhỏ hơn số còn cần.
// - Nhập thiếu: dòng chứng từ kho nhập đủ số cho các tem mà tổng vẫn ít hơn số trên file (bị chặn lưu); sau 10 phút dòng đó vẫn
//   chưa nhập đủ thì mới báo (gõ nhầm rồi sửa kịp thì không báo) — lượt quét 10 phút khoZaloQuet.
// Cùng phiếu + mã / cùng dòng chứng từ chỉ báo lại khi số thiếu đổi (kho_zalo_da_bao). Mọi lượt gửi ghi kho_zalo_tin (20 tin gần
// nhất hiện ở Cài đặt). Gửi lỗi chỉ ghi lại, không ảnh hưởng thao tác kho.
// 9/11/2026 thêm 4 loại tin:
// - Nhắc duyệt: yêu cầu xuất chờ duyệt quá 2 giờ → nhắc 1 lần, chỉ trong giờ làm (7h–17h thứ 2 – thứ 7; đủ 2 giờ ngoài giờ làm thì
//   nhắc lúc 7h ngày làm việc kế tiếp).
// - Tóm tắt cuối ngày: 16h30 thứ 2 – thứ 7 — nhập / xuất hôm nay, việc còn tồn, thiếu còn mở, tem cần in lại.
// - Tem cần in lại: lưu sửa chứng từ mà tem phải in lại → báo ngay.
// - Kiểm kê lệch: phiên kiểm kê xong có tem thiếu / lạ vị trí → nhóm Zalo KIỂM KÊ riêng (zalo_nhom_kk), kèm ảnh bảng tem lệch.
const khoZaloApi = (env) => String(env.KHO_ZALO_API || "https://bot-api.zaloplatforms.com").replace(/\/+$/, "");
const KHO_ZALO_PHUT_NHAP = 10;
const KHO_ZALO_GIO_DUYET = 2;
async function khoZaloCauHinh(env) {
  const { results } = await env.DB.prepare("SELECT khoa, gia_tri FROM kho_cai_dat WHERE khoa IN ('zalo_nhom', 'zalo_nhom_ten', 'zalo_nhom_kk', 'zalo_nhom_kk_ten')").all();
  const m = Object.fromEntries((results || []).map((r) => [r.khoa, r.gia_tri]));
  return { nhom: m.zalo_nhom || "", ten: m.zalo_nhom_ten || "", nhomKk: m.zalo_nhom_kk || "", tenKk: m.zalo_nhom_kk_ten || "" };
}
async function khoZaloGoi(env, method, body) {
  const r = await fetch(`${khoZaloApi(env)}/bot${env.KHO_ZALO_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(String(j.description || j.message || j.error || `Zalo trả lỗi ${r.status}`).slice(0, 300));
  return j;
}
// taoAnh (6/11/2026): hàm trả link ảnh phiếu (hoặc null) — chỉ gọi khi đã có bot + nhóm. Có ảnh: 1 tin ảnh, chữ là chú thích
// (Zalo tối đa 2000 ký tự). Vẽ ảnh / gửi ảnh lỗi thì gửi chữ như cũ, nhật ký ghi lỗi ảnh ở cột anh ("LỖI: …").
// kk (9/11/2026): gửi vào nhóm kiểm kê thay vì nhóm kho.
async function khoZaloGui(env, loai, text, taoAnh = null, kk = false) {
  const ch = await khoZaloCauHinh(env);
  const nhom = kk ? ch.nhomKk : ch.nhom;
  const noiDung = text.length > 1900 ? `${text.slice(0, 1880)}\n…` : text;
  let loi = "";
  if (!env.KHO_ZALO_BOT_TOKEN) loi = "Chưa cài token bot Zalo";
  else if (!nhom) loi = kk ? "Chưa chọn nhóm Zalo kiểm kê" : "Chưa chọn nhóm Zalo nhận tin";
  // Chưa cài bot / chưa chọn nhóm: không gửi, không ghi nhật ký (tránh đầy nhật ký mỗi lần có thiếu) — trừ lượt Gửi thử.
  if (loi && loai !== "THU") return { ok: false, loi };
  let anh = null;
  if (!loi) {
    let daGui = false;
    if (taoAnh) {
      try {
        const url = await taoAnh();
        if (url) {
          anh = url;
          await khoZaloGoi(env, "sendPhoto", { chat_id: nhom, photo: url, caption: noiDung });
          daGui = true;
        }
      } catch (e) {
        anh = `LỖI: ${String((e && e.message) || e).slice(0, 250)}`;
      }
    }
    if (!daGui) {
      try {
        await khoZaloGoi(env, "sendMessage", { chat_id: nhom, text: noiDung });
      } catch (e) {
        loi = String((e && e.message) || e).slice(0, 300);
      }
    }
  }
  await env.DB.prepare("INSERT INTO kho_zalo_tin (id, loai, nhom, noi_dung, ok, loi, anh) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), loai, nhom || null, noiDung, loi ? 0 : 1, loi || null, anh)
    .run();
  return { ok: !loi, loi };
}
// ---- Ảnh phiếu gửi kèm tin Zalo (6/11/2026): vẽ lại sheet của file gốc (chứng từ Excel / PDF đã đọc, file TEMPLATE yêu cầu
// xuất) thành bảng HTML — giữ phần đầu file + các cột như file, BỎ cột giá / ô ghi tiền, tô đỏ dòng thiếu — rồi chụp bằng
// Cloudflare Browser Rendering (binding BROWSER). PDF: trang trình duyệt đã vẽ lúc tải lên (nguyên trang, không tô đỏ).
// Ảnh lưu R2 kho/zalo/<id>.png, link công khai khó đoán /api/kho/zalo-anh/<id>.png (Zalo tải ảnh về), xoá sau 30 ngày.
const khoR2 = (env) => env.IMAGE_BUCKET || env.BUCKET || null;
const KHO_ANH_DONG_TOI_DA = 70;
const KHO_GIA_COT_RE = /(unit\s*price|price|amount|đơn\s*giá|don\s*gia|thành\s*tiền|thanh\s*tien|tổng\s*tiền|tong\s*tien|\btiền\b|\btien\b|\busd\b|\bvnd\b|\bcost\b|\bvalue\b|\bfob\b|\bcif\b|\bfees?\b|\bphí\b|\bphi\b|\bcharges?\b|sub\s*total|单价|單價|金额|金額|总价|總價|总额|總額|费|費)/i;
const KHO_GIA_O_RE = /(\busd\b|\bvnd\b|us\$|\$|amount|price|total\s*value|thành\s*tiền|đơn\s*giá|tổng\s*tiền|金额|金額|单价|單價)/i;
// Số tiền viết bằng chữ ("SAY TOTAL IN WORDS : US DOLLARS …") — bỏ dù không có chữ số.
const KHO_GIA_CHU_RE = /(\bdollars?\b|in\s*words|bằng\s*chữ)/i;
const khoHtml = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const khoSoKey = (s) => String(s || "").replace(/\s+/g, "").toUpperCase();
// 1 khối ảnh từ bảng: { tieuDe, aoa (chuỗi), header (dòng tiêu đề, -1 = không có), gia (cột giá máy đã dò), do (dòng tô đỏ, chỉ
// số trong aoa), giu (lọc dòng dưới tiêu đề: hàm (row) → true giữ), den (bỏ các dòng sau chỉ số này — phần cuối file: ngân hàng,
// chữ ký) } → { tieuDe, hang: [{ so, o, do, tren, ngat }], rong }. Dòng trên tiêu đề (tên NCU, số invoice, địa chỉ… — không
// phải vật tư) gộp các ô thành 1 dòng chữ (tren), vẽ ngoài bảng như đầu file gửi.
function khoAnhKhoi({ tieuDe, aoa: aoa0, header = -1, gia = [], do: doDong = new Set(), giu = null, den = -1 }) {
  const aoa = (aoa0 || []).slice(0, 3000).map((r) => (Array.isArray(r) ? r.slice(0, 80).map((c) => String(c ?? "").replace(/\s+/g, " ").trim()) : []));
  const bo = new Set(gia.filter((c) => Number.isInteger(c) && c >= 0));
  // Cột giá: theo dòng tiêu đề (và dòng ngay dưới — tiêu đề 2 tầng); cột có chữ số lượng thì giữ.
  for (const r of [header, header + 1]) {
    (aoa[r] || []).forEach((c, j) => {
      if (KHO_GIA_COT_RE.test(c) && !/(qty|quantity|số\s*lượng|so\s*luong|数量)/i.test(c)) bo.add(j);
    });
  }
  let hang = aoa.map((o, i) => ({
    so: i + 1,
    // Cột giá chỉ bỏ trong bảng (đầu file: số invoice / ngày hay nằm trùng cột giá); ô ghi tiền thì bỏ ở mọi dòng.
    o: o.map((c, j, _, dai = i < header ? 200 : 80) =>
      (bo.has(j) && i >= header) || (KHO_GIA_O_RE.test(c) && /\d/.test(c)) || KHO_GIA_CHU_RE.test(c) ? "" : c.length > dai ? `${c.slice(0, dai - 1)}…` : c
    ),
    do: doDong.has(i),
    tren: i < header,
  }));
  if (den >= 0) hang = hang.filter((h, i) => i <= den || h.do);
  // Yêu cầu xuất: chỉ dòng thuộc SO của phiếu (dòng cùng mã thiếu của SO khác cũng bỏ).
  if (giu) hang = hang.filter((h, i) => i <= header || giu(aoa[i]));
  hang = hang.filter((h) => h.o.some(Boolean));
  // Cột không có dữ liệu ở dòng nào dưới tiêu đề (chỉ có chữ tiêu đề, hoặc bỏ giá xong trống) thì bỏ; bảng không có dòng dưới
  // tiêu đề thì xét cả dòng tiêu đề.
  const rongGoc = Math.max(0, ...hang.filter((h) => !h.tren).map((h) => h.o.length));
  const duoi = hang.filter((h) => h.so - 1 > header);
  const xet = duoi.length ? duoi : hang.filter((h) => !h.tren);
  const cotCo = [...Array(rongGoc).keys()].filter((j) => xet.some((h) => h.o[j]));
  hang = hang.map((h) => ({ ...h, o: h.tren ? [h.o.filter(Boolean).join("    ")] : cotCo.map((j) => h.o[j] || "") }));
  // Dài quá: giữ phần đầu (tới dòng tiêu đề, tối đa 25 dòng) + dòng đỏ ± 2; không có dòng đỏ thì 70 dòng đầu.
  if (hang.length > KHO_ANH_DONG_TOI_DA) {
    const dau = Math.min(25, Math.max(0, hang.findIndex((h) => h.so - 1 >= header)) + 1);
    const gan = new Set();
    hang.forEach((h, i) => {
      if (h.do) for (let k = i - 2; k <= i + 2; k++) gan.add(k);
    });
    const chon = gan.size ? hang.filter((h, i) => i < dau || gan.has(i)) : hang.slice(0, KHO_ANH_DONG_TOI_DA);
    const out = [];
    chon.forEach((h, i) => {
      if (i > 0 && h.so - chon[i - 1].so > 1) out.push({ ngat: true });
      out.push(h);
    });
    if (chon[chon.length - 1] !== hang[hang.length - 1]) out.push({ ngat: true });
    hang = out;
  }
  return { tieuDe, hang, rong: Math.max(1, cotCo.length) };
}
function khoAnhHtml(dau, khois) {
  const bang = khois
    .map((k) => {
      // Đầu file (dòng trên tiêu đề) là chữ thường phía trên bảng; bảng chỉ còn tiêu đề + dòng vật tư.
      const tren = k.hang.filter((h) => h.tren && !h.ngat).map((h) => `<p>${khoHtml(h.o[0])}</p>`).join("");
      const dong = k.hang
        .filter((h) => !h.tren || h.ngat)
        .map((h) =>
          h.ngat
            ? `<tr class="ngat"><td class="so">⋯</td><td colspan="${k.rong}"></td></tr>`
            : `<tr${h.do ? ' class="do"' : ""}><td class="so">${h.so}</td>${h.o.map((c) => `<td>${khoHtml(c)}</td>`).join("")}</tr>`
        )
        .join("");
      return `<h2>${khoHtml(k.tieuDe)}</h2>${tren ? `<div class="tren">${tren}</div>` : ""}<table>${dong}</table>`;
    })
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#fff;font:14px/1.35 Arial,"Noto Sans","Liberation Sans",sans-serif;color:#1d2420}
    #khung{display:inline-block;padding:16px 18px}
    h1{font-size:18px;margin:0 0 4px}
    .phu{color:#5b6660;font-size:13px;margin:0 0 12px}
    h2{font-size:14px;margin:14px 0 6px;color:#3f4a44}
    table{border-collapse:collapse}
    td{border:1px solid #c9d1cc;padding:3px 6px;white-space:nowrap;vertical-align:top}
    td.so{background:#f1f3f2;color:#7a847f;text-align:right;font-size:12px}
    .tren{width:0;min-width:100%;margin:0 0 10px;color:#3f4a44;font-size:13px}
    .tren p{margin:0 0 2px;white-space:pre-wrap}
    tr.do td{background:#fde4e4;color:#a1001d;font-weight:700;border-color:#e59a9a}
    tr.do td.so{background:#d92d3a;color:#fff}
    tr.ngat td{border:none;color:#7a847f;padding:2px 6px}
  </style></head><body><div id="khung"><h1>${khoHtml(dau.tieuDe)}</h1><p class="phu">${khoHtml(dau.phu)}</p>${bang}</div></body></html>`;
}
// Máy chụp dùng chung trong 1 lượt (lượt quét 10 phút có thể chụp nhiều phiếu — 1 trình duyệt). dong() khi xong.
function khoMayChup(env) {
  let b = null;
  return {
    async chup(html) {
      if (!env.BROWSER) throw new Error("Chưa bật Browser Rendering (binding BROWSER)");
      const { default: puppeteer } = await import("@cloudflare/puppeteer");
      if (!b) b = await puppeteer.launch(env.BROWSER);
      const page = await b.newPage();
      try {
        await page.setViewport({ width: 1400, height: 900, deviceScaleFactor: 1 });
        await page.setContent(html, { waitUntil: "load" });
        const { w, h } = await page.evaluate(() => {
          const k = document.getElementById("khung");
          return { w: Math.ceil(k.scrollWidth), h: Math.ceil(k.scrollHeight) };
        });
        const width = Math.max(480, Math.min(w, 2600));
        const height = Math.max(200, Math.min(h, 7000));
        await page.setViewport({ width, height, deviceScaleFactor: width > 1500 ? 1 : 1.5 });
        return await page.screenshot({ type: "png", clip: { x: 0, y: 0, width, height } });
      } finally {
        await page.close().catch(() => {});
      }
    },
    async dong() {
      if (b) await b.close().catch(() => {});
      b = null;
    },
  };
}
// Lưu ảnh (bytes PNG) vào R2 → link công khai.
async function khoLuuAnhZalo(env, bytes) {
  const r2 = khoR2(env);
  if (!r2) throw new Error("Máy chủ chưa có nơi lưu ảnh (R2)");
  const id = crypto.randomUUID().replace(/-/g, "");
  await r2.put(`kho/zalo/${id}.png`, bytes, { httpMetadata: { contentType: "image/png" } });
  await env.DB.prepare("INSERT INTO kho_zalo_anh (id) VALUES (?)").bind(id).run();
  return `${String(env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "")}/api/kho/zalo-anh/${id}.png`;
}
async function khoFileBang(env, fileId) {
  const r2 = khoR2(env);
  const o = r2 && (await r2.get(`kho/file/${fileId}/bang.json`));
  if (!o) return null;
  try {
    return JSON.parse(await o.text());
  } catch (e) {
    return null;
  }
}
// Cột đầu dòng TEMPLATE (01/12/2026) — Base date | Plant | G/L Account | Cost Center | Work Center | (PVSX, tiêu đề trống) |
// Material: tìm theo tên cột ở dòng tiêu đề của bảng file gốc; PVSX = cột ngay sau Work Center nếu nằm trước Material.
// Số lượng + Text (SO) để ghép dòng cho chắc khi cùng 1 mã ở nhiều dòng.
const KHO_YC_COT_DAU = [
  ["baseDate", /^(BASEDATE|DATE)$/],
  ["plant", /^PLANT$/],
  ["gl", /^(GLACCOUNT|GLACC|GL|TAIKHOAN)$/],
  ["costCenter", /^COSTCENT(ER|RE)$/],
  ["workCenter", /^WORKCENT(ER|RE)$/],
  ["ma", /^(MATERIAL|MASAP)$/],
  ["sl", /^(SOLUONG|SL|QTY|QUANTITY|SLYEUCAU|REQUIREMENTQUANTITY)$/],
  ["text", /^TEXT$/],
  ["so", /^SO$/],
];
const khoBoDauHoa = (v) =>
  String(v == null ? "" : v)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "D")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
const khoMa10 = (v) => String(v == null ? "" : v).replace(/\s+/g, "").toUpperCase();
// Ô ngày trong bảng file gốc là chữ do thư viện xlsx đổi ra: ô định dạng ngày mặc định ra kiểu Mỹ "12/1/26" (tháng/ngày/năm 2
// số) → đổi về 01.12.2026 cho khỏi đọc nhầm. Kiểu khác (01/12/2026, 2026-12-01…) giữ nguyên như file. File lưu từ 01/12/2026
// (bang.ngayVn) đã đọc ô ngày ra dd.mm.yyyy ngay ở trình duyệt → "01/12/26" còn lại là chữ người gõ, giữ nguyên.
function khoNgayFile(s, ngayVn) {
  const m = ngayVn ? null : String(s || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
  if (!m || Number(m[1]) > 12 || Number(m[2]) > 31) return s;
  return `${m[2].padStart(2, "0")}.${m[1].padStart(2, "0")}.20${m[3]}`;
}
// Bảng file gốc → dòng dữ liệu gọn { ma, sl, text, dau: { baseDate, plant, gl, costCenter, workCenter, pvsx } } theo thứ tự file.
function khoYcDongFile(bang) {
  if (!bang || !Array.isArray(bang.aoa) || !Number.isInteger(bang.header) || bang.header < 0) return [];
  const td = bang.aoa[bang.header] || [];
  const cot = {};
  td.forEach((c, j) => {
    const t = khoBoDauHoa(c);
    const hit = KHO_YC_COT_DAU.find(([, re]) => re.test(t));
    if (hit && cot[hit[0]] == null) cot[hit[0]] = j;
  });
  if (cot.text == null && cot.so != null) cot.text = cot.so;
  delete cot.so;
  if (bang.cot && Number.isInteger(bang.cot.ma)) cot.ma = bang.cot.ma;
  if (bang.cot && Number.isInteger(bang.cot.text)) cot.text = bang.cot.text;
  if (cot.ma == null) return [];
  if (cot.workCenter != null && cot.workCenter + 1 < cot.ma && !Object.values(cot).includes(cot.workCenter + 1)) cot.pvsx = cot.workCenter + 1;
  const chu = (r, k) => (cot[k] == null ? "" : String(r[cot[k]] == null ? "" : r[cot[k]]).trim());
  const out = [];
  // File nhu cầu dạng H / I (02/12/2026): cột đầu dòng (ngày, Plant, G/L…) nằm ở dòng H không có mã, áp cho các dòng mã bên dưới
  // tới dòng H kế tiếp; ô của chính dòng mã (nếu có) vẫn ưu tiên.
  const dauCua = (r) => ({ baseDate: khoNgayFile(chu(r, "baseDate"), bang.ngayVn === true), plant: chu(r, "plant"), gl: chu(r, "gl"), costCenter: chu(r, "costCenter"), workCenter: chu(r, "workCenter"), pvsx: chu(r, "pvsx") });
  let dauH = null;
  for (const r0 of bang.aoa.slice(bang.header + 1)) {
    const r = r0 || [];
    const ma = khoMa10(r[cot.ma]);
    if (!ma) {
      // Chỉ nhận dòng trông như đầu phiếu (Plant / Cost Center / G/L toàn số, Work Center mã ngắn) — bỏ dòng hướng dẫn.
      const d = dauCua(r);
      if (/^\d{3,5}$/.test(d.plant) || /^\d{6,10}$/.test(d.costCenter) || /^\d{6,10}$/.test(d.gl) || /^[A-Z0-9_.-]{2,12}$/i.test(d.workCenter)) dauH = d;
      continue;
    }
    const sl = Number(chu(r, "sl").replace(/\s/g, "").replace(/,(?=\d{3}(\D|$))/g, ""));
    const dau = dauCua(r);
    if (dauH) for (const k of Object.keys(dau)) if (!dau[k]) dau[k] = dauH[k];
    out.push({ ma, sl: Number.isFinite(sl) ? Math.round(sl * 1000) / 1000 : null, text: chu(r, "text").replace(/\s+/g, "").toUpperCase(), dau });
  }
  return out;
}
const KHO_YC_DAU_TRONG = { baseDate: "", plant: "", gl: "", costCenter: "", workCenter: "", pvsx: "" };
// Dòng chi tiết (kho_phieu_xuat_ct) của các phiếu + cột đầu dòng lấy từ file gốc. Ghép dòng ↔ dòng file theo thứ tự: dòng ct lấy
// dòng file kế tiếp cùng Material (mã gốc) + số lượng + Text; không có thì dòng kế tiếp cùng Material. Phiếu gộp (không có file,
// có thể gộp nhiều tầng): lấy từ các yêu cầu gốc, khớp theo mã + số lượng + Text + Grid. Không ghép được → cột đầu trống, Work
// Center lấy ở đầu yêu cầu chứa dòng đó.
async function khoYcChiTietFile(env, ids) {
  // Phiếu được hỏi + mọi yêu cầu đã gộp vào (nhiều tầng, tối đa 5).
  const phieu = [];
  const daCo = new Set();
  let tang = ids;
  for (let k = 0; k < 6 && tang.length; k++) {
    const { results } = await env.DB.prepare(
      `SELECT id, file_id, work_center, gop_vao_id FROM kho_phieu_xuat WHERE ${k ? "gop_vao_id" : "id"} IN (SELECT value FROM json_each(?))`
    ).bind(JSON.stringify(tang)).all();
    const moi = (results || []).filter((p) => !daCo.has(p.id));
    moi.forEach((p) => daCo.add(p.id));
    phieu.push(...moi);
    tang = moi.filter((p) => !p.file_id).map((p) => p.id);
  }
  const allIds = phieu.map((p) => p.id);
  const ctCua = new Map(allIds.map((id) => [id, []]));
  for (let i = 0; i < allIds.length; i += 200) {
    const { results } = await env.DB.prepare("SELECT * FROM kho_phieu_xuat_ct WHERE phieu_id IN (SELECT value FROM json_each(?)) ORDER BY phieu_id, stt")
      .bind(JSON.stringify(allIds.slice(i, i + 200)))
      .all();
    for (const c of results || []) ctCua.get(c.phieu_id)?.push(c);
  }
  // File gốc: đọc từng lô 5 file, rút gọn ngay (bảng lớn không giữ lại trong bộ nhớ).
  const fileIds = [...new Set(phieu.map((p) => p.file_id).filter(Boolean))];
  const dongFile = new Map();
  for (let i = 0; i < fileIds.length; i += 5) {
    const lo = await Promise.all(fileIds.slice(i, i + 5).map(async (f) => [f, khoYcDongFile(await khoFileBang(env, f).catch(() => null))]));
    for (const [f, d] of lo) dongFile.set(f, d);
  }
  const conCua = new Map();
  for (const p of phieu) if (p.gop_vao_id && daCo.has(p.gop_vao_id)) (conCua.get(p.gop_vao_id) || conCua.set(p.gop_vao_id, []).get(p.gop_vao_id)).push(p);
  const khoa = (c) => [c.ma, c.ma_goc || "", khoNum(c.sl), c.text || "", c.grid || ""].join("|");
  const trongCua = (p) => ({ ...KHO_YC_DAU_TRONG, workCenter: p.work_center || "" });
  const coWc = (dau, p) => (dau.workCenter ? dau : { ...dau, workCenter: p.work_center || "" });
  // Dòng ct của 1 phiếu kèm dau (đệ quy cho phiếu gộp).
  const dongCua = (p, sau = 0) => {
    const cts = ctCua.get(p.id) || [];
    if (p.file_id) {
      // Ghép 2 lượt, mỗi dòng file dùng 1 lần, giữ thứ tự: lượt 1 dòng trùng hẳn (mã + số lượng + Text), lượt 2 dòng còn lại lấy
      // dòng file cùng mã chưa dùng (vd người duyệt đã sửa số sau duyệt).
      const file = dongFile.get(p.file_id) || [];
      const dung = new Set();
      const ds = cts.map((c) => ({ c, goc: c.ma_goc || c.ma, sl: Math.round(khoNum(c.sl) * 1000) / 1000, so: String(c.text || "").replace(/\s+/g, "").toUpperCase(), j: -1 }));
      for (const d of ds) {
        d.j = file.findIndex((f, k) => !dung.has(k) && f.ma === d.goc && f.sl === d.sl && f.text === d.so);
        if (d.j >= 0) dung.add(d.j);
      }
      // Lượt 2 ưu tiên dòng file cùng SO (1 file gốc dùng chung cho nhiều yêu cầu tách theo Project — 02/12/2026), rồi mới cùng mã.
      for (const cungSo of [true, false]) {
        for (const d of ds) {
          if (d.j >= 0) continue;
          d.j = file.findIndex((f, k) => !dung.has(k) && f.ma === d.goc && (!cungSo || f.text === d.so));
          if (d.j >= 0) dung.add(d.j);
        }
      }
      return ds.map((d) => ({ c: d.c, dau: d.j >= 0 ? coWc(file[d.j].dau, p) : trongCua(p) }));
    }
    const con = conCua.get(p.id) || [];
    if (!con.length || sau > 5) return cts.map((c) => ({ c, dau: trongCua(p) }));
    const kho = new Map();
    for (const g of con) for (const d of dongCua(g, sau + 1)) (kho.get(khoa(d.c)) || kho.set(khoa(d.c), []).get(khoa(d.c))).push(d.dau);
    return cts.map((c) => ({ c, dau: (kho.get(khoa(c)) || []).shift() || trongCua(p) }));
  };
  const out = {};
  for (const p of phieu.filter((x) => ids.includes(x.id))) {
    out[p.id] = dongCua(p).map(({ c, dau }) => ({
      stt: c.stt, ma: c.ma, maGoc: c.ma_goc || "", sl: khoNum(c.sl), dvt: c.dvt || "", grid: c.grid || "", text: c.text || "", sn: c.sn || "",
      mua: c.mua || "", mauSo: c.mau_so || "", project: c.project || "", color: c.color || "", nguoiDeNghi: c.nguoi_de_nghi || "",
      ...dau,
    }));
  }
  return out;
}
// Ảnh của yêu cầu xuất: mỗi yêu cầu gốc (phiếu gộp: các yêu cầu đã gộp vào) 1 khối — có file gốc thì vẽ sheet file (chỉ dòng
// có SO thuộc phiếu), dán tay thì vẽ các dòng đã dán theo cột TEMPLATE. Dòng có mã thiếu (mã hoặc mã thay thế) tô đỏ.
async function khoAnhYeuCau(env, may, p, goc, sos, maThieu) {
  const nguon = goc.length ? goc : [p];
  const soSet = new Set(sos.map(khoSoKey));
  const khois = [];
  for (const g of nguon) {
    const f = g.file_id ? await env.DB.prepare("SELECT * FROM kho_file WHERE id = ?").bind(g.file_id).first() : null;
    const bang = f && f.co_bang ? await khoFileBang(env, f.id) : null;
    if (bang && Array.isArray(bang.aoa)) {
      const c = bang.cot || {};
      const laThieu = (r) => [c.ma, c.maThayThe].some((j) => Number.isInteger(j) && maThieu.has(khoSoKey(r[j])));
      const aoa = bang.aoa;
      khois.push(
        khoAnhKhoi({
          tieuDe: `File ${f.ten || ""}${goc.length ? ` (${g.ma_phieu})` : ""}`,
          aoa,
          header: Number.isInteger(bang.header) ? bang.header : -1,
          do: new Set(aoa.map((r, i) => (i > bang.header && laThieu(r || []) ? i : -1)).filter((i) => i >= 0)),
          // Phiếu không SO (file dùng chung cho nhiều yêu cầu tách theo Project, 02/12/2026): chỉ vẽ dòng file không SO.
          giu: Number.isInteger(c.text) ? (soSet.size ? (r) => soSet.has(khoSoKey((r || [])[c.text])) : (r) => !khoSoKey((r || [])[c.text])) : null,
        })
      );
      continue;
    }
    const { results: ct } = await env.DB.prepare("SELECT * FROM kho_phieu_xuat_ct WHERE phieu_id = ? ORDER BY stt").bind(g.id).all();
    if (!(ct || []).length) continue;
    const aoa = [
      ["Material", "Số lượng", "ĐVT", "Grid size", "Text", "SN", "Mùa", "Mẫu #", "Project", "COLOR", "Người đề nghị", "Mã thay thế"],
      ...ct.map((r) => [r.ma_goc || r.ma, khoSoLe(khoNum(r.sl)), r.dvt, r.grid, r.text, r.sn, r.mua, r.mau_so, r.project, r.color, r.nguoi_de_nghi, r.ma_goc ? r.ma : ""]),
    ];
    khois.push(
      khoAnhKhoi({
        tieuDe: `Dữ liệu dán – ${g.ma_phieu}`,
        aoa,
        header: 0,
        do: new Set(ct.map((r, i) => (maThieu.has(r.ma) || maThieu.has(r.ma_goc || "") ? i + 1 : -1)).filter((i) => i > 0)),
      })
    );
  }
  if (!khois.length) return null;
  const html = khoAnhHtml({ tieuDe: `Yêu cầu xuất ${p.ma_phieu}`, phu: `Dòng đỏ: mã thiếu tồn kho. Vẽ lúc ${khoZaloGio()}.` }, khois);
  return khoLuuAnhZalo(env, await may.chup(html));
}
// Ảnh của chứng từ nhập: PDF → trang đã vẽ lúc tải (nguyên trang); Excel → sheet đã đọc, dòng thiếu (theo dòng Excel) tô đỏ.
// Phiếu dán tay / tải trước 6/11/2026 (không có file) → không ảnh.
async function khoAnhChungTu(env, may, p, dongExcel) {
  if (!p.file_id) return null;
  const f = await env.DB.prepare("SELECT * FROM kho_file WHERE id = ?").bind(p.file_id).first();
  if (!f) return null;
  if (f.co_trang) {
    const o = await khoR2(env).get(`kho/file/${f.id}/trang.png`);
    if (o) return khoLuuAnhZalo(env, await o.arrayBuffer());
  }
  const bang = f.co_bang ? await khoFileBang(env, f.id) : null;
  if (!bang || !Array.isArray(bang.aoa)) return null;
  const cuoi = await env.DB.prepare("SELECT MAX(dong_excel) AS n FROM kho_phieu_nhap_dong WHERE phieu_id = ?").bind(p.id).first();
  const khoi = khoAnhKhoi({
    tieuDe: `File ${f.ten || ""}${bang.sheet ? ` – sheet ${bang.sheet}` : ""}`,
    aoa: bang.aoa,
    header: Number.isInteger(bang.header) ? bang.header : -1,
    gia: Array.isArray(bang.gia) ? bang.gia : [],
    do: new Set(dongExcel.filter((n) => n > 0).map((n) => n - 1)),
    // Giữ 1 dòng sau dòng hàng cuối (dòng tổng số lượng), bỏ phần cuối file.
    den: cuoi && Number(cuoi.n) > 0 ? Number(cuoi.n) : -1,
  });
  const html = khoAnhHtml({ tieuDe: `Chứng từ ${p.so_chung_tu || p.ma_phieu}${p.ncc_ten ? ` – ${p.ncc_ten}` : ""}`, phu: `Dòng đỏ: nhập thiếu so với chứng từ. Đã bỏ các cột giá. Vẽ lúc ${khoZaloGio()}.` }, [khoi]);
  return khoLuuAnhZalo(env, await may.chup(html));
}
const khoZaloGio = (t = Date.now()) => {
  const d = new Date(t + 7 * 3600 * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}, ${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}`;
};
// Chỉ giữ dòng có số thiếu mới / đổi so với lần báo trước (khoa → số thiếu); dòng hết thiếu thì xoá dấu để lần sau thiếu lại vẫn báo.
async function khoZaloLocMoi(env, ds, hetThieu) {
  const khoas = ds.map((x) => x.khoa);
  const daBao = new Map();
  if (khoas.length) {
    const { results } = await env.DB.prepare("SELECT khoa, gia_tri FROM kho_zalo_da_bao WHERE khoa IN (SELECT value FROM json_each(?))").bind(JSON.stringify(khoas)).all();
    for (const r of results || []) daBao.set(r.khoa, r.gia_tri);
  }
  if (hetThieu.length) await env.DB.prepare("DELETE FROM kho_zalo_da_bao WHERE khoa IN (SELECT value FROM json_each(?))").bind(JSON.stringify(hetThieu)).run();
  return ds.filter((x) => daBao.get(x.khoa) !== String(x.thieu));
}
async function khoZaloDanhDau(env, ds) {
  if (!ds.length) return;
  await env.DB.batch(
    ds.map((x) =>
      env.DB.prepare(
        "INSERT INTO kho_zalo_da_bao (khoa, gia_tri, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(khoa) DO UPDATE SET gia_tri = excluded.gia_tri, updated_at = CURRENT_TIMESTAMP"
      ).bind(x.khoa, String(x.thieu))
    )
  );
}
// Xuất thiếu của 1 yêu cầu xuất đã duyệt: còn cần = yêu cầu − đã xuất theo phiếu, so với tồn chung của mã. luc: "duyet" (vừa duyệt),
// "mo" (kho mở phiếu trên app), "xuat" (kho vừa lưu xuất).
async function khoZaloXuatThieu(env, phieuId, luc, nguoi) {
  const p = await env.DB.prepare("SELECT * FROM kho_phieu_xuat WHERE id = ?").bind(phieuId).first();
  if (!p || p.loai !== "YC" || p.trang_thai !== "DA_DUYET") return null;
  const dong = (await khoPhieuDong(env, [phieuId])).get(phieuId) || [];
  if (!dong.length) return null;
  const { results: tonR } = await env.DB.prepare("SELECT label_code AS ma, SUM(ton) AS ton FROM kho_tem WHERE label_code IN (SELECT value FROM json_each(?)) AND ton > 0 GROUP BY label_code")
    .bind(JSON.stringify(dong.map((d) => d.ma)))
    .all();
  const ton = new Map((tonR || []).map((r) => [r.ma, khoR3(r.ton)]));
  const thieu = [];
  const het = [];
  for (const d of dong) {
    const con = khoR3(d.dinhMuc - d.daXuat);
    const t = ton.get(d.ma) || 0;
    const khoa = `XT:${phieuId}:${d.ma}`;
    if (con > 0.0005 && t < con - 0.0005) thieu.push({ khoa, ma: d.ma, ten: d.ten || "", dvt: d.dvt || "", con, ton: t, thieu: khoR3(con - t) });
    else het.push(khoa);
  }
  const moi = await khoZaloLocMoi(env, thieu, het);
  if (!moi.length) return null;
  // Bố cục dễ đọc trên điện thoại (5/11/2026): tiêu đề, thông tin phiếu từng dòng có nhãn, mỗi mã 1 khối đánh số (cần / tồn / thiếu
  // mỗi số 1 dòng), cuối cùng người + giờ. 6/11/2026: bỏ dòng tình trạng; SO của yêu cầu (dòng file, quá 6 thì "… và N SO nữa") +
  // người tạo yêu cầu (phiếu gộp: người tạo các yêu cầu gốc); kèm ảnh file gốc.
  const [{ results: soR }, { results: goc }] = await Promise.all([
    env.DB.prepare("SELECT text FROM kho_phieu_xuat_ct WHERE phieu_id = ? AND COALESCE(text, '') != '' ORDER BY stt").bind(phieuId).all(),
    env.DB.prepare("SELECT id, ma_phieu, created_by_name, file_id FROM kho_phieu_xuat WHERE gop_vao_id = ? ORDER BY ma_phieu").bind(phieuId).all(),
  ]);
  const sos = [...new Set((soR || []).map((r) => String(r.text).trim()))];
  const nguoiTao = [...new Set((goc.length ? goc : [p]).map((g) => g.created_by_name).filter(Boolean))].join(", ");
  const text = khoZaloTin(
    "⚠️ THIẾU VẬT TƯ KHI XUẤT",
    [
      ["Yêu cầu", p.ma_phieu],
      ["SO", sos.length > 6 ? `${sos.slice(0, 6).join(", ")} … và ${sos.length - 6} SO nữa` : sos.join(", ") || p.so],
      ["Người tạo yêu cầu", nguoiTao],
      ["Project", p.project],
      ["Đơn vị nhận", p.don_vi_nhan],
    ],
    moi.map((x) => ({
      ma: x.ma,
      ten: x.ten,
      dong: [
        ["Cần", `${khoSoLe(x.con)} ${x.dvt}`],
        ["Tồn kho", x.ton > 0.0005 ? `${khoSoLe(x.ton)} ${x.dvt}` : "0 – KHÔNG CÓ HÀNG"],
        ["Thiếu", x.ton > 0.0005 ? `${khoSoLe(x.thieu)} ${x.dvt}` : ""],
      ],
    })),
    "mã",
    [
      [luc === "duyet" ? "Người duyệt" : "Người xuất", nguoi],
      ["Lúc", khoZaloGio()],
    ],
    await khoZaloLinkTrang(env, "YC", phieuId, (goc.length ? goc : [p]).map((g) => g.file_id))
  );
  const may = khoMayChup(env);
  try {
    const maThieu = new Set(thieu.map((x) => x.ma));
    const kq = await khoZaloGui(env, "XUAT_THIEU", text, () => khoAnhYeuCau(env, may, p, goc || [], sos, maThieu));
    if (kq.ok) await khoZaloDanhDau(env, moi);
    return kq;
  } finally {
    await may.dong();
  }
}
// Tên vật tư ngắn cho tin nhắn (bỏ phần sau dấu _ đầu tiên, tối đa 40 ký tự); "mã tên" (không có tên thì chỉ mã).
const tenNganKho = (ten) => {
  const s = String(ten || "").split("_")[0].trim();
  return s.length > 40 ? `${s.slice(0, 39)}…` : s;
};
const khoZaloMa = (ma, ten) => [ma, tenNganKho(ten)].filter(Boolean).join(" – ");
// Ghép tin Zalo: tiêu đề; các dòng "Nhãn: giá trị" (bỏ dòng trống); mỗi mục 1 khối "1) mã – tên" + dòng thụt vào; ghi chú; cuối tin.
// Tối đa 12 mục, còn lại ghi "… và N <donVi> nữa".
function khoZaloTin(tieuDe, dau, muc, donVi, cuoi, ghiChu = "") {
  const nhan = (ds, thut = "") => ds.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "").map(([k, v]) => `${thut}${k}: ${v}`);
  const khoi = muc.slice(0, 12).map((m, i) => [`${i + 1}) ${khoZaloMa(m.ma, m.ten)}`, ...nhan(m.dong, "    ")].join("\n"));
  if (muc.length > 12) khoi.push(`… và ${muc.length - 12} ${donVi} nữa, xem trên web kho.`);
  return [[tieuDe, ...nhan(dau)].join("\n"), ...khoi, ghiChu, nhan(cuoi).join("\n")].filter(Boolean).join("\n\n");
}
// Link trong tin Zalo (9/11/2026): bot Zalo không gửi được file, không có nút, không chèn link sau chữ được → mỗi tin 1 link ngắn
// <trang>/api/kho/z/<10 ký tự ngẫu nhiên> mở trang nhỏ có nút: Mở chứng từ (/chung-tu, phải đăng nhập) / Mở yêu cầu (/duyet-xuat)
// + Tải file gốc (không cần đăng nhập — file chứng từ có cả giá, người dùng đã chọn vậy). Hết hạn sau 7 ngày.
const KHO_ZALO_LINK_NGAY = 7;
const KHO_MA_NGAN = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
// loai "PN" | "YC", dich = id phiếu, fileIds = file gốc (bỏ trống / trùng). Trả 1 dòng cho tin.
async function khoZaloLinkTrang(env, loai, dich, fileIds) {
  const files = [...new Set((fileIds || []).filter(Boolean))].slice(0, 8);
  const so = crypto.getRandomValues(new Uint8Array(10));
  const ma = [...so].map((b) => KHO_MA_NGAN[b % KHO_MA_NGAN.length]).join("");
  await env.DB.prepare(`INSERT INTO kho_zalo_link (id, loai, dich, files, het_han) VALUES (?, ?, ?, ?, datetime('now', '+${KHO_ZALO_LINK_NGAY} days'))`)
    .bind(ma, loai, dich, JSON.stringify(files))
    .run();
  const url = `${String(env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "")}/api/kho/z/${ma}`;
  const ten = loai === "YC" ? "Yêu cầu" : "Chứng từ";
  return `📄 ${files.length ? `${ten} + file gốc` : `Mở ${ten.toLowerCase()}`}: ${url}`;
}
// Trang nhỏ của link Zalo: đầu trang (tiêu đề, các dòng thông tin) + nút lớn (nút đầu màu chính).
function khoZaloTrangHtml(tieuDe, thongTin, nuts, ghiChu = "") {
  const dong = thongTin.filter(([, v]) => v).map(([k, v]) => `<div class="tt"><span>${khoHtml(k)}</span><b>${khoHtml(v)}</b></div>`).join("");
  const nut = nuts.map((n, i) => `<a class="nut${i ? " phu" : ""}" href="${khoHtml(n.href)}">${khoHtml(n.chu)}${n.phu ? `<small>${khoHtml(n.phu)}</small>` : ""}</a>`).join("");
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${khoHtml(tieuDe)}</title><style>
    body{margin:0;background:#F3F6F4;font:16px/1.45 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1D2420}
    main{max-width:460px;margin:0 auto;padding:20px 16px 32px}
    .the{background:#fff;border:1px solid #E3E8E5;border-radius:16px;padding:16px 18px;margin-bottom:16px}
    h1{font-size:20px;margin:0 0 10px;line-height:1.3}
    .tt{display:flex;gap:10px;justify-content:space-between;padding:5px 0;border-top:1px solid #EEF1EF;font-size:14.5px}
    .tt span{color:#5B6660}.tt b{text-align:right;font-weight:600}
    .nut{display:block;text-align:center;text-decoration:none;background:#0B6B3A;color:#fff;font-weight:700;font-size:17px;padding:15px 14px;border-radius:14px;margin-bottom:12px}
    .nut.phu{background:#fff;color:#0B6B3A;border:1.5px solid #0B6B3A}
    .nut small{display:block;font-weight:400;font-size:13px;opacity:.85;margin-top:2px;word-break:break-all}
    p{color:#5B6660;font-size:13.5px;margin:4px 2px}
  </style></head><body><main><div class="the"><h1>${khoHtml(tieuDe)}</h1>${dong}</div>${nut}${ghiChu ? `<p>${khoHtml(ghiChu)}</p>` : ""}</main></body></html>`;
}
// Dòng chứng từ bị chặn vì nhập thiếu → chờ 10 phút (kho_zalo_cho). Ghi lại số kho vừa gõ để báo nếu vẫn chưa nhập đủ.
async function khoZaloChoNhap(env, phieuId, thuTu, ma, th, nguoi) {
  await env.DB.prepare(
    `INSERT INTO kho_zalo_cho (khoa, phieu_id, thu_tu, ma, sl, thuc, thieu, dv, nguoi, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(khoa) DO UPDATE SET sl = excluded.sl, thuc = excluded.thuc, thieu = excluded.thieu, dv = excluded.dv, nguoi = excluded.nguoi`
  )
    .bind(`NT:${phieuId}:${thuTu}`, phieuId, thuTu, ma, th.sl, th.thuc, th.thieu, th.dv || "", nguoi || "")
    .run();
}
// Tin "NHẬP THIẾU SO VỚI CHỨNG TỪ" của 1 chứng từ: ds = các dòng { khoa, ma, ten, sl, thuc, thieu, dv, nguoi }; dongDo = thứ tự các dòng
// tô đỏ trên ảnh. bao (9/11/2026, nút Báo thiếu lên nhóm): { nguoi, ghiChu } — kho bấm báo, ghi "Kho đếm" + người báo + ghi chú.
// Gửi được thì đánh dấu đã báo (NT:<phiếu>:<dòng> → số thiếu).
async function khoZaloGuiNhapThieu(env, may, pid, ds, dongDo, bao = null) {
  const p = await env.DB.prepare("SELECT id, ma_phieu, so_chung_tu, ncc_ten, ncc_ma, created_by_name, file_id FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
  // Dòng Excel của các dòng còn thiếu trên chứng từ (tô đỏ trên ảnh) — mọi dòng đang thiếu của phiếu, không chỉ dòng báo mới.
  const { results: dx } = await env.DB.prepare("SELECT d.dong_excel FROM kho_phieu_nhap_dong d WHERE d.phieu_id = ? AND d.thu_tu IN (SELECT value FROM json_each(?))")
    .bind(pid, JSON.stringify(dongDo))
    .all();
  const text = khoZaloTin(
    "⚠️ NHẬP THIẾU SO VỚI CHỨNG TỪ",
    [
      ["Invoice", p && p.so_chung_tu],
      ["NCU", p && (p.ncc_ten || p.ncc_ma)],
      ["Người tải chứng từ", p && p.created_by_name],
      ["Phiếu nhập", p && p.ma_phieu],
    ],
    ds.map((x) => ({
      ma: x.ma,
      ten: x.ten,
      dong: [
        ["Chứng từ", `${khoSoLe(x.sl)} ${x.dv}`],
        [bao ? "Kho đếm" : "Thực nhập", `${khoSoLe(x.thuc)} ${x.dv}`],
        ["Thiếu", `${khoSoLe(x.thieu)} ${x.dv}`],
      ],
    })),
    "dòng",
    [
      [bao ? "Người báo" : "Người nhập", bao ? bao.nguoi : [...new Set(ds.map((x) => x.nguoi).filter(Boolean))].join(", ")],
      ["Ghi chú", bao && bao.ghiChu],
      ["Lúc", khoZaloGio()],
    ],
    p ? await khoZaloLinkTrang(env, "PN", pid, [p.file_id]) : ""
  );
  const kq = await khoZaloGui(env, "NHAP_THIEU", text, p ? () => khoAnhChungTu(env, may, p, (dx || []).map((r) => Number(r.dong_excel) || 0)) : null);
  if (kq.ok) await khoZaloDanhDau(env, ds);
  return kq;
}
// Lượt quét 10 phút: dòng chờ đã quá 10 phút — dòng đã nhập đủ (mọi tem đã có số, tổng không thiếu) thì bỏ; còn thiếu thì báo (gộp theo
// chứng từ), cùng dòng chỉ báo lại khi số thiếu đổi.
// Dòng chứng từ đã nhập đủ chưa: mọi tem đã có số và tổng không thiếu so với file (dòng đã xoá = đủ).
async function khoDongNhapDu(env, phieuId, thuTu) {
  const [d, tl] = await Promise.all([
    env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu = ?").bind(phieuId, thuTu).first(),
    env.DB.prepare("SELECT nhap_total, dvt FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ?").bind(phieuId, thuTu).all(),
  ]);
  const tems = tl.results || [];
  const duSo = tems.length && tems.every((t) => Number(t.nhap_total) > 0);
  // Đơn vị tem đã nhập (nút Đổi đơn vị 7/11/2026: PRS, KG… so thẳng với file cùng đơn vị; M → mét / yard như cũ).
  const dvTem = tems.length && !khoLaMet(tems[0].dvt) ? tems[0].dvt : "M";
  return { d, du: !d || (duSo && !khoThieuDong(d, tems.reduce((n, t) => n + Number(t.nhap_total), 0), dvTem)) };
}
async function khoZaloQuetNhap(env) {
  const { results: cho } = await env.DB.prepare(`SELECT * FROM kho_zalo_cho WHERE created_at <= datetime('now', '-${KHO_ZALO_PHUT_NHAP} minutes') ORDER BY created_at LIMIT 200`).all();
  if (!(cho || []).length) return { bao: 0 };
  const xong = [];
  const conThieu = [];
  for (const c of cho) {
    const { d, du } = await khoDongNhapDu(env, c.phieu_id, c.thu_tu);
    xong.push(c.khoa);
    if (!du) conThieu.push({ ...c, ten: (d && (d.ten || d.ten_ct)) || "", thieu: c.thieu });
  }
  await env.DB.prepare("DELETE FROM kho_zalo_cho WHERE khoa IN (SELECT value FROM json_each(?))").bind(JSON.stringify(xong)).run();
  const moi = await khoZaloLocMoi(env, conThieu, []);
  let bao = 0;
  const theoPhieu = new Map();
  for (const x of moi) theoPhieu.set(x.phieu_id, [...(theoPhieu.get(x.phieu_id) || []), x]);
  // 1 trình duyệt chụp cho cả lượt quét (gói miễn phí giới hạn số lần mở trình duyệt mỗi phút).
  const may = khoMayChup(env);
  try {
    for (const [pid, ds] of theoPhieu) {
      const dongDo = conThieu.filter((x) => x.phieu_id === pid).map((x) => x.thu_tu);
      if ((await khoZaloGuiNhapThieu(env, may, pid, ds, dongDo)).ok) bao++;
    }
  } finally {
    await may.dong();
  }
  return { bao };
}

// Tem in bằng "Dán dữ liệu" (21/11/2026): tem chưa nhập kho đi theo vị trí của mã trong danh sách tồn kho (vị trí đã gán theo file
// kệ) — tem mới in có vị trí ngay, mã đổi ô thì tem chưa nhập đổi theo. Chỉ mã có đúng 1 vị trí; không đụng tem người dùng đã
// tự cất / chuyển bằng app (có giao dịch CHUYEN có mã NV). Không ghi giao dịch.
async function khoGanViTriTemDan(env) {
  const r = await env.DB.prepare(
    `UPDATE kho_tem SET vi_tri = (SELECT MIN(k.vi_tri) FROM kho_ton_kho k WHERE k.ma = kho_tem.label_code AND COALESCE(k.vi_tri, '') != ''),
       updated_at = CURRENT_TIMESTAMP
     WHERE nhap_total = 0
       AND phieu_nhap_id IN (SELECT id FROM kho_phieu_nhap WHERE nguon = 'DAN')
       AND (SELECT COUNT(DISTINCT k.vi_tri) FROM kho_ton_kho k WHERE k.ma = kho_tem.label_code AND COALESCE(k.vi_tri, '') != '') = 1
       AND COALESCE(vi_tri, '') != (SELECT MIN(k.vi_tri) FROM kho_ton_kho k WHERE k.ma = kho_tem.label_code AND COALESCE(k.vi_tri, '') != '')
       AND NOT EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.tem_id = kho_tem.id AND g.loai = 'CHUYEN' AND g.emp_code IS NOT NULL)`
  ).run();
  return { soTem: (r.meta && r.meta.changes) || 0 };
}
// Lượt quét 10 phút (cron */10): nhập thiếu đã chờ 10 phút, nhắc yêu cầu chờ duyệt, tóm tắt cuối ngày — phần nào lỗi không chặn phần khác.
async function khoZaloQuet(env) {
  await khoEnsureTables(env);
  const kq = {};
  for (const [k, f] of [
    ["tuNhap", khoTuNhapBaoThieuQuet],
    ["nhap", khoZaloQuetNhap],
    ["xong", khoZaloQuetXong],
    ["duyet", khoZaloNhacDuyet],
    ["tomTat", khoZaloTomTat],
    ["temDan", khoGanViTriTemDan],
  ]) {
    try {
      kq[k] = await f(env);
    } catch (e) {
      console.warn(`[kho] zalo ${k}`, e && e.message);
      kq[k] = { loi: String((e && e.message) || e) };
    }
  }
  return kq;
}
// Lượt cron: các chứng từ còn dòng đã báo thiếu → tự nhập dòng nay đã đủ (sửa chứng từ trước 13/11/2026, hoặc lần tự nhập lúc sửa bị
// lỗi). Chạy trước khoZaloQuetXong để tin ✅ đi luôn trong cùng lượt.
async function khoTuNhapBaoThieuQuet(env) {
  const { results } = await env.DB.prepare("SELECT DISTINCT phieu_id FROM kho_pn_bao_thieu LIMIT 100").all();
  const cho = [];
  const ctx = { waitUntil: (p) => cho.push(p) };
  let n = 0;
  for (const r of results || []) n += (await khoTuNhapBaoThieu(env, ctx, r.phieu_id, null)).length;
  await Promise.allSettled(cho);
  return { tuNhap: n };
}
// Dòng đã báo nhập thiếu (dấu NT:<phiếu>:<dòng>) nay đã xong hẳn → 1 tin ✅ mỗi chứng từ (9/11/2026), ghi cách xử lý: nhận thiếu
// đã xác nhận (và kho đã nhập), chứng từ đã sửa (sau lúc báo), kho đã nhập đủ, hoặc dòng đã xoá khỏi chứng từ; rồi xoá dấu.
// Chứng từ đã bị xoá: bỏ dấu, không báo.
async function khoZaloQuetXong(env) {
  const { results: nt } = await env.DB.prepare("SELECT khoa, updated_at FROM kho_zalo_da_bao WHERE khoa LIKE 'NT:%'").all();
  const xong = new Map();
  for (const r of nt || []) {
    const m = String(r.khoa).match(/^NT:(.+):(\d+)$/);
    if (!m) continue;
    const { d, du } = await khoDongNhapDu(env, m[1], Number(m[2]));
    if (du) xong.set(m[1], [...(xong.get(m[1]) || []), { khoa: r.khoa, tt: Number(m[2]), d, luc: r.updated_at }]);
  }
  const boDau = async (ds) => {
    await env.DB.prepare("DELETE FROM kho_zalo_da_bao WHERE khoa IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ds.map((x) => x.khoa))).run();
    for (const x of ds) await env.DB.prepare("DELETE FROM kho_pn_bao_thieu WHERE phieu_id = ? AND thu_tu = ?").bind(x.khoa.split(":")[1], x.tt).run();
  };
  let bao = 0;
  for (const [pid, ds] of xong) {
    const p = await env.DB.prepare("SELECT id, ma_phieu, so_chung_tu, ncc_ten, ncc_ma FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
    if (!p) {
      await boDau(ds);
      continue;
    }
    const muc = [];
    for (const x of ds) {
      if (!x.d) {
        muc.push({ ma: `Dòng ${x.tt}`, ten: "", dong: [["Cách xử lý", "dòng đã xoá khỏi chứng từ"]] });
        continue;
      }
      const goc = x.d.sl_goc != null;
      const slFile = goc ? Number(x.d.sl_goc) : Number(x.d.sl);
      const dv = (goc ? x.d.dvt_goc || x.d.dvt : x.d.dvt) || "";
      const soDv = (v) => `${khoSoLe(v)}${dv ? ` ${dv}` : ""}`;
      const [nhap, tong, sua] = await Promise.all([
        env.DB.prepare(
          `SELECT g.emp_name, g.ghi_chu FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id
           WHERE t.phieu_nhap_id = ? AND t.phieu_nhap_dong = ? AND g.loai = 'NHAP' ORDER BY g.created_at DESC LIMIT 1`
        ).bind(pid, x.tt).first(),
        env.DB.prepare("SELECT SUM(nhap_total) AS n, MAX(dvt) AS dvt FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ?").bind(pid, x.tt).first(),
        env.DB.prepare(
          `SELECT emp_name FROM kho_phieu_nhap_sua WHERE phieu_id = ? AND created_at >= ?
             AND noi_dung NOT LIKE 'Xác nhận nhận thiếu%' AND noi_dung NOT LIKE 'Huỷ xác nhận nhận thiếu%' ORDER BY created_at DESC LIMIT 1`
        ).bind(pid, x.luc).first(),
      ]);
      const thucNhap = tong && tong.n != null ? `${khoSoLe(tong.n)}${tong.dvt ? ` ${tong.dvt}` : ""}` : "";
      // Tự nhập theo số đã báo thiếu (13/11/2026) → ghi rõ để nhóm biết kho không gõ lại.
      const tuNhap = nhap && String(nhap.ghi_chu || "").startsWith("Tự nhập theo số ");
      const nguoiNhap = ((nhap && nhap.emp_name) || "") + (tuNhap ? " (tự nhập theo số đã báo)" : "");
      const dong =
        x.d.nhan_thieu_sl != null
          ? [
              ["Cách xử lý", "nhận thiếu đã xác nhận"],
              ["Trên file", soDv(slFile)],
              ["Số nhận", soDv(Number(x.d.nhan_thieu_sl))],
              ["Thiếu", soDv(khoR3(slFile - Number(x.d.nhan_thieu_sl)))],
              ["Ghi chú", x.d.nhan_thieu_ghi_chu],
              ["Người xác nhận", x.d.nhan_thieu_by],
              ["Kho đã nhập", [thucNhap, nguoiNhap].filter(Boolean).join(", ")],
            ]
          : sua
            ? [
                ["Cách xử lý", "chứng từ đã sửa"],
                ["Trên file (sau sửa)", soDv(slFile)],
                ["Người sửa", sua.emp_name],
                ["Kho đã nhập", [thucNhap, nguoiNhap].filter(Boolean).join(", ")],
              ]
            : [
                ["Cách xử lý", "kho đã nhập đủ"],
                ["Trên file", soDv(slFile)],
                ["Thực nhập", thucNhap],
                ["Người nhập", nguoiNhap],
              ];
      muc.push({ ma: x.d.ma, ten: x.d.ten || x.d.ten_ct || "", dong });
    }
    const text = khoZaloTin(
      "✅ ĐÃ XỬ LÝ NHẬP THIẾU",
      [
        ["Invoice", p.so_chung_tu],
        ["NCU", p.ncc_ten || p.ncc_ma],
        ["Phiếu nhập", p.ma_phieu],
      ],
      muc,
      "dòng",
      [["Lúc", khoZaloGio()]]
    );
    const kq = await khoZaloGui(env, "NHAP_XONG", text);
    if (kq.ok) {
      await boDau(ds);
      bao++;
    }
  }
  return { bao };
}
// Giờ Việt Nam lúc này: ngày (YYYY-MM-DD), thứ (0 = chủ nhật), phút trong ngày. KHO_ZALO_GIO_THU (chỉ khi thử trên máy, VD
// "2026-11-09T16:35:00+07:00") thay giờ thật cho phần giờ làm / giờ tóm tắt.
function khoVnNay(env) {
  const t = env && env.KHO_ZALO_GIO_THU ? Date.parse(env.KHO_ZALO_GIO_THU) : Date.now();
  const d = new Date(t + 7 * 3600 * 1000);
  return { ngay: d.toISOString().slice(0, 10), thu: d.getUTCDay(), phut: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
const khoGioLam = (n) => n.thu >= 1 && n.thu <= 6 && n.phut >= 7 * 60 && n.phut < 17 * 60;
const khoUtcMs = (s) => Date.parse(`${String(s || "").replace(" ", "T")}Z`);
// "2 giờ 15 phút", "1 ngày 3 giờ" — từ lúc s (giờ UTC trong D1) tới giờ.
function khoDaCho(s) {
  const p = Math.max(0, Math.round((Date.now() - khoUtcMs(s)) / 60000));
  const ngay = Math.floor(p / 1440);
  const gio = Math.floor((p % 1440) / 60);
  return ngay ? `${ngay} ngày ${gio} giờ` : gio ? `${gio} giờ${p % 60 ? ` ${p % 60} phút` : ""}` : `${p} phút`;
}
// Yêu cầu xuất chờ duyệt quá 2 giờ → nhắc nhóm kho 1 lần (dấu CD:<id>), chỉ trong giờ làm. Nhiều yêu cầu cùng lượt: 1 tin.
async function khoZaloNhacDuyet(env) {
  if (!khoGioLam(khoVnNay(env))) return { nhac: 0 };
  const { results } = await env.DB.prepare(
    `SELECT x.id, x.ma_phieu, x.project, x.created_by_name, x.created_at,
            (SELECT COUNT(*) FROM kho_phieu_xuat_dong d WHERE d.phieu_id = x.id) AS so_ma
     FROM kho_phieu_xuat x
     WHERE x.loai = 'YC' AND x.trang_thai = 'NHAP' AND x.created_at <= datetime('now', '-${KHO_ZALO_GIO_DUYET} hours')
       AND NOT EXISTS (SELECT 1 FROM kho_zalo_da_bao b WHERE b.khoa = 'CD:' || x.id)
     ORDER BY x.created_at LIMIT 30`
  ).all();
  const ds = results || [];
  if (!ds.length) return { nhac: 0 };
  const { results: soR } = await env.DB.prepare(
    "SELECT phieu_id, text FROM kho_phieu_xuat_ct WHERE phieu_id IN (SELECT value FROM json_each(?)) AND COALESCE(text, '') != '' ORDER BY stt"
  ).bind(JSON.stringify(ds.map((p) => p.id))).all();
  const sos = new Map();
  for (const r of soR || []) sos.set(r.phieu_id, (sos.get(r.phieu_id) || new Set()).add(String(r.text).trim()));
  const soText = (id) => {
    const a = [...(sos.get(id) || [])];
    return a.length > 4 ? `${a.slice(0, 4).join(", ")} … và ${a.length - 4} SO nữa` : a.join(", ");
  };
  const link = `${String(env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "")}/duyet-xuat`;
  const text = khoZaloTin(
    `⏰ ${ds.length > 1 ? `${ds.length} YÊU CẦU XUẤT` : "YÊU CẦU XUẤT"} CHỜ DUYỆT QUÁ ${KHO_ZALO_GIO_DUYET} GIỜ`,
    [],
    ds.map((p) => ({
      ma: p.ma_phieu,
      ten: "",
      dong: [
        ["SO", soText(p.id)],
        ["Project", p.project],
        ["Người tạo", p.created_by_name],
        ["Số mã", p.so_ma],
        ["Tạo lúc", khoZaloGio(khoUtcMs(p.created_at))],
        ["Đã chờ", khoDaCho(p.created_at)],
      ],
    })),
    "yêu cầu",
    [["Lúc", khoZaloGio()]],
    `Người duyệt vào ${link} để duyệt hoặc trả lại.`
  );
  const kq = await khoZaloGui(env, "NHAC_DUYET", text);
  if (kq.ok) await khoZaloDanhDau(env, ds.map((p) => ({ khoa: `CD:${p.id}`, thieu: 1 })));
  return { nhac: kq.ok ? ds.length : 0, loi: kq.loi || undefined };
}
// Tóm tắt cuối ngày → nhóm kho, 16h30 thứ 2 – thứ 7 (lượt quét đầu tiên từ 16h30 tới 18h; mỗi ngày 1 lần, kho_cron zalo-tom-tat).
async function khoZaloTomTat(env) {
  const n = khoVnNay(env);
  if (!(n.thu >= 1 && n.thu <= 6 && n.phut >= 16 * 60 + 30 && n.phut < 18 * 60)) return { tomTat: false };
  const done = await env.DB.prepare("SELECT last_date FROM kho_cron WHERE job = 'zalo-tom-tat'").first();
  if (done && done.last_date === n.ngay) return { tomTat: false };
  await env.DB.prepare("INSERT INTO kho_cron (job, last_date) VALUES ('zalo-tom-tat', ?) ON CONFLICT(job) DO UPDATE SET last_date = excluded.last_date").bind(n.ngay).run();
  const [d, th, nm] = n.ngay.split("-").map(Number).reverse();
  const text = await khoZaloTomTatText(env, n.ngay, `📋 TÓM TẮT KHO NGÀY ${d}.${th}.${nm}`, `Xem chi tiết trên web kho. Gửi lúc ${khoZaloGio()}`);
  const kq = await khoZaloGui(env, "TOM_TAT", text);
  return { tomTat: kq.ok, loi: kq.loi || undefined };
}
// Nội dung tin tóm tắt của ngày `ngay` (YYYY-MM-DD giờ VN): dùng cho tin 16h30 và câu hỏi "@Bot hôm nay" (13/11/2026).
async function khoZaloTomTatText(env, ngay, tieuDe, cuoi) {
  const n = { ngay };
  const mot = (sql, ...b) => env.DB.prepare(sql).bind(...b).first();
  const nhieu = async (sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results || [];
  const homNay = (cot) => `date(${cot}, '+7 hours') = ?`;
  const [ct, nhap, xuat, duyet, cho, chuaXuat, chuaNhap, inLai, nt] = await Promise.all([
    mot(`SELECT COUNT(*) AS n FROM kho_phieu_nhap WHERE ${homNay("created_at")}`, n.ngay),
    mot(`SELECT COUNT(DISTINCT tem_id) AS n FROM kho_giao_dich WHERE loai = 'NHAP' AND ${khoKhongDc()} AND ${homNay("created_at")}`, n.ngay),
    mot(`SELECT COUNT(DISTINCT tem_id) AS n FROM kho_giao_dich WHERE loai = 'XUAT' AND ${homNay("created_at")}`, n.ngay),
    mot(`SELECT COUNT(*) AS n FROM kho_phieu_xuat WHERE loai = 'YC' AND duyet_at IS NOT NULL AND ${homNay("duyet_at")}`, n.ngay),
    nhieu("SELECT ma_phieu FROM kho_phieu_xuat WHERE loai = 'YC' AND trang_thai = 'NHAP' ORDER BY created_at"),
    nhieu("SELECT id, ma_phieu FROM kho_phieu_xuat WHERE loai = 'YC' AND trang_thai = 'DA_DUYET' ORDER BY created_at"),
    mot("SELECT COUNT(*) AS n, COUNT(DISTINCT phieu_nhap_id) AS p FROM kho_tem WHERE phieu_nhap_id IS NOT NULL AND nhap_total = 0 AND xuat_total = 0"),
    mot("SELECT COUNT(*) AS n, COUNT(DISTINCT phieu_nhap_id) AS p FROM kho_tem WHERE can_in_lai IS NOT NULL"),
    nhieu("SELECT khoa FROM kho_zalo_da_bao WHERE khoa LIKE 'NT:%'"),
  ]);
  // Dòng chứng từ đã báo nhập thiếu (dấu NT:<phiếu>:<dòng>) mà vẫn chưa đủ.
  const ntMo = [];
  for (const r of nt) {
    const m = String(r.khoa).match(/^NT:(.+):(\d+)$/);
    if (m && !(await khoDongNhapDu(env, m[1], Number(m[2]))).du) ntMo.push(m[1]);
  }
  const ctThieu = ntMo.length
    ? await nhieu("SELECT DISTINCT COALESCE(NULLIF(so_chung_tu, ''), ma_phieu) AS so FROM kho_phieu_nhap WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify([...new Set(ntMo)]))
    : [];
  // Mã của yêu cầu đã duyệt còn cần xuất mà tồn kho không đủ.
  let maThieu = 0;
  const ycThieu = new Set();
  if (chuaXuat.length) {
    const dongs = await khoPhieuDong(env, chuaXuat.map((p) => p.id));
    const mas = [...new Set([...dongs.values()].flat().map((d) => d.ma))];
    const ton = new Map(
      (await nhieu("SELECT label_code AS ma, SUM(ton) AS ton FROM kho_tem WHERE label_code IN (SELECT value FROM json_each(?)) AND ton > 0 GROUP BY label_code", JSON.stringify(mas))).map((r) => [r.ma, khoR3(r.ton)])
    );
    for (const [pid, ds] of dongs) {
      for (const d of ds) {
        const con = khoR3(d.dinhMuc - d.daXuat);
        if (con > 0.0005 && (ton.get(d.ma) || 0) < con - 0.0005) {
          maThieu++;
          ycThieu.add(pid);
        }
      }
    }
  }
  const ke = (a, k = 4) => (a.length ? ` (${a.slice(0, k).join(", ")}${a.length > k ? ` … và ${a.length - k} nữa` : ""})` : "");
  const so = (r) => Number((r && r.n) || 0);
  return [
    tieuDe,
    [
      "Hôm nay:",
      `- Chứng từ tải lên: ${so(ct)}`,
      `- Tem nhập kho: ${so(nhap)} tem`,
      `- Xuất kho: ${so(xuat)} tem`,
      `- Yêu cầu xuất đã duyệt: ${so(duyet)}`,
    ].join("\n"),
    [
      "Còn tồn:",
      `- Yêu cầu chờ duyệt: ${cho.length}${ke(cho.map((r) => r.ma_phieu))}`,
      `- Yêu cầu đã duyệt chưa xuất đủ: ${chuaXuat.length}${ke(chuaXuat.map((r) => r.ma_phieu))}`,
      `- Tem đã in chưa nhập kho: ${so(chuaNhap)} tem${so(chuaNhap) ? `, ${Number(chuaNhap.p || 0)} chứng từ` : ""}`,
    ].join("\n"),
    [
      "Thiếu còn mở:",
      `- Dòng chứng từ nhập thiếu: ${ntMo.length}${ke(ctThieu.map((r) => r.so))}`,
      `- Mã thiếu tồn khi xuất: ${maThieu ? `${maThieu} mã, ở ${ycThieu.size} yêu cầu` : 0}`,
    ].join("\n"),
    `Tem cần in lại: ${so(inLai)} tem${so(inLai) ? `, ${Number(inLai.p || 0)} chứng từ` : ""}`,
    cuoi,
  ].join("\n\n");
}
// ---- Hỏi bot Zalo (13/11/2026): người trong nhóm kho / nhóm kiểm kê tag bot rồi hỏi → bot trả lời. CHỈ TRA CỨU, không nhập /
// xuất / sửa gì. Zalo đẩy tin về webhook /api/kho/zalo-hook (bật ở Cài đặt → Thông báo Zalo → "Trả lời khi tag": setWebhook kèm
// mã bí mật kho_cai_dat zalo_hoi_bi_mat, Zalo gửi lại trong header X-Bot-Api-Secret-Token). Bật webhook thì getUpdates (Tìm nhóm
// kiểu cũ) không dùng được → nhóm bot thấy được ghi ngay lúc nhận tin (kho_zalo_nhom).
// Câu lệnh cố định (khoHoiHieu) trả lời ngay, không dùng AI. Câu khác → Workers AI chỉ đổi câu hỏi thành 1 câu lệnh (số liệu luôn
// lấy từ hệ thống, cuối tin ghi "Bot hiểu là: …"); hỏi ngoài kho thì AI trả lời ngắn, không được bịa số. Chỉ trả lời trong nhóm kho
// / nhóm kiểm kê đã chọn; mỗi người tối đa KHO_ZALO_HOI_PHUT câu / phút. Nhật ký kho_zalo_hoi (id = message_id của Zalo → Zalo gửi
// lại cùng tin thì không trả lời 2 lần; 10 câu gần nhất hiện ở Cài đặt).
const KHO_ZALO_HOI_PHUT = 5;
const KHO_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const khoHoiBoDau = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
const khoHoiYd = (m) => Math.round((Number(m || 0) / 0.9144) * 100) / 100;
// "12,5 M (≈ 13,67 YD)" — mét kèm yard (kho đếm bằng yard); đơn vị khác giữ nguyên.
const khoHoiSo = (v, dvt) => {
  const s = `${khoSoLe(v)} ${dvt || "M"}`.trim();
  return khoLaMet(dvt) && Number(v) ? `${s} (≈ ${khoSoLe(khoHoiYd(v))} YD)` : s;
};
const khoHoiLuc = (s) => (s ? khoZaloGio(khoUtcMs(s)) : "");
const khoHoiBangNhau = (a, b) => {
  const x = String(a || "");
  const y = String(b || "");
  let khac = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) khac |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return !khac && !!y;
};
const KHO_HOI_HUONG_DAN = [
  "🤖 BOT KHO VT MẪU – TAG BOT RỒI HỎI (chỉ tra cứu)",
  [
    "📦 @Bot tồn P12SL38326 → tồn bao nhiêu, mấy tem, nằm kệ nào",
    "📍 @Bot P12SL38326 ở đâu",
    "🗄️ @Bot kệ K1 T2 → tầng đó đang có những mã gì",
    "🏷️ @Bot tem AB12CD34 → 1 tem còn bao nhiêu, ai nhập / xuất lần cuối",
    "📄 @Bot phiếu PN-12112026-06 → chứng từ nhập đủ chưa, dòng nào thiếu",
    "⏳ @Bot chờ duyệt → yêu cầu xuất đang chờ duyệt",
    "⚠️ @Bot thiếu → hàng nhập thiếu / xuất thiếu còn mở",
    "🖨️ @Bot chưa nhập → tem in rồi mà chưa nhập kho",
    "📋 @Bot hôm nay → tóm tắt kho từ sáng tới giờ",
    "🏆 @Bot ai chăm nhất → bảng vàng nhập / xuất hôm nay (thêm \"tuần\" để xem 7 ngày)",
    "🔥 @Bot xuất nhiều nhất → 5 mã xuất nhiều nhất 7 ngày",
    "📄 @Bot ai tải chứng từ nhiều nhất → 7 ngày (thêm \"hôm nay\" / \"tháng\")",
    "🕵️ @Bot kệ nào lâu chưa kiểm kê",
    "🔎 @Bot tìm da đen Tong Hong → tìm theo tên / màu / NCC",
    "🧮 @Bot 5 yard bằng mấy mét",
    "🈶 @Bot dịch: <nội dung> → sang tiếng Trung (thêm \"phồn thể\" / \"tiếng Anh\"; gõ chữ Trung thì dịch sang tiếng Việt)",
  ].join("\n"),
  "Hoặc hỏi tự nhiên, ví dụ: \"@Bot mã da đen của Tong Hong còn bao nhiêu?\" — bot dùng AI hiểu câu hỏi, số liệu vẫn lấy từ hệ thống kho.",
].join("\n\n");
// Bỏ phần tag bot ("@Bot Kho VT Mẫu") khỏi câu hỏi.
function khoHoiBoTag(text, botTen) {
  let s = String(text || "").normalize("NFC");
  if (botTen) s = s.replace(new RegExp(`@${String(botTen).normalize("NFC").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "gi"), " ");
  s = s.replace(/^\s*@\S+(?:\s+(?:kho|vt|vtm|mẫu|mau|bot|vật|tư|vat|tu))*/i, " ");
  return s.replace(/\s+/g, " ").trim();
}
// Hiểu câu lệnh cố định → { lenh, ... } hoặc null (không hiểu → hỏi AI).
const KHO_HOI_TU_THUONG = new Set(["ton", "kho", "con", "bao", "nhieu", "o", "dau", "vi", "tri", "ma", "sap", "cua", "la", "nao", "co", "khong", "hang", "vat", "tu"]);
function khoHoiHieu(cau) {
  const goc = String(cau || "").normalize("NFC").trim();
  const k = khoHoiBoDau(goc).replace(/\s+/g, " ").trim();
  const up = goc.toUpperCase();
  const co = (re) => re.test(k);
  // Dịch (14/11/2026): "dịch: …", "dịch sang tiếng Anh: …", "dịch phồn thể: …". Không ghi đích: chữ Hán → tiếng Việt, còn lại → Trung giản thể.
  if (/^dich(\s|:|$)/.test(k)) {
    const k2 = k.replace(":", " : ").replace(/\s+/g, " ").trim();
    const g2 = goc.replace(/\s+/g, " ").replace(":", " : ").replace(/\s+/g, " ").trim();
    const dau = k2.match(
      /^dich(?: (?:giup|ho|giup minh|cau nay|doan nay))*(?: (?:sang|qua|ra))?(?: (?:tieng|chu))?(?: (trung phon the|trung gian the|hoa phon the|phon the|gian the|anh|trung|hoa|viet|english|chinese))?(?: :)?/
    );
    const soChu = dau[0].split(" ").length;
    const noiDung = g2.split(" ").slice(soChu).join(" ").replace(/^[\s:–-]+/, "").replace(/ : /, ": ").trim();
    const dich = dau[1] || "";
    const den = /anh|english/.test(dich) ? "en" : /viet/.test(dich) ? "vi" : /phon the/.test(dich) ? "zh-Hant" : dich ? "zh-Hans" : /[\u3400-\u9fff]/.test(noiDung) ? "vi" : "zh-Hans";
    return { lenh: "dich", den, noiDung: noiDung.slice(0, 800) };
  }
  if (!k || co(/^(huong dan|help|menu|lenh|giup|hi|hello|xin chao|chao|bot lam duoc gi|\?+)(\s|$|[?!.])/)) return { lenh: "huongDan" };
  const doi = k.match(/(\d+(?:[.,]\d+)?)\s*(yard|yds|yd|y|met|m)\b/);
  if (doi && co(/(bang|doi|=|ra |may|bao nhieu|la)/) && !/[a-z]\d{2}[a-z]/.test(k)) {
    return { lenh: "doiDonVi", so: Number(doi[1].replace(",", ".")), tu: /^y/.test(doi[2]) ? "YD" : "M" };
  }
  // Ai tải chứng từ nhiều nhất (14/11/2026) — trước "phiếu / chứng từ <số>" để "chứng từ nhiều nhất" không thành số chứng từ.
  if (co(/(tai|up|upload|day|dan|nhap)( len)? (chung tu|ct|invoice|phieu nhap)|chung tu nhieu nhat|nhieu chung tu/) && co(/(^ai |nhieu nhat|top|xep hang|bxh|nhieu chung tu)/)) {
    return { lenh: "topCt", ky: co(/hom nay|ngay nay/) ? "ngay" : co(/thang|30 ngay/) ? "thang" : "tuan" };
  }
  const phieu = up.match(/\b(?:PN|PX|YC|XK)-[A-Z0-9-]{3,40}/) || (co(/^(phieu|chung tu|ct)\s+\S/) && up.replace(/^\S+(\s+TỪ)?\s+/, "").match(/^[A-Z0-9][A-Z0-9./-]{2,40}/));
  if (phieu) return { lenh: "phieu", phieu: phieu[0] };
  const tem = up.match(/\bTEM\s+([A-Z0-9]{8})\b/);
  if (tem) return { lenh: "tem", tem: tem[1] };
  // Mã SAP: chữ + số, 6–18 ký tự (P12SL38326, P12SS1F126).
  const ma = (up.match(/[A-Z0-9]+/g) || []).find((t) => t.length >= 6 && t.length <= 18 && /[A-Z]/.test(t) && /\d/.test(t) && /^[A-Z]/.test(t));
  // Lệnh theo chữ khoá chỉ bắt ở câu ngắn (≤ 7 chữ); câu dài để AI hiểu ("hôm nay thời tiết sao…" không phải tóm tắt kho).
  if (k.split(" ").length <= 7 && !ma) {
    if (co(/cho duyet/)) return { lenh: "choDuyet" };
    if (co(/kiem ke/)) return { lenh: "kiemKe" };
    if (co(/(ai cham|cham nhat|cham chi|cham lam|sieng|bang vang|xep hang|bxh|ai nhap nhieu|ai xuat nhieu|top nguoi|lam nhieu nhat|nang suat|gioi nhat)/)) return { lenh: "top", tuan: co(/tuan|7 ngay/) };
    if (co(/(xuat|nhap) nhieu nhat|top (ma|xuat|nhap)|ma (xuat|nhap) nhieu/)) return { lenh: "topMa", loai: co(/nhap nhieu|top nhap|ma nhap/) ? "NHAP" : "XUAT" };
    if (co(/chua nhap/)) return { lenh: "chuaNhap" };
    if (co(/^(kho )?(hom nay|tom tat|bao cao ngay)( kho)?( the nao| ra sao| sao)?[?!. ]*$/)) return { lenh: "homNay" };
    if (co(/thieu/)) return { lenh: "thieu" };
  }
  const ke = k.match(/(?:^|\s)(?:ke\s*)?k\s?(\d{1,3})(?:\s*(?:t|tang)\s?(\d{1,2}))?(?:\s*o\s?(\d{1,2}))?(?=\s|$|[?.,!])/) || k.match(/(?:^|\s)ke\s+(\d{1,3})(?:\s*(?:t|tang)\s?(\d{1,2}))?(?:\s*o\s?(\d{1,2}))?(?=\s|$|[?.,!])/);
  if (ke) return { lenh: "ke", ke: `K${ke[1]}${ke[2] ? ` T${ke[2]}` : ""}${ke[3] ? ` Ô${ke[3]}` : ""}` };
  if (ma) return { lenh: "ton", ma };
  const tim = k.match(/^tim(?: kiem)?\s+(.+)$/);
  if (tim) return { lenh: "tim", tuKhoa: goc.replace(/^\S+(\s+kiếm)?\s+/i, "") };
  return null;
}
const khoHoiMoTa = (l) =>
  ({
    ton: `tồn mã ${l.ma}`,
    ke: `xem ${l.ke}`,
    tem: `xem tem ${l.tem}`,
    phieu: `xem phiếu ${l.phieu}`,
    choDuyet: "yêu cầu chờ duyệt",
    thieu: "hàng thiếu còn mở",
    chuaNhap: "tem chưa nhập kho",
    homNay: "tóm tắt hôm nay",
    top: `bảng vàng ${l.tuan ? "7 ngày" : "hôm nay"}`,
    topMa: `mã ${l.loai === "NHAP" ? "nhập" : "xuất"} nhiều nhất 7 ngày`,
    topCt: `ai tải chứng từ nhiều nhất ${{ ngay: "hôm nay", thang: "30 ngày" }[l.ky] || "7 ngày"}`,
    dich: `dịch sang ${KHO_HOI_NGON[l.den] || "tiếng Trung"}`,
    kiemKe: "kệ lâu chưa kiểm kê",
    tim: `tìm "${l.tuKhoa}"`,
    doiDonVi: "đổi đơn vị",
    huongDan: "hướng dẫn",
  })[l.lenh] || l.lenh;
// Workers AI: câu hỏi tự do → 1 câu lệnh. Lỗi / không có AI → ném lỗi (người hỏi nhận hướng dẫn).
async function khoHoiAi(env, cau) {
  if (!env.AI) throw new Error("Web chưa bật Workers AI");
  const lenhs = ["ton", "ke", "tem", "phieu", "choDuyet", "thieu", "chuaNhap", "homNay", "top", "topMa", "topCt", "kiemKe", "tim", "dich", "huongDan", "khac"];
  const schema = {
    type: "object",
    properties: {
      lenh: { type: "string", enum: lenhs },
      ma: { type: "string" },
      ke: { type: "string" },
      tem: { type: "string" },
      phieu: { type: "string" },
      tuKhoa: { type: "string" },
      tuan: { type: "boolean" },
      loai: { type: "string", enum: ["NHAP", "XUAT"] },
      ky: { type: "string", enum: ["ngay", "tuan", "thang"] },
      den: { type: "string", enum: ["zh-Hans", "zh-Hant", "en", "vi"] },
      noiDung: { type: "string" },
      traLoi: { type: "string" },
    },
    required: ["lenh"],
  };
  const r = await env.AI.run(KHO_AI_MODEL, {
    messages: [
      {
        role: "system",
        content:
          "You route questions (Vietnamese) asked in a Zalo group to the sample-material warehouse bot of a shoe factory (TBS, SKECHERS samples). " +
          "Pick exactly ONE command and fill its fields, answer JSON only:\n" +
          "- ton: stock / location of one SAP material code (ma, e.g. P12SL38326)\n" +
          "- ke: what is on a rack / shelf level / cell (ke like 'K1', 'K1 T2', 'K1 T2 Ô3'; 'kệ 3 tầng 2' = 'K3 T2')\n" +
          "- tem: one label (tem: 8-character label id)\n" +
          "- phieu: one receiving document or issue request (phieu: e.g. PN-12112026-06, YC-..., or the invoice number)\n" +
          "- choDuyet: issue requests waiting for approval\n" +
          "- thieu: open shortages (received less than the document, or not enough stock to issue)\n" +
          "- chuaNhap: labels printed but not yet received into stock\n" +
          "- homNay: today's warehouse summary\n" +
          "- top: who received / issued the most (tuan=true for the last 7 days)\n" +
          "- topMa: materials issued (loai XUAT) or received (loai NHAP) the most in 7 days\n" +
          "- topCt: who uploaded the most receiving documents / invoices (ky ngay = today, tuan = 7 days (default), thang = 30 days)\n" +
          "- dich: translate a text (noiDung = the text to translate, copied exactly; den = zh-Hans simplified Chinese (default), zh-Hant traditional, en, vi)\n" +
          "- kiemKe: racks not stock-counted for a long time\n" +
          "- tim: search materials by name / color / supplier when there is no SAP code. tuKhoa = ENGLISH keywords as stored in the data, " +
          "colors in English (đen BLACK, trắng WHITE, đỏ RED, xanh dương BLUE, xanh navy NAVY, xanh lá GREEN, xám GREY, hồng PINK, vàng YELLOW, nâu BROWN, " +
          "bạc SILVER, kem CREAM, be BEIGE), da = LEATHER, vải = FABRIC, lưới = MESH, supplier names in capitals (e.g. TONG HONG)\n" +
          "- huongDan: asking what the bot can do\n" +
          "- khac: anything else → traLoi: a friendly answer in Vietnamese, at most 2 sentences. NEVER invent stock numbers, codes or names; " +
          "for warehouse data say the bot can only look up with the commands above.",
      },
      { role: "user", content: String(cau).slice(0, 500) },
    ],
    response_format: { type: "json_schema", json_schema: schema },
    max_tokens: 300,
    temperature: 0,
  });
  let o = r && typeof r.response === "object" ? r.response : null;
  if (!o) {
    const s = String((r && r.response) || "");
    const m = s.match(/\{[\s\S]*\}/);
    o = JSON.parse(m ? m[0] : s);
  }
  if (!o || !lenhs.includes(o.lenh)) throw new Error("AI trả lệnh lạ");
  const sach = (v, n) => String(v || "").normalize("NFC").trim().slice(0, n);
  const l = { lenh: o.lenh };
  if (o.lenh === "ton") l.ma = sach(o.ma, 30).toUpperCase().replace(/\s+/g, "");
  if (o.lenh === "ke") l.ke = sach(o.ke, 30).toUpperCase().replace(/\bO(\d)/g, "Ô$1");
  if (o.lenh === "tem") l.tem = sach(o.tem, 8).toUpperCase();
  if (o.lenh === "phieu") l.phieu = sach(o.phieu, 40).toUpperCase();
  if (o.lenh === "tim") l.tuKhoa = sach(o.tuKhoa, 80);
  if (o.lenh === "top") l.tuan = !!o.tuan;
  if (o.lenh === "topMa") l.loai = o.loai === "NHAP" ? "NHAP" : "XUAT";
  if (o.lenh === "topCt") l.ky = ["ngay", "thang"].includes(o.ky) ? o.ky : "tuan";
  if (o.lenh === "dich") {
    l.den = KHO_HOI_NGON[o.den] ? o.den : "zh-Hans";
    l.noiDung = sach(o.noiDung, 800);
  }
  if (o.lenh === "khac") l.traLoi = sach(o.traLoi, 400);
  // Thiếu tham số → hướng dẫn.
  if ((l.lenh === "ton" && !l.ma) || (l.lenh === "ke" && !l.ke) || (l.lenh === "tem" && !/^[A-Z0-9]{8}$/.test(l.tem)) || (l.lenh === "phieu" && !l.phieu) || (l.lenh === "tim" && !l.tuKhoa)) {
    return { lenh: "huongDan" };
  }
  return l;
}
// ---- Từng câu trả lời ----
const khoHoiAll = async (env, sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results || [];
const khoHoiDanhSach = (ds, k, dv) => [...ds.slice(0, k), ...(ds.length > k ? [`… và ${ds.length - k} ${dv} nữa, xem trên web kho.`] : [])];
async function khoHoiTon(env, ma) {
  const tong = await khoHoiAll(
    env,
    `SELECT label_code, MAX(ten_vat_tu) AS ten, dvt, ROUND(SUM(ton), 3) AS ton, SUM(CASE WHEN ton > 0 THEN 1 ELSE 0 END) AS con,
       SUM(CASE WHEN nhap_total = 0 THEN 1 ELSE 0 END) AS cho, COUNT(*) AS n
     FROM kho_tem WHERE label_code = ? GROUP BY label_code, dvt`,
    ma
  );
  if (!tong.length) {
    const dm = await khoHoiAll(
      env,
      "SELECT ma, MAX(ten) AS ten, dvt, ROUND(SUM(so_luong), 3) AS sl, GROUP_CONCAT(DISTINCT NULLIF(vi_tri, '')) AS vt FROM kho_ton_kho WHERE ma = ? GROUP BY ma, dvt",
      ma
    );
    if (dm.length) {
      return [
        `📦 ${khoZaloMa(ma, dm[0].ten)}`,
        "Chưa có tem nào của mã này.",
        ...dm.map((r) => `Theo danh mục tồn kho: ${khoHoiSo(r.sl, r.dvt)}${r.vt ? `, ở ${String(r.vt).split(",").slice(0, 6).join(", ")}` : ""}`),
      ].join("\n");
    }
    const goiY = await khoHoiAll(env, "SELECT DISTINCT label_code FROM kho_tem WHERE label_code LIKE ? ORDER BY label_code LIMIT 6", `${ma.slice(0, Math.max(5, ma.length - 3))}%`);
    return [
      `🤔 Không thấy mã ${ma} trong kho.`,
      goiY.length ? `Có phải mã: ${goiY.map((r) => r.label_code).join(", ")}?` : "",
      `Gõ "@Bot tìm <tên / màu / NCC>" để tìm theo chữ.`,
    ]
      .filter(Boolean)
      .join("\n");
  }
  const [vt, cho] = await Promise.all([
    khoHoiAll(
      env,
      `SELECT COALESCE(NULLIF(vi_tri, ''), 'chưa cất kệ') AS vt, dvt, COUNT(*) AS n, ROUND(SUM(ton), 3) AS ton FROM kho_tem
       WHERE label_code = ? AND ton > 0 GROUP BY vt, dvt ORDER BY SUM(ton) DESC LIMIT 9`,
      ma
    ),
    khoHoiAll(
      env,
      `SELECT p.ma_phieu, d.dvt, d.dinh_muc, COALESCE((SELECT SUM(g.so_luong) FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id
         WHERE g.phieu_xuat_id = p.id AND g.loai = 'XUAT' AND t.label_code = d.ma), 0) AS da
       FROM kho_phieu_xuat p JOIN kho_phieu_xuat_dong d ON d.phieu_id = p.id WHERE p.trang_thai = 'DA_DUYET' AND d.ma = ?`,
      ma
    ),
  ]);
  const canXuat = cho.map((r) => ({ ...r, con: khoR3(Number(r.dinh_muc) - Number(r.da)) })).filter((r) => r.con > 0.0005);
  const dong = [`📦 ${khoZaloMa(ma, tong[0].ten)}`];
  for (const r of tong) {
    dong.push(`Tồn: ${khoHoiSo(r.ton, r.dvt)}, ${Number(r.con)} tem còn hàng`);
    if (Number(r.cho)) dong.push(`Chờ nhập kho: ${Number(r.cho)} tem`);
  }
  if (vt.length) dong.push("Nằm ở:", ...khoHoiDanhSach(vt.map((r) => `- ${r.vt}: ${khoHoiSo(r.ton, r.dvt)}, ${Number(r.n)} tem`), 8, "chỗ"));
  else dong.push("Hết hàng (không còn tem nào còn số).");
  if (canXuat.length) {
    const tongCan = canXuat.reduce((n, r) => n + r.con, 0);
    dong.push(`Yêu cầu đã duyệt còn cần xuất: ${khoHoiSo(tongCan, canXuat[0].dvt)} (${canXuat.slice(0, 3).map((r) => r.ma_phieu).join(", ")}${canXuat.length > 3 ? "…" : ""})`);
  }
  return dong.join("\n");
}
async function khoHoiKe(env, ten) {
  const keChinh = khoKeChinh(ten);
  const v = await env.DB.prepare("SELECT ten FROM kho_vi_tri WHERE ten_key = ?").bind(khoViTriKey(keChinh)).first();
  if (!v) return `🤔 Không có kệ ${keChinh} trong danh mục vị trí kho.`;
  const chon = v.ten + khoViTriName(ten).slice(keChinh.length);
  const [tems, dm] = await Promise.all([
    khoHoiAll(
      env,
      `SELECT label_code, MAX(ten_vat_tu) AS ten, dvt, COUNT(*) AS n, ROUND(SUM(ton), 3) AS ton, SUM(CASE WHEN nhap_total = 0 THEN 1 ELSE 0 END) AS cho
       FROM kho_tem WHERE ${khoTrongKeSql("vi_tri")} AND NOT (nhap_total > 0 AND ton <= 0) GROUP BY label_code, dvt ORDER BY SUM(ton) DESC`,
      ...khoTrongKeBinds(chon)
    ),
    khoHoiAll(
      env,
      `SELECT ma, MAX(ten) AS ten, dvt, ROUND(SUM(so_luong), 3) AS sl FROM kho_ton_kho WHERE ${khoTrongKeSql("vi_tri")}
         AND ma NOT IN (SELECT label_code FROM kho_tem WHERE ${khoTrongKeSql("vi_tri")}) GROUP BY ma, dvt ORDER BY ma LIMIT 60`,
      ...khoTrongKeBinds(chon),
      ...khoTrongKeBinds(chon)
    ),
  ]);
  const soTem = tems.reduce((n, r) => n + Number(r.n), 0);
  const cho = tems.reduce((n, r) => n + Number(r.cho), 0);
  const dong = [`🗄️ ${chon.toUpperCase()}`];
  if (!tems.length && !dm.length) return `${dong[0]}\nTrống: chưa có tem nào, danh mục tồn kho cũng không ghi mã nào ở đây.`;
  if (tems.length) {
    dong.push(`${tems.length} mã, ${soTem} tem${cho ? ` (${cho} tem chờ nhập)` : ""}:`);
    dong.push(...khoHoiDanhSach(tems.map((r, i) => `${i + 1}) ${khoZaloMa(r.label_code, r.ten)}: ${khoHoiSo(r.ton, r.dvt)}, ${Number(r.n)} tem`), 10, "mã"));
  }
  if (dm.length) {
    dong.push("", `Danh mục tồn kho còn ghi ở đây (chưa có tem): ${dm.length} mã`);
    dong.push(...khoHoiDanhSach(dm.map((r) => `- ${khoZaloMa(r.ma, r.ten)}: ${khoHoiSo(r.sl, r.dvt)}`), 6, "mã"));
  }
  return dong.join("\n");
}
async function khoHoiTem(env, id) {
  const t = await env.DB.prepare("SELECT * FROM kho_tem WHERE id = ?").bind(id).first();
  if (!t) return `🤔 Không có tem ${id}.`;
  const gd = await khoHoiAll(env, "SELECT loai, so_luong, emp_name, emp_code, created_at FROM kho_giao_dich WHERE tem_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 3", id);
  const nhap = Number(t.nhap_total);
  const tt = !nhap
    ? `chưa nhập kho (số in trên tem ${khoHoiSo(t.so_luong, t.dvt)})`
    : Number(t.ton) > 0
      ? `còn ${khoHoiSo(t.ton, t.dvt)} (đã nhập ${khoSoLe(nhap)}, đã xuất ${khoSoLe(t.xuat_total)})`
      : `đã xuất hết (nhập ${khoSoLe(nhap)} ${t.dvt || "M"})`;
  const ten = { NHAP: "Nhập", XUAT: "Xuất", CHUYEN: "Chuyển chỗ", KIEM_KE: "Kiểm kê", THAY: "Thay tem" };
  return [
    `🏷️ TEM ${t.id}`,
    khoZaloMa(t.label_code, t.ten_vat_tu),
    `Trạng thái: ${tt}`,
    `Vị trí: ${t.vi_tri || "chưa cất kệ"}`,
    [t.nha_cung_cap && `NCC: ${t.nha_cung_cap}`, t.mau && `Màu: ${t.mau}`].filter(Boolean).join(" · "),
    gd.length ? "Gần nhất:" : "",
    ...gd.map((g) => `- ${ten[g.loai] || g.loai}${g.so_luong != null && g.loai !== "CHUYEN" ? ` ${khoSoLe(g.so_luong)} ${t.dvt || "M"}` : ""} – ${g.emp_name || g.emp_code || "?"} – ${khoHoiLuc(g.created_at)}`),
  ]
    .filter(Boolean)
    .join("\n");
}
const KHO_HOI_TT_PX = { NHAP: "chờ duyệt", DA_DUYET: "đã duyệt, đang chờ xuất", DA_XUAT_DU: "đã xuất đủ", DA_DONG: "đã đóng", TRA_LAI: "bị trả lại", DA_GOP: "đã gộp vào yêu cầu khác" };
async function khoHoiPhieu(env, ma) {
  const s = String(ma || "").toUpperCase();
  // Số chứng từ có dấu cách ("TBS-009 Sample/2026"): câu hỏi chỉ bắt tới "TBS-009" → khớp đầu khoá, chữ kế tiếp không phải số.
  const key = khoCtKey(s).replace(/[*?[\]]/g, "");
  const pn = await khoHoiAll(
    env,
    `SELECT * FROM kho_phieu_nhap WHERE upper(ma_phieu) = ? OR upper(so_chung_tu) = ? OR so_chung_tu_key = ? OR so_chung_tu_key GLOB ?
     ORDER BY (so_chung_tu_key = ? OR upper(ma_phieu) = ?) DESC, created_at DESC LIMIT 2`,
    s,
    s,
    key,
    `${key}[^0-9]*`,
    key,
    s
  );
  if (pn.length) {
    const p = pn[0];
    const [dongs, tems] = await Promise.all([
      khoHoiAll(env, "SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? ORDER BY thu_tu", p.id),
      khoHoiAll(env, "SELECT phieu_nhap_dong, nhap_total, dvt FROM kho_tem WHERE phieu_nhap_id = ?", p.id),
    ]);
    const theo = new Map();
    for (const t of tems) theo.set(Number(t.phieu_nhap_dong), [...(theo.get(Number(t.phieu_nhap_dong)) || []), t]);
    let du = 0;
    const thieu = [];
    const chuaNhap = [];
    const chuaIn = [];
    for (const d of dongs) {
      const ts = theo.get(Number(d.thu_tu)) || [];
      const ten = `dòng ${d.thu_tu} ${d.ma || ""}`.trim();
      if (!ts.length) chuaIn.push(ten);
      else if (!ts.every((t) => Number(t.nhap_total) > 0)) chuaNhap.push(`${ten}: ${ts.filter((t) => !Number(t.nhap_total)).length} tem`);
      else {
        const dv = !khoLaMet(ts[0].dvt) ? ts[0].dvt : "M";
        const th = khoThieuDong(d, ts.reduce((n, t) => n + Number(t.nhap_total), 0), dv);
        if (th) thieu.push(`${ten}: nhập ${khoSoLe(th.thuc)} / ${khoSoLe(th.sl)} ${th.dv}, thiếu ${khoSoLe(th.thieu)} ${th.dv}`);
        else du++;
      }
    }
    return [
      `📄 CHỨNG TỪ ${p.so_chung_tu || p.ma_phieu}${p.so_chung_tu ? ` (${p.ma_phieu})` : ""}`,
      [p.ncc_ten && `NCC: ${p.ncc_ten}`, p.created_by_name && `tải lên: ${p.created_by_name}, ${khoHoiLuc(p.created_at)}`].filter(Boolean).join(" · "),
      `${du === dongs.length && dongs.length ? "✅" : "▫️"} Nhập đủ: ${du}/${dongs.length} dòng`,
      ...(thieu.length ? ["⚠️ Thiếu:", ...khoHoiDanhSach(thieu.map((x) => `- ${x}`), 6, "dòng")] : []),
      ...(chuaNhap.length ? ["⏳ Chưa nhập kho:", ...khoHoiDanhSach(chuaNhap.map((x) => `- ${x}`), 6, "dòng")] : []),
      ...(chuaIn.length ? [`🖨️ Chưa in tem: ${chuaIn.length} dòng (${chuaIn.slice(0, 4).join(", ")}${chuaIn.length > 4 ? "…" : ""})`] : []),
    ]
      .filter(Boolean)
      .join("\n");
  }
  const px = await khoHoiAll(env, "SELECT * FROM kho_phieu_xuat WHERE upper(ma_phieu) = ? OR upper(so) = ? ORDER BY created_at DESC LIMIT 2", s, s);
  if (!px.length) return `🤔 Không thấy chứng từ / phiếu ${s}. Gõ đúng mã phiếu (PN-…, YC-…) hoặc số chứng từ.`;
  const p = px[0];
  const ds = (await khoPhieuDong(env, [p.id])).get(p.id) || [];
  const con = ds.filter((d) => d.conLai > 0.0005);
  return [
    `📤 ${p.loai === "YC" ? "YÊU CẦU XUẤT" : "PHIẾU XUẤT"} ${p.ma_phieu}`,
    [p.don_vi_nhan && `Nhận: ${p.don_vi_nhan}`, p.created_by_name && `tạo: ${p.created_by_name}, ${khoHoiLuc(p.created_at)}`].filter(Boolean).join(" · "),
    `Trạng thái: ${KHO_HOI_TT_PX[p.trang_thai] || p.trang_thai}${p.duyet_by_name ? ` (duyệt: ${p.duyet_by_name})` : ""}`,
    `Đã xuất đủ: ${ds.length - con.length}/${ds.length} mã`,
    ...(con.length ? ["Còn cần xuất:", ...khoHoiDanhSach(con.map((d) => `- ${khoZaloMa(d.ma, d.ten)}: ${khoHoiSo(d.conLai, d.dvt)}`), 6, "mã")] : []),
  ]
    .filter(Boolean)
    .join("\n");
}
async function khoHoiChoDuyet(env) {
  const ds = await khoHoiAll(env, "SELECT ma_phieu, don_vi_nhan, created_by_name, created_at FROM kho_phieu_xuat WHERE loai = 'YC' AND trang_thai = 'NHAP' ORDER BY created_at");
  if (!ds.length) return "✅ Không có yêu cầu xuất nào đang chờ duyệt.";
  return [
    `⏳ ${ds.length} YÊU CẦU XUẤT CHỜ DUYỆT`,
    ...khoHoiDanhSach(ds.map((r, i) => `${i + 1}) ${r.ma_phieu}${r.don_vi_nhan ? ` – ${r.don_vi_nhan}` : ""} – ${r.created_by_name || "?"} – chờ ${khoDaCho(r.created_at)}`), 10, "yêu cầu"),
  ].join("\n");
}
async function khoHoiThieu(env) {
  const marks = await khoHoiAll(env, "SELECT khoa, gia_tri FROM kho_zalo_da_bao WHERE khoa LIKE 'NT:%' ORDER BY updated_at DESC LIMIT 40");
  const mo = [];
  for (const r of marks) {
    const m = String(r.khoa).match(/^NT:(.+):(\d+)$/);
    if (!m) continue;
    const { d, du } = await khoDongNhapDu(env, m[1], Number(m[2]));
    if (!du && d) mo.push({ pid: m[1], d });
  }
  const pids = [...new Set(mo.map((x) => x.pid))];
  const ct = new Map(
    pids.length
      ? (await khoHoiAll(env, "SELECT id, COALESCE(NULLIF(so_chung_tu, ''), ma_phieu) AS so, ncc_ten FROM kho_phieu_nhap WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(pids))).map((r) => [r.id, r])
      : []
  );
  // Mã của yêu cầu đã duyệt còn cần xuất mà tồn không đủ.
  const chuaXuat = await khoHoiAll(env, "SELECT id, ma_phieu FROM kho_phieu_xuat WHERE loai = 'YC' AND trang_thai = 'DA_DUYET' ORDER BY created_at");
  const xt = [];
  if (chuaXuat.length) {
    const dongs = await khoPhieuDong(env, chuaXuat.map((p) => p.id));
    const mas = [...new Set([...dongs.values()].flat().map((d) => d.ma))];
    const ton = new Map(
      (await khoHoiAll(env, "SELECT label_code AS ma, SUM(ton) AS ton FROM kho_tem WHERE label_code IN (SELECT value FROM json_each(?)) AND ton > 0 GROUP BY label_code", JSON.stringify(mas))).map((r) => [
        r.ma,
        khoR3(r.ton),
      ])
    );
    for (const p of chuaXuat) {
      for (const d of dongs.get(p.id) || []) {
        if (d.conLai > 0.0005 && (ton.get(d.ma) || 0) < d.conLai - 0.0005) xt.push(`- ${p.ma_phieu}: ${khoZaloMa(d.ma, d.ten)} cần ${khoHoiSo(d.conLai, d.dvt)}, tồn ${khoSoLe(ton.get(d.ma) || 0)}`);
      }
    }
  }
  if (!mo.length && !xt.length) return "✅ Không có hàng thiếu nào đang mở. Kho đang ổn!";
  return [
    `⚠️ HÀNG THIẾU CÒN MỞ`,
    mo.length
      ? [`Nhập thiếu so với chứng từ: ${mo.length} dòng`, ...khoHoiDanhSach(mo.map((x) => `- ${(ct.get(x.pid) || {}).so || "?"}, dòng ${x.d.thu_tu}: ${khoZaloMa(x.d.ma, x.d.ten || x.d.ten_ct)}`), 8, "dòng")].join("\n")
      : "",
    xt.length ? [`Xuất thiếu (tồn không đủ): ${xt.length} mã`, ...khoHoiDanhSach(xt, 8, "mã")].join("\n") : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
async function khoHoiChuaNhap(env) {
  const ds = await khoHoiAll(
    env,
    `SELECT COALESCE(NULLIF(p.so_chung_tu, ''), p.ma_phieu) AS so, p.ncc_ten, COUNT(*) AS n, MIN(t.created_at) AS tu
     FROM kho_tem t JOIN kho_phieu_nhap p ON p.id = t.phieu_nhap_id WHERE t.nhap_total = 0 AND t.xuat_total = 0
     GROUP BY p.id ORDER BY MIN(t.created_at)`
  );
  if (!ds.length) return "✅ Tem nào in rồi cũng đã nhập kho.";
  const tong = ds.reduce((n, r) => n + Number(r.n), 0);
  return [
    `🖨️ TEM ĐÃ IN, CHƯA NHẬP KHO: ${tong} tem, ${ds.length} chứng từ`,
    ...khoHoiDanhSach(ds.map((r, i) => `${i + 1}) ${r.so}${r.ncc_ten ? ` (${r.ncc_ten})` : ""}: ${Number(r.n)} tem, in từ ${khoHoiLuc(r.tu)}`), 8, "chứng từ"),
  ].join("\n");
}
async function khoHoiTop(env, tuan) {
  const n = khoVnNay(env);
  const tu = tuan ? new Date(Date.parse(`${n.ngay}T00:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10) : n.ngay;
  const bang = (loai) =>
    khoHoiAll(
      env,
      `SELECT COALESCE(NULLIF(emp_name, ''), emp_code, '?') AS ai, COUNT(DISTINCT tem_id) AS n FROM kho_giao_dich
       WHERE loai = ? AND ${khoKhongDc()} AND date(created_at, '+7 hours') >= ? GROUP BY ai ORDER BY n DESC LIMIT 5`,
      loai,
      tu
    );
  const [nhap, xuat] = await Promise.all([bang("NHAP"), bang("XUAT")]);
  const huy = ["🥇", "🥈", "🥉", "4.", "5."];
  const ve = (ds) => (ds.length ? ds.map((r, i) => `${huy[i]} ${r.ai} – ${Number(r.n)} tem`).join("\n") : "Chưa có ai 😴");
  return [`🏆 BẢNG VÀNG KHO ${tuan ? "7 NGÀY QUA" : "HÔM NAY"}`, `📥 Nhập kho:\n${ve(nhap)}`, `📤 Xuất kho:\n${ve(xuat)}`, "Cố lên cả nhà! 💪"].join("\n\n");
}
async function khoHoiTopMa(env, loai) {
  const ds = await khoHoiAll(
    env,
    `SELECT t.label_code AS ma, MAX(t.ten_vat_tu) AS ten, t.dvt, ROUND(SUM(ABS(g.so_luong)), 3) AS sl, COUNT(*) AS lan
     FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id WHERE g.loai = ? AND ${khoKhongDc("g.")} AND g.created_at >= datetime('now', '-7 days')
     GROUP BY t.label_code, t.dvt ORDER BY SUM(ABS(g.so_luong)) DESC LIMIT 5`,
    loai
  );
  const ten = loai === "NHAP" ? "NHẬP" : "XUẤT";
  if (!ds.length) return `Chưa có lượt ${ten.toLowerCase()} nào trong 7 ngày qua.`;
  return [`🔥 ${ds.length} MÃ ${ten} NHIỀU NHẤT 7 NGÀY`, ...ds.map((r, i) => `${i + 1}) ${khoZaloMa(r.ma, r.ten)}: ${khoHoiSo(r.sl, r.dvt)}, ${Number(r.lan)} lượt`)].join("\n");
}
async function khoHoiKiemKe(env) {
  const [kes, phien] = await Promise.all([
    khoHoiAll(env, `${KHO_VI_TRI_COUNT_SQL} GROUP BY v.id`),
    khoHoiAll(env, `SELECT vi_tri, MAX(finished_at) AS lan FROM kho_kiemke_phien p WHERE status = 'DONE' AND ${khoKkThatSql("p")} GROUP BY vi_tri`),
  ]);
  const lan = new Map();
  for (const p of phien) {
    const k = khoViTriKey(khoKeChinh(p.vi_tri));
    if (!lan.has(k) || String(p.lan) > String(lan.get(k))) lan.set(k, p.lan);
  }
  const co = kes
    .filter((k) => Number(k.trong_kho) > 0)
    .map((k) => ({ ten: k.ten, tem: Number(k.trong_kho), lan: lan.get(khoViTriKey(k.ten)) || null }))
    .sort((a, b) => (a.lan ? 1 : 0) - (b.lan ? 1 : 0) || String(a.lan || "").localeCompare(String(b.lan || "")) || b.tem - a.tem);
  if (!co.length) return "Chưa có kệ nào có hàng.";
  return [
    "🕵️ KỆ LÂU CHƯA KIỂM KÊ",
    ...co.slice(0, 8).map((k, i) => `${i + 1}) ${k.ten} (${k.tem} tem): ${k.lan ? `kiểm lần cuối ${khoDaCho(k.lan).replace(/ 0 giờ$/, "")} trước` : "chưa kiểm kê lần nào"}`),
    co.length > 8 ? `Còn ${co.length - 8} kệ khác mới kiểm gần đây.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
// Tìm theo chữ: mỗi từ khoá phải khớp mã / tên / màu / NCC / PO (màu, chất liệu tiếng Việt đổi sang chữ tiếng Anh trong dữ liệu).
const KHO_HOI_TU_TA = {
  den: ["BLACK", "BLK"], trang: ["WHITE", "WHT"], do: ["RED"], xanh: ["BLUE", "NAVY", "GREEN"], xam: ["GREY", "GRAY"], hong: ["PINK"],
  vang: ["YELLOW", "GOLD"], nau: ["BROWN"], bac: ["SILVER"], cam: ["ORANGE"], tim: ["PURPLE"], be: ["BEIGE"], kem: ["CREAM"],
  da: ["LEATHER"], vai: ["FABRIC"], luoi: ["MESH"],
};
const KHO_HOI_BO_TU = new Set(["ma", "cua", "con", "bao", "nhieu", "o", "dau", "la", "nao", "co", "khong", "hang", "vat", "tu", "tim", "kiem", "giup", "minh", "toi", "cho", "xem", "voi", "cai", "loai", "mau", "ncc", "nha", "cung", "cap", "ton", "kho"]);
async function khoHoiTim(env, tuKhoa) {
  const tus = String(tuKhoa || "")
    .normalize("NFC")
    .split(/[\s,;/]+/)
    .filter(Boolean)
    .map((t) => ({ goc: t, kd: khoHoiBoDau(t) }))
    .filter((t, i, a) => !(KHO_HOI_BO_TU.has(t.kd) && !(t.kd === "tim" && i > 0 && a.length > 1)) || KHO_HOI_TU_TA[t.kd])
    .filter((t) => !KHO_HOI_BO_TU.has(t.kd) || KHO_HOI_TU_TA[t.kd])
    .slice(0, 5);
  if (!tus.length) return KHO_HOI_HUONG_DAN;
  const cot = ["label_code", "ten_vat_tu", "mau", "nha_cung_cap", "ncc_ma", "so_po"];
  const dk = [];
  const b = [];
  for (const t of tus) {
    // Chữ Việt có từ tiếng Anh tương ứng (da, den, hong…): tìm theo tiếng Anh, còn chữ gốc phải khớp NGUYÊN CHỮ
    // ("%da%" / "%den%" khớp nhầm DAHUA, DENIM; nhưng "Hong" của TONG HONG vẫn phải tìm ra).
    const en = KHO_HOI_TU_TA[t.kd];
    const or = [];
    for (const a of en || [t.goc])
      for (const c of cot) {
        or.push(`${c} LIKE ?`);
        b.push(`%${a}%`);
      }
    if (en)
      for (const c of cot) {
        or.push(`(' ' || REPLACE(REPLACE(REPLACE(REPLACE(${c}, '-', ' '), '/', ' '), ',', ' '), '.', ' ') || ' ') LIKE ?`);
        b.push(`% ${t.kd} %`);
      }
    dk.push(`(${or.join(" OR ")})`);
  }
  const ds = await khoHoiAll(
    env,
    `SELECT label_code AS ma, MAX(ten_vat_tu) AS ten, MAX(mau) AS mau, MAX(nha_cung_cap) AS ncc, dvt, ROUND(SUM(ton), 3) AS ton,
       SUM(CASE WHEN ton > 0 THEN 1 ELSE 0 END) AS con FROM kho_tem WHERE ${dk.join(" AND ")}
     GROUP BY label_code, dvt HAVING SUM(ton) > 0 ORDER BY SUM(ton) DESC LIMIT 9`,
    ...b
  );
  const nhan = tus.map((t) => t.goc).join(" ");
  if (!ds.length) return `🔎 Không thấy vật tư nào còn hàng khớp "${nhan}". Thử ít chữ hơn, hoặc gõ mã SAP.`;
  return [
    `🔎 TÌM "${nhan}": ${ds.length > 8 ? "hơn 8" : ds.length} mã còn hàng`,
    ...ds.slice(0, 8).map((r, i) => `${i + 1}) ${khoZaloMa(r.ma, r.ten)}${r.mau ? ` · ${r.mau}` : ""}${r.ncc ? ` · ${r.ncc}` : ""}\n    Tồn: ${khoHoiSo(r.ton, r.dvt)}, ${Number(r.con)} tem`),
    ds.length > 8 ? "Gõ thêm chữ cho gọn hơn." : "",
  ]
    .filter(Boolean)
    .join("\n");
}
function khoHoiDoi(so, tu) {
  if (!(so > 0)) return KHO_HOI_HUONG_DAN;
  return tu === "YD" ? `🧮 ${khoSoLe(so)} YD = ${khoSoLe(Math.round(so * 0.9144 * 1000) / 1000)} M` : `🧮 ${khoSoLe(so)} M = ${khoSoLe(Math.round((so / 0.9144) * 1000) / 1000)} YD`;
}
// Ai tải chứng từ (phiếu nhập) nhiều nhất: số chứng từ + số dòng, theo giờ VN.
async function khoHoiTopCt(env, ky) {
  const n = khoVnNay(env);
  const lui = { ngay: 0, tuan: 6, thang: 29 }[ky] ?? 6;
  const tu = new Date(Date.parse(`${n.ngay}T00:00:00Z`) - lui * 86400000).toISOString().slice(0, 10);
  const ds = await khoHoiAll(
    env,
    `SELECT COALESCE(NULLIF(p.created_by_name, ''), p.created_by_emp, '?') AS ai, COUNT(DISTINCT p.id) AS n, COUNT(d.phieu_id) AS dong
     FROM kho_phieu_nhap p LEFT JOIN kho_phieu_nhap_dong d ON d.phieu_id = p.id
     WHERE date(p.created_at, '+7 hours') >= ? GROUP BY ai ORDER BY n DESC, dong DESC LIMIT 5`,
    tu
  );
  const huy = ["🥇", "🥈", "🥉", "4.", "5."];
  const nhan = { ngay: "HÔM NAY", thang: "30 NGÀY QUA" }[ky] || "7 NGÀY QUA";
  return [
    `📄 TẢI CHỨNG TỪ NHIỀU NHẤT – ${nhan}`,
    ds.length ? ds.map((r, i) => `${huy[i]} ${r.ai} – ${Number(r.n)} chứng từ (${Number(r.dong)} dòng)`).join("\n") : "Chưa ai tải chứng từ nào 😴",
    ky === "ngay" ? "" : 'Thêm "hôm nay" hoặc "tháng" để đổi khoảng thời gian.',
  ]
    .filter(Boolean)
    .join("\n\n");
}
const KHO_HOI_NGON = { "zh-Hans": "tiếng Trung (giản thể)", "zh-Hant": "tiếng Trung (phồn thể)", en: "tiếng Anh", vi: "tiếng Việt" };
const KHO_HOI_NGON_EN = { "zh-Hans": "Simplified Chinese", "zh-Hant": "Traditional Chinese", en: "English", vi: "Vietnamese" };
// Dịch bằng Workers AI. Giữ nguyên mã SAP, số PO, số, đơn vị, tên NCC.
async function khoHoiDich(env, den, noiDung) {
  const txt = String(noiDung || "").trim();
  if (!txt) return '🈶 Gõ nội dung sau chữ "dịch", ví dụ:\n@Bot dịch: Da đen Tong Hong về thiếu 20 mét\n@Bot dịch tiếng Anh: Hàng về chiều nay\n@Bot dịch phồn thể: …\nGõ chữ Trung thì bot dịch sang tiếng Việt.';
  if (!env.AI) throw new Error("Web chưa bật Workers AI");
  const r = await env.AI.run(KHO_AI_MODEL, {
    messages: [
      {
        role: "system",
        content:
          `You are a translator for a shoe factory's sample-material warehouse in Vietnam. Translate the user's text into ${KHO_HOI_NGON_EN[den] || "Simplified Chinese"}. ` +
          "Keep material codes (e.g. P12SL38326), PO numbers, document numbers, numbers, units (M, YD, KG, PCS) and supplier names unchanged. " +
          "Use normal warehouse / footwear terms. Output ONLY the translation, no notes, no quotes.",
      },
      { role: "user", content: txt.slice(0, 800) },
    ],
    max_tokens: 900,
    temperature: 0.2,
  });
  const ra = String((r && (typeof r.response === "string" ? r.response : r.response && JSON.stringify(r.response))) || "").trim();
  if (!ra) throw new Error("AI không trả bản dịch");
  return `🈶 DỊCH SANG ${(KHO_HOI_NGON[den] || "tiếng Trung").toUpperCase()}:\n${ra}\n\n(Dịch bằng AI, văn bản quan trọng nên nhờ người đọc lại.)`;
}
async function khoHoiTraLoi(env, l) {
  switch (l.lenh) {
    case "ton":
      return khoHoiTon(env, l.ma);
    case "ke":
      return khoHoiKe(env, l.ke);
    case "tem":
      return khoHoiTem(env, l.tem);
    case "phieu":
      return khoHoiPhieu(env, l.phieu);
    case "choDuyet":
      return khoHoiChoDuyet(env);
    case "thieu":
      return khoHoiThieu(env);
    case "chuaNhap":
      return khoHoiChuaNhap(env);
    case "homNay": {
      const n = khoVnNay(env);
      const [d, th] = n.ngay.split("-").map(Number).reverse();
      return khoZaloTomTatText(env, n.ngay, `📋 KHO HÔM NAY ${d}.${th} (tới ${khoZaloGio().split(",")[0]})`, "Xem chi tiết trên web kho.");
    }
    case "top":
      return khoHoiTop(env, !!l.tuan);
    case "topMa":
      return khoHoiTopMa(env, l.loai === "NHAP" ? "NHAP" : "XUAT");
    case "kiemKe":
      return khoHoiKiemKe(env);
    case "topCt":
      return khoHoiTopCt(env, l.ky);
    case "dich":
      return khoHoiDich(env, l.den, l.noiDung);
    case "tim":
      return khoHoiTim(env, l.tuKhoa);
    case "doiDonVi":
      return khoHoiDoi(l.so, l.tu);
    case "khac":
      return l.traLoi ? `${l.traLoi}\n\n(Gõ "@Bot hướng dẫn" để xem bot tra cứu được gì.)` : KHO_HOI_HUONG_DAN;
    default:
      return KHO_HOI_HUONG_DAN;
  }
}
// Gửi trả lời vào đúng cuộc trò chuyện (không qua khoZaloGui: không ghi nhật ký tin thông báo kho_zalo_tin).
async function khoHoiGui(env, chatId, text) {
  await khoZaloGoi(env, "sendMessage", { chat_id: chatId, text: text.length > 1900 ? `${text.slice(0, 1880)}\n…` : text });
}
// 1 tin Zalo đẩy về webhook. Trả { traLoi } để thử trên máy.
async function khoZaloHoiNhan(env, body) {
  const goc = body && typeof body === "object" ? body : {};
  const kq = goc.result && typeof goc.result === "object" ? goc.result : goc;
  const m = kq.message || {};
  const chat = m.chat || {};
  const from = m.from || m.sender || {};
  const chatId = String(chat.id || "").trim();
  if (!chatId || from.is_bot) return { boQua: "không có người gửi" };
  const nhom = String(chat.chat_type || chat.type || "").toUpperCase().includes("GROUP");
  const text = String(m.text || "").trim();
  const nguoi = khoText(from.display_name || from.name, 80) || "";
  // Nhóm bot thấy được (thay Tìm nhóm bằng getUpdates khi đã bật webhook).
  if (nhom) {
    await env.DB.prepare(
      `INSERT INTO kho_zalo_nhom (chat_id, ten, tin_cuoi, nguoi, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(chat_id) DO UPDATE SET ten = COALESCE(excluded.ten, ten), tin_cuoi = excluded.tin_cuoi, nguoi = excluded.nguoi, updated_at = CURRENT_TIMESTAMP`
    )
      .bind(chatId, khoText(chat.title || chat.name || chat.display_name, 100), khoText(text, 200) || "", nguoi)
      .run();
  }
  if (!text) return { boQua: "không phải tin chữ" };
  const ch = await khoZaloCauHinh(env);
  if (nhom && chatId !== ch.nhom && chatId !== ch.nhomKk) return { boQua: "nhóm chưa chọn" };
  // Trong nhóm chỉ trả lời tin có tag (Zalo ghi "@Tên" trong chữ).
  if (nhom && !text.includes("@")) return { boQua: "không tag bot" };
  const id = String(m.message_id || "").slice(0, 80) || crypto.randomUUID();
  const ghi = await env.DB.prepare("INSERT OR IGNORE INTO kho_zalo_hoi (id, nhom, nguoi_id, nguoi, cau_hoi) VALUES (?, ?, ?, ?, ?)")
    .bind(id, chatId, String(from.id || "") || null, nguoi || null, text.slice(0, 1000))
    .run();
  if (!Number((ghi.meta && ghi.meta.changes) || 0)) return { boQua: "tin đã xử lý" };
  const xong = (o) =>
    env.DB.prepare("UPDATE kho_zalo_hoi SET lenh = ?, ai = ?, tra_loi = ?, loi = ? WHERE id = ?")
      .bind(o.lenh || null, o.ai ? 1 : 0, o.traLoi ? o.traLoi.slice(0, 2000) : null, o.loi ? String(o.loi).slice(0, 300) : null, id)
      .run();
  const dem = await env.DB.prepare("SELECT COUNT(*) AS n FROM kho_zalo_hoi WHERE nguoi_id = ? AND created_at >= datetime('now', '-60 seconds')")
    .bind(String(from.id || ""))
    .first();
  if (Number((dem && dem.n) || 0) > KHO_ZALO_HOI_PHUT) {
    const traLoi = Number(dem.n) === KHO_ZALO_HOI_PHUT + 1 ? `${nguoi || "Bạn"} hỏi nhanh quá 😅 Chờ 1 phút rồi hỏi tiếp nhé.` : "";
    if (traLoi) await khoHoiGui(env, chatId, traLoi).catch(() => {});
    await xong({ lenh: "gioiHan", traLoi, loi: "quá giới hạn" });
    return { traLoi, loi: "quá 5 câu / phút" };
  }
  if (!nhom) {
    const traLoi = "Mình là bot của Kho VT Mẫu, chỉ trả lời trong nhóm Zalo của kho. Vào nhóm, tag bot rồi hỏi nhé (gõ \"@Bot hướng dẫn\").";
    await khoHoiGui(env, chatId, traLoi).catch(() => {});
    await xong({ lenh: "rieng", traLoi });
    return { traLoi };
  }
  const botTen = (await env.DB.prepare("SELECT gia_tri FROM kho_cai_dat WHERE khoa = 'zalo_bot_ten'").first("gia_tri")) || "";
  const cau = khoHoiBoTag(text, botTen);
  let lenh = khoHoiHieu(cau);
  let ai = false;
  let loi = null;
  if (!lenh) {
    ai = true;
    try {
      lenh = await khoHoiAi(env, cau);
    } catch (e) {
      loi = `AI: ${String((e && e.message) || e)}`;
      lenh = { lenh: "huongDan" };
    }
  }
  let traLoi;
  try {
    traLoi = await khoHoiTraLoi(env, lenh);
  } catch (e) {
    loi = String((e && e.message) || e);
    traLoi = "😵 Bot bị lỗi khi tra cứu, thử lại sau ít phút nhé.";
  }
  if (ai && !loi && !["khac", "huongDan"].includes(lenh.lenh)) traLoi += `\n\n🤖 Bot hiểu là: ${khoHoiMoTa(lenh)}`;
  if (ai && loi && lenh.lenh === "huongDan") traLoi = `🤔 Bot chưa hiểu câu này. ${KHO_HOI_HUONG_DAN}`;
  traLoi = `💬 ${nguoi || "Bạn"} hỏi: ${cau.length > 80 ? `${cau.slice(0, 78)}…` : cau || "(trống)"}\n\n${traLoi}`;
  try {
    await khoHoiGui(env, chatId, traLoi);
  } catch (e) {
    loi = [loi, `Gửi: ${String((e && e.message) || e)}`].filter(Boolean).join("; ");
  }
  await xong({ lenh: lenh.lenh, ai, traLoi, loi });
  return { traLoi, lenh, ai, loi };
}
// Phiên kiểm kê xong có tem lệch → nhóm Zalo kiểm kê (kèm ảnh bảng tem lệch). detail: khoGetPhienDetail. Cùng phiên chỉ báo lại
// khi số tem thiếu / lạ đổi (dấu KK:<phiên>).
async function khoZaloKiemKe(env, detail, nguoi) {
  const thieu = detail.missing || [];
  const la = (detail.scanned || []).filter((s) => !s.inExpected);
  if (!thieu.length && !la.length) return null;
  const dau = [{ khoa: `KK:${detail.id}`, thieu: `${thieu.length}/${la.length}` }];
  if (!(await khoZaloLocMoi(env, dau, [])).length) return null;
  const choGhi = (t) => t.viTri || "chưa ghi chỗ";
  const text = khoZaloTin(
    "⚠️ KIỂM KÊ BỊ LỆCH",
    [
      ["Vị trí", detail.viTri],
      ["Người kiểm", nguoi],
      ["Tem cần có", detail.expectedCount],
      ["Quét đúng chỗ", detail.scanned.length - la.length],
      ["Không thấy", thieu.length ? `${thieu.length} tem` : ""],
      ["Lạ vị trí", la.length ? `${la.length} tem` : ""],
    ],
    [
      ...thieu.map((t) => ({ ma: t.labelCode, ten: t.tenVatTu, dong: [["Lệch", "không thấy trên kệ"], ["Tem", t.id], ["Tồn", `${khoSoLe(t.ton)} ${t.dvt || ""}`.trim()]] })),
      ...la.map((t) => ({
        ma: t.labelCode || t.id,
        ten: t.tenVatTu,
        dong: [["Lệch", `lạ vị trí, hệ thống ghi ở ${choGhi(t)}`], ["Tem", t.labelCode ? t.id : ""], ["Tồn", t.labelCode ? `${khoSoLe(t.ton)} ${t.dvt || ""}`.trim() : ""]],
      })),
    ],
    "tem",
    [["Lúc", khoZaloGio()]]
  );
  const anh = async () => {
    const dong = [
      ...thieu.map((t) => ({ t, loai: "Không thấy", do: true })),
      ...la.map((t) => ({ t, loai: "Lạ vị trí", do: false })),
    ].slice(0, 300);
    const cat = (s, k) => (String(s || "").length > k ? `${String(s).slice(0, k - 1)}…` : String(s || ""));
    const hang = [
      { so: "", o: ["Lệch", "Mã tem", "Mã SAP", "Tên vật tư", "Màu", "Tồn", "ĐVT", "Chỗ ghi trên hệ thống"], do: false },
      ...dong.map(({ t, loai, do: d }, i) => ({
        so: i + 1,
        o: [loai, t.id, t.labelCode || "", cat(t.tenVatTu, 60), cat(t.mau, 30), t.labelCode ? khoSoLe(t.ton) : "", t.dvt || "", t.labelCode ? choGhi(t) : "tem không có trong hệ thống"],
        do: d,
      })),
    ];
    const html = khoAnhHtml(
      { tieuDe: `Kiểm kê ${detail.viTri} bị lệch`, phu: `Dòng đỏ: tem không thấy trên kệ. Người kiểm ${nguoi}, ${khoZaloGio()}.` },
      [{ tieuDe: `${thieu.length + la.length} tem lệch`, hang, rong: 8 }]
    );
    const may = khoMayChup(env);
    try {
      return await khoLuuAnhZalo(env, await may.chup(html));
    } finally {
      await may.dong();
    }
  };
  const kq = await khoZaloGui(env, "KIEM_KE", text, anh, true);
  if (kq.ok) await khoZaloDanhDau(env, dau);
  return kq;
}
// Lưu sửa chứng từ mà tem phải in lại (đổi mã / tên / màu / ngày trên tem) → nhóm kho ngay. x: { soChungTu, ncc, maPhieu, nguoi,
// dong: [{ ma, ten, doi[], soTem }], tong, ngayTem }. Không ghi đổi giá.
async function khoZaloInLai(env, x) {
  const text = khoZaloTin(
    "🖨️ CHỨNG TỪ VỪA SỬA, TEM CẦN IN LẠI",
    [
      ["Chứng từ", x.soChungTu],
      ["NCU", x.ncc],
      ["Phiếu nhập", x.maPhieu],
      ["Người sửa", x.nguoi],
    ],
    x.dong.map((d) => ({
      ma: d.ma,
      ten: d.ten,
      dong: [
        ["Đã sửa", d.doi.filter((s) => !/^(đơn giá|thành tiền|tiền tệ)\b/.test(s)).join("; ") || (x.ngayTem ? "ngày trên tem" : "")],
        ["Cần in lại", `${d.soTem} tem`],
      ],
    })),
    "dòng",
    [
      ["Tổng", `${x.tong} tem cần in lại`],
      ["Lúc", khoZaloGio()],
    ],
    [[x.ngayTem && `Ngày trên tem: ${x.ngayTem}.`, "In lại ở web kho, mục Phiếu nhập."].filter(Boolean).join(" "), await khoZaloLinkTrang(env, "PN", x.pid, [x.fileId])]
      .filter(Boolean)
      .join("\n")
  );
  return khoZaloGui(env, "IN_LAI", text);
}
// 7 giờ sáng (cron 0 0 * * * UTC): vật tư về hôm nay theo VTM (ngày ở cột MŨ&TC) → người có quyền Nhập kho. Mỗi ngày 1 lần.
export { khoZaloQuet };
export async function khoDailyVtm(env) {
  await khoEnsureTables(env);
  const today = khoTodayStr();
  const done = await env.DB.prepare("SELECT last_date FROM kho_cron WHERE job = 'vtm-ngay'").first();
  if (done && done.last_date === today) return { skipped: true };
  await env.DB.prepare("INSERT INTO kho_cron (job, last_date) VALUES ('vtm-ngay', ?) ON CONFLICT(job) DO UPDATE SET last_date = excluded.last_date").bind(today).run();
  await env.DB.prepare("DELETE FROM kho_thong_bao WHERE created_at < datetime('now', '-30 days')").run();
  await env.DB.prepare("DELETE FROM kho_zalo_link WHERE het_han < datetime('now', '-1 days')").run();
  // Dấu đã nhắc duyệt / đã báo kiểm kê lệch (9/11/2026) quá 60 ngày.
  await env.DB.prepare("DELETE FROM kho_zalo_da_bao WHERE (khoa LIKE 'CD:%' OR khoa LIKE 'KK:%') AND updated_at < datetime('now', '-60 days')").run();
  // Ảnh phiếu đã gửi nhóm Zalo quá 30 ngày (6/11/2026) — xoá trên R2 rồi xoá dấu.
  const r2 = khoR2(env);
  if (r2) {
    const { results: cu } = await env.DB.prepare("SELECT id FROM kho_zalo_anh WHERE created_at < datetime('now', '-30 days') LIMIT 500").all();
    if ((cu || []).length) {
      await r2.delete(cu.map((r) => `kho/zalo/${r.id}.png`)).catch((e) => console.warn("[kho] xoá ảnh zalo", e && e.message));
      await env.DB.prepare("DELETE FROM kho_zalo_anh WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(cu.map((r) => r.id))).run();
    }
  }
  const { results } = await env.DB.prepare("SELECT DISTINCT ma FROM kho_vtm WHERE ngay_nhap = ? ORDER BY ma").bind(today).all();
  const codes = (results || []).map((r) => r.ma);
  if (!codes.length) return { codes: 0 };
  await khoNotify(env, await khoNguoiCoQuyen(env, "nhap"), {
    loai: "vtm-ngay",
    tieuDe: `Hôm nay có ${codes.length} vật tư về theo VTM`,
    noiDung: codes.slice(0, 6).join(", ") + (codes.length > 6 ? ` và ${codes.length - 6} mã nữa` : ""),
    link: "/kho?v=nhap",
    tag: `vtm-${today}`,
  });
  return { codes: codes.length };
}

// Bỏ I, O, 0, 1 (dễ nhầm khi gõ tay mã tem); 32 ký tự → mỗi byte ngẫu nhiên % 32 vẫn đều.
const KHO_TEM_ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const KHO_TEM_ID_RE = /^[A-HJ-NP-Z2-9]{8}$/;
const KHO_MAX_LABELS_PER_IMPORT = 3000;
function khoNewTemId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => KHO_TEM_ID_ALPHABET[b % 32]).join("");
}
const khoNum = (v) => Math.round(Number(v || 0) * 1000) / 1000;
const khoText = (v, max) => {
  const s = String(v == null ? "" : v).trim().slice(0, max);
  return s || null;
};
function khoTemStatus(r) {
  if (!Number(r.nhap_total)) return "CHUA_NHAP";
  return Number(r.ton) > 0 ? "TRONG_KHO" : "HET";
}
// Cột phụ của file in tem (extra) có tên kiểu giá tiền — không bao giờ trả ra (không hiện cột GIÁ / TRỊ GIÁ), nhất là khi
// trang tem / kệ đã mở cho ai quét cũng xem (29/10/2026).
const KHO_COT_GIA_RE = /giá|thành tiền|price|amount|cost/i;
function khoTemRow(r) {
  let extra = {};
  try {
    extra = r.extra_json ? JSON.parse(r.extra_json) : {};
  } catch (e) {}
  extra = Object.fromEntries(Object.entries(extra || {}).filter(([k]) => !KHO_COT_GIA_RE.test(String(k).normalize("NFC"))));
  return {
    id: r.id,
    batchId: r.batch_id,
    batchFile: r.batch_file || undefined,
    rowNo: Number(r.row_no || 0),
    copyNo: Number(r.copy_no || 0),
    sapCode: r.sap_code || "",
    maHang: r.ma_hang || "",
    code: r.code || "",
    labelCode: r.label_code,
    labelDate: r.label_date,
    tenVatTu: r.ten_vat_tu || "",
    soLuong: r.so_luong == null ? null : Number(r.so_luong),
    dvt: r.dvt || "",
    viTri: r.vi_tri || "",
    nhaCungCap: r.nha_cung_cap || "",
    nccMa: r.ncc_ma || "",
    mau: r.mau || "",
    ghiChuVt: r.ghi_chu_vt || "",
    nguonKey: r.nguon_key || "",
    soPo: r.so_po || "",
    ghiChu: r.ghi_chu || "",
    extra,
    // Tem tạo từ phiếu nhập theo chứng từ (31/10/2026).
    phieuNhapId: r.phieu_nhap_id || undefined,
    phieuNhapDong: r.phieu_nhap_dong == null ? undefined : Number(r.phieu_nhap_dong),
    canInLai: !!r.can_in_lai,
    chuaIn: !!r.chua_in,
    nhapTotal: khoNum(r.nhap_total),
    xuatTotal: khoNum(r.xuat_total),
    ton: khoNum(r.ton),
    status: khoTemStatus(r),
    lastKiemKeAt: r.last_kiemke_at || null,
    createdByName: r.created_by_name || r.created_by_emp || "",
    createdAt: r.created_at,
  };
}
// Phần thêm ở trang chi tiết tem (28/10/2026, chỉ người đã đăng nhập): nhóm hàng + ngày nhập theo dòng file tồn kho đã
// dùng để in, lần nhập / xuất / cất kệ / kiểm kê gần nhất (tra riêng từng loại, không phụ thuộc 30 dòng lịch sử), lần kiểm
// kê kệ đã kết thúc mà không quét thấy tem, các tem khác cùng mã SAP.
async function khoTemThem(env, tem) {
  const nguon = String(tem.nguon_key || "");
  const tkId = nguon.startsWith("T:") ? nguon.slice(2) : null;
  const [tk, gan, sot, cung] = await Promise.all([
    tkId ? env.DB.prepare("SELECT nhom, ngay_nhap FROM kho_ton_kho WHERE id = ?").bind(tkId).first() : null,
    env.DB.prepare(
      `SELECT * FROM (SELECT g.*, ROW_NUMBER() OVER (PARTITION BY g.loai ORDER BY g.created_at DESC) AS rn FROM kho_giao_dich g WHERE g.tem_id = ?) WHERE rn = 1`
    ).bind(tem.id).all(),
    env.DB.prepare(
      `SELECT p.* FROM kho_kiemke_phien p WHERE p.status = 'DONE' AND ${khoKkThatSql("p")} AND p.expected_json LIKE ?
         AND NOT EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.phien_id = p.id AND g.tem_id = ? AND g.loai = 'KIEMKE')
       ORDER BY p.finished_at DESC LIMIT 1`
    ).bind(`%"${tem.id}"%`, tem.id).first(),
    env.DB.prepare("SELECT id, vi_tri, ton, dvt, nhap_total FROM kho_tem WHERE label_code = ? AND id != ? LIMIT 500").bind(tem.label_code, tem.id).all(),
  ]);
  const last = {};
  for (const r of gan.results || []) last[r.loai] = r;
  // Kiểm kê gần nhất: đúng kệ = tem có trong danh sách phải có của phiên (chốt lúc mở phiên).
  let kiemKe = null;
  if (last.KIEMKE) {
    const p = last.KIEMKE.phien_id ? await env.DB.prepare("SELECT expected_json FROM kho_kiemke_phien WHERE id = ?").bind(last.KIEMKE.phien_id).first() : null;
    kiemKe = { ...khoGiaoDichRow(last.KIEMKE), dungKe: !!p && JSON.parse(p.expected_json || "[]").includes(tem.id) };
  }
  // Lần kiểm kê không thấy tem chỉ đáng báo khi xảy ra sau lần tem được quét gần nhất.
  const kiemKeSot = sot && (!last.KIEMKE || String(sot.finished_at) > String(last.KIEMKE.created_at)) ? khoPhienRow(sot) : null;
  const ds = cung.results || [];
  const con = ds.filter((t) => khoNum(t.ton) > 0).map((t) => ({ id: t.id, viTri: t.vi_tri || "", ton: khoNum(t.ton), dvt: t.dvt || "" }));
  return {
    nhom: (tk && tk.nhom) || "",
    // Ngày trên tem; riêng tem tồn đầu kỳ mà dòng file không ghi ngày thì ngày trên tem chỉ là ngày tạo tạm → trống.
    ngayNhap: tk && !tk.ngay_nhap && String(tem.ghi_chu || "").startsWith("Tồn đầu kỳ") ? null : tem.label_date || null,
    nhap: last.NHAP ? khoGiaoDichRow(last.NHAP) : null,
    xuat: last.XUAT ? khoGiaoDichRow(last.XUAT) : null,
    chuyen: last.CHUYEN ? khoGiaoDichRow(last.CHUYEN) : null,
    kiemKe,
    kiemKeSot,
    cungMa: {
      tems: con.sort((a, b) => a.viTri.localeCompare(b.viTri, "vi", { numeric: true })),
      het: ds.filter((t) => khoNum(t.ton) <= 0 && khoNum(t.nhap_total) > 0).length,
      choNhap: ds.filter((t) => !khoNum(t.nhap_total)).length,
    },
  };
}
function khoGiaoDichRow(r) {
  return {
    id: r.id,
    temId: r.tem_id,
    loai: r.loai,
    soLuong: r.so_luong == null ? null : khoNum(r.so_luong),
    tonSau: r.ton_sau == null ? null : khoNum(r.ton_sau),
    viTri: r.vi_tri || "",
    ghiChu: r.ghi_chu || "",
    phienId: r.phien_id || null,
    empCode: r.emp_code || "",
    empName: r.emp_name || r.emp_code || "",
    createdAt: r.created_at,
    // Có khi JOIN kho_tem (danh sách giao dịch toàn kho).
    labelCode: r.label_code || undefined,
    tenVatTu: r.ten_vat_tu || undefined,
    dvt: r.dvt || undefined,
    // Xuất theo phiếu (30/10/2026); maPhieu / so có khi JOIN kho_phieu_xuat.
    phieuXuatId: r.phieu_xuat_id || null,
    maPhieu: r.ma_phieu || undefined,
    so: r.px_so || undefined,
    noiNhan: r.noi_nhan || "",
    canhBao: r.canh_bao || "",
  };
}

// ---- Phiếu xuất theo SO (30/10/2026) ----
// Quản trị vật tư (quyền "phieu", hoặc nhóm quản trị web) lập phiếu theo SO — mã + định mức lấy từ file VTM / Spec sheet
// (kho_so_vat_tu), sửa được trước khi duyệt — rồi duyệt. Kho chỉ xuất được theo phiếu đã duyệt (app điện thoại), chọn nơi
// nhận lúc xuất. Xuất vượt định mức / mã không thuộc phiếu vẫn lưu, ghi cảnh báo. Phiếu tự "Đã xuất đủ" khi mọi mã đủ.
// TRA_LAI (4/11/2026): yêu cầu xuất bị người duyệt trả lại kèm lý do — người tạo sửa rồi lưu là gửi lại (về NHAP = chờ duyệt).
// DA_GOP (5/11/2026): yêu cầu đã được người duyệt gộp vào phiếu khác (gop_vao_id) — chỉ xem, không sửa / xuất.
const KHO_PX_TT = ["NHAP", "DA_DUYET", "DA_XUAT_DU", "DA_DONG", "TRA_LAI", "DA_GOP"];
const khoSoChuan = (v) => String(v == null ? "" : v).replace(/\s+/g, "").toUpperCase().slice(0, 60);
const khoSoHopLe = (so) => /^[A-Z0-9][A-Z0-9._/-]{2,59}$/.test(so);
const khoSoLe = (n) => String(Math.round(Number(n || 0) * 1000) / 1000).replace(".", ",");
// Quyền Nhập kho trên web (đổi ngày in trên tem, 31/10/2026): nhóm quản trị hoặc tài khoản app có quyền "nhap".
async function khoCoQuyenNhap(env, user) {
  if (!user) return false;
  if (user.isExecutiveOrAdmin) return true;
  const row = await khoQuyenRow(env, user.empCode);
  return !!row && khoQuyenList(row.quyen).includes("nhap");
}
async function khoCoQuyenPhieu(env, user) {
  if (!user) return false;
  if (user.isExecutiveOrAdmin) return true;
  const row = await khoQuyenRow(env, user.empCode);
  return !!row && khoQuyenList(row.quyen).includes("phieu");
}
// Duyệt yêu cầu xuất (4/11/2026): quyền "duyet" trong bảng phân quyền kho hoặc nhóm quản trị. Ghi Số XK SAP: thêm quyền Xuất kho.
async function khoCoQuyen(env, user, ...qs) {
  if (!user) return false;
  if (user.isExecutiveOrAdmin) return true;
  const row = await khoQuyenRow(env, user.empCode);
  return !!row && qs.some((q) => khoQuyenList(row.quyen).includes(q));
}
function khoSoRow(r) {
  return {
    so: r.so,
    project: r.project || "",
    mauGiay: r.mau_giay || "",
    soDoi: r.so_doi == null ? null : khoNum(r.so_doi),
    etd: r.etd || null,
    mua: r.mua || "",
    loaiMau: r.loai_mau || "",
    nguon: r.nguon || "",
    soMa: Number(r.so_ma || 0),
    dungMa: !!r.dung_ma,
  };
}
// Dòng phiếu + đã xuất (cộng các lượt XUAT của phiếu theo mã trên tem). Trả Map(phieuId → dòng[]).
async function khoPhieuDong(env, ids) {
  const map = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return map;
  const { results } = await env.DB.prepare(
    `SELECT d.*, COALESCE((SELECT SUM(g.so_luong) FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id
                            WHERE g.phieu_xuat_id = d.phieu_id AND g.loai = 'XUAT' AND t.label_code = d.ma), 0) AS da_xuat
     FROM kho_phieu_xuat_dong d WHERE d.phieu_id IN (SELECT value FROM json_each(?)) ORDER BY d.thu_tu, d.ma`
  ).bind(JSON.stringify(ids)).all();
  for (const r of results || []) {
    const dm = khoNum(r.dinh_muc);
    const dx = khoNum(r.da_xuat);
    map.get(r.phieu_id).push({
      ma: r.ma,
      ten: r.ten || "",
      dvt: r.dvt || "",
      dinhMuc: dm,
      daXuat: dx,
      conLai: Math.max(0, Math.round((dm - dx) * 1000) / 1000),
      ghiChu: r.ghi_chu || "",
    });
  }
  return map;
}
function khoPhieuRow(r, dong) {
  const ds = dong || [];
  const coXuat = ds.some((d) => d.daXuat > 0) || !!r.co_xuat;
  return {
    id: r.id,
    maPhieu: r.ma_phieu,
    so: r.so,
    project: r.project || "",
    mauGiay: r.mau_giay || "",
    soDoi: r.so_doi == null ? null : khoNum(r.so_doi),
    etd: r.etd || null,
    // DANG_XUAT: đã duyệt và đã có lượt xuất (không lưu riêng — suy ra).
    trangThai: r.trang_thai === "DA_DUYET" && coXuat ? "DANG_XUAT" : r.trang_thai,
    ghiChu: r.ghi_chu || "",
    soMa: ds.length,
    soMaDu: ds.filter((d) => d.daXuat >= d.dinhMuc - 1e-9).length,
    createdByName: r.created_by_name || "",
    createdAt: r.created_at,
    duyetByName: r.duyet_by_name || "",
    duyetAt: r.duyet_at || null,
    dongByName: r.dong_by_name || "",
    dongAt: r.dong_at || null,
    // Yêu cầu xuất (4/11/2026).
    loai: r.loai === "YC" ? "YC" : "SO",
    donViNhan: r.don_vi_nhan || "",
    lyDo: r.ly_do || "",
    xuatTaiKho: r.xuat_tai_kho || "",
    soXkSap: r.so_xk_sap || "",
    workCenter: r.work_center || "",
    fileName: r.file_name || "",
    createdByEmp: r.created_by_emp || "",
    traLai: r.tra_lai_ly_do ? { lyDo: r.tra_lai_ly_do, by: r.tra_lai_by_name || "", at: r.tra_lai_at || null } : null,
    // 25/11/2026: lần sửa dòng gần nhất sau khi duyệt (phiếu in trước đó đã cũ, cần in lại).
    suaSauDuyet: r.sua_sau_duyet_at ? { by: r.sua_sau_duyet_by_name || "", at: r.sua_sau_duyet_at } : null,
    gopVao: r.gop_vao_id ? { id: r.gop_vao_id, maPhieu: r.gop_vao_ma || "" } : null,
    // 03/12/2026: thứ tự ưu tiên + ngày xuất dự kiến (YYYY-MM-DD).
    uuTien: r.uu_tien == null ? null : Number(r.uu_tien),
    ngayXuat: r.ngay_xuat || null,
    uuTienBy: r.uu_tien_by_name || "",
    uuTienAt: r.uu_tien_at || null,
  };
}
// Mã phiếu theo ngày: PX-04112026-01 (theo SO), YCX-04112026-01 (yêu cầu xuất).
async function khoPhieuMa(env, tien = "PX") {
  const vn = new Date(Date.now() + 7 * 3600 * 1000).toISOString();
  const ngay = `${vn.slice(8, 10)}${vn.slice(5, 7)}${vn.slice(0, 4)}`;
  const r = await env.DB.prepare(`SELECT MAX(CAST(substr(ma_phieu, ${tien.length + 11}) AS INTEGER)) AS n FROM kho_phieu_xuat WHERE ma_phieu LIKE ?`).bind(`${tien}-${ngay}-%`).first();
  return `${tien}-${ngay}-${String(Number((r && r.n) || 0) + 1).padStart(2, "0")}`;
}
// Yêu cầu xuất: đầu phiếu (6/11/2026: người tạo chỉ gửi ghi chú + file, đơn vị nhận + lý do người duyệt điền lúc duyệt — batBuoc) và các dòng gửi lên (dòng file TEMPLATE / dán tay) → dòng phiếu gộp theo
// mã (Tổng yêu cầu = cộng các dòng cùng mã) + chi tiết từng dòng. Dòng có MÃ THAY THẾ (mã SAP khác) xuất bằng mã thay thế, ghi
// chú "thay mã …"; "KhôngSD" (mã bỏ không có mã thay) thì báo lỗi để người tạo sửa.
// 03/12/2026: người xếp thứ tự ưu tiên + chọn ngày xuất của yêu cầu chờ duyệt (MSNV trong KHO_UU_TIEN_EMP) + nhóm quản trị kho (sửa
// giúp khi 2 người vắng). Người khác chỉ xem thứ tự.
// Thêm MSNV vào đây nếu muốn người không có quyền Duyệt vẫn lưu được thứ tự ưu tiên.
const KHO_UU_TIEN_EMP = [];
const khoCoQuyenUuTien = (user) => KHO_UU_TIEN_EMP.includes(String((user && user.empCode) || "").trim()) || !!(user && user.isExecutiveOrAdmin);
// 03/12/2026 chiều (người dùng thêm): người có quyền Duyệt yêu cầu xuất cũng xếp được thứ tự.
const khoCoQuyenXepUuTien = async (env, user) => khoCoQuyenUuTien(user) || (await khoCoQuyen(env, user, "duyet"));
function khoYcDau(body, batBuoc = false) {
  const donViNhan = khoText(body.donViNhan, 120);
  const lyDo = khoText(body.lyDo, 160);
  if (batBuoc && !donViNhan) return { loi: "Nhập đơn vị nhận hàng" };
  if (batBuoc && !lyDo) return { loi: "Nhập lý do xuất" };
  return { donViNhan, lyDo, workCenter: khoText(body.workCenter, 60), ghiChu: khoText(body.ghiChu, 300), fileName: khoText(body.fileName, 200) };
}
function khoYcDong(rows) {
  const ma10 = (v) => String(v == null ? "" : v).replace(/\s+/g, "").toUpperCase();
  const ct = [];
  const theoMa = new Map();
  const ds = Array.isArray(rows) ? rows.slice(0, 2000) : [];
  for (const [i, r0] of ds.entries()) {
    const r = r0 || {};
    const goc = ma10(r.ma);
    const thay = ma10(r.maThayThe);
    const so = `dòng ${i + 1}`;
    if (!KHO_MA_SAP_RE.test(goc)) return { loi: `${so}: mã SAP "${r.ma || ""}" không đúng dạng 10 ký tự (VD P12ST1CK30)` };
    if (thay.normalize("NFD").replace(/[\u0300-\u036f]/g, "") === "KHONGSD") {
      return { loi: `${so}: mã ${goc} đã bỏ, không có mã thay thế (KhôngSD) — sửa lại mã` };
    }
    const ma = KHO_MA_SAP_RE.test(thay) && thay !== goc ? thay : goc;
    const sl = khoNum(r.sl);
    if (!(sl > 0) || sl >= 1e7) return { loi: `${so}: số lượng của ${goc} phải lớn hơn 0` };
    const dvt = khoText(r.dvt, 20).toUpperCase();
    // SO (5/11/2026): cột Text của file = SO (không bắt buộc). Từ 02/12/2026 màn Tạo yêu cầu tự tách mỗi Project 1 yêu cầu (gửi
    // body.phieu), tick "Gộp hết" thì 1 yêu cầu nhiều SO / Project như cũ.
    const soDong = String(khoText(r.text, 80) || "").replace(/\s+/g, "").toUpperCase();
    const project = khoText(r.project, 80) || "";
    ct.push({
      stt: i + 1, ma, ma_goc: ma !== goc ? goc : null, sl, dvt, text: soDong, sn: khoText(r.sn, 60), mua: khoText(r.mua, 20),
      mau_so: khoText(r.mauSo, 40), project, color: khoText(r.color, 40), nguoi_de_nghi: khoText(r.nguoiDeNghi, 80), grid: khoText(r.grid, 20),
    });
    const g = theoMa.get(ma) || { ma, dinh_muc: 0, dvt: "", goc: new Set() };
    if (dvt && g.dvt && dvt !== g.dvt) return { loi: `Mã ${ma} có 2 đơn vị khác nhau (${g.dvt} và ${dvt}) — sửa cho cùng 1 đơn vị` };
    g.dvt = g.dvt || dvt;
    g.dinh_muc = Math.round((g.dinh_muc + sl) * 1000) / 1000;
    if (ma !== goc) g.goc.add(goc);
    theoMa.set(ma, g);
  }
  if (!ct.length) return { loi: "Chưa có dòng nào" };
  if (theoMa.size > 300) return { loi: "Tối đa 300 mã mỗi yêu cầu" };
  const dong = [...theoMa.values()].map((g) => ({ ma: g.ma, dinh_muc: g.dinh_muc, dvt: g.dvt, ghi_chu: g.goc.size ? `thay mã ${[...g.goc].join(", ")}` : "" }));
  const projects = new Map();
  for (const c of ct) if (c.project && !projects.has(c.project.toUpperCase())) projects.set(c.project.toUpperCase(), c.project);
  return { ct, dong, so: [...new Set(ct.map((c) => c.text).filter(Boolean))], project: [...projects.values()].join(", ") };
}
// Gộp yêu cầu (5/11/2026): người duyệt gộp nguyên các yêu cầu chờ duyệt mà mọi dòng cùng 1 Project + cùng COLOR (COLOR bỏ
// khoảng trắng, không phân biệt hoa thường). Khoá gộp của từng yêu cầu: null = không gộp được (trống / trộn Project, màu).
const KHO_YC_KHOA_SQL = `SELECT c.phieu_id,
    COUNT(DISTINCT UPPER(TRIM(COALESCE(c.project, '')))) AS n_pr, COUNT(DISTINCT UPPER(REPLACE(COALESCE(c.color, ''), ' ', ''))) AS n_mau,
    MIN(TRIM(COALESCE(c.project, ''))) AS project, MIN(UPPER(REPLACE(COALESCE(c.color, ''), ' ', ''))) AS mau
  FROM kho_phieu_xuat_ct c GROUP BY c.phieu_id`;
async function khoYcKhoaGop(env, ids) {
  const out = new Map();
  if (!ids.length) return out;
  const { results } = await env.DB.prepare(`SELECT * FROM (${KHO_YC_KHOA_SQL}) WHERE phieu_id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all();
  for (const r of results || []) {
    if (Number(r.n_pr) === 1 && Number(r.n_mau) === 1 && r.project && r.mau) out.set(r.phieu_id, { key: `${String(r.project).toUpperCase()}|${r.mau}`, project: r.project, mau: r.mau });
  }
  return out;
}
// ---- Báo cáo (5/11/2026) ----
// Kỳ: tu / den là ngày VN (YYYY-MM-DD, mặc định đầu tháng → hôm nay) → mốc UTC dạng created_at ('YYYY-MM-DD HH:MM:SS').
// Mốc bắt đầu báo cáo (27/11/2026, người dùng chốt): tồn đầu kỳ = tồn SAP 27.11.2026 (nạp lúc 23:59:59 27/11 giờ VN) → Tổng quan,
// Xuất nhập tồn, SO chỉ tính từ 28/11/2026; số trước đó (tồn file tháng 10, nhập xuất SAP MB51 tháng 10, mã cũ về 0 khi nạp) không
// còn vào báo cáo. Lịch sử, file Nhập / Xuất kho, danh sách tem vẫn xem được ngày cũ (không kẹp). Không xoá dữ liệu cũ.
const KHO_BC_TU = "2026-11-28";
const KHO_BC_TU_UTC = "2026-11-27 17:00:00";
// Trạng thái 1 mã SAP (28/11/2026, ô đếm theo mã — 1 mã tính 1 dù nhiều cây / nhiều tem), dùng trong GROUP BY label_code:
// T = còn ≥ 1 tem đang tồn; H = hết tồn và có lượt XUẤT thật từ mốc báo cáo; C = còn lại mà có tem chưa quét nhập.
// Mã không vào nhóm nào (về 0 khi nạp tồn SAP 27.11, chỉ còn tem cũ đã thay) thì không đếm. Khớp vòng tròn mã ở Tổng quan.
const khoMaTtCase = (a) => `CASE WHEN SUM(${a}.nhap_total > 0 AND ${a}.ton > 0.0005) > 0 THEN 'T'
  WHEN SUM(${a}.xuat_total > 0 AND EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.tem_id = ${a}.id AND g.loai = 'XUAT' AND g.created_at >= '${KHO_BC_TU_UTC}')) > 0 THEN 'H'
  WHEN SUM(${a}.nhap_total = 0) > 0 THEN 'C' END`;
// Tem thuộc mã ở nhóm tts ("T" / "H" / "C", ghép được "TCH") — lọc danh sách tem khi bấm ô đếm mã.
const khoMaTtIn = (a, tts) =>
  `${a}.label_code IN (SELECT m.label_code FROM kho_tem m GROUP BY m.label_code HAVING ${khoMaTtCase("m")} IN (${[...tts].map((x) => `'${x}'`).join(", ")}))`;
// 10 phiên kiểm kê đang mở bị đóng khi nạp tồn SAP 27.11.2026 (22:35 giờ VN), chưa quét tem nào — không phải kết quả kiểm kê:
// không dùng làm "kiểm kê gần nhất" (Kiểm kê, chi tiết tem, bot Zalo kệ lâu chưa kiểm).
const KHO_KK_DONG_NAP = "2026-11-27 15:35:19";
const khoKkThatSql = (a) =>
  `NOT (${a}.status = 'DONE' AND ${a}.finished_at = '${KHO_KK_DONG_NAP}' AND COALESCE(${a}.found_count, 0) = 0 AND COALESCE(${a}.missing_count, 0) = 0 AND COALESCE(${a}.extra_count, 0) = 0)`;
function khoKyBaoCao(searchParams, { tuMoc = false } = {}) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const homNay = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  let den = re.test(searchParams.get("den") || "") ? searchParams.get("den") : homNay;
  let tu = re.test(searchParams.get("tu") || "") ? searchParams.get("tu") : `${homNay.slice(0, 8)}01`;
  if (tu > den) [tu, den] = [den, tu];
  if (tuMoc) {
    if (tu < KHO_BC_TU) tu = KHO_BC_TU;
    if (den < tu) den = tu;
  }
  const utc = (d, them) => {
    const x = new Date(`${d}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() + them);
    x.setUTCHours(x.getUTCHours() - 7);
    return x.toISOString().slice(0, 19).replace("T", " ");
  };
  return { tu, den, a: utc(tu, 0), b: utc(den, 1) };
}
const khoR3 = (n) => Math.round(Number(n || 0) * 1000) / 1000;
// Nhóm vật tư theo đầu mã (file "ma vat tu" của kho, 5/11/2026): P12SL Da, P12SS PU, P12ST Mesh (P12ST3… = Sockbed, tên "SB(…)"),
// P12SN Component, P12SA Packing, P12XM Theo mùa MU, P12XN Theo mùa PLM. P12NL / NS / NT không có trong file → gộp theo 2 chữ
// cuối (Da / PU / Mesh, khớp nhóm SAP của MB52; P12NT3… tên vẫn là MESH nên không vào Sockbed). Đầu mã khác = Khác.
const KHO_NHOM_VT = ["DA", "PU", "MESH", "SOCKBED", "COMPONENT", "PACKING", "MUA_MU", "MUA_PLM", "KHAC"];
function khoNhomVt(ma) {
  const m = String(ma || "").toUpperCase();
  if (!m.startsWith("P12")) return "KHAC";
  const x = m.slice(3, 5);
  if (x === "SL" || x === "NL") return "DA";
  if (x === "SS" || x === "NS") return "PU";
  if (x === "ST" && m[5] === "3") return "SOCKBED";
  if (x === "ST" || x === "NT") return "MESH";
  return { SN: "COMPONENT", SA: "PACKING", XM: "MUA_MU", XN: "MUA_PLM" }[x] || "KHAC";
}
function khoNhomVtSql(col) {
  const u = `upper(${col})`;
  const x = `substr(${u}, 4, 2)`;
  return `(CASE WHEN substr(${u}, 1, 3) != 'P12' THEN 'KHAC' WHEN ${x} IN ('SL', 'NL') THEN 'DA' WHEN ${x} IN ('SS', 'NS') THEN 'PU'
    WHEN ${x} = 'ST' AND substr(${u}, 6, 1) = '3' THEN 'SOCKBED' WHEN ${x} IN ('ST', 'NT') THEN 'MESH' WHEN ${x} = 'SN' THEN 'COMPONENT'
    WHEN ${x} = 'SA' THEN 'PACKING' WHEN ${x} = 'XM' THEN 'MUA_MU' WHEN ${x} = 'XN' THEN 'MUA_PLM' ELSE 'KHAC' END)`;
}
// Tham số nhom = "DA,PU" → các nhóm hợp lệ (rỗng = mọi nhóm). Điều kiện SQL chỉ ghép id có trong KHO_NHOM_VT.
const khoNhomVtLoc = (v) => [...new Set(String(v || "").toUpperCase().split(",").map((x) => x.trim()).filter((x) => KHO_NHOM_VT.includes(x)))];
const khoNhomVtWhere = (col, nhoms) => (nhoms.length ? `${khoNhomVtSql(col)} IN (${nhoms.map((n) => `'${n}'`).join(", ")})` : "1");
// Giá (đồng / ĐVT của tem) — chỉ nhóm quản trị xem (5/11/2026): bảng kho_gia nạp từ cột GIÁ file MB52 (mã giá 0 giữ 0). Mã
// không có trong MB52: đơn giá dòng chứng từ NCU mới nhất của mã (USD × tỷ giá ở Cài đặt; chưa có tỷ giá = chưa có giá), giá
// theo yard đổi ra mét khi tem tính mét. dvtCol NULL = coi như mét.
const khoLaYardSql = (c) => `upper(replace(replace(COALESCE(${c}, ''), ' ', ''), '.', '')) IN ('Y', 'YD', 'YDS', 'YARD', 'YARDS')`;
function khoGiaSql(maCol, dvtCol, tyGia) {
  const tg = Number(tyGia) > 0 ? Number(tyGia) : "NULL";
  const veMet = (c) => `(CASE WHEN ${khoLaYardSql(c)} AND upper(COALESCE(${dvtCol}, 'M')) IN ('M', 'MET', 'MTR') THEN 1 / 0.9144 ELSE 1 END)`;
  return `COALESCE(
    (SELECT g.gia * ${veMet("g.dvt")} FROM kho_gia g WHERE g.ma = ${maCol}),
    (SELECT d.don_gia * (CASE WHEN upper(COALESCE(d.tien_te, '')) = 'USD' THEN ${tg} WHEN upper(COALESCE(d.tien_te, '')) IN ('', 'VND', 'VNĐ', 'VNđ') THEN 1 END)
       * ${veMet("COALESCE(d.dvt_goc, d.dvt)")} FROM kho_phieu_nhap_dong d WHERE d.ma = ${maCol} AND d.don_gia > 0 ORDER BY d.rowid DESC LIMIT 1))`;
}
async function khoTyGia(env) {
  const r = await env.DB.prepare("SELECT gia_tri FROM kho_cai_dat WHERE khoa = 'ty_gia_usd'").first();
  const n = Number(r && r.gia_tri);
  return n > 0 ? n : null;
}
// Giá theo mã cho danh sách mã (json_each, mỗi lần 2.000 mã) → Map mã → giá (null = chưa có giá).
async function khoGiaMa(env, mas, tyGia) {
  const out = new Map();
  const ds = [...new Set(mas.filter(Boolean))];
  for (let i = 0; i < ds.length; i += 2000) {
    const { results } = await env.DB.prepare(`SELECT j.value AS ma, ${khoGiaSql("j.value", "NULL", tyGia)} AS gia FROM json_each(?) j`)
      .bind(JSON.stringify(ds.slice(i, i + 2000)))
      .all();
    for (const r of results || []) out.set(r.ma, r.gia == null ? null : Number(r.gia));
  }
  return out;
}
const khoTien = (n) => Math.round(Number(n || 0));
// Nhập xuất SAP trong báo cáo (5/11/2026, file MB51 kho gửi — bảng kho_sap_gd): CHỈ cộng vào số nhập / xuất / lượt của báo cáo,
// không cộng trừ tồn (tồn đầu, tồn cuối vẫn theo tem). Nhập lấy SAP trước ngày kho nhập bằng app (1/11/2026), từ đó nhập theo app;
// xuất lấy SAP. Mỗi dòng chứng từ SAP = 1 lượt.
const KHO_NHAP_APP_TU = "2026-11-01";
const KHO_SAP_DUNG = `(s.loai = 'XUAT' OR s.ngay < '${KHO_NHAP_APP_TU}')`;
async function khoSapPhamVi(env) {
  const r = await env.DB.prepare(`SELECT MIN(s.ngay) AS tu, MAX(s.ngay) AS den, COUNT(*) AS n FROM kho_sap_gd s WHERE ${KHO_SAP_DUNG}`).first();
  return r && Number(r.n) ? { tu: r.tu, den: r.den, dong: Number(r.n) } : null;
}
// Xuất nhập tồn theo mã (+ ĐVT): chỉ NHAP (kể cả phần sửa số) và XUAT làm đổi tồn, kiểm kê không đổi. Tồn cuối kỳ = tồn hiện tại −
// (nhập − xuất) sau kỳ; tồn đầu kỳ = tồn cuối − nhập + xuất trong kỳ (theo lượt trên app). Sau đó cộng thêm nhập / xuất / lượt SAP
// trong kỳ (không đổi tồn); mã chỉ có trong SAP thì tồn 0. Bỏ dòng không tồn, không phát sinh. nhoms: lọc nhóm vật tư; gia ({ tyGia },
// chỉ nhóm quản trị): thêm đơn giá, gtNhap / gtXuat (đồng: lượt app × đơn giá + thành tiền SAP).
// Điều chỉnh thay tem (25/11/2026): lượt nạp file Kệ 1 (10–12/11) đưa tem cũ về 0 bằng giao dịch NHAP âm ghi chú "Tem cũ về 0 …
// thay bằng tem in lại …" — không phải nhập thật. Báo cáo tách ra cột Điều chỉnh; khi tem mới của đúng mã đó quét nhập, phần bù
// (tối đa bằng số đã đưa về 0, theo thứ tự thời gian) cũng tính Điều chỉnh, không tính Nhập. Tồn đầu / cuối không đổi.
// 27/11/2026: thêm lượt điều chỉnh do MÁY ghi (nạp tồn SAP làm tồn đầu kỳ, sửa số tổng của mã trên app) — giao dịch NHAP âm /
// dương, không phải nhập thật. Tiền tố riêng (KHO_DC_TONG / KHO_DC_SAP), không trùng ghi chú người dùng tự gõ "Điều chỉnh …".
// khoKhongDc(a) = điều kiện "không phải điều chỉnh"; khoLaDc(ghiChu) = bản JS.
const KHO_DC_TONG = "Điều chỉnh tổng mã ";
const KHO_DC_SAP = "Điều chỉnh tồn SAP ";
const KHO_DC_TIEN_TO = ["Tem cũ về 0", KHO_DC_TONG, KHO_DC_SAP];
const khoKhongDc = (a = "") => `(${KHO_DC_TIEN_TO.map((x) => `COALESCE(${a}ghi_chu, '') NOT LIKE '${x}%'`).join(" AND ")})`;
const khoLaDc = (ghiChu) => KHO_DC_TIEN_TO.slice(1).some((x) => String(ghiChu || "").startsWith(x));
const KHO_KHONG_DC_SQL = khoKhongDc();
// Soát bảo mật 27/11/2026: ghi chú người dùng tự gõ (nhập / xuất / chuyển / quay về đầu) không được bắt đầu bằng tiền tố máy dùng
// để nhận lượt điều chỉnh (KHO_DC_TIEN_TO) — nếu không, lượt nhập thật bị báo cáo xếp nhầm sang cột Điều chỉnh. Bỏ tiền tố đó
// (không phân biệt hoa thường, lặp bao nhiêu lần cũng bỏ hết). Thêm "Quay về đầu" (= KHO_QVD, khai báo phía dưới nên ghi thẳng
// chữ): mốc quay về đầu tìm theo ghi chú bắt đầu bằng chữ này. Tiền tố chỉ có chữ / số / khoảng trắng — không cần escape regex.
const KHO_DC_RE = new RegExp("^(?:(?:" + [...KHO_DC_TIEN_TO, "Quay về đầu"].map((x) => x.trim()).join("|") + ")[\\s:.,;-]*)+", "iu");
const khoGhiNguoi = (v, max) => {
  const s = khoText(v, max);
  return s ? s.replace(KHO_DC_RE, "").trim() || null : s;
};
async function khoBuThayTem(env, ky) {
  const out = new Map();
  const { results: ve0 } = await env.DB.prepare(
    `SELECT t.label_code AS ma, COALESCE(t.dvt, '') AS dvt, -SUM(g.so_luong) AS sl, MIN(g.created_at) AS tu
     FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id WHERE g.loai = 'NHAP' AND g.ghi_chu LIKE 'Tem cũ về 0%' GROUP BY t.label_code, COALESCE(t.dvt, '')`
  ).all();
  if (!(ve0 || []).length) return out;
  const con = new Map((ve0 || []).map((r) => [`${r.ma}|${r.dvt}`, { sl: Number(r.sl || 0), tu: r.tu }]));
  const { results: moi } = await env.DB.prepare(
    `SELECT t.label_code AS ma, COALESCE(t.dvt, '') AS dvt, g.so_luong AS sl, g.created_at AS luc
     FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id
     WHERE g.loai = 'NHAP' AND g.so_luong > 0 AND ${khoKhongDc("g.")} AND t.label_code IN (SELECT value FROM json_each(?)) ORDER BY g.created_at, g.rowid`
  ).bind(JSON.stringify([...new Set((ve0 || []).map((r) => r.ma))])).all();
  for (const r of moi || []) {
    const k = `${r.ma}|${r.dvt}`;
    const c = con.get(k);
    if (!c || c.sl <= 0.0005 || r.luc < c.tu) continue;
    const b = Math.min(Number(r.sl || 0), c.sl);
    c.sl = khoR3(c.sl - b);
    if (r.luc >= ky.a && r.luc < ky.b) out.set(k, khoR3((out.get(k) || 0) + b));
  }
  return out;
}
async function khoBaoCaoXnt(env, ky, { nhoms = [], gia = null } = {}) {
  const { results } = await env.DB.prepare(
    `SELECT t.label_code AS ma, COALESCE(t.dvt, '') AS dvt, MAX(t.ten_vat_tu) AS ten, COUNT(*) AS so_tem, SUM(t.ton) AS ton_nay,
            SUM(COALESCE(a.nhap_ky, 0)) AS nhap_ky, SUM(COALESCE(a.dc_ky, 0)) AS dc_ky, SUM(COALESCE(a.xuat_ky, 0)) AS xuat_ky, SUM(COALESCE(a.sau, 0)) AS sau,
            SUM(COALESCE(a.luot_nhap, 0)) AS luot_nhap, SUM(COALESCE(a.luot_xuat, 0)) AS luot_xuat${gia ? `, ${khoGiaSql("t.label_code", "t.dvt", gia.tyGia)} AS gia` : ""}
     FROM kho_tem t LEFT JOIN (
       SELECT tem_id,
              SUM(CASE WHEN loai = 'NHAP' AND created_at >= ?1 AND created_at < ?2 AND ${KHO_KHONG_DC_SQL} THEN so_luong ELSE 0 END) AS nhap_ky,
              SUM(CASE WHEN loai = 'NHAP' AND created_at >= ?1 AND created_at < ?2 AND NOT ${KHO_KHONG_DC_SQL} THEN so_luong ELSE 0 END) AS dc_ky,
              SUM(CASE WHEN loai = 'XUAT' AND created_at >= ?1 AND created_at < ?2 THEN so_luong ELSE 0 END) AS xuat_ky,
              SUM(CASE WHEN created_at >= ?2 THEN (CASE loai WHEN 'NHAP' THEN so_luong ELSE -so_luong END) ELSE 0 END) AS sau,
              SUM(CASE WHEN loai = 'NHAP' AND created_at >= ?1 AND created_at < ?2 AND ${KHO_KHONG_DC_SQL} THEN 1 ELSE 0 END) AS luot_nhap,
              SUM(CASE WHEN loai = 'XUAT' AND created_at >= ?1 AND created_at < ?2 THEN 1 ELSE 0 END) AS luot_xuat
       FROM kho_giao_dich WHERE loai IN ('NHAP', 'XUAT') GROUP BY tem_id
     ) a ON a.tem_id = t.id
     WHERE ${khoNhomVtWhere("t.label_code", nhoms)}
     GROUP BY t.label_code, COALESCE(t.dvt, '') ORDER BY t.label_code`
  ).bind(ky.a, ky.b).all();
  const { results: sap } = await env.DB.prepare(
    `SELECT s.ma, COALESCE(s.dvt, '') AS dvt, MAX(s.ten) AS ten,
            SUM(CASE WHEN s.loai = 'NHAP' THEN s.sl ELSE 0 END) AS nhap, SUM(CASE WHEN s.loai = 'XUAT' THEN s.sl ELSE 0 END) AS xuat,
            SUM(CASE WHEN s.loai = 'NHAP' THEN 1 ELSE 0 END) AS luot_nhap, SUM(CASE WHEN s.loai = 'XUAT' THEN 1 ELSE 0 END) AS luot_xuat,
            SUM(CASE WHEN s.loai = 'NHAP' THEN COALESCE(s.tien, 0) ELSE 0 END) AS tien_nhap, SUM(CASE WHEN s.loai = 'XUAT' THEN COALESCE(s.tien, 0) ELSE 0 END) AS tien_xuat
     FROM kho_sap_gd s WHERE s.ngay >= ? AND s.ngay <= ? AND ${KHO_SAP_DUNG} AND ${khoNhomVtWhere("s.ma", nhoms)}
     GROUP BY s.ma, COALESCE(s.dvt, '')`
  )
    .bind(ky.tu, ky.den)
    .all();
  const bu = await khoBuThayTem(env, ky);
  const theoKhoa = new Map();
  for (const r of results || []) {
    const tonCuoi = khoR3(Number(r.ton_nay || 0) - Number(r.sau || 0));
    const b = bu.get(`${r.ma}|${r.dvt}`) || 0;
    const nhap = khoR3(Number(r.nhap_ky || 0) - b);
    const dieuChinh = khoR3(Number(r.dc_ky || 0) + b);
    const xuat = khoR3(r.xuat_ky);
    const tonDau = khoR3(tonCuoi - nhap + xuat - dieuChinh);
    const dong = { ma: r.ma, dvt: r.dvt, ten: r.ten || "", soTem: Number(r.so_tem || 0), tonDau, nhap, xuat, dieuChinh, tonCuoi, luotNhap: Number(r.luot_nhap || 0), luotXuat: Number(r.luot_xuat || 0) };
    if (gia) {
      dong.gia = r.gia == null ? null : Number(r.gia);
      dong.gtNhap = nhap * (dong.gia || 0);
      dong.gtXuat = xuat * (dong.gia || 0);
      dong.gtDieuChinh = dieuChinh * (dong.gia || 0);
    }
    theoKhoa.set(`${r.ma}|${r.dvt}`, dong);
  }
  for (const r of sap || []) {
    const k = `${r.ma}|${r.dvt}`;
    let dong = theoKhoa.get(k);
    if (!dong) {
      dong = { ma: r.ma, dvt: r.dvt, ten: r.ten || "", soTem: 0, tonDau: 0, nhap: 0, xuat: 0, dieuChinh: 0, tonCuoi: 0, luotNhap: 0, luotXuat: 0 };
      if (gia) Object.assign(dong, { gia: undefined, gtNhap: 0, gtXuat: 0, gtDieuChinh: 0 });
      theoKhoa.set(k, dong);
    }
    dong.nhap = khoR3(dong.nhap + Number(r.nhap || 0));
    dong.xuat = khoR3(dong.xuat + Number(r.xuat || 0));
    dong.luotNhap += Number(r.luot_nhap || 0);
    dong.luotXuat += Number(r.luot_xuat || 0);
    if (gia) {
      dong.gtNhap += Number(r.tien_nhap || 0);
      dong.gtXuat += Number(r.tien_xuat || 0);
    }
  }
  const out = [...theoKhoa.values()]
    .filter((d) => Math.abs(d.tonDau) >= 0.0005 || Math.abs(d.tonCuoi) >= 0.0005 || d.luotNhap || d.luotXuat || Math.abs(d.dieuChinh) >= 0.0005)
    .sort((a, b) => a.ma.localeCompare(b.ma) || a.dvt.localeCompare(b.dvt));
  if (gia) {
    const thieu = out.filter((d) => d.gia === undefined);
    const giaMa = thieu.length ? await khoGiaMa(env, thieu.map((d) => d.ma), gia.tyGia) : new Map();
    for (const d of out) {
      if (d.gia === undefined) d.gia = giaMa.get(d.ma) ?? null;
      d.gtNhap = khoTien(d.gtNhap);
      d.gtXuat = khoTien(d.gtXuat);
      d.gtDieuChinh = khoTien(d.gtDieuChinh || 0);
    }
  }
  return out;
}
// Tình trạng vật tư theo SO: cần = dòng yêu cầu xuất (cột Text = SO) của phiếu đã duyệt / đang xuất / xuất đủ / đóng (phiếu đóng:
// cần = phần đã xuất). Đã xuất của 1 mã trong phiếu chia cho các dòng theo thứ tự trong file. Tồn: mỗi SO so với cả tồn chung của
// mã. Đang nhập = tem đã in chưa nhập + dòng chứng từ chưa in tem (tham khảo). Tình trạng: DA_XUAT_DU / DU_TON / THIEU / CHO_MUA.
// nhoms: chỉ tính mã thuộc các nhóm vật tư đó (SO không còn mã nào thì bỏ); gia: thêm đơn giá + giá trị thiếu (nhóm quản trị).
async function khoBaoCaoSo(env, { nhoms = [], gia = null } = {}) {
  const { results: ps } = await env.DB.prepare("SELECT id, ma_phieu, trang_thai FROM kho_phieu_xuat WHERE loai = 'YC' AND trang_thai IN ('DA_DUYET', 'DA_XUAT_DU', 'DA_DONG')").all();
  const ids = (ps || []).map((p) => p.id);
  const ttCua = new Map((ps || []).map((p) => [p.id, p]));
  const [ctR, dong] = await Promise.all([
    ids.length ? env.DB.prepare("SELECT * FROM kho_phieu_xuat_ct WHERE phieu_id IN (SELECT value FROM json_each(?)) ORDER BY phieu_id, stt").bind(JSON.stringify(ids)).all() : { results: [] },
    khoPhieuDong(env, ids),
  ]);
  // Chia đã xuất (phiếu, mã) cho các dòng theo thứ tự.
  const conXuat = new Map();
  const tenMa = new Map();
  for (const [pid, ds] of dong) for (const d of ds) {
    conXuat.set(`${pid}|${d.ma}`, d.daXuat);
    if (!tenMa.has(d.ma)) tenMa.set(d.ma, { ten: d.ten, dvt: d.dvt });
  }
  const theoSoMa = new Map();
  const soInfo = new Map();
  for (const c of ctR.results || []) {
    if (nhoms.length && !nhoms.includes(khoNhomVt(c.ma))) continue;
    const k = `${c.phieu_id}|${c.ma}`;
    const con = conXuat.get(k) || 0;
    const sl = khoNum(c.sl);
    const lay = Math.min(sl, con);
    conXuat.set(k, khoR3(con - lay));
    const so = String(c.text || "").trim();
    if (!so) continue;
    const p = ttCua.get(c.phieu_id);
    const can = p.trang_thai === "DA_DONG" ? lay : sl;
    const key = `${so}|${c.ma}`;
    const g = theoSoMa.get(key) || { so, ma: c.ma, dvt: c.dvt || (tenMa.get(c.ma) || {}).dvt || "", can: 0, daXuat: 0 };
    g.can = khoR3(g.can + can);
    g.daXuat = khoR3(g.daXuat + lay);
    theoSoMa.set(key, g);
    const s = soInfo.get(so) || { so, project: c.project || "", phieu: new Set() };
    if (!s.project && c.project) s.project = c.project;
    s.phieu.add(p.ma_phieu);
    soInfo.set(so, s);
  }
  const mas = [...new Set([...theoSoMa.values()].map((g) => g.ma))];
  const j = JSON.stringify(mas);
  const [tonR, chuaNhapR, chuaInR, soR] = await Promise.all([
    mas.length ? env.DB.prepare("SELECT label_code AS ma, SUM(ton) AS ton, MAX(ten_vat_tu) AS ten FROM kho_tem WHERE label_code IN (SELECT value FROM json_each(?)) GROUP BY label_code").bind(j).all() : { results: [] },
    mas.length ? env.DB.prepare("SELECT label_code AS ma, SUM(so_luong) AS sl FROM kho_tem WHERE nhap_total = 0 AND label_code IN (SELECT value FROM json_each(?)) GROUP BY label_code").bind(j).all() : { results: [] },
    mas.length
      ? env.DB.prepare(
          `SELECT d.ma, SUM(d.sl) AS sl FROM kho_phieu_nhap_dong d WHERE d.ma IN (SELECT value FROM json_each(?))
           AND NOT EXISTS (SELECT 1 FROM kho_tem t WHERE t.phieu_nhap_id = d.phieu_id AND t.phieu_nhap_dong = d.thu_tu) GROUP BY d.ma`
        ).bind(j).all()
      : { results: [] },
    env.DB.prepare("SELECT so, project, etd, mua, loai_mau FROM kho_so").all(),
  ]);
  const giaMa = gia ? await khoGiaMa(env, mas, gia.tyGia) : null;
  const ton = new Map((tonR.results || []).map((r) => [r.ma, { ton: khoR3(r.ton), ten: r.ten || "" }]));
  const dangNhap = new Map();
  for (const r of [...(chuaNhapR.results || []), ...(chuaInR.results || [])]) dangNhap.set(r.ma, khoR3((dangNhap.get(r.ma) || 0) + Number(r.sl || 0)));
  const soFile = new Map((soR.results || []).map((r) => [String(r.so).toUpperCase(), r]));
  const soDung = new Map();
  for (const g of theoSoMa.values()) if (g.can - g.daXuat > 0.0005) soDung.set(g.ma, (soDung.get(g.ma) || 0) + 1);
  const dongOut = [...theoSoMa.values()].map((g) => {
    const conCan = khoR3(Math.max(0, g.can - g.daXuat));
    const t = (ton.get(g.ma) || {}).ton || 0;
    const dn = dangNhap.get(g.ma) || 0;
    const tinhTrang = conCan < 0.0005 ? "DA_XUAT_DU" : t >= conCan - 0.0005 ? "DU_TON" : t < 0.0005 && dn < 0.0005 ? "CHO_MUA" : "THIEU";
    const d = {
      so: g.so, ma: g.ma, ten: (tenMa.get(g.ma) || {}).ten || (ton.get(g.ma) || {}).ten || "", dvt: g.dvt, can: g.can, daXuat: g.daXuat, conCan, ton: t, dangNhap: dn,
      soSoDung: soDung.get(g.ma) || 0, tinhTrang, thieu: tinhTrang === "THIEU" || tinhTrang === "CHO_MUA" ? khoR3(conCan - t) : 0,
    };
    if (giaMa) {
      d.gia = giaMa.get(g.ma) ?? null;
      d.tienThieu = khoTien(d.thieu * (d.gia || 0));
    }
    return d;
  });
  const soOut = [...soInfo.values()].map((s) => {
    const ds = dongOut.filter((d) => d.so === s.so);
    const dem = (k) => ds.filter((d) => d.tinhTrang === k).length;
    const f = soFile.get(s.so.toUpperCase()) || {};
    const tinhTrang = dem("CHO_MUA") ? "CHO_MUA" : dem("THIEU") ? "THIEU" : ds.every((d) => d.tinhTrang === "DA_XUAT_DU") ? "DA_XUAT_DU" : "DU_TON";
    const o = {
      so: s.so, project: s.project || f.project || "", etd: f.etd || null, mua: f.mua || "", loaiMau: f.loai_mau || "", phieu: [...s.phieu].sort(),
      soMa: ds.length, daXuatDu: dem("DA_XUAT_DU"), duTon: dem("DU_TON"), thieu: dem("THIEU"), choMua: dem("CHO_MUA"), tinhTrang,
    };
    if (giaMa) {
      o.tienThieu = ds.reduce((n, d) => n + d.tienThieu, 0);
      o.thieuChuaGia = ds.filter((d) => d.thieu > 0 && !d.gia).length;
    }
    return o;
  });
  soOut.sort((a, b) => ["CHO_MUA", "THIEU", "DU_TON", "DA_XUAT_DU"].indexOf(a.tinhTrang) - ["CHO_MUA", "THIEU", "DU_TON", "DA_XUAT_DU"].indexOf(b.tinhTrang) || a.so.localeCompare(b.so));
  return { so: soOut, dong: dongOut };
}
// ---- Tiến độ VTM (6/11/2026) ----
const KHO_TD_COT = ["so", "stt", "ma", "ma_goc", "project", "color_giay", "mau_so", "ss", "etd", "sample", "classify", "ncc_ma", "ncc_ten", "user_pt", "nguon_ncu",
  "chi_tiet", "mo_ta", "mau", "pantone", "dvt", "dm", "reservation", "mu_tc", "gc", "plm", "sockbed", "eta", "tt", "eta_ngay", "ghi_chu"];
// Tình trạng 1 dòng theo cột ETA VT: OK, ngày (đang về), CTT, CXL; trống / chữ khác = CHUA.
function khoTdTt(eta) {
  const v = String(eta || "").trim().toUpperCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return { tt: "DANG_VE", ngay: v };
  if (v.startsWith("OK")) return { tt: "OK", ngay: null };
  if (v.startsWith("CTT")) return { tt: "CTT", ngay: null };
  if (v.startsWith("CXL")) return { tt: "CXL", ngay: null };
  return { tt: "CHUA", ngay: null };
}
// Lọc dòng theo màn hình (tình trạng, Project, NCU, USER, ClASSIFY, ETD, ô tìm) → [where, binds].
function khoTdLoc(sp) {
  const w = ["1 = 1"];
  const b = [];
  for (const [k, cot] of [["tt", "tt"], ["project", "project"], ["ncc", "ncc_ten"], ["user", "user_pt"], ["classify", "classify"]]) {
    const v = khoText(sp.get(k), 120);
    if (v) {
      w.push(`${cot} = ?`);
      b.push(v);
    }
  }
  const tu = sp.get("etdTu");
  const den = sp.get("etdDen");
  if (/^\d{4}-\d{2}-\d{2}$/.test(tu || "")) (w.push("etd >= ?"), b.push(tu));
  if (/^\d{4}-\d{2}-\d{2}$/.test(den || "")) (w.push("etd <= ?"), b.push(den));
  // Bộ phận theo mã SO (19/11/2026): bp = KD | CN.
  const bp = sp.get("bp");
  if (bp === "KD" || bp === "CN") w.push(`${khoBoPhanSoSql("so")} = '${bp}'`);
  const q = khoText(sp.get("q"), 80);
  if (q) {
    w.push("(so LIKE ? OR ma LIKE ? OR ma_goc LIKE ? OR project LIKE ? OR mo_ta LIKE ? OR ncc_ten LIKE ?)");
    b.push(...Array(6).fill(`%${q}%`));
  }
  return [w.join(" AND "), b];
}
// Bước sau file VTM của từng mã (dùng chung mọi SO): chứng từ NCU (tổng SL, số chứng từ), tem in từ chứng từ, đã nhập, tồn.
async function khoTdBuoc(env, mas) {
  const out = new Map();
  for (let i = 0; i < mas.length; i += 800) {
    const j = JSON.stringify(mas.slice(i, i + 800));
    const [ct, tem] = await Promise.all([
      env.DB.prepare(
        `SELECT d.ma, SUM(d.sl) AS sl, MAX(d.dvt) AS dvt, COUNT(DISTINCT d.phieu_id) AS n, GROUP_CONCAT(DISTINCT p.so_chung_tu) AS ct
         FROM kho_phieu_nhap_dong d JOIN kho_phieu_nhap p ON p.id = d.phieu_id WHERE d.ma IN (SELECT value FROM json_each(?)) GROUP BY d.ma`
      ).bind(j).all(),
      env.DB.prepare(
        `SELECT label_code AS ma, SUM(CASE WHEN phieu_nhap_id IS NOT NULL AND COALESCE(chua_in, 0) = 0 THEN 1 ELSE 0 END) AS tem_in,
           SUM(nhap_total) AS nhap, SUM(ton) AS ton, MAX(dvt) AS dvt FROM kho_tem WHERE label_code IN (SELECT value FROM json_each(?)) GROUP BY label_code`
      ).bind(j).all(),
    ]);
    for (const r of ct.results || []) out.set(r.ma, { ctSl: khoR3(r.sl), ctDvt: r.dvt || "", ctSo: r.n, ct: String(r.ct || "").split(",").filter(Boolean).slice(0, 6), temIn: 0, nhap: 0, ton: 0, dvt: "" });
    for (const r of tem.results || []) {
      const x = out.get(r.ma) || { ctSl: 0, ctDvt: "", ctSo: 0, ct: [] };
      out.set(r.ma, { ...x, temIn: Number(r.tem_in || 0), nhap: khoR3(r.nhap), ton: khoR3(r.ton), dvt: r.dvt || "" });
    }
  }
  return out;
}
// Yêu cầu xuất theo SO + mã (cột Text của file TEMPLATE = SO, mã gốc trước mã thay thế): SL đã yêu cầu (mọi yêu cầu, trừ phiếu
// đã gộp vào phiếu khác), đã duyệt, đã xuất (chia số đã xuất của phiếu cho các dòng theo thứ tự — giống báo cáo Theo SO).
async function khoTdYc(env) {
  const { results: ps } = await env.DB.prepare("SELECT id, ma_phieu, trang_thai FROM kho_phieu_xuat WHERE loai = 'YC' AND trang_thai != 'DA_GOP'").all();
  const ids = (ps || []).map((p) => p.id);
  const ttCua = new Map((ps || []).map((p) => [p.id, p]));
  const out = new Map();
  if (!ids.length) return out;
  const duyet = ids.filter((id) => !["NHAP", "TRA_LAI"].includes(ttCua.get(id).trang_thai));
  const [ctR, dong] = await Promise.all([
    env.DB.prepare("SELECT phieu_id, ma, ma_goc, sl, text FROM kho_phieu_xuat_ct WHERE phieu_id IN (SELECT value FROM json_each(?)) ORDER BY phieu_id, stt").bind(JSON.stringify(ids)).all(),
    khoPhieuDong(env, duyet),
  ]);
  const conXuat = new Map();
  for (const [pid, ds] of dong) for (const d of ds) conXuat.set(`${pid}|${d.ma}`, d.daXuat);
  for (const c of ctR.results || []) {
    const so = String(c.text || "").replace(/\s+/g, "").toUpperCase();
    if (!so) continue;
    const p = ttCua.get(c.phieu_id);
    const sl = khoNum(c.sl);
    const k = `${c.phieu_id}|${c.ma}`;
    const con = conXuat.get(k) || 0;
    const lay = Math.min(sl, con);
    conXuat.set(k, khoR3(con - lay));
    const key = `${so}|${String(c.ma_goc || c.ma).toUpperCase()}`;
    const g = out.get(key) || { tao: 0, duyet: 0, daXuat: 0, phieu: [] };
    g.tao = khoR3(g.tao + sl);
    if (!["NHAP", "TRA_LAI"].includes(p.trang_thai)) g.duyet = khoR3(g.duyet + (p.trang_thai === "DA_DONG" ? lay : sl));
    g.daXuat = khoR3(g.daXuat + lay);
    if (!g.phieu.includes(p.ma_phieu)) g.phieu.push(p.ma_phieu);
    out.set(key, g);
  }
  return out;
}
// 1 dòng chi tiết (SO hoặc mã mở ra / Excel): dòng file + bước của mã + yêu cầu xuất của đúng SO.
function khoTdDong(r, buoc, yc) {
  const b = (r.ma && buoc.get(r.ma)) || null;
  const y = (r.ma && yc.get(`${r.so}|${r.ma}`)) || null;
  return {
    so: r.so, stt: r.stt, ma: r.ma || "", maGoc: r.ma_goc || "", project: r.project || "", colorGiay: r.color_giay || "", mauSo: r.mau_so || "", ss: r.ss || "",
    etd: r.etd || "", sample: r.sample || "", classify: r.classify || "", nccMa: r.ncc_ma || "", nccTen: r.ncc_ten || "", user: r.user_pt || "", nguonNcu: r.nguon_ncu || "",
    chiTiet: r.chi_tiet || "", moTa: r.mo_ta || "", mau: r.mau || "", pantone: r.pantone || "", dvt: r.dvt || "", dm: r.dm == null ? null : khoNum(r.dm),
    reservation: r.reservation || "", muTc: r.mu_tc || "", gc: r.gc || "", plm: r.plm || "", sockbed: r.sockbed || "", eta: r.eta || "", tt: r.tt || "CHUA",
    etaNgay: r.eta_ngay || "", ghiChu: r.ghi_chu || "",
    buoc: b && { ctSl: b.ctSl, ctDvt: b.ctDvt, ctSo: b.ctSo, ct: b.ct, temIn: b.temIn, nhap: b.nhap, ton: b.ton, dvt: b.dvt },
    yc: y && { tao: y.tao, duyet: y.duyet, daXuat: y.daXuat, phieu: y.phieu },
  };
}
// Danh mục VTM (kho_vtm theo mã + NCU + ngày về ở cột MŨ&TC, kho_vtm_info, kho_ncc): câu lệnh ghi cho rows / ncc / info —
// dùng cho mục Danh mục (tải file VTM) và Tiến độ VTM (6/11/2026). Trả { stmts, soDong, soMoi, soNcc, soInfo }.
async function khoLuuVtm(env, fileName, body) {
  const rowMap = new Map();
  for (const r of Array.isArray(body.rows) ? body.rows : []) {
    const ma = String((r && r.ma) || "").trim().toUpperCase();
    const ngay = String((r && r.ngayNhap) || "");
    if (!KHO_MA_SAP_RE.test(ma) || !/^\d{4}-\d{2}-\d{2}$/.test(ngay)) continue;
    const nccMa = khoNccMa(r.nccMa);
    const nccTen = khoText(r.nccTen, 120);
    const mau = khoText(r.mau, 200);
    const pantone = khoText(r.pantone, 80);
    const moTa = khoText(r.moTa, 300);
    const khoa = [ma, khoNccKhoa(nccMa, nccTen), khoTimPart(mau), ngay].join("|");
    rowMap.set(khoa, {
      id: khoNewTemId(), khoa, ma, nccMa, nccTen, moTa, mau, pantone, dvt: khoText(r.dvt, 20), ngay, fileName,
      tim: khoTim(ma, moTa, nccMa, nccTen, mau, pantone),
    });
  }
  const nccMap = new Map();
  for (const x of Array.isArray(body.ncc) ? body.ncc : []) {
    const ten = khoText(x && x.ten, 120);
    if (ten) nccMap.set(khoNccKhoa(x.ma, ten), [khoNccKhoa(x.ma, ten), khoNccMa(x.ma), ten]);
  }
  const infoMap = new Map();
  for (const x of Array.isArray(body.info) ? body.info : []) {
    const ma = String((x && x.ma) || "").trim().toUpperCase();
    if (!KHO_MA_SAP_RE.test(ma)) continue;
    const nccMa = khoNccMa(x.nccMa);
    const nccTen = khoText(x.nccTen, 120);
    const mau = khoText(x.mau, 200);
    const pantone = khoText(x.pantone, 80);
    const moTa = khoText(x.moTa, 300);
    infoMap.set(ma, { ma, nccMa, nccTen, mau, pantone, moTa, dvt: khoText(x.dvt, 20), fileName, tim: khoTim(ma, moTa, nccMa, nccTen, mau, pantone) });
  }
  const info = [...infoMap.values()];
  const list = [...rowMap.values()];
  if (!list.length && !nccMap.size && !info.length) return { stmts: [], soDong: 0, soMoi: 0, soNcc: 0, soInfo: 0 };
  const before = list.length
    ? await env.DB.prepare("SELECT COUNT(*) AS n FROM kho_vtm WHERE khoa IN (SELECT value FROM json_each(?))").bind(JSON.stringify(list.map((r) => r.khoa))).first()
    : { n: 0 };
  const stmts = [];
  for (let i = 0; i < list.length; i += 500) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO kho_vtm (id, khoa, ma, ncc_ma, ncc_ten, mo_ta, mau, pantone, dvt, ngay_nhap, file_name, tim)
         SELECT json_extract(value, '$.id'), json_extract(value, '$.khoa'), json_extract(value, '$.ma'), json_extract(value, '$.nccMa'),
           json_extract(value, '$.nccTen'), json_extract(value, '$.moTa'), json_extract(value, '$.mau'), json_extract(value, '$.pantone'),
           json_extract(value, '$.dvt'), json_extract(value, '$.ngay'), json_extract(value, '$.fileName'), json_extract(value, '$.tim')
         FROM json_each(?) WHERE true
         ON CONFLICT(khoa) DO UPDATE SET ncc_ten = excluded.ncc_ten, mo_ta = excluded.mo_ta, pantone = excluded.pantone, dvt = excluded.dvt,
           file_name = excluded.file_name, tim = excluded.tim, updated_at = CURRENT_TIMESTAMP`
      ).bind(JSON.stringify(list.slice(i, i + 500)))
    );
  }
  if (nccMap.size) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO kho_ncc (khoa, ma, ten, nguon)
         SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), 'VTM' FROM json_each(?) WHERE true
         ON CONFLICT(khoa) DO UPDATE SET ma = excluded.ma, ten = excluded.ten, nguon = 'VTM' WHERE COALESCE(kho_ncc.nguon, '') != 'NGUON'`
      ).bind(JSON.stringify([...nccMap.values()]))
    );
  }
  // NCU + màu theo mã: file mới nhất ghi đè.
  for (let i = 0; i < info.length; i += 500) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO kho_vtm_info (ma, ncc_ma, ncc_ten, mau, pantone, mo_ta, dvt, file_name, tim)
         SELECT json_extract(value, '$.ma'), json_extract(value, '$.nccMa'), json_extract(value, '$.nccTen'), json_extract(value, '$.mau'),
           json_extract(value, '$.pantone'), json_extract(value, '$.moTa'), json_extract(value, '$.dvt'), json_extract(value, '$.fileName'),
           json_extract(value, '$.tim')
         FROM json_each(?) WHERE true
         ON CONFLICT(ma) DO UPDATE SET ncc_ma = excluded.ncc_ma, ncc_ten = excluded.ncc_ten, mau = excluded.mau, pantone = excluded.pantone,
           mo_ta = excluded.mo_ta, dvt = excluded.dvt, file_name = excluded.file_name, tim = excluded.tim, updated_at = CURRENT_TIMESTAMP`
      ).bind(JSON.stringify(info.slice(i, i + 500)))
    );
  }
  return { stmts, soDong: list.length, soMoi: list.length - Number((before && before.n) || 0), soNcc: nccMap.size, soInfo: info.length };
}
// Mốc biểu đồ "Vật tư tồn kho theo năm" (5/11/2026): 6 tháng gần nhất, phần còn lại của năm nay, 2 năm trước, cũ hơn (chỉ hiện
// khi có tem). Các cột không trùng nhau, cộng lại đúng bằng cả tồn.
function khoMocTheoNam(homNay) {
  const y = Number(homNay.slice(0, 4));
  const doi = (s, f) => {
    const d = new Date(`${s}T00:00:00Z`);
    f(d);
    return d.toISOString().slice(0, 10);
  };
  const s6 = doi(homNay, (d) => d.setUTCMonth(d.getUTCMonth() - 6));
  const truocS6 = doi(s6, (d) => d.setUTCDate(d.getUTCDate() - 1));
  const out = [{ id: "6t", nhan: s6.startsWith(String(y)) ? `6 tháng ${y}` : "6 tháng gần nhất", tu: s6, den: homNay }];
  for (const nam of [y, y - 1, y - 2]) {
    const den = [`${nam}-12-31`, truocS6].sort()[0];
    out.push({ id: String(nam), nhan: `Năm ${nam}`, tu: `${nam}-01-01`, den: den >= `${nam}-01-01` ? den : null });
  }
  out.push({ id: "cu", nhan: `Trước ${y - 2}`, tu: null, den: `${y - 3}-12-31` });
  return out;
}
// Ngày vào kho của tem (ngày VN): lần nhập đầu tiên; tem tồn đầu kỳ (không có lượt nhập) lấy ngày trên tem.
const KHO_NGAY_VAO_SQL = `COALESCE(date(datetime((SELECT MIN(g.created_at) FROM kho_giao_dich g WHERE g.tem_id = t.id AND g.loai = 'NHAP' AND g.so_luong > 0 AND ${khoKhongDc("g.")}), '+7 hours')),
  substr(t.label_date, 1, 10), date(datetime(t.created_at, '+7 hours')))`;
// Tổng quan: ô + số liệu các biểu đồ (kỳ cho lượt nhập / xuất và top mã xuất; còn lại là hiện tại). nhoms: lọc nhóm vật tư; chiNgay:
// chỉ lượt nhập / xuất theo ngày (trang Xuất nhập tồn). gia ({ tyGia }, nhóm quản trị): thêm tiền — tồn đầu / nhập / xuất / tồn cuối
// kỳ, chờ nhập (tem chưa nhập + chứng từ chưa in tem), yêu cầu chờ duyệt, thiếu theo SO (theo mã: tổng còn cần các SO − tồn), tồn
// trên 12 tháng; tồn theo năm kèm tiền. Tem giá 0 / chưa có giá tính 0 đồng, đếm riêng.
async function khoBaoCaoTongQuan(env, ky, { nhoms = [], gia = null, chiNgay = false } = {}) {
  const locT = khoNhomVtWhere("t.label_code", nhoms);
  const ngayQ = env.DB.prepare(
    `SELECT date(datetime(g.created_at, '+7 hours')) AS ngay, SUM(CASE WHEN g.loai = 'NHAP' THEN 1 ELSE 0 END) AS nhap, SUM(CASE WHEN g.loai = 'XUAT' THEN 1 ELSE 0 END) AS xuat
     FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id WHERE g.loai IN ('NHAP', 'XUAT') AND ${khoKhongDc("g.")} AND g.created_at >= ? AND g.created_at < ? AND ${locT} GROUP BY ngay ORDER BY ngay`
  )
    .bind(ky.a, ky.b)
    .all();
  const locS = khoNhomVtWhere("s.ma", nhoms);
  const sapNgayQ = env.DB.prepare(
    `SELECT s.ngay, SUM(CASE WHEN s.loai = 'NHAP' THEN 1 ELSE 0 END) AS nhap, SUM(CASE WHEN s.loai = 'XUAT' THEN 1 ELSE 0 END) AS xuat
     FROM kho_sap_gd s WHERE s.ngay >= ? AND s.ngay <= ? AND ${KHO_SAP_DUNG} AND ${locS} GROUP BY s.ngay`
  )
    .bind(ky.tu, ky.den)
    .all();
  // Lượt theo ngày = lượt trên app + dòng chứng từ SAP cùng ngày.
  const theoNgay = (...ds) => {
    const m = new Map();
    for (const d of ds)
      for (const x of d.results || []) {
        const g = m.get(x.ngay) || { ngay: x.ngay, nhap: 0, xuat: 0 };
        g.nhap += Number(x.nhap || 0);
        g.xuat += Number(x.xuat || 0);
        m.set(x.ngay, g);
      }
    return [...m.values()].sort((a, b) => a.ngay.localeCompare(b.ngay));
  };
  if (chiNgay) {
    const [a, b, sap] = await Promise.all([ngayQ, sapNgayQ, khoSapPhamVi(env)]);
    return { tu: ky.tu, den: ky.den, theoNgay: theoNgay(a, b), sap };
  }
  const homNay = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const y = Number(homNay.slice(0, 4));
  const moc = khoMocTheoNam(homNay);
  const moc12 = `${y - 1}${homNay.slice(4)}`;
  const tg = gia && gia.tyGia;
  const ycLoc = nhoms.length ? `AND EXISTS (SELECT 1 FROM kho_phieu_xuat_dong d WHERE d.phieu_id = kho_phieu_xuat.id AND ${khoNhomVtWhere("d.ma", nhoms)})` : "";
  const [tem, luot, ngay, ke, nam, top, yc, so, xnt, choNhap, ycTien, giaFile, sapNgay, sapLuot, sapTop, sap, temMa, maTt] = await Promise.all([
    env.DB.prepare(
      `SELECT COUNT(*) AS tong, SUM(CASE WHEN t.nhap_total = 0 THEN 1 ELSE 0 END) AS chua_nhap, SUM(CASE WHEN t.nhap_total > 0 AND t.ton > 0.0005 THEN 1 ELSE 0 END) AS trong_kho,
              SUM(CASE WHEN t.nhap_total > 0 AND t.ton <= 0.0005 AND t.xuat_total > 0
                        AND EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.tem_id = t.id AND g.loai = 'XUAT' AND g.created_at >= ?) THEN 1 ELSE 0 END) AS het,
              COUNT(DISTINCT CASE WHEN t.ton > 0.0005 THEN t.label_code END) AS ma_co_ton
       FROM kho_tem t WHERE ${locT}`
    )
      .bind(KHO_BC_TU_UTC)
      .first(),
    env.DB.prepare(
      `SELECT SUM(CASE WHEN g.loai = 'NHAP' THEN 1 ELSE 0 END) AS nhap, SUM(CASE WHEN g.loai = 'XUAT' THEN 1 ELSE 0 END) AS xuat
       FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id WHERE g.created_at >= ? AND g.created_at < ? AND ${khoKhongDc("g.")} AND ${locT}`
    )
      .bind(ky.a, ky.b)
      .first(),
    ngayQ,
    env.DB.prepare(`SELECT TRIM(COALESCE(t.vi_tri, '')) AS vt, t.label_code AS ma FROM kho_tem t WHERE t.nhap_total > 0 AND t.ton > 0.0005 AND ${locT} GROUP BY vt, ma`).all(),
    env.DB.prepare(
      `SELECT CASE WHEN ngay >= ?1 THEN '6t' WHEN ngay >= ?2 THEN ?3 WHEN ngay >= ?4 THEN ?5 WHEN ngay >= ?6 THEN ?7 ELSE 'cu' END AS moc,
              COUNT(*) AS tem, SUM(ton * COALESCE(gia, 0)) AS tien, SUM(CASE WHEN COALESCE(gia, 0) > 0 THEN 0 ELSE 1 END) AS chua_gia,
              SUM(CASE WHEN ngay < ?8 THEN ton * COALESCE(gia, 0) ELSE 0 END) AS tren12, SUM(CASE WHEN ngay < ?8 THEN 1 ELSE 0 END) AS tren12_tem
       FROM (SELECT t.ton, ${gia ? khoGiaSql("t.label_code", "t.dvt", tg) : "NULL"} AS gia, ${KHO_NGAY_VAO_SQL} AS ngay
             FROM kho_tem t WHERE t.nhap_total > 0 AND t.ton > 0.0005 AND ${locT})
       GROUP BY moc`
    )
      .bind(moc[0].tu, `${y}-01-01`, String(y), `${y - 1}-01-01`, String(y - 1), `${y - 2}-01-01`, String(y - 2), moc12)
      .all(),
    env.DB.prepare(
      `SELECT t.label_code AS ma, MAX(t.ten_vat_tu) AS ten, COUNT(*) AS luot FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id
       WHERE g.loai = 'XUAT' AND g.created_at >= ? AND g.created_at < ? AND ${locT} GROUP BY t.label_code ORDER BY luot DESC, ma LIMIT 50`
    )
      .bind(ky.a, ky.b)
      .all(),
    env.DB.prepare(
      `SELECT SUM(CASE WHEN trang_thai = 'NHAP' THEN 1 ELSE 0 END) AS cho_duyet,
              SUM(CASE WHEN trang_thai = 'DA_DUYET' AND EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.phieu_xuat_id = kho_phieu_xuat.id AND g.loai = 'XUAT') THEN 1 ELSE 0 END) AS dang_xuat,
              SUM(CASE WHEN trang_thai = 'DA_DUYET' AND NOT EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.phieu_xuat_id = kho_phieu_xuat.id AND g.loai = 'XUAT') THEN 1 ELSE 0 END) AS chua_xuat
       FROM kho_phieu_xuat WHERE loai = 'YC' ${ycLoc}`
    ).first(),
    khoBaoCaoSo(env, { nhoms, gia }),
    gia ? khoBaoCaoXnt(env, ky, { nhoms, gia }) : null,
    gia
      ? env.DB.prepare(
          `SELECT SUM(COALESCE(x.sl, 0) * COALESCE(${khoGiaSql("x.ma", "x.dvt", tg)}, 0)) AS tien FROM (
             SELECT t.label_code AS ma, t.so_luong AS sl, t.dvt FROM kho_tem t WHERE t.nhap_total = 0 AND ${locT}
             UNION ALL
             SELECT d.ma, d.sl, d.dvt FROM kho_phieu_nhap_dong d WHERE ${khoNhomVtWhere("d.ma", nhoms)}
               AND NOT EXISTS (SELECT 1 FROM kho_tem t WHERE t.phieu_nhap_id = d.phieu_id AND t.phieu_nhap_dong = d.thu_tu)
           ) x`
        ).first()
      : null,
    gia
      ? env.DB.prepare(
          `SELECT SUM(d.dinh_muc * COALESCE(${khoGiaSql("d.ma", "d.dvt", tg)}, 0)) AS tien FROM kho_phieu_xuat_dong d JOIN kho_phieu_xuat p ON p.id = d.phieu_id
           WHERE p.loai = 'YC' AND p.trang_thai = 'NHAP' AND ${khoNhomVtWhere("d.ma", nhoms)}`
        ).first()
      : null,
    gia ? env.DB.prepare("SELECT MAX(ngay_file) AS ngay, COUNT(*) AS n FROM kho_gia").first() : null,
    sapNgayQ,
    env.DB.prepare(
      `SELECT SUM(CASE WHEN s.loai = 'NHAP' THEN 1 ELSE 0 END) AS nhap, SUM(CASE WHEN s.loai = 'XUAT' THEN 1 ELSE 0 END) AS xuat
       FROM kho_sap_gd s WHERE s.ngay >= ? AND s.ngay <= ? AND ${KHO_SAP_DUNG} AND ${locS}`
    )
      .bind(ky.tu, ky.den)
      .first(),
    env.DB.prepare(
      `SELECT s.ma, MAX(s.ten) AS ten, COUNT(*) AS luot FROM kho_sap_gd s
       WHERE s.loai = 'XUAT' AND s.ngay >= ? AND s.ngay <= ? AND ${locS} GROUP BY s.ma ORDER BY luot DESC, s.ma LIMIT 50`
    )
      .bind(ky.tu, ky.den)
      .all(),
    khoSapPhamVi(env),
    gia
      ? null
      : env.DB.prepare(`SELECT t.label_code AS ma, MAX(t.ten_vat_tu) AS ten, COUNT(*) AS n FROM kho_tem t WHERE t.nhap_total > 0 AND t.ton > 0.0005 AND ${locT} GROUP BY t.label_code`).all(),
    // Mã SAP theo trạng thái (25/11/2026): 1 mã tính 1 — trong kho (còn ≥1 tem tồn) > đã xuất hết > chưa nhập kho (chỉ có tem chưa
    // quét nhập). 27/11/2026 (mốc KHO_BC_TU): "đã xuất hết" chỉ tính mã có lượt XUẤT thật từ mốc trở đi; mã cũ về 0 do nạp tồn SAP
    // 27.11 (không có trong file SAP, không xuất) không còn đếm.
    env.DB.prepare(
      `SELECT SUM(tt = 'T') AS trong_kho, SUM(tt = 'H') AS het, SUM(tt = 'C') AS chua_nhap FROM (
         SELECT CASE WHEN SUM(t.nhap_total > 0 AND t.ton > 0.0005) > 0 THEN 'T'
                     WHEN SUM(t.xuat_total > 0 AND EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.tem_id = t.id AND g.loai = 'XUAT' AND g.created_at >= ?)) > 0 THEN 'H'
                     WHEN SUM(t.nhap_total = 0) > 0 THEN 'C' END AS tt
         FROM kho_tem t WHERE ${locT} GROUP BY t.label_code)`
    )
      .bind(KHO_BC_TU_UTC)
      .first(),
  ]);
  // Pareto ABC (21/11/2026): xếp mã theo giá trị tồn cuối kỳ (nhóm quản trị) hoặc số tem đang tồn; A = các mã chiếm 80% đầu, B = tới 95%, C = còn lại.
  const pareto = (() => {
    const m = new Map();
    if (gia) for (const d of xnt) { const g = m.get(d.ma) || { ma: d.ma, ten: d.ten || "", gt: 0 }; g.gt += (d.tonCuoi || 0) * (d.gia || 0); m.set(d.ma, g); }
    else for (const r of (temMa && temMa.results) || []) m.set(r.ma, { ma: r.ma, ten: r.ten || "", gt: Number(r.n || 0) });
    const xs = [...m.values()].filter((x) => x.gt > 0).sort((a, b) => b.gt - a.gt || a.ma.localeCompare(b.ma));
    const tong = xs.reduce((n, x) => n + x.gt, 0);
    const lop = { A: { ma: 0, gt: 0 }, B: { ma: 0, gt: 0 }, C: { ma: 0, gt: 0 } };
    const topP = [];
    let lk = 0;
    xs.forEach((x, i) => {
      const l = lk / tong < 0.8 ? "A" : lk / tong < 0.95 ? "B" : "C";
      lk += x.gt;
      lop[l].ma++;
      lop[l].gt += x.gt;
      if (i < 10) topP.push({ ma: x.ma, ten: x.ten, gt: gia ? khoTien(x.gt) : x.gt, lk: Math.round((lk / tong) * 1000) / 10 });
    });
    const tron = (o) => ({ ma: o.ma, gt: gia ? khoTien(o.gt) : o.gt });
    return { theo: gia ? "tien" : "tem", tong: gia ? khoTien(tong) : tong, soMa: xs.length, lop: { A: tron(lop.A), B: tron(lop.B), C: tron(lop.C) }, top: topP };
  })();
  // 10 mã xuất nhiều lượt nhất (app + SAP). Kỳ không có lượt xuất nào: 10 mã nhiều tem đang tồn nhất, 0 lượt (biểu đồ luôn có khung).
  const topMap = new Map();
  for (const x of [...(top.results || []), ...(sapTop.results || [])]) {
    const g = topMap.get(x.ma) || { ma: x.ma, ten: x.ten || "", luot: 0 };
    g.luot += Number(x.luot || 0);
    if (!g.ten && x.ten) g.ten = x.ten;
    topMap.set(x.ma, g);
  }
  let topXuat = [...topMap.values()].sort((a, b) => b.luot - a.luot || a.ma.localeCompare(b.ma)).slice(0, 10);
  const topXuatDuPhong = !topXuat.length;
  if (topXuatDuPhong) {
    const { results: nhieuTem } = await env.DB.prepare(
      `SELECT t.label_code AS ma, MAX(t.ten_vat_tu) AS ten, COUNT(*) AS n FROM kho_tem t WHERE t.nhap_total > 0 AND t.ton > 0.0005 AND ${locT}
       GROUP BY t.label_code ORDER BY n DESC, t.label_code LIMIT 10`
    ).all();
    topXuat = (nhieuTem || []).map((r) => ({ ma: r.ma, ten: r.ten || "", luot: 0 }));
  }
  const demSo = (k) => so.so.filter((s) => s.tinhTrang === k).length;
  const namR = new Map((nam.results || []).map((r) => [r.moc, r]));
  const theoNam = moc
    .map((m) => {
      const r = namR.get(m.id) || {};
      const o = { id: m.id, nhan: m.nhan, tu: m.tu, den: m.den, tem: Number(r.tem || 0) };
      if (gia) o.tien = khoTien(r.tien);
      return o;
    })
    .filter((m) => m.id !== "cu" || m.tem);
  let tien = null;
  if (gia) {
    const cong = (f) => khoTien(xnt.reduce((n, d) => n + f(d) * (d.gia || 0), 0));
    // Thiếu theo SO tính theo mã: các SO cùng mã so với 1 tồn chung, nên lấy tổng còn cần − tồn (không cộng thiếu từng SO).
    const theoMa = new Map();
    for (const d of so.dong) {
      const g = theoMa.get(d.ma) || { con: 0, ton: d.ton, gia: d.gia || 0 };
      g.con += d.conCan;
      theoMa.set(d.ma, g);
    }
    tien = {
      tonDau: cong((d) => d.tonDau),
      nhap: khoTien(xnt.reduce((n, d) => n + (d.gtNhap || 0), 0)),
      xuat: khoTien(xnt.reduce((n, d) => n + (d.gtXuat || 0), 0)),
      dieuChinh: khoTien(xnt.reduce((n, d) => n + (d.gtDieuChinh || 0), 0)),
      tonCuoi: cong((d) => d.tonCuoi),
      choNhap: khoTien(choNhap && choNhap.tien),
      ycChoDuyet: khoTien(ycTien && ycTien.tien),
      thieuSo: khoTien([...theoMa.values()].reduce((n, g) => n + Math.max(0, g.con - g.ton) * g.gia, 0)),
      tonTren12: khoTien([...namR.values()].reduce((n, r) => n + Number(r.tren12 || 0), 0)),
      temChuaGia: [...namR.values()].reduce((n, r) => n + Number(r.chua_gia || 0), 0),
      tyGia: tg || null,
      giaNgay: (giaFile && giaFile.ngay) || null,
    };
  }
  const theoKeMa = (() => {
    const m = new Map();
    const coVt = new Set();
    for (const r of ke.results || []) {
      const k = String(r.vt || "").replace(/(\s+T\d+)?(\s+Ô\d+)?$/i, "").trim();
      if (!m.has(k)) m.set(k, new Set());
      m.get(k).add(r.ma);
      if (k) coVt.add(r.ma);
    }
    return { list: [...m.entries()].map(([k, x]) => ({ ke: k, n: x.size })).sort((a, b) => b.n - a.n), coVt: coVt.size };
  })();
  return {
    tu: ky.tu,
    den: ky.den,
    xemGia: !!gia,
    o: {
      maCoTon: Number(tem.ma_co_ton || 0), temTrongKho: Number(tem.trong_kho || 0), temChuaNhap: Number(tem.chua_nhap || 0), temHet: Number(tem.het || 0),
      maTrongKho: Number((maTt && maTt.trong_kho) || 0), maChuaNhap: Number((maTt && maTt.chua_nhap) || 0), maHet: Number((maTt && maTt.het) || 0), maCoViTri: theoKeMa.coVt,
      luotNhap: Number(luot.nhap || 0) + Number(sapLuot.nhap || 0), luotXuat: Number(luot.xuat || 0) + Number(sapLuot.xuat || 0), ycChoDuyet: Number(yc.cho_duyet || 0), phieuDangXuat: Number(yc.dang_xuat || 0), phieuChuaXuat: Number(yc.chua_xuat || 0),
      soThieu: demSo("THIEU"), soChoMua: demSo("CHO_MUA"), soTong: so.so.length,
      temTren12: [...namR.values()].reduce((n, r) => n + Number(r.tren12_tem || 0), 0),
    },
    pareto,
    tien,
    sap,
    theoNgay: theoNgay(ngay, sapNgay),
    // Kệ = vị trí bỏ phần tầng / ô cuối ("K7 T3 Ô1" → K7, "KỆ TẠM LUẬT T1" → KỆ TẠM LUẬT). 28/11/2026: n = số mã SAP đang tồn ở kệ
    // (1 mã nằm 2 kệ thì tính ở cả 2); ke "" = mã có tem đang tồn chưa có vị trí (gồm mã chỉ có tồn SAP, chưa có tem thật).
    theoKe: theoKeMa.list,
    theoNam,
    topXuat,
    topXuatDuPhong,
    soTheoTinhTrang: { DA_XUAT_DU: demSo("DA_XUAT_DU"), DU_TON: demSo("DU_TON"), THIEU: demSo("THIEU"), CHO_MUA: demSo("CHO_MUA") },
  };
}
// SO đang nằm trong yêu cầu xuất khác chưa đóng (chờ duyệt / trả lại / đã duyệt chưa xuất đủ) — cảnh báo trùng, vẫn cho tạo.
async function khoYcTrungSo(env, sos, boQuaId = "") {
  const ds = [...new Set((sos || []).map((s) => String(s || "").replace(/\s+/g, "").toUpperCase()).filter(Boolean))].slice(0, 300);
  if (!ds.length) return [];
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT c.text AS so, p.id, p.ma_phieu FROM kho_phieu_xuat_ct c JOIN kho_phieu_xuat p ON p.id = c.phieu_id
     WHERE p.loai = 'YC' AND p.trang_thai IN ('NHAP', 'TRA_LAI', 'DA_DUYET') AND p.id != ? AND c.text IN (SELECT value FROM json_each(?))
     ORDER BY p.ma_phieu`
  ).bind(boQuaId, JSON.stringify(ds)).all();
  return (results || []).map((r) => ({ so: r.so, id: r.id, maPhieu: r.ma_phieu }));
}
// Ghi dòng + chi tiết của 1 yêu cầu xuất (xoá cái cũ trước). Tên / ĐVT thiếu thì lấy theo danh mục (tem, tồn kho, mã tay).
async function khoYcGhi(env, pid, kq) {
  const ten = await khoTenMa(env, null, kq.dong.map((d) => d.ma));
  const dong = kq.dong.map((d) => ({ ...d, ten: (ten.get(d.ma) || {}).ten || "", dvt: d.dvt || (ten.get(d.ma) || {}).dvt || "" }));
  return [
    env.DB.prepare("DELETE FROM kho_phieu_xuat_dong WHERE phieu_id = ?").bind(pid),
    env.DB.prepare("DELETE FROM kho_phieu_xuat_ct WHERE phieu_id = ?").bind(pid),
    env.DB.prepare(
      `INSERT INTO kho_phieu_xuat_dong (phieu_id, ma, ten, dvt, dinh_muc, thu_tu, ghi_chu)
       SELECT ?, json_extract(value, '$.ma'), json_extract(value, '$.ten'), json_extract(value, '$.dvt'), json_extract(value, '$.dinh_muc'),
              CAST(key AS INTEGER), json_extract(value, '$.ghi_chu') FROM json_each(?)`
    ).bind(pid, JSON.stringify(dong)),
    env.DB.prepare(
      `INSERT INTO kho_phieu_xuat_ct (phieu_id, stt, ma, ma_goc, sl, dvt, text, sn, mua, mau_so, project, color, nguoi_de_nghi, grid)
       SELECT ?, json_extract(value, '$.stt'), json_extract(value, '$.ma'), json_extract(value, '$.ma_goc'), json_extract(value, '$.sl'),
              json_extract(value, '$.dvt'), json_extract(value, '$.text'), json_extract(value, '$.sn'), json_extract(value, '$.mua'),
              json_extract(value, '$.mau_so'), json_extract(value, '$.project'), json_extract(value, '$.color'), json_extract(value, '$.nguoi_de_nghi'),
              json_extract(value, '$.grid') FROM json_each(?)`
    ).bind(pid, JSON.stringify(kq.ct)),
    // SO của phiếu (nhiều SO cùng Project thì nối bằng ", ") + Project — hiện ở danh sách, phiếu in, app; tìm được theo SO.
    env.DB.prepare("UPDATE kho_phieu_xuat SET so = ?, project = ? WHERE id = ?").bind((kq.so || []).join(", "), kq.project || null, pid),
  ];
}
// Cảnh báo từng lượt xuất của 1 phiếu (theo thứ tự, cộng dồn cả các lượt trong cùng lần lưu): mã không thuộc phiếu, vượt
// định mức. items: [{ ma, qty, dvt }] → mảng chuỗi ("" = không cảnh báo).
async function khoCanhBaoXuat(env, phieuId, items, nhan = "định mức") {
  const dong = (await khoPhieuDong(env, [phieuId])).get(phieuId);
  const theoMa = new Map(dong.map((d) => [d.ma, { dinhMuc: d.dinhMuc, daXuat: d.daXuat, dvt: d.dvt }]));
  return items.map((it) => {
    const d = theoMa.get(it.ma);
    if (!d) return "Mã không thuộc phiếu";
    const truoc = d.daXuat;
    d.daXuat = Math.round((truoc + it.qty) * 1000) / 1000;
    if (d.daXuat <= d.dinhMuc + 1e-9) return "";
    return `Vượt ${nhan} ${khoSoLe(d.daXuat - Math.max(truoc, d.dinhMuc))} ${it.dvt || d.dvt || ""}`.trim();
  });
}
// Phiếu đã duyệt mà mọi mã đã xuất đủ → "Đã xuất đủ" (tự đóng). Trả trạng thái sau cùng.
async function khoPhieuSauXuat(env, phieuId) {
  const p = await env.DB.prepare("SELECT * FROM kho_phieu_xuat WHERE id = ?").bind(phieuId).first();
  if (!p || p.trang_thai !== "DA_DUYET") return p && p.trang_thai;
  const dong = (await khoPhieuDong(env, [phieuId])).get(phieuId);
  if (dong.length && dong.every((d) => d.daXuat >= d.dinhMuc - 1e-9)) {
    await env.DB.prepare("UPDATE kho_phieu_xuat SET trang_thai = 'DA_XUAT_DU', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND trang_thai = 'DA_DUYET'").bind(phieuId).run();
    return "DA_XUAT_DU";
  }
  return "DA_DUYET";
}
// Phiếu + nơi nhận cho 1 lần xuất trên app: phiếu phải đã duyệt (chưa xuất đủ / chưa đóng), nơi nhận phải có trong danh mục.
// Xuất ngay không theo phiếu (4/11/2026): không gửi phiếu → { phieu: null }; nơi nhận không bắt buộc, gửi thì phải có trong
// danh mục.
async function khoChoXuat(env, body) {
  const pid = String((body && body.phieuXuatId) || "");
  if (!pid) {
    const ten = khoViTriName(body && body.noiNhan);
    if (!ten) return { phieu: null, noiNhan: "" };
    const nn = await env.DB.prepare("SELECT ten FROM kho_noi_nhan WHERE ten_key = ?").bind(ten.toLowerCase()).first();
    return nn ? { phieu: null, noiNhan: nn.ten } : { loi: `Nơi nhận "${ten}" không có trong danh mục` };
  }
  const p = /^[0-9a-f-]{36}$/.test(pid) ? await env.DB.prepare("SELECT * FROM kho_phieu_xuat WHERE id = ?").bind(pid).first() : null;
  if (!p) return { loi: "Không tìm thấy phiếu xuất" };
  if (p.trang_thai === "NHAP" || p.trang_thai === "TRA_LAI") return { loi: `Phiếu ${p.ma_phieu} chưa được duyệt` };
  if (p.trang_thai === "DA_XUAT_DU") return { loi: `Phiếu ${p.ma_phieu} đã xuất đủ — chọn phiếu khác` };
  if (p.trang_thai === "DA_DONG") return { loi: `Phiếu ${p.ma_phieu} đã đóng` };
  if (p.trang_thai === "DA_GOP") return { loi: `Yêu cầu ${p.ma_phieu} đã được gộp vào phiếu khác` };
  const ten = khoViTriName(body.noiNhan);
  // Yêu cầu xuất (4/11/2026): không chọn nơi nhận thì lấy đơn vị nhận ghi trên phiếu.
  if (p.loai === "YC" && p.don_vi_nhan && (!ten || ten.toLowerCase() === khoViTriName(p.don_vi_nhan).toLowerCase())) return { phieu: p, noiNhan: p.don_vi_nhan };
  const nn = ten ? await env.DB.prepare("SELECT ten FROM kho_noi_nhan WHERE ten_key = ?").bind(ten.toLowerCase()).first() : null;
  if (!nn) return { loi: "Chọn nơi nhận trước khi xuất kho" };
  return { phieu: p, noiNhan: nn.ten };
}
const KHO_PX_SELECT =
  "SELECT p.*, EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.phieu_xuat_id = p.id AND g.loai = 'XUAT') AS co_xuat, (SELECT v.ma_phieu FROM kho_phieu_xuat v WHERE v.id = p.gop_vao_id) AS gop_vao_ma FROM kho_phieu_xuat p";
// Chi tiết 1 phiếu: dòng (định mức / đã xuất / còn lại + kệ đang có hàng của mã), mã xuất ngoài phiếu, các lượt xuất.
async function khoPhieuChiTiet(env, id) {
  const p = await env.DB.prepare(`${KHO_PX_SELECT} WHERE p.id = ?`).bind(id).first();
  if (!p) return null;
  const dong = (await khoPhieuDong(env, [id])).get(id);
  const mas = dong.map((d) => d.ma);
  const [ke, gd] = await Promise.all([
    mas.length
      ? env.DB.prepare(
          `SELECT label_code, vi_tri, COUNT(*) AS so_tem, SUM(ton) AS ton FROM kho_tem
           WHERE label_code IN (SELECT value FROM json_each(?)) AND ton > 0 GROUP BY label_code, vi_tri ORDER BY label_code, ton DESC`
        ).bind(JSON.stringify(mas)).all()
      : { results: [] },
    env.DB.prepare(
      `SELECT g.*, t.label_code, t.ten_vat_tu, t.dvt FROM kho_giao_dich g LEFT JOIN kho_tem t ON t.id = g.tem_id
       WHERE g.phieu_xuat_id = ? ORDER BY g.created_at DESC LIMIT 500`
    ).bind(id).all(),
  ]);
  const keMap = new Map();
  const tonTong = new Map();
  for (const r of ke.results || []) {
    const a = keMap.get(r.label_code) || [];
    if (a.length < 6) a.push({ viTri: r.vi_tri || "Chưa có vị trí", soTem: Number(r.so_tem || 0), ton: khoNum(r.ton) });
    keMap.set(r.label_code, a);
    tonTong.set(r.label_code, Math.round(((tonTong.get(r.label_code) || 0) + khoNum(r.ton)) * 1000) / 1000);
  }
  const trong = new Set(mas);
  const ngoai = new Map();
  for (const g of gd.results || []) {
    if (g.loai !== "XUAT" || trong.has(g.label_code)) continue;
    const n = ngoai.get(g.label_code) || { ma: g.label_code, ten: g.ten_vat_tu || "", dvt: g.dvt || "", daXuat: 0 };
    n.daXuat = Math.round((n.daXuat + khoNum(g.so_luong)) * 1000) / 1000;
    ngoai.set(g.label_code, n);
  }
  // Yêu cầu xuất: từng dòng file gốc + màu / quy cách theo tem mới nhất của mã (in phiếu).
  let chiTiet = [];
  const thongTin = new Map();
  // 03/12/2026: số lượng theo NGÀY NHẬP — cách chia đã lưu (lúc duyệt / người duyệt sửa) còn khớp số yêu cầu thì dùng, không thì
  // máy chia theo tồn hiện tại (ngày cũ trước). daXuat từng ngày = lượt xuất theo phiếu từ tem của ngày đó.
  const ngayMa = new Map();
  if (p.loai === "YC" && mas.length) {
    const [tonNgay, daLuu, xn] = await Promise.all([
      khoTonTheoNgay(env, mas),
      khoNgayDaLuu(env, id),
      env.DB.prepare(
        `SELECT t.label_code AS ma, ${KHO_NGAY_NHAP_SQL} AS ngay, ROUND(SUM(g.so_luong), 3) AS sl FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id
         WHERE g.phieu_xuat_id = ? AND g.loai = 'XUAT' GROUP BY 1, 2`
      ).bind(id).all(),
    ]);
    const xuatMa = new Map();
    for (const r of xn.results || []) {
      const a = xuatMa.get(r.ma) || [];
      a.push({ ngay: String(r.ngay || ""), sl: khoNum(r.sl) });
      xuatMa.set(r.ma, a);
    }
    for (const d of dong) {
      const tn = tonNgay.get(d.ma) || [];
      const c = chiaCoXuat(d.dinhMuc, daLuu.get(d.ma), tn, xuatMa.get(d.ma) || []);
      ngayMa.set(d.ma, { ngay: c.ds, ngayLuu: c.daLuu, tonNgay: tn });
    }
  }
  if (p.loai === "YC") {
    const [ct, tt] = await Promise.all([
      env.DB.prepare("SELECT * FROM kho_phieu_xuat_ct WHERE phieu_id = ? ORDER BY stt").bind(id).all(),
      mas.length
        ? env.DB.prepare(
            `SELECT label_code, mau, extra_json FROM (SELECT t.*, ROW_NUMBER() OVER (PARTITION BY label_code ORDER BY created_at DESC) AS rn FROM kho_tem t
               WHERE label_code IN (SELECT value FROM json_each(?))) WHERE rn = 1`
          ).bind(JSON.stringify(mas)).all()
        : { results: [] },
    ]);
    chiTiet = (ct.results || []).map((r) => ({
      stt: r.stt, ma: r.ma, maGoc: r.ma_goc || "", sl: khoNum(r.sl), dvt: r.dvt || "", text: r.text || "", sn: r.sn || "", mua: r.mua || "",
      mauSo: r.mau_so || "", project: r.project || "", color: r.color || "", nguoiDeNghi: r.nguoi_de_nghi || "", grid: r.grid || "",
    }));
    for (const r of tt.results || []) {
      let ex = {};
      try {
        ex = JSON.parse(r.extra_json || "{}") || {};
      } catch (e) {}
      thongTin.set(r.label_code, { mau: r.mau || "", quyCach: ex["Qui cách"] || ex["Khổ"] || "" });
    }
  }
  return {
    ...khoPhieuRow(p, dong),
    dong: dong.map((d) => {
      const ke = keMap.get(d.ma) || [];
      const tt = thongTin.get(d.ma) || {};
      return { ...d, ke, tonMa: tonTong.get(d.ma) || 0, mau: tt.mau || "", quyCach: tt.quyCach || "", ...(ngayMa.get(d.ma) || {}) };
    }),
    ngoaiPhieu: [...ngoai.values()],
    lichSu: (gd.results || []).map(khoGiaoDichRow),
    chiTiet,
    // SO của phiếu đang nằm trong yêu cầu khác chưa đóng (5/11/2026) — cảnh báo vàng ở trang duyệt.
    trungSo: p.loai === "YC" ? await khoYcTrungSo(env, chiTiet.map((c) => c.text), id) : [],
    // Phiếu do người duyệt gộp: các yêu cầu gốc (đã gộp vào phiếu này).
    gopTu:
      p.loai === "YC"
        ? ((await env.DB.prepare("SELECT id, ma_phieu, created_by_name FROM kho_phieu_xuat WHERE gop_vao_id = ? ORDER BY ma_phieu").bind(id).all()).results || []).map((r) => ({
            id: r.id,
            maPhieu: r.ma_phieu,
            createdByName: r.created_by_name || "",
          }))
        : [],
    // File gốc (6/11/2026): file TEMPLATE của yêu cầu; phiếu gộp — file của các yêu cầu gốc.
    fileGoc: p.loai === "YC" ? await khoYcFileGoc(env, p) : [],
  };
}
async function khoYcFileGoc(env, p) {
  const { results } = await env.DB.prepare(
    `SELECT f.id, f.ten, f.kich_thuoc, f.created_by_name, f.created_at, x.ma_phieu FROM kho_phieu_xuat x JOIN kho_file f ON f.id = x.file_id
     WHERE x.id = ? OR x.gop_vao_id = ? ORDER BY x.ma_phieu`
  ).bind(p.id, p.id).all();
  const daCo = new Set();
  return (results || [])
    .filter((f) => !daCo.has(f.id) && daCo.add(f.id))
    .map((f) => ({ id: f.id, ten: f.ten || "file", kichThuoc: Number(f.kich_thuoc || 0), by: f.created_by_name || "", at: f.created_at, maPhieu: f.ma_phieu }));
}
// Tên / ĐVT cho mã thêm tay vào phiếu: theo SO (file VTM), không có thì theo tem, rồi danh mục tồn kho.
async function khoTenMa(env, so, mas) {
  const out = new Map();
  if (!mas.length) return out;
  const j = JSON.stringify(mas);
  const [a, b, c, d] = await Promise.all([
    env.DB.prepare("SELECT ma, ten, dvt FROM kho_so_vat_tu WHERE so = ? AND ma IN (SELECT value FROM json_each(?))").bind(so, j).all(),
    env.DB.prepare("SELECT label_code AS ma, MAX(ten_vat_tu) AS ten, MAX(dvt) AS dvt FROM kho_tem WHERE label_code IN (SELECT value FROM json_each(?)) GROUP BY label_code").bind(j).all(),
    env.DB.prepare("SELECT ma, MAX(ten) AS ten, MAX(dvt) AS dvt FROM kho_ton_kho WHERE ma IN (SELECT value FROM json_each(?)) GROUP BY ma").bind(j).all(),
    env.DB.prepare("SELECT ma, ten, dvt FROM kho_ma_tay WHERE ma IN (SELECT value FROM json_each(?))").bind(j).all(),
  ]);
  for (const r of [...(d.results || []), ...(c.results || []), ...(b.results || []), ...(a.results || [])]) {
    if (r.ten || !out.has(r.ma)) out.set(r.ma, { ten: r.ten || "", dvt: r.dvt || (out.get(r.ma) || {}).dvt || "" });
  }
  return out;
}

// ---- Phiếu nhập theo chứng từ NCU (31/10/2026) ----
// Invoice / bảng kê giao hàng (trình duyệt đọc file) → phiếu nhập + tem in ngay (ngày dưới QR = ngày chứng từ). Thủ kho nhập
// kho trên app như thường; phiếu so số thực nhập với chứng từ từng dòng — dòng đã nhập đủ tem mới tính chênh lệch. Lệch →
// báo người tải + nhóm quản trị; nhập đủ cả phiếu → báo người tải. Giá chỉ trả cho nhóm quản trị. Ai vào web kho cũng dùng.
const khoCtKey = (v) => String(v == null ? "" : v).replace(/\s+/g, "").toUpperCase().slice(0, 80);
async function khoPnMa(env) {
  const vn = new Date(Date.now() + 7 * 3600 * 1000).toISOString();
  const ngay = `${vn.slice(8, 10)}${vn.slice(5, 7)}${vn.slice(0, 4)}`;
  const r = await env.DB.prepare("SELECT MAX(CAST(substr(ma_phieu, 13) AS INTEGER)) AS n FROM kho_phieu_nhap WHERE ma_phieu LIKE ?").bind(`PN-${ngay}-%`).first();
  return `PN-${ngay}-${String(Number((r && r.n) || 0) + 1).padStart(2, "0")}`;
}
// Phiếu đã có cùng số chứng từ + NCU (chặn tải trùng).
async function khoPnTrung(env, so, nccMa, nccTen) {
  const key = khoCtKey(so);
  if (!key) return null;
  const r = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE so_chung_tu_key = ? AND ncc_khoa = ?").bind(key, khoNccKhoa(nccMa, nccTen)).first();
  return r ? { id: r.id, maPhieu: r.ma_phieu, createdByName: r.created_by_name || "", createdAt: r.created_at } : null;
}
// Dòng phiếu + tem: số tem, số tem đã nhập, thực nhập (cộng số nhập của các tem), chênh lệch (khi mọi tem của dòng đã nhập).
// Map(phieuId → dòng[]). xemGia: kèm đơn giá / thành tiền (nhóm quản trị).
// 31/10/2026: thieu = SL trên file − thực nhập tới lúc này (âm = dư; dòng chưa in tem → null); inBy / inAt = lần in tem gần
// nhất của dòng; soTemDuKien = số tem định in lúc tải chứng từ (mặc định khi in theo invoice).
async function khoPnDong(env, ids, xemGia) {
  const map = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return map;
  const j = JSON.stringify(ids);
  const [d, t, cl] = await Promise.all([
    env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id IN (SELECT value FROM json_each(?)) ORDER BY phieu_id, thu_tu").bind(j).all(),
    env.DB.prepare(
      `SELECT phieu_nhap_id AS pid, phieu_nhap_dong AS dong, COUNT(*) AS so_tem, SUM(CASE WHEN nhap_total > 0 THEN 1 ELSE 0 END) AS so_nhap,
              ROUND(SUM(nhap_total), 3) AS thuc, SUM(CASE WHEN can_in_lai IS NOT NULL THEN 1 ELSE 0 END) AS in_lai,
              SUM(CASE WHEN chua_in IS NOT NULL THEN 1 ELSE 0 END) AS chua_in,
              MAX(created_at) AS in_at, created_by_name AS in_by
       FROM kho_tem WHERE phieu_nhap_id IN (SELECT value FROM json_each(?)) GROUP BY phieu_nhap_id, phieu_nhap_dong`
    ).bind(j).all(),
    // 19/11/2026: chất lượng Không đạt (đánh giá NCU).
    env.DB.prepare("SELECT * FROM kho_ncc_cl WHERE phieu_id IN (SELECT value FROM json_each(?))").bind(j).all(),
  ]);
  const tk = new Map((t.results || []).map((r) => [`${r.pid}:${r.dong}`, r]));
  const clMap = new Map((cl.results || []).map((r) => [`${r.phieu_id}:${r.thu_tu}`, r]));
  for (const r of d.results || []) {
    const s = tk.get(`${r.phieu_id}:${r.thu_tu}`) || {};
    const soTem = Number(s.so_tem || 0);
    const soNhap = Number(s.so_nhap || 0);
    const thuc = khoNum(s.thuc);
    const sl = r.sl == null ? null : khoNum(r.sl);
    map.get(r.phieu_id).push({
      thuTu: Number(r.thu_tu),
      dongExcel: r.dong_excel == null ? null : Number(r.dong_excel),
      po: r.po || "",
      ma: r.ma,
      ten: r.ten || "",
      tenCt: r.ten_ct || "",
      mau: r.mau || "",
      slGoc: r.sl_goc == null ? null : khoNum(r.sl_goc),
      dvtGoc: r.dvt_goc || "",
      sl,
      dvt: r.dvt || "",
      kho: r.kho || "",
      lot: r.lot || "",
      soCay: r.so_cay == null ? null : Number(r.so_cay),
      quiCach: r.qui_cach || "",
      color: r.color || "",
      codeColor: r.code_color || "",
      nccMa: r.ncc_ma || "",
      nccTen: r.ncc_ten || "",
      size: r.size || "",
      soTem,
      soTemDuKien: Number(r.so_tem || 1),
      soTemNhap: soNhap,
      thucNhap: thuc,
      lech: soTem > 0 && soNhap >= soTem && sl != null ? Math.round((thuc - sl) * 1000) / 1000 : null,
      thieu: soTem > 0 && sl != null ? Math.round((sl - thuc) * 1000) / 1000 : null,
      soTemInLai: Number(s.in_lai || 0),
      soTemChuaIn: Number(s.chua_in || 0),
      inBy: soTem ? s.in_by || "" : "",
      inAt: soTem ? s.in_at || null : null,
      nhanThieu: khoNhanThieuRow(r),
      chatLuong: (() => {
        const c = clMap.get(`${r.phieu_id}:${r.thu_tu}`);
        return c ? { khongDat: true, ghiChu: c.ghi_chu || "", by: c.nguoi || "", at: c.luc || null } : null;
      })(),
      ...(xemGia
        ? { donGia: r.don_gia == null ? null : Number(r.don_gia), thanhTien: r.thanh_tien == null ? null : Number(r.thanh_tien), tienTe: r.tien_te || "" }
        : {}),
    });
  }
  return map;
}
const khoPnLech = (d) => d.lech != null && Math.abs(d.lech) > 0.005;
// Nhận thiếu đã xác nhận của 1 dòng chứng từ (null = chưa).
function khoNhanThieuRow(r) {
  return r.nhan_thieu_sl == null
    ? null
    : { sl: Number(r.nhan_thieu_sl), ghiChu: r.nhan_thieu_ghi_chu || "", by: r.nhan_thieu_by || "", at: r.nhan_thieu_at || null };
}
function khoPnRow(r, dong) {
  const ds = dong || [];
  const soTem = ds.reduce((n, d) => n + d.soTem, 0);
  const soNhap = ds.reduce((n, d) => n + d.soTemNhap, 0);
  // Chứng từ tải ở mục "Tải chứng từ" (31/10/2026) chưa in tem dòng nào → Chờ in tem; còn dòng chưa in thì chưa "nhập đủ".
  const chuaIn = ds.filter((d) => !d.soTem).length;
  return {
    id: r.id,
    maPhieu: r.ma_phieu,
    // nguon DAN: dán tay ở "Dán dữ liệu" (số chứng từ có thể trống); còn lại: tải file chứng từ.
    nguon: r.nguon || "FILE",
    soChungTu: r.so_chung_tu,
    ngayChungTu: r.ngay_chung_tu || null,
    ngayTem: r.ngay_tem || r.ngay_chung_tu || null,
    nccMa: r.ncc_ma || "",
    nccTen: r.ncc_ten || "",
    fileName: r.file_name || "",
    sheet: r.sheet || "",
    ghiChu: r.ghi_chu || "",
    createdByName: r.created_by_name || "",
    createdAt: r.created_at,
    trangThai: !soTem ? "CHO_IN" : !soNhap ? "CHO_NHAP" : soNhap >= soTem && !chuaIn ? "DA_NHAP_DU" : "DANG_NHAP",
    soDong: ds.length,
    soDongChuaIn: chuaIn,
    soTemInLai: ds.reduce((n, d) => n + (d.soTemInLai || 0), 0),
    soTemChuaIn: ds.reduce((n, d) => n + (d.soTemChuaIn || 0), 0),
    soTem,
    soTemNhap: soNhap,
    soDongLech: ds.filter(khoPnLech).length,
  };
}
// ───────── Báo cáo theo kỳ + Lịch sử (26/11/2026) ─────────
// Kỳ: khoKyBaoCao (Báo cáo 5/11/2026) — mặc định đầu tháng → hôm nay, ngày VN gồm cả 2 đầu.
// "Tem cũ về 0 …" = điều chỉnh khi thay tem (tem cũ trả về 0 rồi tem mới nhận tồn), không phải hàng về → không tính vào file Nhập kho.

// File Nhập kho: 2 sheet.
// daNhap: từng lượt quét nhập kho trong kỳ (bỏ điều chỉnh thay tem), kèm chứng từ / phiếu của tem: mã phiếu, số chứng từ, ngày chứng
// từ, NCU, PO, SL trên chứng từ, người tải, lúc tải. Tem không thuộc phiếu nào (in từ danh mục / file Excel) ghi nguồn "In tem".
// choNhap: dòng chứng từ tải lên (FILE) tới hết kỳ còn chưa nhập đủ — trạng thái tính tới lúc xem (chưa in tem / chờ nhập / đang nhập).
async function khoBcNhap(env, ky) {
  const [{ results: gd }, { results: pns }] = await Promise.all([
    env.DB.prepare(
      `SELECT g.created_at AS luc, g.emp_name AS nguoi, g.so_luong AS sl, g.vi_tri, g.ghi_chu, t.id AS tem, t.label_code AS ma, t.ten_vat_tu AS ten,
              t.dvt, t.so_po, t.mau, t.nha_cung_cap, t.ncc_ma, t.batch_id, t.phieu_nhap_id AS pid, t.phieu_nhap_dong AS dong,
              b.file_name AS b_file, b.created_by_name AS b_by, b.created_at AS b_at
       FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id LEFT JOIN kho_tem_batches b ON b.id = t.batch_id
       WHERE g.loai = 'NHAP' AND g.created_at >= ? AND g.created_at < ? AND ${khoKhongDc("g.")}
       ORDER BY g.created_at`
    ).bind(ky.a, ky.b).all(),
    env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE nguon != 'DAN' AND created_at < ? ORDER BY created_at").bind(ky.b).all(),
  ]);
  const gds = gd || [];
  const pnIds = [...new Set([...gds.map((r) => r.pid).filter(Boolean), ...(pns || []).map((p) => p.id)])];
  const pnMap = new Map((pns || []).map((p) => [p.id, p]));
  const thieu = pnIds.filter((id) => !pnMap.has(id));
  for (let i = 0; i < thieu.length; i += 200) {
    const { results } = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(thieu.slice(i, i + 200))).all();
    for (const p of results || []) pnMap.set(p.id, p);
  }
  const dong = new Map();
  for (let i = 0; i < pnIds.length; i += 200) {
    const m = await khoPnDong(env, pnIds.slice(i, i + 200), false);
    for (const [k, v] of m) dong.set(k, v);
  }
  const ctOf = (p) => ({
    maPhieu: p.ma_phieu,
    nguon: p.nguon === "DAN" ? "DAN" : "FILE",
    soChungTu: p.so_chung_tu || "",
    ngayChungTu: p.ngay_chung_tu || null,
    ncc: p.ncc_ten || p.ncc_ma ? `${p.ncc_ten || ""}${p.ncc_ma ? ` (${p.ncc_ma})` : ""}` : "",
    fileName: p.file_name || "",
    taiBy: p.created_by_name || "",
    taiAt: p.created_at,
  });
  const daNhap = gds.map((r) => {
    const p = r.pid ? pnMap.get(r.pid) : null;
    const d = p ? (dong.get(p.id) || []).find((x) => x.thuTu === Number(r.dong)) : null;
    return {
      luc: r.luc,
      nguoi: r.nguoi || "",
      tem: r.tem,
      ma: r.ma,
      ten: r.ten || "",
      sl: r.sl == null ? null : khoNum(r.sl),
      dvt: r.dvt || "",
      viTri: r.vi_tri || "",
      po: (d && d.po) || r.so_po || "",
      mau: (d && d.mau) || r.mau || "",
      ...(p
        ? ctOf(p)
        : { maPhieu: "", nguon: "IN_TEM", soChungTu: "", ngayChungTu: null, ncc: r.nha_cung_cap || "", fileName: r.b_file || "", taiBy: r.b_by || "", taiAt: r.b_at || null }),
      slChungTu: d && d.sl != null ? d.sl : null,
      dvtChungTu: d ? d.dvt : "",
      ghiChu: r.ghi_chu || "",
    };
  });
  const choNhap = [];
  for (const p of pns || []) {
    for (const d of dong.get(p.id) || []) {
      const du = d.soTem > 0 && d.soTemNhap >= d.soTem;
      if (du || d.nhanThieu) continue;
      choNhap.push({
        ...ctOf(p),
        thuTu: d.thuTu,
        po: d.po,
        ma: d.ma,
        ten: d.ten,
        mau: d.mau,
        sl: d.sl,
        dvt: d.dvt,
        soTem: d.soTem,
        soTemNhap: d.soTemNhap,
        thucNhap: d.thucNhap,
        conCho: d.sl != null ? Math.max(0, Math.round((d.sl - d.thucNhap) * 1000) / 1000) : null,
        trangThai: !d.soTem ? "Chưa in tem" : d.soTemNhap ? "Đang nhập" : "Chờ nhập kho",
      });
    }
  }
  return { daNhap, choNhap };
}

// File Xuất kho: từng lượt quét xuất trong kỳ — tem, mã, SL, tồn sau, vị trí, nơi nhận, yêu cầu xuất (mã, SO, project, số XK SAP,
// người tạo, người duyệt), người xuất, cảnh báo.
async function khoBcXuat(env, ky) {
  const { results } = await env.DB.prepare(
    `SELECT g.created_at AS luc, g.emp_name AS nguoi, g.so_luong AS sl, g.ton_sau, g.vi_tri, g.ghi_chu, g.noi_nhan, g.canh_bao,
            t.id AS tem, t.label_code AS ma, t.ten_vat_tu AS ten, t.dvt,
            x.ma_phieu, x.so, x.project, x.so_xk_sap, x.don_vi_nhan, x.created_by_name AS x_by, x.created_at AS x_at, x.duyet_by_name AS x_duyet, x.duyet_at AS x_duyet_at
     FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id LEFT JOIN kho_phieu_xuat x ON x.id = g.phieu_xuat_id
     WHERE g.loai = 'XUAT' AND g.created_at >= ? AND g.created_at < ? ORDER BY g.created_at`
  ).bind(ky.a, ky.b).all();
  return {
    xuat: (results || []).map((r) => ({
      luc: r.luc,
      nguoi: r.nguoi || "",
      tem: r.tem,
      ma: r.ma,
      ten: r.ten || "",
      sl: r.sl == null ? null : khoNum(Math.abs(r.sl)),
      dvt: r.dvt || "",
      tonSau: r.ton_sau == null ? null : khoNum(r.ton_sau),
      viTri: r.vi_tri || "",
      noiNhan: r.noi_nhan || r.don_vi_nhan || "",
      maPhieu: r.ma_phieu || "",
      so: r.so || "",
      project: r.project || "",
      soXkSap: r.so_xk_sap || "",
      ycBy: r.x_by || "",
      ycAt: r.x_at || null,
      duyetBy: r.x_duyet || "",
      duyetAt: r.x_duyet_at || null,
      ghiChu: [r.ghi_chu, r.canh_bao].filter(Boolean).join(" · "),
    })),
  };
}

// Lịch sử (mục Tồn kho → Lịch sử): gộp mọi việc trong kỳ từ các bảng — tải chứng từ, phiếu in tem, sửa phiếu, tạo tem, sửa tem, nhập /
// xuất / chuyển / kiểm kê từng tem, điều chỉnh thay tem, phiên kiểm kê, yêu cầu xuất (tạo / duyệt / trả lại / sửa sau duyệt / đóng),
// nhận thiếu, chất lượng, tải file danh mục / tồn kho / VTM, sửa kệ. Mỗi nguồn 1 câu (D1 giới hạn số vế UNION), chạy song song.
// Dòng: { luc (UTC), loai, doiTuong, ma, ten, noiDung, sl, dvt, viTri, nguoi, ct }. ct (26/11/2026) = các cột riêng của từng loại
// (bảng + Excel khi chọn 1 loại): khoá xem COT_LICH_SU ở khoApi.ts.
const KHO_LS_TEN = {
  CHUNG_TU: "Tải chứng từ",
  PHIEU_IN_TEM: "Phiếu in tem (dán dữ liệu)",
  SUA_PHIEU: "Sửa chứng từ / phiếu",
  TAO_TEM: "Tạo tem",
  SUA_TEM: "Sửa tem",
  NHAP: "Nhập kho",
  XUAT: "Xuất kho",
  CHUYEN: "Cất kệ / chuyển vị trí",
  KIEMKE: "Kiểm kê (quét tem)",
  THAY_TEM: "Điều chỉnh thay tem",
  DIEU_CHINH: "Điều chỉnh tồn (nạp tồn SAP / sửa số tổng)",
  PHIEN_KK: "Phiên kiểm kê",
  YEU_CAU: "Yêu cầu xuất",
  NHAN_THIEU: "Xác nhận nhận thiếu",
  CHAT_LUONG: "Đánh giá chất lượng",
  TAI_FILE: "Tải file danh mục / tồn kho / VTM",
  KE: "Sửa kệ",
  QUAY_VE: "Quay về đầu (nhập sai)",
};
async function khoLichSu(env, ky) {
  const q = (sql, ...b) =>
    env.DB.prepare(sql)
      .bind(...b)
      .all()
      .then((r) => r.results || []);
  const { a, b } = ky;
  const [pn, sua, batch, temSua, gd, kk, px, nt, cl, dmf, vtm, ke] = await Promise.all([
    q("SELECT id, ma_phieu, nguon, so_chung_tu, ngay_chung_tu, ncc_ten, ncc_ma, file_name, created_by_name, created_at, (SELECT COUNT(*) FROM kho_phieu_nhap_dong d WHERE d.phieu_id = p.id) AS so_dong FROM kho_phieu_nhap p WHERE created_at >= ? AND created_at < ?", a, b),
    q("SELECT s.created_at, s.emp_name, s.noi_dung, s.so_tem_in_lai, p.ma_phieu, p.so_chung_tu FROM kho_phieu_nhap_sua s LEFT JOIN kho_phieu_nhap p ON p.id = s.phieu_id WHERE s.created_at >= ? AND s.created_at < ?", a, b),
    q("SELECT id, file_name, row_count, label_count, created_by_name, created_at FROM kho_tem_batches WHERE created_at >= ? AND created_at < ?", a, b),
    q("SELECT s.created_at, s.emp_name, s.cu, s.moi, s.tem_id, t.label_code, t.ten_vat_tu FROM kho_tem_sua s LEFT JOIN kho_tem t ON t.id = s.tem_id WHERE s.created_at >= ? AND s.created_at < ?", a, b),
    q(
      `SELECT g.created_at, g.emp_name, g.loai, g.so_luong, g.ton_sau, g.vi_tri, g.ghi_chu, g.noi_nhan, t.id AS tem, t.label_code, t.ten_vat_tu, t.dvt,
              t.so_luong AS tem_sl, x.ma_phieu AS px, pn.ma_phieu AS pn_ma, pn.so_chung_tu AS pn_ct, pn.ncc_ten AS pn_ncc
       FROM kho_giao_dich g LEFT JOIN kho_tem t ON t.id = g.tem_id LEFT JOIN kho_phieu_xuat x ON x.id = g.phieu_xuat_id
            LEFT JOIN kho_phieu_nhap pn ON pn.id = t.phieu_nhap_id
       WHERE g.created_at >= ? AND g.created_at < ?`,
      a,
      b
    ),
    q("SELECT * FROM kho_kiemke_phien WHERE (created_at >= ? AND created_at < ?) OR (finished_at >= ? AND finished_at < ?)", a, b, a, b),
    q(
      `SELECT ma_phieu, so, project, trang_thai, created_by_name, created_at, duyet_by_name, duyet_at, tra_lai_by_name, tra_lai_at, tra_lai_ly_do,
              sua_sau_duyet_by_name, sua_sau_duyet_at, dong_by_name, dong_at, so_xk_sap FROM kho_phieu_xuat
       WHERE (created_at >= ? AND created_at < ?) OR (duyet_at >= ? AND duyet_at < ?) OR (tra_lai_at >= ? AND tra_lai_at < ?)
          OR (sua_sau_duyet_at >= ? AND sua_sau_duyet_at < ?) OR (dong_at >= ? AND dong_at < ?)`,
      a, b, a, b, a, b, a, b, a, b
    ),
    q("SELECT d.ma, d.ten, d.dvt, d.nhan_thieu_sl, d.nhan_thieu_ghi_chu, d.nhan_thieu_by, d.nhan_thieu_at, p.ma_phieu, p.so_chung_tu FROM kho_phieu_nhap_dong d JOIN kho_phieu_nhap p ON p.id = d.phieu_id WHERE d.nhan_thieu_at >= ? AND d.nhan_thieu_at < ?", a, b),
    q("SELECT c.ket_qua, c.ghi_chu, c.nguoi, c.luc, d.ma, d.ten, p.ma_phieu, p.so_chung_tu FROM kho_ncc_cl c LEFT JOIN kho_phieu_nhap p ON p.id = c.phieu_id LEFT JOIN kho_phieu_nhap_dong d ON d.phieu_id = c.phieu_id AND d.thu_tu = c.thu_tu WHERE c.luc >= ? AND c.luc < ?", a, b),
    q("SELECT loai, file_name, so_dong, so_moi, created_by_name, created_at FROM kho_danh_muc_file WHERE created_at >= ? AND created_at < ?", a, b),
    q("SELECT file_name, so_so, so_dong, created_by_name, created_at FROM kho_vtm_td_file WHERE created_at >= ? AND created_at < ?", a, b),
    q("SELECT k.tieu_de, k.emp_name, k.created_at, v.ten FROM kho_ke_nhat_ky k LEFT JOIN kho_vi_tri v ON v.id = k.vi_tri_id WHERE k.created_at >= ? AND k.created_at < ?", a, b),
  ]);
  const trong = (t) => t && t >= a && t < b;
  const so = (v) => (v == null ? null : khoNum(v));
  const out = [];
  const add = (o) => out.push({ doiTuong: "", ma: "", ten: "", noiDung: "", sl: null, dvt: "", viTri: "", ct: {}, ...o });
  const ngayVn = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "");
  for (const p of pn) {
    const ct = p.so_chung_tu ? `Chứng từ ${p.so_chung_tu}` : "";
    const ncc = p.ncc_ten || p.ncc_ma ? `${p.ncc_ten || ""}${p.ncc_ma ? ` (${p.ncc_ma})` : ""}` : "";
    add({
      luc: p.created_at,
      loai: p.nguon === "DAN" ? "PHIEU_IN_TEM" : "CHUNG_TU",
      doiTuong: p.ma_phieu,
      noiDung: [ct, ncc, `${p.so_dong} dòng`, p.ngay_chung_tu ? `ngày chứng từ ${p.ngay_chung_tu.split("-").reverse().join(".")}` : "", p.file_name ? `file ${p.file_name}` : ""].filter(Boolean).join(" · "),
      nguoi: p.created_by_name || "",
      ct: { maPhieu: p.ma_phieu, soCt: p.so_chung_tu || "", ngayCt: ngayVn(p.ngay_chung_tu), ncc, soDong: so(p.so_dong), file: p.file_name || "" },
    });
  }
  for (const s of sua)
    add({
      luc: s.created_at,
      loai: "SUA_PHIEU",
      doiTuong: s.ma_phieu || "",
      noiDung: `${s.so_chung_tu ? `Chứng từ ${s.so_chung_tu}: ` : ""}${s.noi_dung || ""}${s.so_tem_in_lai ? ` (${s.so_tem_in_lai} tem cần in lại)` : ""}`,
      nguoi: s.emp_name || "",
      ct: { maPhieu: s.ma_phieu || "", soCt: s.so_chung_tu || "", suaGi: s.noi_dung || "", temInLai: so(s.so_tem_in_lai) || null },
    });
  for (const t of batch)
    add({
      luc: t.created_at,
      loai: "TAO_TEM",
      doiTuong: t.file_name || "",
      noiDung: `${t.label_count} tem từ ${t.row_count} dòng`,
      nguoi: t.created_by_name || "",
      ct: { file: t.file_name || "", soDong: so(t.row_count), soTem: so(t.label_count) },
    });
  for (const s of temSua)
    add({
      luc: s.created_at,
      loai: "SUA_TEM",
      doiTuong: s.tem_id,
      ma: s.label_code || "",
      ten: s.ten_vat_tu || "",
      noiDung: `${s.cu || ""} → ${s.moi || ""}`,
      nguoi: s.emp_name || "",
      ct: { tem: s.tem_id, ma: s.label_code || "", ten: s.ten_vat_tu || "", truoc: s.cu || "", sau: s.moi || "" },
    });
  for (const g of gd) {
    const thay = g.loai === "NHAP" && String(g.ghi_chu || "").startsWith("Tem cũ về 0");
    const dc = g.loai === "NHAP" && khoLaDc(g.ghi_chu);
    const qvd = (g.loai === "NHAP" || g.loai === "THAY") && String(g.ghi_chu || "").startsWith(KHO_QVD);
    const loai = qvd ? "QUAY_VE" : thay ? "THAY_TEM" : dc ? "DIEU_CHINH" : KHO_LS_TEN[g.loai] ? g.loai : g.loai || "KHAC";
    const chung = { tem: g.tem || "", ma: g.label_code || "", ten: g.ten_vat_tu || "", dvt: g.dvt || "" };
    // Ghi chú chuyển: "Từ K2. Bỏ vị trí: …" → từ vị trí "K2" + ghi chú "Bỏ vị trí: …".
    const tuGc = String(g.ghi_chu || "").replace(/^Từ\s*/, "");
    const cham = tuGc.indexOf(". ");
    const tu = cham >= 0 ? tuGc.slice(0, cham) : tuGc;
    const ct =
      loai === "NHAP"
        ? { ...chung, sl: so(g.so_luong), viTri: g.vi_tri || "", maPhieu: g.pn_ma || "", soCt: g.pn_ct || "", ncc: g.pn_ncc || "" }
        : loai === "XUAT"
          ? { ...chung, sl: so(g.so_luong), tonSau: so(g.ton_sau), viTri: g.vi_tri || "", yeuCau: g.px || "", noiNhan: g.noi_nhan || "" }
          : loai === "CHUYEN"
            ? { ...chung, sl: so(g.tem_sl), tuViTri: tu, viTri: g.vi_tri || "", ghiChu: cham >= 0 ? tuGc.slice(cham + 2) : "" }
            : { ...chung, sl: (loai === "THAY_TEM" || loai === "QUAY_VE") && g.so_luong != null ? Math.abs(so(g.so_luong)) : so(g.so_luong), tonSau: so(g.ton_sau), viTri: g.vi_tri || "", ghiChu: g.ghi_chu || "" };
    add({
      ct,
      luc: g.created_at,
      loai,
      doiTuong: g.tem || "",
      ma: g.label_code || "",
      ten: g.ten_vat_tu || "",
      noiDung: [g.px ? `Yêu cầu ${g.px}` : "", g.noi_nhan ? `nơi nhận ${g.noi_nhan}` : "", g.ton_sau != null && g.loai !== "CHUYEN" ? `tồn sau ${khoNum(g.ton_sau)}` : "", g.ghi_chu || ""]
        .filter(Boolean)
        .join(" · "),
      sl: g.loai === "CHUYEN" ? null : so(g.so_luong),
      dvt: g.dvt || "",
      viTri: g.vi_tri || "",
      nguoi: g.emp_name || "",
    });
  }
  for (const k of kk) {
    const xong = (viec, v) => (viec === "Kết thúc" ? so(v) : null);
    const ctKk = (viec) => ({ viTri: k.vi_tri, viec, canCo: so(k.expected_count), du: xong(viec, k.found_count), thieu: xong(viec, k.missing_count), la: xong(viec, k.extra_count) });
    if (trong(k.created_at))
      add({ luc: k.created_at, loai: "PHIEN_KK", doiTuong: k.vi_tri, viTri: k.vi_tri, noiDung: `Bắt đầu kiểm kê ${k.vi_tri}: ${k.expected_count} tem cần có`, nguoi: k.emp_name || "", ct: ctKk("Bắt đầu") });
    if (trong(k.finished_at))
      add({
        luc: k.finished_at,
        loai: "PHIEN_KK",
        doiTuong: k.vi_tri,
        viTri: k.vi_tri,
        noiDung: `Kết thúc kiểm kê ${k.vi_tri}: đủ ${k.found_count}/${k.expected_count}, thiếu ${k.missing_count}, lạ ${k.extra_count}`,
        nguoi: k.emp_name || "",
        ct: ctKk("Kết thúc"),
      });
  }
  for (const x of px) {
    const dt = x.ma_phieu || "";
    const ve = [x.so ? `SO ${x.so}` : "", x.project || ""].filter(Boolean).join(" · ");
    const yc = (viec, lyDo = "") => ({ maYc: dt, viec, so: x.so || "", project: x.project || "", soXk: x.so_xk_sap || "", lyDo });
    if (trong(x.created_at)) add({ luc: x.created_at, loai: "YEU_CAU", doiTuong: dt, noiDung: `Tạo yêu cầu xuất${ve ? ` · ${ve}` : ""}`, nguoi: x.created_by_name || "", ct: yc("Tạo") });
    if (trong(x.duyet_at)) add({ luc: x.duyet_at, loai: "YEU_CAU", doiTuong: dt, noiDung: `Duyệt${x.so_xk_sap ? ` · số XK SAP ${x.so_xk_sap}` : ""}${ve ? ` · ${ve}` : ""}`, nguoi: x.duyet_by_name || "", ct: yc("Duyệt") });
    if (trong(x.tra_lai_at)) add({ luc: x.tra_lai_at, loai: "YEU_CAU", doiTuong: dt, noiDung: `Trả lại${x.tra_lai_ly_do ? `: ${x.tra_lai_ly_do}` : ""}`, nguoi: x.tra_lai_by_name || "", ct: yc("Trả lại", x.tra_lai_ly_do || "") });
    if (trong(x.sua_sau_duyet_at)) add({ luc: x.sua_sau_duyet_at, loai: "YEU_CAU", doiTuong: dt, noiDung: "Sửa sau khi duyệt", nguoi: x.sua_sau_duyet_by_name || "", ct: yc("Sửa sau duyệt") });
    if (trong(x.dong_at)) add({ luc: x.dong_at, loai: "YEU_CAU", doiTuong: dt, noiDung: "Đóng yêu cầu", nguoi: x.dong_by_name || "", ct: yc("Đóng") });
  }
  for (const d of nt)
    add({
      luc: d.nhan_thieu_at,
      loai: "NHAN_THIEU",
      doiTuong: d.ma_phieu,
      ma: d.ma,
      ten: d.ten || "",
      sl: so(d.nhan_thieu_sl),
      dvt: d.dvt || "",
      noiDung: `${d.so_chung_tu ? `Chứng từ ${d.so_chung_tu}` : ""}${d.nhan_thieu_ghi_chu ? ` · ${d.nhan_thieu_ghi_chu}` : ""}`,
      nguoi: d.nhan_thieu_by || "",
      ct: { maPhieu: d.ma_phieu || "", soCt: d.so_chung_tu || "", ma: d.ma || "", ten: d.ten || "", sl: so(d.nhan_thieu_sl), dvt: d.dvt || "", ghiChu: d.nhan_thieu_ghi_chu || "" },
    });
  for (const c of cl)
    add({
      luc: c.luc,
      loai: "CHAT_LUONG",
      doiTuong: c.ma_phieu || "",
      ma: c.ma || "",
      ten: c.ten || "",
      noiDung: `${c.ket_qua === "KHONG_DAT" ? "Không đạt" : c.ket_qua || ""}${c.so_chung_tu ? ` · chứng từ ${c.so_chung_tu}` : ""}${c.ghi_chu ? ` · ${c.ghi_chu}` : ""}`,
      nguoi: c.nguoi || "",
      ct: {
        maPhieu: c.ma_phieu || "",
        soCt: c.so_chung_tu || "",
        ma: c.ma || "",
        ten: c.ten || "",
        ketQua: c.ket_qua === "KHONG_DAT" ? "Không đạt" : c.ket_qua === "DAT" ? "Đạt" : c.ket_qua || "",
        ghiChu: c.ghi_chu || "",
      },
    });
  const dmTen = { TONKHO: "file tồn kho", MB52: "file MB52", VTM: "file VTM (danh mục)", SO: "file SO" };
  for (const f of dmf)
    add({
      luc: f.created_at,
      loai: "TAI_FILE",
      doiTuong: f.file_name || "",
      noiDung: `Tải ${dmTen[f.loai] || f.loai}: ${f.so_dong} dòng${f.so_moi ? `, ${f.so_moi} mới` : ""}`,
      nguoi: f.created_by_name || "",
      ct: { loaiFile: dmTen[f.loai] || f.loai || "", file: f.file_name || "", soDong: so(f.so_dong), soMoi: so(f.so_moi) },
    });
  for (const f of vtm)
    add({
      luc: f.created_at,
      loai: "TAI_FILE",
      doiTuong: f.file_name || "",
      noiDung: `Tải file Tiến độ VTM: ${f.so_so} SO, ${f.so_dong} dòng`,
      nguoi: f.created_by_name || "",
      ct: { loaiFile: `file Tiến độ VTM (${f.so_so} SO)`, file: f.file_name || "", soDong: so(f.so_dong), soMoi: null },
    });
  for (const k of ke)
    add({ luc: k.created_at, loai: "KE", doiTuong: k.ten || "", viTri: k.ten || "", noiDung: k.tieu_de || "", nguoi: k.emp_name || "", ct: { ke: k.ten || "", noiDung: k.tieu_de || "" } });
  out.sort((x, y) => (x.luc < y.luc ? 1 : x.luc > y.luc ? -1 : 0));
  return out;
}
async function khoFileGocRow(env, id) {
  const f = await env.DB.prepare("SELECT id, ten, kich_thuoc, created_by_name, created_at FROM kho_file WHERE id = ?").bind(id).first();
  return f ? { id: f.id, ten: f.ten || "file", kichThuoc: Number(f.kich_thuoc || 0), by: f.created_by_name || "", at: f.created_at } : null;
}
async function khoPnChiTiet(env, id, xemGia) {
  const p = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id = ?").bind(id).first();
  if (!p) return null;
  const dong = (await khoPnDong(env, [id], xemGia)).get(id);
  const [{ results: tems }, { results: sua }] = await Promise.all([
    env.DB.prepare("SELECT * FROM kho_tem WHERE phieu_nhap_id = ? ORDER BY phieu_nhap_dong, copy_no").bind(id).all(),
    env.DB.prepare("SELECT * FROM kho_phieu_nhap_sua WHERE phieu_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100").bind(id).all(),
  ]);
  return {
    ...khoPnRow(p, dong),
    dong,
    tems: (tems || []).map(khoTemRow),
    xemGia: !!xemGia,
    // File gốc (6/11/2026) có giá → chỉ người được xem giá thấy nút mở.
    fileGoc: xemGia && p.file_id ? await khoFileGocRow(env, p.file_id) : null,
    lichSu: (sua || []).map((r) => ({ ten: r.emp_name || "", luc: r.created_at, noiDung: r.noi_dung || "", soTemInLai: Number(r.so_tem_in_lai || 0) })),
    duKienVe: await khoPnDuKienVe(env, p, dong),
  };
}
// Ngày dự kiến về của chứng từ (26/11/2026): chứng từ không có SO → lấy ETA trong file VTM (kho_ncc_eta: ETA mới nhất từng SO × mã ×
// NCU) của các mã trên chứng từ, ưu tiên cùng mã NCU (NCU gốc của dòng / NCU chứng từ), không có thì mọi NCU. Một mã nằm ở
// nhiều SO → chọn ETA sớm nhất tính từ 3 ngày trước ngày chứng từ (lô vừa giao); không có thì ETA gần ngày chứng từ nhất.
// Phiếu dán tay / không mã nào có ETA → null (web ghi "chưa có trong file VTM").
async function khoPnDuKienVe(env, p, dong) {
  if (p.nguon === "DAN" || !(dong || []).length) return null;
  const mas = [...new Set(dong.map((d) => d.ma).filter(Boolean))];
  if (!mas.length) return null;
  const { results } = await env.DB.prepare(
    "SELECT so, ma, ncc_ma, eta_dau, eta_cuoi, ok_at FROM kho_ncc_eta WHERE ma IN (SELECT value FROM json_each(?))"
  ).bind(JSON.stringify(mas)).all();
  const rows = results || [];
  if (!rows.length) return null;
  const goc = String(p.ngay_chung_tu || khoNgayVn(p.created_at) || "").slice(0, 10);
  const ms = (d) => Date.parse(`${d}T00:00:00Z`);
  const moc = Number.isFinite(ms(goc)) ? ms(goc) : Date.now();
  const ds = [];
  for (const ma of mas) {
    const nccs = new Set(dong.filter((d) => d.ma === ma).map((d) => d.nccMa || p.ncc_ma || "").map((x) => String(x || "")));
    // Mã NCU trên chứng từ (mã thanh toán, VD BO QING 41000115, NCU trung gian FAYU) thường khác mã NCU trong file VTM (41010026)
    // dù cùng nhà → ưu tiên dòng cùng mã NCU, không có thì lấy mọi dòng cùng mã SAP.
    const cungMa = rows.filter((r) => r.ma === ma && Number.isFinite(ms(r.eta_cuoi)));
    const cungNcc = cungMa.filter((r) => r.ncc_ma && nccs.has(r.ncc_ma));
    const hop = cungNcc.length ? cungNcc : cungMa;
    if (!hop.length) continue;
    const sau = hop.filter((r) => ms(r.eta_cuoi) >= moc - 3 * 86400e3).sort((x, y) => ms(x.eta_cuoi) - ms(y.eta_cuoi));
    const r = sau[0] || hop.sort((x, y) => Math.abs(ms(x.eta_cuoi) - moc) - Math.abs(ms(y.eta_cuoi) - moc))[0];
    ds.push({ ma, so: r.so, eta: r.eta_cuoi, etaDau: r.eta_dau, ok: !!r.ok_at });
  }
  if (!ds.length) return null;
  const etas = ds.map((d) => d.eta).sort();
  return { tu: etas[0], den: etas[etas.length - 1], soMa: ds.length, tongMa: mas.length, ds };
}
// NCU gốc từng dòng (7/11/2026, cột "NCU GỐC" của chứng từ NCU trung gian như FUJIAN FAYU): tên → { ma, ten } theo danh mục
// (tên ngắn hoặc tên đầy đủ, không phân biệt hoa thường); tên chưa có trong danh mục thì giữ tên, không mã.
// 10/11/2026: tên ngắn khớp trước tên thanh toán. Tên thanh toán chung của nhiều NCU (các NCU con FAYU cùng "FUJIAN FAYU IMPORT
// AND EXPORT TRADING CO., LTD") thì lấy NCU chung của nhóm (tên = nhóm, VD "FAYU"); không có thì coi như chưa có trong danh mục.
async function khoNccTheoTen(env, tens) {
  const ds = [...new Set(tens.map((t) => String(t || "").trim().toUpperCase()).filter(Boolean))];
  const out = new Map();
  if (!ds.length) return out;
  const { results } = await env.DB.prepare(
    `SELECT ma, ten, ten_day_du, nhom FROM kho_ncc WHERE UPPER(TRIM(ten)) IN (SELECT value FROM json_each(?)) OR UPPER(TRIM(COALESCE(ten_day_du, ''))) IN (SELECT value FROM json_each(?))
       OR UPPER(TRIM(ten)) IN (SELECT UPPER(TRIM(nhom)) FROM kho_ncc WHERE UPPER(TRIM(COALESCE(ten_day_du, ''))) IN (SELECT value FROM json_each(?)))
     ORDER BY CASE WHEN nguon = 'NGUON' THEN 0 ELSE 1 END`
  ).bind(JSON.stringify(ds), JSON.stringify(ds), JSON.stringify(ds)).all();
  const rows = results || [];
  const hoa = (v) => String(v || "").trim().toUpperCase();
  for (const r of rows) {
    const k = hoa(r.ten);
    if (k && ds.includes(k) && !out.has(k)) out.set(k, { ma: khoNccMa(r.ma), ten: r.ten });
  }
  for (const k of ds) {
    if (out.has(k)) continue;
    const khop = rows.filter((r) => hoa(r.ten_day_du) === k);
    const tenKhac = new Set(khop.map((r) => hoa(r.ten)));
    if (tenKhac.size === 1) {
      out.set(k, { ma: khoNccMa(khop[0].ma), ten: khop[0].ten });
      continue;
    }
    const nhom = new Set(khop.map((r) => hoa(r.nhom)));
    const chung = nhom.size === 1 && !nhom.has("") ? rows.find((r) => hoa(r.ten) === [...nhom][0]) : null;
    if (chung) out.set(k, { ma: khoNccMa(chung.ma), ten: chung.ten });
  }
  return out;
}
// 1 tem của dòng phiếu nhập (ngày dưới QR = ngày chứng từ). d: dòng phiếu (cột như kho_phieu_nhap_dong). Màu trên tem ưu tiên
// CODE COLOR (PANTONE), không có thì COLOR, không có nữa thì màu trên chứng từ; tên màu + qui cách lưu ở chi tiết tem. Dán tay:
// NCU theo dòng; chứng từ có cột NCU GỐC (7/11/2026): NCU gốc của dòng. Trả { id, stmt }.
function khoPnTemStmt(env, o) {
  const { d, dan } = o;
  const mauTem = d.color || d.code_color ? khoMauText(d.color, d.code_color) : d.mau;
  const extra = Object.fromEntries(
    [
      ["Phiếu nhập", o.maPhieu],
      ["Chứng từ", o.soChungTu],
      ["Khổ", d.kho],
      ["Size", d.size],
      ["Lot nhuộm", d.lot],
      ["Qui cách", d.qui_cach],
      ["COLOR", d.code_color ? d.color : null],
    ].filter(([, v]) => v)
  );
  const id = khoNewTemId();
  // o.chongTrung (18/11/2026, in tem theo invoice): chỉ tạo khi dòng chưa có tem số copyNo — bấm In 2 lần / 2 máy cùng in không
  // sinh cây thứ 2.
  const cot = `INSERT INTO kho_tem (id, batch_id, row_no, copy_no, sap_code, ma_hang, code, label_code, label_date, ten_vat_tu, so_luong, dvt, vi_tri,
       nha_cung_cap, so_po, ghi_chu, extra_json, ncc_ma, mau, nguon_key, ghi_chu_vt, created_by_emp, created_by_name, phieu_nhap_id, phieu_nhap_dong)`;
  const gt = "?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?";
  const binds = [
    id, o.batchId, d.thu_tu, o.copyNo, d.ma.slice(0, 3), d.ma.slice(3, 5), d.ma.slice(5), d.ma, o.ngay, d.ten, o.soLuong, d.dvt,
    dan || d.ncc_ten ? d.ncc_ten : o.nccTen, d.po, o.soChungTu ? `Chứng từ ${o.soChungTu}` : `Phiếu nhập ${o.maPhieu} (dán tay)`, JSON.stringify(extra),
    dan || d.ncc_ten ? d.ncc_ma : o.nccMa, mauTem, o.user.empCode, o.empName, o.pid, d.thu_tu,
  ];
  const stmt = o.chongTrung
    ? env.DB.prepare(`${cot} SELECT ${gt} WHERE NOT EXISTS (SELECT 1 FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ? AND copy_no = ?)`).bind(
        ...binds, o.pid, d.thu_tu, o.copyNo
      )
    : env.DB.prepare(`${cot} VALUES (${gt})`).bind(...binds);
  return { id, stmt };
}
// Giờ VN "10:29 31/10/2026" (cùng cách fmtDateTime trên web) cho câu báo.
function khoLuc(utc) {
  const d = new Date(String(utc || "").includes("T") ? utc : `${String(utc || "").replace(" ", "T")}Z`);
  if (isNaN(d.getTime())) return "";
  const v = new Date(d.getTime() + 7 * 3600 * 1000).toISOString();
  return `${v.slice(11, 16)} ${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
}
// Số đang điền sẵn của tem từ đâu: sửa ở File nhập (lần sửa gần nhất lúc tem chưa nhập) / lúc dán / trên chứng từ / lúc in
// tem — ai, lúc nào. sua: dòng kho_tem_sua gần nhất (da_nhap = 0); p: phiếu nhập của tem (nếu có).
function khoNguonSo(t, sua, p) {
  if (t.so_luong == null) return null;
  if (sua) return { loai: "FILE_NHAP", ten: sua.emp_name || "", maNv: sua.emp_code || "", luc: sua.created_at };
  if (p) return { loai: p.nguon === "DAN" ? "DAN" : "CHUNG_TU", ten: t.created_by_name || "", maNv: t.created_by_emp || "", luc: t.created_at, soChungTu: p.so_chung_tu || "" };
  return { loai: "IN_TEM", ten: t.created_by_name || "", maNv: t.created_by_emp || "", luc: t.created_at };
}
// Nhập số thực tế theo Mét + Yard (2/11/2026): số nhập ở app / web / File nhập là mét (ô Yard chỉ để gõ, tự đổi), nên tem nhập
// xong mang đơn vị M — kể cả tem PCS / KG… (người dùng chọn). Số đã có trên tem (điền sẵn / đã nhập) coi như mét, không đổi.
// 4/11/2026: tem FT2 (dòng file ghi FT2 — tem in ra mang luôn đơn vị đó; tem không có dòng file theo đơn vị trên tem) chỉ có 1 ô
// FT2, số là ft2, tem giữ FT2. Chỉ chữ "FT2" / "Ft2"; SF, SQF… vẫn như đơn vị khác.
const khoLaFt2 = (dvt) => String(dvt || "").toUpperCase().replace(/[\s.]/g, "") === "FT2";
const khoDvtNhap = (dvt) => (khoLaFt2(dvt) ? "FT2" : "M");
const khoLaYard = (dvt) => /(^|[^A-Z])(Y|YD|YDS|YARD|YARDS)$/.test(String(dvt || "").toUpperCase().replace(/[\s.]/g, ""));
const khoLaMet = (dvt) => /^(M|MET|MTR|MTRS|METER|METERS|METRE|METRES|MÉT)?$/.test(String(dvt || "").toUpperCase().replace(/[\s.]/g, ""));
// Không cho nhập thiếu (2/11/2026): thiếu của 1 dòng phiếu nhập theo đơn vị trên file (yard so bằng yard, mét so thẳng; file
// không ghi đơn vị = mét; FT2 so bằng ft2); tong = tổng thực tế (số đã lưu: mét, dòng FT2 là ft2). null = không so được (PCS,
// KG… hoặc file không có số). Chênh dưới 0,01 (làm tròn) = đủ.
// dvChon (7/11/2026, nút Đổi đơn vị khi nhập số thực tế): "M" = nhập bằng ô Mét / Yard (như trên), đơn vị khác (PRS, KG…) thì
// chỉ so khi trùng đơn vị file (so thẳng), khác đơn vị thì không so.
const khoDvKhoa = (dvt) => String(dvt || "").toUpperCase().replace(/[\s.]/g, "");
// Số điền sẵn trên tem của dòng 1 tem (19/11/2026): đã xác nhận nhận thiếu → số nhận (đơn vị file; file yard thì quy ra mét như
// dòng), chưa thì số trên file. Kho mở nhập thấy đúng số cần nhập, không gõ theo số file rồi bị báo / phải sửa.
function khoSlTemDong(d) {
  if (d.nhan_thieu_sl == null) return d.sl == null ? null : khoNum(d.sl);
  const n = Number(d.nhan_thieu_sl);
  const dvFile = (d.sl_goc != null ? d.dvt_goc || d.dvt : d.dvt) || "";
  return khoLaYard(dvFile) && !khoLaYard(d.dvt) ? Math.round(n * 0.9144 * 1000) / 1000 : n;
}
// Đã xác nhận nhận thiếu (9/11/2026): so với số thực nhận (cùng đơn vị file) thay số trên file.
function khoThieuDong(d, tong, dvChon) {
  const goc = d.sl_goc != null;
  const nhan = d.nhan_thieu_sl != null;
  const sl = nhan ? Number(d.nhan_thieu_sl) : goc ? Number(d.sl_goc) : d.sl == null ? null : Number(d.sl);
  const dv = (goc ? d.dvt_goc || d.dvt : d.dvt) || "";
  if (sl == null) return null;
  const chon = dvChon && dvChon !== "M" ? khoDvKhoa(dvChon) : "";
  const thuc = chon
    ? chon === khoDvKhoa(dv) || (chon === "FT2" && khoLaFt2(dv))
      ? tong
      : null
    : khoLaYard(dv)
      ? tong / 0.9144
      : khoLaFt2(dv) || khoLaMet(dv)
        ? tong
        : null;
  if (thuc == null) return null;
  const r2 = (v) => Math.round(v * 100) / 100;
  const thieu = r2(sl - thuc);
  return thieu > 0.005 ? { thieu, sl, thuc: r2(thuc), dv: dv || "M", nhan } : null;
}
const khoBaoThieu = (ma, th) =>
  `Không đủ số lượng ${ma}: ${th.nhan ? "số nhận đã xác nhận" : "trên file"} ${khoSoLe(th.sl)} ${th.dv}, nhập ${khoSoLe(th.thuc)} ${th.dv}, thiếu ${khoSoLe(th.thieu)} ${th.dv}. Nhập đủ hoặc dư mới lưu được.`;
// Tem mới thay tem tồn đầu kỳ (21/11/2026): tem in bằng "Dán dữ liệu" chưa nhập kho, mà mã còn tem nạp từ file Tồn đầu kỳ
// (26/10) đang còn hàng → tem mới là tem giấy dán thay cho cây đã có trên web. Nhập kiểu "thay" = tem mới nhận tồn từ tem cũ
// (tem cũ trừ đi), tổng tồn của mã không đổi; không tính là nhập / xuất trong báo cáo (giao dịch loại THAY). Kho chọn "Cây mới"
// thì nhập cộng thêm như thường. Đánh dấu ở chi tiết tem (extra_json): tem mới "Nhận tồn từ tem cũ", tem cũ "Thay bằng tem".
const KHO_TEM_DAU_KY_SQL = (a) => `COALESCE(${a}.batch_id, '') IN (SELECT id FROM kho_tem_batches WHERE file_name LIKE 'Tồn đầu kỳ%')`;
// Tem tạm nạp tồn SAP 27.11.2026 (lô "Tồn đầu kỳ SAP …", không in, không vị trí): giữ phần tồn SAP chưa có cây nào quét. Không
// phải cây thật → không đếm vào "tem thật", "chưa có vị trí" khi kiểm kê, không hiện ở danh
// sách đợt in. COALESCE: batch_id NULL vẫn ra 0/1 (không NULL) khi đặt sau NOT.
const KHO_TEM_TAM_SQL = (a) => `COALESCE(${a}.batch_id, '') IN (SELECT id FROM kho_tem_batches WHERE file_name LIKE 'Tồn đầu kỳ SAP%')`;
// NGÀY NHẬP của tem (03/12/2026, người dùng chốt): ngày nhập kho thật (lượt NHAP đầu tiên, giờ VN); tem tồn đầu kỳ (file tháng 10
// + tem tạm SAP 27.11) lấy ngày in trên tem. Alias tem phải là t.
const KHO_NGAY_NHAP_SQL = `CASE WHEN ${KHO_TEM_DAU_KY_SQL("t")} THEN COALESCE(substr(t.label_date, 1, 10), date(datetime(t.created_at, '+7 hours'))) ELSE ${KHO_NGAY_VAO_SQL} END`;
// Tồn còn lại của các mã theo ngày nhập: Map ma → [{ ngay, ton }] (ngày cũ trước).
async function khoTonTheoNgay(env, mas) {
  const m = new Map(mas.map((x) => [x, []]));
  if (!mas.length) return m;
  const { results } = await env.DB.prepare(
    `SELECT t.label_code AS ma, ${KHO_NGAY_NHAP_SQL} AS ngay, ROUND(SUM(t.ton), 3) AS ton FROM kho_tem t
     WHERE t.label_code IN (SELECT value FROM json_each(?)) AND t.nhap_total > 0 AND t.ton > 0.0005 GROUP BY 1, 2 ORDER BY 1, 2`
  ).bind(JSON.stringify(mas)).all();
  for (const r of results || []) if (m.has(r.ma) && r.ngay) m.get(r.ma).push({ ngay: r.ngay, ton: khoNum(r.ton) });
  return m;
}
// Cách chia theo ngày nhập đã lưu của 1 phiếu: Map ma → [{ ngay, sl }].
async function khoNgayDaLuu(env, pid) {
  const m = new Map();
  const { results } = await env.DB.prepare("SELECT ma, ngay_nhap, sl FROM kho_phieu_xuat_ngay WHERE phieu_id = ?").bind(pid).all();
  for (const r of results || []) m.set(r.ma, [...(m.get(r.ma) || []), { ngay: r.ngay_nhap || "", sl: khoNum(r.sl) }]);
  return m;
}
// Câu ghi cách chia của các mã (xoá cũ của các mã đó rồi chèn) — luôn 2 câu dù phiếu nhiều mã (json_each), không chạm giới hạn số câu.
const khoGhiNgaySql = (env, pid, theoMa) => {
  if (!theoMa.size) return [];
  const mas = [...theoMa.keys()];
  const dong = [...theoMa.entries()].flatMap(([ma, ds]) => ds.map((x) => ({ ma, ngay: x.ngay || "", sl: x.sl })));
  return [
    env.DB.prepare("DELETE FROM kho_phieu_xuat_ngay WHERE phieu_id = ? AND ma IN (SELECT value FROM json_each(?))").bind(pid, JSON.stringify(mas)),
    env.DB.prepare(
      `INSERT OR REPLACE INTO kho_phieu_xuat_ngay (phieu_id, ma, ngay_nhap, sl)
       SELECT ?, json_extract(value, '$.ma'), json_extract(value, '$.ngay'), json_extract(value, '$.sl') FROM json_each(?)`
    ).bind(pid, JSON.stringify(dong)),
  ];
};
// Tem mới (chưa nhập) có thể thay tem tồn đầu kỳ: tem dán dữ liệu (phiếu DAN) hoặc tem in từ danh mục (nguon_key 'T:…', không
// phải chính tem tồn đầu kỳ tháng 10 — tem đó cũng mang 'T:').
const khoTemMoiThaySql = (a, p) => `(${p}.nguon = 'DAN' OR (COALESCE(${a}.nguon_key, '') LIKE 'T:%' AND NOT ${KHO_TEM_DAU_KY_SQL(a)}))`;
const KHO_X_NHAN = "Nhận tồn từ tem cũ";
const KHO_X_THAY = "Thay bằng tem";
// ids tem → Map id tem mới → { cu: [tem cũ còn hàng], moi: [id các tem mới chưa nhập cùng mã] }. Chỉ tem dán dữ liệu chưa nhập.
async function khoTemCuChoThay(env, ids) {
  const out = new Map();
  const ds = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < ds.length; i += 300) {
    const { results } = await env.DB.prepare(
      `SELECT n.id AS moi, o.id, o.ton, o.dvt, o.vi_tri, o.created_at,
              (SELECT GROUP_CONCAT(x.id) FROM kho_tem x LEFT JOIN kho_phieu_nhap px ON px.id = x.phieu_nhap_id
                WHERE x.label_code = n.label_code AND x.nhap_total = 0 AND ${khoTemMoiThaySql("x", "px")}) AS cac_moi
       FROM kho_tem n LEFT JOIN kho_phieu_nhap p ON p.id = n.phieu_nhap_id
       JOIN kho_tem o ON o.label_code = n.label_code AND o.id <> n.id AND o.nhap_total > 0 AND o.ton > 0.0005 AND ${KHO_TEM_DAU_KY_SQL("o")}
       WHERE n.id IN (SELECT value FROM json_each(?)) AND n.nhap_total = 0 AND ${khoTemMoiThaySql("n", "p")} ORDER BY o.created_at, o.id`
    ).bind(JSON.stringify(ds.slice(i, i + 300))).all();
    for (const r of results || []) {
      if (!out.has(r.moi)) out.set(r.moi, { cu: [], moi: String(r.cac_moi || r.moi).split(",").filter(Boolean).sort() });
      out.get(r.moi).cu.push({ id: r.id, ton: khoNum(r.ton), dvt: r.dvt || "", viTri: r.vi_tri || "", ngay: r.created_at });
    }
  }
  return out;
}
// Tem chưa nhập phải chọn "thay tem cũ" / "cây mới" mà nhập kiểu cũ (không chọn) → câu báo; null = nhập được.
async function khoChanNhapThieuChon(env, id) {
  const x = (await khoTemCuChoThay(env, [id])).get(id);
  if (!x) return null;
  const c = x.cu[0];
  return `Mã này còn tồn đầu kỳ ${khoSoLe(c.ton)} ${c.dvt} (tem cũ ${c.id}${c.viTri ? `, ${c.viTri}` : ""}). Quét tem ${id} ở màn Nhập kho (từng tem) để chọn "Tem mới thay tem cũ" hoặc "Cây mới".`;
}
// Nhập tem mới thay tem cũ: tem mới nhận qty (đơn vị, vị trí theo tem cũ), tem cũ trừ qty. 1 batch — lệnh sau chỉ chạy khi lệnh
// trước đã đổi (điều kiện chéo), nên không có cảnh tem mới nhận mà tem cũ không trừ. Trả tem mới sau khi lưu, hoặc null.
async function khoThayTemCu(env, user, empName, tem, cuId, qty, ghiChu) {
  const cu = await env.DB.prepare(`SELECT * FROM kho_tem t WHERE id = ? AND label_code = ? AND nhap_total > 0 AND ${KHO_TEM_DAU_KY_SQL("t")}`).bind(cuId, tem.label_code).first();
  if (!cu) return { ok: false, status: 400, error: `Tem cũ ${cuId} không phải tem tồn đầu kỳ của mã ${tem.label_code}` };
  if (qty > khoNum(cu.ton) + 0.0005) return { ok: false, status: 400, error: `Tem cũ ${cuId} chỉ còn ${khoSoLe(khoNum(cu.ton))} ${cu.dvt || ""}, không nhận quá số này`.trim() };
  const daNhan = `json_extract(extra_json, '$."${KHO_X_NHAN}"')`;
  const ghiMoi = `Nhận ${khoSoLe(qty)} ${cu.dvt || ""} từ tem cũ ${cuId} (tồn đầu kỳ)`.replace(/\s+\(/, " (") + (ghiChu ? `. ${ghiChu}` : "");
  const ghiCu = `Chuyển ${khoSoLe(qty)} ${cu.dvt || ""} sang tem mới ${tem.id}`.replace(/\s+sang/, " sang") + (ghiChu ? `. ${ghiChu}` : "");
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE kho_tem SET nhap_total = ?, ton = ?, dvt = ?, vi_tri = COALESCE(NULLIF(vi_tri, ''), ?),
         extra_json = json_set(COALESCE(NULLIF(extra_json, ''), '{}'), '$."${KHO_X_NHAN}"', ?), updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND nhap_total = 0 AND (SELECT ton FROM kho_tem WHERE id = ?) >= ? - 0.0005`
    ).bind(qty, qty, cu.dvt || khoDvtNhap(tem.dvt), cu.vi_tri || null, cuId, tem.id, cuId, qty),
    env.DB.prepare(
      `UPDATE kho_tem SET ton = MAX(0, ROUND(ton - ?, 3)),
         extra_json = json_set(COALESCE(NULLIF(extra_json, ''), '{}'), '$."${KHO_X_THAY}"',
           CASE WHEN COALESCE(json_extract(extra_json, '$."${KHO_X_THAY}"'), '') = '' THEN ? ELSE json_extract(extra_json, '$."${KHO_X_THAY}"') || ', ' || ? END),
         updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND EXISTS (SELECT 1 FROM kho_tem m WHERE m.id = ? AND m.nhap_total = ? AND json_extract(m.extra_json, '$."${KHO_X_NHAN}"') = ?)
         AND COALESCE(json_extract(extra_json, '$."${KHO_X_THAY}"'), '') NOT LIKE ?`
    ).bind(qty, tem.id, tem.id, cuId, tem.id, qty, cuId, `%${tem.id}%`),
    env.DB.prepare(
      `INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, emp_code, emp_name)
       SELECT ?, id, 'THAY', ?, ton, vi_tri, ?, ?, ? FROM kho_tem WHERE id = ? AND nhap_total = ? AND ${daNhan} = ?
         AND NOT EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.tem_id = kho_tem.id AND g.loai = 'THAY'
           AND g.rowid > COALESCE((SELECT MAX(h.rowid) FROM kho_giao_dich h WHERE h.tem_id = kho_tem.id AND h.ghi_chu LIKE '${KHO_QVD}%'), 0))`
    ).bind(crypto.randomUUID(), qty, ghiMoi, user.empCode, empName, tem.id, qty, cuId),
    // Chống ghi 2 lần (bấm 2 lần); lượt trước đó đã "Quay về đầu" (26/11/2026) thì không tính — thay lại vẫn ghi giao dịch.
    env.DB.prepare(
      `INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, emp_code, emp_name)
       SELECT ?, id, 'THAY', ?, ton, vi_tri, ?, ?, ? FROM kho_tem WHERE id = ? AND json_extract(extra_json, '$."${KHO_X_THAY}"') LIKE ?
         AND NOT EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.tem_id = kho_tem.id AND g.loai = 'THAY' AND g.ghi_chu LIKE ?
           AND g.rowid > COALESCE((SELECT MAX(h.rowid) FROM kho_giao_dich h WHERE h.tem_id = kho_tem.id AND h.ghi_chu LIKE ?), 0))`
    ).bind(crypto.randomUUID(), qty, ghiCu, user.empCode, empName, cuId, `%${tem.id}%`, `%tem mới ${tem.id}%`, `${KHO_QVD} tem ${tem.id}%`),
  ]);
  const sau = await env.DB.prepare("SELECT * FROM kho_tem WHERE id = ?").bind(tem.id).first();
  if (!sau || !(Number(sau.nhap_total) > 0)) return null;
  return { ok: true, tem: sau, sua: false, thay: { cu: cuId, conLai: Math.max(0, khoNum(Number(cu.ton) - qty)) } };
}
// Khung nhập số trên app + chống ghi đè (31/10/2026): số đang điền sẵn từ đâu (sửa ở File nhập / lúc dán / trên chứng từ /
// lúc in tem — ai, lúc nào), ai đã nhập kho bao nhiêu, phần đã xuất (số mới không nhỏ hơn), số trên file của dòng phiếu.
async function khoNhapInfo(env, t) {
  const pid = t.phieu_nhap_id || null;
  const [sua, nhap, p, d, tk, cho] = await Promise.all([
    env.DB.prepare("SELECT emp_code, emp_name, created_at FROM kho_tem_sua WHERE tem_id = ? AND da_nhap = 0 ORDER BY created_at DESC, rowid DESC LIMIT 1").bind(t.id).first(),
    env.DB.prepare(`SELECT emp_code, emp_name, created_at FROM kho_giao_dich WHERE tem_id = ? AND loai IN ('NHAP', 'THAY') AND ${KHO_KHONG_DC_SQL} ORDER BY created_at DESC, rowid DESC LIMIT 1`).bind(t.id).first(),
    pid ? env.DB.prepare("SELECT ma_phieu, so_chung_tu, nguon FROM kho_phieu_nhap WHERE id = ?").bind(pid).first() : null,
    pid ? env.DB.prepare("SELECT sl, dvt, sl_goc, dvt_goc FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu = ?").bind(pid, t.phieu_nhap_dong).first() : null,
    pid
      ? env.DB.prepare(
          "SELECT COUNT(*) AS n, SUM(CASE WHEN nhap_total > 0 THEN 1 ELSE 0 END) AS da, ROUND(SUM(nhap_total), 3) AS thuc FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ?"
        ).bind(pid, t.phieu_nhap_dong).first()
      : null,
    Number(t.nhap_total) > 0 ? null : khoTemCuChoThay(env, [t.id]).then((m) => m.get(t.id) || null),
  ]);
  const daNhap = Number(t.nhap_total) > 0;
  return {
    // Tem mới thay tem tồn đầu kỳ (21/11/2026): tem cũ còn hàng của mã + các tem mới chưa nhập cùng mã (null = nhập thường).
    thayTemCu: cho,
    tem: khoTemRow(t),
    nguon: khoNguonSo(t, sua, p),
    daNhap: daNhap ? { soLuong: khoNum(t.nhap_total), ten: (nhap && nhap.emp_name) || "", maNv: (nhap && nhap.emp_code) || "", luc: nhap ? nhap.created_at : null } : null,
    toiThieu: daNhap ? Math.max(0, khoNum(t.nhap_total - t.ton)) : 0,
    dong: p
      ? {
          maPhieu: p.ma_phieu,
          soChungTu: p.so_chung_tu || "",
          sl: d && d.sl != null ? khoNum(d.sl) : null,
          dvt: (d && d.dvt) || t.dvt || "",
          // Số + đơn vị đúng như trên file (vd 100 YD; dòng không đổi đơn vị thì null) — hiện "Trên file" và tính thiếu / thừa.
          slGoc: d && d.sl_goc != null ? khoNum(d.sl_goc) : null,
          dvtGoc: (d && d.dvt_goc) || "",
          soTem: Number((tk && tk.n) || 0),
          soTemNhap: Number((tk && tk.da) || 0),
          thuc: khoNum(tk && tk.thuc),
        }
      : null,
  };
}
// ───────── Tổng của mã (27/11/2026) ─────────
// Web lưu tồn theo tem (mỗi cây 1 tem); bạn chốt: xuất trừ trên tổng của mã (máy tự trừ tem nhập trước), khung nhập hiện tổng
// của mã, sửa được số tổng. Nhóm theo đơn vị tem (mã ít khi có 2 đơn vị). Thứ tự "nhập trước": lượt NHAP dương đầu tiên, chưa có
// thì ngày tạo tem (tem tồn đầu kỳ 26/10), rồi mã tem.
// 27/11/2026 (bạn chốt "lấy đúng số file SAP, tồn tháng 10 bỏ qua"): tem tồn đầu kỳ (file tháng 10 + tem tạm "Tồn đầu kỳ SAP")
// là hàng chưa kiểm / chưa có cây nào quét → đứng trước khi trừ; tem thật xếp theo lần nhập thật đầu tiên.
async function khoTemCuaMa(env, ma) {
  const { results } = await env.DB.prepare(
    `SELECT t.id, t.ton, COALESCE(t.dvt, '') AS dvt, t.vi_tri, t.created_at, CASE WHEN ${KHO_TEM_DAU_KY_SQL("t")} THEN 1 ELSE 0 END AS dau_ky, ${KHO_NGAY_NHAP_SQL} AS ngay_nhap,
            (SELECT MIN(g.created_at) FROM kho_giao_dich g WHERE g.tem_id = t.id AND g.loai = 'NHAP' AND g.so_luong > 0 AND ${khoKhongDc("g.")}) AS nhap_at
     FROM kho_tem t WHERE t.label_code = ? AND t.nhap_total > 0`
  ).bind(ma).all();
  return (results || [])
    .map((r) => ({ id: r.id, ton: khoNum(r.ton), dvt: r.dvt, viTri: r.vi_tri || "", nhapAt: r.nhap_at || r.created_at || "", dauKy: !!r.dau_ky, ngayNhap: r.ngay_nhap || "" }))
    .sort((a, b) => Number(b.dauKy) - Number(a.dauKy) || String(a.nhapAt).localeCompare(String(b.nhapAt)) || a.id.localeCompare(b.id));
}
// { ma, nhom: [{ dvt, tong, soTem (tem còn hàng), tems: tem còn hàng nhập trước → sau }], danhMuc: { sl, soDong } (dòng danh mục
// chưa có tem nào — chờ in tem) }.
async function khoTongMa(env, ma) {
  const [tems, dm] = await Promise.all([
    khoTemCuaMa(env, ma),
    env.DB.prepare(
      `SELECT ROUND(SUM(k.so_luong), 3) AS sl, COUNT(*) AS n, MAX(k.dvt) AS dvt FROM kho_ton_kho k
       WHERE k.ma = ? AND k.so_luong > 0 AND NOT EXISTS (SELECT 1 FROM kho_tem x WHERE x.nguon_key = 'T:' || k.id)`
    ).bind(ma).first(),
  ]);
  const nhom = new Map();
  for (const t of tems) {
    if (!nhom.has(t.dvt)) nhom.set(t.dvt, { dvt: t.dvt, tong: 0, soTem: 0, tems: [] });
    const g = nhom.get(t.dvt);
    if (t.ton > 0.0005) {
      g.tong = khoR3(g.tong + t.ton);
      g.soTem += 1;
      g.tems.push(t);
    }
  }
  return {
    ma,
    nhom: [...nhom.values()].sort((a, b) => b.tong - a.tong),
    danhMuc: { sl: khoNum(dm && dm.sl), soDong: Number((dm && dm.n) || 0), dvt: (dm && dm.dvt) || "" },
  };
}
// Sửa số tổng của mã (đơn vị dvt) thành tongMoi. tongCu = số tổng màn hình đang thấy (khác số hiện tại → không lưu, trả số mới).
// Giảm: trừ dần tem nhập trước. Tăng: cộng vào tem này (nếu đã nhập, cùng đơn vị) hoặc tem nhập sau cùng. Mỗi tem đổi 1 giao dịch
// NHAP (âm / dương) ghi chú "Điều chỉnh tổng mã …" — báo cáo tính cột Điều chỉnh; không báo Zalo (bạn chốt). Bớt chỉ trừ tồn (giữ
// nhap_total, như "Tem cũ về 0"); thêm cộng cả nhap_total.
async function khoSuaTongMa(env, user, empName, tem, body) {
  const dvt = String((body && body.dvt) ?? tem.dvt ?? "");
  const moi = khoNum(body && body.tongMoi);
  if (!(body && body.tongMoi !== "" && body.tongMoi != null) || !(moi >= 0) || moi > 1e9) return { status: 400, error: "Số tổng mới phải là số, từ 0 trở lên" };
  const tems = (await khoTemCuaMa(env, tem.label_code)).filter((t) => t.dvt === dvt);
  if (!tems.length) return { status: 400, error: `Mã ${tem.label_code} chưa có tem nào đã nhập kho (đơn vị ${dvt || "trống"}). Nhập tem trước rồi mới sửa tổng.` };
  const cur = khoR3(tems.reduce((n, t) => n + t.ton, 0));
  if (body.tongCu === "" || body.tongCu == null || !Number.isFinite(Number(body.tongCu))) return { status: 400, error: "Thiếu số tổng đang thấy trên màn hình" };
  const tongCu = khoNum(body.tongCu);
  if (Math.abs(cur - tongCu) > 0.0005) {
    return { status: 409, error: `Tổng của mã vừa đổi thành ${khoSoLe(cur)} ${dvt} (có người vừa nhập / xuất). Xem số mới rồi sửa lại.`.replace(/\s+\(/, " ("), xungDot: true };
  }
  const delta = khoR3(moi - cur);
  if (Math.abs(delta) < 0.0005) return { status: 200, khongDoi: true };
  const doi = [];
  if (delta < 0) {
    let con = -delta;
    for (const t of tems) {
      if (con <= 0.0005) break;
      const lay = khoR3(Math.min(t.ton, con));
      if (lay > 0) doi.push({ t, x: -lay });
      con = khoR3(con - lay);
    }
  } else {
    const dich = tems.find((t) => t.id === tem.id) || tems[tems.length - 1];
    doi.push({ t: dich, x: delta });
  }
  const ghi = `${KHO_DC_TONG}${tem.label_code}: ${khoSoLe(cur)} → ${khoSoLe(moi)} ${dvt}`.trim() + (khoText(body.ghiChu, 200) ? `. ${khoText(body.ghiChu, 200)}` : "");
  const stmts = doi.flatMap(({ t, x }) => [
    // Ghi giao dịch trước (đọc tồn cũ) rồi mới sửa tem — cùng điều kiện tồn đúng như lúc tính, nên cùng chạy hoặc cùng bỏ qua.
    env.DB.prepare(
      `INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, emp_code, emp_name)
       SELECT ?, id, 'NHAP', ?, ROUND(ton + ?, 3), vi_tri, ?, ?, ? FROM kho_tem WHERE id = ? AND ABS(ton - ?) < 0.0005`
    ).bind(crypto.randomUUID(), x, x, ghi, user.empCode, empName, t.id, t.ton),
    env.DB.prepare(
      `UPDATE kho_tem SET ton = ROUND(ton + ?, 3), nhap_total = CASE WHEN ? > 0 THEN ROUND(nhap_total + ?, 3) ELSE nhap_total END,
         updated_at = CURRENT_TIMESTAMP WHERE id = ? AND ABS(ton - ?) < 0.0005`
    ).bind(x, x, x, t.id, t.ton),
  ]);
  const res = await env.DB.batch(stmts);
  const loi = doi.filter((_, i) => !(res[i * 2 + 1] && res[i * 2 + 1].meta && res[i * 2 + 1].meta.changes)).map(({ t }) => t.id);
  return {
    status: loi.length ? 409 : 200,
    error: loi.length ? `Tem ${loi.join(", ")} vừa đổi ở máy khác nên chưa sửa. Xem số mới rồi sửa lại.` : "",
    doi: doi.map(({ t, x }) => ({ id: t.id, x })),
  };
}
// Lõi nhập 1 tem từ app (31/10/2026), chưa gửi thông báo — dùng cho khung nhập số (1 tem) và nhập theo invoice (cả danh sách).
// body.thay = { soLuong, nhapTotal } màn hình thấy lúc mở: bên kia (web File nhập / máy khác) đổi sau đó thì không lưu, trả
// xungDot + thông tin mới (ai, bao nhiêu, lúc nào). Tem chưa nhập: nhập số này (khacSo khi khác số có sẵn). Tem đã nhập:
// body.sua → ghi đè số đã nhập, tồn kho đổi theo, ghi 1 lượt NHAP bằng phần chênh, không nhỏ hơn phần đã xuất.
// Trả { ok: true, tem, sua, cu, truoc, khacSo, khongDoi } | { ok: false, status, error, xungDot, info }.
async function khoNhapMot(env, user, empName, tem, qty, body) {
  if (!(qty > 0) || qty > 1e9) return { ok: false, status: 400, error: "Số lượng phải lớn hơn 0" };
  const ghiChu = khoGhiNguoi(body.ghiChu, 300);
  const thay = body.thay && typeof body.thay === "object" ? body.thay : {};
  const bang = (a, b) => (a == null || b == null ? a == b : Math.abs(a - b) < 0.0005);
  const daNhap = Number(tem.nhap_total) > 0;
  const curSo = tem.so_luong == null ? null : khoNum(tem.so_luong);
  const thayNhap = khoNum(thay.nhapTotal);
  const thaySo = thay.soLuong == null || thay.soLuong === "" ? null : khoNum(thay.soLuong);
  const baoXung = async () => {
    const t = (await env.DB.prepare("SELECT t.*, b.file_name AS batch_file FROM kho_tem t LEFT JOIN kho_tem_batches b ON b.id = t.batch_id WHERE t.id = ?").bind(tem.id).first()) || tem;
    const info = await khoNhapInfo(env, t);
    const so = (v) => (v == null ? "trống" : `${khoSoLe(v)} ${t.dvt || ""}`.trim());
    const error = info.daNhap
      ? `Tem vừa được ${info.daNhap.ten || "người khác"} nhập kho ${so(info.daNhap.soLuong)}${info.daNhap.luc ? ` lúc ${khoLuc(info.daNhap.luc)}` : ""}. Xem số mới, muốn đổi thì bấm lại.`
      : `Số có sẵn vừa được ${(info.nguon && info.nguon.ten) || "người khác"} đổi thành ${so(t.so_luong == null ? null : khoNum(t.so_luong))}${
          info.nguon && info.nguon.luc ? ` lúc ${khoLuc(info.nguon.luc)}` : ""
        }. Xem số mới rồi bấm lại.`;
    return { ok: false, status: 409, error, xungDot: true, info };
  };
  if (!bang(khoNum(tem.nhap_total), thayNhap) || (!daNhap && !bang(curSo, thaySo))) return baoXung();
  if (daNhap) {
    if (!body.sua) return baoXung();
    const ra = khoNum(tem.nhap_total - tem.ton);
    if (qty < ra - 0.0005) {
      return { ok: false, status: 400, error: `Tem đã xuất / kiểm kê bớt ${khoSoLe(ra)} ${tem.dvt || ""}, số mới không được nhỏ hơn ${khoSoLe(ra)}`.replace(/\s+,/g, ",") };
    }
    const cu = khoNum(tem.nhap_total);
    if (bang(cu, qty)) return { ok: true, tem, khongDoi: true };
    const delta = khoNum(qty - cu);
    const truoc = await env.DB.prepare(`SELECT DISTINCT emp_code FROM kho_giao_dich WHERE tem_id = ? AND loai = 'NHAP' AND ${KHO_KHONG_DC_SQL}`).bind(tem.id).all();
    const updated = await env.DB.prepare(
      "UPDATE kho_tem SET so_luong = ?, nhap_total = ?, ton = ROUND(ton + ?, 3), dvt = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND nhap_total = ? AND ton + ? >= -0.0005 RETURNING *"
    ).bind(qty, qty, delta, body.dvt || khoDvtNhap(tem.dvt), tem.id, tem.nhap_total, delta).first();
    if (!updated) return baoXung();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, emp_code, emp_name) VALUES (?, ?, 'NHAP', ?, ?, ?, ?, ?, ?)"
      ).bind(
        crypto.randomUUID(), tem.id, delta, khoNum(updated.ton), updated.vi_tri || null,
        `Sửa số đã nhập trên app: ${khoSoLe(cu)} → ${khoSoLe(qty)} ${updated.dvt || ""}`.trim() + (ghiChu ? `. ${ghiChu}` : ""), user.empCode, empName
      ),
      env.DB.prepare("INSERT INTO kho_tem_sua (id, tem_id, cu, moi, da_nhap, emp_code, emp_name) VALUES (?, ?, ?, ?, 1, ?, ?)").bind(crypto.randomUUID(), tem.id, cu, qty, user.empCode, empName),
    ]);
    return { ok: true, tem: updated, sua: true, cu, truoc: (truoc.results || []).map((r) => r.emp_code) };
  }
  // Tem mới thay tem tồn đầu kỳ (21/11/2026): body.thayTemCu = id tem cũ → nhận tồn từ tem cũ; body.cayMoi → nhập cộng thêm.
  // Không chọn (invoice, app cũ) mà mã còn tem tồn đầu kỳ → không lưu, báo quét từng tem để chọn.
  if (body.thayTemCu) {
    const r = await khoThayTemCu(env, user, empName, tem, String(body.thayTemCu).trim().toUpperCase(), qty, ghiChu);
    return r || baoXung();
  }
  // Web "Nhập số thực tế" (27/11/2026, không có ô chọn): body.tuDong → mã còn tem tồn đầu kỳ / tem tạm SAP thì tự "thay tem cũ"
  // (hàng đã nằm trong tồn SAP, không cộng 2 lần) với tem cũ đủ số; không tem nào đủ → báo quét ở app để chọn "Cây mới".
  if (body.tuDong && !body.cayMoi) {
    const x = (await khoTemCuChoThay(env, [tem.id])).get(tem.id);
    if (x) {
      // Số web gửi theo đơn vị nhập (FT2, còn lại là mét — ô Yard đã đổi ra mét); tem cũ nhận theo đơn vị của nó → đổi số cho
      // đúng loại đơn vị (mét ↔ yard), khác loại thì không tự thay.
      const ft2 = khoLaFt2(tem.dvt);
      const doi = (o) =>
        ft2
          ? khoLaFt2(o.dvt) ? qty : null
          : khoLaMet(o.dvt) ? qty : khoLaYard(o.dvt) ? khoNum(qty / 0.9144) : String(o.dvt).toUpperCase() === String(tem.dvt || "").toUpperCase() ? qty : null;
      const c = x.cu.find((o) => doi(o) != null && o.ton >= doi(o) - 0.0005);
      if (!c) {
        const lon = x.cu.reduce((a, o) => (o.ton > a.ton ? o : a), x.cu[0]);
        return {
          ok: false,
          status: 409,
          canChon: true,
          error: `Mã này còn tồn đầu kỳ ${khoSoLe(lon.ton)} ${lon.dvt} (tem cũ ${lon.id}), ít hơn số thực tế ${khoSoLe(qty)} ${ft2 ? "FT2" : "M"} (hoặc khác đơn vị). Quét tem ${tem.id} ở app (Nhập kho, từng tem) để chọn "Tem mới thay tem cũ" hoặc "Cây mới".`,
        };
      }
      const r = await khoThayTemCu(env, user, empName, tem, c.id, doi(c), ghiChu);
      return r || baoXung();
    }
  }
  if (!body.cayMoi) {
    const chan = await khoChanNhapThieuChon(env, tem.id);
    if (chan) return { ok: false, status: 409, error: chan, canChon: true };
  }
  const updated = await env.DB.prepare(
    "UPDATE kho_tem SET nhap_total = ROUND(nhap_total + ?, 3), ton = ROUND(ton + ?, 3), dvt = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND nhap_total = 0 RETURNING *"
  ).bind(qty, qty, body.dvt || khoDvtNhap(tem.dvt), tem.id).first();
  if (!updated) return baoXung();
  await env.DB.prepare(
    "INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, emp_code, emp_name) VALUES (?, ?, 'NHAP', ?, ?, ?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), tem.id, qty, khoNum(updated.ton), updated.vi_tri || null, ghiChu, user.empCode, empName).run();
  let khacSo = null;
  if (curSo != null && !bang(curSo, qty)) {
    const info = await khoNhapInfo(env, updated);
    khacSo = { so: curSo, ten: (info.nguon && info.nguon.ten) || "", maNv: (info.nguon && info.nguon.maNv) || "" };
  }
  return { ok: true, tem: updated, sua: false, khacSo };
}
// Khung nhập số trên app (1 tem): lõi khoNhapMot + thông báo như cũ (nhập → người in tem + quản trị, khác số có sẵn thì ghi
// thêm và báo cả người điền số; sửa số đã nhập → người phụ trách + quản trị + người đã nhập trước đó).
async function khoNhapApp(env, ctx, user, empName, tem, qty, body) {
  // Tem cuối của dòng phiếu nhập (các tem khác đã nhập) mà cả dòng vẫn thiếu so với file → không lưu (2/11/2026).
  if (tem.phieu_nhap_id && qty > 0) {
    const [d, tl] = await Promise.all([
      env.DB.prepare("SELECT ma, sl, dvt, sl_goc, dvt_goc, nhan_thieu_sl FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu = ?").bind(tem.phieu_nhap_id, tem.phieu_nhap_dong).first(),
      env.DB.prepare("SELECT id, nhap_total FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ? AND id <> ?").bind(tem.phieu_nhap_id, tem.phieu_nhap_dong, tem.id).all(),
    ]);
    const khac = tl.results || [];
    if (d && khac.every((t) => Number(t.nhap_total) > 0)) {
      const th = khoThieuDong(d, khac.reduce((n, t) => n + Number(t.nhap_total), 0) + qty);
      if (th) {
        khoNotifyBg(ctx, () => khoZaloChoNhap(env, tem.phieu_nhap_id, tem.phieu_nhap_dong, d.ma, th, empName));
        return mmtbJson({ success: false, error: khoBaoThieu(d.ma, th), thieu: true }, 400);
      }
    }
  }
  const r = await khoNhapMot(env, user, empName, tem, qty, body);
  if (!r.ok) return mmtbJson({ success: false, error: r.error, ...(r.xungDot ? { xungDot: true, info: r.info } : {}) }, r.status);
  if (r.khongDoi) return mmtbJson({ success: true, data: khoTemRow(r.tem), khongDoi: true });
  const t = r.tem;
  if (r.thay) {
    // Thay tem: không phải hàng mới về → không báo "nhập kho" lên nhóm; vẫn cập nhật tình trạng phiếu dán dữ liệu.
    khoPnSauNhap(env, ctx, user, empName, [t]);
    return mmtbJson({ success: true, data: khoTemRow(t), thay: r.thay });
  }
  if (r.sua) {
    khoBaoViec(env, ctx, user, async () => [t.created_by_emp, r.truoc, await khoNhomQuanTri(env)], {
      loai: "nhap",
      tieuDe: `Sửa số đã nhập tem ${t.label_code}`,
      noiDung: `${khoSoLe(r.cu)} → ${khoSoLe(qty)} ${t.dvt || ""}, tem ${t.id}; tồn kho đổi theo (${empName}).`,
      link: "/kho?v=lich-su",
    });
    return mmtbJson({ success: true, data: khoTemRow(t), sua: true });
  }
  let chiTiet = `${khoSoLe(qty)} ${t.dvt || ""}`.trim() + `, tem ${t.id}`;
  let them = [];
  if (r.khacSo) {
    chiTiet += `, khác số đã điền ${khoSoLe(r.khacSo.so)}${r.khacSo.ten ? ` (${r.khacSo.ten})` : ""}`;
    them = [r.khacSo.maNv, t.created_by_emp];
  }
  khoBaoNhap(env, ctx, user, empName, [t], chiTiet, them);
  khoPnSauNhap(env, ctx, user, empName, [t]);
  return mmtbJson({ success: true, data: khoTemRow(t) });
}
// Quay về đầu (26/11/2026, bạn chốt): kho nhập lộn số 1 tem → tem về "chưa nhập" (số đã nhập 0, tồn 0), giữ vị trí kệ; quét / gõ lại là
// nhập như tem mới. Không xoá lượt nhập cũ: ghi thêm 1 lượt số âm, ghi chú "Quay về đầu: …" (báo cáo nhập kho cộng lại ra 0, Lịch sử có
// loại riêng). Ai có quyền nhập kho đều bấm được (app khung nhập số + web In tem → Nhập số thực tế); báo người in tem + người đã nhập +
// quản trị như sửa số. Tem đã xuất / kiểm kê đổi tồn (tồn ≠ số đã nhập) → không cho, chỉ sửa số. Tem mới đã "thay tem cũ" → trả tồn
// về tem cũ, tem cũ bỏ ghi "Thay bằng tem …". body.nhapTotal = số đã nhập màn hình thấy (bên kia vừa đổi → không lưu, trả info mới).
const KHO_QVD = "Quay về đầu";
async function khoQuayVeDau(env, ctx, user, empName, tem, body) {
  const cu = khoNum(tem.nhap_total);
  const dv = tem.dvt || "";
  if (!(cu > 0)) return mmtbJson({ success: false, error: `Tem ${tem.id} chưa nhập kho, không cần quay về đầu`, xungDot: true, info: await khoNhapInfo(env, tem) }, 409);
  if (body.nhapTotal == null || Math.abs(khoNum(body.nhapTotal) - cu) >= 0.0005) {
    return mmtbJson({ success: false, error: `Tem vừa được đổi số: đã nhập ${khoSoLe(cu)} ${dv}`.trim() + ". Xem số mới rồi bấm lại.", xungDot: true, info: await khoNhapInfo(env, tem) }, 409);
  }
  if (Math.abs(khoNum(tem.ton) - cu) >= 0.0005) {
    return mmtbJson(
      { success: false, error: `Tem đã xuất / kiểm kê đổi tồn (đã nhập ${khoSoLe(cu)}, còn ${khoSoLe(khoNum(tem.ton))} ${dv}) nên không quay về đầu được. Chỉ sửa số đã nhập.`.replace(/\s+\)/, ")") },
      400
    );
  }
  let ex = {};
  try {
    ex = JSON.parse(tem.extra_json || "{}") || {};
  } catch {}
  const cuId = ex[KHO_X_NHAN] ? String(ex[KHO_X_NHAN]).trim().toUpperCase() : "";
  const temCu = cuId ? await env.DB.prepare("SELECT * FROM kho_tem WHERE id = ?").bind(cuId).first() : null;
  if (cuId && !temCu) return mmtbJson({ success: false, error: `Không thấy tem cũ ${cuId} để trả tồn về` }, 400);
  if (temCu && !String(temCu.extra_json || "").toUpperCase().includes(tem.id.toUpperCase())) {
    return mmtbJson({ success: false, error: `Tem cũ ${cuId} không còn ghi "Thay bằng tem ${tem.id}" nên không trả tồn về được. Báo quản trị kho kiểm tra.` }, 400);
  }
  const ghiChu = khoGhiNguoi(body.ghiChu, 300);
  const truoc = await env.DB.prepare("SELECT DISTINCT emp_code FROM kho_giao_dich WHERE tem_id = ? AND loai IN ('NHAP', 'THAY') AND emp_code IS NOT NULL").bind(tem.id).all();
  // Tem cũ chỉ nhận lại đúng số đã chuyển sang lúc thay (lượt THAY của tem mới kể từ lần quay về đầu trước); phần sửa số sau đó
  // (lượt NHAP chênh) chỉ bỏ ở tem mới, không cộng vào tem cũ.
  let daChuyen = cu;
  if (cuId) {
    const r = await env.DB.prepare(
      `SELECT ROUND(SUM(so_luong), 3) AS sl FROM kho_giao_dich g WHERE g.tem_id = ? AND g.loai = 'THAY'
         AND g.rowid > COALESCE((SELECT MAX(h.rowid) FROM kho_giao_dich h WHERE h.tem_id = g.tem_id AND h.ghi_chu LIKE '${KHO_QVD}%'), 0)`
    ).bind(tem.id).first();
    if (r && khoNum(r.sl) > 0) daChuyen = khoNum(r.sl);
  }
  if (cuId) delete ex[KHO_X_NHAN];
  const updated = await env.DB.prepare(
    "UPDATE kho_tem SET nhap_total = 0, ton = 0, extra_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND nhap_total = ? AND ABS(ton - nhap_total) < 0.0005 RETURNING *"
  ).bind(cuId ? JSON.stringify(ex) : tem.extra_json, tem.id, tem.nhap_total).first();
  if (!updated) {
    const t = (await env.DB.prepare("SELECT * FROM kho_tem WHERE id = ?").bind(tem.id).first()) || tem;
    return mmtbJson({ success: false, error: "Tem vừa được người khác đổi. Xem số mới rồi bấm lại.", xungDot: true, info: await khoNhapInfo(env, t) }, 409);
  }
  const gc =
    `${KHO_QVD}: bỏ số đã nhập ${khoSoLe(cu)} ${dv}`.trim() + (cuId ? `, trả về tem cũ ${cuId} ${khoSoLe(daChuyen)} ${dv}`.trimEnd() : "") + (ghiChu ? `. ${ghiChu}` : "");
  const gd = (loai, sl, note) =>
    env.DB.prepare("INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, emp_code, emp_name) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)").bind(
      crypto.randomUUID(), tem.id, loai, sl, updated.vi_tri || null, note, user.empCode, empName
    );
  const stmts = [];
  if (!cuId) stmts.push(gd("NHAP", -cu, gc));
  else {
    stmts.push(gd("THAY", -daChuyen, gc));
    const sua = Math.round((cu - daChuyen) * 1000) / 1000;
    if (Math.abs(sua) >= 0.0005) stmts.push(gd("NHAP", -sua, `${KHO_QVD}: bỏ phần sửa số ${sua > 0 ? "+" : ""}${khoSoLe(sua)} ${dv}`.trim() + (ghiChu ? `. ${ghiChu}` : "")));
  }
  if (temCu) {
    let exCu = {};
    try {
      exCu = JSON.parse(temCu.extra_json || "{}") || {};
    } catch {}
    const con = String(exCu[KHO_X_THAY] || "").split(",").map((s) => s.trim()).filter((s) => s && s.toUpperCase() !== tem.id);
    if (con.length) exCu[KHO_X_THAY] = con.join(", ");
    else delete exCu[KHO_X_THAY];
    // Chỉ trả khi tem cũ còn ghi "Thay bằng tem <tem này>" (ghi giao dịch trước, rồi mới bỏ chữ đó + cộng tồn).
    const coThay = `COALESCE(json_extract(extra_json, '$."${KHO_X_THAY}"'), '') LIKE ?`;
    stmts.push(
      env.DB.prepare(
        `INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, emp_code, emp_name)
         SELECT ?, id, 'THAY', ?, ROUND(ton + ?, 3), vi_tri, ?, ?, ? FROM kho_tem WHERE id = ? AND ${coThay}`
      ).bind(crypto.randomUUID(), daChuyen, daChuyen, `${KHO_QVD} tem ${tem.id}: nhận lại ${khoSoLe(daChuyen)} ${dv}`.trim() + (ghiChu ? `. ${ghiChu}` : ""), user.empCode, empName, cuId, `%${tem.id}%`),
      env.DB.prepare(`UPDATE kho_tem SET ton = ROUND(ton + ?, 3), extra_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND ${coThay}`).bind(daChuyen, JSON.stringify(exCu), cuId, `%${tem.id}%`)
    );
  }
  await env.DB.batch(stmts);
  khoBaoViec(env, ctx, user, async () => [updated.created_by_emp, (truoc.results || []).map((r) => r.emp_code), await khoNhomQuanTri(env)], {
    loai: "nhap",
    tieuDe: `Quay về đầu tem ${updated.label_code}`,
    noiDung: `Bỏ số đã nhập ${khoSoLe(cu)} ${dv}, tem ${tem.id} về chưa nhập${cuId ? `, trả tồn về tem cũ ${cuId}` : ""} (${empName}).`,
    link: "/kho?v=lich-su",
  });
  const t = await env.DB.prepare("SELECT t.*, b.file_name AS batch_file FROM kho_tem t LEFT JOIN kho_tem_batches b ON b.id = t.batch_id WHERE t.id = ?").bind(tem.id).first();
  return mmtbJson({ success: true, data: { tem: khoTemRow(t || updated), info: await khoNhapInfo(env, t || updated), traVe: cuId || null } });
}
// Tem ghi nhiều vị trí (26/11/2026, bạn chốt "1 tem chỉ 1 vị trí"): vị trí có dấu phẩy / chấm phẩy (vd "K21, K20" — nạp từ file Tồn đầu
// kỳ). Chỉ cảnh báo, không chặn: danh sách ở Tồn kho → Lịch sử (xuất Excel để chốt), kho quét cất kệ trên app là còn 1 vị trí.
const KHO_NHIEU_VT_SQL = (c) => `(instr(COALESCE(${c}, ''), ',') > 0 OR instr(COALESCE(${c}, ''), char(59)) > 0)`;
const khoNhieuViTri = (v) => /[,;]/.test(String(v || ""));
async function khoTemNhieuViTri(env) {
  const { results } = await env.DB.prepare(
    `SELECT t.id, t.label_code, t.ten_vat_tu, t.vi_tri, t.ton, t.nhap_total, t.dvt, t.created_at, b.file_name,
            (SELECT MAX(g.created_at) FROM kho_giao_dich g WHERE g.tem_id = t.id) AS gd_cuoi
     FROM kho_tem t LEFT JOIN kho_tem_batches b ON b.id = t.batch_id
     WHERE ${KHO_NHIEU_VT_SQL("t.vi_tri")} AND NOT (t.nhap_total > 0 AND t.ton <= 0.0005)
     ORDER BY t.vi_tri, t.label_code, t.id`
  ).all();
  return (results || []).map((r) => ({
    tem: r.id,
    ma: r.label_code || "",
    ten: r.ten_vat_tu || "",
    viTri: r.vi_tri || "",
    cacViTri: String(r.vi_tri || "").split(/[,;]/).map((s) => s.trim()).filter(Boolean),
    ton: khoNum(r.ton),
    dvt: r.dvt || "",
    daNhap: Number(r.nhap_total) > 0,
    nguon: r.file_name || "",
    taoLuc: r.created_at,
    gdCuoi: r.gd_cuoi || null,
  }));
}
// Lưu màn "Nhập theo invoice" (tách ra 13/11/2026 để dùng lại khi tự nhập số đã báo thiếu). body = { items, moi, ghiChu, donVi }
// như POST /phieu-nhap/:id/nhap-app. Trả { ketQua, moi, sua, tao } hoặc { loi }.
async function khoNhapPhieuLuu(env, ctx, user, empName, p, body) {
  const pid = p.id;
  const items = [];
  for (const it of (Array.isArray(body.items) ? body.items : []).slice(0, 500)) {
    const id = String((it && it.temId) || "").trim().toUpperCase();
    if (!KHO_TEM_ID_RE.test(id) || items.some((x) => x.id === id)) continue;
    items.push({ id, qty: khoNum(it.soLuong), thay: it.thay && typeof it.thay === "object" ? it.thay : {}, sua: !!it.sua });
  }
  // Dòng chưa in tem (31/10/2026): body.moi = [{ thuTu, soLuong: [cây 1, cây 2…] }] → tạo tem (1 đợt, đánh dấu chưa in) rồi
  // nhập kho luôn. Dòng vừa có tem ở máy khác thì không tạo, báo xem số mới. (2/11/2026: bỏ số 0 = không có hàng.)
  const moiDong = [];
  for (const it of (Array.isArray(body.moi) ? body.moi : []).slice(0, 200)) {
    const tt = parseInt(it && it.thuTu, 10);
    const sl = (Array.isArray(it && it.soLuong) ? it.soLuong : []).slice(0, 50).map((v) => khoNum(v)).filter((v) => v > 0 && v <= 1e9);
    if (tt > 0 && sl.length && !moiDong.some((x) => x.tt === tt)) moiDong.push({ tt, sl });
  }
  if (!items.length && !moiDong.length) return { loi: "Chưa có tem nào để nhập" };
  // Đơn vị đã chọn theo dòng (7/11/2026): { thứ tự dòng: "M" | "FT2" | "PRS"… } — tem nhập xong mang đơn vị đó.
  const dvDong = new Map(
    Object.entries(body.donVi && typeof body.donVi === "object" ? body.donVi : {})
      .map(([k, v]) => [parseInt(k, 10), khoDvKhoa(khoText(v, 20))])
      .filter(([k, v]) => k > 0 && /^[A-Z0-9%"/+-]{1,12}$/.test(v))
  );
  const pre = await khoTemsByIds(env, items.map((x) => x.id));
  // Không cho nhập thiếu (2/11/2026): dòng có tem / cây trong lần lưu này phải có số cho mọi tem và tổng ≥ số trên file (theo
  // đơn vị file; PCS, KG… không so được thì thôi). Dòng thiếu hoặc còn tem chưa có số: không lưu dòng đó, dòng khác vẫn lưu.
  const dongCham = new Map();
  const dongs = new Set([
    ...items.map((it) => pre.get(it.id)).filter((t) => t && t.phieu_nhap_id === pid).map((t) => Number(t.phieu_nhap_dong)),
    ...moiDong.map((x) => x.tt),
  ]);
  if (dongs.size) {
    const [{ results: dl }, { results: tl }] = await Promise.all([
      env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu IN (SELECT value FROM json_each(?))").bind(pid, JSON.stringify([...dongs])).all(),
      env.DB.prepare("SELECT id, phieu_nhap_dong, nhap_total FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong IN (SELECT value FROM json_each(?))").bind(pid, JSON.stringify([...dongs])).all(),
    ]);
    const qtyMap = new Map(items.map((it) => [it.id, it.qty]));
    for (const d of dl || []) {
      const tt = Number(d.thu_tu);
      const tems = (tl || []).filter((t) => Number(t.phieu_nhap_dong) === tt);
      const m = moiDong.find((x) => x.tt === tt);
      let tong = m && !tems.length ? m.sl.reduce((n, v) => n + v, 0) : 0;
      let chuaSo = 0;
      for (const t of tems) {
        const v = qtyMap.has(t.id) ? qtyMap.get(t.id) : Number(t.nhap_total) > 0 ? Number(t.nhap_total) : 0;
        if (v > 0) tong += v;
        else chuaSo++;
      }
      const th = chuaSo ? null : khoThieuDong(d, tong, dvDong.get(tt));
      if (chuaSo) dongCham.set(tt, `Dòng ${d.ma} còn ${chuaSo} tem chưa có số, chưa lưu dòng này`);
      else if (th) {
        dongCham.set(tt, khoBaoThieu(d.ma, th));
        khoNotifyBg(ctx, () => khoZaloChoNhap(env, pid, tt, d.ma, th, empName));
      }
    }
  }
  const ketQua = [];
  const moi = [];
  const sua = [];
  for (const it of items) {
    const t = pre.get(it.id);
    if (!t || t.phieu_nhap_id !== pid) {
      ketQua.push({ temId: it.id, ok: false, error: "Tem không thuộc chứng từ này" });
      continue;
    }
    if (dongCham.has(Number(t.phieu_nhap_dong))) {
      ketQua.push({ temId: it.id, ok: false, thieu: true, error: dongCham.get(Number(t.phieu_nhap_dong)) });
      continue;
    }
    const r = await khoNhapMot(env, user, empName, t, it.qty, { thay: it.thay, sua: it.sua, ghiChu: body.ghiChu, dvt: dvDong.get(Number(t.phieu_nhap_dong)) });
    if (!r.ok) ketQua.push({ temId: it.id, ok: false, error: r.error, xungDot: !!r.xungDot });
    else if (r.khongDoi) ketQua.push({ temId: it.id, ok: true, khongDoi: true });
    else {
      ketQua.push({ temId: it.id, ok: true, sua: !!r.sua });
      (r.sua ? sua : moi).push(r);
    }
  }
  const tao = [];
  if (moiDong.length) {
    const [{ results: dongs }, { results: daCo }] = await Promise.all([
      env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu IN (SELECT value FROM json_each(?))").bind(pid, JSON.stringify(moiDong.map((x) => x.tt))).all(),
      env.DB.prepare("SELECT DISTINCT phieu_nhap_dong AS dong FROM kho_tem WHERE phieu_nhap_id = ?").bind(pid).all(),
    ]);
    const dMap = new Map((dongs || []).map((d) => [Number(d.thu_tu), d]));
    const coTem = new Set((daCo || []).map((r) => Number(r.dong)));
    const lam = [];
    for (const x of moiDong) {
      const d = dMap.get(x.tt);
      if (!d) ketQua.push({ thuTu: x.tt, ok: false, error: "Dòng không còn trong chứng từ" });
      else if (dongCham.has(x.tt) && !coTem.has(x.tt)) ketQua.push({ thuTu: x.tt, ok: false, thieu: true, error: dongCham.get(x.tt) });
      else if (coTem.has(x.tt)) ketQua.push({ thuTu: x.tt, ok: false, xungDot: true, error: "Dòng vừa được in tem hoặc nhập ở máy khác. Xem số mới rồi gõ lại." });
      else lam.push({ d, sl: x.sl });
    }
    if (lam.length) {
      const batchId = crypto.randomUUID();
      const dan = p.nguon === "DAN";
      const ids = [];
      const stmts = [
        env.DB.prepare("INSERT INTO kho_tem_batches (id, file_name, row_count, label_count, created_by_emp, created_by_name) VALUES (?, ?, ?, ?, ?, ?)").bind(
          batchId,
          khoText(`Phiếu nhập ${p.ma_phieu} — nhập số thực tế, chưa in tem`, 200),
          lam.length,
          lam.reduce((n, x) => n + x.sl.length, 0),
          user.empCode,
          empName
        ),
      ];
      for (const { d, sl } of lam) {
        sl.forEach((v, i) => {
          const r = khoPnTemStmt(env, {
            d, dan, maPhieu: p.ma_phieu, soChungTu: p.so_chung_tu || "", ngay: p.ngay_tem || p.ngay_chung_tu, batchId, copyNo: i + 1,
            soLuong: v, nccTen: p.ncc_ten, nccMa: p.ncc_ma, user, empName, pid,
          });
          stmts.push(r.stmt);
          ids.push({ id: r.id, v, tt: Number(d.thu_tu) });
        });
      }
      stmts.push(env.DB.prepare("UPDATE kho_tem SET chua_in = CURRENT_TIMESTAMP WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids.map((x) => x.id))));
      await env.DB.batch(stmts);
      const vua = await khoTemsByIds(env, ids.map((x) => x.id));
      for (const x of ids) {
        const t = vua.get(x.id);
        const r = t ? await khoNhapMot(env, user, empName, t, x.v, { thay: { soLuong: x.v, nhapTotal: 0 }, ghiChu: body.ghiChu, dvt: dvDong.get(x.tt) }) : null;
        if (!r || !r.ok) ketQua.push({ temId: x.id, thuTu: x.tt, ok: false, error: (r && r.error) || "Chưa nhập được" });
        else {
          ketQua.push({ temId: x.id, thuTu: x.tt, ok: true, tao: true });
          tao.push(r);
        }
      }
    }
  }
  const xong = [...moi, ...sua, ...tao];
  if (xong.length) {
    const khac = moi.filter((r) => r.khacSo);
    const so = p.so_chung_tu || p.ma_phieu;
    khoBaoViec(
      env,
      ctx,
      user,
      async () => [
        xong.map((r) => r.tem.created_by_emp),
        sua.map((r) => r.truoc),
        khac.map((r) => r.khacSo.maNv),
        await khoNhomQuanTri(env),
        tao.length ? await khoNguoiCoQuyen(env, "nhap") : [],
      ],
      {
        loai: "nhap",
        tieuDe: moi.length + tao.length ? `Đã nhập kho ${moi.length + tao.length} tem, invoice ${so}` : `Sửa số đã nhập ${sua.length} tem, invoice ${so}`,
        noiDung:
          [
            `${p.ncc_ten || p.ncc_ma || "NCU"}: ${khoDsMa(xong.map((r) => r.tem.label_code))}`,
            sua.length ? (moi.length + tao.length ? `sửa số đã nhập ${sua.length} tem, tồn kho đổi theo` : "tồn kho đổi theo") : "",
            khac.length ? `${khac.length} tem khác số đã điền` : "",
            tao.length ? `${tao.length} tem chưa in, bên kho in ở web kho` : "",
          ]
            .filter(Boolean)
            .join("; ") + ` (${empName})`,
        link: `/kho?v=lich-su&pn=${pid}`,
      }
    );
    if (moi.length + tao.length) khoPnSauNhap(env, ctx, user, empName, [...moi, ...tao].map((r) => r.tem));
  }
  return { ketQua, moi, sua, tao };
}
// Tự nhập số đã báo thiếu (13/11/2026): dòng kho đã "Báo thiếu lên nhóm" (kho_pn_bao_thieu: số từng tem / cây) mà nay đủ — người tải
// sửa số trên chứng từ, hoặc xác nhận nhận thiếu — thì nhập kho luôn đúng số đã báo, ghi tên người kho đã báo, kho không phải gõ
// lại lần 2. Dòng vẫn thiếu, có tem mới chưa có số, hoặc đã nhập đủ: để nguyên. Gọi sau Sửa chứng từ, sau Xác nhận nhận thiếu và
// ở lượt cron 10 phút (dòng sửa trước khi có tính năng này). nguoiSua: { empCode, ten, viec } người vừa sửa (cron: null).
// Trả các dòng đã tự nhập [{ thuTu, ma, so, dv, nguoi }].
async function khoTuNhapBaoThieu(env, ctx, pid, nguoiSua) {
  const { results: bt } = await env.DB.prepare("SELECT * FROM kho_pn_bao_thieu WHERE phieu_id = ? ORDER BY thu_tu").bind(pid).all();
  if (!(bt || []).length) return [];
  const p = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
  if (!p) return [];
  const daLam = [];
  for (const b of bt) {
    const tt = Number(b.thu_tu);
    const [d, tl] = await Promise.all([
      env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu = ?").bind(pid, tt).first(),
      env.DB.prepare("SELECT * FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ? ORDER BY copy_no").bind(pid, tt).all(),
    ]);
    if (!d || !b.emp) continue;
    let so = {};
    try {
      so = JSON.parse(b.so_json || "{}") || {};
    } catch (e) {}
    const tems = tl.results || [];
    const items = [];
    const moi = [];
    let tong = 0;
    let thieuO = 0;
    if (tems.length) {
      for (const t of tems) {
        if (Number(t.nhap_total) > 0) {
          tong += Number(t.nhap_total);
          continue;
        }
        const v = khoNum(so[t.id]);
        if (!(v > 0)) {
          thieuO++;
          continue;
        }
        tong += v;
        items.push({ temId: t.id, soLuong: v, thay: { soLuong: t.so_luong == null ? null : khoNum(t.so_luong), nhapTotal: 0 }, sua: false });
      }
    } else {
      // Khoá ô của dòng chưa in tem: m:<dòng>:<cây>.
      const tienTo = `m:${tt}:`;
      const cay = Object.entries(so)
        .filter(([k]) => k.startsWith(tienTo) && /^\d+$/.test(k.slice(tienTo.length)))
        .map(([k, v]) => [Number(k.slice(tienTo.length)), khoNum(v)])
        .filter(([, v]) => v > 0)
        .sort((x, y) => x[0] - y[0])
        .map(([, v]) => v);
      if (cay.length) moi.push({ thuTu: tt, soLuong: cay });
      tong = cay.reduce((n, v) => n + v, 0);
    }
    if (thieuO || (!items.length && !moi.length)) continue;
    const dvt = khoDvKhoa(b.dvt);
    const dvChon = /^[A-Z0-9%"/+-]{1,12}$/.test(dvt) ? dvt : undefined;
    if (khoThieuDong(d, tong, dvChon)) continue;
    const nguoi = b.nguoi || b.emp;
    const lyDo = nguoiSua ? `sau khi ${nguoiSua.ten || nguoiSua.empCode} ${nguoiSua.viec || "sửa chứng từ"}` : "chứng từ đã sửa";
    const r = await khoNhapPhieuLuu(env, ctx, { empCode: b.emp }, nguoi, p, {
      items,
      moi,
      ghiChu: `Tự nhập theo số ${nguoi} đã báo thiếu lúc ${khoLuc(b.luc)}, ${lyDo}`,
      donVi: dvChon ? { [tt]: dvChon } : {},
    });
    if (r.loi || !r.ketQua.some((k) => k.ok)) {
      console.warn("[kho] tự nhập báo thiếu", pid, tt, r.loi || JSON.stringify(r.ketQua));
      continue;
    }
    // Số kho gõ theo đơn vị đã chọn: "M" / không chọn = ô Mét (dòng FT2 là ft2), đơn vị khác (PRS, KG…) giữ nguyên.
    const dv = dvChon && dvChon !== "M" ? dvChon : khoLaFt2(d.dvt_goc || d.dvt) ? "FT2" : "M";
    const x = { thuTu: tt, ma: d.ma, so: khoR3(tong), dv, nguoi };
    daLam.push(x);
    khoBaoViec(env, ctx, nguoiSua, () => [b.emp], {
      loai: "nhap",
      tieuDe: `Đã tự nhập ${d.ma} theo số bạn báo thiếu`,
      noiDung: `Chứng từ ${p.so_chung_tu || p.ma_phieu}: ${khoSoLe(x.so)} ${x.dv}`.trim() + `, ${lyDo}. Không cần nhập lại.`,
      link: `/kho?v=nhap&inv=${pid}`,
    });
  }
  return daLam;
}
// Màn "Nhập theo invoice" trên app (31/10/2026): các dòng của chứng từ (STT theo thứ tự dòng) + tem từng dòng: số có sẵn và từ
// đâu, đã nhập bao nhiêu (ai, lúc nào), phần đã xuất. Dòng chưa in tem: tems rỗng. Không có giá.
async function khoNhapTheoPhieu(env, pid) {
  const p = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
  if (!p) return null;
  const moiNhat = (bang, them) =>
    `SELECT * FROM (SELECT x.*, ROW_NUMBER() OVER (PARTITION BY x.tem_id ORDER BY x.created_at DESC, x.rowid DESC) AS rn FROM ${bang} x
       WHERE ${them} AND x.tem_id IN (SELECT id FROM kho_tem WHERE phieu_nhap_id = ?)) WHERE rn = 1`;
  const [d, t, s, g] = await Promise.all([
    env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? ORDER BY thu_tu").bind(pid).all(),
    env.DB.prepare("SELECT * FROM kho_tem WHERE phieu_nhap_id = ? ORDER BY phieu_nhap_dong, copy_no").bind(pid).all(),
    env.DB.prepare(moiNhat("kho_tem_sua", "x.da_nhap = 0")).bind(pid).all(),
    env.DB.prepare(moiNhat("kho_giao_dich", "x.loai = 'NHAP'")).bind(pid).all(),
  ]);
  const suaMap = new Map((s.results || []).map((r) => [r.tem_id, r]));
  const nhapMap = new Map((g.results || []).map((r) => [r.tem_id, r]));
  const theoDong = new Map();
  for (const x of t.results || []) {
    const k = Number(x.phieu_nhap_dong);
    if (!theoDong.has(k)) theoDong.set(k, []);
    theoDong.get(k).push(x);
  }
  const { results: baoR } = await env.DB.prepare("SELECT * FROM kho_pn_bao_thieu WHERE phieu_id = ?").bind(pid).all();
  const baoMap = new Map((baoR || []).map((b) => [Number(b.thu_tu), b]));
  return {
    phieu: { id: p.id, maPhieu: p.ma_phieu, soChungTu: p.so_chung_tu || "", nccMa: p.ncc_ma || "", nccTen: p.ncc_ten || "", ngayChungTu: p.ngay_chung_tu || null },
    dong: (d.results || []).map((r) => {
      const tems = theoDong.get(Number(r.thu_tu)) || [];
      return {
        thuTu: Number(r.thu_tu),
        ma: r.ma,
        ten: r.ten || r.ten_ct || "",
        mau: (tems[0] && tems[0].mau) || (r.color || r.code_color ? khoMauText(r.color, r.code_color) : r.mau) || "",
        sl: r.sl == null ? null : khoNum(r.sl),
        dvt: r.dvt || (tems[0] && tems[0].dvt) || "",
        // Số + đơn vị đúng như file (vd 100 YD) — cột "SL trên file" và thiếu / thừa tính theo đơn vị này (2/11/2026).
        slGoc: r.sl_goc == null ? null : khoNum(r.sl_goc),
        dvtGoc: r.dvt_goc || "",
        // Đã xác nhận nhận thiếu (9/11/2026): thiếu / đủ so với số nhận.
        nhanThieu: khoNhanThieuRow(r),
        // Đã báo thiếu lên nhóm (9/11/2026): số kho đếm từng ô (điền sẵn), đơn vị đã chọn, người + lúc báo.
        baoThieu: (() => {
          const b = baoMap.get(Number(r.thu_tu));
          if (!b) return null;
          let so = {};
          try {
            so = JSON.parse(b.so_json || "{}");
          } catch (e) {}
          return { so, dvt: b.dvt || "", by: b.nguoi || "", luc: b.luc, thieu: b.thieu == null ? null : Number(b.thieu), dv: b.dv || "" };
        })(),
        // Dòng chưa in tem: số ô "Cây 1, Cây 2…" để gõ số thực tế (31/10/2026).
        soTemDuKien: Math.min(50, Math.max(1, Number(r.so_tem || 1))),
        tems: tems.map((x) => {
          const daNhap = Number(x.nhap_total) > 0;
          const nh = nhapMap.get(x.id);
          return {
            id: x.id,
            copyNo: Number(x.copy_no),
            soLuong: x.so_luong == null ? null : khoNum(x.so_luong),
            nhapTotal: khoNum(x.nhap_total),
            toiThieu: daNhap ? Math.max(0, khoNum(x.nhap_total - x.ton)) : 0,
            dvt: x.dvt || "",
            chuaIn: !!x.chua_in,
            nguon: khoNguonSo(x, suaMap.get(x.id), p),
            daNhap: daNhap ? { soLuong: khoNum(x.nhap_total), ten: (nh && nh.emp_name) || "", luc: nh ? nh.created_at : null } : null,
          };
        }),
      };
    }),
  };
}
// Sau 1 lần lưu nhập kho: tem thuộc phiếu nhập → dòng vừa nhập đủ tem mà lệch chứng từ thì báo người tải + nhóm quản trị;
// phiếu vừa nhập đủ mọi tem thì báo người tải (1 lần, đánh dấu du_at). Không báo cho chính người nhập.
function khoPnSauNhap(env, ctx, user, empName, tems) {
  const theoPhieu = new Map();
  for (const t of tems || []) {
    if (!t || !t.phieu_nhap_id) continue;
    const s = theoPhieu.get(t.phieu_nhap_id) || new Set();
    s.add(Number(t.phieu_nhap_dong));
    theoPhieu.set(t.phieu_nhap_id, s);
  }
  if (!theoPhieu.size) return;
  const tru = user && user.empCode;
  const gui = async (ds, msg) => khoNotify(env, ds.flat(2).filter((e) => e && e !== tru), msg);
  return khoNotifyBg(ctx, async () => {
    for (const [id, dongVua] of theoPhieu) {
      const p = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id = ?").bind(id).first();
      if (!p) continue;
      const dong = (await khoPnDong(env, [id], false)).get(id);
      const ct = p.so_chung_tu ? `${p.ncc_ten || p.ncc_ma || "NCU"}, chứng từ ${p.so_chung_tu}` : `dán tay${p.ncc_ten ? `, ${p.ncc_ten}` : ""}`;
      const lech = dong.filter((d) => dongVua.has(d.thuTu) && khoPnLech(d));
      if (lech.length) {
        await gui([p.created_by_emp, await khoNhomQuanTri(env)], {
          loai: "phieu-nhap",
          tieuDe: `Phiếu nhập ${p.ma_phieu}: ${lech.length} dòng lệch chứng từ`,
          noiDung: `${ct}. ${lech
            .slice(0, 3)
            .map((d) => `${d.ma} ${d.lech > 0 ? "dư" : "thiếu"} ${khoSoLe(Math.abs(d.lech))} ${d.dvt}`.trim())
            .join("; ")}${lech.length > 3 ? "; …" : ""} (${empName})`,
          link: `/kho?v=lich-su&pn=${id}`,
        });
      }
      if (dong.length && dong.every((d) => d.soTem > 0 && d.soTemNhap >= d.soTem)) {
        const r = await env.DB.prepare("UPDATE kho_phieu_nhap SET du_at = CURRENT_TIMESTAMP WHERE id = ? AND du_at IS NULL").bind(id).run();
        if (r.meta && r.meta.changes) {
          const soLech = dong.filter(khoPnLech).length;
          await gui([p.created_by_emp], {
            loai: "phieu-nhap",
            tieuDe: `Phiếu nhập ${p.ma_phieu} đã nhập đủ`,
            noiDung: `${ct}: ${dong.reduce((n, d) => n + d.soTem, 0)} tem${soLech ? `, ${soLech} dòng lệch chứng từ` : ", khớp chứng từ"} (${empName}).`,
            link: `/kho?v=lich-su&pn=${id}`,
          });
        }
      }
    }
  });
}

const khoKkDongNap = (r) =>
  r.status === "DONE" && String(r.finished_at || "") === KHO_KK_DONG_NAP && !Number(r.found_count || 0) && !Number(r.missing_count || 0) && !Number(r.extra_count || 0);
function khoPhienRow(r) {
  return {
    dongNap: khoKkDongNap(r),
    id: r.id,
    viTri: r.vi_tri,
    status: r.status,
    expectedCount: Number(r.expected_count || 0),
    foundCount: Number(r.found_count || 0),
    missingCount: Number(r.missing_count || 0),
    extraCount: Number(r.extra_count || 0),
    empName: r.emp_name || r.emp_code || "",
    createdAt: r.created_at,
    finishedAt: r.finished_at || null,
  };
}
// Tổng tem ở tab Kiểm kê (27/11/2026): tem đang còn hàng (đã nhập, tồn > 0) — có vị trí theo kệ → tầng/ô (số tem, số mã SAP,
// phiên kiểm kê gần nhất phủ vị trí đó), tem ghi nhiều vị trí gom 1 dòng riêng, tem chưa có vị trí. Tem chưa quét nhập / về 0 không tính.
// Tem tạm nạp tồn SAP (không có cây thật) không đếm / không liệt kê ở đây (27/11/2026).
const KHO_TEM_CON_HANG = (a) => `${a}.nhap_total > 0 AND ${a}.ton > 0.0005 AND NOT ${KHO_TEM_TAM_SQL(a)}`;
async function khoTongTemKiemKe(env) {
  const [{ results: rows }, { results: phiens }, { results: tams }] = await Promise.all([
    env.DB.prepare(`SELECT TRIM(COALESCE(t.vi_tri, '')) AS vt, t.label_code AS ma, COUNT(*) AS n FROM kho_tem t WHERE ${KHO_TEM_CON_HANG("t")} GROUP BY 1, 2`).all(),
    env.DB.prepare(
      `SELECT p.*, (SELECT COUNT(DISTINCT g.tem_id) FROM kho_giao_dich g WHERE g.phien_id = p.id AND g.loai = 'KIEMKE') AS da_quet
       FROM kho_kiemke_phien p ORDER BY p.created_at DESC LIMIT 300`
    ).all(),
    // 28/11/2026: mã còn tồn chỉ nằm ở tem tạm nạp tồn SAP (chưa có tem thật / cây chưa dán tem) — đếm vào ô mã "Chưa có vị trí".
    env.DB.prepare(`SELECT DISTINCT t.label_code AS ma FROM kho_tem t WHERE t.nhap_total > 0 AND t.ton > 0.0005 AND ${KHO_TEM_TAM_SQL("t")}`).all(),
  ]);
  const kkRow = (p) => ({ ...khoPhienRow(p), daQuet: Number(p.da_quet || 0) });
  const ps = (phiens || []).map((p) => ({ p, vt: khoViTriName(p.vi_tri) }));
  // Phiên mới nhất phủ vị trí (phiên mở ở kệ "K7" phủ "K7 T3 Ô1"; phiên ở "K7 T3" chỉ phủ tầng 3).
  const kkCua = (viTri) => {
    const f = ps.find((x) => !khoKkDongNap(x.p) && khoThuocKe(viTri, x.vt));
    return f ? kkRow(f.p) : null;
  };
  const kes = new Map();
  const nhieu = { soTem: 0, ma: new Set(), viTris: new Map() };
  let tong = 0;
  let chua = 0;
  const maChua = new Set();
  const maThat = new Set();
  const maCoVt = new Set();
  for (const r of rows || []) {
    const n = Number(r.n || 0);
    tong += n;
    maThat.add(r.ma);
    if (r.vt) maCoVt.add(r.ma);
    if (!r.vt) {
      chua += n;
      maChua.add(r.ma);
      continue;
    }
    const vt = khoViTriName(r.vt);
    let g;
    if (khoNhieuViTri(vt)) {
      nhieu.soTem += n;
      nhieu.ma.add(r.ma);
      g = nhieu.viTris;
    } else {
      const ke = khoKeChinh(vt);
      if (!kes.has(ke)) kes.set(ke, { ke, soTem: 0, ma: new Set(), viTris: new Map() });
      const k = kes.get(ke);
      k.soTem += n;
      k.ma.add(r.ma);
      g = k.viTris;
    }
    if (!g.has(vt)) g.set(vt, { viTri: vt, soTem: 0, ma: new Set() });
    g.get(vt).soTem += n;
    g.get(vt).ma.add(r.ma);
  }
  const xepVt = (a, b) => a.localeCompare(b, "vi", { numeric: true });
  const vtList = (m) =>
    [...m.values()].sort((a, b) => xepVt(a.viTri, b.viTri)).map((v) => ({ viTri: v.viTri, soTem: v.soTem, soMa: v.ma.size, kiemKe: kkCua(v.viTri) }));
  const keList = [...kes.values()]
    .sort((a, b) => xepVt(a.ke, b.ke))
    .map((k) => ({ ke: k.ke, soTem: k.soTem, soMa: k.ma.size, kiemKe: kkCua(k.ke), viTris: vtList(k.viTris) }));
  const chiSap = (tams || []).map((r) => r.ma).filter((m) => !maThat.has(m));
  const tongMa = maThat.size + chiSap.length;
  return {
    tong,
    coViTri: tong - chua,
    chuaViTri: chua,
    soMaChuaViTri: maChua.size,
    // Đếm theo mã SAP (28/11/2026): có vị trí = mã có ≥ 1 tem đang tồn ghi vị trí; chưa có vị trí = còn lại (gồm mã chỉ có tồn SAP).
    tongMa,
    coViTriMa: maCoVt.size,
    chuaViTriMa: tongMa - maCoVt.size,
    chiSapMa: chiSap.length,
    kes: keList,
    nhieuViTri: nhieu.soTem ? { soTem: nhieu.soTem, soMa: nhieu.ma.size, viTris: vtList(nhieu.viTris) } : null,
    luc: new Date().toISOString(),
  };
}
// Danh sách tem còn hàng để xuất Excel: loai "chua" = chưa có vị trí, "co" = đã có vị trí (xếp theo vị trí).
// Kèm nguồn (file in tem / phiếu nhập), vị trí của mã trong danh mục tồn kho (gợi ý), người + lúc nhập gần nhất.
async function khoTemKiemKeXuat(env, loai) {
  const coVt = loai === "co";
  const { results } = await env.DB.prepare(
    `SELECT t.id, t.label_code, t.ten_vat_tu, t.ton, t.dvt, t.vi_tri, b.file_name, p.ma_phieu, p.so_chung_tu,
            (SELECT GROUP_CONCAT(DISTINCT k.vi_tri) FROM kho_ton_kho k WHERE k.ma = t.label_code AND TRIM(COALESCE(k.vi_tri, '')) <> '') AS vt_ton_kho,
            (SELECT COALESCE(g.emp_name, g.emp_code, '') || char(9) || g.created_at FROM kho_giao_dich g
              WHERE g.tem_id = t.id AND g.loai IN ('NHAP', 'THAY') AND ${khoKhongDc("g.")} ORDER BY g.created_at DESC, g.rowid DESC LIMIT 1) AS nhap_cuoi
     FROM kho_tem t LEFT JOIN kho_tem_batches b ON b.id = t.batch_id LEFT JOIN kho_phieu_nhap p ON p.id = t.phieu_nhap_id
     WHERE ${KHO_TEM_CON_HANG("t")} AND TRIM(COALESCE(t.vi_tri, '')) ${coVt ? "<>" : "="} ''
     ORDER BY ${coVt ? "t.vi_tri, " : ""}t.label_code, t.id`
  ).all();
  return (results || []).map((r) => {
    const [ten, luc] = String(r.nhap_cuoi || "").split("\t");
    return {
      tem: r.id,
      ma: r.label_code || "",
      ten: r.ten_vat_tu || "",
      ton: khoNum(r.ton),
      dvt: r.dvt || "",
      viTri: r.vi_tri || "",
      ke: r.vi_tri ? (khoNhieuViTri(r.vi_tri) ? "Nhiều vị trí" : khoKeChinh(r.vi_tri)) : "",
      nguon: r.ma_phieu ? `${r.ma_phieu}${r.so_chung_tu ? ` (${r.so_chung_tu})` : ""}` : r.file_name || "",
      viTriTonKho: r.vt_ton_kho ? String(r.vt_ton_kho).split(",").map((x) => x.trim()).filter(Boolean).join(", ") : "",
      nguoiNhap: ten || "",
      lucNhap: luc || null,
    };
  });
}
async function khoGetPhienDetail(env, phien) {
  const expected = JSON.parse(phien.expected_json || "[]");
  const scans = await env.DB.prepare(
    `SELECT g.tem_id, g.created_at, g.emp_name, t.* FROM kho_giao_dich g LEFT JOIN kho_tem t ON t.id = g.tem_id
     WHERE g.phien_id = ? AND g.loai = 'KIEMKE' ORDER BY g.created_at DESC`
  ).bind(phien.id).all();
  const scannedIds = new Set((scans.results || []).map((r) => r.tem_id));
  let missing = [];
  const missingIds = expected.filter((id) => !scannedIds.has(id));
  for (let i = 0; i < missingIds.length; i += 90) {
    const part = missingIds.slice(i, i + 90);
    const rows = await env.DB.prepare(`SELECT * FROM kho_tem WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part).all();
    missing = missing.concat((rows.results || []).map(khoTemRow));
  }
  const expectedSet = new Set(expected);
  return {
    ...khoPhienRow(phien),
    scanned: (scans.results || []).map((r) => ({
      ...(r.id ? khoTemRow(r) : { id: r.tem_id }),
      scannedAt: r.created_at,
      inExpected: expectedSet.has(r.tem_id),
    })),
    missing,
  };
}

// ---- Đánh giá nhà cung ứng (19/11/2026) ----
// Đúng hạn: mỗi SO × mã × NCU có ETA trong file VTM (kho_ncc_eta, ETA đầu tiên = ngày cam kết) so với ngày kho nhập tem đầu tiên của
// mã đó, cùng NCU (tem cùng mã NCU, hoặc tem của chứng từ chưa ghi NCU), tính từ ETD trở đi. Về ≤ ETA = đúng hạn; về sau = trễ
// (số ngày); chưa về mà quá ETA = quá hạn (tính như trễ); file VTM ghi OK mà kho chưa nhập = không chấm.
// Đúng số lượng: dòng chứng từ đã nhập đủ các tem — tổng thực nhập so với số trên file (lệch dưới 0,5 % hoặc 0,01 = đủ); dòng đã
// xác nhận nhận thiếu = thiếu. Chất lượng: dòng đã nhập kho, mặc định Đạt, Không đạt khi có dòng kho_ncc_cl.
// ngay: số ngày gần nhất (0 = tất cả) — theo ETA cam kết / ngày về (đúng hạn), ngày tải chứng từ (số lượng, chất lượng). Danh sách
// Dự kiến về (hôm nay / 7 ngày tới / quá ETA) không theo kỳ.
const khoNgayVn = (utc) => {
  const t = Date.parse(`${String(utc || "").replace(" ", "T").replace(/Z?$/, "Z")}`);
  return Number.isFinite(t) ? new Date(t + 7 * 3600e3).toISOString().slice(0, 10) : null;
};
// bp (19/11/2026): KD | CN — chỉ lọc phần theo SO (đúng hạn, dự kiến về); số lượng / chất lượng theo chứng từ, không có SO.
async function khoDanhGiaNcc(env, ngay, bp = "") {
  const homNay = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const congNgay = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
  const soNgay = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400e3);
  const tu = ngay > 0 ? congNgay(homNay, -ngay) : "2000-01-01";
  const [{ results: etas }, { results: dongs }] = await Promise.all([
    env.DB.prepare(
      `SELECT e.*, (SELECT MIN(g.created_at) FROM kho_tem t JOIN kho_giao_dich g ON g.tem_id = t.id AND g.loai = 'NHAP' AND g.so_luong > 0 AND ${khoKhongDc("g.")}
          WHERE t.label_code = e.ma AND (e.ncc_ma = '' OR t.ncc_ma = e.ncc_ma OR (COALESCE(t.ncc_ma, '') = '' AND t.phieu_nhap_id IS NOT NULL))
            AND g.created_at >= CASE WHEN e.etd GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' THEN substr(e.etd, 1, 10) ELSE date(e.lan_dau_at, '-60 days') END) AS ve_at
       FROM kho_ncc_eta e`
    ).all(),
    env.DB.prepare(
      `SELECT p.id AS pid, p.ma_phieu, p.so_chung_tu, p.nguon, p.created_at AS pn_at, COALESCE(NULLIF(d.ncc_ma, ''), p.ncc_ma) AS ncc_ma,
              COALESCE(NULLIF(d.ncc_ten, ''), p.ncc_ten) AS ncc_ten, d.thu_tu, d.ma, d.ten, d.sl, d.dvt, d.nhan_thieu_sl, d.nhan_thieu_ghi_chu,
              cl.ket_qua, cl.ghi_chu AS cl_ghi_chu, cl.nguoi AS cl_nguoi, cl.luc AS cl_luc, bt.thieu AS bt_thieu, bt.dv AS bt_dv, bt.ghi_chu AS bt_ghi_chu,
              COUNT(t.id) AS so_tem, SUM(CASE WHEN t.nhap_total > 0 THEN 1 ELSE 0 END) AS so_nhap, ROUND(SUM(t.nhap_total), 3) AS thuc
       FROM kho_phieu_nhap p JOIN kho_phieu_nhap_dong d ON d.phieu_id = p.id
       LEFT JOIN kho_tem t ON t.phieu_nhap_id = p.id AND t.phieu_nhap_dong = d.thu_tu
       LEFT JOIN kho_ncc_cl cl ON cl.phieu_id = p.id AND cl.thu_tu = d.thu_tu
       LEFT JOIN kho_pn_bao_thieu bt ON bt.phieu_id = p.id AND bt.thu_tu = d.thu_tu
       WHERE date(p.created_at, '+7 hours') >= ? GROUP BY p.id, d.thu_tu`
    ).bind(tu).all(),
  ]);
  const ncc = new Map();
  const lay = (ma, ten) => {
    const k = khoNccKhoa(ma, ten);
    let x = ncc.get(k);
    if (!x) {
      x = { khoa: k, ma: khoNccMa(ma) || "", ten: String(ten || "").toUpperCase(), dungHan: 0, tre: 0, quaHan: 0, cho: 0, okChuaNhap: 0, treNgay: 0, doiEta: 0, du: 0, thieu: 0, choNhap: 0, dat: 0, khongDat: 0, chungTu: new Set() };
      ncc.set(k, x);
    }
    if (!x.ten && ten) x.ten = String(ten).toUpperCase();
    return x;
  };
  const treDs = [];
  const duKien = [];
  for (const e of etas || []) {
    if (bp && khoBoPhanSo(e.so) !== bp) continue;
    const ve = e.ve_at ? khoNgayVn(e.ve_at) : null;
    const dong = { khoa: khoNccKhoa(e.ncc_ma, e.ncc_ten), so: e.so, ma: e.ma, moTa: e.mo_ta || "", mau: e.mau || "", sl: e.sl == null ? null : khoNum(e.sl), dvt: e.dvt || "", etaDau: e.eta_dau, etaCuoi: e.eta_cuoi, soLanDoi: Number(e.so_lan_doi || 0), nccTen: String(e.ncc_ten || "").toUpperCase() };
    if (!ve && !e.ok_at) {
      const nhom = e.eta_cuoi < homNay ? "quaHan" : e.eta_cuoi === homNay ? "homNay" : e.eta_cuoi <= congNgay(homNay, 7) ? "tuan" : null;
      if (nhom) duKien.push({ ...dong, nhom, treNgay: nhom === "quaHan" ? soNgay(e.eta_cuoi, homNay) : 0 });
    }
    if (!(e.eta_dau >= tu || (ve && ve >= tu))) continue;
    const x = lay(e.ncc_ma, e.ncc_ten);
    x.doiEta += dong.soLanDoi;
    if (ve) {
      const tre = soNgay(e.eta_dau, ve);
      if (tre <= 0) x.dungHan++;
      else {
        x.tre++;
        x.treNgay += tre;
        treDs.push({ ...dong, ve, treNgay: tre, loai: "tre" });
      }
    } else if (e.ok_at) x.okChuaNhap++;
    else if (e.eta_dau < homNay) {
      x.quaHan++;
      treDs.push({ ...dong, ve: null, treNgay: soNgay(e.eta_dau, homNay), loai: "quaHan" });
    } else x.cho++;
  }
  const thieuDs = [];
  const clDs = [];
  for (const d of dongs || []) {
    const x = lay(d.ncc_ma, d.ncc_ten);
    x.chungTu.add(d.pid);
    const soTem = Number(d.so_tem || 0);
    const soNhap = Number(d.so_nhap || 0);
    const goc = { khoa: x.khoa, pid: d.pid, maPhieu: d.ma_phieu, soChungTu: d.so_chung_tu || "", ngay: khoNgayVn(d.pn_at), thuTu: Number(d.thu_tu), ma: d.ma, ten: d.ten || "", dvt: d.dvt || "" };
    if (soNhap > 0) {
      if (d.ket_qua === "KHONG_DAT") {
        x.khongDat++;
        clDs.push({ ...goc, ghiChu: d.cl_ghi_chu || "", nguoi: d.cl_nguoi || "", luc: d.cl_luc || null });
      } else x.dat++;
    }
    // Số lượng chỉ chấm chứng từ tải từ file invoice (phiếu "Dán dữ liệu" thường là hàng tồn cũ, không có số NCU giao).
    if (d.nguon === "DAN") continue;
    // Kho đã báo thiếu (chưa lưu được vì thiếu so với file) cũng là thiếu.
    const baoThieu = d.bt_thieu != null && Number(d.bt_thieu) > 0.005 ? { thieu: khoNum(d.bt_thieu), dv: d.bt_dv || "", ghiChu: d.bt_ghi_chu || "" } : null;
    const nhanThieu = d.nhan_thieu_sl != null ? { sl: Number(d.nhan_thieu_sl), ghiChu: d.nhan_thieu_ghi_chu || "" } : null;
    if ((!soTem || soNhap < soTem || d.sl == null) && !baoThieu && !nhanThieu) {
      x.choNhap++;
      continue;
    }
    const sl = d.sl == null ? null : Number(d.sl);
    const thuc = khoNum(d.thuc);
    if (nhanThieu || baoThieu || (sl != null && thuc < sl - Math.max(0.01, sl * 0.005))) {
      x.thieu++;
      thieuDs.push({ ...goc, sl: sl == null ? null : khoNum(sl), thuc, nhanThieu, baoThieu });
    } else x.du++;
  }
  const tl = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  const ds = [...ncc.values()].map((x) => {
    const han = tl(x.dungHan, x.dungHan + x.tre + x.quaHan);
    const sl = tl(x.du, x.du + x.thieu);
    const cl = tl(x.dat, x.dat + x.khongDat);
    const co = [han, sl, cl].filter((v) => v != null);
    return {
      khoa: x.khoa, ma: x.ma, ten: x.ten, soChungTu: x.chungTu.size,
      han: { dung: x.dungHan, tre: x.tre, quaHan: x.quaHan, cho: x.cho, okChuaNhap: x.okChuaNhap, treTb: x.tre ? Math.round((x.treNgay / x.tre) * 10) / 10 : 0, doiEta: x.doiEta, tyLe: han },
      soLuong: { du: x.du, thieu: x.thieu, cho: x.choNhap, tyLe: sl },
      chatLuong: { dat: x.dat, khongDat: x.khongDat, tyLe: cl },
      diem: co.length ? Math.round((co.reduce((a, b) => a + b, 0) / co.length) * 10) / 10 : null,
    };
  });
  ds.sort((a, b) => (a.diem == null) - (b.diem == null) || (a.diem ?? 0) - (b.diem ?? 0) || a.ten.localeCompare(b.ten));
  treDs.sort((a, b) => b.treNgay - a.treNgay);
  duKien.sort((a, b) => a.etaCuoi.localeCompare(b.etaCuoi) || a.nccTen.localeCompare(b.nccTen) || a.ma.localeCompare(b.ma));
  return { tu: ngay > 0 ? tu : null, homNay, ncc: ds, tre: treDs.slice(0, 1500), thieu: thieuDs.slice(0, 1500), chatLuong: clDs.slice(0, 1500), duKien: duKien.slice(0, 2000) };
}
// Phòng 3D: sơ đồ kệ + số hàng từng ô (dùng cho web kho và link xem công khai /phong-3d).
async function khoSoDo3D(env) {
  const [{ results: kes }, dung, { results: tems }, { results: dongs }, cfg, cfgDo, cfgTuong] = await Promise.all([
    env.DB.prepare(`${KHO_VI_TRI_COUNT_SQL} GROUP BY v.id ORDER BY v.ten`).all(),
    khoTangODung(env),
    env.DB.prepare("SELECT vi_tri, COUNT(*) AS n FROM kho_tem WHERE ton > 0 AND COALESCE(vi_tri, '') != '' GROUP BY vi_tri").all(),
    env.DB.prepare("SELECT COALESCE(NULLIF(vi_tri, ''), ke) AS vi_tri, COUNT(*) AS n FROM kho_ton_kho WHERE COALESCE(NULLIF(vi_tri, ''), ke) IS NOT NULL GROUP BY 1").all(),
    env.DB.prepare("SELECT gia_tri FROM kho_cai_dat WHERE khoa = 'so_do_3d_v2'").first(),
    env.DB.prepare("SELECT gia_tri FROM kho_cai_dat WHERE khoa = 'phong3d_do_vat'").first(),
    env.DB.prepare("SELECT gia_tri FROM kho_cai_dat WHERE khoa = 'phong3d_tuong'").first(),
  ]);
  // Tường phòng dời ra / vào so với khung tự tính (20/11/2026): { trai, phai, sau, truoc } mét, dương = dời ra ngoài; lvTrai / lvPhai / lvSau
  // = phòng làm việc phía trước (coLV false = tắt); keSan / vpSan / lvSan / vachSan = đồ dựng sẵn đã lưu thành đồ vật.
  let tuong = null;
  try {
    const t = JSON.parse((cfgTuong && cfgTuong.gia_tri) || "null");
    if (t && typeof t === "object") tuong = { coLV: t.coLV !== false, cuaLV: t.cuaLV !== false, keSan: !!t.keSan, vpSan: !!t.vpSan, lvSan: !!t.lvSan, vachSan: !!t.vachSan };
      for (const k of ["trai", "phai", "sau", "truoc", "lvTrai", "lvPhai", "lvSau", "cuaX", "cuaRong"]) tuong[k] = Number(t[k]) || 0;
  } catch {
    tuong = null;
  }
  // Đồ vật người dùng tự thêm vào phòng (20/11/2026): bàn ghế, người, cửa, vách, kệ thường… — mảng JSON ở kho_cai_dat 'phong3d_do_vat'.
  let doVat = [];
  try {
    doVat = JSON.parse((cfgDo && cfgDo.gia_tri) || "[]");
    if (!Array.isArray(doVat)) doVat = [];
  } catch {
    doVat = [];
  }
  const dem = {};
  const cong = (vt, k, n) => {
    const p = khoTachViTri(vt);
    if (!p.ke) return;
    const key = [p.ke, p.tang ? `T${p.tang}` : "", p.o ? `Ô${p.o}` : ""].filter(Boolean).join(" ");
    const d = dem[key] || (dem[key] = { tem: 0, dong: 0 });
    d[k] += Number(n || 0);
  };
  (tems || []).forEach((r) => cong(r.vi_tri, "tem", r.n));
  (dongs || []).forEach((r) => cong(r.vi_tri, "dong", r.n));
  // Tầng / ô lớn nhất đang dùng (cả tem lẫn danh mục tồn kho) — kệ chưa khai số vẫn vẽ đủ ô.
  const lon = new Map();
  for (const key of Object.keys(dem)) {
    const p = khoTachViTri(key);
    const kk = khoViTriKey(p.ke);
    const m = lon.get(kk) || { tang: 0, o: 0 };
    lon.set(kk, { tang: Math.max(m.tang, p.tang || 0), o: Math.max(m.o, p.o || 0) });
  }
  let soDo = {};
  try {
    soDo = JSON.parse((cfg && cfg.gia_tri) || "{}") || {};
  } catch {
    soDo = {};
  }
  return {
    ke: (kes || []).map((r) => {
      const v = khoViTriRow(r, dung);
      const k = khoViTriKey(r.ten);
      const s = soDo[k] || null;
      const m = lon.get(k) || { tang: 0, o: 0 };
      return {
        id: v.id, ten: v.viTri, key: k, tang: Math.max(v.tangMax, m.tang) || 4, o: Math.max(v.oMax, m.o) || 3, tem: v.trongKho,
        viTri: s ? { x: Number(s.x) || 0, z: Number(s.z) || 0, r: Number(s.r) || 0, ...(s.an ? { an: true } : {}) } : null, // an = ẩn khỏi phòng 3D
      };
    }),
    dem,
    doVat,
    tuong,
  };
}
// Phòng 3D: tìm mã SAP → các chỗ để (tem còn hàng + danh mục tồn kho).
async function khoTim3D(env, q0) {
  const q = String(q0 || "").trim().toUpperCase().replace(/\s+/g, "");
  if (q.length < 3) return [];
  const like = `%${q}%`;
  const [{ results: tems }, { results: dongs }] = await Promise.all([
    env.DB.prepare(
      `SELECT label_code AS ma, MAX(ten_vat_tu) AS ten, dvt, vi_tri, ROUND(SUM(ton), 3) AS sl, COUNT(*) AS so_tem FROM kho_tem
       WHERE label_code LIKE ? AND ton > 0 AND COALESCE(vi_tri, '') != '' GROUP BY label_code, dvt, vi_tri ORDER BY label_code, vi_tri LIMIT 300`
    ).bind(like).all(),
    env.DB.prepare(
      `SELECT ma, ten, dvt, COALESCE(NULLIF(vi_tri, ''), ke) AS vi_tri, so_luong AS sl FROM kho_ton_kho
       WHERE ma LIKE ? AND COALESCE(NULLIF(vi_tri, ''), ke) IS NOT NULL ORDER BY ma, vi_tri LIMIT 300`
    ).bind(like).all(),
  ]);
  const out = [];
  const tach = (vt) => {
    const p = khoTachViTri(vt);
    return { ke: p.ke, tang: p.tang, o: p.o };
  };
  for (const r of tems || []) out.push({ nguon: "tem", ma: r.ma, ten: r.ten || "", dvt: r.dvt || "", sl: khoNum(r.sl), soTem: Number(r.so_tem || 0), viTri: r.vi_tri, ...tach(r.vi_tri) });
  for (const r of dongs || []) out.push({ nguon: "ton-kho", ma: r.ma, ten: r.ten || "", dvt: r.dvt || "", sl: r.sl == null ? null : Number(r.sl), soTem: 0, viTri: r.vi_tri, ...tach(r.vi_tri) });
  return out.filter((x) => x.ke).slice(0, 400);
}

export async function handleKho(request, env, pathname, searchParams, authenticate, signToken, ctx, h = {}) {
  const sub = pathname.slice("/api/kho".length) || "/";
  const method = request.method;
  // App điện thoại /kho gửi kèm header này (khoApi.ts) — chỉ app điện thoại mới phân quyền + PIN.
  const mobile = request.headers.get("X-Kho-App") === "mobile";
  try {
    await khoEnsureTables(env);

    // ---- Trang điện thoại /kho: đăng nhập 1 lần, nhớ tới khi Đăng xuất (giống /5s, cookie kho_token 1 năm) ----
    if (sub === "/mobile/me" && method === "GET") {
      const user = await authenticate();
      if (!user || !user.authenticated) return mmtbJson({ success: false, error: "Chưa đăng nhập" }, 401);
      if (mobile && user.khoKv !== KHO_TOKEN_KV) return mmtbJson({ success: false, error: "Vui lòng đăng nhập lại bằng mã PIN kho" }, 401);
      const quyen = khoQuyenCua(await khoQuyenRow(env, user.empCode), user);
      if (mobile && !quyen) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền dùng Kho vật tư. Liên hệ quản lý kho." }, 403);
      khoGhiQuanTri(env, ctx, user);
      return mmtbJson({
        success: true,
        user: { empCode: user.empCode, name: user.name || user.empCode, department: user.department || "", quyen: quyen || [], admin: !!user.isExecutiveOrAdmin },
      });
    }
    // Đăng nhập app điện thoại: MSNV + PIN kho gửi thẳng lên đây (4/11/2026, chuyển sang vpchuoiskechers — đăng nhập chung của
    // trang này kiểm tra mật khẩu thật nên app không đi qua /api/auth/login nữa).
    // PIN là thứ chặn người lạ. Sai PIN 5 lần liên tiếp → khoá 15 phút.
    if (sub === "/mobile/session" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      // MSNV gõ ở màn đăng nhập quyết định là ai (trình duyệt có thể đang đăng nhập web chung bằng người khác); không gõ thì
      // dùng Bearer của đăng nhập chung.
      const user = String(body.empCode == null ? "" : body.empCode).trim() ? await khoNguoiTheoMsnv(env, body.empCode, h) : await authenticate();
      if (!user || !user.authenticated) return mmtbJson({ success: false, error: "Sai mã nhân viên" }, 401);
      if (!env.JWT_SECRET || !signToken) return mmtbJson({ success: false, error: "Máy chủ chưa cấu hình đăng nhập" }, 500);
      // Đăng nhập chung của site hiện chưa chặn MSNV không có thật / đã nghỉ (nhánh kiểm tra trong verifyServerAuth lỗi im
      // lặng) → app kho tự đối chiếu bảng nhân sự. Lỗi đọc bảng thì bỏ qua bước này, không chặn nhầm cả kho.
      let nv;
      try {
        nv = await khoNvRow(env, user.empCode);
      } catch (e) {
        nv = undefined;
      }
      if (nv === null && !user.isExecutiveOrAdmin) return mmtbJson({ success: false, error: "Sai mã nhân viên" }, 401);
      if (nv && nv.status && nv.status !== "ACTIVE") return mmtbJson({ success: false, error: "Tài khoản đã ngừng hoạt động" }, 401);
      const pin = String(body.pin == null ? "" : body.pin).trim();
      const row = await khoQuyenRow(env, user.empCode);
      const quyen = khoQuyenCua(row, user);
      if (!quyen) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền dùng Kho vật tư. Liên hệ quản lý kho." }, 403);
      const now = new Date();
      if (row && row.khoa_den && row.khoa_den > now.toISOString()) {
        const den = new Date(new Date(row.khoa_den).getTime() + 7 * 3600 * 1000).toISOString().slice(11, 16);
        return mmtbJson({ success: false, error: `Nhập sai PIN quá ${KHO_PIN_SAI_TOI_DA} lần. Thử lại sau ${den}.` }, 423);
      }
      if (!row) return mmtbJson({ success: false, error: "Tài khoản chưa có PIN kho. Nhờ quản lý kho cấp ở Cài đặt." }, 403);
      const ok = (await khoHashPin(pin, row.pin_salt)) === row.pin_hash;
      if (!ok) {
        if (row) {
          const sai = Number(row.pin_sai || 0) + 1;
          const khoa = sai >= KHO_PIN_SAI_TOI_DA ? new Date(now.getTime() + KHO_PIN_KHOA_PHUT * 60000).toISOString() : null;
          await env.DB.prepare("UPDATE kho_quyen SET pin_sai = ?, khoa_den = ? WHERE emp_code = ?").bind(khoa ? 0 : sai, khoa, row.emp_code).run();
          if (khoa) return mmtbJson({ success: false, error: `Nhập sai PIN ${KHO_PIN_SAI_TOI_DA} lần, tạm khoá ${KHO_PIN_KHOA_PHUT} phút.` }, 423);
          return mmtbJson({ success: false, error: `Sai mã PIN. Còn ${KHO_PIN_SAI_TOI_DA - sai} lần thử.` }, 401);
        }
        return mmtbJson({ success: false, error: "Sai mã PIN." }, 401);
      }
      if (row && (row.pin_sai || row.khoa_den)) await env.DB.prepare("UPDATE kho_quyen SET pin_sai = 0, khoa_den = NULL WHERE emp_code = ?").bind(row.emp_code).run();
      const maxAge = 365 * 24 * 3600;
      const token = await signToken({
        empCode: user.empCode,
        roleCode: user.roleCode,
        name: user.name,
        department: user.department,
        scope: "kho",
        kv: KHO_TOKEN_KV,
        exp: Math.floor(Date.now() / 1000) + maxAge,
      });
      const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
      return mmtbJson(
        {
          success: true,
          user: { empCode: user.empCode, name: user.name || user.empCode, department: user.department || "", quyen, admin: !!user.isExecutiveOrAdmin },
        },
        200,
        { "Set-Cookie": `kho_token=${token}; Path=/api/kho; HttpOnly;${secure} SameSite=Lax; Max-Age=${maxAge}` }
      );
    }
    if (sub === "/mobile/logout" && method === "POST") {
      return mmtbJson({ success: true }, 200, { "Set-Cookie": "kho_token=; Path=/api/kho; HttpOnly; SameSite=Lax; Max-Age=0" });
    }

    // ---- Link kho riêng /kho-vat-tu (máy tính phòng khác, 28/10/2026): đăng nhập bằng tài khoản web chung (Bearer) → đổi
    // sang phiên kho_web_token 1 năm (tới khi Đăng xuất). Cookie chỉ gửi tới /api/kho, verifyServerAuth từ chối phiên này ở
    // mọi API khác → người dùng chỉ ở trong kho. Chức năng như web máy tính đăng nhập thường (không phân quyền từng việc).
    if (sub === "/web/session" && method === "POST") {
      const user = await authenticate();
      if (!user || !user.authenticated) return mmtbJson({ success: false, error: "Sai mã nhân viên" }, 401);
      if (!env.JWT_SECRET || !signToken) return mmtbJson({ success: false, error: "Máy chủ chưa cấu hình đăng nhập" }, 500);
      // Giống đăng nhập web chung: mã nào web chung nhận thì link kho cũng nhận (không đòi có trong bảng users như app
      // điện thoại); chỉ chặn tài khoản đã ngừng hoạt động.
      let nv;
      try {
        nv = await khoNvRow(env, user.empCode);
      } catch (e) {
        nv = undefined;
      }
      if (nv && nv.status && nv.status !== "ACTIVE") return mmtbJson({ success: false, error: "Tài khoản đã ngừng hoạt động" }, 401);
      const maxAge = 365 * 24 * 3600;
      const token = await signToken({
        empCode: user.empCode,
        roleCode: user.roleCode,
        name: user.name,
        department: user.department,
        scope: "kho-web",
        exp: Math.floor(Date.now() / 1000) + maxAge,
      });
      const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
      return mmtbJson(
        { success: true, user: { empCode: user.empCode, name: user.name || user.empCode, department: user.department || "" } },
        200,
        { "Set-Cookie": `kho_web_token=${token}; Path=/api/kho; HttpOnly;${secure} SameSite=Lax; Max-Age=${maxAge}` }
      );
    }
    if (sub === "/web/me" && method === "GET") {
      const user = await authenticate();
      if (!user || !user.authenticated) return mmtbJson({ success: false, error: "Chưa đăng nhập" }, 401);
      return mmtbJson({ success: true, user: { empCode: user.empCode, name: user.name || user.empCode, department: user.department || "" } });
    }
    if (sub === "/web/logout" && method === "POST") {
      return mmtbJson({ success: true }, 200, { "Set-Cookie": "kho_web_token=; Path=/api/kho; HttpOnly; SameSite=Lax; Max-Age=0" });
    }
    // ---- Link /chung-tu (31/10/2026): bên tải chứng từ NCU. Đăng nhập bằng tài khoản web chung (MSNV + mật khẩu, ai cũng vào
    // được) → phiên riêng kho_ct_token (scope "kho-web" + muc "chung-tu": API ngoài kho coi như chưa đăng nhập, API kho chỉ mở
    // mục Tải chứng từ + File chuẩn — xem chặn ở dưới). Cookie riêng để dùng song song link kho riêng trên cùng máy.
    if (sub === "/ct/session" && method === "POST") {
      const user = await authenticate();
      if (!user || !user.authenticated) return mmtbJson({ success: false, error: "Sai mã nhân viên" }, 401);
      if (!env.JWT_SECRET || !signToken) return mmtbJson({ success: false, error: "Máy chủ chưa cấu hình đăng nhập" }, 500);
      let nv;
      try {
        nv = await khoNvRow(env, user.empCode);
      } catch (e) {
        nv = undefined;
      }
      if (nv && nv.status && nv.status !== "ACTIVE") return mmtbJson({ success: false, error: "Tài khoản đã ngừng hoạt động" }, 401);
      const maxAge = 365 * 24 * 3600;
      const token = await signToken({
        empCode: user.empCode,
        roleCode: user.roleCode,
        name: user.name,
        department: user.department,
        scope: "kho-web",
        muc: "chung-tu",
        exp: Math.floor(Date.now() / 1000) + maxAge,
      });
      const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
      return mmtbJson(
        { success: true, user: { empCode: user.empCode, name: user.name || user.empCode, department: user.department || "" } },
        200,
        { "Set-Cookie": `kho_ct_token=${token}; Path=/api/kho; HttpOnly;${secure} SameSite=Lax; Max-Age=${maxAge}` }
      );
    }
    if (sub === "/ct/me" && method === "GET") {
      const user = await authenticate();
      if (!user || !user.authenticated || user.khoMuc !== "chung-tu") return mmtbJson({ success: false, error: "Chưa đăng nhập" }, 401);
      return mmtbJson({ success: true, user: { empCode: user.empCode, name: user.name || user.empCode, department: user.department || "" } });
    }
    if (sub === "/ct/logout" && method === "POST") {
      return mmtbJson({ success: true }, 200, { "Set-Cookie": "kho_ct_token=; Path=/api/kho; HttpOnly; SameSite=Lax; Max-Age=0" });
    }
    // ---- Link /duyet-xuat (4/11/2026): người có quyền Duyệt yêu cầu xuất (hoặc nhóm quản trị) — đăng nhập tài khoản web chung →
    // phiên riêng kho_dx_token (scope "kho-web" + muc "duyet-xuat"): API kho chỉ mở mục Duyệt yêu cầu xuất (chặn ở dưới). ----
    if (sub === "/dx/session" && method === "POST") {
      const user = await authenticate();
      if (!user || !user.authenticated) return mmtbJson({ success: false, error: "Sai mã nhân viên" }, 401);
      if (!env.JWT_SECRET || !signToken) return mmtbJson({ success: false, error: "Máy chủ chưa cấu hình đăng nhập" }, 500);
      let nv;
      try {
        nv = await khoNvRow(env, user.empCode);
      } catch (e) {
        nv = undefined;
      }
      if (nv && nv.status && nv.status !== "ACTIVE") return mmtbJson({ success: false, error: "Tài khoản đã ngừng hoạt động" }, 401);
      // 03/12/2026: người được giao xếp thứ tự ưu tiên cũng vào được link (chỉ xếp + xem; duyệt vẫn kiểm quyền Duyệt ở từng API).
      if (!(await khoCoQuyen(env, user, "duyet")) && !khoCoQuyenUuTien(user)) {
        return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Duyệt yêu cầu xuất. Nhờ nhóm quản trị kho cấp ở Cài đặt." }, 403);
      }
      const maxAge = 365 * 24 * 3600;
      const token = await signToken({
        empCode: user.empCode,
        roleCode: user.roleCode,
        name: user.name,
        department: user.department,
        scope: "kho-web",
        muc: "duyet-xuat",
        exp: Math.floor(Date.now() / 1000) + maxAge,
      });
      const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
      return mmtbJson(
        { success: true, user: { empCode: user.empCode, name: user.name || user.empCode, department: user.department || "" } },
        200,
        { "Set-Cookie": `kho_dx_token=${token}; Path=/api/kho; HttpOnly;${secure} SameSite=Lax; Max-Age=${maxAge}` }
      );
    }
    if (sub === "/dx/me" && method === "GET") {
      const user = await authenticate();
      if (!user || !user.authenticated || user.khoMuc !== "duyet-xuat") return mmtbJson({ success: false, error: "Chưa đăng nhập" }, 401);
      return mmtbJson({ success: true, user: { empCode: user.empCode, name: user.name || user.empCode, department: user.department || "" } });
    }
    if (sub === "/dx/logout" && method === "POST") {
      return mmtbJson({ success: true }, 200, { "Set-Cookie": "kho_dx_token=; Path=/api/kho; HttpOnly; SameSite=Lax; Max-Age=0" });
    }

    // ---- Xem 1 tem: CÔNG KHAI (quét QR trên tem bằng camera thường / Zalo) ----
    // 29/10/2026: ai quét cũng thấy ĐỦ như thủ kho — tồn, vị trí, mục Vật tư / Theo dõi / Cùng mã SAP, lịch sử có tên người
    // (trước đây chưa đăng nhập chỉ thấy 5 trường in trên thẻ). Nhập / xuất / chuyển vẫn phải đăng nhập + PIN.
    const temMatch = sub.match(/^\/tem\/([A-Za-z0-9]{8})$/);
    if (temMatch && method === "GET") {
      const id = temMatch[1].toUpperCase();
      const tem = await env.DB.prepare("SELECT * FROM kho_tem WHERE id = ?").bind(id).first();
      if (!tem) return mmtbJson({ success: false, error: `Không tìm thấy tem ${id}` }, 404);
      const [gd, them] = await Promise.all([
        env.DB.prepare("SELECT * FROM kho_giao_dich WHERE tem_id = ? ORDER BY created_at DESC LIMIT 30").bind(id).all(),
        khoTemThem(env, tem),
      ]);
      return mmtbJson({ success: true, data: { ...khoTemRow(tem), history: (gd.results || []).map(khoGiaoDichRow), them } });
    }

    // ---- Xem 1 kệ: CÔNG KHAI (quét QR dán ở kệ bằng camera thường / Zalo, 29/10/2026) ----
    // Đúng những gì trang kệ của thủ kho hiện: kệ (số tem còn hàng / chờ nhập, tầng / ô) + tem đang nằm trên kệ (trừ tem đã
    // hết), cùng thứ tự với danh sách tem đã đăng nhập. Chỉ 1 kệ — danh sách / tìm kiếm cả kho vẫn phải đăng nhập; cất kệ,
    // kiểm kê, sửa / xoá kệ cũng vậy.
    const keXemMatch = sub.match(/^\/vi-tri\/([A-Za-z0-9]{8})\/xem$/);
    if (keXemMatch && method === "GET") {
      const vid = keXemMatch[1].toUpperCase();
      const ke = await env.DB.prepare(`${KHO_VI_TRI_COUNT_SQL} WHERE v.id = ? GROUP BY v.id`).bind(vid).first();
      if (!ke) return mmtbJson({ success: false, error: "Không tìm thấy vị trí kho này. Có thể đã bị xoá." }, 404);
      const [dung, tems, tonKho] = await Promise.all([
        khoTangODung(env, ke.ten),
        env.DB.prepare(
          `SELECT t.*, b.file_name AS batch_file FROM kho_tem t LEFT JOIN kho_tem_batches b ON b.id = t.batch_id
           WHERE ${khoTrongKeSql("t.vi_tri")} AND NOT (t.nhap_total > 0 AND t.ton <= 0)
           ORDER BY b.created_at DESC, b.rowid DESC, t.row_no, t.copy_no LIMIT 1000`
        ).bind(...khoTrongKeBinds(ke.ten)).all(),
        khoTonKhoCuaKe(env, ke.ten),
      ]);
      return mmtbJson({ success: true, data: { ke: khoViTriRow(ke, dung), tems: (tems.results || []).map(khoTemRow), tonKho } });
    }

    // ---- Link xem Phòng 3D (18/11/2026): CÔNG KHAI, không đăng nhập, mã 24 ký tự ngẫu nhiên lưu ở kho_cai_dat 'phong3d_link'
    // (nhóm quản trị tạo / đổi / tắt trong Phòng 3D). Chỉ đọc: sơ đồ kệ + số hàng từng ô, tìm mã SAP. Xem 1 ô dùng /vi-tri/<id>/xem
    // (vốn công khai). Đổi mã hoặc tắt thì link cũ hết dùng được. ----
    const pub3d = sub.match(/^\/phong-3d-xem\/([A-Za-z0-9]{24})(\/tim)?$/);
    if (pub3d && method === "GET") {
      const c = await env.DB.prepare("SELECT gia_tri FROM kho_cai_dat WHERE khoa = 'phong3d_link'").first();
      if (!c || !khoHoiBangNhau(pub3d[1], c.gia_tri)) return mmtbJson({ success: false, error: "Link xem Phòng 3D không đúng hoặc đã bị tắt. Hỏi quản lý kho link mới." }, 404);
      if (pub3d[2]) return mmtbJson({ success: true, data: await khoTim3D(env, searchParams.get("q")) });
      return mmtbJson({ success: true, data: { ...(await khoSoDo3D(env)), suaDuoc: false } });
    }

    // ---- Ảnh phiếu đã gửi nhóm Zalo (6/11/2026): CÔNG KHAI để máy chủ Zalo tải ảnh về; tên ảnh ngẫu nhiên 32 ký tự (không đoán
    // được), xoá sau 30 ngày. ----
    // ---- Webhook bot Zalo (13/11/2026): CÔNG KHAI cho máy chủ Zalo, chỉ nhận khi đã bật "Trả lời khi tag" và header
    // X-Bot-Api-Secret-Token đúng mã bí mật. Trả lời 200 ngay, xử lý câu hỏi sau (ctx.waitUntil). ----
    if (sub === "/zalo-hook" && method === "POST") {
      const { results } = await env.DB.prepare("SELECT khoa, gia_tri FROM kho_cai_dat WHERE khoa IN ('zalo_hoi_bat', 'zalo_hoi_bi_mat')").all();
      const c = Object.fromEntries((results || []).map((r) => [r.khoa, r.gia_tri]));
      const maGui = request.headers.get("X-Bot-Api-Secret-Token");
      const hopLe = !!env.KHO_ZALO_BOT_TOKEN && c.zalo_hoi_bat === "1" && khoHoiBangNhau(maGui, c.zalo_hoi_bi_mat);
      const body = hopLe ? await request.json().catch(() => null) : null;
      const m = (body && ((body.result && body.result.message) || body.message)) || {};
      const tomTat = hopLe
        ? [body ? (body.result && body.result.event_name) || body.event_name || "?" : "body không đọc được", (m.chat && m.chat.chat_type) || "", (m.chat && m.chat.id) || "", (m.from && m.from.display_name) || "", String(m.text || "").slice(0, 120)]
            .filter(Boolean)
            .join(" · ")
        : c.zalo_hoi_bat !== "1" ? "đang tắt" : maGui ? "sai mã bí mật" : "thiếu mã bí mật";
      const nk = await env.DB.prepare("INSERT INTO kho_zalo_hook (hop_le, tom_tat) VALUES (?, ?) RETURNING id")
        .bind(hopLe ? 1 : 0, khoText(tomTat, 300) || "")
        .first("id")
        .then(async (id) => {
          if (id && Number(id) % 20 === 0) await env.DB.prepare("DELETE FROM kho_zalo_hook WHERE id <= ?").bind(Number(id) - 100).run();
          return id;
        })
        .catch(() => null);
      const ketQua = (s) => (nk ? env.DB.prepare("UPDATE kho_zalo_hook SET ket_qua = ? WHERE id = ?").bind(khoText(s, 300) || "", nk).run().catch(() => {}) : null);
      if (!hopLe) return mmtbJson({ ok: false, error: "Unauthorized" }, 403);
      const viec = khoZaloHoiNhan(env, body)
        .then((r) => ketQua(r && r.boQua ? `bỏ qua: ${r.boQua}` : r && r.loi ? `lỗi: ${r.loi}` : "đã trả lời"))
        .catch((e) => {
          console.log("kho zalo-hook", String((e && e.message) || e));
          return ketQua(`lỗi: ${String((e && e.message) || e)}`);
        });
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(viec);
      else await viec;
      return mmtbJson({ ok: true });
    }

    const anhZalo = sub.match(/^\/zalo-anh\/([0-9a-f]{32})\.png$/);
    if (anhZalo && method === "GET") {
      const o = khoR2(env) && (await khoR2(env).get(`kho/zalo/${anhZalo[1]}.png`));
      if (!o) return new Response("Không có ảnh", { status: 404 });
      return new Response(o.body, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
    }

    // ---- Link trong tin Zalo (9/11/2026): CÔNG KHAI, mã 10 ký tự ngẫu nhiên, hết hạn sau 7 ngày. /z/<mã> → trang có nút;
    // /z/<mã>/tai/<file> → tải file gốc (chỉ file thuộc link đó). ----
    const linkZalo = sub.match(/^\/z\/([A-Za-z0-9]{10})(?:\/tai\/([0-9a-f]{32}))?$/);
    if (linkZalo && method === "GET") {
      const trang = (text, status) =>
        new Response(khoZaloTrangHtml(text, [], []), { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
      const l = await env.DB.prepare("SELECT * FROM kho_zalo_link WHERE id = ?").bind(linkZalo[1]).first();
      if (!l) return trang("Link không đúng hoặc đã bị xoá.", 404);
      if (l.het_han < new Date().toISOString().replace("T", " ").slice(0, 19)) {
        return trang(`Link đã hết hạn (dùng được ${KHO_ZALO_LINK_NGAY} ngày). Mở trang /chung-tu để xem chứng từ và tải file gốc.`, 410);
      }
      let files = [];
      try {
        files = JSON.parse(l.files || "[]");
      } catch (e) {}
      if (linkZalo[2]) {
        const f = files.includes(linkZalo[2]) ? await env.DB.prepare("SELECT * FROM kho_file WHERE id = ?").bind(linkZalo[2]).first() : null;
        const o = f && khoR2(env) && (await khoR2(env).get(`kho/file/${f.id}/goc`));
        if (!o) return trang("File gốc không còn trên máy chủ.", 404);
        return new Response(o.body, {
          headers: {
            "Content-Type": f.mime || "application/octet-stream",
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.ten || "file")}`,
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
      const fs = files.length
        ? (await env.DB.prepare("SELECT id, ten FROM kho_file WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(files)).all()).results || []
        : [];
      const nutFile = files
        .map((id) => fs.find((f) => f.id === id))
        .filter(Boolean)
        .map((f) => ({ chu: l.loai === "YC" ? "Tải file TEMPLATE" : "Tải file gốc", phu: f.ten || "file", href: `/api/kho/z/${l.id}/tai/${f.id}` }));
      const ngayVn = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || "")) ? String(v).slice(0, 10).split("-").reverse().map(Number).join(".") : "");
      let html;
      if (l.loai === "YC") {
        const p = await env.DB.prepare("SELECT ma_phieu, project, don_vi_nhan, created_by_name FROM kho_phieu_xuat WHERE id = ?").bind(l.dich).first();
        if (!p) return trang("Yêu cầu xuất này đã bị xoá.", 404);
        html = khoZaloTrangHtml(
          `Yêu cầu xuất ${p.ma_phieu}`,
          [["Project", p.project], ["Đơn vị nhận", p.don_vi_nhan], ["Người tạo", p.created_by_name]],
          [{ chu: "Mở yêu cầu xuất", href: `/duyet-xuat?tab=duyet-xuat&px=${encodeURIComponent(l.dich)}` }, ...nutFile],
          "Mở yêu cầu cần đăng nhập trang duyệt xuất. Tải file không cần đăng nhập."
        );
      } else {
        const p = await env.DB.prepare("SELECT ma_phieu, so_chung_tu, ncc_ten, ncc_ma, ngay_chung_tu, created_by_name FROM kho_phieu_nhap WHERE id = ?").bind(l.dich).first();
        if (!p) return trang("Chứng từ này đã bị xoá.", 404);
        html = khoZaloTrangHtml(
          `Chứng từ ${p.so_chung_tu || p.ma_phieu}`,
          [["NCU", p.ncc_ten || p.ncc_ma], ["Ngày chứng từ", ngayVn(p.ngay_chung_tu)], ["Phiếu nhập", p.ma_phieu], ["Người tải", p.created_by_name]],
          [{ chu: "Mở chứng từ", href: `/chung-tu?tab=chung-tu&pn=${encodeURIComponent(l.dich)}` }, ...nutFile],
          "Mở chứng từ cần đăng nhập trang chứng từ. Tải file không cần đăng nhập."
        );
      }
      return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    }

    // Từ đây trở xuống đều phải đăng nhập.
    const user = await authenticate();
    if (!user || !user.authenticated) return mmtbJson({ success: false, error: "Vui lòng đăng nhập" }, 401);
    const empName = user.name || user.empCode;
    // Link /chung-tu (31/10/2026): chỉ mục Tải chứng từ + File chuẩn — chứng từ (xem, tải, sửa, xoá), gợi ý / mẫu / NCU để đọc
    // file, File chuẩn (chỉ xem), thông báo, bật thông báo đẩy. Link này thấy và sửa được giá. Mọi API khác của kho đều chặn.
    const chungTu = user.khoMuc === "chung-tu";
    const duyetXuat = user.khoMuc === "duyet-xuat";
    const pxId = /^\/phieu-xuat\/[0-9a-f-]{36}$/.test(sub);
    if (chungTu) {
      const pnId = /^\/phieu-nhap\/[0-9a-f-]{36}$/.test(sub);
      const choPhep =
        // Yêu cầu xuất (4/11/2026): tạo, xem danh sách / chi tiết, sửa / xoá yêu cầu của mình chưa duyệt; nơi nhận + gợi ý để điền.
        ((sub === "/yeu-cau-xuat" || sub === "/yeu-cau-xuat/trung-so" || sub === "/yeu-cau-xuat/project-so") && method === "POST") ||
        ((sub === "/phieu-xuat" || sub === "/noi-nhan" || sub === "/yeu-cau-xuat/goi-y") && method === "GET") ||
        (pxId && (method === "GET" || method === "PATCH" || method === "DELETE")) ||
        (sub === "/phieu-nhap" && (method === "GET" || method === "POST")) ||
        (pnId && (method === "GET" || method === "PUT" || method === "DELETE")) ||
        (/^\/phieu-nhap\/[0-9a-f-]{36}\/nhan-thieu$/.test(sub) && method === "POST") ||
        ((sub === "/phieu-nhap/mau" || sub === "/ncc" || sub === "/file-nhap" || sub === "/thong-bao") && method === "GET") ||
        // Tiến độ VTM + theo dõi mã SAP của chứng từ / yêu cầu xuất (6/11/2026).
        ((sub === "/vtm-td" || sub.startsWith("/vtm-td/") || sub === "/theo-doi-ma" || sub === "/danh-gia-ncc") && method === "GET") ||
        (sub === "/vtm-td" && method === "POST") ||
        ((sub === "/phieu-nhap/goi-y" || sub === "/phieu-nhap/ai-ghep") && method === "POST") ||
        (sub === "/thong-bao/doc" && method === "POST") ||
        // File gốc (6/11/2026): lưu file vừa tải của phiếu mình tạo, mở lại file.
        (sub === "/file" && method === "POST") ||
        (/^\/file\/[0-9a-f]{32}$/.test(sub) && method === "GET") ||
        sub.startsWith("/push/");
      if (!choPhep) return mmtbJson({ success: false, error: "Link chứng từ chỉ dùng cho mục Tải chứng từ, File chuẩn và Tạo yêu cầu xuất" }, 403);
    }
    if (duyetXuat) {
      const choPhep =
        ((sub === "/phieu-xuat" || sub === "/noi-nhan" || sub === "/thong-bao" || sub === "/yeu-cau-xuat/goi-y" || sub === "/yeu-cau-xuat/goi-y-gop" || sub === "/phieu-xuat/theo-doi") && method === "GET") ||
        ((sub === "/yeu-cau-xuat/gop" || sub === "/yeu-cau-xuat/uu-tien" || sub === "/phieu-xuat/theo-doi/chi-tiet") && method === "POST") ||
        (sub === "/quyen/me" && method === "GET") ||
        (pxId && (method === "GET" || method === "PATCH")) ||
        (/^\/phieu-xuat\/[0-9a-f-]{36}\/(duyet|tra-lai|sap|ngay|dong|tach)$/.test(sub) && method === "POST") ||
        (sub === "/thong-bao/doc" && method === "POST") ||
        (/^\/file\/[0-9a-f]{32}$/.test(sub) && method === "GET") ||
        sub.startsWith("/push/");
      if (!choPhep) return mmtbJson({ success: false, error: "Link duyệt xuất chỉ dùng cho mục Duyệt yêu cầu xuất" }, 403);
    }
    const xemGia = !!user.isExecutiveOrAdmin || chungTu;
    // App điện thoại: phải là phiên cấp sau khi nhập PIN + có quyền dùng app; từng thao tác kiểm tra đúng chức năng.
    let khoQuyen = [...KHO_QUYEN];
    if (mobile) {
      if (user.khoKv !== KHO_TOKEN_KV) return mmtbJson({ success: false, error: "Vui lòng đăng nhập lại bằng mã PIN kho" }, 401);
      const q = khoQuyenCua(await khoQuyenRow(env, user.empCode), user);
      if (!q) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền dùng Kho vật tư. Liên hệ quản lý kho." }, 403);
      khoQuyen = q;
    }
    const khoCam = (...qs) =>
      qs.some((q) => khoQuyen.includes(q)) ? null : mmtbJson({ success: false, error: `Bạn chưa được cấp quyền ${KHO_QUYEN_TEN[qs[0]]}. Liên hệ quản lý kho.` }, 403);

    // ---- Phân quyền app điện thoại (nút ⚙ Cài đặt trên web kho) — chỉ nhóm quản trị của site ----
    if (sub === "/quyen/me" && method === "GET") {
      khoGhiQuanTri(env, ctx, user);
      return mmtbJson({
        success: true,
        data: {
          canManage: !!user.isExecutiveOrAdmin,
          quyen: khoQuyen,
          phieu: await khoCoQuyenPhieu(env, user),
          nhap: await khoCoQuyenNhap(env, user),
          duyet: await khoCoQuyen(env, user, "duyet"),
          uuTien: await khoCoQuyenXepUuTien(env, user),
        },
      });
    }
    if (sub === "/quyen" || sub.startsWith("/quyen/")) {
      if (!user.isExecutiveOrAdmin) return mmtbJson({ success: false, error: "Chỉ nhóm quản trị được phân quyền app kho" }, 403);
      const ds = KHO_QUYEN.map((q) => ({ id: q, ten: KHO_QUYEN_TEN[q] }));
      if (sub === "/quyen" && method === "GET") {
        // goiY: phòng ban / chức vụ đang có trong bảng tài khoản, nhiều người trước — gợi ý ở ô tạo tài khoản / sửa thông tin.
        const [{ results }, pb, cv] = await Promise.all([
          env.DB.prepare(`${KHO_QUYEN_SELECT} ORDER BY q.ten, q.emp_code`).all(),
          env.DB.prepare(
            "SELECT department AS v, COUNT(*) AS n FROM users WHERE TRIM(COALESCE(department, '')) != '' AND department != ? GROUP BY department ORDER BY n DESC, department LIMIT 80"
          ).bind(KHO_PB_SAI).all(),
          env.DB.prepare(
            "SELECT title AS v, COUNT(*) AS n FROM users WHERE TRIM(COALESCE(title, '')) != '' AND title != ? GROUP BY title ORDER BY n DESC, title LIMIT 40"
          ).bind(KHO_CHUC_VU_MAC_DINH).all(),
        ]);
        return mmtbJson({
          success: true,
          data: (results || []).map(khoQuyenJson),
          chucNang: ds,
          pinMacDinh: khoPinMacDinh(env),
          goiY: { phongBan: (pb.results || []).map((r) => r.v), chucVu: (cv.results || []).map((r) => r.v) },
        });
      }
      if (sub === "/quyen/nv" && method === "GET") {
        const msnv = String(searchParams.get("msnv") || "").trim().toUpperCase();
        if (!msnv) return mmtbJson({ success: false, error: "Nhập MSNV" }, 400);
        const nv = await khoNvRow(env, msnv);
        if (!nv) return mmtbJson({ success: false, error: `Không tìm thấy MSNV ${msnv}` }, 404);
        const daCo = await khoQuyenRow(env, nv.emp_code);
        return mmtbJson({
          success: true,
          data: { empCode: nv.emp_code, ten: nv.name || "", phongBan: nv.department || nv.phong_ban_hien_tai || nv.bo_phan_moi || "", daCo: !!daCo },
        });
      }
      const body = method === "GET" || method === "DELETE" ? {} : await request.json().catch(() => ({}));
      const quyenMoi = KHO_QUYEN.filter((q) => Array.isArray(body.quyen) && body.quyen.includes(q));
      if (sub === "/quyen" && method === "POST") {
        const msnv = String(body.empCode || "").trim().toUpperCase();
        const nv = msnv ? await khoNvRow(env, msnv) : null;
        if (!nv) return mmtbJson({ success: false, error: `Không tìm thấy MSNV ${msnv}` }, 404);
        if (await khoQuyenRow(env, nv.emp_code)) return mmtbJson({ success: false, error: `${nv.name || msnv} đã có trong danh sách` }, 409);
        const salt = crypto.randomUUID();
        const pinCap = khoPinMacDinh(env);
        if (!pinCap) return mmtbJson({ success: false, error: "Máy chủ chưa đặt mã PIN mặc định KHO_PIN_MAC_DINH (Hướng dẫn cài đặt, mục 5.5)" }, 400);
        await env.DB.prepare(
          `INSERT INTO kho_quyen (emp_code, ten, phong_ban, quyen, pin_hash, pin_salt, pin_mac_dinh, created_by_name, updated_by_name)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
        ).bind(nv.emp_code, nv.name || "", nv.department || nv.phong_ban_hien_tai || nv.bo_phan_moi || "", JSON.stringify(quyenMoi), await khoHashPin(pinCap, salt), salt, empName, empName).run();
        khoNotifyBg(ctx, () =>
          khoNotify(env, [nv.emp_code], { loai: "quyen", tieuDe: "Bạn được cấp quyền dùng Kho vật tư", noiDung: `Được làm: ${khoQuyenText(quyenMoi)}. Hỏi quản lý kho để lấy mã PIN.`, link: "/kho" })
        );
        return mmtbJson({ success: true, data: khoQuyenJson(await khoQuyenRowDu(env, nv.emp_code)) });
      }
      // Tạo tài khoản cho MSNV chưa có trong bảng tài khoản (users) + cấp quyền app kho cùng lúc (29/10/2026) — như tài khoản
      // nhân sự có sẵn: nhân viên thường (CBCNV), mật khẩu web mặc định, đang hoạt động. 2 lệnh ghi chạy chung 1 batch (đủ cả
      // hai hoặc không gì). MSNV đã có tài khoản → 409 daCoTaiKhoan, bảng phân quyền chuyển sang cấp quyền như thường.
      if (sub === "/quyen/tao" && method === "POST") {
        const msnv = String(body.empCode || "").trim().toUpperCase();
        if (!/^[0-9A-Z][0-9A-Z-]{2,29}$/.test(msnv)) return mmtbJson({ success: false, error: "Mã nhân viên chỉ gồm chữ không dấu, số, dấu -, từ 3 ký tự" }, 400);
        const pinNhap = String(body.pin == null ? "" : body.pin).trim();
        if (pinNhap && !/^\d{4,6}$/.test(pinNhap)) return mmtbJson({ success: false, error: "Mã PIN gồm 4 đến 6 chữ số" }, 400);
        const tt = await khoThongTinNv(env, body);
        if (tt.loi) return mmtbJson({ success: false, error: tt.loi }, 400);
        const daCo = await khoNvRow(env, msnv);
        if (daCo) return mmtbJson({ success: false, error: `MSNV ${msnv} đã có tài khoản (${daCo.name || msnv})`, daCoTaiKhoan: true }, 409);
        if (await khoQuyenRow(env, msnv)) return mmtbJson({ success: false, error: `MSNV ${msnv} đã có trong danh sách dùng app` }, 409);
        const pin = pinNhap || khoPinMacDinh(env);
        if (!pin) return mmtbJson({ success: false, error: "Nhập mã PIN" }, 400);
        const salt = crypto.randomUUID();
        const [u, , q] = await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO users (emp_code, name, email, phone, title, department, role_code, password_hash, status, vtcv_hien_tai, bo_phan_moi, updated_at)
             SELECT ?, ?, ?, '', ?, ?, 'CBCNV', '', 'ACTIVE', ?, ?, CURRENT_TIMESTAMP
             WHERE NOT EXISTS (SELECT 1 FROM users WHERE emp_code = ?)`
          ).bind(msnv, tt.ten, "", tt.chucVu || KHO_CHUC_VU_MAC_DINH, tt.phongBan, tt.chucVu, tt.phongBan, msnv),
          // vpchuoiskechers: đăng nhập tìm sys_users trước — ghi luôn để tài khoản mới hiện đủ họ tên / phòng ban ở mọi trang.
          env.DB.prepare(
            `INSERT INTO sys_users (id, emp_code, name, email, phone, title, department, role_code, status, vtcv_hien_tai, bo_phan_moi)
             SELECT ?, ?, ?, ?, '', ?, ?, 'CBCNV', 'ACTIVE', ?, ? WHERE NOT EXISTS (SELECT 1 FROM sys_users WHERE emp_code = ?)`
          ).bind(`emp_${Date.now()}_kho`, msnv, tt.ten, "", tt.chucVu || KHO_CHUC_VU_MAC_DINH, tt.phongBan, tt.chucVu, tt.phongBan, msnv),
          env.DB.prepare(
            `INSERT INTO kho_quyen (emp_code, ten, phong_ban, quyen, pin_hash, pin_salt, pin_mac_dinh, created_by_name, updated_by_name)
             SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM kho_quyen WHERE emp_code = ?)`
          ).bind(msnv, tt.ten, tt.phongBan, JSON.stringify(quyenMoi), await khoHashPin(pin, salt), salt, pin === khoPinMacDinh(env) ? 1 : 0, empName, empName, msnv),
        ]);
        if (!(u.meta && u.meta.changes) || !(q.meta && q.meta.changes)) {
          return mmtbJson({ success: false, error: `MSNV ${msnv} vừa được người khác tạo. Bấm Tìm để xem.`, daCoTaiKhoan: true }, 409);
        }
        return mmtbJson({ success: true, data: khoQuyenJson(await khoQuyenRowDu(env, msnv)) });
      }
      const qm = sub.match(/^\/quyen\/([^/]+)(\/pin|\/thong-tin)?$/);
      const row = qm ? await khoQuyenRow(env, decodeURIComponent(qm[1])) : null;
      if (qm && !row) return mmtbJson({ success: false, error: "Người này không có trong danh sách" }, 404);
      if (qm && !qm[2] && method === "PATCH") {
        await env.DB.prepare("UPDATE kho_quyen SET quyen = ?, updated_by_name = ?, updated_at = CURRENT_TIMESTAMP WHERE emp_code = ?")
          .bind(JSON.stringify(quyenMoi), empName, row.emp_code).run();
        khoNotifyBg(ctx, () =>
          khoNotify(env, [row.emp_code], { loai: "quyen", tieuDe: "Quyền dùng Kho vật tư vừa thay đổi", noiDung: `Giờ bạn được làm: ${khoQuyenText(quyenMoi)}.`, link: "/kho?v=tai-khoan" })
        );
        return mmtbJson({ success: true, data: khoQuyenJson(await khoQuyenRowDu(env, row.emp_code)) });
      }
      // Sửa họ tên / phòng ban / chức vụ (29/10/2026, mọi người trong danh sách) — ghi vào bảng tài khoản chung (users) và bản
      // sao tên / phòng ban trong kho_quyen. Lần nạp danh sách nhân sự sau có thể ghi đè lại.
      if (qm && qm[2] === "/thong-tin" && method === "PATCH") {
        const tt = await khoThongTinNv(env, body);
        if (tt.loi) return mmtbJson({ success: false, error: tt.loi }, 400);
        await env.DB.batch([
          env.DB.prepare("UPDATE kho_quyen SET ten = ?, phong_ban = ?, updated_by_name = ?, updated_at = CURRENT_TIMESTAMP WHERE emp_code = ?").bind(
            tt.ten,
            tt.phongBan,
            empName,
            row.emp_code
          ),
          env.DB.prepare(
            "UPDATE users SET name = ?, department = ?, bo_phan_moi = ?, title = ?, vtcv_hien_tai = ?, updated_at = CURRENT_TIMESTAMP WHERE emp_code = ?"
          ).bind(tt.ten, tt.phongBan, tt.phongBan, tt.chucVu || KHO_CHUC_VU_MAC_DINH, tt.chucVu, row.emp_code),
          env.DB.prepare("UPDATE sys_users SET name = ?, department = ?, bo_phan_moi = ?, title = ?, vtcv_hien_tai = ? WHERE emp_code = ?").bind(
            tt.ten,
            tt.phongBan,
            tt.phongBan,
            tt.chucVu || KHO_CHUC_VU_MAC_DINH,
            tt.chucVu,
            row.emp_code
          ),
        ]);
        return mmtbJson({ success: true, data: khoQuyenJson(await khoQuyenRowDu(env, row.emp_code)) });
      }
      if (qm && qm[2] === "/pin" && method === "POST") {
        const pin = String(body.pin == null ? "" : body.pin).trim() || khoPinMacDinh(env);
        if (!/^\d{4,6}$/.test(pin)) return mmtbJson({ success: false, error: "Mã PIN gồm 4 đến 6 chữ số" }, 400);
        const salt = crypto.randomUUID();
        await env.DB.prepare(
          "UPDATE kho_quyen SET pin_hash = ?, pin_salt = ?, pin_mac_dinh = ?, pin_sai = 0, khoa_den = NULL, updated_by_name = ?, updated_at = CURRENT_TIMESTAMP WHERE emp_code = ?"
        ).bind(await khoHashPin(pin, salt), salt, pin === khoPinMacDinh(env) ? 1 : 0, empName, row.emp_code).run();
        khoNotifyBg(ctx, () =>
          khoNotify(env, [row.emp_code], { loai: "pin", tieuDe: "Mã PIN Kho vật tư vừa được đặt lại", noiDung: `${empName} đã đặt lại mã PIN của bạn. Hỏi quản lý kho để biết mã mới.`, link: "/kho" })
        );
        return mmtbJson({ success: true, data: khoQuyenJson(await khoQuyenRowDu(env, row.emp_code)) });
      }
      if (qm && !qm[2] && method === "DELETE") {
        await env.DB.prepare("DELETE FROM kho_quyen WHERE emp_code = ?").bind(row.emp_code).run();
        khoNotifyBg(ctx, () =>
          khoNotify(env, [row.emp_code], { loai: "quyen", tieuDe: "Bạn không còn quyền dùng Kho vật tư", noiDung: `${empName} đã gỡ quyền dùng app Kho vật tư của bạn.`, link: "/kho" })
        );
        return mmtbJson({ success: true, data: { empCode: row.emp_code } });
      }
      return mmtbJson({ success: false, error: "Không tìm thấy" }, 404);
    }

    // ---- Thông báo app điện thoại: danh sách (chuông) + bật / tắt thông báo đẩy ----
    if (sub === "/thong-bao" && method === "GET") {
      const [list, unread] = await Promise.all([
        env.DB.prepare("SELECT * FROM kho_thong_bao WHERE emp_code = ? AND created_at >= datetime('now', '-30 days') ORDER BY created_at DESC, rowid DESC LIMIT 100")
          .bind(user.empCode).all(),
        env.DB.prepare("SELECT COUNT(*) AS n FROM kho_thong_bao WHERE emp_code = ? AND da_doc = 0 AND created_at >= datetime('now', '-30 days')").bind(user.empCode).first(),
      ]);
      return mmtbJson({
        success: true,
        data: (list.results || []).map((r) => ({ id: r.id, loai: r.loai, tieuDe: r.tieu_de, noiDung: r.noi_dung || "", link: r.link || "/kho", daDoc: !!r.da_doc, createdAt: r.created_at })),
        chuaDoc: Number((unread && unread.n) || 0),
      });
    }
    if (sub === "/thong-bao/doc" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      if (Array.isArray(body.ids) && body.ids.length) {
        await env.DB.prepare("UPDATE kho_thong_bao SET da_doc = 1 WHERE emp_code = ? AND id IN (SELECT value FROM json_each(?))").bind(user.empCode, JSON.stringify(body.ids.slice(0, 200))).run();
      } else {
        await env.DB.prepare("UPDATE kho_thong_bao SET da_doc = 1 WHERE emp_code = ? AND da_doc = 0").bind(user.empCode).run();
      }
      return mmtbJson({ success: true });
    }
    // ---- Chuông trên web kho (27/10/2026): việc cần xử lý (tính trực tiếp) + hoạt động mới từ điện thoại kể từ mốc `since`
    // (giờ UTC dạng created_at, máy tính tự nhớ lần mở chuông trước). Thông báo app lấy riêng ở /thong-bao.
    if (sub === "/chuong" && method === "GET") {
      const s = String(searchParams.get("since") || "");
      const since = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? s : null;
      const sinceSql = since ? "?" : "datetime('now', '-1 day')";
      const sinceBind = since ? [since] : [];
      const [choNhap, mo, thieu, theoLoai, moiNhat, now, keNk] = await Promise.all([
        env.DB.prepare("SELECT COUNT(*) AS n, MIN(created_at) AS cu FROM kho_tem WHERE nhap_total = 0 AND created_at < datetime('now', '-1 day')").first(),
        env.DB.prepare("SELECT * FROM kho_kiemke_phien WHERE status = 'OPEN' ORDER BY created_at DESC LIMIT 20").all(),
        env.DB.prepare(
          "SELECT * FROM kho_kiemke_phien WHERE status = 'DONE' AND missing_count > 0 AND finished_at >= datetime('now', '-7 days') ORDER BY finished_at DESC LIMIT 20"
        ).all(),
        env.DB.prepare(`SELECT loai, COUNT(*) AS n FROM kho_giao_dich WHERE created_at > ${sinceSql} GROUP BY loai`).bind(...sinceBind).all(),
        env.DB.prepare(
          `SELECT g.*, t.label_code, t.ten_vat_tu, t.dvt FROM kho_giao_dich g LEFT JOIN kho_tem t ON t.id = g.tem_id
           WHERE g.created_at > ${sinceSql} ORDER BY g.created_at DESC LIMIT 12`
        ).bind(...sinceBind).all(),
        env.DB.prepare("SELECT CURRENT_TIMESTAMP AS now").first(),
        // Thay đổi kệ (thêm / đổi tên / xoá kệ, tầng, ô) từ web lẫn điện thoại — 28/10/2026.
        env.DB.prepare(`SELECT * FROM kho_ke_nhat_ky WHERE created_at > ${sinceSql} ORDER BY created_at DESC LIMIT 20`).bind(...sinceBind).all(),
      ]);
      const loaiN = { NHAP: 0, XUAT: 0, CHUYEN: 0, KIEMKE: 0, THAY: 0 };
      for (const r of theoLoai.results || []) if (r.loai in loaiN) loaiN[r.loai] = Number(r.n || 0);
      return mmtbJson({
        success: true,
        data: {
          choNhap: { n: Number((choNhap && choNhap.n) || 0), cuNhat: (choNhap && choNhap.cu) || null },
          kiemKeMo: (mo.results || []).map(khoPhienRow),
          kiemKeThieu: (thieu.results || []).map(khoPhienRow),
          hoatDong: { moi: Object.values(loaiN).reduce((a, b) => a + b, 0), theoLoai: loaiN, data: (moiNhat.results || []).map(khoGiaoDichRow) },
          keThayDoi: (keNk.results || []).map((r) => ({ id: r.id, viTriId: r.vi_tri_id || null, tieuDe: r.tieu_de, empName: r.emp_name || r.emp_code || "", createdAt: r.created_at })),
          now: now.now,
        },
      });
    }
    if (sub === "/push/vapid" && method === "GET") {
      return mmtbJson({ success: true, data: { publicKey: env.VAPID_PUBLIC_KEY || null } });
    }
    if (sub === "/push/subscribe" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const s = body.subscription || {};
      const keys = s.keys || {};
      if (!/^https:\/\//.test(String(s.endpoint || "")) || !keys.p256dh || !keys.auth) return mmtbJson({ success: false, error: "Đăng ký thông báo không hợp lệ" }, 400);
      // nguon WEB: bật trên web máy tính (30/10/2026) — base = đường dẫn web kho đang dùng.
      const web = body.nguon === "WEB";
      const base = web && ["/work/kho-vat-tu", "/kho-vat-tu", "/chung-tu", "/duyet-xuat"].includes(body.base) ? body.base : null;
      // chao (4/11/2026): người dùng vừa bấm Bật trên máy chưa đăng ký → gửi ngay 1 thông báo "Đã bật" (vừa báo, vừa thử khoá VAPID);
      // trả mã của dịch vụ thông báo (thu) để app báo khi không gửi được.
      const moi = body.chao === true && !(await env.DB.prepare("SELECT 1 FROM kho_push WHERE endpoint = ?").bind(String(s.endpoint)).first());
      await env.DB.prepare(
        `INSERT INTO kho_push (endpoint, emp_code, p256dh, auth, la_quan_tri, nguon, base) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET emp_code = excluded.emp_code, p256dh = excluded.p256dh, auth = excluded.auth, la_quan_tri = excluded.la_quan_tri,
           nguon = excluded.nguon, base = excluded.base`
      ).bind(String(s.endpoint), user.empCode, String(keys.p256dh), String(keys.auth), user.isExecutiveOrAdmin ? 1 : 0, web ? "WEB" : "APP", base).run();
      khoGhiQuanTri(env, ctx, user);
      if (moi && env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
        const r = await kzSendWebPush(
          env,
          { endpoint: String(s.endpoint), p256dh: String(keys.p256dh), auth: String(keys.auth) },
          { title: "Đã bật thông báo Kho vật tư", body: "Máy này sẽ nhận thông báo nhập, xuất, kiểm kê… của kho.", url: web ? base || "/kho-vat-tu" : "/kho", tag: "kho-bat" }
        ).catch((e) => {
          console.warn("[kho] gửi thông báo đã bật", e && e.message);
          return null;
        });
        return mmtbJson({ success: true, thu: r ? r.status : 0 });
      }
      return mmtbJson({ success: true });
    }
    if (sub === "/push/unsubscribe" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      await env.DB.prepare("DELETE FROM kho_push WHERE endpoint = ? AND emp_code = ?").bind(String(body.endpoint || ""), user.empCode).run();
      return mmtbJson({ success: true });
    }

    // Tìm tem theo mã quét/gõ tay: mã tem 8 ký tự hoặc mã in trên tem (VD P12SN3AK35 — có thể nhiều tem).
    if (sub === "/lookup" && method === "GET") {
      const raw = String(searchParams.get("code") || "").trim().toUpperCase();
      if (!raw) return mmtbJson({ success: false, error: "Thiếu mã" }, 400);
      const { results } = await env.DB.prepare(
        "SELECT * FROM kho_tem WHERE id = ? OR label_code = ? ORDER BY created_at DESC LIMIT 50"
      ).bind(raw, raw).all();
      return mmtbJson({ success: true, data: (results || []).map(khoTemRow) });
    }

    // ---- Nhập file Excel → tạo 1 đợt in + các tem ----
    if (sub === "/batches" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (!rows.length) return mmtbJson({ success: false, error: "File không có dòng nào để in tem" }, 400);
      const today = khoTodayStr();
      // Danh mục vị trí chỉ giữ kệ chính (K7); tem ghi đủ tầng / ô ("K7 T3 Ô1") theo cách viết tên kệ trong danh mục.
      const viTriMap = new Map();
      const keMap = new Map();
      const keMax = new Map();
      for (const r of rows) {
        const name = khoViTriName(r && r.viTri);
        if (name && !viTriMap.has(name)) {
          const ke = khoKeChinh(name);
          if (!keMap.has(ke)) keMap.set(ke, await khoEnsureViTri(env, ke, user));
          const row = keMap.get(ke);
          viTriMap.set(name, row ? row.ten + name.slice(ke.length) : name);
          const p = khoTachViTri(name);
          const m = keMax.get(ke) || { tang: 0, o: 0 };
          keMax.set(ke, { tang: Math.max(m.tang, p.tang || 0), o: Math.max(m.o, p.o || 0) });
        }
      }
      // Kệ mới / tầng, ô mới (tem ghi vào tầng / ô lớn hơn số kệ đang có) → báo thay đổi kệ sau khi lưu xong (28/10/2026).
      const baoKe = [];
      for (const [ke, row] of keMap) {
        if (!row) continue;
        if (row._moi) baoKe.push(`Thêm kệ ${row.ten}`);
        const m = keMax.get(ke);
        const s = m && (await khoTangOMoi(env, row, m.tang, m.o));
        if (s) baoKe.push(s);
      }
      // Dòng in từ danh mục VTM: mã, NCU, màu, ngày nhập lấy đúng theo danh mục (ngày nhập = cột MŨ&TC), không theo trình duyệt.
      const vtmIds = rows.map((r) => String((r && r.nguonKey) || "")).filter((k) => k.startsWith("V:")).map((k) => k.slice(2));
      const vtmMap = new Map();
      if (vtmIds.length) {
        const { results: vr } = await env.DB.prepare(
          "SELECT v.*, m.ten AS sap_ten FROM kho_vtm v LEFT JOIN kho_mb52 m ON m.ma = v.ma WHERE v.id IN (SELECT value FROM json_each(?))"
        ).bind(JSON.stringify(vtmIds)).all();
        for (const v of vr || []) vtmMap.set(v.id, v);
      }
      // Dòng in từ danh mục tồn kho (TemTonKho): dòng phải còn trong danh mục; mã SAP theo danh mục, các ô khác theo màn hình
      // (thủ kho sửa được số lượng, kệ, NCU, màu, ngày nhập trước khi lưu).
      const tkIds = rows.map((r) => String((r && r.nguonKey) || "")).filter((k) => k.startsWith("T:")).map((k) => k.slice(2));
      const tkMap = new Map();
      if (tkIds.length) {
        const { results: tr } = await env.DB.prepare("SELECT id, ma FROM kho_ton_kho WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(tkIds)).all();
        for (const t of tr || []) tkMap.set(t.id, t);
      }
      const items = [];
      for (let i = 0; i < rows.length; i++) {
        const r = { ...(rows[i] || {}) };
        let nguonKey = khoText(r.nguonKey, 40);
        if (nguonKey && nguonKey.startsWith("V:")) {
          const v = vtmMap.get(nguonKey.slice(2));
          if (!v) return mmtbJson({ success: false, error: `Dòng ${i + 1}: dòng danh mục VTM không còn — tải lại danh sách rồi chọn lại` }, 400);
          Object.assign(r, {
            sapCode: v.ma.slice(0, 3), maHang: v.ma.slice(3, 5), code: v.ma.slice(5), labelDate: v.ngay_nhap,
            nhaCungCap: v.ncc_ten, nccMa: v.ncc_ma, mau: khoMauText(v.mau, v.pantone), tenVatTu: v.sap_ten || v.mo_ta || r.tenVatTu,
          });
        } else if (nguonKey && nguonKey.startsWith("T:")) {
          const t = tkMap.get(nguonKey.slice(2));
          if (!t) return mmtbJson({ success: false, error: `Dòng ${i + 1}: dòng danh mục tồn kho không còn — tải lại danh sách rồi chọn lại` }, 400);
          Object.assign(r, { sapCode: t.ma.slice(0, 3), maHang: t.ma.slice(3, 5), code: t.ma.slice(5) });
        } else if (nguonKey && !/^[MN]:[A-Z0-9]{10}$/.test(nguonKey)) nguonKey = null;
        const sapCode = khoText(r.sapCode, 20) || "";
        const maHang = khoText(r.maHang, 20) || "";
        const code = khoText(r.code, 30) || "";
        const labelCode = (sapCode + maHang + code).toUpperCase();
        if (!labelCode) return mmtbJson({ success: false, error: `Dòng ${i + 1}: thiếu Mã SAP / Mã hàng / Code` }, 400);
        const labelDate = /^\d{4}-\d{2}-\d{2}$/.test(String(r.labelDate || "")) ? String(r.labelDate) : today;
        const copies = Math.min(200, Math.max(1, parseInt(r.copies, 10) || 1));
        const soLuong = r.soLuong === "" || r.soLuong == null || !isFinite(Number(r.soLuong)) ? null : khoNum(r.soLuong);
        let extra = null;
        if (r.extra && typeof r.extra === "object") {
          const entries = Object.entries(r.extra).slice(0, 40).map(([k, v]) => [String(k).slice(0, 80), String(v == null ? "" : v).slice(0, 300)]);
          if (entries.length) extra = JSON.stringify(Object.fromEntries(entries));
        }
        items.push({
          rowNo: Number(r.rowNo) || i + 1,
          copies,
          values: [
            sapCode.toUpperCase(), maHang.toUpperCase(), code.toUpperCase(), labelCode, labelDate,
            khoText(r.tenVatTu, 300), soLuong, khoText(r.dvt, 30), viTriMap.get(khoViTriName(r.viTri)) || null,
            khoText(r.nhaCungCap, 200), khoText(r.soPo, 80), khoText(r.ghiChu, 500), extra,
            khoText(r.nccMa, 30), khoText(r.mau, 200), nguonKey, khoText(r.ghiChuVt, 300),
          ],
        });
      }
      // Tem nào cũng phải có NCU (28/10/2026): dòng gửi lên trống NCU thì lấy NCU của mã đó trong danh mục / tem đã có.
      const thieuNcu = [...new Set(items.filter((it) => !it.values[9] && !it.values[13]).map((it) => it.values[3]))];
      if (thieuNcu.length) {
        const ncuMa = await khoNcuTheoMa(env, thieuNcu);
        for (const it of items) {
          const n = !it.values[9] && !it.values[13] && ncuMa.get(it.values[3]);
          if (n) {
            it.values[9] = n.ten;
            it.values[13] = n.ma;
          }
        }
      }
      const labelCount = items.reduce((n, it) => n + it.copies, 0);
      if (labelCount > KHO_MAX_LABELS_PER_IMPORT) {
        return mmtbJson({ success: false, error: `Quá nhiều tem (${labelCount}) — tối đa ${KHO_MAX_LABELS_PER_IMPORT} tem mỗi lần nhập` }, 400);
      }
      const batchId = crypto.randomUUID();
      const stmts = [
        env.DB.prepare("INSERT INTO kho_tem_batches (id, file_name, row_count, label_count, created_by_emp, created_by_name) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(batchId, khoText(body.fileName, 200), items.length, labelCount, user.empCode, empName),
      ];
      for (const it of items) {
        for (let c = 1; c <= it.copies; c++) {
          stmts.push(
            env.DB.prepare(
              `INSERT INTO kho_tem (id, batch_id, row_no, copy_no, sap_code, ma_hang, code, label_code, label_date, ten_vat_tu, so_luong, dvt, vi_tri,
                nha_cung_cap, so_po, ghi_chu, extra_json, ncc_ma, mau, nguon_key, ghi_chu_vt, created_by_emp, created_by_name)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).bind(khoNewTemId(), batchId, it.rowNo, c, ...it.values, user.empCode, empName)
          );
        }
      }
      // Ghi theo từng khối — 1 lệnh batch D1 quá nhiều câu dễ chạm giới hạn thời gian.
      try {
        for (let i = 0; i < stmts.length; i += 200) await env.DB.batch(stmts.slice(i, i + 200));
      } catch (e) {
        // Trùng mã tem ngẫu nhiên (cực hiếm) hoặc lỗi giữa chừng — xoá phần đã ghi, báo người dùng bấm lại.
        await env.DB.batch([
          env.DB.prepare("DELETE FROM kho_tem WHERE batch_id = ?").bind(batchId),
          env.DB.prepare("DELETE FROM kho_tem_batches WHERE id = ?").bind(batchId),
        ]).catch(() => {});
        return mmtbJson({ success: false, error: `Không lưu được tem (${e.message || e}) — vui lòng bấm lại` }, 500);
      }
      // In từ danh mục: nhớ NCU + màu thủ kho điền cho mã chỉ có trong MB52; NCU mới thêm vào danh sách NCU.
      const nho = new Map();
      const nccMoi = new Map();
      for (const it of items) {
        const [, , , labelCode, , , , , , nccTen, , , , nccMa, mau, nguonKey] = it.values;
        if (!nguonKey) continue;
        if (nccTen) nccMoi.set(khoNccKhoa(nccMa, nccTen), [khoNccKhoa(nccMa, nccTen), khoNccMa(nccMa), nccTen]);
        if (nguonKey.startsWith("M:") && (nccTen || mau)) nho.set(labelCode, [labelCode, khoNccMa(nccMa), nccTen, mau, khoTim(nccMa, nccTen, mau)]);
      }
      const extraStmts = [];
      for (const [ma, nccMa, nccTen, mau, tim] of nho.values()) {
        extraStmts.push(
          env.DB.prepare(
            `INSERT INTO kho_vat_tu_nho (ma, ncc_ma, ncc_ten, mau, tim, updated_by_name) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(ma) DO UPDATE SET ncc_ma = excluded.ncc_ma, ncc_ten = excluded.ncc_ten, mau = excluded.mau, tim = excluded.tim,
               updated_by_name = excluded.updated_by_name, updated_at = CURRENT_TIMESTAMP`
          ).bind(ma, nccMa, nccTen, mau, tim, empName)
        );
      }
      for (const [khoa, ma, ten] of nccMoi.values()) {
        extraStmts.push(env.DB.prepare("INSERT OR IGNORE INTO kho_ncc (khoa, ma, ten, nguon, created_by_name) VALUES (?, ?, ?, 'TAY', ?)").bind(khoa, ma, ten, empName));
      }
      if (extraStmts.length) await env.DB.batch(extraStmts);
      // Thông báo người có quyền Nhập kho: vừa in tem, chờ nhập kho (trừ chính người in).
      const maIn = [...new Set(items.map((it) => it.values[3]))];
      khoBaoViec(env, ctx, user, () => khoNguoiCoQuyen(env, "nhap"), {
        loai: "tem-moi",
        tieuDe: `Có ${labelCount} tem mới chờ nhập kho`,
        noiDung: `${maIn.slice(0, 5).join(", ")}${maIn.length > 5 ? ` và ${maIn.length - 5} mã nữa` : ""} (${empName} in)`,
        link: "/kho?v=nhap",
      });
      const keDau = [...keMap.values()].filter(Boolean);
      khoKeThayDoi(env, ctx, user, keDau.length === 1 ? keDau[0].id : null, baoKe.join("; "));
      const saved = await env.DB.prepare("SELECT * FROM kho_tem WHERE batch_id = ? ORDER BY row_no, copy_no").bind(batchId).all();
      const batch = await env.DB.prepare("SELECT * FROM kho_tem_batches WHERE id = ?").bind(batchId).first();
      return mmtbJson({ success: true, data: { batch, tems: (saved.results || []).map(khoTemRow) } });
    }

    // ---- Danh mục vật tư: tải file MB52 / VTM (trình duyệt đọc Excel, chỉ gửi các cột cần — không gửi giá) ----
    if (sub === "/danh-muc" && method === "GET") {
      const [tk, mb, vtm, ncc, nho, files] = await Promise.all([
        env.DB.prepare("SELECT COUNT(*) AS n, COUNT(DISTINCT ma) AS ma, COUNT(DISTINCT ke) AS ke, COUNT(vi_tri) AS vi_tri, COUNT(ngay_nhap) AS ngay FROM kho_ton_kho").first(),
        env.DB.prepare("SELECT COUNT(*) AS n FROM kho_mb52").first(),
        env.DB.prepare("SELECT COUNT(*) AS n, COUNT(DISTINCT ma) AS ma FROM kho_vtm").first(),
        env.DB.prepare("SELECT COUNT(*) AS n FROM kho_ncc").first(),
        // Mã có sẵn NCU + màu khi in: từ file VTM (mọi dòng) hoặc thủ kho đã điền lần trước.
        env.DB.prepare("SELECT COUNT(*) AS n FROM (SELECT ma FROM kho_vtm_info UNION SELECT ma FROM kho_vat_tu_nho)").first(),
        env.DB.prepare("SELECT * FROM kho_danh_muc_file ORDER BY created_at DESC, rowid DESC LIMIT 30").all(),
      ]);
      const n = (r, k = "n") => Number((r && r[k]) || 0);
      return mmtbJson({
        success: true,
        data: {
          tonKho: { dong: n(tk), ma: n(tk, "ma"), ke: n(tk, "ke"), viTri: n(tk, "vi_tri"), ngay: n(tk, "ngay") },
          mb52: n(mb), vtm: n(vtm), vtmMa: n(vtm, "ma"), ncc: n(ncc), nho: n(nho), files: (files.results || []).map(khoDanhMucFileRow),
        },
      });
    }
    // Tải file tồn kho TemTonKho (26/10/2026) — danh mục CHỈ còn file này: thay toàn bộ danh mục tồn kho cũ, xoá danh mục
    // MB52 / VTM tải trước đó và danh sách NCU lấy từ file (giữ NCU thủ kho tự thêm), thêm kệ chính chưa có vào danh mục vị
    // trí. Dòng: [mã, tên, nhóm, ĐVT, số lượng, mã NCU, tên NCU, màu, ngày nhập yyyy-mm-dd, vị trí].
    if (sub === "/danh-muc/ton-kho" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const fileName = khoText(body.fileName, 200);
      const list = [];
      const idCount = new Map();
      const nccMap = new Map();
      const keMap = new Map();
      for (const r of Array.isArray(body.rows) ? body.rows : []) {
        if (!Array.isArray(r)) continue;
        const ma = String(r[0] || "").trim().toUpperCase();
        if (!KHO_MA_SAP_RE.test(ma)) continue;
        const ten = khoText(r[1], 200);
        const sl = r[4] === "" || r[4] == null || !isFinite(Number(r[4])) ? null : khoNum(r[4]);
        const nccMa = khoNccMa(r[5]);
        const nccTen = khoText(r[6], 120);
        const mau = khoText(r[7], 200);
        const ngay = /^\d{4}-\d{2}-\d{2}$/.test(String(r[8] || "")) ? String(r[8]) : null;
        if (ngay && ngay < KHO_TON_KHO_TU) continue;
        const viTri = khoViTriName(r[9]) || null;
        const ghiChuVt = khoText(r[10], 300) || null;
        // id băm theo đúng nội dung file (NCU trong file) — tải lại cùng file thì giữ id, tem không lạc dòng.
        let id = `${ma}-${khoHash8([ma, sl, nccMa, nccTen, mau, ngay, viTri].join("|"))}`;
        const dup = (idCount.get(id) || 0) + 1;
        idCount.set(id, dup);
        if (dup > 1) id += `-${dup}`;
        // Cột 12, 13 (28/10/2026): NCU trang web điền cho dòng file trống NCU (theo mã đã biết / đoán theo tên) — chỉ ghi
        // vào cột NCU, không đổi id.
        const trongNcu = !nccMa && !nccTen;
        const ncuMa = trongNcu ? khoNccMa(r[11]) : nccMa;
        const ncuTen = trongNcu ? khoText(r[12], 120) : nccTen;
        list.push([id, list.length + 1, ma, ten, khoText(r[2], 20), khoText(r[3], 20), sl, ncuMa, ncuTen, mau, ngay, viTri, viTri ? khoKeChinh(viTri) : null, khoTim(ma, ten, ncuMa, ncuTen, mau), ghiChuVt]);
        if (ncuTen) nccMap.set(khoNccKhoa(ncuMa, ncuTen), [khoNccKhoa(ncuMa, ncuTen), ncuMa, ncuTen]);
        if (viTri) for (const part of viTri.split(", ")) keMap.set(khoViTriKey(khoKeChinh(part)), khoKeChinh(part));
      }
      if (!list.length) return mmtbJson({ success: false, error: "File không có dòng nào có mã SAP đúng 10 ký tự" }, 400);
      if (list.length > 50000) return mmtbJson({ success: false, error: `File quá lớn (${list.length} dòng) — tối đa 50.000 dòng` }, 400);
      const oldIds = new Set(((await env.DB.prepare("SELECT id FROM kho_ton_kho").all()).results || []).map((r) => r.id));
      const soMoi = list.filter((x) => !oldIds.has(x[0])).length;
      const knownKe = new Set(((await env.DB.prepare("SELECT ten_key FROM kho_vi_tri").all()).results || []).map((r) => r.ten_key));
      const keMoi = [...keMap.entries()].filter(([k]) => !knownKe.has(k)).map(([k, ten]) => [khoNewTemId(), ten, k]);
      // Cả danh mục thay trong 1 lệnh batch (D1 chạy batch như 1 giao dịch) — lỗi giữa chừng thì danh mục cũ còn nguyên.
      const stmts = [
        env.DB.prepare("DELETE FROM kho_ton_kho"),
        env.DB.prepare("DELETE FROM kho_mb52"),
        env.DB.prepare("DELETE FROM kho_vtm"),
        env.DB.prepare("DELETE FROM kho_vtm_info"),
        // NCU gõ tay (TAY) và danh mục nạp từ file NGUỒN NCU (NGUON, 10/11/2026) không thuộc file tồn kho — giữ lại.
        env.DB.prepare("DELETE FROM kho_ncc WHERE COALESCE(nguon, '') NOT IN ('TAY', 'NGUON')"),
      ];
      for (let i = 0; i < list.length; i += 1000) {
        stmts.push(
          env.DB.prepare(
            `INSERT INTO kho_ton_kho (id, stt, ma, ten, nhom, dvt, so_luong, ncc_ma, ncc_ten, mau, ngay_nhap, vi_tri, ke, tim, ghi_chu_vt, file_name)
             SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'),
               json_extract(value, '$[4]'), json_extract(value, '$[5]'), json_extract(value, '$[6]'), json_extract(value, '$[7]'),
               json_extract(value, '$[8]'), json_extract(value, '$[9]'), json_extract(value, '$[10]'), json_extract(value, '$[11]'),
               json_extract(value, '$[12]'), json_extract(value, '$[13]'), json_extract(value, '$[14]'), ?
             FROM json_each(?)`
          ).bind(fileName, JSON.stringify(list.slice(i, i + 1000)))
        );
      }
      if (nccMap.size) {
        stmts.push(
          env.DB.prepare(
            `INSERT INTO kho_ncc (khoa, ma, ten, nguon)
             SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), 'TONKHO' FROM json_each(?) WHERE true
             ON CONFLICT(khoa) DO NOTHING`
          ).bind(JSON.stringify([...nccMap.values()]))
        );
      }
      if (keMoi.length) {
        stmts.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO kho_vi_tri (id, ten, ten_key, created_by_emp, created_by_name)
             SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), ?, ? FROM json_each(?)`
          ).bind(user.empCode, empName, JSON.stringify(keMoi))
        );
      }
      stmts.push(
        env.DB.prepare("INSERT INTO kho_danh_muc_file (id, loai, file_name, so_dong, so_moi, created_by_emp, created_by_name) VALUES (?, 'TONKHO', ?, ?, ?, ?, ?)")
          .bind(crypto.randomUUID(), fileName, list.length, soMoi, user.empCode, empName)
      );
      await env.DB.batch(stmts);
      return mmtbJson({
        success: true,
        data: {
          soDong: list.length, soMa: new Set(list.map((x) => x[2])).size, soMoi, soNcc: nccMap.size, soKe: keMap.size, soKeMoi: keMoi.length,
          // Dòng ghi nhiều vị trí (26/11/2026): chỉ cảnh báo — 1 tem chỉ nên ở 1 vị trí.
          nhieuViTri: list.filter((x) => khoNhieuViTri(x[11])).map((x) => `${x[2]}: ${x[11]}`),
        },
      });
    }
    if (sub === "/danh-muc/mb52" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const seen = new Map();
      for (const r of Array.isArray(body.rows) ? body.rows : []) {
        const ma = String((r && r[0]) || "").trim().toUpperCase();
        if (!KHO_MA_SAP_RE.test(ma) || seen.has(ma)) continue;
        const ten = khoText(r[1], 200);
        seen.set(ma, [ma, ten, khoText(r[2], 20), khoText(r[3], 20), khoTim(ma, ten)]);
      }
      const list = [...seen.values()];
      if (!list.length) return mmtbJson({ success: false, error: "File không có mã SAP nào ở cột Material" }, 400);
      // Thay toàn bộ trong 1 lệnh batch (D1 chạy batch như 1 giao dịch) — lỗi giữa chừng thì danh mục cũ còn nguyên.
      const stmts = [env.DB.prepare("DELETE FROM kho_mb52")];
      for (let i = 0; i < list.length; i += 2000) {
        stmts.push(
          env.DB.prepare(
            `INSERT OR REPLACE INTO kho_mb52 (ma, ten, dvt, nhom, tim)
             SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'), json_extract(value, '$[4]')
             FROM json_each(?)`
          ).bind(JSON.stringify(list.slice(i, i + 2000)))
        );
      }
      stmts.push(
        env.DB.prepare("INSERT INTO kho_danh_muc_file (id, loai, file_name, so_dong, so_moi, created_by_emp, created_by_name) VALUES (?, 'MB52', ?, ?, ?, ?, ?)")
          .bind(crypto.randomUUID(), khoText(body.fileName, 200), list.length, list.length, user.empCode, empName)
      );
      await env.DB.batch(stmts);
      return mmtbJson({ success: true, data: { soMa: list.length } });
    }
    if (sub === "/danh-muc/vtm" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const fileName = khoText(body.fileName, 200);
      const kq = await khoLuuVtm(env, fileName, body);
      if (!kq.stmts.length) return mmtbJson({ success: false, error: "File không có mã SAP nào ở cột MTR CODE" }, 400);
      kq.stmts.push(
        env.DB.prepare("INSERT INTO kho_danh_muc_file (id, loai, file_name, so_dong, so_moi, created_by_emp, created_by_name) VALUES (?, 'VTM', ?, ?, ?, ?, ?)")
          .bind(crypto.randomUUID(), fileName, kq.soDong, kq.soMoi, user.empCode, empName)
      );
      await env.DB.batch(kq.stmts);
      return mmtbJson({ success: true, data: { soDong: kq.soDong, soMoi: kq.soMoi, soNcc: kq.soNcc, soInfo: kq.soInfo } });
    }
    if (sub === "/ncc" && method === "GET") {
      // + tên NCU gõ tay ở chứng từ trước (6/11/2026, chưa có mã) để lần sau có trong gợi ý.
      const [{ results }, { results: tay }] = await Promise.all([
        env.DB.prepare("SELECT * FROM kho_ncc ORDER BY ten").all(),
        env.DB.prepare(
          `SELECT DISTINCT TRIM(ncc_ten) AS ten FROM kho_phieu_nhap WHERE COALESCE(ncc_ma, '') = '' AND TRIM(COALESCE(ncc_ten, '')) != ''
             AND UPPER(TRIM(ncc_ten)) NOT IN (SELECT UPPER(TRIM(ten)) FROM kho_ncc WHERE ten IS NOT NULL) ORDER BY 1`
        ).all(),
      ]);
      const data = (results || []).map((r) => ({ khoa: r.khoa, ma: r.ma || "", ten: r.ten, tenDayDu: r.ten_day_du || "", phuTrach: r.phu_trach || "", nhom: r.nhom || "" }));
      for (const r of tay || []) data.push({ khoa: `TAY:${r.ten}`, ma: "", ten: r.ten });
      return mmtbJson({ success: true, data });
    }
    // Mã đã có NCU (danh mục + tem) — trang web dùng để điền / đoán NCU cho dòng trống khi tải file tồn kho / file Excel in
    // tem (28/10/2026). Mỗi mã 1 dòng: [mã, tên vật tư, nhóm hàng, tên NCU, mã NCU].
    if (sub === "/ncu/biet" && method === "GET") {
      const [a, b] = await Promise.all([
        env.DB.prepare(
          "SELECT ma, ten, nhom, ncc_ten, ncc_ma FROM kho_ton_kho WHERE TRIM(COALESCE(ncc_ten,'')) != '' OR TRIM(COALESCE(ncc_ma,'')) != '' ORDER BY stt"
        ).all(),
        env.DB.prepare(
          "SELECT label_code AS ma, ten_vat_tu AS ten, '' AS nhom, nha_cung_cap AS ncc_ten, ncc_ma FROM kho_tem WHERE TRIM(COALESCE(nha_cung_cap,'')) != '' OR TRIM(COALESCE(ncc_ma,'')) != ''"
        ).all(),
      ]);
      const seen = new Map();
      for (const r of [...(a.results || []), ...(b.results || [])]) if (!seen.has(r.ma)) seen.set(r.ma, [r.ma, r.ten || "", r.nhom || "", r.ncc_ten || "", r.ncc_ma || ""]);
      return mmtbJson({ success: true, data: [...seen.values()] });
    }
    // Tìm trong danh mục để in tem: dòng VTM có ngày (đứng trước) + mọi mã khác (MB52 và mã VTM không có ngày — NCU, màu
    // điền sẵn: thủ kho đã điền lần trước, không có thì theo file VTM). Từ khoá khớp mã, tên, NCU, màu. Bộ lọc: tháng nhập,
    // nhóm hàng (2 chữ giữa mã), NCU, đủ / thiếu thông tin, đã in / chưa in. Trả tổng số dòng khớp; xem thêm bằng offset.
    // Bộ lọc danh mục (27/10/2026): mỗi ô chỉ còn lựa chọn có hàng theo 5 ô kia, số trong ngoặc đếm theo đó; ô tìm kiếm
    // không làm thu hẹp lựa chọn. Lựa chọn 0 dòng không trả về.
    if (sub === "/vat-tu/loc" && method === "GET") {
      const dem = (bo, sel, extra = "", tail = "") => {
        const w = khoVatTuWhere(searchParams, { bo, coQ: false });
        if (extra) w.where.push(extra);
        return env.DB.prepare(`SELECT ${sel} ${khoVatTuFrom(w.where)} ${tail}`).bind(...w.binds);
      };
      // Thống kê tem theo 6 ô lọc (ô thống kê tab In tem): kệ theo vị trí hiện tại của tem; nhóm hàng, tháng nhập, NCU theo
      // thông tin trên tem; tình trạng thông tin theo dòng tồn kho tạo ra tem; "chưa có tem" → không tem nào.
      const tw = [];
      const tb = [];
      const keTem = khoViTriName(searchParams.get("ke"));
      if (keTem === "-") tw.push("COALESCE(t.vi_tri, '') = ''");
      else if (keTem) {
        tw.push(khoTrongKeSql("t.vi_tri"));
        tb.push(...khoTrongKeBinds(keTem));
        const to = khoTangOWhere("t.vi_tri", keTem, khoSoLocTangO(searchParams.get("tang")), khoSoLocTangO(searchParams.get("o")));
        tw.push(...to.where);
        tb.push(...to.binds);
      }
      const nhomTem = String(searchParams.get("nhom") || "").toUpperCase();
      if (KHO_NHOM_VT.includes(nhomTem)) {
        tw.push(`${khoNhomVtSql("t.label_code")} = ?`);
        tb.push(nhomTem);
      }
      const thangTem = searchParams.get("thang") || "";
      if (/^\d{4}-\d{2}$/.test(thangTem)) {
        tw.push("t.label_date LIKE ?");
        tb.push(`${thangTem}-%`);
      }
      const nccMaTem = khoNccMa(searchParams.get("nccMa"));
      const nccTenTem = khoText(searchParams.get("nccTen"), 120);
      if (nccMaTem) {
        tw.push("t.ncc_ma = ?");
        tb.push(nccMaTem);
      } else if (nccTenTem) {
        tw.push("upper(trim(t.nha_cung_cap)) = upper(?)");
        tb.push(nccTenTem);
      }
      const ttTem = {
        ngay: "k.ngay_nhap IS NOT NULL",
        nccmau: "k.ngay_nhap IS NULL AND COALESCE(k.ncc_ten, '') != '' AND COALESCE(k.mau, '') != ''",
        thieu: "k.ngay_nhap IS NULL AND (COALESCE(k.ncc_ten, '') = '' OR COALESCE(k.mau, '') = '')",
      }[searchParams.get("tt")];
      if (ttTem) tw.push(`t.nguon_key GLOB 'T:*' AND EXISTS (SELECT 1 FROM kho_ton_kho k WHERE k.id = substr(t.nguon_key, 3) AND ${ttTem})`);
      if (searchParams.get("daIn") === "chua") tw.push("0");
      const temStats = env.DB.prepare(
        `SELECT COUNT(*) AS total, SUM(CASE WHEN t.nhap_total = 0 THEN 1 ELSE 0 END) AS chuaNhap,
           SUM(CASE WHEN t.nhap_total > 0 AND t.ton > 0 THEN 1 ELSE 0 END) AS trongKho
         FROM kho_tem t ${tw.length ? `WHERE ${tw.join(" AND ")}` : ""}`
      ).bind(...tb).first();
      // 28/11/2026: ô đếm ở tab In tem theo mã SAP (trong các tem khớp bộ lọc).
      const maStats = env.DB.prepare(
        `SELECT COUNT(*) AS tong, SUM(tt = 'T') AS t, SUM(tt = 'C') AS c
         FROM (SELECT ${khoMaTtCase("t")} AS tt FROM kho_tem t ${tw.length ? `WHERE ${tw.join(" AND ")}` : ""} GROUP BY t.label_code)`
      ).bind(...tb).first();
      // Lựa chọn ô Tầng / Ô (chỉ khi đang lọc 1 kệ): gom theo vị trí rồi tách tầng, ô (0 = chưa ghi).
      const keDangLoc = khoViTriName(searchParams.get("ke"));
      const coTangO = !!keDangLoc && keDangLoc !== "-";
      const demTangO = async (bo) => {
        if (!coTangO) return [];
        const r = await dem(bo, "x.vi_tri AS v, COUNT(*) AS n", "", "GROUP BY 1").all();
        const m = new Map();
        for (const x of r.results || []) {
          const c = khoTachViTri(x.v);
          const k = (bo === "tang" ? c.tang : c.o) || 0;
          m.set(k, (m.get(k) || 0) + Number(x.n || 0));
        }
        return [...m.entries()].sort((a, b) => (a[0] === 0) - (b[0] === 0) || a[0] - b[0]).map(([so, n]) => ({ so, n }));
      };
      const [tangs, os] = await Promise.all([demTangO("tang"), demTangO("o")]);
      const [kes, nhoms, thangs, nccs, tt, daIn, tem, maTem] = await Promise.all([
        dem("ke", "COALESCE(x.ke, '-') AS k, COUNT(*) AS n", "x.nguon = 'TONKHO'", "GROUP BY 1").all(),
        dem("nhom", `${khoNhomVtSql("x.ma")} AS k, COUNT(*) AS n`, "", "GROUP BY 1 ORDER BY n DESC").all(),
        dem("thang", "substr(x.ngay_nhap, 1, 7) AS k, COUNT(*) AS n", "x.ngay_nhap IS NOT NULL", "GROUP BY 1 ORDER BY 1 DESC").all(),
        dem(
          "ncc",
          "CASE WHEN COALESCE(x.ncc_ma, '') != '' THEN 'm:' || x.ncc_ma ELSE 't:' || upper(trim(x.ncc_ten)) END AS k, MAX(trim(x.ncc_ten)) AS ten, MAX(COALESCE(x.ncc_ma, '')) AS ma, COUNT(*) AS n",
          "COALESCE(trim(x.ncc_ten), '') != ''",
          "GROUP BY 1"
        ).all(),
        dem("tt", Object.entries(KHO_TT_SQL).map(([k, c]) => `SUM(CASE WHEN ${c} THEN 1 ELSE 0 END) AS ${k}`).join(", ")).first(),
        dem("daIn", `COUNT(*) AS tong, SUM(CASE WHEN ${KHO_DA_IN_SQL} THEN 1 ELSE 0 END) AS roi`).first(),
        temStats,
        maStats,
      ]);
      const keSo = (k) => (/^K(\d+)$/i.test(k) ? Number(k.slice(1)) : 1e6);
      const n = (v) => Number(v || 0);
      return mmtbJson({
        success: true,
        data: {
          kes: (kes.results || [])
            .map((t) => ({ ke: t.k, n: n(t.n) }))
            .sort((p, q) => (p.ke === "-") - (q.ke === "-") || keSo(p.ke) - keSo(q.ke) || p.ke.localeCompare(q.ke)),
          nhoms: (nhoms.results || []).map((t) => ({ nhom: t.k, n: n(t.n) })),
          thangs: (thangs.results || []).map((t) => ({ thang: t.k, n: n(t.n) })),
          nccs: (nccs.results || [])
            .map((t) => ({ value: t.k, ten: t.ten || "", ma: t.k.startsWith("m:") ? t.ma : "", n: n(t.n) }))
            .sort((p, q) => p.ten.localeCompare(q.ten)),
          tt: { ngay: n(tt && tt.ngay), nccmau: n(tt && tt.nccmau), thieu: n(tt && tt.thieu) },
          daIn: { roi: n(daIn && daIn.roi), chua: n(daIn && daIn.tong) - n(daIn && daIn.roi) },
          tangs,
          os,
          tem: {
            total: n(tem && tem.total),
            trongKho: n(tem && tem.trongKho),
            chuaNhap: n(tem && tem.chuaNhap),
            maTong: n(maTem && maTem.tong),
            maTrongKho: n(maTem && maTem.t),
            maChuaNhap: n(maTem && maTem.c),
          },
        },
      });
    }
    if (sub === "/vat-tu" && method === "GET") {
      const limit = Math.min(500, Math.max(1, parseInt(searchParams.get("limit") || "200", 10) || 200));
      const offset = Math.min(100000, Math.max(0, parseInt(searchParams.get("offset") || "0", 10) || 0));
      const { where, binds, keLoc } = khoVatTuWhere(searchParams);
      const fromSql = khoVatTuFrom(where);
      // Sắp xếp (27/10/2026): moi = ngày nhập mới nhất, cu = cũ nhất, ma = mã SAP, ke = kệ K1, K2 … rồi vị trí (tầng, ô).
      // Không chọn: lọc 1 kệ thì theo vị trí (tiện in cả kệ theo thứ tự dán), còn lại mới nhập trước.
      const keSoSql = "x.ke IS NULL, CASE WHEN x.ke GLOB 'K[0-9]*' THEN CAST(substr(x.ke, 2) AS INTEGER) ELSE 1000000 END, x.ke, x.vi_tri, x.ma, x.stt";
      const sort = searchParams.get("sort");
      const orderSql =
        sort === "ma" ? "x.ma, x.stt"
        : sort === "cu" ? "x.ngay_nhap IS NULL, x.ngay_nhap, x.ma, x.stt"
        : sort === "ke" ? keSoSql
        : sort === "moi" ? "x.ngay_nhap IS NULL, x.ngay_nhap DESC, x.ma, x.stt"
        : keLoc && keLoc !== "-" ? "x.vi_tri, x.ma, x.stt"
        : "x.nguon = 'VTM' DESC, x.ngay_nhap DESC, x.ma, x.stt";
      const [{ results }, total] = await Promise.all([
        env.DB.prepare(`SELECT * ${fromSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`).bind(...binds, limit, offset).all(),
        env.DB.prepare(`SELECT COUNT(*) AS n ${fromSql}`).bind(...binds).first(),
      ]);
      const tong = Number((total && total.n) || 0);
      const rows = results || [];
      const daIn = new Map();
      if (rows.length) {
        const c = await env.DB.prepare("SELECT nguon_key, COUNT(*) AS n FROM kho_tem WHERE nguon_key IN (SELECT value FROM json_each(?)) GROUP BY nguon_key")
          .bind(JSON.stringify(rows.map((r) => r.khoa))).all();
        for (const r of c.results || []) daIn.set(r.nguon_key, Number(r.n || 0));
      }
      const [thangs, nhoms, kes] = await Promise.all([
        env.DB.prepare(
          `SELECT substr(ngay_nhap, 1, 7) AS thang, COUNT(*) AS n
           FROM (SELECT ngay_nhap FROM kho_vtm UNION ALL SELECT ngay_nhap FROM kho_ton_kho WHERE ngay_nhap IS NOT NULL) GROUP BY thang ORDER BY thang DESC`
        ).all(),
        env.DB.prepare(
          `SELECT ${khoNhomVtSql("ma")} AS nhom, COUNT(*) AS n FROM (SELECT ma FROM kho_mb52 UNION SELECT ma FROM kho_vtm_info UNION SELECT ma FROM kho_vtm UNION SELECT ma FROM kho_ton_kho) GROUP BY nhom ORDER BY n DESC`
        ).all(),
        env.DB.prepare("SELECT ke, COUNT(*) AS n FROM kho_ton_kho GROUP BY ke").all(),
      ]);
      // Kệ xếp K1, K2 … K26 rồi tới kệ tên riêng; dòng chưa có vị trí ("-") để cuối.
      const keSo = (k) => (/^K(\d+)$/i.test(k) ? Number(k.slice(1)) : 1e6);
      const keList = (kes.results || [])
        .map((t) => ({ ke: t.ke || "-", n: Number(t.n || 0) }))
        .sort((a, b) => (a.ke === "-") - (b.ke === "-") || keSo(a.ke) - keSo(b.ke) || a.ke.localeCompare(b.ke));
      return mmtbJson({
        success: true,
        data: rows.map((r) => khoVatTuRow(r, daIn.get(r.khoa) || 0)),
        total: tong,
        more: offset + rows.length < tong,
        thangs: (thangs.results || []).map((t) => ({ thang: t.thang, n: Number(t.n || 0) })),
        nhoms: (nhoms.results || []).map((t) => ({ nhom: t.nhom, n: Number(t.n || 0) })),
        kes: keList,
      });
    }
    if (sub === "/batches" && method === "GET") {
      // Lô tem tạm nạp tồn SAP (không in) không hiện ở danh sách đợt in (27/11/2026).
      const { results } = await env.DB.prepare("SELECT * FROM kho_tem_batches WHERE COALESCE(file_name, '') NOT LIKE 'Tồn đầu kỳ SAP%' ORDER BY created_at DESC LIMIT 100").all();
      return mmtbJson({ success: true, data: results || [] });
    }
    const batchMatch = sub.match(/^\/batches\/([0-9a-f-]{36})$/);
    if (batchMatch && method === "GET") {
      const batch = await env.DB.prepare("SELECT * FROM kho_tem_batches WHERE id = ?").bind(batchMatch[1]).first();
      if (!batch) return mmtbJson({ success: false, error: "Không tìm thấy đợt in" }, 404);
      const tems = await env.DB.prepare("SELECT * FROM kho_tem WHERE batch_id = ? ORDER BY row_no, copy_no").bind(batch.id).all();
      return mmtbJson({ success: true, data: { batch, tems: (tems.results || []).map(khoTemRow) } });
    }

    // ---- Danh sách tem / tồn kho ----
    if (sub === "/tem" && method === "GET") {
      const where = [];
      const binds = [];
      const q = String(searchParams.get("q") || "").trim();
      if (q) {
        where.push("(t.id LIKE ? OR t.label_code LIKE ? OR t.ten_vat_tu LIKE ? OR t.vi_tri LIKE ? OR t.so_po LIKE ? OR t.nha_cung_cap LIKE ? OR t.ncc_ma LIKE ? OR t.mau LIKE ?)");
        const like = `%${q}%`;
        binds.push(like, like.toUpperCase(), like, like, like, like, like, like);
      }
      if (searchParams.get("ids") !== null) {
        where.push("t.id IN (SELECT value FROM json_each(?))");
        binds.push(JSON.stringify(khoTemIdList(String(searchParams.get("ids") || "").split(","))));
      }
      // Lọc 1 kệ gồm mọi tầng / ô của kệ đó (K7 → "K7", "K7 T3 Ô1", …).
      const viTri = String(searchParams.get("viTri") || "").trim();
      if (viTri) {
        where.push(khoTrongKeSql("t.vi_tri"));
        binds.push(...khoTrongKeBinds(viTri));
      }
      const batchId = String(searchParams.get("batchId") || "").trim();
      if (batchId) {
        where.push("t.batch_id = ?");
        binds.push(batchId);
      }
      const labelCode = String(searchParams.get("labelCode") || "").trim().toUpperCase();
      if (labelCode) {
        where.push("t.label_code = ?");
        binds.push(labelCode);
      }
      // Tem mới thay tem tồn đầu kỳ (21/11/2026): "Chờ nhận tồn từ tem cũ" (tem dán dữ liệu chưa nhập, mã còn tem tồn đầu kỳ) và
      // "Đã thay" (tem cũ đã chuyển hết tồn sang tem mới — tách khỏi "Đã xuất hết").
      // 25/11/2026: ô đầu trang chỉ đếm tem thật ở kho — 1 cây chỉ 1 tem. Không đếm tem cũ đã thay (gồm 464 tem cũ Kệ 1 bị đưa
      // về 0 bằng giao dịch "Tem cũ về 0" khi nạp lại kệ 10–12/11 — trước đây bị đếm nhầm là "Đã xuất hết") và tem cũ đang chờ
      // chuyển tồn (mã đã có tem mới dán dữ liệu chưa quét nhập: cây đó đã mang tem mới, tồn vẫn tạm nằm ở tem cũ).
      const daThaySql = (a) =>
        `${a}.nhap_total > 0 AND ${a}.ton <= 0.0005 AND (COALESCE(${a}.extra_json, '') LIKE '%"${KHO_X_THAY}"%'
         OR ${a}.id IN (SELECT tem_id FROM kho_giao_dich WHERE loai = 'NHAP' AND ghi_chu LIKE 'Tem cũ về 0%'))`;
      // 27/11/2026: tem mới gồm cả tem in từ danh mục ('T:', khoTemMoiThaySql) như khung nhập; tem tạm SAP không phải cây thật.
      const moiSql = (a) =>
        `(${a}.phieu_nhap_id IN (SELECT id FROM kho_phieu_nhap WHERE nguon = 'DAN') OR (COALESCE(${a}.nguon_key, '') LIKE 'T:%' AND NOT ${KHO_TEM_DAU_KY_SQL(a)}))`;
      const choNhanSql = (a) =>
        `${a}.nhap_total = 0 AND ${moiSql(a)}
         AND EXISTS (SELECT 1 FROM kho_tem o WHERE o.label_code = ${a}.label_code AND o.nhap_total > 0 AND o.ton > 0.0005 AND ${KHO_TEM_DAU_KY_SQL("o")})`;
      const cuChoSql = (a) =>
        `${a}.nhap_total > 0 AND ${a}.ton > 0.0005 AND ${KHO_TEM_DAU_KY_SQL(a)}
         AND EXISTS (SELECT 1 FROM kho_tem n WHERE n.label_code = ${a}.label_code AND n.nhap_total = 0 AND ${moiSql("n")})`;
      const status = searchParams.get("status");
      if (status === "CHUA_NHAP") where.push("t.nhap_total = 0");
      else if (status === "TRONG_KHO") where.push(`t.nhap_total > 0 AND t.ton > 0 AND NOT (${cuChoSql("t")})`);
      else if (status === "HET") where.push(`t.nhap_total > 0 AND t.ton <= 0 AND NOT (${daThaySql("t")})`);
      else if (status === "DA_THAY") where.push(daThaySql("t"));
      else if (status === "CHO_NHAN") where.push(choNhanSql("t"));
      else if (status === "CU_CHO") where.push(cuChoSql("t"));
      else if (status === "THAT") where.push(`NOT (${daThaySql("t")}) AND NOT (${cuChoSql("t")}) AND NOT ${KHO_TEM_TAM_SQL("t")}`);
      // 28/11/2026: ô đếm theo mã — mã chưa nhập lần nào (tem chưa quét của mã đó) / mã đã xuất hết (tem có xuất thật từ mốc báo cáo).
      else if (status === "MA_TONG") where.push(khoMaTtIn("t", "TCH"));
      else if (status === "MA_TON") where.push("t.nhap_total > 0 AND t.ton > 0.0005");
      else if (status === "MA_CHUA") where.push(`t.nhap_total = 0 AND ${khoMaTtIn("t", "C")}`);
      else if (status === "MA_HET")
        where.push(`EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.tem_id = t.id AND g.loai = 'XUAT' AND g.created_at >= '${KHO_BC_TU_UTC}') AND ${khoMaTtIn("t", "H")}`);
      const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      const limit = Math.min(1000, Math.max(1, parseInt(searchParams.get("limit") || "300", 10) || 300));
      const [list, stats, cn, ma] = await Promise.all([
        env.DB.prepare(
          `SELECT t.*, b.file_name AS batch_file,
             CASE WHEN ${daThaySql("t")} THEN 1 ELSE 0 END AS x_da_thay, CASE WHEN ${cuChoSql("t")} THEN 1 ELSE 0 END AS x_cu_cho
           FROM kho_tem t LEFT JOIN kho_tem_batches b ON b.id = t.batch_id ${whereSql}
           ORDER BY b.created_at DESC, b.rowid DESC, t.row_no, t.copy_no LIMIT ?`
        ).bind(...binds, limit).all(),
        env.DB.prepare(
          `SELECT COUNT(*) AS banGhi,
             SUM(CASE WHEN dk = 0 THEN 1 ELSE 0 END) AS temMoi,
             SUM(CASE WHEN dk = 1 AND thay = 0 AND cho = 0 AND tam = 0 THEN 1 ELSE 0 END) AS temCuCon,
             SUM(CASE WHEN thay = 0 AND cho = 0 AND tam = 0 THEN 1 ELSE 0 END) AS that,
             SUM(CASE WHEN nhap_total = 0 THEN 1 ELSE 0 END) AS chuaNhap,
             SUM(CASE WHEN nhap_total > 0 AND ton > 0 AND cho = 0 THEN 1 ELSE 0 END) AS trongKho,
             SUM(CASE WHEN nhap_total > 0 AND ton <= 0 AND thay = 0 THEN 1 ELSE 0 END) AS het,
             SUM(thay) AS daThay, SUM(cho) AS cuCho
           FROM (SELECT t.nhap_total, t.ton, CASE WHEN ${KHO_TEM_DAU_KY_SQL("t")} THEN 1 ELSE 0 END AS dk,
                   CASE WHEN ${daThaySql("t")} THEN 1 ELSE 0 END AS thay, CASE WHEN ${cuChoSql("t")} THEN 1 ELSE 0 END AS cho,
                   CASE WHEN ${KHO_TEM_TAM_SQL("t")} THEN 1 ELSE 0 END AS tam
                 FROM kho_tem t)`
        ).first(),
        env.DB.prepare(`SELECT COUNT(*) AS n FROM kho_tem t WHERE ${choNhanSql("t")}`).first(),
        env.DB.prepare(
          `SELECT COUNT(*) AS banGhi, SUM(tt = 'T') AS t, SUM(tt = 'H') AS h, SUM(tt = 'C') AS c
           FROM (SELECT ${khoMaTtCase("t")} AS tt FROM kho_tem t GROUP BY t.label_code)`
        ).first(),
      ]);
      const n = (k) => Number((stats && stats[k]) || 0);
      const nm = (k) => Number((ma && ma[k]) || 0);
      const rows = (list.results || []).map((r) => {
        const x = khoTemRow(r);
        if (r.x_da_thay) x.daThayTem = true;
        if (r.x_cu_cho) x.cuCho = true;
        return x;
      });
      const cho = await khoTemCuChoThay(env, rows.filter((r) => !r.nhapTotal).map((r) => r.id));
      for (const r of rows) {
        const x = cho.get(r.id);
        if (x) r.choNhan = { temCu: x.cu[0].id, ton: x.cu[0].ton, dvt: x.cu[0].dvt, viTri: x.cu[0].viTri, soTemMoi: x.moi.length };
      }
      return mmtbJson({
        success: true,
        data: rows,
        // total = tem thật ở kho = trongKho + chuaNhap + het (= temMoi + temCuCon); banGhi = mọi tem trên hệ thống.
        stats: {
          // 27/11/2026: không đếm tem tạm nạp tồn SAP (không phải cây thật) — khớp danh sách THAT.
          total: n("that"),
          banGhi: n("banGhi"),
          temMoi: n("temMoi"),
          temCuCon: n("temCuCon"),
          chuaNhap: n("chuaNhap"),
          trongKho: n("trongKho"),
          het: n("het"),
          daThay: n("daThay"),
          cuCho: n("cuCho"),
          choNhan: Number((cn && cn.n) || 0),
          // Đếm theo mã SAP (28/11/2026): maBanGhi = mọi mã có tem; maTong = trong kho + chưa nhập + đã xuất hết.
          maBanGhi: nm("banGhi"),
          maTrongKho: nm("t"),
          maChuaNhap: nm("c"),
          maHet: nm("h"),
          maTong: nm("t") + nm("c") + nm("h"),
        },
      });
    }
    // ---- Tem của các dòng danh mục đã tích ở tab In tem (27/10/2026): dòng đã có tem thì in đúng tem đó, không tạo trùng ----
    if (sub === "/tem/theo-nguon" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const keys = [...new Set((Array.isArray(body.keys) ? body.keys : []).map((k) => String(k)).filter((k) => /^[TVM]:.{1,80}$/.test(k)))].slice(0, 3000);
      if (!keys.length) return mmtbJson({ success: true, data: [] });
      const { results } = await env.DB.prepare(
        `SELECT t.*, b.file_name AS batch_file FROM kho_tem t LEFT JOIN kho_tem_batches b ON b.id = t.batch_id
         WHERE t.nguon_key IN (SELECT value FROM json_each(?)) ORDER BY t.created_at, t.batch_id, t.row_no, t.copy_no`
      ).bind(JSON.stringify(keys)).all();
      return mmtbJson({ success: true, data: (results || []).map(khoTemRow) });
    }

    // ---- Khung nhập số trên app (31/10/2026): số đang điền sẵn từ đâu, ai đã nhập, số trên file của dòng phiếu ----
    const niMatch = sub.match(/^\/tem\/([A-Za-z0-9]{8})\/nhap-info$/);
    if (niMatch && method === "GET") {
      const t = await env.DB.prepare("SELECT t.*, b.file_name AS batch_file FROM kho_tem t LEFT JOIN kho_tem_batches b ON b.id = t.batch_id WHERE t.id = ?")
        .bind(niMatch[1].toUpperCase())
        .first();
      if (!t) return mmtbJson({ success: false, error: `Không tìm thấy tem ${niMatch[1].toUpperCase()}` }, 404);
      return mmtbJson({ success: true, data: await khoNhapInfo(env, t) });
    }

    // ---- Quay về đầu 1 tem đã nhập (26/11/2026): nhập lộn số → tem về chưa nhập, nhập lại (khoQuayVeDau) ----
    const qvdMatch = sub.match(/^\/tem\/([A-Za-z0-9]{8})\/quay-ve-dau$/);
    if (qvdMatch && method === "POST") {
      const cam = khoCam("nhap");
      if (cam) return cam;
      const body = await request.json().catch(() => ({}));
      const tem = await env.DB.prepare("SELECT * FROM kho_tem WHERE id = ?").bind(qvdMatch[1].toUpperCase()).first();
      if (!tem) return mmtbJson({ success: false, error: `Không tìm thấy tem ${qvdMatch[1].toUpperCase()}` }, 404);
      return khoQuayVeDau(env, ctx, user, empName, tem, body);
    }

    // ---- Tổng của mã (27/11/2026): khung Xuất ngay (trừ trên tổng mã) + khung Nhập kho (hiện tổng, sửa số tổng) ----
    const tmMatch = sub.match(/^\/tem\/([A-Za-z0-9]{8})\/(tong-ma|sua-tong)$/);
    if (tmMatch && ((tmMatch[2] === "tong-ma" && method === "GET") || (tmMatch[2] === "sua-tong" && method === "POST"))) {
      const id = tmMatch[1].toUpperCase();
      const tem = await env.DB.prepare("SELECT id, label_code, dvt FROM kho_tem WHERE id = ?").bind(id).first();
      if (!tem) return mmtbJson({ success: false, error: `Không tìm thấy tem ${id}` }, 404);
      if (tmMatch[2] === "tong-ma") return mmtbJson({ success: true, data: await khoTongMa(env, tem.label_code) });
      const cam = khoCam("nhap");
      if (cam) return cam;
      const body = await request.json().catch(() => ({}));
      const r = await khoSuaTongMa(env, user, empName, tem, body);
      const data = await khoTongMa(env, tem.label_code);
      if (r.status !== 200) return mmtbJson({ success: false, error: r.error, xungDot: !!r.xungDot || r.status === 409, data }, r.status);
      return mmtbJson({ success: true, khongDoi: !!r.khongDoi, doi: r.doi || [], data });
    }

    // ---- Nhập kho / Xuất kho 1 tem (nhập số lượng) ----
    const moveMatch = sub.match(/^\/tem\/([A-Za-z0-9]{8})\/(nhap|xuat)$/);
    if (moveMatch && method === "POST") {
      const id = moveMatch[1].toUpperCase();
      const isNhap = moveMatch[2] === "nhap";
      const cam = khoCam(isNhap ? "nhap" : "xuat");
      if (cam) return cam;
      const body = await request.json().catch(() => ({}));
      const qty = khoNum(body.soLuong);
      if (!(qty > 0) || qty > 1e9) return mmtbJson({ success: false, error: "Số lượng phải lớn hơn 0" }, 400);
      const tem = await env.DB.prepare("SELECT * FROM kho_tem WHERE id = ?").bind(id).first();
      if (!tem) return mmtbJson({ success: false, error: `Không tìm thấy tem ${id}` }, 404);
      // App (31/10/2026): nhập kèm số màn hình thấy lúc mở (thay) — chống ghi đè với web / máy khác; tem đã nhập thì chỉ "sửa số
      // đã nhập" (sua), không cộng dồn. App cũ không gửi thay → giữ cách cũ.
      if (isNhap && body.thay && typeof body.thay === "object") return khoNhapApp(env, ctx, user, empName, tem, qty, body);
      // Tem mới thay tem tồn đầu kỳ (21/11/2026): đường nhập cũ không có chọn "thay / cây mới" → không lưu.
      if (isNhap && !(Number(tem.nhap_total) > 0)) {
        const chan = await khoChanNhapThieuChon(env, id);
        if (chan) return mmtbJson({ success: false, error: chan }, 409);
      }
      // Xuất theo phiếu đã duyệt (cảnh báo tính trước khi trừ tồn — đã xuất trước lượt này) hoặc xuất ngay không theo phiếu
      // (4/11/2026: px = null, không cảnh báo).
      const cho = isNhap ? null : await khoChoXuat(env, body);
      if (cho && cho.loi) return mmtbJson({ success: false, error: cho.loi }, 400);
      const px = cho && cho.phieu;
      const canhBao = px ? (await khoCanhBaoXuat(env, px.id, [{ ma: tem.label_code, qty, dvt: tem.dvt }], px.loai === "YC" ? "yêu cầu" : "định mức"))[0] : "";
      const updated = isNhap
        ? await env.DB.prepare(
            "UPDATE kho_tem SET nhap_total = ROUND(nhap_total + ?, 3), ton = ROUND(ton + ?, 3), updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING *"
          ).bind(qty, qty, id).first()
        : await env.DB.prepare(
            "UPDATE kho_tem SET xuat_total = ROUND(xuat_total + ?, 3), ton = ROUND(ton - ?, 3), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND ton >= ? RETURNING *"
          ).bind(qty, qty, id, qty).first();
      if (!updated) {
        const now = await env.DB.prepare("SELECT ton, dvt FROM kho_tem WHERE id = ?").bind(id).first();
        return mmtbJson({ success: false, error: `Không đủ tồn để xuất — tem ${id} chỉ còn ${khoNum(now && now.ton)} ${(now && now.dvt) || ""}`.trim() }, 409);
      }
      await env.DB.prepare(
        "INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, emp_code, emp_name, phieu_xuat_id, noi_nhan, canh_bao) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(
        crypto.randomUUID(),
        id,
        isNhap ? "NHAP" : "XUAT",
        qty,
        khoNum(updated.ton),
        updated.vi_tri || null,
        khoGhiNguoi(body.ghiChu, 300),
        user.empCode,
        empName,
        px ? px.id : null,
        cho ? cho.noiNhan || null : null,
        canhBao || null
      ).run();
      const trangThai = px ? await khoPhieuSauXuat(env, px.id) : null;
      const chiTiet = `${khoSoLe(qty)} ${updated.dvt || ""}`.trim() + `, tem ${id}`;
      if (isNhap) {
        khoBaoNhap(env, ctx, user, empName, [updated], chiTiet);
        khoPnSauNhap(env, ctx, user, empName, [updated]);
      }
      else khoBaoXuat(env, ctx, user, empName, px, cho.noiNhan, [updated], [canhBao], `${updated.label_code} ${chiTiet}`, trangThai);
      return mmtbJson({
        success: true,
        data: khoTemRow(updated),
        canhBao: canhBao || "",
        phieu: px ? { id: px.id, maPhieu: px.ma_phieu, trangThai } : null,
      });
    }

    // ---- Quét nhiều tem 1 lần trên điện thoại: Nhập kho / Xuất kho / Cất vào kệ (danh sách chờ → bấm xác nhận) ----
    const nhieuMatch = sub.match(/^\/tem\/nhieu\/(nhap|xuat|chuyen)$/);
    if (nhieuMatch && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const kind = nhieuMatch[1];
      // Chuyển tem lạ về kệ đang kiểm kê (có phienId) là việc của người kiểm kê.
      const cam = kind === "chuyen" ? (body.phienId ? khoCam("chuyen", "kiemke") : khoCam("chuyen")) : khoCam(kind);
      if (cam) return cam;
      if (kind === "chuyen") {
        const ids = khoTemIdList(body.temIds);
        if (!ids.length) return mmtbJson({ success: false, error: "Chưa có tem nào để cất" }, 400);
        const dich = await khoDichChuyen(env, user, body);
        if (!dich) return mmtbJson({ success: false, error: "Vui lòng chọn vị trí mới" }, 400);
        const { target, tang, o } = dich;
        const note = khoGhiNguoi(body.ghiChu, 200);
        const phienId = /^[0-9a-f-]{36}$/.test(String(body.phienId || "")) ? String(body.phienId) : null;
        const pre = await khoTemsByIds(env, ids);
        const skipped = [];
        const moving = [];
        for (const id of ids) {
          const t = pre.get(id);
          const cho = t && khoChoMoi(t.vi_tri, target.ten, tang, o);
          if (!t) skipped.push({ temId: id, reason: `Không tìm thấy tem ${id}` });
          // Tem đã ở đúng chỗ đó (không chọn tầng / ô mà tem đã trong kệ = giữ nguyên chỗ cũ, kể cả tầng / ô).
          else if (!cho) skipped.push({ temId: id, reason: `Đã ở ${t.vi_tri}` });
          else moving.push({ id, from: t.vi_tri || "", cho, ton: t.ton });
        }
        const bao = [dich.bao, moving.length ? await khoTangOMoi(env, target, tang, o) : null];
        const stmts = moving.flatMap((m) => [
          env.DB.prepare("UPDATE kho_tem SET vi_tri = ?, ghi_chu_vt = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING *").bind(m.cho, m.id),
          env.DB.prepare(
            "INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, phien_id, emp_code, emp_name) VALUES (?, ?, 'CHUYEN', NULL, ?, ?, ?, ?, ?, ?)"
          ).bind(crypto.randomUUID(), m.id, khoNum(m.ton), m.cho, `Từ ${m.from || "chưa có vị trí"}${note ? `. ${note}` : ""}`, phienId, user.empCode, empName),
        ]);
        const res = stmts.length ? await env.DB.batch(stmts) : [];
        khoKeThayDoi(env, ctx, user, target.id, bao.filter(Boolean).join("; "));
        // Cất vào kệ / chuyển (không tính chuyển trong lúc kiểm kê) → nhóm quản trị.
        if (moving.length && !phienId) {
          const toTen = khoGhepViTri(target.ten, tang, o);
          khoBaoViec(env, ctx, user, () => khoNhomQuanTri(env), {
            loai: "chuyen",
            tieuDe: `Cất ${moving.length} tem vào ${toTen}`,
            noiDung: `${khoDsMa(moving.map((m) => (pre.get(m.id) || {}).label_code))} (${empName})`,
            link: `/kho?k=${target.id}`,
          });
        }
        const moved = moving.map((m, i) => {
          const row = (res[i * 2] && res[i * 2].results && res[i * 2].results[0]) || { ...pre.get(m.id), vi_tri: m.cho };
          return { tem: khoTemRow(row), from: m.from };
        });
        return mmtbJson({ success: true, data: { to: khoGhepViTri(target.ten, tang, o), moved, skipped } });
      }
      const isNhap = kind === "nhap";
      const ghiChu = khoGhiNguoi(body.ghiChu, 300);
      const items = [];
      for (const it of Array.isArray(body.items) ? body.items : []) {
        const id = String((it && it.temId) || "").trim().toUpperCase();
        if (KHO_TEM_ID_RE.test(id) && !items.some((x) => x.id === id)) items.push({ id, qty: khoNum(it.soLuong) });
        if (items.length >= 300) break;
      }
      if (!items.length) return mmtbJson({ success: false, error: `Chưa có tem nào để ${isNhap ? "nhập" : "xuất"}` }, 400);
      // Xuất theo phiếu đã duyệt, hoặc không theo phiếu (4/11/2026: px = null).
      const cho = isNhap ? null : await khoChoXuat(env, body);
      if (cho && cho.loi) return mmtbJson({ success: false, error: cho.loi }, 400);
      const px = cho && cho.phieu;
      const pre = await khoTemsByIds(env, items.map((x) => x.id));
      // Tem mới thay tem tồn đầu kỳ (21/11/2026): quét nhiều tem không có chọn "thay / cây mới" → bỏ qua, quét từng tem.
      const canChon = isNhap ? await khoTemCuChoThay(env, items.map((x) => x.id)) : new Map();
      const skipped = [];
      const applied = [];
      for (const it of items) {
        const t = pre.get(it.id);
        const cc = canChon.get(it.id);
        if (!t) skipped.push({ temId: it.id, reason: `Không tìm thấy tem ${it.id}` });
        else if (cc) skipped.push({ temId: it.id, reason: `Mã còn tồn đầu kỳ ${khoSoLe(cc.cu[0].ton)} ${cc.cu[0].dvt} (tem cũ ${cc.cu[0].id}) — quét tem này ở chế độ 1 tem để chọn thay tem cũ / cây mới` });
        else if (!(it.qty > 0) || it.qty > 1e9) skipped.push({ temId: it.id, reason: "Số lượng phải lớn hơn 0" });
        else if (isNhap && Number(t.nhap_total) > 0) skipped.push({ temId: it.id, reason: "Tem đã nhập kho rồi" });
        else if (!isNhap && Number(t.ton) < it.qty) skipped.push({ temId: it.id, reason: `Không đủ tồn, tem chỉ còn ${khoNum(t.ton)} ${t.dvt || ""}`.trim() });
        else applied.push(it);
      }
      // Cảnh báo theo thứ tự lượt (cộng dồn cả các tem cùng mã trong lần lưu này).
      const canhBao = px
        ? await khoCanhBaoXuat(env, px.id, applied.map((it) => ({ ma: pre.get(it.id).label_code, qty: it.qty, dvt: pre.get(it.id).dvt })), px.loai === "YC" ? "yêu cầu" : "định mức")
        : applied.map(() => "");
      const stmts = [];
      applied.forEach((it, i) => {
        // Ghi giao dịch trước (đọc tồn cũ) rồi mới sửa tem — 2 lệnh cùng điều kiện nên cùng chạy hoặc cùng bỏ qua.
        const guard = isNhap ? "nhap_total = 0" : "ton >= ?";
        const guardBind = isNhap ? [] : [it.qty];
        stmts.push(
          env.DB.prepare(
            `INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, emp_code, emp_name, phieu_xuat_id, noi_nhan, canh_bao)
             SELECT ?, id, ?, ?, ROUND(ton ${isNhap ? "+" : "-"} ?, 3), vi_tri, ?, ?, ?, ?, ?, ? FROM kho_tem WHERE id = ? AND ${guard}`
          ).bind(
            crypto.randomUUID(),
            isNhap ? "NHAP" : "XUAT",
            it.qty,
            it.qty,
            ghiChu,
            user.empCode,
            empName,
            px ? px.id : null,
            cho ? cho.noiNhan || null : null,
            canhBao[i] || null,
            it.id,
            ...guardBind
          ),
          env.DB.prepare(
            isNhap
              ? "UPDATE kho_tem SET nhap_total = ROUND(nhap_total + ?, 3), ton = ROUND(ton + ?, 3), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND nhap_total = 0"
              : "UPDATE kho_tem SET xuat_total = ROUND(xuat_total + ?, 3), ton = ROUND(ton - ?, 3), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND ton >= ?"
          ).bind(it.qty, it.qty, it.id, ...guardBind)
        );
      });
      const res = stmts.length ? await env.DB.batch(stmts) : [];
      const doneIds = [];
      const doneCanhBao = {};
      applied.forEach((it, i) => {
        const r = res[i * 2 + 1];
        if (r && r.meta && r.meta.changes) {
          doneIds.push(it.id);
          if (canhBao[i]) doneCanhBao[it.id] = canhBao[i];
        } else skipped.push({ temId: it.id, reason: "Tem vừa thay đổi ở máy khác, quét lại để xem" });
      });
      const after = await khoTemsByIds(env, doneIds);
      const trangThai = px && doneIds.length ? await khoPhieuSauXuat(env, px.id) : px ? px.trang_thai : null;
      const temXong = doneIds.map((id) => after.get(id)).filter(Boolean);
      if (isNhap) {
        khoBaoNhap(env, ctx, user, empName, temXong);
        khoPnSauNhap(env, ctx, user, empName, temXong);
      }
      else {
        // Xuất ngay không theo phiếu (27/11/2026: app xuất trên tổng mã đi đường nhiều tem) — tin Zalo vẫn ghi số lượng như xuất 1 tem:
        // "<mã> 15 M (2 tem)".
        const theoMa = new Map();
        for (const it of applied.filter((x) => doneIds.includes(x.id))) {
          const t = pre.get(it.id);
          const k = `${t.label_code}|${t.dvt || ""}`;
          const x = theoMa.get(k) || { ma: t.label_code, dvt: t.dvt || "", sl: 0, n: 0 };
          x.sl = khoR3(x.sl + it.qty);
          x.n += 1;
          theoMa.set(k, x);
        }
        const chiTiet = px ? "" : [...theoMa.values()].map((x) => `${x.ma} ${khoSoLe(x.sl)} ${x.dvt}`.trim() + (x.n > 1 ? ` (${x.n} tem)` : "")).join(", ");
        khoBaoXuat(env, ctx, user, empName, px, cho.noiNhan, temXong, doneIds.map((id) => doneCanhBao[id] || ""), chiTiet, trangThai);
      }
      return mmtbJson({
        success: true,
        data: {
          done: doneIds.map((id) => khoTemRow(after.get(id))),
          skipped,
          canhBao: doneCanhBao,
          phieu: px ? { id: px.id, maPhieu: px.ma_phieu, trangThai } : null,
        },
      });
    }

    // ---- Tồn kho gộp theo mã trên tem (trang Tồn kho trên điện thoại) ----
    if (sub === "/ton-kho" && method === "GET") {
      const where = [];
      const binds = [];
      const q = String(searchParams.get("q") || "").trim();
      if (q) {
        where.push("(id LIKE ? OR label_code LIKE ? OR ten_vat_tu LIKE ? OR vi_tri LIKE ? OR so_po LIKE ? OR nha_cung_cap LIKE ? OR ncc_ma LIKE ? OR mau LIKE ?)");
        const like = `%${q}%`;
        binds.push(like.toUpperCase(), like.toUpperCase(), like, like, like, like, like, like);
      }
      const trangThai = searchParams.get("trangThai") || "trong-kho";
      const having = trangThai === "trong-kho" ? "HAVING SUM(ton) > 0" : trangThai === "cho-nhap" ? "HAVING SUM(CASE WHEN nhap_total = 0 THEN 1 ELSE 0 END) > 0" : "";
      const { results } = await env.DB.prepare(
        `SELECT label_code, MAX(ten_vat_tu) AS ten_vat_tu, dvt, ROUND(SUM(ton), 3) AS ton, COUNT(*) AS tem_count,
           SUM(CASE WHEN ton > 0 THEN 1 ELSE 0 END) AS tem_con,
           SUM(CASE WHEN nhap_total = 0 THEN 1 ELSE 0 END) AS cho_nhap,
           GROUP_CONCAT(DISTINCT CASE WHEN ton > 0 OR nhap_total = 0 THEN vi_tri END) AS vi_tris
         FROM kho_tem ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
         GROUP BY label_code, dvt ${having} ORDER BY label_code LIMIT 300`
      ).bind(...binds).all();
      return mmtbJson({
        success: true,
        data: (results || []).map((r) => ({
          labelCode: r.label_code,
          tenVatTu: r.ten_vat_tu || "",
          dvt: r.dvt || "",
          ton: khoNum(r.ton),
          temCount: Number(r.tem_count || 0),
          temCon: Number(r.tem_con || 0),
          choNhap: Number(r.cho_nhap || 0),
          viTris: String(r.vi_tris || "").split(",").filter(Boolean).sort(),
        })),
      });
    }

    // ---- Mã chưa vào kệ (trang Tồn kho trên điện thoại, 26/10/2026): dòng danh mục tồn kho chưa có vị trí, bỏ mã đã có tem
    // nằm trong kệ (còn hàng / chờ nhập). Gộp theo mã: số lô, tổng số lượng; tem của mã chưa cất kệ thì đếm riêng. ----
    if (sub === "/chua-vao-ke" && method === "GET") {
      const tokens = String(searchParams.get("q") || "").split(/\s+/).map(khoTimPart).filter(Boolean).slice(0, 6);
      const limit = Math.min(300, Math.max(1, parseInt(searchParams.get("limit") || "100", 10) || 100));
      const offset = Math.min(100000, Math.max(0, parseInt(searchParams.get("offset") || "0", 10) || 0));
      const base = [
        "k.vi_tri IS NULL",
        "NOT EXISTS (SELECT 1 FROM kho_tem t WHERE t.label_code = k.ma AND COALESCE(t.vi_tri, '') != '' AND (t.ton > 0 OR t.nhap_total = 0))",
      ];
      const where = [...base, ...tokens.map(() => "k.tim LIKE ?")];
      const binds = tokens.map((t) => `%${t}%`);
      const nhom = String(searchParams.get("nhom") || "").toUpperCase();
      const whereAll = [...where];
      const bindsAll = [...binds];
      if (KHO_NHOM_VT.includes(nhom)) {
        where.push(`${khoNhomVtSql("k.ma")} = ?`);
        binds.push(nhom);
      }
      const [list, total, nhoms] = await Promise.all([
        env.DB.prepare(
          `SELECT k.ma, MAX(k.ten) AS ten, MAX(k.dvt) AS dvt, ROUND(SUM(k.so_luong), 3) AS so_luong, COUNT(*) AS so_lo,
             MAX(k.ncc_ma) AS ncc_ma, MAX(k.ncc_ten) AS ncc_ten, MAX(k.mau) AS mau, MAX(k.ngay_nhap) AS ngay_nhap
           FROM kho_ton_kho k WHERE ${where.join(" AND ")} GROUP BY k.ma ORDER BY k.ma LIMIT ? OFFSET ?`
        ).bind(...binds, limit, offset).all(),
        env.DB.prepare(`SELECT COUNT(DISTINCT k.ma) AS n FROM kho_ton_kho k WHERE ${where.join(" AND ")}`).bind(...binds).first(),
        env.DB.prepare(
          `SELECT ${khoNhomVtSql("k.ma")} AS nhom_hang, COUNT(DISTINCT k.ma) AS n FROM kho_ton_kho k WHERE ${whereAll.join(" AND ")} GROUP BY nhom_hang ORDER BY n DESC`
        ).bind(...bindsAll).all(),
      ]);
      const rows = list.results || [];
      const choCat = new Map();
      if (rows.length) {
        const c = await env.DB.prepare(
          `SELECT label_code, COUNT(*) AS n FROM kho_tem WHERE label_code IN (SELECT value FROM json_each(?))
             AND COALESCE(vi_tri, '') = '' AND (ton > 0 OR nhap_total = 0) GROUP BY label_code`
        ).bind(JSON.stringify(rows.map((r) => r.ma))).all();
        for (const r of c.results || []) choCat.set(r.label_code, Number(r.n || 0));
      }
      const tong = Number((total && total.n) || 0);
      return mmtbJson({
        success: true,
        data: rows.map((r) => ({
          ma: r.ma,
          ten: r.ten || "",
          dvt: r.dvt || "",
          soLuong: r.so_luong == null ? null : khoNum(r.so_luong),
          soLo: Number(r.so_lo || 0),
          nccMa: r.ncc_ma || "",
          nccTen: r.ncc_ten || "",
          mau: r.mau || "",
          ngayNhap: r.ngay_nhap || "",
          temChuaCat: choCat.get(r.ma) || 0,
        })),
        total: tong,
        more: offset + rows.length < tong,
        nhoms: (nhoms.results || []).map((t) => ({ nhom: t.nhom_hang, n: Number(t.n || 0) })),
      });
    }

    // ---- Chuyển 1 tem sang vị trí khác (cất vào kệ / sửa vị trí khi kiểm kê) — không đổi tồn ----
    const chuyenMatch = sub.match(/^\/tem\/([A-Za-z0-9]{8})\/chuyen$/);
    if (chuyenMatch && method === "POST") {
      const id = chuyenMatch[1].toUpperCase();
      const body = await request.json().catch(() => ({}));
      const cam = body.phienId ? khoCam("chuyen", "kiemke") : khoCam("chuyen");
      if (cam) return cam;
      const tem = await env.DB.prepare("SELECT * FROM kho_tem WHERE id = ?").bind(id).first();
      if (!tem) return mmtbJson({ success: false, error: `Không tìm thấy tem ${id}` }, 404);
      const dich = await khoDichChuyen(env, user, body);
      if (!dich) return mmtbJson({ success: false, error: "Vui lòng chọn vị trí mới" }, 400);
      const { target, tang, o } = dich;
      const from = tem.vi_tri || "";
      const cho = khoChoMoi(from, target.ten, tang, o);
      if (!cho) return mmtbJson({ success: false, error: `Tem ${tem.label_code} (${id}) đã ở ${from}` }, 409);
      const note = khoGhiNguoi(body.ghiChu, 200);
      const phienId = /^[0-9a-f-]{36}$/.test(String(body.phienId || "")) ? String(body.phienId) : null;
      const baoTangO = await khoTangOMoi(env, target, tang, o);
      const [updated] = await env.DB.batch([
        env.DB.prepare("UPDATE kho_tem SET vi_tri = ?, ghi_chu_vt = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING *").bind(cho, id),
        env.DB.prepare(
          "INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, phien_id, emp_code, emp_name) VALUES (?, ?, 'CHUYEN', NULL, ?, ?, ?, ?, ?, ?)"
        ).bind(crypto.randomUUID(), id, khoNum(tem.ton), cho, `Từ ${from || "chưa có vị trí"}${note ? `. ${note}` : ""}`, phienId, user.empCode, empName),
      ]);
      khoKeThayDoi(env, ctx, user, target.id, [dich.bao, baoTangO].filter(Boolean).join("; "));
      if (!phienId) {
        khoBaoViec(env, ctx, user, () => khoNhomQuanTri(env), {
          loai: "chuyen",
          tieuDe: `Chuyển ${tem.label_code} vào ${cho}`,
          noiDung: `Tem ${id}, từ ${from || "chưa có vị trí"} (${empName})`,
          link: `/kho?k=${target.id}`,
        });
      }
      const row = (updated && updated.results && updated.results[0]) || { ...tem, vi_tri: cho };
      return mmtbJson({ success: true, data: { tem: khoTemRow(row), from, to: cho } });
    }

    // ---- Xuất theo phiếu / SO (30/10/2026): nơi nhận, SO, phiếu xuất ----
    // Web: ai vào web kho cũng xem; lập / sửa / duyệt / đóng / xoá phiếu và tải file SO cần quyền "phieu" (hoặc nhóm quản
    // trị). App điện thoại: người có quyền Xuất kho xem phiếu để xuất. Nơi nhận: nhóm quản trị thêm / sửa / xoá.
    if (sub === "/noi-nhan" && method === "GET") {
      const { results } = await env.DB.prepare("SELECT * FROM kho_noi_nhan ORDER BY ten_key").all();
      return mmtbJson({ success: true, data: (results || []).map((r) => ({ id: r.id, ten: r.ten })) });
    }
    if (sub === "/noi-nhan" || sub.startsWith("/noi-nhan/")) {
      if (!user.isExecutiveOrAdmin) return mmtbJson({ success: false, error: "Chỉ nhóm quản trị được sửa danh sách nơi nhận" }, 403);
      const body = method === "DELETE" ? {} : await request.json().catch(() => ({}));
      const ten = khoViTriName(body.ten);
      const nm = sub.match(/^\/noi-nhan\/([0-9a-f-]{36})$/);
      if ((sub === "/noi-nhan" && method === "POST") || (nm && method === "PATCH")) {
        if (!ten) return mmtbJson({ success: false, error: "Nhập tên nơi nhận, ví dụ Bồi dán" }, 400);
        const dup = await env.DB.prepare("SELECT id, ten FROM kho_noi_nhan WHERE ten_key = ?").bind(ten.toLowerCase()).first();
        if (dup && (!nm || dup.id !== nm[1])) return mmtbJson({ success: false, error: `Đã có nơi nhận ${dup.ten}` }, 409);
        if (nm) await env.DB.prepare("UPDATE kho_noi_nhan SET ten = ?, ten_key = ? WHERE id = ?").bind(ten, ten.toLowerCase(), nm[1]).run();
        else await env.DB.prepare("INSERT INTO kho_noi_nhan (id, ten, ten_key, created_by_name) VALUES (?, ?, ?, ?)").bind(crypto.randomUUID(), ten, ten.toLowerCase(), empName).run();
        const row = await env.DB.prepare("SELECT * FROM kho_noi_nhan WHERE ten_key = ?").bind(ten.toLowerCase()).first();
        return mmtbJson({ success: true, data: { id: row.id, ten: row.ten } });
      }
      if (nm && method === "DELETE") {
        await env.DB.prepare("DELETE FROM kho_noi_nhan WHERE id = ?").bind(nm[1]).run();
        return mmtbJson({ success: true, data: { id: nm[1] } });
      }
      return mmtbJson({ success: false, error: "Không tìm thấy" }, 404);
    }

    if (sub === "/so" && method === "GET") {
      const q = String(searchParams.get("q") || "").trim();
      const ma = String(searchParams.get("ma") || "").trim().toUpperCase();
      const like = `%${q}%`;
      const { results } = await env.DB.prepare(
        `SELECT s.*, (SELECT COUNT(*) FROM kho_so_vat_tu v WHERE v.so = s.so) AS so_ma,
                CASE WHEN ? != '' AND EXISTS (SELECT 1 FROM kho_so_vat_tu v WHERE v.so = s.so AND v.ma = ?) THEN 1 ELSE 0 END AS dung_ma
         FROM kho_so s WHERE (? = '' OR s.so LIKE ? OR s.project LIKE ? OR s.mau_giay LIKE ?)
         ORDER BY dung_ma DESC, COALESCE(s.etd, '') DESC, s.so LIMIT 500`
      ).bind(ma, ma, q, like.toUpperCase(), like, like).all();
      return mmtbJson({ success: true, data: (results || []).map(khoSoRow) });
    }
    // Tải file VTM / Spec sheet (đọc sẵn ở trình duyệt): tải thêm — SO mới thêm vào, SO đã có thì cập nhật thông tin + thay
    // toàn bộ vật tư của SO đó theo file; SO không có trong file giữ nguyên.
    if (sub === "/so/tai-file" && method === "POST") {
      if (!(await khoCoQuyenPhieu(env, user))) return mmtbJson({ success: false, error: "Chỉ người có quyền Lập / duyệt phiếu xuất được tải file SO" }, 403);
      const body = await request.json().catch(() => ({}));
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 30000) : [];
      const fileName = khoText(body.fileName, 200);
      const soMap = new Map();
      let nhan = 0;
      for (const r of rows) {
        const so = khoSoChuan(r && r.so);
        const ma = String((r && r.ma) || "").replace(/\s+/g, "").toUpperCase();
        if (!khoSoHopLe(so) || !KHO_MA_SAP_RE.test(ma)) continue;
        nhan++;
        let s = soMap.get(so);
        if (!s) {
          const etd = String(r.etd || "");
          s = { so, project: khoText(r.project, 120), mau_giay: khoText(r.mauGiay, 80), so_doi: khoNum(r.soDoi) || null, etd: /^\d{4}-\d{2}-\d{2}$/.test(etd) ? etd : null, mua: khoText(r.mua, 20), loai_mau: khoText(r.loaiMau, 40), vt: new Map() };
          soMap.set(so, s);
        }
        const v = s.vt.get(ma) || { so, ma, ten: "", dvt: "", dinh_muc: 0, ct: [] };
        v.ten = v.ten || khoText(r.ten, 200);
        v.dvt = v.dvt || khoText(r.dvt, 20);
        const dm = khoNum(r.dinhMuc);
        if (dm > 0 && dm < 1e7) v.dinh_muc = Math.round((v.dinh_muc + dm) * 1000) / 1000;
        const ct = khoText(r.chiTiet, 120);
        if (ct && !v.ct.includes(ct)) v.ct.push(ct);
        s.vt.set(ma, v);
      }
      if (!soMap.size) return mmtbJson({ success: false, error: "Không đọc được dòng nào có SO# và mã SAP (MTR CODE)" }, 400);
      const soList = [...soMap.values()];
      const soIds = JSON.stringify(soList.map((s) => s.so));
      const daCo = await env.DB.prepare("SELECT COUNT(*) AS n FROM kho_so WHERE so IN (SELECT value FROM json_each(?))").bind(soIds).first();
      const head = soList.map(({ vt, ...h }) => h);
      const vt = soList.flatMap((s) => [...s.vt.values()].map(({ ct, ...v }) => ({ ...v, chi_tiet: ct.join(", ").slice(0, 300) })));
      const j = (f) => `json_extract(value, '$.${f}')`;
      const stmts = [
        env.DB.prepare(
          `INSERT INTO kho_so (so, project, mau_giay, so_doi, etd, mua, loai_mau, nguon, file_name, updated_by_name, updated_at)
           SELECT ${j("so")}, ${j("project")}, ${j("mau_giay")}, ${j("so_doi")}, ${j("etd")}, ${j("mua")}, ${j("loai_mau")}, 'FILE', ?, ?, CURRENT_TIMESTAMP
           FROM json_each(?) WHERE true
           ON CONFLICT(so) DO UPDATE SET project = excluded.project, mau_giay = excluded.mau_giay, so_doi = excluded.so_doi, etd = excluded.etd,
             mua = excluded.mua, loai_mau = excluded.loai_mau, nguon = 'FILE', file_name = excluded.file_name,
             updated_by_name = excluded.updated_by_name, updated_at = CURRENT_TIMESTAMP`
        ).bind(fileName, empName, JSON.stringify(head)),
        env.DB.prepare("DELETE FROM kho_so_vat_tu WHERE so IN (SELECT value FROM json_each(?))").bind(soIds),
      ];
      for (let i = 0; i < vt.length; i += 800) {
        stmts.push(
          env.DB.prepare(
            `INSERT INTO kho_so_vat_tu (so, ma, ten, dvt, dinh_muc, chi_tiet)
             SELECT ${j("so")}, ${j("ma")}, ${j("ten")}, ${j("dvt")}, ${j("dinh_muc")}, ${j("chi_tiet")} FROM json_each(?)`
          ).bind(JSON.stringify(vt.slice(i, i + 800)))
        );
      }
      stmts.push(
        env.DB.prepare("INSERT INTO kho_danh_muc_file (id, loai, file_name, so_dong, so_moi, created_by_emp, created_by_name) VALUES (?, 'SO', ?, ?, ?, ?, ?)").bind(
          crypto.randomUUID(),
          fileName,
          vt.length,
          soList.length - Number((daCo && daCo.n) || 0),
          user.empCode,
          empName
        )
      );
      await env.DB.batch(stmts);
      return mmtbJson({
        success: true,
        data: { soSo: soList.length, soMoi: soList.length - Number((daCo && daCo.n) || 0), soMa: vt.length, soDongDoc: nhan, boQua: rows.length - nhan },
      });
    }
    const soMatch = sub.match(/^\/so\/([^/]+)$/);
    if (soMatch && method === "GET") {
      const so = khoSoChuan(decodeURIComponent(soMatch[1]));
      const s = await env.DB.prepare("SELECT * FROM kho_so WHERE so = ?").bind(so).first();
      if (!s) return mmtbJson({ success: false, error: `Chưa có SO ${so}` }, 404);
      const { results } = await env.DB.prepare("SELECT * FROM kho_so_vat_tu WHERE so = ? ORDER BY ma").bind(so).all();
      return mmtbJson({
        success: true,
        data: { ...khoSoRow(s), vatTu: (results || []).map((v) => ({ ma: v.ma, ten: v.ten || "", dvt: v.dvt || "", dinhMuc: khoNum(v.dinh_muc), chiTiet: v.chi_tiet || "" })) },
      });
    }

    if (sub === "/phieu-xuat" && method === "GET") {
      if (mobile) {
        const cam = khoCam("xuat");
        if (cam) return cam;
      }
      const where = [];
      const binds = [];
      const tt = searchParams.get("trangThai");
      // Loại phiếu (4/11/2026): YC = yêu cầu xuất, SO = theo SO; link /chung-tu và /duyet-xuat chỉ thấy yêu cầu xuất.
      const loai = chungTu || duyetXuat ? "YC" : searchParams.get("loai");
      if (loai === "YC") where.push("p.loai = 'YC'");
      else if (loai === "SO") where.push("COALESCE(p.loai, 'SO') <> 'YC'");
      // mo=1: phiếu kho đang xuất được (đã duyệt, chưa xuất đủ / chưa đóng) — màn chọn phiếu trên app.
      if (searchParams.get("mo") === "1") where.push("p.trang_thai = 'DA_DUYET'");
      else if (KHO_PX_TT.includes(tt)) {
        where.push("p.trang_thai = ?");
        binds.push(tt);
      }
      const q = String(searchParams.get("q") || "").trim();
      if (q) {
        where.push("(p.ma_phieu LIKE ? OR p.so LIKE ? OR p.project LIKE ? OR p.don_vi_nhan LIKE ? OR p.ly_do LIKE ? OR p.so_xk_sap LIKE ? OR p.created_by_name LIKE ?)");
        const like = `%${q}%`;
        binds.push(like.toUpperCase(), like.toUpperCase(), like, like, like, like, like);
      }
      const ma = String(searchParams.get("ma") || "").trim().toUpperCase();
      const { results } = await env.DB.prepare(
        `SELECT p.*, EXISTS (SELECT 1 FROM kho_giao_dich g WHERE g.phieu_xuat_id = p.id AND g.loai = 'XUAT') AS co_xuat,
                (SELECT v.ma_phieu FROM kho_phieu_xuat v WHERE v.id = p.gop_vao_id) AS gop_vao_ma,
                CASE WHEN ? != '' AND EXISTS (SELECT 1 FROM kho_phieu_xuat_dong d WHERE d.phieu_id = p.id AND d.ma = ?) THEN 1 ELSE 0 END AS co_ma
         FROM kho_phieu_xuat p ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY co_ma DESC, CASE p.trang_thai WHEN 'NHAP' THEN 0 WHEN 'TRA_LAI' THEN 1 WHEN 'DA_DUYET' THEN 2 WHEN 'DA_XUAT_DU' THEN 3 ELSE 4 END,
           CASE WHEN p.trang_thai = 'NHAP' THEN COALESCE(p.uu_tien, 1000000000) ELSE 0 END, CASE WHEN p.trang_thai = 'NHAP' THEN COALESCE(p.ngay_xuat, '9999-12-31') ELSE '' END,
           p.created_at DESC
         LIMIT 300`
      ).bind(ma, ma, ...binds).all();
      const rows = results || [];
      const dong = await khoPhieuDong(env, rows.map((r) => r.id));
      const kemDong = searchParams.get("mo") === "1";
      return mmtbJson({
        success: true,
        data: rows.map((r) => ({ ...khoPhieuRow(r, dong.get(r.id)), coMa: !!r.co_ma, ...(kemDong ? { dong: dong.get(r.id) } : {}) })),
      });
    }
    if (sub === "/phieu-xuat" && method === "POST") {
      if (!(await khoCoQuyenPhieu(env, user))) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Lập / duyệt phiếu xuất" }, 403);
      const body = await request.json().catch(() => ({}));
      const so = khoSoChuan(body.so);
      if (!khoSoHopLe(so)) return mmtbJson({ success: false, error: "Chọn SO trong danh sách hoặc gõ SO" }, 400);
      let s = await env.DB.prepare("SELECT * FROM kho_so WHERE so = ?").bind(so).first();
      // SO gõ tay (không có trong file) — lưu lại để lần sau có trong danh sách; phiếu không có dòng sẵn, thêm mã tay.
      if (!s) {
        await env.DB.prepare("INSERT OR IGNORE INTO kho_so (so, nguon, updated_by_name) VALUES (?, 'TAY', ?)").bind(so, empName).run();
        s = { so };
      }
      const { results: vt } = await env.DB.prepare("SELECT * FROM kho_so_vat_tu WHERE so = ? AND dinh_muc > 0 ORDER BY ma").bind(so).all();
      const id = crypto.randomUUID();
      let ok = false;
      for (let i = 0; i < 3 && !ok; i++) {
        const maPhieu = await khoPhieuMa(env);
        const r = await env.DB.prepare(
          `INSERT OR IGNORE INTO kho_phieu_xuat (id, ma_phieu, so, project, mau_giay, so_doi, etd, ghi_chu, created_by_emp, created_by_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(id, maPhieu, so, s.project || null, s.mau_giay || null, s.so_doi == null ? null : s.so_doi, s.etd || null, khoText(body.ghiChu, 300), user.empCode, empName).run();
        ok = !!(r.meta && r.meta.changes);
      }
      if (!ok) return mmtbJson({ success: false, error: "Không tạo được mã phiếu, bấm lại" }, 409);
      if ((vt || []).length) {
        await env.DB.prepare(
          `INSERT INTO kho_phieu_xuat_dong (phieu_id, ma, ten, dvt, dinh_muc, thu_tu)
           SELECT ?, json_extract(value, '$.ma'), json_extract(value, '$.ten'), json_extract(value, '$.dvt'), json_extract(value, '$.dinh_muc'), CAST(key AS INTEGER) FROM json_each(?)`
        ).bind(id, JSON.stringify(vt.map((v) => ({ ma: v.ma, ten: v.ten || "", dvt: v.dvt || "", dinh_muc: khoNum(v.dinh_muc) })))).run();
      }
      const moi = await khoPhieuChiTiet(env, id);
      // Lập phiếu → người có quyền Lập / duyệt phiếu xuất + nhóm quản trị (chờ duyệt).
      khoBaoViec(env, ctx, user, async () => [await khoNguoiCoQuyen(env, "phieu"), await khoNhomQuanTri(env)], {
        loai: "phieu",
        tieuDe: `Phiếu xuất ${moi.maPhieu} chờ duyệt`,
        noiDung: `SO ${so}${moi.project ? ` (${moi.project})` : ""}, ${moi.dong.length} mã (${empName} lập)`,
        link: `/kho?v=xuat&px=${id}`,
      });
      return mmtbJson({ success: true, data: moi });
    }
    // ---- Yêu cầu xuất (4/11/2026): tải file TEMPLATE / dán dữ liệu ở link /chung-tu hoặc mục Phiếu xuất — ai vào web kho cũng tạo
    // được; chờ người có quyền Duyệt yêu cầu xuất duyệt (link /duyet-xuat hoặc mục Duyệt yêu cầu xuất), duyệt xong kho xuất trên
    // app (quét QR trên phiếu in → mỗi mã 1 ô số, máy tự trừ tem). ----
    if (sub === "/yeu-cau-xuat/goi-y" && method === "GET") {
      const [dv, ld, nn] = await Promise.all([
        env.DB.prepare("SELECT don_vi_nhan AS v, MAX(created_at) AS t FROM kho_phieu_xuat WHERE loai = 'YC' AND TRIM(COALESCE(don_vi_nhan, '')) != '' GROUP BY don_vi_nhan ORDER BY t DESC LIMIT 20").all(),
        env.DB.prepare("SELECT ly_do AS v, MAX(created_at) AS t FROM kho_phieu_xuat WHERE loai = 'YC' AND TRIM(COALESCE(ly_do, '')) != '' GROUP BY ly_do ORDER BY t DESC LIMIT 20").all(),
        env.DB.prepare("SELECT ten AS v FROM kho_noi_nhan ORDER BY ten").all(),
      ]);
      const donVi = [...new Set([...(dv.results || []), ...(nn.results || [])].map((r) => r.v))];
      return mmtbJson({ success: true, data: { donViNhan: donVi, lyDo: (ld.results || []).map((r) => r.v) } });
    }
    if (sub === "/yeu-cau-xuat" && method === "POST") {
      if (mobile) return mmtbJson({ success: false, error: "Tạo yêu cầu xuất trên web" }, 403);
      const body = await request.json().catch(() => ({}));
      const dau = khoYcDau(body);
      if (dau.loi) return mmtbJson({ success: false, error: dau.loi }, 400);
      // 5/11/2026: 1 lần tải file tạo nhiều phiếu — body.phieu = [{ dong }] (mỗi SO 1 phiếu, hoặc các SO cùng Project người tạo
      // tick gộp). body.dong (1 phiếu) vẫn nhận. Kiểm hết các phiếu trước rồi mới ghi.
      // Tối đa 50 yêu cầu / lần gửi: mỗi yêu cầu ~15 lệnh D1, giữ dưới giới hạn lệnh của 1 lần gọi Worker (kể cả bước huỷ khi lỗi).
      if (Array.isArray(body.phieu) && body.phieu.length > 50) {
        return mmtbJson({ success: false, error: `Tối đa 50 yêu cầu mỗi lần gửi (đang ${body.phieu.length}) — gộp bớt nhóm hoặc chia file rồi gửi lại` }, 400);
      }
      const nhom = Array.isArray(body.phieu) ? body.phieu.map((x) => (x && x.dong) || []) : [body.dong];
      if (!nhom.length) return mmtbJson({ success: false, error: "Chưa có phiếu nào" }, 400);
      const kqs = [];
      const soDaCo = new Map();
      for (const [i, dong] of nhom.entries()) {
        const kq = khoYcDong(dong);
        if (kq.loi) return mmtbJson({ success: false, error: nhom.length > 1 ? `Phiếu ${i + 1}: ${kq.loi}` : kq.loi }, 400);
        for (const s of kq.so) {
          if (soDaCo.has(s)) return mmtbJson({ success: false, error: `SO ${s} nằm ở 2 phiếu (${soDaCo.get(s) + 1} và ${i + 1})` }, 400);
          soDaCo.set(s, i);
        }
        kqs.push(kq);
      }
      const tao = [];
      // 02/12/2026: nhiều phiếu 1 lần (mỗi Project 1 phiếu) — lỗi giữa chừng thì xoá các phiếu vừa tạo của lần gửi này, để bấm gửi
      // lại không ra phiếu trùng.
      const daTao = [];
      // Trả true khi đã xoá hết (hoặc chưa tạo phiếu nào).
      const huy = async () => {
        if (!daTao.length) return true;
        const j = JSON.stringify(daTao);
        return env.DB.batch([
          env.DB.prepare("DELETE FROM kho_phieu_xuat_dong WHERE phieu_id IN (SELECT value FROM json_each(?))").bind(j),
          env.DB.prepare("DELETE FROM kho_phieu_xuat_ct WHERE phieu_id IN (SELECT value FROM json_each(?))").bind(j),
          env.DB.prepare("DELETE FROM kho_phieu_xuat WHERE id IN (SELECT value FROM json_each(?))").bind(j),
          env.DB.prepare("DELETE FROM kho_phieu_xuat_ngay WHERE phieu_id IN (SELECT value FROM json_each(?)) AND phieu_id NOT IN (SELECT id FROM kho_phieu_xuat)").bind(j),
        ]).then(
          () => true,
          (e) => (console.error("[kho] huỷ phiếu tạo dở", e), false)
        );
      };
      const baoDo = () => `Lỗi giữa chừng, đã tạo dở ${daTao.length} yêu cầu — ĐỪNG gửi lại, mở danh sách yêu cầu kiểm tra / xoá các yêu cầu vừa tạo`;
      try {
        for (const kq of kqs) {
          const id = crypto.randomUUID();
          let ok = false;
          let maPhieu = "";
          for (let i = 0; i < 3 && !ok; i++) {
            maPhieu = await khoPhieuMa(env, "YCX");
            const r = await env.DB.prepare(
              `INSERT OR IGNORE INTO kho_phieu_xuat (id, ma_phieu, so, loai, don_vi_nhan, ly_do, xuat_tai_kho, work_center, file_name, ghi_chu, created_by_emp, created_by_name)
               VALUES (?, ?, '', 'YC', ?, ?, 'Kho NVL SP', ?, ?, ?, ?, ?)`
            ).bind(id, maPhieu, dau.donViNhan, dau.lyDo, dau.workCenter || null, dau.fileName || null, dau.ghiChu || null, user.empCode, empName).run();
            ok = !!(r.meta && r.meta.changes);
          }
          if (!ok) {
            return (await huy())
              ? mmtbJson({ success: false, error: "Không tạo được mã phiếu, bấm gửi lại (chưa tạo phiếu nào)" }, 409)
              : mmtbJson({ success: false, error: baoDo() }, 500);
          }
          daTao.push(id);
          await env.DB.batch(await khoYcGhi(env, id, kq));
          tao.push(await khoPhieuChiTiet(env, id));
        }
      } catch (e) {
        console.error("[kho] tạo yêu cầu xuất", e);
        return mmtbJson({ success: false, error: (await huy()) ? "Lỗi khi tạo yêu cầu, chưa tạo phiếu nào — bấm gửi lại" : baoDo() }, 500);
      }
      // Tạo yêu cầu → người có quyền Duyệt yêu cầu xuất + nhóm quản trị. Nhiều phiếu cùng lúc: 1 thông báo tổng.
      const dauTien = tao[0];
      khoBaoViec(env, ctx, user, async () => [await khoNguoiCoQuyen(env, "duyet"), await khoNhomQuanTri(env)], {
        loai: "yc",
        tieuDe: tao.length > 1 ? `${tao.length} yêu cầu xuất chờ duyệt` : `Yêu cầu xuất ${dauTien.maPhieu} chờ duyệt`,
        noiDung:
          tao.length > 1
            ? `${tao.length} phiếu (${tao[0].maPhieu} … ${tao[tao.length - 1].maPhieu})${dau.fileName ? ` từ file ${dau.fileName}` : ""} (${empName} tạo)`
            : `${dauTien.so ? `SO ${dauTien.so}` : "Không SO"}${dauTien.project ? ` (${dauTien.project})` : ""}: ${dauTien.dong.length} mã (${empName} tạo)`,
        link: tao.length > 1 ? "/kho?v=xuat-yc" : `/kho?v=xuat&px=${dauTien.id}`,
      });
      return mmtbJson({ success: true, data: Array.isArray(body.phieu) ? tao : dauTien });
    }
    // ---- Tiến độ VTM (6/11/2026): tải file VTM (link /chung-tu, hoặc nhóm quản trị) từng đợt — mỗi đợt chứa trọn các SO của
    // nó: xoá dòng cũ của các SO đó rồi ghi dòng mới; đồng thời cập nhật danh mục VTM (NCU, màu, ngày về MŨ&TC). Xem: link
    // /chung-tu + web kho (tab Theo SO / Theo mã, lọc, mở chi tiết, Excel). ----
    if (sub === "/vtm-td" && method === "POST") {
      if (mobile || !(chungTu || user.isExecutiveOrAdmin)) return mmtbJson({ success: false, error: "Tải file VTM ở link chứng từ" }, 403);
      const body = await request.json().catch(() => ({}));
      const fileName = khoText(body.fileName, 200);
      const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 4000).map((r) => {
        const so = String((r && r.so) || "").replace(/\s+/g, "").toUpperCase().slice(0, 60);
        const ma = String((r && r.ma) || "").replace(/\s+/g, "").toUpperCase();
        const t = khoTdTt(r && r.eta);
        const ngay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : khoText(v, 40));
        const dm = Number(r && r.dm);
        return {
          so, stt: Number(r && r.stt) || 0, ma: KHO_MA_SAP_RE.test(ma) ? ma : "", ma_goc: KHO_MA_SAP_RE.test(ma) ? null : khoText(r && r.maGoc, 60),
          project: khoText(r.project, 80), color_giay: khoText(r.colorGiay, 40), mau_so: khoText(r.mauSo, 40), ss: khoText(r.ss, 20), etd: ngay(r.etd),
          sample: ngay(r.sample), classify: khoText(r.classify, 30), ncc_ma: khoText(r.nccMa, 20), ncc_ten: khoText(r.nccTen, 120), user_pt: khoText(r.user, 40),
          nguon_ncu: khoText(r.nguonNcu, 60), chi_tiet: khoText(r.chiTiet, 120), mo_ta: khoText(r.moTa, 200), mau: khoText(r.mau, 120), pantone: khoText(r.pantone, 60),
          dvt: khoText(r.dvt, 20), dm: Number.isFinite(dm) ? dm : null, reservation: khoText(r.reservation, 60), mu_tc: ngay(r.muTc), gc: ngay(r.gc), plm: ngay(r.plm),
          sockbed: ngay(r.sockbed), eta: ngay(r.eta), tt: t.tt, eta_ngay: t.ngay, ghi_chu: khoText(r.ghiChu, 200), file_name: fileName,
        };
      }).filter((r) => r.so);
      if (!rows.length && !body.cuoi) return mmtbJson({ success: false, error: "Đợt này không có dòng nào có SO#" }, 400);
      const sos = [...new Set(rows.map((r) => r.so))];
      const stmts = [];
      if (sos.length) stmts.push(env.DB.prepare("DELETE FROM kho_vtm_td WHERE so IN (SELECT value FROM json_each(?))").bind(JSON.stringify(sos)));
      const cot = [...KHO_TD_COT, "file_name"];
      for (let i = 0; i < rows.length; i += 400) {
        stmts.push(
          env.DB.prepare(`INSERT INTO kho_vtm_td (${cot.join(", ")}) SELECT ${cot.map((c) => `json_extract(value, '$.${c}')`).join(", ")} FROM json_each(?)`).bind(
            JSON.stringify(rows.slice(i, i + 400))
          )
        );
      }
      // Danh mục VTM: dòng có mã + ngày ở cột MŨ&TC (ngày về), NCU, màu.
      const coMa = rows.filter((r) => r.ma);
      const dm = await khoLuuVtm(env, fileName, {
        rows: coMa.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.mu_tc || "")).map((r) => ({ ma: r.ma, nccMa: r.ncc_ma, nccTen: r.ncc_ten, moTa: r.mo_ta, mau: r.mau, pantone: r.pantone, dvt: r.dvt, ngayNhap: r.mu_tc })),
        ncc: coMa.filter((r) => r.ncc_ten).map((r) => ({ ma: r.ncc_ma, ten: r.ncc_ten })),
        info: coMa.filter((r) => r.ncc_ten || r.mau).map((r) => ({ ma: r.ma, nccMa: r.ncc_ma, nccTen: r.ncc_ten, mau: r.mau, pantone: r.pantone, moTa: r.mo_ta, dvt: r.dvt })),
      });
      stmts.push(...dm.stmts);
      // Lịch sử ETA cho đánh giá NCU (19/11/2026): dòng đang về → ghi ETA (lần đầu giữ làm ETA cam kết, lần sau đổi ngày thì đếm 1
      // lần dời); dòng OK → ghi lúc file báo đã về.
      const etaMap = new Map();
      for (const r of rows) {
        if (!r.ma || r.tt !== "DANG_VE" || !r.eta_ngay) continue;
        const k = `${r.so}|${r.ma}|${r.ncc_ma || ""}`;
        const x = etaMap.get(k) || { so: r.so, ma: r.ma, ncc_ma: r.ncc_ma || "", ncc_ten: r.ncc_ten, mo_ta: r.mo_ta, mau: r.mau, dvt: r.dvt, sl: 0, etd: r.etd, eta: r.eta_ngay };
        x.sl += Number(r.dm) || 0;
        if (r.eta_ngay < x.eta) x.eta = r.eta_ngay;
        etaMap.set(k, x);
      }
      const etaDs = [...etaMap.values()];
      for (let i = 0; i < etaDs.length; i += 400) {
        stmts.push(
          env.DB.prepare(
            `INSERT INTO kho_ncc_eta (so, ma, ncc_ma, ncc_ten, mo_ta, mau, dvt, sl, etd, eta_dau, eta_cuoi)
             SELECT json_extract(value, '$.so'), json_extract(value, '$.ma'), json_extract(value, '$.ncc_ma'), json_extract(value, '$.ncc_ten'),
                    json_extract(value, '$.mo_ta'), json_extract(value, '$.mau'), json_extract(value, '$.dvt'), json_extract(value, '$.sl'),
                    json_extract(value, '$.etd'), json_extract(value, '$.eta'), json_extract(value, '$.eta') FROM json_each(?) WHERE true
             ON CONFLICT(so, ma, ncc_ma) DO UPDATE SET so_lan_doi = kho_ncc_eta.so_lan_doi + (excluded.eta_cuoi != kho_ncc_eta.eta_cuoi),
               eta_cuoi = excluded.eta_cuoi, ncc_ten = excluded.ncc_ten, mo_ta = excluded.mo_ta, mau = excluded.mau, dvt = excluded.dvt, sl = excluded.sl,
               etd = excluded.etd, ok_at = NULL, cap_nhat_at = CURRENT_TIMESTAMP`
          ).bind(JSON.stringify(etaDs.slice(i, i + 400)))
        );
      }
      const okKeys = [...new Set(rows.filter((r) => r.ma && r.tt === "OK").map((r) => `${r.so}|${r.ma}|${r.ncc_ma || ""}`))];
      if (okKeys.length) {
        stmts.push(
          env.DB.prepare("UPDATE kho_ncc_eta SET ok_at = COALESCE(ok_at, CURRENT_TIMESTAMP) WHERE so || '|' || ma || '|' || ncc_ma IN (SELECT value FROM json_each(?))").bind(
            JSON.stringify(okKeys)
          )
        );
      }
      if (body.cuoi) {
        stmts.push(
          env.DB.prepare("INSERT INTO kho_vtm_td_file (id, file_name, eta_cot, so_so, so_dong, created_by_emp, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(
            crypto.randomUUID(), fileName, khoText(body.etaCot, 60), Number(body.tongSo) || 0, Number(body.tongDong) || 0, user.empCode, empName
          )
        );
      }
      if (stmts.length) await env.DB.batch(stmts);
      return mmtbJson({ success: true, data: { soDong: rows.length, soSo: sos.length, danhMuc: dm.soDong } });
    }
    if (sub === "/vtm-td" && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Xem trên web" }, 403);
      const tab = searchParams.get("tab") === "ma" ? "ma" : "so";
      const [where, binds] = khoTdLoc(searchParams);
      const [file, demR, cap, loc, capTtR, vtChuaMaR] = await Promise.all([
        env.DB.prepare("SELECT * FROM kho_vtm_td_file ORDER BY created_at DESC LIMIT 1").first(),
        env.DB.prepare(
          `SELECT COUNT(*) AS dong, COUNT(DISTINCT so) AS so, COUNT(DISTINCT NULLIF(ma, '')) AS ma, SUM(tt = 'OK') AS ok, SUM(tt = 'DANG_VE') AS dang_ve,
             SUM(tt = 'CTT') AS ctt, SUM(tt = 'CXL') AS cxl, SUM(tt = 'CHUA') AS chua, SUM(ma = '') AS chua_ma FROM kho_vtm_td WHERE ${where}`
        ).bind(...binds).first(),
        env.DB.prepare(`SELECT so, ma, SUM(dm) AS dm FROM kho_vtm_td WHERE ${where} AND ma != '' GROUP BY so, ma`).bind(...binds).all(),
        env.DB.prepare(
          `SELECT 'project' AS k, project AS v FROM kho_vtm_td WHERE COALESCE(project, '') != '' GROUP BY project
           UNION ALL SELECT 'ncc', ncc_ten FROM kho_vtm_td WHERE COALESCE(ncc_ten, '') != '' GROUP BY ncc_ten
           UNION ALL SELECT 'user', user_pt FROM kho_vtm_td WHERE COALESCE(user_pt, '') != '' GROUP BY user_pt
           UNION ALL SELECT 'classify', classify FROM kho_vtm_td WHERE COALESCE(classify, '') != '' GROUP BY classify`
        ).all(),
        // Ô số (25/11/2026): đếm theo mã trong từng SO (1 mã trong 1 SO tính 1, dù file ghi nhiều dòng). Mã có nhiều dòng khác
        // tình trạng: lấy tình trạng chậm nhất (CXL > CTT > chưa ghi > đang về > OK).
        env.DB.prepare(
          `SELECT tt, COUNT(*) AS n FROM (
             SELECT CASE WHEN SUM(tt = 'CXL') > 0 THEN 'CXL' WHEN SUM(tt = 'CTT') > 0 THEN 'CTT' WHEN SUM(tt = 'CHUA') > 0 THEN 'CHUA'
                         WHEN SUM(tt = 'DANG_VE') > 0 THEN 'DANG_VE' ELSE 'OK' END AS tt
             FROM kho_vtm_td WHERE ${where} AND ma != '' GROUP BY so, ma) GROUP BY tt`
        ).bind(...binds).all(),
        // Vật tư chưa có mã SAP: 1 vật tư (mô tả + màu) trong 1 SO tính 1.
        env.DB.prepare(
          `SELECT COUNT(*) AS n FROM (SELECT 1 FROM kho_vtm_td WHERE ${where} AND ma = '' GROUP BY so, COALESCE(mo_ta, ''), COALESCE(mau, ''))`
        ).bind(...binds).first(),
      ]);
      const capTt = new Map(((capTtR && capTtR.results) || []).map((r) => [r.tt, Number(r.n || 0)]));
      const capR = cap.results || [];
      const mas = [...new Set(capR.map((r) => r.ma))];
      const [buoc, yc] = await Promise.all([khoTdBuoc(env, mas), khoTdYc(env)]);
      const coYc = (r) => {
        const y = yc.get(`${r.so}|${r.ma}`);
        return y && y.tao > 0;
      };
      const xuatDu = (r) => {
        const y = yc.get(`${r.so}|${r.ma}`);
        return !!y && y.daXuat > 0 && y.daXuat >= Math.max(y.duyet, khoNum(r.dm)) - 0.0005;
      };
      const coCt = (ma) => !!buoc.get(ma) && buoc.get(ma).ctSo > 0;
      const daNhap = (ma) => !!buoc.get(ma) && (buoc.get(ma).nhap > 0 || buoc.get(ma).ton > 0);
      const d = demR || {};
      const dem = {
        dong: d.dong || 0, so: d.so || 0, ma: d.ma || 0, ok: d.ok || 0, dangVe: d.dang_ve || 0, ctt: d.ctt || 0, cxl: d.cxl || 0, chua: d.chua || 0, chuaMa: d.chua_ma || 0,
        maCoCt: mas.filter(coCt).length, maDaNhap: mas.filter(daNhap).length, capCoYc: capR.filter(coYc).length, capXuatDu: capR.filter(xuatDu).length, cap: capR.length,
        capOk: capTt.get("OK") || 0, capDangVe: capTt.get("DANG_VE") || 0, capCtt: capTt.get("CTT") || 0, capCxl: capTt.get("CXL") || 0, capChua: capTt.get("CHUA") || 0,
        vtChuaMa: Number((vtChuaMaR && vtChuaMaR.n) || 0),
      };
      const locDs = { project: [], ncc: [], user: [], classify: [] };
      for (const r of loc.results || []) locDs[r.k].push(r.v);
      let ds;
      if (tab === "so") {
        const { results } = await env.DB.prepare(
          `SELECT so, MAX(project) AS project, MAX(color_giay) AS color_giay, MAX(etd) AS etd, MAX(ss) AS ss, MAX(mau_so) AS mau_so, MAX(sample) AS sample,
             COUNT(*) AS dong, COUNT(DISTINCT NULLIF(ma, '')) AS so_ma, SUM(ma = '') AS chua_ma, SUM(tt = 'OK') AS ok, SUM(tt = 'DANG_VE') AS dang_ve,
             SUM(tt = 'CTT') AS ctt, SUM(tt = 'CXL') AS cxl, SUM(tt = 'CHUA') AS chua, MIN(eta_ngay) AS eta_som, MAX(eta_ngay) AS eta_muon
           FROM kho_vtm_td WHERE ${where} GROUP BY so ORDER BY COALESCE(MAX(etd), '9999') , so LIMIT 3000`
        ).bind(...binds).all();
        const capSo = new Map();
        for (const r of capR) capSo.set(r.so, [...(capSo.get(r.so) || []), r]);
        ds = (results || []).map((r) => {
          const c = capSo.get(r.so) || [];
          return {
            so: r.so, project: r.project || "", colorGiay: r.color_giay || "", etd: r.etd || "", ss: r.ss || "", mauSo: r.mau_so || "", sample: r.sample || "",
            dong: r.dong, soMa: r.so_ma, chuaMa: r.chua_ma || 0, ok: r.ok || 0, dangVe: r.dang_ve || 0, ctt: r.ctt || 0, cxl: r.cxl || 0, chua: r.chua || 0,
            etaSom: r.eta_som || "", etaMuon: r.eta_muon || "", maCoCt: c.filter((x) => coCt(x.ma)).length, maDaNhap: c.filter((x) => daNhap(x.ma)).length,
            maCoYc: c.filter(coYc).length, maXuatDu: c.filter(xuatDu).length,
          };
        });
      } else {
        const { results } = await env.DB.prepare(
          `SELECT ma, MAX(mo_ta) AS mo_ta, MAX(ncc_ten) AS ncc_ten, MAX(dvt) AS dvt, MAX(mau) AS mau, COUNT(DISTINCT so) AS so_so, SUM(dm) AS can,
             SUM(tt = 'OK') AS ok, SUM(tt = 'DANG_VE') AS dang_ve, SUM(tt = 'CTT') AS ctt, SUM(tt = 'CXL') AS cxl, SUM(tt = 'CHUA') AS chua, MIN(eta_ngay) AS eta_som
           FROM kho_vtm_td WHERE ${where} AND ma != '' GROUP BY ma ORDER BY ma LIMIT 5000`
        ).bind(...binds).all();
        const capMa = new Map();
        for (const r of capR) capMa.set(r.ma, [...(capMa.get(r.ma) || []), r]);
        ds = (results || []).map((r) => {
          const b = buoc.get(r.ma) || {};
          const c = capMa.get(r.ma) || [];
          const y = c.map((x) => yc.get(`${x.so}|${x.ma}`)).filter(Boolean);
          return {
            ma: r.ma, moTa: r.mo_ta || "", nccTen: r.ncc_ten || "", dvt: r.dvt || "", mau: r.mau || "", soSo: r.so_so, can: khoR3(r.can),
            ok: r.ok || 0, dangVe: r.dang_ve || 0, ctt: r.ctt || 0, cxl: r.cxl || 0, chua: r.chua || 0, etaSom: r.eta_som || "",
            ctSl: b.ctSl || 0, ctDvt: b.ctDvt || "", ctSo: b.ctSo || 0, temIn: b.temIn || 0, nhap: b.nhap || 0, ton: b.ton || 0, tonDvt: b.dvt || "",
            ycTao: khoR3(y.reduce((n, x) => n + x.tao, 0)), ycDuyet: khoR3(y.reduce((n, x) => n + x.duyet, 0)), daXuat: khoR3(y.reduce((n, x) => n + x.daXuat, 0)),
            soCoYc: y.filter((x) => x.tao > 0).length,
          };
        });
      }
      const tong = await env.DB.prepare("SELECT COUNT(*) AS n FROM kho_vtm_td").first();
      return mmtbJson({
        success: true,
        data: {
          file: file ? { fileName: file.file_name, etaCot: file.eta_cot || "", soSo: file.so_so, soDong: file.so_dong, by: file.created_by_name || "", at: file.created_at } : null,
          tongDong: (tong && tong.n) || 0,
          dem,
          loc: locDs,
          ds,
        },
      });
    }
    // Chi tiết 1 SO / 1 mã, hoặc mọi dòng đang lọc (Excel).
    const tdCt = sub.match(/^\/vtm-td\/(so|ma)\/([^/]+)$/);
    if ((tdCt || sub === "/vtm-td/excel") && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Xem trên web" }, 403);
      let rows;
      if (tdCt) {
        const v = decodeURIComponent(tdCt[2]).toUpperCase();
        const [where, binds] = khoTdLoc(searchParams);
        rows = (await env.DB.prepare(`SELECT * FROM kho_vtm_td WHERE ${tdCt[1] === "so" ? "so" : "ma"} = ? AND ${where} ORDER BY so, stt`).bind(v, ...binds).all()).results || [];
      } else {
        const [where, binds] = khoTdLoc(searchParams);
        rows = (await env.DB.prepare(`SELECT * FROM kho_vtm_td WHERE ${where} ORDER BY COALESCE(etd, '9999'), so, stt LIMIT 40000`).bind(...binds).all()).results || [];
      }
      const [buoc, yc] = await Promise.all([khoTdBuoc(env, [...new Set(rows.map((r) => r.ma).filter(Boolean))]), khoTdYc(env)]);
      const soDung = new Map();
      if (tdCt && tdCt[1] === "so") {
        const mas = [...new Set(rows.map((r) => r.ma).filter(Boolean))];
        if (mas.length) {
          const { results } = await env.DB.prepare("SELECT ma, COUNT(DISTINCT so) AS n FROM kho_vtm_td WHERE ma IN (SELECT value FROM json_each(?)) GROUP BY ma").bind(JSON.stringify(mas)).all();
          for (const r of results || []) soDung.set(r.ma, r.n);
        }
      }
      return mmtbJson({ success: true, data: rows.map((r) => ({ ...khoTdDong(r, buoc, yc), soSoDung: soDung.get(r.ma) || 0 })) });
    }
    // Link /chung-tu (6/11/2026): mã SAP của chứng từ đã tải + yêu cầu xuất đã tạo — SL chứng từ, tem đã in, đã nhập, tồn, SL yêu
    // cầu, đã duyệt, đã xuất. ?cuaToi=1: chỉ chứng từ / yêu cầu mình tạo (yêu cầu đã gộp thì tính theo phiếu gộp).
    if (sub === "/theo-doi-ma" && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Xem trên web" }, 403);
      const cuaToi = searchParams.get("cuaToi") === "1" && user.empCode;
      const [pnR, pxR] = await Promise.all([
        env.DB.prepare(`SELECT id, so_chung_tu FROM kho_phieu_nhap ${cuaToi ? "WHERE created_by_emp = ?" : ""}`).bind(...(cuaToi ? [user.empCode] : [])).all(),
        env.DB.prepare(
          `SELECT id, ma_phieu, trang_thai FROM kho_phieu_xuat WHERE loai = 'YC' AND trang_thai != 'DA_GOP'
           ${cuaToi ? "AND (created_by_emp = ? OR id IN (SELECT gop_vao_id FROM kho_phieu_xuat WHERE created_by_emp = ? AND gop_vao_id IS NOT NULL))" : ""}`
        ).bind(...(cuaToi ? [user.empCode, user.empCode] : [])).all(),
      ]);
      const pnIds = (pnR.results || []).map((r) => r.id);
      const soCt = new Map((pnR.results || []).map((r) => [r.id, r.so_chung_tu || ""]));
      const pxs = pxR.results || [];
      const m = new Map();
      const g = (ma) => {
        if (!m.has(ma)) m.set(ma, { ma, ctSl: 0, dvt: "", ct: [], temDuKien: 0, temIn: 0, nhap: 0, ton: 0, ycSl: 0, duyetSl: 0, daXuat: 0, phieu: [] });
        return m.get(ma);
      };
      if (pnIds.length) {
        const j = JSON.stringify(pnIds);
        const [dR, tR] = await Promise.all([
          env.DB.prepare("SELECT phieu_id, ma, sl, dvt, so_tem FROM kho_phieu_nhap_dong WHERE phieu_id IN (SELECT value FROM json_each(?))").bind(j).all(),
          env.DB.prepare(
            `SELECT label_code AS ma, SUM(CASE WHEN COALESCE(chua_in, 0) = 0 THEN 1 ELSE 0 END) AS tem_in, SUM(nhap_total) AS nhap FROM kho_tem
             WHERE phieu_nhap_id IN (SELECT value FROM json_each(?)) GROUP BY label_code`
          ).bind(j).all(),
        ]);
        for (const d of dR.results || []) {
          if (!KHO_MA_SAP_RE.test(d.ma || "")) continue;
          const x = g(d.ma);
          x.ctSl = khoR3(x.ctSl + khoNum(d.sl));
          x.dvt = x.dvt || d.dvt || "";
          x.temDuKien += Number(d.so_tem || 0);
          const c = soCt.get(d.phieu_id);
          if (c && !x.ct.includes(c)) x.ct.push(c);
        }
        for (const t of tR.results || []) {
          if (!m.has(t.ma)) continue;
          const x = g(t.ma);
          x.temIn = Number(t.tem_in || 0);
          x.nhap = khoR3(t.nhap);
        }
      }
      if (pxs.length) {
        const duyetIds = pxs.filter((p) => !["NHAP", "TRA_LAI"].includes(p.trang_thai)).map((p) => p.id);
        const dong = await khoPhieuDong(env, pxs.map((p) => p.id));
        for (const p of pxs) {
          for (const d of dong.get(p.id) || []) {
            const x = g(d.ma);
            x.dvt = x.dvt || d.dvt;
            x.ycSl = khoR3(x.ycSl + d.dinhMuc);
            if (duyetIds.includes(p.id)) x.duyetSl = khoR3(x.duyetSl + d.dinhMuc);
            x.daXuat = khoR3(x.daXuat + d.daXuat);
            if (!x.phieu.includes(p.ma_phieu)) x.phieu.push(p.ma_phieu);
          }
        }
      }
      const mas = [...m.keys()];
      if (mas.length) {
        const [tenM, tonR] = await Promise.all([
          khoTenMa(env, "", mas),
          env.DB.prepare("SELECT label_code AS ma, SUM(ton) AS ton FROM kho_tem WHERE label_code IN (SELECT value FROM json_each(?)) GROUP BY label_code").bind(JSON.stringify(mas)).all(),
        ]);
        for (const r of tonR.results || []) m.get(r.ma).ton = khoR3(r.ton);
        for (const x of m.values()) x.ten = (tenM.get(x.ma) || {}).ten || "";
      }
      return mmtbJson({ success: true, data: [...m.values()].sort((a, b) => a.ma.localeCompare(b.ma)) });
    }
    // ---- Báo cáo (5/11/2026): Tổng quan, Xuất nhập tồn theo kỳ, Tình trạng vật tư theo SO. Web kho (ai vào web kho cũng xem);
    // link /chung-tu, /duyet-xuat và app không gọi. Lọc nhóm vật tư (?nhom=DA,PU). Tiền (giá MB52) chỉ gửi cho nhóm quản trị;
    // người khác chỉ có số lượng / đếm. ----
    // ---- Báo cáo theo kỳ + Lịch sử (26/11/2026): web chọn tuần / tháng (mặc định từ đầu tháng đến nay), tải Excel. tu / den = ngày giờ
    // VN (gồm cả 2 ngày), tối đa 93 ngày; mốc UTC theo khoKyBaoCao. ----
    // Tem ghi nhiều vị trí (26/11/2026) — hiện ở Lịch sử, xuất Excel để chốt 1 vị trí (khoTemNhieuViTri).
    if (sub === "/lich-su/nhieu-vi-tri" && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Xem trên web" }, 403);
      return mmtbJson({ success: true, data: await khoTemNhieuViTri(env) });
    }
    if ((sub === "/bao-cao/nhap" || sub === "/bao-cao/xuat" || sub === "/lich-su") && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Xem trên web" }, 403);
      const ky = khoKyBaoCao(searchParams);
      if ((Date.parse(`${ky.den}T00:00:00Z`) - Date.parse(`${ky.tu}T00:00:00Z`)) / 86400e3 > 93) return mmtbJson({ success: false, error: "Kỳ tối đa 3 tháng" }, 400);
      if (sub === "/bao-cao/nhap") return mmtbJson({ success: true, data: { ...ky, ...(await khoBcNhap(env, ky)) } });
      if (sub === "/bao-cao/xuat") return mmtbJson({ success: true, data: { ...ky, ...(await khoBcXuat(env, ky)) } });
      return mmtbJson({ success: true, data: { ...ky, ds: await khoLichSu(env, ky) } });
    }
    if (sub.startsWith("/bao-cao/") && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Xem báo cáo trên web" }, 403);
      const ky = khoKyBaoCao(searchParams, { tuMoc: true });
      const nhoms = khoNhomVtLoc(searchParams.get("nhom"));
      const gia = user.isExecutiveOrAdmin ? { tyGia: await khoTyGia(env) } : null;
      if (sub === "/bao-cao/xnt") {
        const [dong, sap] = await Promise.all([khoBaoCaoXnt(env, ky, { nhoms, gia }), khoSapPhamVi(env)]);
        return mmtbJson({ success: true, data: { tu: ky.tu, den: ky.den, xemGia: !!gia, sap, dong } });
      }
      if (sub === "/bao-cao/xnt/lich-su") {
        const ma = String(searchParams.get("ma") || "").replace(/\s+/g, "").toUpperCase();
        if (!ma) return mmtbJson({ success: false, error: "Thiếu mã SAP" }, 400);
        const { results } = await env.DB.prepare(
          `SELECT g.*, t.label_code, t.ten_vat_tu, t.dvt, p.ma_phieu, p.so AS px_so FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id
           LEFT JOIN kho_phieu_xuat p ON p.id = g.phieu_xuat_id
           WHERE t.label_code = ? AND g.loai IN ('NHAP', 'XUAT') AND g.created_at >= ? AND g.created_at < ? ORDER BY g.created_at DESC LIMIT 1000`
        ).bind(ma, ky.a, ky.b).all();
        // Kèm dòng chứng từ SAP của mã trong kỳ (nguon SAP: chỉ có ngày, không có tem / tồn sau).
        const { results: sapR } = await env.DB.prepare(
          `SELECT s.* FROM kho_sap_gd s WHERE s.ma = ? AND s.ngay >= ? AND s.ngay <= ? AND ${KHO_SAP_DUNG} ORDER BY s.ngay DESC, s.id LIMIT 1000`
        )
          .bind(ma, ky.tu, ky.den)
          .all();
        const sapDong = (sapR || []).map((x) => ({
          id: `SAP:${x.id}`, temId: "", loai: x.loai, soLuong: khoNum(x.sl), tonSau: null, viTri: "", phienId: null, empCode: "", empName: "SAP",
          // 12 giờ trưa giờ VN trong ngày chứng từ — chỉ để xếp cùng lượt app; trang hiện ngày (ngay).
          createdAt: new Date(`${x.ngay}T12:00:00+07:00`).toISOString().slice(0, 19).replace("T", " "),
          dvt: x.dvt || "", maPhieu: `SAP ${x.so_ct}`, noiNhan: "", canhBao: "", nguon: "SAP", ngay: x.ngay,
          ghiChu: `Chứng từ SAP ${x.so_ct}, dòng ${x.dong_ct}${x.dvt_goc && x.dvt_goc !== x.dvt ? ` (trên SAP ${khoSoLe(khoNum(x.sl_goc))} ${x.dvt_goc})` : ""}`,
        }));
        const tatCa = [...(results || []).map(khoGiaoDichRow), ...sapDong].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        return mmtbJson({ success: true, data: tatCa });
      }
      if (sub === "/bao-cao/so") return mmtbJson({ success: true, data: { xemGia: !!gia, ...(await khoBaoCaoSo(env, { nhoms, gia })) } });
      if (sub === "/bao-cao/tong-quan") {
        // 25/11/2026: Tổng quan chạy ~20 câu lệnh cùng lúc; D1 báo "overloaded" (quá tải trong 10 giây) thì chờ rồi thử lại tối đa 2
        // lần thay vì trả INTERNAL_ERROR.
        const chay = () => khoBaoCaoTongQuan(env, ky, { nhoms, gia, chiNgay: searchParams.get("chi") === "ngay" });
        let data;
        for (let lan = 0; ; lan++) {
          try {
            data = await chay();
            break;
          } catch (e) {
            if (lan >= 2 || !/overloaded|Too many resources/i.test(String((e && e.message) || e))) throw e;
            await new Promise((r) => setTimeout(r, 1500 * (lan + 1)));
          }
        }
        return mmtbJson({ success: true, data });
      }
      return mmtbJson({ success: false, error: "Không tìm thấy" }, 404);
    }
    // ---- Thông báo Zalo (5/11/2026, nhóm quản trị, web): trạng thái bot, nhóm nhận tin, Tìm nhóm (getUpdates), Gửi thử, 20 tin gần nhất. ----
    if (sub === "/zalo" || sub.startsWith("/zalo/")) {
      if (mobile || !user.isExecutiveOrAdmin) return mmtbJson({ success: false, error: "Chỉ nhóm quản trị cài đặt thông báo Zalo" }, 403);
      const coToken = !!env.KHO_ZALO_BOT_TOKEN;
      const caiDat = async (k, v) =>
        env.DB.prepare(
          `INSERT INTO kho_cai_dat (khoa, gia_tri, updated_by, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(khoa) DO UPDATE SET gia_tri = excluded.gia_tri, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`
        )
          .bind(k, v, empName)
          .run();
      const hoiBat = async () => (await env.DB.prepare("SELECT gia_tri FROM kho_cai_dat WHERE khoa = 'zalo_hoi_bat'").first("gia_tri")) === "1";
      const traVe = async (them = {}) => {
        const [ch, nhoms, tin, bat, hoi, hook] = await Promise.all([
          khoZaloCauHinh(env),
          env.DB.prepare("SELECT chat_id, ten, tin_cuoi, nguoi, updated_at FROM kho_zalo_nhom ORDER BY updated_at DESC LIMIT 50").all(),
          env.DB.prepare("SELECT id, loai, nhom, noi_dung, ok, loi, created_at FROM kho_zalo_tin ORDER BY created_at DESC, rowid DESC LIMIT 20").all(),
          hoiBat(),
          env.DB.prepare("SELECT id, nguoi, cau_hoi, lenh, ai, tra_loi, loi, created_at FROM kho_zalo_hoi ORDER BY created_at DESC, rowid DESC LIMIT 10").all(),
          env.DB.prepare("SELECT id, hop_le, tom_tat, ket_qua, created_at FROM kho_zalo_hook ORDER BY id DESC LIMIT 20").all(),
        ]);
        return mmtbJson({
          success: true,
          data: {
            coToken,
            nhom: ch.nhom ? { id: ch.nhom, ten: ch.ten } : null,
            nhomKk: ch.nhomKk ? { id: ch.nhomKk, ten: ch.tenKk } : null,
            nhoms: (nhoms.results || []).map((r) => ({ id: r.chat_id, ten: r.ten || "", tinCuoi: r.tin_cuoi || "", nguoi: r.nguoi || "", luc: r.updated_at })),
            tin: (tin.results || []).map((r) => ({ id: r.id, loai: r.loai, noiDung: r.noi_dung || "", ok: !!r.ok, loi: r.loi || "", luc: r.created_at })),
            hoi: {
              bat,
              coAi: !!env.AI,
              gan: (hoi.results || []).map((r) => ({
                id: r.id, nguoi: r.nguoi || "", cauHoi: r.cau_hoi || "", lenh: r.lenh || "", ai: !!r.ai, traLoi: r.tra_loi || "", loi: r.loi || "", luc: r.created_at,
              })),
              hook: (hook.results || []).map((r) => ({ id: r.id, hopLe: !!r.hop_le, tomTat: r.tom_tat || "", ketQua: r.ket_qua || "", luc: r.created_at })),
            },
            ...them,
          },
        });
      };
      if (sub === "/zalo" && method === "GET") {
        let bot = null;
        if (coToken) {
          try {
            const j = await khoZaloGoi(env, "getMe", {});
            bot = { ten: String((j.result && (j.result.display_name || j.result.account_name || j.result.name)) || "") };
            // Tên bot dùng để bỏ phần tag "@<tên bot>" khỏi câu hỏi.
            if (bot.ten) await caiDat("zalo_bot_ten", bot.ten).catch(() => {});
          } catch (e) {
            bot = { loi: String((e && e.message) || e) };
          }
        }
        // Zalo đang đẩy tin về đâu (getWebhookInfo). Bỏ mọi trường có chữ secret / token.
        let webhook = null;
        if (coToken && (await hoiBat())) {
          try {
            const j = await khoZaloGoi(env, "getWebhookInfo", {});
            const r = j && j.result && typeof j.result === "object" ? j.result : j || {};
            webhook = JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !/secret|token/i.test(k)))).slice(0, 400);
          } catch (e) {
            webhook = `Lỗi: ${String((e && e.message) || e).slice(0, 200)}`;
          }
        }
        return traVe({ bot, webhook });
      }
      if (sub === "/zalo" && method === "PUT") {
        const body = await request.json().catch(() => ({}));
        const id = body.nhomId == null || body.nhomId === "" ? null : String(body.nhomId).trim();
        if (id && !/^[A-Za-z0-9_.:-]{3,100}$/.test(id)) return mmtbJson({ success: false, error: "Mã nhóm Zalo không hợp lệ" }, 400);
        const ten = id ? khoText(body.nhomTen, 100) || "" : "";
        // loai "kk" (9/11/2026): nhóm kiểm kê riêng.
        const khoa = body.loai === "kk" ? "zalo_nhom_kk" : "zalo_nhom";
        await env.DB.batch(
          [[khoa, id], [`${khoa}_ten`, id ? ten : null]].map(([k, v]) =>
            env.DB.prepare(
              `INSERT INTO kho_cai_dat (khoa, gia_tri, updated_by, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
               ON CONFLICT(khoa) DO UPDATE SET gia_tri = excluded.gia_tri, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`
            ).bind(k, v, empName)
          )
        );
        return traVe();
      }
      // Bật / tắt trả lời khi tag (13/11/2026): bật = tạo mã bí mật mới + setWebhook về /api/kho/zalo-hook; tắt = deleteWebhook.
      if (sub === "/zalo/hoi" && method === "POST") {
        if (!coToken) return mmtbJson({ success: false, error: "Chưa cài token bot Zalo (secret KHO_ZALO_BOT_TOKEN)" }, 400);
        const bat = !!(await request.json().catch(() => ({}))).bat;
        if (bat) {
          const goc = String(env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
          if (!/^https:\/\//.test(goc)) return mmtbJson({ success: false, error: "Web chưa có địa chỉ https (NEXT_PUBLIC_APP_URL) để Zalo gửi tin về" }, 400);
          const biMat = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
          // Lưu mã trước khi gọi setWebhook: Zalo có thể gọi thử địa chỉ ngay lúc đăng ký.
          await caiDat("zalo_hoi_bi_mat", biMat);
          await caiDat("zalo_hoi_bat", "1");
          try {
            const me = await khoZaloGoi(env, "getMe", {}).catch(() => null);
            const ten = String((me && me.result && (me.result.display_name || me.result.account_name || me.result.name)) || "");
            if (ten) await caiDat("zalo_bot_ten", ten);
            await khoZaloGoi(env, "setWebhook", { url: `${goc}/api/kho/zalo-hook`, secret_token: biMat });
          } catch (e) {
            await caiDat("zalo_hoi_bat", null);
            return mmtbJson({ success: false, error: `Zalo chưa nhận đăng ký: ${String((e && e.message) || e)}` }, 502);
          }
          return traVe({ hoiMoi: true });
        }
        let canhBao = "";
        try {
          await khoZaloGoi(env, "deleteWebhook", {});
        } catch (e) {
          canhBao = String((e && e.message) || e);
        }
        await caiDat("zalo_hoi_bat", null);
        await caiDat("zalo_hoi_bi_mat", null);
        return traVe({ canhBao });
      }
      if (sub === "/zalo/tim-nhom" && method === "POST") {
        if (!coToken) return mmtbJson({ success: false, error: "Chưa cài token bot Zalo (secret KHO_ZALO_BOT_TOKEN)" }, 400);
        // Đang bật trả lời khi tag: Zalo đẩy tin về webhook (getUpdates không dùng được) — nhóm tự hiện khi có người tag bot.
        if (await hoiBat()) return traVe({ thay: 0, quaHook: true });
        // getUpdates mỗi lần trả 1 tin (cũ nhất trước). Thử thật 5/11/2026: chờ 1 giây thì Zalo báo "Request timeout" dù đang có tin;
        // chờ 8 giây thì nhận được → đọc tối đa 5 tin, mỗi lần chờ 8 giây, thấy nhóm là dừng; hết tin (timeout) = không có tin mới.
        const ds = [];
        for (let i = 0; i < 5; i++) {
          let j;
          try {
            j = await khoZaloGoi(env, "getUpdates", { timeout: "8" });
          } catch (e) {
            const loi = String((e && e.message) || e);
            if (i || /timeout/i.test(loi)) break;
            return mmtbJson({ success: false, error: `Không lấy được tin của bot: ${loi}. Nhắn 1 tin có tag bot trong nhóm rồi bấm lại, hoặc dán mã nhóm.` }, 502);
          }
          const mot = Array.isArray(j.result) ? j.result : j.result ? [j.result] : [];
          if (!mot.length) break;
          ds.push(...mot);
          if (mot.some((u) => String(((u && (u.message || u)) || {}).chat?.chat_type || "").toUpperCase().includes("GROUP"))) break;
        }
        let thay = 0;
        for (const u of ds) {
          const m = (u && (u.message || u)) || {};
          const chat = m.chat || {};
          const loai = String(chat.chat_type || chat.type || "").toUpperCase();
          if (!chat.id || !loai.includes("GROUP")) continue;
          const from = m.from || m.sender || {};
          await env.DB.prepare(
            `INSERT INTO kho_zalo_nhom (chat_id, ten, tin_cuoi, nguoi, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(chat_id) DO UPDATE SET ten = COALESCE(excluded.ten, ten), tin_cuoi = excluded.tin_cuoi, nguoi = excluded.nguoi, updated_at = CURRENT_TIMESTAMP`
          )
            .bind(String(chat.id), khoText(chat.title || chat.name || chat.display_name || m.chat_name, 100) || null, khoText(m.text, 200) || "", khoText(from.display_name || from.name, 80) || "")
            .run();
          thay++;
        }
        return traVe({ thay });
      }
      if (sub === "/zalo/gui-thu" && method === "POST") {
        const kk = (await request.json().catch(() => ({}))).loai === "kk";
        const kq = await khoZaloGui(
          env,
          "THU",
          [
            kk ? "✅ ĐÃ KẾT NỐI NHÓM KIỂM KÊ VỚI KHO VẬT TƯ" : "✅ ĐÃ KẾT NỐI NHÓM VỚI KHO VẬT TƯ",
            kk
              ? "Nhóm này sẽ nhận tin khi phiên kiểm kê xong mà có tem không thấy trên kệ hoặc tem lạ vị trí (kèm ảnh bảng tem lệch)."
              : [
                  "Nhóm này sẽ nhận tin khi:",
                  "- Duyệt yêu cầu xuất hoặc kho xuất mà tồn kho không đủ",
                  "- Nhập kho thiếu so với chứng từ (quá 10 phút chưa nhập đủ), và khi dòng thiếu đó đã xử lý xong",
                  `- Yêu cầu xuất chờ duyệt quá ${KHO_ZALO_GIO_DUYET} giờ (trong giờ làm)`,
                  "- Chứng từ vừa sửa làm tem phải in lại",
                  "- Tóm tắt cuối ngày lúc 16h30, thứ 2 – thứ 7",
                ].join("\n"),
            `Người cài: ${empName}\nLúc: ${khoZaloGio()}`,
          ].join("\n\n"),
          null,
          kk
        );
        if (!kq.ok) return mmtbJson({ success: false, error: kq.loi }, 400);
        return traVe({ daGui: true });
      }
      return mmtbJson({ success: false, error: "Không tìm thấy" }, 404);
    }
    // ---- Tỷ giá USD → đồng (5/11/2026): tính tiền dòng chứng từ ghi USD của mã chưa có giá MB52. Chỉ nhóm quản trị, trên web. ----
    if (sub === "/cai-dat/ty-gia" && (method === "GET" || method === "PUT")) {
      if (mobile || !user.isExecutiveOrAdmin) return mmtbJson({ success: false, error: "Chỉ nhóm quản trị xem / sửa tỷ giá" }, 403);
      if (method === "PUT") {
        const body = await request.json().catch(() => ({}));
        const v = body.tyGia === null || body.tyGia === "" ? null : khoNum(body.tyGia);
        if (v !== null && !(v >= 1000 && v <= 1000000)) return mmtbJson({ success: false, error: "Tỷ giá phải từ 1.000 đến 1.000.000 đồng" }, 400);
        await env.DB.prepare(
          `INSERT INTO kho_cai_dat (khoa, gia_tri, updated_by, updated_at) VALUES ('ty_gia_usd', ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(khoa) DO UPDATE SET gia_tri = excluded.gia_tri, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`
        ).bind(v === null ? null : String(v), user.name || user.empCode).run();
      }
      const [r, g] = await Promise.all([
        env.DB.prepare("SELECT gia_tri, updated_by, updated_at FROM kho_cai_dat WHERE khoa = 'ty_gia_usd'").first(),
        env.DB.prepare("SELECT MAX(ngay_file) AS ngay, COUNT(*) AS n, SUM(CASE WHEN gia > 0 THEN 1 ELSE 0 END) AS co_gia FROM kho_gia").first(),
      ]);
      const n = Number(r && r.gia_tri);
      return mmtbJson({
        success: true,
        data: {
          tyGia: n > 0 ? n : null, nguoiSua: (r && r.updated_by) || "", luc: (r && r.updated_at) || null,
          giaNgay: (g && g.ngay) || null, soMa: Number((g && g.n) || 0), soMaCoGia: Number((g && g.co_gia) || 0),
        },
      });
    }
    // ---- Theo dõi xuất (5/11/2026): mọi yêu cầu xuất đã duyệt (đã duyệt / đang xuất / xuất đủ / đóng) + từng mã yêu cầu, đã
    // xuất, lần xuất gần nhất (ai, lúc nào) — người có quyền Duyệt yêu cầu xuất / nhóm quản trị (link /duyet-xuat và web kho). ----
    if (sub === "/phieu-xuat/theo-doi" && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Xem trên web" }, 403);
      if (!(await khoCoQuyen(env, user, "duyet"))) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Duyệt yêu cầu xuất" }, 403);
      const { results } = await env.DB.prepare(
        `${KHO_PX_SELECT} WHERE p.loai = 'YC' AND p.trang_thai IN ('DA_DUYET', 'DA_XUAT_DU', 'DA_DONG') ORDER BY COALESCE(p.duyet_at, p.created_at) DESC LIMIT 500`
      ).all();
      const rows = results || [];
      const ids = rows.map((r) => r.id);
      const [dong, lan] = await Promise.all([
        khoPhieuDong(env, ids),
        ids.length
          ? env.DB.prepare(
              `SELECT g.phieu_xuat_id AS pid, t.label_code AS ma, g.emp_name, MAX(g.created_at) AS at, COUNT(*) AS so_lan
               FROM kho_giao_dich g JOIN kho_tem t ON t.id = g.tem_id
               WHERE g.loai = 'XUAT' AND g.phieu_xuat_id IN (SELECT value FROM json_each(?)) GROUP BY g.phieu_xuat_id, t.label_code`
            ).bind(JSON.stringify(ids)).all()
          : { results: [] },
      ]);
      const lanMap = new Map((lan.results || []).map((r) => [`${r.pid}|${r.ma}`, { by: r.emp_name || "", at: r.at, soLan: Number(r.so_lan || 0) }]));
      return mmtbJson({
        success: true,
        data: rows.map((r) => {
          const ds = dong.get(r.id) || [];
          return { ...khoPhieuRow(r, ds), dong: ds.map((d) => ({ ...d, lanCuoi: lanMap.get(`${r.id}|${d.ma}`) || null })) };
        }),
      });
    }
    // Theo dõi xuất – Excel chi tiết theo mẫu TEMPLATE (01/12/2026): từng dòng file gốc của các phiếu đang hiện (phiếu gộp: dòng
    // đã gộp) + cột Base date / Plant / G/L / Cost Center / Work Center / PVSX đọc từ bảng file gốc. Chỉ đọc; số đã xuất theo mã
    // web lấy từ /phieu-xuat/theo-doi rồi tự chia về từng dòng.
    if (sub === "/phieu-xuat/theo-doi/chi-tiet" && method === "POST") {
      if (mobile) return mmtbJson({ success: false, error: "Xem trên web" }, 403);
      if (!(await khoCoQuyen(env, user, "duyet"))) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Duyệt yêu cầu xuất" }, 403);
      const body = await request.json().catch(() => ({}));
      const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map((x) => String(x || "")))].filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 500);
      return mmtbJson({ success: true, data: ids.length ? await khoYcChiTietFile(env, ids) : {} });
    }
    // Trùng SO (5/11/2026): SO đã nằm trong yêu cầu khác chưa đóng → màn tạo hiện cảnh báo vàng (vẫn cho tạo).
    if (sub === "/yeu-cau-xuat/trung-so" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      return mmtbJson({ success: true, data: await khoYcTrungSo(env, Array.isArray(body.so) ? body.so : []) });
    }
    // Project của SO (02/12/2026, tách yêu cầu theo Project khi file nhu cầu không có cột Project): tra Tiến độ VTM rồi danh sách
    // SO của kho. Chỉ đọc. Trả { SO: { project, color } } cho SO tra được.
    if (sub === "/yeu-cau-xuat/project-so" && method === "POST") {
      if (mobile) return mmtbJson({ success: false, error: "Tạo yêu cầu xuất trên web" }, 403);
      const body = await request.json().catch(() => ({}));
      const ds = [...new Set((Array.isArray(body.so) ? body.so : []).map((s) => String(s || "").replace(/\s+/g, "").toUpperCase()).filter((s) => s && s.length <= 80))].slice(0, 500);
      const out = {};
      if (ds.length) {
        const j = JSON.stringify(ds);
        const [vtm, so] = await Promise.all([
          env.DB.prepare(
            `SELECT so, MIN(NULLIF(TRIM(project), '')) AS project, COUNT(DISTINCT NULLIF(TRIM(project), '')) AS n_pr,
               MIN(NULLIF(TRIM(color_giay), '')) AS color, COUNT(DISTINCT NULLIF(TRIM(color_giay), '')) AS n_mau
             FROM kho_vtm_td WHERE so IN (SELECT value FROM json_each(?)) GROUP BY so`
          ).bind(j).all(),
          env.DB.prepare(
            `SELECT so, MIN(NULLIF(TRIM(project), '')) AS project, COUNT(DISTINCT NULLIF(TRIM(project), '')) AS n_pr FROM kho_so WHERE so IN (SELECT value FROM json_each(?)) GROUP BY so`
          ).bind(j).all(),
        ]);
        // SO mang 2 Project trở lên: không đoán (người tải tự đặt); 2 màu trở lên: bỏ màu. SO trong 2 bảng đều viết hoa sẵn.
        const nhieu = new Set();
        for (const r of vtm.results || []) {
          const k = String(r.so || "").toUpperCase();
          if (Number(r.n_pr) > 1) nhieu.add(k);
          else if (r.project) out[k] = { project: r.project, color: Number(r.n_mau) === 1 ? r.color || "" : "" };
        }
        for (const r of so.results || []) {
          const k = String(r.so || "").toUpperCase();
          if (r.project && Number(r.n_pr) === 1 && !out[k] && !nhieu.has(k)) out[k] = { project: r.project, color: "" };
        }
      }
      return mmtbJson({ success: true, data: out });
    }
    // ---- Gộp yêu cầu (5/11/2026): người duyệt (quyền Duyệt yêu cầu xuất / nhóm quản trị) thấy các nhóm yêu cầu chờ duyệt cùng
    // Project + cùng COLOR (mọi dòng), tick ≥ 2 yêu cầu → 1 phiếu YCX mới chờ duyệt; yêu cầu gốc thành "Đã gộp vào …". Phiếu gộp
    // chưa duyệt thì Tách lại được (yêu cầu gốc trở về chờ duyệt). ----
    // 03/12/2026: lưu thứ tự ưu tiên + ngày xuất dự kiến. body.thuTu = các yêu cầu CHỜ DUYỆT theo thứ tự mới (đầu = duyệt trước),
    // mỗi phần tử { id, ngayXuat: "YYYY-MM-DD" | "" }. Yêu cầu không còn chờ duyệt thì bỏ qua (báo lại số bỏ qua).
    if (sub === "/yeu-cau-xuat/uu-tien" && method === "POST") {
      if (mobile) return mmtbJson({ success: false, error: "Xếp thứ tự ưu tiên trên web" }, 403);
      if (!(await khoCoQuyenXepUuTien(env, user))) return mmtbJson({ success: false, error: "Chỉ người duyệt hoặc người được giao xếp thứ tự ưu tiên mới lưu được" }, 403);
      const body = await request.json().catch(() => ({}));
      const ds = (Array.isArray(body.thuTu) ? body.thuTu : []).slice(0, 500);
      const thay = [];
      const daCo = new Set();
      for (const x of ds) {
        const id = String((x && x.id) || "");
        if (!/^[0-9a-f-]{36}$/.test(id) || daCo.has(id)) return mmtbJson({ success: false, error: "Danh sách thứ tự không hợp lệ, tải lại trang" }, 400);
        const nx = String((x && x.ngayXuat) || "").trim();
        if (nx && !/^\d{4}-\d{2}-\d{2}$/.test(nx)) return mmtbJson({ success: false, error: `Ngày xuất không hợp lệ: ${nx}` }, 400);
        daCo.add(id);
        thay.push({ id, nx: nx || null });
      }
      if (!thay.length) return mmtbJson({ success: false, error: "Chưa có yêu cầu nào để xếp" }, 400);
      const kq = await env.DB.batch(
        thay.map((x, i) =>
          env.DB.prepare(
            "UPDATE kho_phieu_xuat SET uu_tien = ?, ngay_xuat = ?, uu_tien_by_name = ?, uu_tien_at = CURRENT_TIMESTAMP WHERE id = ? AND loai = 'YC' AND trang_thai = 'NHAP'"
          ).bind(i + 1, x.nx, empName, x.id)
        )
      );
      const daLuu = kq.reduce((n, r) => n + Number((r.meta && r.meta.changes) || 0), 0);
      return mmtbJson({ success: true, data: { daLuu, boQua: thay.length - daLuu } });
    }
    if (sub === "/yeu-cau-xuat/goi-y-gop" && method === "GET") {
      if (!(await khoCoQuyen(env, user, "duyet"))) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Duyệt yêu cầu xuất" }, 403);
      const { results } = await env.DB.prepare(`${KHO_PX_SELECT} WHERE p.loai = 'YC' AND p.trang_thai = 'NHAP' ORDER BY p.created_at, p.ma_phieu`).all();
      const rows = results || [];
      const [khoa, dong] = await Promise.all([khoYcKhoaGop(env, rows.map((r) => r.id)), khoPhieuDong(env, rows.map((r) => r.id))]);
      const nhom = new Map();
      for (const r of rows) {
        const k = khoa.get(r.id);
        if (!k) continue;
        const g = nhom.get(k.key) || { key: k.key, project: k.project, mau: k.mau, phieu: [] };
        g.phieu.push(khoPhieuRow(r, dong.get(r.id)));
        nhom.set(k.key, g);
      }
      return mmtbJson({ success: true, data: [...nhom.values()].filter((g) => g.phieu.length >= 2) });
    }
    if (sub === "/yeu-cau-xuat/gop" && method === "POST") {
      if (mobile) return mmtbJson({ success: false, error: "Gộp yêu cầu trên web" }, 403);
      if (!(await khoCoQuyen(env, user, "duyet"))) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Duyệt yêu cầu xuất" }, 403);
      const body = await request.json().catch(() => ({}));
      const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map((x) => String(x || "")))].filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 100);
      if (ids.length < 2) return mmtbJson({ success: false, error: "Chọn từ 2 yêu cầu trở lên để gộp" }, 400);
      const { results: ps } = await env.DB.prepare("SELECT * FROM kho_phieu_xuat WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).all();
      if ((ps || []).length !== ids.length) return mmtbJson({ success: false, error: "Có yêu cầu không còn nữa, bấm Làm mới rồi chọn lại" }, 404);
      const theoId = new Map(ps.map((x) => [x.id, x]));
      for (const x of ps) {
        if (x.loai !== "YC" || x.trang_thai !== "NHAP") return mmtbJson({ success: false, error: `${x.ma_phieu} không còn chờ duyệt, bấm Làm mới` }, 409);
      }
      const khoa = await khoYcKhoaGop(env, ids);
      const khong = ids.filter((x) => !khoa.get(x)).map((x) => theoId.get(x).ma_phieu);
      if (khong.length) return mmtbJson({ success: false, error: `${khong.join(", ")} có dòng trống hoặc trộn Project / màu, không gộp được` }, 400);
      if (new Set(ids.map((x) => khoa.get(x).key)).size !== 1) return mmtbJson({ success: false, error: "Chỉ gộp các yêu cầu cùng Project và cùng màu" }, 400);
      const { results: cts } = await env.DB.prepare("SELECT * FROM kho_phieu_xuat_ct WHERE phieu_id IN (SELECT value FROM json_each(?)) ORDER BY stt").bind(JSON.stringify(ids)).all();
      const rows = ids.flatMap((x) =>
        (cts || [])
          .filter((c) => c.phieu_id === x)
          .map((c) => ({
            ma: c.ma_goc || c.ma, maThayThe: c.ma_goc ? c.ma : "", sl: c.sl, dvt: c.dvt, text: c.text, sn: c.sn, mua: c.mua, mauSo: c.mau_so,
            project: c.project, color: c.color, nguoiDeNghi: c.nguoi_de_nghi, grid: c.grid,
          }))
      );
      const kq = khoYcDong(rows);
      if (kq.loi) return mmtbJson({ success: false, error: kq.loi }, 400);
      const dau0 = theoId.get(ids[0]);
      const maGoc = ids.map((x) => theoId.get(x).ma_phieu);
      const files = [...new Set(ids.map((x) => theoId.get(x).file_name).filter(Boolean))].join(", ");
      const id = crypto.randomUUID();
      let ok = false;
      for (let i = 0; i < 3 && !ok; i++) {
        const maPhieu = await khoPhieuMa(env, "YCX");
        const r = await env.DB.prepare(
          `INSERT OR IGNORE INTO kho_phieu_xuat (id, ma_phieu, so, loai, don_vi_nhan, ly_do, xuat_tai_kho, work_center, file_name, ghi_chu, created_by_emp, created_by_name)
           VALUES (?, ?, '', 'YC', ?, ?, 'Kho NVL SP', ?, ?, ?, ?, ?)`
        ).bind(id, maPhieu, dau0.don_vi_nhan, dau0.ly_do, dau0.work_center || null, khoText(files, 200) || null, khoText(`Gộp từ ${maGoc.join(", ")}`, 300), user.empCode, empName).run();
        ok = !!(r.meta && r.meta.changes);
      }
      if (!ok) return mmtbJson({ success: false, error: "Không tạo được mã phiếu, bấm lại" }, 409);
      // 03/12/2026: phiếu gộp lấy ưu tiên cao nhất (số nhỏ nhất) + ngày xuất sớm nhất của các yêu cầu gốc.
      const uuGoc = ps.map((x) => x.uu_tien).filter((v) => v != null).map(Number);
      const nxGoc = ps.map((x) => x.ngay_xuat).filter(Boolean).sort();
      await env.DB.batch([
        ...(await khoYcGhi(env, id, kq)),
        env.DB.prepare("UPDATE kho_phieu_xuat SET uu_tien = ?, ngay_xuat = ? WHERE id = ?").bind(uuGoc.length ? Math.min(...uuGoc) : null, nxGoc[0] || null, id),
      ]);
      const up = await env.DB.prepare(
        "UPDATE kho_phieu_xuat SET trang_thai = 'DA_GOP', gop_vao_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id IN (SELECT value FROM json_each(?)) AND loai = 'YC' AND trang_thai = 'NHAP'"
      ).bind(id, JSON.stringify(ids)).run();
      if (Number((up.meta && up.meta.changes) || 0) !== ids.length) {
        // Có yêu cầu vừa bị duyệt / sửa / xoá cùng lúc → trả lại như cũ.
        await env.DB.batch([
          env.DB.prepare("UPDATE kho_phieu_xuat SET trang_thai = 'NHAP', gop_vao_id = NULL WHERE gop_vao_id = ?").bind(id),
          env.DB.prepare("DELETE FROM kho_phieu_xuat_dong WHERE phieu_id = ?").bind(id),
          env.DB.prepare("DELETE FROM kho_phieu_xuat_ct WHERE phieu_id = ?").bind(id),
          env.DB.prepare("DELETE FROM kho_phieu_xuat WHERE id = ?").bind(id),
          env.DB.prepare("DELETE FROM kho_phieu_xuat_ngay WHERE phieu_id = ? AND phieu_id NOT IN (SELECT id FROM kho_phieu_xuat)").bind(id),
        ]);
        return mmtbJson({ success: false, error: "Có yêu cầu vừa đổi trạng thái, bấm Làm mới rồi gộp lại" }, 409);
      }
      const moi = await khoPhieuChiTiet(env, id);
      const k = khoa.get(ids[0]);
      // Gộp → báo người tạo các yêu cầu gốc.
      khoBaoViec(env, ctx, user, async () => [...new Set(ps.map((x) => x.created_by_emp).filter(Boolean))], {
        loai: "yc",
        tieuDe: `Yêu cầu xuất đã gộp vào ${moi.maPhieu}`,
        noiDung: `${maGoc.join(", ")} (Project ${k.project}, màu ${k.mau}) được ${empName} gộp thành ${moi.maPhieu}, chờ duyệt.`,
        link: `/kho?v=xuat&px=${id}`,
      });
      return mmtbJson({ success: true, data: moi });
    }
    const pxMatch = sub.match(/^\/phieu-xuat\/([0-9a-f-]{36})(\/duyet|\/dong|\/tra-lai|\/sap|\/ngay|\/tem-ma|\/tach)?$/);
    if (pxMatch) {
      const pid = pxMatch[1];
      const p = await env.DB.prepare("SELECT * FROM kho_phieu_xuat WHERE id = ?").bind(pid).first();
      if (!p) return mmtbJson({ success: false, error: "Không tìm thấy phiếu xuất này. Có thể đã bị xoá." }, 404);
      if ((chungTu || duyetXuat) && p.loai !== "YC") return mmtbJson({ success: false, error: "Link này chỉ xem được yêu cầu xuất" }, 403);
      // Tem còn tồn của từng mã trên phiếu, nhập cũ trước (app tự trừ tem khi gõ 1 số cho cả mã — 4/11/2026).
      if (method === "GET" && pxMatch[2] === "/tem-ma") {
        if (mobile) {
          const cam = khoCam("xuat");
          if (cam) return cam;
          // Kho mở phiếu trên app: báo nhóm Zalo mã không đủ tồn (chỉ khi số thiếu mới / đổi).
          if (p.loai === "YC") khoNotifyBg(ctx, () => khoZaloXuatThieu(env, pid, "mo", empName));
        }
        const mas = [...new Set(((await env.DB.prepare("SELECT ma FROM kho_phieu_xuat_dong WHERE phieu_id = ?").bind(pid).all()).results || []).map((r) => r.ma))];
        // 27/11/2026: cùng thứ tự với Xuất ngay (khoTemCuaMa): tem tồn đầu kỳ / tem tạm SAP trước, rồi lần nhập thật đầu tiên.
        const ds = await Promise.all(mas.map((m) => khoTemCuaMa(env, m)));
        const data = Object.fromEntries(mas.map((m, i) => [m, ds[i].filter((x) => x.ton > 0.0005)]));
        return mmtbJson({ success: true, data });
      }
      if (method === "GET" && !pxMatch[2]) {
        if (mobile) {
          const cam = khoCam("xuat");
          if (cam) return cam;
        }
        return mmtbJson({ success: true, data: await khoPhieuChiTiet(env, pid) });
      }
      // ---- Yêu cầu xuất: người tạo sửa / xoá khi chưa duyệt (bị trả lại thì sửa là gửi lại); người có quyền Duyệt yêu cầu xuất
      // duyệt, trả lại (kèm lý do), sửa số trước khi duyệt, đóng; Số XK SAP: người duyệt hoặc người có quyền Xuất kho. ----
      if (p.loai === "YC") {
        const laNguoiTao = !!user.empCode && p.created_by_emp === user.empCode;
        const quyenDuyet = await khoCoQuyen(env, user, "duyet");
        const chuaDuyet = p.trang_thai === "NHAP" || p.trang_thai === "TRA_LAI";
        if (method === "PATCH" && !pxMatch[2]) {
          // Đã duyệt, chưa đóng (6/11/2026): người duyệt sửa đơn vị nhận / lý do / work center / ghi chú rồi in lại — không sửa dòng.
          // 25/11/2026: sửa DÒNG sau khi duyệt — người tạo hoặc người duyệt; vẫn giữ đã duyệt, ghi người / lúc sửa, báo kho +
          // người tạo / người duyệt in lại phiếu. Mã kho đã xuất không xoá được, số không giảm dưới số đã xuất.
          if (!chuaDuyet && (quyenDuyet || laNguoiTao) && ["DA_DUYET", "DANG_XUAT", "DA_XUAT_DU"].includes(p.trang_thai)) {
            const body = await request.json().catch(() => ({}));
            const coDong = Array.isArray(body.dong);
            if (!coDong && !quyenDuyet) return mmtbJson({ success: false, error: "Chỉ người duyệt sửa đơn vị nhận / lý do sau khi duyệt" }, 403);
            // Người tạo chỉ sửa dòng; đơn vị nhận / lý do / work center / ghi chú giữ như người duyệt đã điền.
            const dau = khoYcDau({ donViNhan: p.don_vi_nhan, lyDo: p.ly_do, workCenter: p.work_center, ghiChu: p.ghi_chu, ...(quyenDuyet ? body : {}) }, true);
            if (dau.loi) return mmtbJson({ success: false, error: dau.loi }, 400);
            const stmts = [];
            let doiDong = null;
            if (coDong) {
              const kq = khoYcDong(body.dong);
              if (kq.loi) return mmtbJson({ success: false, error: kq.loi }, 400);
              const cu = (await khoPhieuDong(env, [pid])).get(pid) || [];
              const moi = new Map(kq.dong.map((d) => [d.ma, khoNum(d.dinh_muc)]));
              for (const d of cu) {
                if (!(d.daXuat > 0.0005)) continue;
                if (!moi.has(d.ma)) return mmtbJson({ success: false, error: `Mã ${d.ma} kho đã xuất ${khoSoLe(d.daXuat)} ${d.dvt}, không xoá được` }, 409);
                if (moi.get(d.ma) < d.daXuat - 0.0005) {
                  return mmtbJson({ success: false, error: `Mã ${d.ma} kho đã xuất ${khoSoLe(d.daXuat)} ${d.dvt}, số yêu cầu không được nhỏ hơn số này` }, 409);
                }
              }
              const cuMap = new Map(cu.map((d) => [d.ma, d.dinhMuc]));
              doiDong = {
                them: [...moi.keys()].filter((m) => !cuMap.has(m)).length,
                bo: cu.filter((d) => !moi.has(d.ma)).length,
                doiSo: [...moi.entries()].filter(([m, v]) => cuMap.has(m) && Math.abs(cuMap.get(m) - v) > 0.0005).length,
              };
              stmts.push(...(await khoYcGhi(env, pid, kq)));
              stmts.push(env.DB.prepare("UPDATE kho_phieu_xuat SET sua_sau_duyet_by_name = ?, sua_sau_duyet_at = CURRENT_TIMESTAMP WHERE id = ?").bind(empName, pid));
            }
            stmts.push(
              env.DB.prepare("UPDATE kho_phieu_xuat SET don_vi_nhan = ?, ly_do = ?, work_center = ?, ghi_chu = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(
                dau.donViNhan, dau.lyDo, dau.workCenter || null, dau.ghiChu || null, pid
              )
            );
            await env.DB.batch(stmts);
            if (doiDong) {
              // Đã xuất đủ mà thêm mã / tăng số → mở lại (đã duyệt); đã duyệt mà nay đủ hết → đã xuất đủ.
              const ds = (await khoPhieuDong(env, [pid])).get(pid) || [];
              const du = ds.length > 0 && ds.every((d) => d.conLai <= 0.0005);
              if (p.trang_thai === "DA_XUAT_DU" && !du) {
                await env.DB.prepare("UPDATE kho_phieu_xuat SET trang_thai = 'DA_DUYET' WHERE id = ? AND trang_thai = 'DA_XUAT_DU'").bind(pid).run();
              } else await khoPhieuSauXuat(env, pid);
            }
            const sau = await khoPhieuChiTiet(env, pid);
            if (doiDong) {
              const tom = [doiDong.them && `thêm ${doiDong.them} mã`, doiDong.bo && `bỏ ${doiDong.bo} mã`, doiDong.doiSo && `đổi số ${doiDong.doiSo} mã`].filter(Boolean).join(", ") || "sửa dòng";
              khoBaoViec(env, ctx, user, async () => [await khoNguoiCoQuyen(env, "xuat"), p.created_by_emp, p.duyet_by_emp], {
                loai: "yc",
                tieuDe: `Yêu cầu xuất ${p.ma_phieu} đã sửa sau khi duyệt`,
                noiDung: `${empName}: ${tom}. Còn ${sau.dong.length} mã. In lại phiếu, bỏ phiếu in cũ.`,
                link: `/kho?v=xuat&px=${pid}`,
              });
            }
            return mmtbJson({ success: true, data: sau });
          }
          if (!chuaDuyet) return mmtbJson({ success: false, error: "Yêu cầu đã duyệt, không sửa được nữa" }, 409);
          if (!(laNguoiTao || (quyenDuyet && p.trang_thai === "NHAP"))) {
            return mmtbJson({ success: false, error: "Chỉ người tạo (hoặc người duyệt, khi yêu cầu đang chờ duyệt) sửa được" }, 403);
          }
          const body = await request.json().catch(() => ({}));
          const dau = khoYcDau({ donViNhan: p.don_vi_nhan, lyDo: p.ly_do, workCenter: p.work_center, ghiChu: p.ghi_chu, fileName: p.file_name, ...body });
          if (dau.loi) return mmtbJson({ success: false, error: dau.loi }, 400);
          const stmts = [];
          if (Array.isArray(body.dong)) {
            const kq = khoYcDong(body.dong);
            if (kq.loi) return mmtbJson({ success: false, error: kq.loi }, 400);
            stmts.push(...(await khoYcGhi(env, pid, kq)));
          }
          const guiLai = p.trang_thai === "TRA_LAI" && laNguoiTao;
          stmts.push(
            env.DB.prepare(
              `UPDATE kho_phieu_xuat SET don_vi_nhan = ?, ly_do = ?, work_center = ?, ghi_chu = ?, file_name = ?, updated_at = CURRENT_TIMESTAMP
                 ${guiLai ? ", trang_thai = 'NHAP', tra_lai_ly_do = NULL, tra_lai_by_name = NULL, tra_lai_at = NULL" : ""} WHERE id = ?`
            ).bind(dau.donViNhan, dau.lyDo, dau.workCenter || null, dau.ghiChu || null, dau.fileName || null, pid)
          );
          await env.DB.batch(stmts);
          const sau = await khoPhieuChiTiet(env, pid);
          if (guiLai) {
            khoBaoViec(env, ctx, user, async () => [await khoNguoiCoQuyen(env, "duyet"), await khoNhomQuanTri(env)], {
              loai: "yc",
              tieuDe: `Yêu cầu xuất ${p.ma_phieu} đã sửa, chờ duyệt lại`,
              noiDung: `${sau.so ? `SO ${sau.so}` : "Không SO"}: ${sau.dong.length} mã (${empName} gửi lại)`,
              link: `/kho?v=xuat&px=${pid}`,
            });
          }
          return mmtbJson({ success: true, data: sau });
        }
        if (pxMatch[2] === "/duyet" && method === "POST") {
          if (!quyenDuyet) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Duyệt yêu cầu xuất" }, 403);
          if (p.trang_thai !== "NHAP") return mmtbJson({ success: false, error: p.trang_thai === "TRA_LAI" ? "Yêu cầu đang trả lại, chờ người tạo sửa" : "Yêu cầu đã được duyệt rồi" }, 409);
          const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM kho_phieu_xuat_dong WHERE phieu_id = ?").bind(pid).first();
          if (!Number((n && n.n) || 0)) return mmtbJson({ success: false, error: "Yêu cầu chưa có mã nào" }, 400);
          // 6/11/2026: người duyệt điền đơn vị nhận + lý do (bắt buộc), work center, ghi chú ngay lúc duyệt.
          const body = await request.json().catch(() => ({}));
          const dau = khoYcDau({ donViNhan: p.don_vi_nhan, lyDo: p.ly_do, workCenter: p.work_center, ghiChu: p.ghi_chu, ...body }, true);
          if (dau.loi) return mmtbJson({ success: false, error: dau.loi }, 400);
          // 03/12/2026: Số XK SAP bắt buộc lúc duyệt và lưu cùng lần duyệt (trước đây ô Số XK SAP có nút Lưu riêng → duyệt / in mà
          // chưa Lưu thì tờ in trống).
          const soXkSap = khoText(body.soXkSap != null ? body.soXkSap : p.so_xk_sap, 40);
          if (!soXkSap) return mmtbJson({ success: false, error: "Nhập Số XK SAP" }, 400);
          // 03/12/2026: chốt cách chia theo ngày nhập lúc duyệt (đã sửa tay thì giữ, không thì chia theo tồn lúc này).
          const ctTruoc = await khoPhieuChiTiet(env, pid);
          const kq = await env.DB.prepare(
            `UPDATE kho_phieu_xuat SET trang_thai = 'DA_DUYET', duyet_by_emp = ?, duyet_by_name = ?, duyet_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP,
               don_vi_nhan = ?, ly_do = ?, work_center = ?, ghi_chu = ?, so_xk_sap = ? WHERE id = ? AND trang_thai = 'NHAP'`
          ).bind(user.empCode, empName, dau.donViNhan, dau.lyDo, dau.workCenter || null, dau.ghiChu || null, soXkSap, pid).run();
          // 2 người bấm Duyệt cùng lúc: người sau không ghi đè cách chia / Số XK SAP, không báo lặp.
          if (!(kq && kq.meta && kq.meta.changes)) return mmtbJson({ success: false, error: "Yêu cầu vừa được người khác duyệt, bấm Làm mới" }, 409);
          const ghiNgay = khoGhiNgaySql(env, pid, new Map(ctTruoc.dong.filter((d) => d.ngay && d.ngay.length).map((d) => [d.ma, d.ngay.filter((x) => x.sl > 0.0005).map((x) => ({ ngay: x.ngay, sl: x.sl }))])));
          if (ghiNgay.length) await env.DB.batch(ghiNgay);
          // Duyệt → người có quyền Xuất kho + người tạo.
          khoBaoViec(env, ctx, user, async () => [await khoNguoiCoQuyen(env, "xuat"), p.created_by_emp], {
            loai: "yc",
            tieuDe: `Yêu cầu xuất ${p.ma_phieu} đã duyệt`,
            noiDung: `${dau.donViNhan}: ${n.n} mã (${empName} duyệt). In phiếu, quét QR trên phiếu để xuất.`,
            link: `/kho?v=xuat&px=${pid}`,
          });
          // Nhóm Zalo kho: mã có tồn không đủ số yêu cầu (5/11/2026).
          khoNotifyBg(ctx, () => khoZaloXuatThieu(env, pid, "duyet", empName));
          return mmtbJson({ success: true, data: await khoPhieuChiTiet(env, pid) });
        }
        if (pxMatch[2] === "/tra-lai" && method === "POST") {
          if (!quyenDuyet) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Duyệt yêu cầu xuất" }, 403);
          if (p.trang_thai !== "NHAP") return mmtbJson({ success: false, error: "Chỉ trả lại được yêu cầu đang chờ duyệt" }, 409);
          const body = await request.json().catch(() => ({}));
          const lyDo = khoText(body.lyDo, 300);
          if (!lyDo) return mmtbJson({ success: false, error: "Ghi lý do trả lại để người tạo biết sửa gì" }, 400);
          await env.DB.prepare(
            "UPDATE kho_phieu_xuat SET trang_thai = 'TRA_LAI', tra_lai_ly_do = ?, tra_lai_by_name = ?, tra_lai_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND trang_thai = 'NHAP'"
          ).bind(lyDo, empName, pid).run();
          khoBaoViec(env, ctx, user, async () => [p.created_by_emp], {
            loai: "yc",
            tieuDe: `Yêu cầu xuất ${p.ma_phieu} bị trả lại`,
            noiDung: `${empName}: ${lyDo}`,
            link: `/kho?v=xuat&px=${pid}`,
          });
          return mmtbJson({ success: true, data: await khoPhieuChiTiet(env, pid) });
        }
        // 03/12/2026: người duyệt sửa cách chia 1 mã theo ngày nhập (trước hoặc sau duyệt, rồi in lại). body { ma, ngay: [{ ngay, sl }] }
        // — tổng phải bằng số yêu cầu; ngay "" = phần thiếu.
        if (pxMatch[2] === "/ngay" && method === "POST") {
          if (!quyenDuyet) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Duyệt yêu cầu xuất" }, 403);
          if (["DA_DONG", "DA_GOP"].includes(p.trang_thai)) return mmtbJson({ success: false, error: "Phiếu đã đóng / đã gộp, không sửa được" }, 409);
          const body = await request.json().catch(() => ({}));
          const ma = String(body.ma || "").trim().toUpperCase();
          const d = await env.DB.prepare("SELECT dinh_muc FROM kho_phieu_xuat_dong WHERE phieu_id = ? AND ma = ?").bind(pid, ma).first();
          if (!d) return mmtbJson({ success: false, error: `Mã ${ma || "(trống)"} không có trong phiếu` }, 400);
          const k = kiemChiaNgay(khoNum(d.dinh_muc), body.ngay);
          if (k.loi) return mmtbJson({ success: false, error: k.loi }, 400);
          await env.DB.batch(khoGhiNgaySql(env, pid, new Map([[ma, k.ds]])));
          return mmtbJson({ success: true, data: await khoPhieuChiTiet(env, pid) });
        }
        if (pxMatch[2] === "/sap" && method === "POST") {
          if (!(quyenDuyet || (await khoCoQuyen(env, user, "xuat")))) return mmtbJson({ success: false, error: "Chỉ người duyệt hoặc người có quyền Xuất kho ghi Số XK SAP" }, 403);
          const body = await request.json().catch(() => ({}));
          // 03/12/2026: phiếu đã duyệt bắt buộc có Số XK SAP — không xoá trắng được.
          if (!khoText(body.soXkSap, 40) && !chuaDuyet) return mmtbJson({ success: false, error: "Số XK SAP bắt buộc với phiếu đã duyệt" }, 400);
          await env.DB.prepare("UPDATE kho_phieu_xuat SET so_xk_sap = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(khoText(body.soXkSap, 40) || null, pid).run();
          return mmtbJson({ success: true, data: await khoPhieuChiTiet(env, pid) });
        }
        if (pxMatch[2] === "/dong" && method === "POST") {
          if (!quyenDuyet) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Duyệt yêu cầu xuất" }, 403);
          if (p.trang_thai !== "DA_DUYET" && p.trang_thai !== "DA_XUAT_DU") return mmtbJson({ success: false, error: "Chỉ đóng được yêu cầu đã duyệt" }, 409);
          await env.DB.prepare(
            "UPDATE kho_phieu_xuat SET trang_thai = 'DA_DONG', dong_by_name = ?, dong_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
          ).bind(empName, pid).run();
          khoBaoViec(env, ctx, user, async () => [p.created_by_emp, p.duyet_by_emp, await khoNguoiCoQuyen(env, "xuat")], {
            loai: "yc",
            tieuDe: `Yêu cầu xuất ${p.ma_phieu} đã đóng`,
            noiDung: `${empName} đóng phiếu, kho không xuất theo phiếu này nữa.`,
            link: `/kho?v=xuat&px=${pid}`,
          });
          return mmtbJson({ success: true, data: await khoPhieuChiTiet(env, pid) });
        }
        if (pxMatch[2] === "/tach" && method === "POST") {
          if (!quyenDuyet) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Duyệt yêu cầu xuất" }, 403);
          if (p.trang_thai !== "NHAP") return mmtbJson({ success: false, error: "Chỉ tách lại được phiếu gộp chưa duyệt" }, 409);
          const con = (await env.DB.prepare("SELECT id, ma_phieu, created_by_emp FROM kho_phieu_xuat WHERE gop_vao_id = ? AND trang_thai = 'DA_GOP' ORDER BY ma_phieu").bind(pid).all()).results || [];
          if (!con.length) return mmtbJson({ success: false, error: "Phiếu này không phải phiếu gộp" }, 400);
          await env.DB.batch([
            env.DB.prepare("UPDATE kho_phieu_xuat SET trang_thai = 'NHAP', gop_vao_id = NULL, updated_at = CURRENT_TIMESTAMP WHERE gop_vao_id = ? AND trang_thai = 'DA_GOP'").bind(pid),
            env.DB.prepare("DELETE FROM kho_phieu_xuat_dong WHERE phieu_id = ?").bind(pid),
            env.DB.prepare("DELETE FROM kho_phieu_xuat_ct WHERE phieu_id = ?").bind(pid),
            env.DB.prepare("DELETE FROM kho_phieu_xuat WHERE id = ? AND trang_thai = 'NHAP'").bind(pid),
            env.DB.prepare("DELETE FROM kho_phieu_xuat_ngay WHERE phieu_id = ? AND phieu_id NOT IN (SELECT id FROM kho_phieu_xuat)").bind(pid),
          ]);
          khoBaoViec(env, ctx, user, async () => [...new Set(con.map((x) => x.created_by_emp).filter(Boolean))], {
            loai: "yc",
            tieuDe: `Đã tách lại ${p.ma_phieu}`,
            noiDung: `${con.map((x) => x.ma_phieu).join(", ")} trở về chờ duyệt (${empName} tách lại).`,
            link: `/kho?v=xuat&px=${con[0].id}`,
          });
          return mmtbJson({ success: true, data: { id: pid, tachRa: con.map((x) => ({ id: x.id, maPhieu: x.ma_phieu })) } });
        }
        if (method === "DELETE" && !pxMatch[2]) {
          if (!chuaDuyet) return mmtbJson({ success: false, error: p.trang_thai === "DA_GOP" ? "Yêu cầu đã được gộp vào phiếu khác, không xoá được" : "Yêu cầu đã duyệt, không xoá được" }, 409);
          if (!(laNguoiTao || quyenDuyet)) return mmtbJson({ success: false, error: "Chỉ người tạo hoặc người duyệt xoá được" }, 403);
          const gop = await env.DB.prepare("SELECT COUNT(*) AS n FROM kho_phieu_xuat WHERE gop_vao_id = ?").bind(pid).first();
          if (Number((gop && gop.n) || 0)) return mmtbJson({ success: false, error: "Phiếu gộp: bấm Tách lại để trả các yêu cầu gốc về chờ duyệt" }, 409);
          await env.DB.batch([
            env.DB.prepare("DELETE FROM kho_phieu_xuat_dong WHERE phieu_id = ?").bind(pid),
            env.DB.prepare("DELETE FROM kho_phieu_xuat_ct WHERE phieu_id = ?").bind(pid),
            env.DB.prepare("DELETE FROM kho_phieu_xuat WHERE id = ? AND trang_thai IN ('NHAP', 'TRA_LAI')").bind(pid),
            env.DB.prepare("DELETE FROM kho_phieu_xuat_ngay WHERE phieu_id = ? AND phieu_id NOT IN (SELECT id FROM kho_phieu_xuat)").bind(pid),
          ]);
          return mmtbJson({ success: true, data: { id: pid } });
        }
        return mmtbJson({ success: false, error: "Không tìm thấy" }, 404);
      }
      if (pxMatch[2] === "/tra-lai" || pxMatch[2] === "/sap" || pxMatch[2] === "/tach") return mmtbJson({ success: false, error: "Không tìm thấy" }, 404);
      if (!(await khoCoQuyenPhieu(env, user))) return mmtbJson({ success: false, error: "Bạn chưa được cấp quyền Lập / duyệt phiếu xuất" }, 403);
      if (method === "PATCH" && !pxMatch[2]) {
        if (p.trang_thai !== "NHAP") return mmtbJson({ success: false, error: "Phiếu đã duyệt, không sửa được nữa" }, 409);
        const body = await request.json().catch(() => ({}));
        const stmts = [];
        if (Array.isArray(body.dong)) {
          const dong = [];
          for (const d of body.dong.slice(0, 300)) {
            const ma = String((d && d.ma) || "").replace(/\s+/g, "").toUpperCase();
            const dm = khoNum(d && d.dinhMuc);
            if (!KHO_MA_SAP_RE.test(ma)) return mmtbJson({ success: false, error: `Mã SAP "${(d && d.ma) || ""}" không đúng dạng 10 ký tự (VD P12ST1CK30)` }, 400);
            if (!(dm > 0) || dm >= 1e7) return mmtbJson({ success: false, error: `Định mức của ${ma} phải lớn hơn 0` }, 400);
            if (!dong.some((x) => x.ma === ma)) dong.push({ ma, dinh_muc: Math.round(dm * 1000) / 1000 });
          }
          const ten = await khoTenMa(env, p.so, dong.map((d) => d.ma));
          const rows = dong.map((d) => ({ ...d, ten: (ten.get(d.ma) || {}).ten || "", dvt: (ten.get(d.ma) || {}).dvt || "" }));
          stmts.push(env.DB.prepare("DELETE FROM kho_phieu_xuat_dong WHERE phieu_id = ?").bind(pid));
          if (rows.length) {
            stmts.push(
              env.DB.prepare(
                `INSERT INTO kho_phieu_xuat_dong (phieu_id, ma, ten, dvt, dinh_muc, thu_tu)
                 SELECT ?, json_extract(value, '$.ma'), json_extract(value, '$.ten'), json_extract(value, '$.dvt'), json_extract(value, '$.dinh_muc'), CAST(key AS INTEGER) FROM json_each(?)`
              ).bind(pid, JSON.stringify(rows))
            );
          }
        }
        if ("ghiChu" in body) stmts.push(env.DB.prepare("UPDATE kho_phieu_xuat SET ghi_chu = ? WHERE id = ?").bind(khoText(body.ghiChu, 300), pid));
        stmts.push(env.DB.prepare("UPDATE kho_phieu_xuat SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(pid));
        await env.DB.batch(stmts);
        return mmtbJson({ success: true, data: await khoPhieuChiTiet(env, pid) });
      }
      if (pxMatch[2] === "/duyet" && method === "POST") {
        if (p.trang_thai !== "NHAP") return mmtbJson({ success: false, error: "Phiếu đã được duyệt rồi" }, 409);
        const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM kho_phieu_xuat_dong WHERE phieu_id = ?").bind(pid).first();
        if (!Number((n && n.n) || 0)) return mmtbJson({ success: false, error: "Phiếu chưa có mã nào — thêm mã trước khi duyệt" }, 400);
        await env.DB.prepare(
          "UPDATE kho_phieu_xuat SET trang_thai = 'DA_DUYET', duyet_by_emp = ?, duyet_by_name = ?, duyet_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND trang_thai = 'NHAP'"
        ).bind(user.empCode, empName, pid).run();
        // Duyệt → người có quyền Xuất kho + người lập phiếu.
        khoBaoViec(env, ctx, user, async () => [await khoNguoiCoQuyen(env, "xuat"), p.created_by_emp], {
          loai: "phieu",
          tieuDe: `Phiếu xuất ${p.ma_phieu} đã duyệt`,
          noiDung: `SO ${p.so}${p.project ? ` (${p.project})` : ""}, ${n.n} mã (${empName} duyệt). Mở Xuất kho để xuất.`,
          link: `/kho?v=xuat&px=${pid}`,
        });
        return mmtbJson({ success: true, data: await khoPhieuChiTiet(env, pid) });
      }
      if (pxMatch[2] === "/dong" && method === "POST") {
        if (p.trang_thai !== "DA_DUYET" && p.trang_thai !== "DA_XUAT_DU") return mmtbJson({ success: false, error: "Chỉ đóng được phiếu đã duyệt" }, 409);
        await env.DB.prepare(
          "UPDATE kho_phieu_xuat SET trang_thai = 'DA_DONG', dong_by_name = ?, dong_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).bind(empName, pid).run();
        // Đóng tay → người lập, người duyệt + người có quyền Xuất kho (thôi xuất theo phiếu này).
        khoBaoViec(env, ctx, user, async () => [p.created_by_emp, p.duyet_by_emp, await khoNguoiCoQuyen(env, "xuat")], {
          loai: "phieu",
          tieuDe: `Phiếu xuất ${p.ma_phieu} đã đóng`,
          noiDung: `SO ${p.so}. ${empName} đóng phiếu, kho không xuất theo phiếu này nữa.`,
          link: `/kho?v=xuat&px=${pid}`,
        });
        return mmtbJson({ success: true, data: await khoPhieuChiTiet(env, pid) });
      }
      if (method === "DELETE" && !pxMatch[2]) {
        if (p.trang_thai !== "NHAP") return mmtbJson({ success: false, error: "Chỉ xoá được phiếu nháp (chưa duyệt)" }, 409);
        await env.DB.batch([
          env.DB.prepare("DELETE FROM kho_phieu_xuat_dong WHERE phieu_id = ?").bind(pid),
          env.DB.prepare("DELETE FROM kho_phieu_xuat WHERE id = ? AND trang_thai = 'NHAP'").bind(pid),
          env.DB.prepare("DELETE FROM kho_phieu_xuat_ngay WHERE phieu_id = ? AND phieu_id NOT IN (SELECT id FROM kho_phieu_xuat)").bind(pid),
        ]);
        return mmtbJson({ success: true, data: { id: pid } });
      }
      return mmtbJson({ success: false, error: "Không tìm thấy" }, 404);
    }

    // ---- Phiếu nhập theo chứng từ NCU (31/10/2026) — ai vào web kho cũng tải / xem; giá chỉ nhóm quản trị ----
    if (sub === "/phieu-nhap" && method === "GET") {
      const q = String(searchParams.get("q") || "").trim();
      const like = `%${q}%`;
      // nguon (26/11/2026): FILE = chứng từ tải lên (mục Phiếu nhập), DAN = dán tay (mục Phiếu dán tay); trống = cả hai như cũ.
      // Lọc ở máy chủ để mỗi loại có đủ 300 phiếu mới nhất (trước lấy chung 300 rồi web mới bỏ phiếu dán → mất chứng từ cũ).
      const nguon = ["FILE", "DAN"].includes(searchParams.get("nguon")) ? searchParams.get("nguon") : "";
      const { results } = await env.DB.prepare(
        `SELECT * FROM kho_phieu_nhap
         WHERE (? = '' OR nguon = ?)
           AND (? = '' OR ma_phieu LIKE ? OR so_chung_tu LIKE ? OR ncc_ten LIKE ? OR ncc_ma LIKE ? OR file_name LIKE ?
                OR id IN (SELECT phieu_id FROM kho_phieu_nhap_dong WHERE ma LIKE ? OR po LIKE ?))
         ORDER BY created_at DESC LIMIT 300`
      ).bind(nguon, nguon, q, like.toUpperCase(), like, like, like, like, like.toUpperCase(), like).all();
      const rows = results || [];
      const dong = await khoPnDong(env, rows.map((r) => r.id), false);
      return mmtbJson({ success: true, data: rows.map((r) => khoPnRow(r, dong.get(r.id))) });
    }
    // Cách ghép cột đã lưu cho các mẫu file lạ (theo chữ ký dòng tiêu đề).
    if (sub === "/phieu-nhap/mau" && method === "GET") {
      const { results } = await env.DB.prepare("SELECT * FROM kho_nhap_mau ORDER BY updated_at DESC LIMIT 300").all();
      const data = [];
      for (const r of results || []) {
        try {
          data.push({ sig: r.sig, map: JSON.parse(r.map_json), nccTen: r.ncc_ten || "" });
        } catch (e) {}
      }
      return mmtbJson({ success: true, data });
    }
    // AI đề xuất ghép cột chứng từ (6/11/2026, Cloudflare Workers AI): web gửi ~40 dòng đầu của sheet (chữ, đã cắt ngắn) → dòng
    // tiêu đề, cột nào là mã SAP / số lượng…, mã invoice, ngày, tên NCU. Chỉ là đề xuất — người dùng xem trên bảng ghép cột, sửa rồi
    // bấm Dùng. Không có binding AI / AI lỗi / hết hạn mức → báo lỗi, người dùng ghép tay.
    if (sub === "/phieu-nhap/ai-ghep" && method === "POST") {
      if (mobile) return mmtbJson({ success: false, error: "Dùng trên web" }, 403);
      if (!env.AI) return mmtbJson({ success: false, error: "AI chưa được bật cho web này" }, 503);
      const body = await request.json().catch(() => ({}));
      const aoa = (Array.isArray(body.aoa) ? body.aoa : []).slice(0, 45).map((r) => (Array.isArray(r) ? r.slice(0, 30).map((v) => khoText(v, 60) || "") : []));
      if (!aoa.some((r) => r.some(Boolean))) return mmtbJson({ success: false, error: "Sheet trống" }, 400);
      const chu = (c) => (c < 26 ? "" : String.fromCharCode(64 + Math.floor(c / 26))) + String.fromCharCode(65 + (c % 26));
      const so = (s) => {
        const m = /^([A-Z]{1,2})$/.exec(String(s || "").trim().toUpperCase());
        if (!m) return undefined;
        const c = m[1].length === 1 ? m[1].charCodeAt(0) - 65 : (m[1].charCodeAt(0) - 64) * 26 + m[1].charCodeAt(1) - 65;
        return c >= 0 && c < 30 ? c : undefined;
      };
      const bang = aoa
        .map((r, i) => {
          const o = r.map((v, c) => (v ? `${chu(c)}=${v}` : "")).filter(Boolean);
          return o.length ? `Row ${i + 1}: ${o.join(" | ")}` : "";
        })
        .filter(Boolean)
        .join("\n");
      const COT = {
        ma: "company material code (SAP code, exactly 10 letters/digits like P12SN1CK39 or P12SL28441; often in a REMARK / Material / Mã SAP column)",
        sl: "quantity shipped (number)",
        dvt: "unit of quantity (YD, M, SF, PCS, KG…)",
        po: "PO / order number",
        ten: "item description / material name",
        mau: "color / colour",
        kho: "width (e.g. 54\")",
        lot: "dye lot / lot number",
        soCay: "number of rolls / pieces / packages",
        donGia: "unit price",
        thanhTien: "amount / total value",
      };
      const schema = {
        type: "object",
        properties: {
          header_row: { type: "integer" },
          ...Object.fromEntries(Object.keys(COT).map((k) => [k, { type: "string" }])),
          invoice_no: { type: "string" },
          invoice_date: { type: "string" },
          supplier_name: { type: "string" },
        },
        required: ["header_row", ...Object.keys(COT), "invoice_no", "invoice_date", "supplier_name"],
      };
      let kq;
      try {
        const r = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
          messages: [
            {
              role: "system",
              content:
                "You map columns of a supplier invoice / packing list spreadsheet for a shoe factory warehouse (buyer: THAI BINH KIEN GIANG / TBS). " +
                "Cells are given as ColumnLetter=value per row. Answer with the 1-based row number of the table header row and, for each field, the column letter " +
                "holding it in the item rows below the header (empty string if the file has no such column). Fields:\n" +
                Object.entries(COT)
                  .map(([k, t]) => `- ${k}: ${t}`)
                  .join("\n") +
                "\nAlso read from the top of the sheet: invoice_no (invoice / document number), invoice_date as YYYY-MM-DD (empty if unsure), and supplier_name " +
                "(the seller / shipper company, never THAI BINH or TBS). Use empty strings when unknown.",
            },
            { role: "user", content: bang.slice(0, 12000) },
          ],
          response_format: { type: "json_schema", json_schema: schema },
          max_tokens: 400,
          temperature: 0,
        });
        kq = r && typeof r.response === "object" ? r.response : JSON.parse(String((r && r.response) || "{}"));
      } catch (e) {
        return mmtbJson({ success: false, error: `AI chưa ghép được (${String((e && e.message) || e).slice(0, 120)}). Ghép tay trên bảng.` }, 502);
      }
      const cols = {};
      const dung = new Set();
      for (const k of Object.keys(COT)) {
        const c = so(kq[k]);
        if (c === undefined || dung.has(c)) continue;
        dung.add(c);
        cols[k] = c;
      }
      const h = Number(kq.header_row);
      const header = Number.isInteger(h) && h >= 1 && h <= aoa.length ? h - 1 : -1;
      const ngay = /^\d{4}-\d{2}-\d{2}$/.test(String(kq.invoice_date || "")) ? kq.invoice_date : "";
      const nccTen = khoText(kq.supplier_name, 120);
      return mmtbJson({
        success: true,
        data: {
          map: { header: Math.max(0, header), cols },
          soChungTu: khoText(kq.invoice_no, 80),
          ngay,
          nccTen: /thai\s*binh|\btbs\b/i.test(nccTen) ? "" : nccTen,
        },
      });
    }
    // Trước khi tạo phiếu: tên / ĐVT / NCU theo danh mục cho các mã của chứng từ, NCU gợi ý (nhiều mã nhất), phiếu trùng.
    if (sub === "/phieu-nhap/goi-y" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const mas = [...new Set((Array.isArray(body.mas) ? body.mas : []).map((m) => String(m || "").replace(/\s+/g, "").toUpperCase()).filter((m) => KHO_MA_SAP_RE.test(m)))].slice(0, 500);
      const [ten, ncu, tay, tk] = await Promise.all([
        khoTenMa(env, "", mas),
        khoNcuTheoMa(env, mas),
        env.DB.prepare("SELECT * FROM kho_ma_tay WHERE ma IN (SELECT value FROM json_each(?))").bind(JSON.stringify(mas)).all(),
        env.DB.prepare("SELECT ma, MAX(mau) AS mau FROM kho_ton_kho WHERE ma IN (SELECT value FROM json_each(?)) AND TRIM(COALESCE(mau, '')) != '' GROUP BY ma").bind(JSON.stringify(mas)).all(),
      ]);
      const tayMap = new Map((tay.results || []).map((r) => [r.ma, r]));
      const tkMau = new Map((tk.results || []).map((r) => [r.ma, r.mau]));
      const dem = new Map();
      for (const n of ncu.values()) {
        const k = khoNccKhoa(n.ma, n.ten);
        const x = dem.get(k) || { ma: khoNccMa(n.ma) || "", ten: n.ten || "", n: 0 };
        x.n++;
        dem.set(k, x);
      }
      const nccList = [...dem.values()].sort((a, b) => b.n - a.n);
      const nccMa = body.nccMa !== undefined || body.nccTen !== undefined ? body.nccMa : nccList[0] && nccList[0].ma;
      const nccTen = body.nccMa !== undefined || body.nccTen !== undefined ? body.nccTen : nccList[0] && nccList[0].ten;
      return mmtbJson({
        success: true,
        data: {
          ma: Object.fromEntries(
            mas.map((m) => {
              const t = ten.get(m) || {};
              const n = ncu.get(m) || {};
              const a = tayMap.get(m) || {};
              return [
                m,
                {
                  ten: t.ten || "",
                  dvt: t.dvt || "",
                  nccMa: n.ma || "",
                  nccTen: n.ten || "",
                  color: a.mau || tkMau.get(m) || "",
                  codeColor: a.pantone || "",
                  quiCach: a.qui_cach || "",
                  kho: a.kho || "",
                },
              ];
            })
          ),
          ncc: nccList,
          trung: await khoPnTrung(env, body.soChungTu, nccMa, nccTen),
        },
      });
    }
    // ---- File gốc (6/11/2026): web gửi lên ngay sau khi tạo phiếu (chứng từ CT / yêu cầu xuất YC) — file + bảng sheet đã đọc
    // (bang: { sheet, aoa, header, gia: cột giá, cot: { ma, text, maThayThe } }) + ảnh trang PDF (trang). Chỉ người tạo phiếu
    // (hoặc nhóm quản trị) gắn file. Tối đa 10 MB. Gắn lại (sửa yêu cầu, tải file khác) thì phiếu trỏ file mới. ----
    if (sub === "/file" && method === "POST") {
      if (mobile) return mmtbJson({ success: false, error: "Tải file trên web" }, 403);
      const r2 = khoR2(env);
      if (!r2) return mmtbJson({ success: false, error: "Máy chủ chưa có nơi lưu file" }, 500);
      const form = await request.formData().catch(() => null);
      const file = form && form.get("file");
      const loai = form && form.get("loai");
      if (!file || typeof file === "string" || (loai !== "CT" && loai !== "YC")) return mmtbJson({ success: false, error: "Thiếu file" }, 400);
      if (file.size > 10 * 1024 * 1024) return mmtbJson({ success: false, error: "File lớn hơn 10 MB, không lưu file gốc" }, 400);
      const ten = khoText(file.name, 200) || "file";
      const pdf = /\.pdf$/i.test(ten);
      if (!pdf && !/\.(xlsx|xlsm|xls|csv)$/i.test(ten)) return mmtbJson({ success: false, error: "Chỉ lưu file Excel / PDF" }, 400);
      let ids = [];
      try {
        ids = JSON.parse(String(form.get("phieuIds") || "[]"));
      } catch (e) {}
      ids = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)))].slice(0, 200);
      if (!ids.length) return mmtbJson({ success: false, error: "Thiếu phiếu" }, 400);
      const bangPhieu = loai === "CT" ? "kho_phieu_nhap" : "kho_phieu_xuat";
      const { results: ps } = await env.DB.prepare(`SELECT id, created_by_emp FROM ${bangPhieu} WHERE id IN (SELECT value FROM json_each(?))${loai === "YC" ? " AND loai = 'YC'" : ""}`)
        .bind(JSON.stringify(ids))
        .all();
      if ((ps || []).length !== ids.length) return mmtbJson({ success: false, error: "Không tìm thấy phiếu" }, 404);
      if (!user.isExecutiveOrAdmin && ps.some((p) => p.created_by_emp !== user.empCode)) return mmtbJson({ success: false, error: "Chỉ người tạo phiếu gắn file gốc" }, 403);
      // Bảng để vẽ ảnh: chỉ giữ chuỗi, cắt bớt cho gọn.
      let bang = null;
      const bangRaw = form.get("bang");
      if (typeof bangRaw === "string" && bangRaw.length < 6 * 1024 * 1024) {
        try {
          const b = JSON.parse(bangRaw);
          const so = (v) => (Number.isInteger(v) && v >= -1 && v < 100000 ? v : undefined);
          if (b && Array.isArray(b.aoa)) {
            bang = {
              sheet: khoText(b.sheet, 80),
              aoa: b.aoa.slice(0, 3000).map((r) => (Array.isArray(r) ? r.slice(0, 80).map((c) => String(c ?? "").slice(0, 200)) : [])),
              header: so(b.header) ?? -1,
              gia: (Array.isArray(b.gia) ? b.gia : []).map(so).filter((x) => x !== undefined && x >= 0).slice(0, 20),
              cot: Object.fromEntries(["ma", "text", "maThayThe"].map((k) => [k, so(b.cot && b.cot[k])]).filter(([, v]) => v !== undefined && v >= 0)),
              // 01/12/2026: ô ngày đã đọc ra dd.mm.yyyy ở trình duyệt (xem khoNgayFile).
              ...(b.ngayVn === true ? { ngayVn: true } : {}),
            };
          }
        } catch (e) {}
      }
      const trang = form.get("trang");
      const coTrang = pdf && trang && typeof trang !== "string" && trang.size > 0 && trang.size < 8 * 1024 * 1024;
      const id = crypto.randomUUID().replace(/-/g, "");
      await r2.put(`kho/file/${id}/goc`, await file.arrayBuffer(), { httpMetadata: { contentType: file.type || (pdf ? "application/pdf" : "application/octet-stream") } });
      if (bang) await r2.put(`kho/file/${id}/bang.json`, JSON.stringify(bang), { httpMetadata: { contentType: "application/json" } });
      if (coTrang) await r2.put(`kho/file/${id}/trang.png`, await trang.arrayBuffer(), { httpMetadata: { contentType: "image/png" } });
      await env.DB.batch([
        env.DB.prepare("INSERT INTO kho_file (id, loai, ten, mime, kich_thuoc, kieu, co_bang, co_trang, created_by_emp, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(
          id, loai, ten, khoText(file.type, 120) || null, file.size, pdf ? "PDF" : "EXCEL", bang ? 1 : 0, coTrang ? 1 : 0, user.empCode, empName
        ),
        env.DB.prepare(`UPDATE ${bangPhieu} SET file_id = ? WHERE id IN (SELECT value FROM json_each(?))`).bind(id, JSON.stringify(ids)),
      ]);
      return mmtbJson({ success: true, data: { id, ten } });
    }
    // Mở / tải lại file gốc: chứng từ (có giá) — người được xem giá; yêu cầu xuất — web kho, link duyệt xuất, link chứng từ (chỉ
    // file mình tải).
    const fileMatch = sub.match(/^\/file\/([0-9a-f]{32})$/);
    if (fileMatch && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Mở file trên web" }, 403);
      const f = await env.DB.prepare("SELECT * FROM kho_file WHERE id = ?").bind(fileMatch[1]).first();
      const duoc = f && (f.loai === "CT" ? xemGia : !chungTu || f.created_by_emp === user.empCode || user.isExecutiveOrAdmin);
      if (!f || !duoc) return mmtbJson({ success: false, error: "Không mở được file này" }, f ? 403 : 404);
      const o = await khoR2(env).get(`kho/file/${f.id}/goc`);
      if (!o) return mmtbJson({ success: false, error: "File gốc không còn trên máy chủ" }, 404);
      return new Response(o.body, {
        headers: {
          "Content-Type": f.mime || "application/octet-stream",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.ten || "file")}`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    if (sub === "/phieu-nhap" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      // Dán tay (31/10/2026): số chứng từ, số lượng không bắt buộc; NCU theo từng mã (danh mục), mã chưa có thì NCU chung.
      const dan = body.nguon === "DAN";
      // Link /chung-tu chỉ tải chứng từ (lưu, chưa in tem) — không dán dữ liệu, không in.
      if (chungTu && dan) return mmtbJson({ success: false, error: "Link chứng từ chỉ tải file chứng từ" }, 403);
      const chiLuu = chungTu || (!dan && body.chiLuu === true);
      const soChungTu = khoText(body.soChungTu, 80);
      if (!soChungTu && !dan) return mmtbJson({ success: false, error: "Nhập mã invoice (số chứng từ) — máy không đọc được trong file thì gõ tay" }, 400);
      const ngay = String(body.ngayChungTu || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ngay)) return mmtbJson({ success: false, error: "Chọn ngày chứng từ — ngày này in dưới mã QR trên tem" }, 400);
      const so = (v) => (v === null || v === undefined || v === "" || !isFinite(Number(v)) ? null : Number(v));
      const dong = [];
      for (const d of (Array.isArray(body.dong) ? body.dong : []).slice(0, 500)) {
        const ten = `Dòng ${(d && d.dongExcel) || dong.length + 1}`;
        const ma = String((d && d.ma) || "").replace(/\s+/g, "").toUpperCase();
        if (!KHO_MA_SAP_RE.test(ma)) return mmtbJson({ success: false, error: `${ten}: thiếu mã SAP 10 ký tự` }, 400);
        const coSl = !(d.sl === null || d.sl === undefined || d.sl === "");
        const sl = coSl ? khoNum(d.sl) : null;
        if (coSl ? !(sl > 0) || sl > 1e7 : !dan) return mmtbJson({ success: false, error: `${ten}: số lượng phải lớn hơn 0` }, 400);
        dong.push({
          thu_tu: dong.length + 1,
          dong_excel: parseInt(d.dongExcel, 10) || null,
          po: khoText(d.po, 80),
          ma,
          ten: khoText(d.ten, 300),
          ten_ct: khoText(d.tenCt, 300),
          mau: khoText(d.mau, 120),
          sl_goc: so(d.slGoc),
          dvt_goc: khoText(d.dvtGoc, 20),
          sl,
          dvt: khoText(d.dvt, 20),
          kho: khoText(d.kho, 30),
          lot: khoText(d.lot, 60),
          so_cay: parseInt(d.soCay, 10) > 0 ? parseInt(d.soCay, 10) : null,
          // 18/11/2026: chứng từ nhập luôn 1 tem / dòng (số lượng tổng của dòng, 1 ô nhập); số cây chỉ để xem.
          so_tem: 1,
          don_gia: so(d.donGia),
          thanh_tien: so(d.thanhTien),
          tien_te: khoText(d.tienTe, 8),
          qui_cach: khoText(d.quiCach, 80),
          color: khoText(d.color, 120),
          code_color: khoText(d.codeColor, 120),
          ncc_ma: null,
          ncc_ten: null,
          ncc_goc: dan ? "" : khoText(d.nccGoc, 200),
          size: khoText(d.size, 30),
        });
      }
      if (!dong.length) return mmtbJson({ success: false, error: "Chứng từ không có dòng nào có mã SAP để in tem" }, 400);
      const labelCount = dong.reduce((n, d) => n + d.so_tem, 0);
      if (labelCount > KHO_MAX_LABELS_PER_IMPORT) return mmtbJson({ success: false, error: `Quá nhiều tem (${labelCount}) — tối đa ${KHO_MAX_LABELS_PER_IMPORT} tem mỗi phiếu` }, 400);
      // NCU theo màn hình; trống thì theo danh mục (mã đầu tiên có NCU). Tên / ĐVT trống thì theo danh mục.
      let nccMa = khoNccMa(body.nccMa);
      let nccTen = khoText(body.nccTen, 200);
      const mas = [...new Set(dong.map((d) => d.ma))];
      const [tenDm, ncuDm] = await Promise.all([khoTenMa(env, "", mas), !dan && (nccMa || nccTen) ? Promise.resolve(null) : khoNcuTheoMa(env, mas)]);
      if (dan) {
        // NCU từng mã theo danh mục, mã chưa có thì NCU chung đã chọn (có thể trống).
        for (const d of dong) {
          const n = ncuDm.get(d.ma);
          d.ncc_ma = n ? khoNccMa(n.ma) : nccMa;
          d.ncc_ten = n ? khoText(n.ten, 200) : nccTen;
        }
      } else if (ncuDm) {
        const n = mas.map((m) => ncuDm.get(m)).find(Boolean);
        if (n) {
          nccMa = khoNccMa(n.ma);
          nccTen = khoText(n.ten, 200);
        }
      }
      // NCU gốc từng dòng (cột NCU GỐC): mã theo danh mục.
      const goc = await khoNccTheoTen(env, dong.map((d) => d.ncc_goc));
      for (const d of dong) {
        if (!d.ncc_goc) continue;
        const n = goc.get(d.ncc_goc.toUpperCase());
        d.ncc_ten = n ? khoText(n.ten, 200) : d.ncc_goc;
        d.ncc_ma = n ? n.ma : null;
      }
      const trung = soChungTu ? await khoPnTrung(env, soChungTu, nccMa, nccTen) : null;
      if (trung) {
        return mmtbJson(
          { success: false, error: `Chứng từ ${soChungTu} của ${nccTen || nccMa || "NCU này"} đã tải rồi (phiếu ${trung.maPhieu}, ${trung.createdByName}).`, trung },
          409
        );
      }
      for (const d of dong) {
        const t = tenDm.get(d.ma) || {};
        d.ten = d.ten || khoText(t.ten, 300) || d.ten_ct;
        d.dvt = d.dvt || khoText(t.dvt, 20);
      }
      const id = crypto.randomUUID();
      const batchId = crypto.randomUUID();
      let maPhieu = null;
      for (let i = 0; i < 3 && !maPhieu; i++) {
        const ma = await khoPnMa(env);
        const r = await env.DB.prepare(
          `INSERT OR IGNORE INTO kho_phieu_nhap (id, ma_phieu, so_chung_tu, so_chung_tu_key, ngay_chung_tu, ncc_ma, ncc_ten, ncc_khoa, file_name, sheet, ghi_chu,
             batch_id, created_by_emp, created_by_name, nguon) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(id, ma, soChungTu || "", soChungTu ? khoCtKey(soChungTu) : `DAN:${id}`, ngay, nccMa, nccTen, khoNccKhoa(nccMa, nccTen),
          dan ? null : khoText(body.fileName, 200), dan ? null : khoText(body.sheet, 80), khoText(body.ghiChu, 300), chiLuu ? null : batchId, user.empCode, empName,
          dan ? "DAN" : "FILE").run();
        if (r.meta && r.meta.changes) maPhieu = ma;
        else if (soChungTu && (await khoPnTrung(env, soChungTu, nccMa, nccTen))) return mmtbJson({ success: false, error: `Chứng từ ${soChungTu} vừa được tải ở máy khác` }, 409);
      }
      if (!maPhieu) return mmtbJson({ success: false, error: "Không tạo được mã phiếu, bấm lại" }, 409);
      const j = (f) => `json_extract(value, '$.${f}')`;
      const cot = ["thu_tu", "dong_excel", "po", "ma", "ten", "ten_ct", "mau", "sl_goc", "dvt_goc", "sl", "dvt", "kho", "lot", "so_cay", "so_tem", "don_gia", "thanh_tien", "tien_te",
        "qui_cach", "color", "code_color", "ncc_ma", "ncc_ten", "size"];
      const stmts = [];
      for (let i = 0; i < dong.length; i += 200) {
        stmts.push(
          env.DB.prepare(`INSERT INTO kho_phieu_nhap_dong (phieu_id, ${cot.join(", ")}) SELECT ?, ${cot.map(j).join(", ")} FROM json_each(?)`).bind(
            id,
            JSON.stringify(dong.slice(i, i + 200))
          )
        );
      }
      // Chỉ lưu chứng từ (mục "Tải chứng từ", 31/10/2026): chưa in tem — bên phiếu nhập gõ mã invoice, chọn dòng rồi in.
      if (!chiLuu) {
        stmts.push(
          env.DB.prepare("INSERT INTO kho_tem_batches (id, file_name, row_count, label_count, created_by_emp, created_by_name) VALUES (?, ?, ?, ?, ?, ?)").bind(
            batchId,
            khoText(`Phiếu nhập ${maPhieu} — ${dan ? "dán tay" : body.fileName || soChungTu}`, 200),
            dong.length,
            labelCount,
            user.empCode,
            empName
          )
        );
        // Tem: dòng 1 tem điền sẵn số lượng chứng từ, dòng nhiều tem để trống (thủ kho nhập tay).
        for (const d of dong) {
          for (let c = 1; c <= d.so_tem; c++) {
            stmts.push(
              khoPnTemStmt(env, { d, dan, maPhieu, soChungTu, ngay, batchId, copyNo: c, soLuong: d.so_tem === 1 ? d.sl : null, nccTen, nccMa, user, empName, pid: id }).stmt
            );
          }
        }
      }
      try {
        for (let i = 0; i < stmts.length; i += 200) await env.DB.batch(stmts.slice(i, i + 200));
      } catch (e) {
        await env.DB.batch([
          env.DB.prepare("DELETE FROM kho_tem WHERE phieu_nhap_id = ?").bind(id),
          env.DB.prepare("DELETE FROM kho_tem_batches WHERE id = ?").bind(batchId),
          env.DB.prepare("DELETE FROM kho_phieu_nhap_dong WHERE phieu_id = ?").bind(id),
          env.DB.prepare("DELETE FROM kho_phieu_nhap WHERE id = ?").bind(id),
        ]).catch(() => {});
        return mmtbJson({ success: false, error: `Không lưu được phiếu (${e.message || e}) — bấm lại` }, 500);
      }
      const them = [];
      // Mẫu file lạ người dùng tự ghép cột → nhớ cho lần sau.
      const mau = body.mau && typeof body.mau === "object" ? body.mau : null;
      if (mau && typeof mau.sig === "string" && mau.sig && mau.map && typeof mau.map === "object") {
        them.push(
          env.DB.prepare(
            `INSERT INTO kho_nhap_mau (sig, map_json, ncc_ten, updated_by_name, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(sig) DO UPDATE SET map_json = excluded.map_json, ncc_ten = excluded.ncc_ten, updated_by_name = excluded.updated_by_name, updated_at = CURRENT_TIMESTAMP`
          ).bind(mau.sig.slice(0, 2000), JSON.stringify(mau.map).slice(0, 2000), nccTen, empName)
        );
      }
      if (nccTen) them.push(env.DB.prepare("INSERT OR IGNORE INTO kho_ncc (khoa, ma, ten, nguon, created_by_name) VALUES (?, ?, ?, 'TAY', ?)").bind(khoNccKhoa(nccMa, nccTen), nccMa, nccTen, empName));
      // Dán tay: nhớ tên / màu / DVT / qui cách / khổ / NCU theo mã — ô trống không xoá thông tin đã nhớ.
      if (dan) {
        const nho = new Map();
        for (const d of dong) {
          nho.set(d.ma, {
            ma: d.ma, ten: d.ten_ct || "", dvt: d.dvt || "", mau: d.color || "", pantone: d.code_color || "", qui_cach: d.qui_cach || "", kho: d.kho || "",
            ncc_ma: d.ncc_ma || "", ncc_ten: d.ncc_ten || "", tim: khoTim(d.ma, d.ten_ct || d.ten, d.color, d.code_color, d.ncc_ma, d.ncc_ten),
          });
        }
        const k = (f) => `json_extract(value, '$.${f}')`;
        const giu = (f) => `${f} = COALESCE(NULLIF(excluded.${f}, ''), kho_ma_tay.${f})`;
        them.push(
          env.DB.prepare(
            `INSERT INTO kho_ma_tay (ma, ten, dvt, mau, pantone, qui_cach, kho, ncc_ma, ncc_ten, tim, updated_by_name, updated_at)
             SELECT ${["ma", "ten", "dvt", "mau", "pantone", "qui_cach", "kho", "ncc_ma", "ncc_ten", "tim"].map(k).join(", ")}, ?, CURRENT_TIMESTAMP FROM json_each(?) WHERE true
             ON CONFLICT(ma) DO UPDATE SET ${["ten", "dvt", "mau", "pantone", "qui_cach", "kho", "ncc_ma", "ncc_ten", "tim"].map(giu).join(", ")},
               updated_by_name = excluded.updated_by_name, updated_at = CURRENT_TIMESTAMP`
          ).bind(empName, JSON.stringify([...nho.values()]))
        );
      }
      if (them.length) await env.DB.batch(them);
      if (chiLuu) {
        // Chứng từ mới → người có quyền Nhập kho + nhóm quản trị; bấm mở đúng invoice để chọn dòng in tem.
        khoBaoViec(env, ctx, user, async () => [await khoNguoiCoQuyen(env, "nhap"), await khoNhomQuanTri(env)], {
          loai: "phieu-nhap",
          tieuDe: `Chứng từ mới ${soChungTu} chờ in tem`,
          noiDung: `${nccTen || nccMa || "NCU"}, ${dong.length} dòng: ${khoDsMa(mas)} (${empName} tải lên)`,
          link: `/kho?v=nhap&inv=${id}`,
        });
        return mmtbJson({ success: true, data: await khoPnChiTiet(env, id, xemGia) });
      }
      // Báo người có quyền Nhập kho: tem của phiếu chờ nhập.
      khoBaoViec(env, ctx, user, () => khoNguoiCoQuyen(env, "nhap"), {
        loai: "phieu-nhap",
        tieuDe: `Phiếu nhập ${maPhieu}: ${labelCount} tem chờ nhập kho`,
        noiDung: soChungTu
          ? `${nccTen || nccMa || "NCU"}, chứng từ ${soChungTu}: ${khoDsMa(mas)} (${empName} ${dan ? "dán" : "tải"})`
          : `Dán tay: ${khoDsMa(mas)} (${empName})`,
        link: `/kho?v=nhap&pn=${id}`,
      });
      return mmtbJson({ success: true, data: await khoPnChiTiet(env, id, xemGia) });
    }
    const pnMatch = sub.match(/^\/phieu-nhap\/([0-9a-f-]{36})$/);
    if (pnMatch && method === "GET") {
      const d = await khoPnChiTiet(env, pnMatch[1], xemGia);
      if (!d) return mmtbJson({ success: false, error: "Không tìm thấy phiếu nhập này. Có thể đã bị xoá." }, 404);
      const tao = await env.DB.prepare("SELECT created_by_emp FROM kho_phieu_nhap WHERE id = ?").bind(pnMatch[1]).first();
      return mmtbJson({ success: true, data: { ...d, coTheNhanThieu: !!user.isExecutiveOrAdmin || (!!tao && tao.created_by_emp === user.empCode) } });
    }
    // ---- Đánh giá nhà cung ứng (19/11/2026): web kho + link /chung-tu, chỉ xem. ----
    if (sub === "/danh-gia-ncc" && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Xem trên web" }, 403);
      const n = parseInt(searchParams.get("ngay") || "90", 10);
      const bp = ["KD", "CN"].includes(searchParams.get("bp")) ? searchParams.get("bp") : "";
      return mmtbJson({ success: true, data: await khoDanhGiaNcc(env, [30, 90, 180, 365].includes(n) ? n : 0, bp) });
    }
    // ---- Chất lượng 1 dòng chứng từ (19/11/2026): mặc định Đạt; web kho bấm Không đạt + lý do (đánh giá NCU), bấm Đạt để bỏ. Chỉ dòng
    // đã nhập kho ít nhất 1 tem. Ghi lịch sử sửa chứng từ. ----
    const clMatch = sub.match(/^\/phieu-nhap\/([0-9a-f-]{36})\/chat-luong$/);
    if (clMatch && method === "POST") {
      if (mobile) return mmtbJson({ success: false, error: "Đánh giá chất lượng trên web kho" }, 403);
      const pid = clMatch[1];
      const body = await request.json().catch(() => ({}));
      const tt = parseInt(body.thuTu, 10);
      const d = tt > 0 ? await env.DB.prepare("SELECT ma FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu = ?").bind(pid, tt).first() : null;
      if (!d) return mmtbJson({ success: false, error: "Dòng này không còn trong chứng từ — bấm Làm mới" }, 409);
      const nhap = await env.DB.prepare("SELECT COUNT(*) AS n FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ? AND nhap_total > 0").bind(pid, tt).first();
      if (!Number((nhap && nhap.n) || 0)) return mmtbJson({ success: false, error: `Dòng ${d.ma} chưa nhập kho — nhập xong mới đánh giá chất lượng` }, 409);
      let nhat;
      if (body.khongDat) {
        const ghiChu = khoText(body.ghiChu, 300);
        if (!ghiChu) return mmtbJson({ success: false, error: "Ghi lý do không đạt (VD: sai màu, lỗi bề mặt, sai khổ)" }, 400);
        await env.DB.prepare(
          `INSERT INTO kho_ncc_cl (phieu_id, thu_tu, ket_qua, ghi_chu, emp, nguoi) VALUES (?, ?, 'KHONG_DAT', ?, ?, ?)
           ON CONFLICT(phieu_id, thu_tu) DO UPDATE SET ket_qua = 'KHONG_DAT', ghi_chu = excluded.ghi_chu, emp = excluded.emp, nguoi = excluded.nguoi, luc = CURRENT_TIMESTAMP`
        ).bind(pid, tt, ghiChu, user.empCode, empName).run();
        nhat = `Chất lượng dòng ${tt} ${d.ma}: Không đạt (${ghiChu})`;
      } else {
        await env.DB.prepare("DELETE FROM kho_ncc_cl WHERE phieu_id = ? AND thu_tu = ?").bind(pid, tt).run();
        nhat = `Chất lượng dòng ${tt} ${d.ma}: Đạt (bỏ đánh giá Không đạt)`;
      }
      await env.DB.prepare("INSERT INTO kho_phieu_nhap_sua (id, phieu_id, emp_code, emp_name, noi_dung, so_tem_in_lai) VALUES (?, ?, ?, ?, ?, 0)")
        .bind(crypto.randomUUID(), pid, user.empCode, empName, nhat)
        .run();
      return mmtbJson({ success: true, data: await khoPnChiTiet(env, pid, xemGia) });
    }
    // ---- Xác nhận nhận thiếu (9/11/2026): người tải chứng từ / nhóm quản trị ghi số thực nhận (đơn vị trên file, nhỏ hơn số file)
    // + ghi chú cho 1 dòng chưa nhập đủ → kho nhập được miễn tổng ≥ số nhận. Số trên file giữ nguyên. huy: bỏ xác nhận (khi kho
    // chưa nhập tem nào của dòng). Ghi lịch sử sửa chứng từ; báo người có quyền Nhập kho trên app. ----
    const ntMatch = sub.match(/^\/phieu-nhap\/([0-9a-f-]{36})\/nhan-thieu$/);
    if (ntMatch && method === "POST") {
      const pid = ntMatch[1];
      const p = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
      if (!p) return mmtbJson({ success: false, error: "Không tìm thấy chứng từ này. Có thể đã bị xoá." }, 404);
      if (!user.isExecutiveOrAdmin && p.created_by_emp !== user.empCode) {
        return mmtbJson({ success: false, error: `Chỉ người tải chứng từ (${p.created_by_name || "?"}) hoặc nhóm quản trị xác nhận nhận thiếu được` }, 403);
      }
      const body = await request.json().catch(() => ({}));
      const tt = parseInt(body.thuTu, 10);
      const d = tt > 0 ? await env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu = ?").bind(pid, tt).first() : null;
      if (!d) return mmtbJson({ success: false, error: "Dòng này không còn trong chứng từ — bấm Làm mới" }, 409);
      const { results: tl } = await env.DB.prepare("SELECT nhap_total FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ?").bind(pid, tt).all();
      const daNhap = (tl || []).filter((t) => Number(t.nhap_total) > 0).length;
      const goc = d.sl_goc != null;
      const slFile = goc ? Number(d.sl_goc) : d.sl == null ? null : Number(d.sl);
      const dv = (goc ? d.dvt_goc || d.dvt : d.dvt) || "";
      const soDv = (v) => `${khoSoLe(v)}${dv ? ` ${dv}` : ""}`;
      let nhat;
      if (body.huy) {
        if (d.nhan_thieu_sl == null) return mmtbJson({ success: false, error: "Dòng này chưa xác nhận nhận thiếu" }, 400);
        if (daNhap) return mmtbJson({ success: false, error: `Kho đã nhập ${daNhap} tem của dòng ${d.ma}, không huỷ xác nhận được nữa` }, 409);
        await env.DB.prepare(
          "UPDATE kho_phieu_nhap_dong SET nhan_thieu_sl = NULL, nhan_thieu_ghi_chu = NULL, nhan_thieu_emp = NULL, nhan_thieu_by = NULL, nhan_thieu_at = NULL WHERE phieu_id = ? AND thu_tu = ?"
        ).bind(pid, tt).run();
        nhat = `Huỷ xác nhận nhận thiếu dòng ${tt} ${d.ma} (đã ghi nhận ${soDv(d.nhan_thieu_sl)})`;
      } else {
        const sl = khoNum(body.sl);
        const ghiChu = khoText(body.ghiChu, 300);
        if (slFile == null) return mmtbJson({ success: false, error: "Dòng này không có số trên file" }, 400);
        if (!(sl >= 0) || body.sl === "" || body.sl == null || !isFinite(Number(body.sl))) return mmtbJson({ success: false, error: "Nhập số thực nhận" }, 400);
        if (sl >= slFile - 0.0005) return mmtbJson({ success: false, error: `Số thực nhận phải nhỏ hơn số trên file (${soDv(slFile)})` }, 400);
        if (!ghiChu) return mmtbJson({ success: false, error: "Ghi chú lý do nhận thiếu" }, 400);
        if ((await khoDongNhapDu(env, pid, tt)).du) return mmtbJson({ success: false, error: `Dòng ${d.ma} đã nhập đủ, không cần xác nhận nhận thiếu` }, 409);
        await env.DB.prepare(
          `UPDATE kho_phieu_nhap_dong SET nhan_thieu_sl = ?, nhan_thieu_ghi_chu = ?, nhan_thieu_emp = ?, nhan_thieu_by = ?, nhan_thieu_at = CURRENT_TIMESTAMP
           WHERE phieu_id = ? AND thu_tu = ?`
        ).bind(sl, ghiChu, user.empCode, empName, pid, tt).run();
        nhat = `Xác nhận nhận thiếu dòng ${tt} ${d.ma}: nhận ${soDv(sl)} / file ${soDv(slFile)}, thiếu ${soDv(khoR3(slFile - sl))} (${ghiChu})`;
        khoBaoViec(env, ctx, user, () => khoNguoiCoQuyen(env, "nhap"), {
          loai: "phieu-nhap",
          tieuDe: `Chứng từ ${p.so_chung_tu || p.ma_phieu}: đã xác nhận nhận thiếu ${d.ma}`,
          noiDung: `Nhận ${soDv(sl)} / file ${soDv(slFile)}. Kho nhập số thực tế (từ ${soDv(sl)} trở lên) là lưu được. (${empName})`,
          link: `/kho?v=nhap&inv=${pid}`,
        });
      }
      await env.DB.prepare("INSERT INTO kho_phieu_nhap_sua (id, phieu_id, emp_code, emp_name, noi_dung, so_tem_in_lai) VALUES (?, ?, ?, ?, ?, 0)")
        .bind(crypto.randomUUID(), pid, user.empCode, empName, nhat)
        .run();
      // Dòng đã in đúng 1 tem, tem chưa nhập (19/11/2026): số điền sẵn trên tem theo số nhận (huỷ thì về số trên file).
      if ((tl || []).length === 1 && !daNhap) {
        const moi = await env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu = ?").bind(pid, tt).first();
        if (moi) {
          await env.DB.prepare("UPDATE kho_tem SET so_luong = ? WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ? AND COALESCE(nhap_total, 0) = 0")
            .bind(khoSlTemDong(moi), pid, tt)
            .run();
        }
      }
      // Xác nhận nhận thiếu mà kho đã báo thiếu với số ≥ số nhận → tự nhập đúng số đã báo (13/11/2026).
      const tuNhap = body.huy
        ? []
        : await khoTuNhapBaoThieu(env, ctx, pid, { empCode: user.empCode, ten: empName, viec: "xác nhận nhận thiếu" }).catch((e) => {
            console.warn("[kho] tự nhập báo thiếu", e && e.message);
            return [];
          });
      const ct = await khoPnChiTiet(env, pid, xemGia);
      return mmtbJson({ success: true, data: { ...ct, coTheNhanThieu: true }, tuNhap });
    }
    // Nhập theo invoice trên app (31/10/2026): GET = các dòng + tem của chứng từ; POST = lưu cả danh sách 1 lần bấm. Mỗi tem
    // kiểm tra như khung nhập số (thay — bên kia vừa đổi thì không lưu tem đó, trả lỗi riêng tem đó); tem gõ 0 (không có hàng)
    // app không gửi. 1 lần lưu = 1 thông báo tổng (người in tem + quản trị + người điền số + người đã nhập trước, nếu sửa).
    const napMatch = sub.match(/^\/phieu-nhap\/([0-9a-f-]{36})\/nhap-app$/);
    if (napMatch && method === "GET") {
      const d = await khoNhapTheoPhieu(env, napMatch[1]);
      if (!d) return mmtbJson({ success: false, error: "Không tìm thấy chứng từ này. Có thể đã bị xoá." }, 404);
      return mmtbJson({ success: true, data: d });
    }
    // ---- Báo thiếu lên nhóm (9/11/2026): màn Nhập theo invoice không cho lưu dòng thiếu → kho bấm "Báo thiếu lên nhóm". body.dong =
    // [{ thuTu, so: { temId | m:<dòng>:<cây>: số }, dvt }], body.ghiChu. Dòng phải có số mọi ô và vẫn thiếu so với file (số nhận đã
    // xác nhận). Lưu tạm số từng ô (kho mở lại thì điền sẵn) rồi gửi nhóm Zalo ngay (nền); cùng dòng cùng số thiếu đã báo thì không
    // gửi lại. Dòng chưa lưu vào kho. ----
    const btMatch = sub.match(/^\/phieu-nhap\/([0-9a-f-]{36})\/bao-thieu$/);
    if (btMatch && method === "POST") {
      const cam = khoCam("nhap");
      if (cam) return cam;
      const pid = btMatch[1];
      const p = await env.DB.prepare("SELECT id FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
      if (!p) return mmtbJson({ success: false, error: "Không tìm thấy chứng từ này. Có thể đã bị xoá." }, 404);
      const body = await request.json().catch(() => ({}));
      const ghiChu = khoText(body.ghiChu, 300);
      const ds = [];
      const loi = [];
      for (const it of (Array.isArray(body.dong) ? body.dong : []).slice(0, 200)) {
        const tt = parseInt(it && it.thuTu, 10);
        if (!(tt > 0) || ds.some((x) => x.thu_tu === tt)) continue;
        const [d, tl] = await Promise.all([
          env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu = ?").bind(pid, tt).first(),
          env.DB.prepare("SELECT id, nhap_total FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ? ORDER BY copy_no").bind(pid, tt).all(),
        ]);
        if (!d) continue;
        const so = {};
        for (const [k, v] of Object.entries(it.so && typeof it.so === "object" ? it.so : {}).slice(0, 60)) {
          const n = khoNum(v);
          if ((KHO_TEM_ID_RE.test(k) || /^m:\d+:\d+$/.test(k)) && n > 0 && n <= 1e9) so[k] = n;
        }
        const tems = tl.results || [];
        let tong = 0;
        let thieuO = 0;
        if (tems.length) {
          for (const t of tems) {
            const v = so[t.id] != null ? so[t.id] : Number(t.nhap_total) > 0 ? Number(t.nhap_total) : 0;
            if (v > 0) tong += v;
            else thieuO++;
          }
        } else {
          const vs = Object.entries(so).filter(([k2]) => k2.startsWith(`m:${tt}:`));
          if (!vs.length) thieuO++;
          tong = vs.reduce((n, [, v]) => n + v, 0);
        }
        if (thieuO) {
          loi.push(`Dòng ${d.ma} còn ${thieuO} ô chưa có số`);
          continue;
        }
        const dvt = khoDvKhoa(khoText(it.dvt, 20));
        const th = khoThieuDong(d, tong, /^[A-Z0-9%"/+-]{1,12}$/.test(dvt) ? dvt : undefined);
        if (!th) {
          loi.push(`Dòng ${d.ma} không thiếu, bấm Nhập để lưu`);
          continue;
        }
        ds.push({ khoa: `NT:${pid}:${tt}`, phieu_id: pid, thu_tu: tt, ma: d.ma, ten: d.ten || d.ten_ct || "", sl: th.sl, thuc: th.thuc, thieu: th.thieu, dv: th.dv, nguoi: empName, so, dvt });
      }
      if (!ds.length) return mmtbJson({ success: false, error: loi[0] || "Không có dòng nào thiếu để báo" }, 400);
      await env.DB.batch([
        ...ds.map((x) =>
          env.DB.prepare(
            `INSERT INTO kho_pn_bao_thieu (phieu_id, thu_tu, so_json, dvt, sl, thuc, thieu, dv, ghi_chu, emp, nguoi, luc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(phieu_id, thu_tu) DO UPDATE SET so_json = excluded.so_json, dvt = excluded.dvt, sl = excluded.sl, thuc = excluded.thuc, thieu = excluded.thieu,
               dv = excluded.dv, ghi_chu = excluded.ghi_chu, emp = excluded.emp, nguoi = excluded.nguoi, luc = CURRENT_TIMESTAMP`
          ).bind(pid, x.thu_tu, JSON.stringify(x.so), x.dvt || null, x.sl, x.thuc, x.thieu, x.dv, ghiChu || null, user.empCode, empName)
        ),
        // Đã báo thì bỏ lượt chờ 10 phút của cùng dòng.
        env.DB.prepare("DELETE FROM kho_zalo_cho WHERE khoa IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ds.map((x) => x.khoa))),
      ]);
      const moi = await khoZaloLocMoi(env, ds, []);
      if (moi.length) {
        khoNotifyBg(ctx, async () => {
          const may = khoMayChup(env);
          try {
            await khoZaloGuiNhapThieu(env, may, pid, moi, ds.map((x) => x.thu_tu), { nguoi: empName, ghiChu });
          } finally {
            await may.dong();
          }
        });
      }
      return mmtbJson({ success: true, data: await khoNhapTheoPhieu(env, pid), gui: moi.length, trung: ds.length - moi.length, loi });
    }
    if (napMatch && method === "POST") {
      const cam = khoCam("nhap");
      if (cam) return cam;
      const pid = napMatch[1];
      const p = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
      if (!p) return mmtbJson({ success: false, error: "Không tìm thấy chứng từ này. Có thể đã bị xoá." }, 404);
      const body = await request.json().catch(() => ({}));
      const r = await khoNhapPhieuLuu(env, ctx, user, empName, p, body);
      if (r.loi) return mmtbJson({ success: false, error: r.loi }, 400);
      const { ketQua, moi, sua, tao } = r;
      return mmtbJson({ success: true, data: { ketQua, daNhap: moi.length + tao.length, daSua: sua.length, daTao: tao.length, phieu: await khoNhapTheoPhieu(env, pid) } });
    }

    // In tem theo invoice (31/10/2026): chọn các dòng của chứng từ đã tải + số tem mỗi dòng → tạo tem (1 đợt in), trả tem để in.
    // 18/11/2026: soTem = TỔNG số cây của dòng. Dòng đã in: in lại đúng tem cũ (cùng mã QR, không thêm cây); soTem lớn hơn số tem
    // đang có thì chỉ tạo thêm phần chênh (cây mới) và in các tem mới đó. Tạo tem có chống trùng theo số thứ tự cây (copy_no):
    // bấm In 2 lần / 2 máy cùng in không sinh cây thứ 2 (vụ JL1113 17/11). Dòng in lần đầu đúng 1 tem → điền sẵn số trên file.
    // 18/11/2026 (chiều): khóa cứng 1 tem / dòng — soTem gửi lên bị bỏ qua; dòng chưa in → tạo 1 tem, dòng đã có tem → in lại tem cũ.
    const inMatch = sub.match(/^\/phieu-nhap\/([0-9a-f-]{36})\/in-tem$/);
    if (inMatch && method === "POST") {
      const pid = inMatch[1];
      const p = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
      if (!p) return mmtbJson({ success: false, error: "Không tìm thấy chứng từ này. Có thể đã bị xoá." }, 404);
      const body = await request.json().catch(() => ({}));
      const chon = new Map();
      for (const it of Array.isArray(body.dong) ? body.dong : []) {
        const tt = parseInt(it && it.thuTu, 10);
        const n = parseInt(it && it.soTem, 10);
        if (tt > 0 && n > 0) chon.set(tt, 1);
      }
      if (!chon.size) return mmtbJson({ success: false, error: "Chọn ít nhất 1 dòng để in tem" }, 400);
      const [{ results: dongs }, { results: daCo }] = await Promise.all([
        env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu IN (SELECT value FROM json_each(?)) ORDER BY thu_tu").bind(pid, JSON.stringify([...chon.keys()])).all(),
        env.DB.prepare("SELECT phieu_nhap_dong AS dong, COUNT(*) AS n, MAX(copy_no) AS max_copy FROM kho_tem WHERE phieu_nhap_id = ? GROUP BY phieu_nhap_dong").bind(pid).all(),
      ]);
      if (!(dongs || []).length) return mmtbJson({ success: false, error: "Các dòng đã chọn không còn trong chứng từ" }, 400);
      const co = new Map((daCo || []).map((r) => [Number(r.dong), { n: Number(r.n || 0), max: Number(r.max_copy || 0) }]));
      // them: số tem mới mỗi dòng (tổng muốn − đang có, không âm).
      const them = new Map(dongs.map((d) => [Number(d.thu_tu), Math.max(0, chon.get(Number(d.thu_tu)) - ((co.get(Number(d.thu_tu)) || { n: 0 }).n))]));
      const labelCount = [...them.values()].reduce((a, b) => a + b, 0);
      if (labelCount > KHO_MAX_LABELS_PER_IMPORT) return mmtbJson({ success: false, error: `Quá nhiều tem (${labelCount}) — tối đa ${KHO_MAX_LABELS_PER_IMPORT} tem mỗi lần in` }, 400);
      const batchId = crypto.randomUUID();
      const dan = p.nguon === "DAN";
      const stmts = [];
      if (labelCount) {
        stmts.push(
          env.DB.prepare("INSERT INTO kho_tem_batches (id, file_name, row_count, label_count, created_by_emp, created_by_name) VALUES (?, ?, ?, ?, ?, ?)").bind(
            batchId,
            khoText(`Phiếu nhập ${p.ma_phieu} — in theo chứng từ ${p.so_chung_tu || ""}`, 200),
            dongs.filter((d) => them.get(Number(d.thu_tu))).length,
            labelCount,
            user.empCode,
            empName
          )
        );
      }
      for (const d of dongs) {
        const t = Number(d.thu_tu);
        const n = them.get(t);
        const c = co.get(t) || { n: 0, max: 0 };
        for (let k = 1; k <= n; k++) {
          stmts.push(
            khoPnTemStmt(env, {
              d, dan, maPhieu: p.ma_phieu, soChungTu: p.so_chung_tu || "", ngay: p.ngay_tem || p.ngay_chung_tu, batchId, copyNo: c.max + k,
              soLuong: !c.n && n === 1 ? khoSlTemDong(d) : null, nccTen: p.ncc_ten, nccMa: p.ncc_ma, user, empName, pid, chongTrung: true,
            }).stmt
          );
        }
      }
      try {
        for (let i = 0; i < stmts.length; i += 200) await env.DB.batch(stmts.slice(i, i + 200));
      } catch (e) {
        await env.DB.batch([
          env.DB.prepare("DELETE FROM kho_tem WHERE batch_id = ?").bind(batchId),
          env.DB.prepare("DELETE FROM kho_tem_batches WHERE id = ?").bind(batchId),
        ]).catch(() => {});
        return mmtbJson({ success: false, error: `Không in được (${e.message || e}) — bấm lại` }, 500);
      }
      // Tem để in: dòng có cây mới → các tem mới (copy_no sau số cũ); dòng không thêm → in lại toàn bộ tem cũ của dòng.
      const { results: tatCa } = await env.DB.prepare(
        "SELECT * FROM kho_tem WHERE phieu_nhap_id = ? AND phieu_nhap_dong IN (SELECT value FROM json_each(?)) ORDER BY phieu_nhap_dong, copy_no"
      ).bind(pid, JSON.stringify(dongs.map((d) => Number(d.thu_tu)))).all();
      const tems = (tatCa || []).filter((t) => {
        const dd = Number(t.phieu_nhap_dong);
        const c = co.get(dd) || { n: 0, max: 0 };
        return them.get(dd) ? Number(t.copy_no) > c.max : true;
      });
      const soInLai = dongs.filter((d) => !them.get(Number(d.thu_tu))).length;
      if (labelCount) {
        khoBaoViec(env, ctx, user, () => khoNguoiCoQuyen(env, "nhap"), {
          loai: "phieu-nhap",
          tieuDe: `Phiếu nhập ${p.ma_phieu}: ${labelCount} tem chờ nhập kho`,
          noiDung: `${p.ncc_ten || p.ncc_ma || "NCU"}, chứng từ ${p.so_chung_tu || ""}: ${khoDsMa(dongs.filter((d) => them.get(Number(d.thu_tu))).map((d) => d.ma))} (${empName} in tem)`,
          link: `/kho?v=nhap&pn=${pid}`,
        });
      }
      return mmtbJson({ success: true, data: { tems: tems.map(khoTemRow), soMoi: labelCount, soDongInLai: soInLai, phieu: await khoPnChiTiet(env, pid, xemGia) } });
    }
    // Sửa chứng từ đã tải (31/10/2026; mục Tải chứng từ ở web kho + link /chung-tu). body = đầu chứng từ + toàn bộ dòng (dòng cũ
    // có thuTu, dòng mới không có; dòng cũ không gửi lên = xoá). Dòng đã in tem sửa được hết: thông tin tem đổi theo; tem đổi mã
    // SAP / tên / màu / ngày (các thứ in trên tem) được đánh dấu cần in lại (web kho in lại). Xoá dòng: tem chưa nhập kho xoá
    // theo, dòng có tem đã nhập kho thì chặn. Giá chỉ đổi khi được xem giá. Mỗi lần lưu ghi lịch sử (ai, lúc nào, sửa gì) + 1
    // thông báo cho người có quyền Nhập kho, nhóm quản trị, người đã in tem của chứng từ.
    if (pnMatch && method === "PUT") {
      const pid = pnMatch[1];
      const p = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
      if (!p) return mmtbJson({ success: false, error: "Không tìm thấy chứng từ này. Có thể đã bị xoá." }, 404);
      if (p.nguon === "DAN") return mmtbJson({ success: false, error: "Phiếu dán dữ liệu không sửa ở đây — sửa số lượng ở File nhập" }, 400);
      const body = await request.json().catch(() => ({}));
      const soChungTu = khoText(body.soChungTu, 80);
      if (!soChungTu) return mmtbJson({ success: false, error: "Nhập mã invoice (số chứng từ)" }, 400);
      const ngay = String(body.ngayChungTu || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ngay)) return mmtbJson({ success: false, error: "Chọn ngày chứng từ — ngày này in dưới mã QR trên tem" }, 400);
      const nccMa = khoNccMa(body.nccMa);
      const nccTen = khoText(body.nccTen, 200);
      const ghiChu = khoText(body.ghiChu, 300);
      const trung = await khoPnTrung(env, soChungTu, nccMa, nccTen);
      if (trung && trung.id !== pid) {
        return mmtbJson({ success: false, error: `Chứng từ ${soChungTu} của ${nccTen || nccMa || "NCU này"} đã có (phiếu ${trung.maPhieu}, ${trung.createdByName}).` }, 409);
      }
      const so = (v) => (v === null || v === undefined || v === "" || !isFinite(Number(v)) ? null : Number(v));
      const [{ results: cuDong }, { results: tems }] = await Promise.all([
        env.DB.prepare("SELECT * FROM kho_phieu_nhap_dong WHERE phieu_id = ? ORDER BY thu_tu").bind(pid).all(),
        env.DB.prepare("SELECT * FROM kho_tem WHERE phieu_nhap_id = ? ORDER BY phieu_nhap_dong, copy_no").bind(pid).all(),
      ]);
      const cuMap = new Map((cuDong || []).map((d) => [Number(d.thu_tu), d]));
      const temDong = new Map();
      for (const t of tems || []) {
        const k = Number(t.phieu_nhap_dong);
        if (!temDong.has(k)) temDong.set(k, []);
        temDong.get(k).push(t);
      }
      const moi = [];
      const giu = new Set();
      for (const [i, d] of (Array.isArray(body.dong) ? body.dong : []).slice(0, 500).entries()) {
        const ma = String((d && d.ma) || "").replace(/\s+/g, "").toUpperCase();
        if (!KHO_MA_SAP_RE.test(ma)) return mmtbJson({ success: false, error: `Dòng ${i + 1}: mã SAP phải đủ 10 ký tự` }, 400);
        const sl = so(d.sl);
        if (!(sl > 0) || sl > 1e7) return mmtbJson({ success: false, error: `Dòng ${i + 1} (${ma}): số lượng phải lớn hơn 0` }, 400);
        const thuTu = parseInt(d.thuTu, 10);
        const cu = thuTu > 0 ? cuMap.get(thuTu) : null;
        if (thuTu > 0 && !cu) return mmtbJson({ success: false, error: `Dòng ${i + 1} (${ma}) không còn trong chứng từ — bấm Làm mới rồi sửa lại` }, 409);
        if (cu) giu.add(thuTu);
        moi.push({
          stt: i + 1,
          cu,
          po: khoText(d.po, 80),
          ma,
          ten: khoText(d.ten, 300),
          mau: khoText(d.mau, 120),
          sl_goc: so(d.slGoc),
          dvt_goc: khoText(d.dvtGoc, 20),
          sl: khoNum(sl),
          dvt: khoText(d.dvt, 20),
          kho: khoText(d.kho, 30),
          lot: khoText(d.lot, 60),
          so_cay: parseInt(d.soCay, 10) > 0 ? parseInt(d.soCay, 10) : null,
          so_tem: 1,
          don_gia: xemGia ? so(d.donGia) : cu ? cu.don_gia : null,
          thanh_tien: xemGia ? so(d.thanhTien) : cu ? cu.thanh_tien : null,
          tien_te: xemGia ? khoText(d.tienTe, 8) : cu ? cu.tien_te : null,
          ncc_goc: d.nccGoc === undefined && cu ? cu.ncc_ten || "" : khoText(d.nccGoc, 200),
          size: d.size === undefined && cu ? cu.size || "" : khoText(d.size, 30),
        });
      }
      if (!moi.length) return mmtbJson({ success: false, error: "Chứng từ phải còn ít nhất 1 dòng" }, 400);
      // NCU gốc từng dòng (7/11/2026): mã theo danh mục, tên chưa có trong danh mục thì giữ tên.
      const gocTen = await khoNccTheoTen(env, moi.map((d) => d.ncc_goc));
      for (const d of moi) {
        const n = d.ncc_goc ? gocTen.get(d.ncc_goc.toUpperCase()) : null;
        d.ncc_ten = d.ncc_goc ? (n ? khoText(n.ten, 200) : d.ncc_goc) : null;
        d.ncc_ma = n ? n.ma : d.cu && d.ncc_goc && d.cu.ncc_ten === d.ncc_goc ? d.cu.ncc_ma : null;
      }
      // Tên / ĐVT để trống (dòng mới, dòng đổi mã) thì theo danh mục như lúc tải lên; không có thì tên trên chứng từ.
      const tenDm = await khoTenMa(env, "", [...new Set(moi.map((d) => d.ma))]);
      for (const d of moi) {
        const t = tenDm.get(d.ma) || {};
        d.ten = d.ten || khoText(t.ten, 300) || (d.cu && d.cu.ten_ct) || "";
        d.dvt = d.dvt || khoText(t.dvt, 20);
      }
      const xoa = (cuDong || []).filter((d) => !giu.has(Number(d.thu_tu)));
      for (const d of xoa) {
        const daNhap = (temDong.get(Number(d.thu_tu)) || []).filter((t) => Number(t.nhap_total) > 0).length;
        if (daNhap) return mmtbJson({ success: false, error: `Dòng ${d.ma} có ${daNhap} tem đã nhập kho, không xoá được — muốn bỏ thì kiểm kê / xuất tem đó` }, 409);
      }
      const ngayCham = (iso) => {
        const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        return m ? `${Number(m[3])}.${Number(m[2])}.${m[1]}` : "trống";
      };
      const gt = (v) => (v == null || v === "" ? "trống" : String(v));
      // Số trong lịch sử viết kiểu Việt Nam (2,6); giá giữ tới 6 số lẻ.
      const gtSo = (v) => (v == null || v === "" ? "trống" : String(Math.round(Number(v) * 1e6) / 1e6).replace(".", ","));
      const soDv = (v, dv) => (v == null ? "trống" : `${khoSoLe(v)}${dv ? ` ${dv}` : ""}`);
      const bang = (a, b) => (a == null || b == null ? a == b : Math.abs(Number(a) - Number(b)) < 0.0005);
      const nhat = [];
      const doiCt = (p.so_chung_tu || "") !== soChungTu;
      const doiNgay = (p.ngay_chung_tu || "") !== ngay;
      // Ngày in trên tem đã đổi riêng ở Phiếu nhập (ngay_tem) thì đổi ngày chứng từ không đổi ngày trên tem.
      const doiNgayTem = doiNgay && !p.ngay_tem;
      const doiNcc = khoNccKhoa(p.ncc_ma, p.ncc_ten) !== khoNccKhoa(nccMa, nccTen);
      if (doiCt) nhat.push(`Mã invoice: ${gt(p.so_chung_tu)} → ${soChungTu}`);
      if (doiNgay) nhat.push(`Ngày chứng từ: ${ngayCham(p.ngay_chung_tu)} → ${ngayCham(ngay)}${p.ngay_tem ? ` (tem giữ ngày in riêng ${ngayCham(p.ngay_tem)})` : ""}`);
      if (doiNcc) nhat.push(`NCU: ${gt(p.ncc_ten || p.ncc_ma)} → ${gt(nccTen || nccMa)}`);
      if ((p.ghi_chu || "") !== (ghiChu || "")) nhat.push(`Ghi chú: ${gt(p.ghi_chu)} → ${gt(ghiChu)}`);
      const stmts = [];
      const inLai = new Set();
      const inLaiDong = [];
      for (const d of xoa) {
        const ts = temDong.get(Number(d.thu_tu)) || [];
        nhat.push(`Xoá dòng ${d.ma}${ts.length ? ` (xoá theo ${ts.length} tem chưa nhập kho)` : ""}`);
        if (ts.length) {
          const ids = JSON.stringify(ts.map((t) => t.id));
          stmts.push(
            env.DB.prepare("DELETE FROM kho_giao_dich WHERE tem_id IN (SELECT value FROM json_each(?))").bind(ids),
            env.DB.prepare("DELETE FROM kho_tem_sua WHERE tem_id IN (SELECT value FROM json_each(?))").bind(ids),
            env.DB.prepare("DELETE FROM kho_tem WHERE id IN (SELECT value FROM json_each(?)) AND nhap_total = 0").bind(ids)
          );
        }
        stmts.push(env.DB.prepare("DELETE FROM kho_phieu_nhap_dong WHERE phieu_id = ? AND thu_tu = ?").bind(pid, d.thu_tu));
      }
      let maxTt = Math.max(0, ...(cuDong || []).map((d) => Number(d.thu_tu)));
      for (const d of moi) {
        const cu = d.cu;
        if (!cu) {
          maxTt++;
          nhat.push(`Thêm dòng ${d.stt} ${d.ma}: ${soDv(d.sl_goc != null ? d.sl_goc : d.sl, d.sl_goc != null ? d.dvt_goc : d.dvt)}`);
          stmts.push(
            env.DB.prepare(
              `INSERT INTO kho_phieu_nhap_dong (phieu_id, thu_tu, dong_excel, po, ma, ten, ten_ct, mau, sl_goc, dvt_goc, sl, dvt, kho, lot, so_cay, so_tem,
                 don_gia, thanh_tien, tien_te, ncc_ma, ncc_ten, size) VALUES (?, ?, NULL, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).bind(pid, maxTt, d.po, d.ma, d.ten, d.mau, d.sl_goc, d.dvt_goc, d.sl, d.dvt, d.kho, d.lot, d.so_cay, d.so_tem, d.don_gia, d.thanh_tien, d.tien_te, d.ncc_ma, d.ncc_ten, d.size || null)
          );
          continue;
        }
        // Thay đổi của dòng (ghi lịch sử); dòng đổi gì in trên tem (mã / tên / màu) thì tem phải in lại.
        const doi = [];
        if (cu.ma !== d.ma) doi.push(`mã SAP ${cu.ma} → ${d.ma}`);
        if ((cu.ten || "") !== (d.ten || "")) doi.push(`tên ${gt(cu.ten)} → ${gt(d.ten)}`);
        if ((cu.mau || "") !== (d.mau || "")) doi.push(`màu ${gt(cu.mau)} → ${gt(d.mau)}`);
        if ((cu.po || "") !== (d.po || "")) doi.push(`PO ${gt(cu.po)} → ${gt(d.po)}`);
        const slCu = cu.sl_goc != null ? soDv(cu.sl_goc, cu.dvt_goc) : soDv(cu.sl, cu.dvt);
        const slMoi = d.sl_goc != null ? soDv(d.sl_goc, d.dvt_goc) : soDv(d.sl, d.dvt);
        if (!bang(cu.sl, d.sl) || (cu.dvt || "") !== (d.dvt || "") || !bang(cu.sl_goc, d.sl_goc) || (cu.dvt_goc || "") !== (d.dvt_goc || "")) doi.push(`SL ${slCu} → ${slMoi}`);
        if ((cu.kho || "") !== (d.kho || "")) doi.push(`khổ ${gt(cu.kho)} → ${gt(d.kho)}`);
        if ((cu.lot || "") !== (d.lot || "")) doi.push(`lot ${gt(cu.lot)} → ${gt(d.lot)}`);
        if (!bang(cu.so_cay, d.so_cay)) doi.push(`số cây ${gtSo(cu.so_cay)} → ${gtSo(d.so_cay)}`);
        if (Number(cu.so_tem || 1) !== d.so_tem) doi.push(`số tem dự kiến ${Number(cu.so_tem || 1)} → ${d.so_tem}`);
        if (xemGia && !bang(cu.don_gia, d.don_gia)) doi.push(`đơn giá ${gtSo(cu.don_gia)} → ${gtSo(d.don_gia)}`);
        if (xemGia && !bang(cu.thanh_tien, d.thanh_tien)) doi.push(`thành tiền ${gtSo(cu.thanh_tien)} → ${gtSo(d.thanh_tien)}`);
        if (xemGia && (cu.tien_te || "") !== (d.tien_te || "")) doi.push(`tiền tệ ${gt(cu.tien_te)} → ${gt(d.tien_te)}`);
        const doiGoc = (cu.ncc_ten || "") !== (d.ncc_ten || "");
        if (doiGoc) doi.push(`NCU gốc ${gt(cu.ncc_ten)} → ${gt(d.ncc_ten)}`);
        if ((cu.size || "") !== (d.size || "")) doi.push(`size ${gt(cu.size)} → ${gt(d.size)}`);
        if (doi.length) {
          nhat.push(`Dòng ${d.stt} ${cu.ma}: ${doi.join("; ")}`);
          stmts.push(
            env.DB.prepare(
              `UPDATE kho_phieu_nhap_dong SET po = ?, ma = ?, ten = ?, mau = ?, sl_goc = ?, dvt_goc = ?, sl = ?, dvt = ?, kho = ?, lot = ?, so_cay = ?,
                 so_tem = ?, don_gia = ?, thanh_tien = ?, tien_te = ?, ncc_ma = ?, ncc_ten = ?, size = ? WHERE phieu_id = ? AND thu_tu = ?`
            ).bind(d.po, d.ma, d.ten, d.mau, d.sl_goc, d.dvt_goc, d.sl, d.dvt, d.kho, d.lot, d.so_cay, d.so_tem, d.don_gia, d.thanh_tien, d.tien_te, d.ncc_ma, d.ncc_ten, d.size || null, pid, cu.thu_tu)
          );
        }
        const ts = temDong.get(Number(cu.thu_tu)) || [];
        if (!ts.length || !(doi.length || doiCt || doiNgay || doiNcc)) continue;
        // Tem của dòng đổi theo: mã, tên, màu, ĐVT, PO, khổ / lot, chứng từ, ngày dưới QR, NCU.
        const inMoi = cu.ma !== d.ma || (cu.ten || "") !== (d.ten || "") || (cu.mau || "") !== (d.mau || "") || doiNgayTem;
        const mauTem = cu.color || cu.code_color ? khoMauText(cu.color, cu.code_color) : d.mau;
        const extra = JSON.stringify(
          Object.fromEntries(
            [
              ["Phiếu nhập", p.ma_phieu],
              ["Chứng từ", soChungTu],
              ["Khổ", d.kho],
              ["Size", d.size],
              ["Lot nhuộm", d.lot],
              ["Qui cách", cu.qui_cach],
              ["COLOR", cu.code_color ? cu.color : null],
            ].filter(([, v]) => v)
          )
        );
        stmts.push(
          env.DB.prepare(
            `UPDATE kho_tem SET sap_code = ?, ma_hang = ?, code = ?, label_code = ?, ten_vat_tu = ?, mau = ?, dvt = ?, so_po = ?, label_date = CASE WHEN ? THEN ? ELSE label_date END,
               nha_cung_cap = ?, ncc_ma = ?, ghi_chu = ?, extra_json = ?, can_in_lai = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE can_in_lai END,
               updated_at = CURRENT_TIMESTAMP
             WHERE phieu_nhap_id = ? AND phieu_nhap_dong = ?`
          ).bind(d.ma.slice(0, 3), d.ma.slice(3, 5), d.ma.slice(5), d.ma, d.ten, mauTem, d.dvt, d.po, doiNgayTem ? 1 : 0, ngay, d.ncc_ten || nccTen, d.ncc_ten ? d.ncc_ma : nccMa, `Chứng từ ${soChungTu}`, extra,
            inMoi ? 1 : 0, pid, cu.thu_tu)
        );
        if (inMoi) {
          ts.forEach((t) => inLai.add(t.id));
          inLaiDong.push({ ma: d.ma, ten: d.ten, doi, soTem: ts.length });
        }
        // Dòng 1 tem chưa nhập: số điền sẵn theo SL mới (trừ khi đã có người sửa số đó ở File nhập).
        if (ts.length === 1 && !(Number(ts[0].nhap_total) > 0) && !bang(cu.sl, d.sl) && bang(ts[0].so_luong, cu.sl)) {
          stmts.push(env.DB.prepare("UPDATE kho_tem SET so_luong = ? WHERE id = ? AND nhap_total = 0").bind(d.sl, ts[0].id));
        }
      }
      if (!nhat.length) return mmtbJson({ success: true, data: await khoPnChiTiet(env, pid, xemGia), khongDoi: true, inLai: 0 });
      stmts.push(
        env.DB.prepare(
          "UPDATE kho_phieu_nhap SET so_chung_tu = ?, so_chung_tu_key = ?, ngay_chung_tu = ?, ncc_ma = ?, ncc_ten = ?, ncc_khoa = ?, ghi_chu = ? WHERE id = ?"
        ).bind(soChungTu, khoCtKey(soChungTu), ngay, nccMa, nccTen, khoNccKhoa(nccMa, nccTen), ghiChu, pid),
        env.DB.prepare("INSERT INTO kho_phieu_nhap_sua (id, phieu_id, emp_code, emp_name, noi_dung, so_tem_in_lai) VALUES (?, ?, ?, ?, ?, ?)").bind(
          crypto.randomUUID(),
          pid,
          user.empCode,
          empName,
          nhat.join("\n"),
          inLai.size
        )
      );
      try {
        await env.DB.batch(stmts);
      } catch (e) {
        return mmtbJson({ success: false, error: `Không lưu được (${e.message || e}) — mã invoice có thể vừa trùng chứng từ khác, bấm Làm mới rồi thử lại` }, 409);
      }
      if (nccTen) await env.DB.prepare("INSERT OR IGNORE INTO kho_ncc (khoa, ma, ten, nguon, created_by_name) VALUES (?, ?, ?, 'TAY', ?)").bind(khoNccKhoa(nccMa, nccTen), nccMa, nccTen, empName).run().catch(() => {});
      khoBaoViec(env, ctx, user, async () => [await khoNguoiCoQuyen(env, "nhap"), await khoNhomQuanTri(env), (tems || []).map((t) => t.created_by_emp)], {
        loai: "phieu-nhap",
        tieuDe: `Chứng từ ${soChungTu} vừa được sửa${inLai.size ? `, ${inLai.size} tem cần in lại` : ""}`,
        noiDung: `${nhat.slice(0, 3).join("; ")}${nhat.length > 3 ? `; … (${nhat.length} thay đổi)` : ""} (${empName})`,
        link: `/kho?v=nhap&pn=${pid}`,
      });
      // Tem phải in lại → nhóm Zalo kho ngay (9/11/2026).
      if (inLai.size) {
        khoNotifyBg(ctx, () =>
          khoZaloInLai(env, {
            soChungTu,
            ncc: nccTen || nccMa,
            maPhieu: p.ma_phieu,
            pid,
            fileId: p.file_id,
            nguoi: empName,
            dong: inLaiDong,
            tong: inLai.size,
            ngayTem: doiNgayTem ? `${ngayCham(p.ngay_chung_tu)} → ${ngayCham(ngay)}` : "",
          })
        );
      }
      // Dòng kho đã báo thiếu nay đủ theo số mới → tự nhập đúng số đã báo, kho không gõ lại (13/11/2026).
      const tuNhap = await khoTuNhapBaoThieu(env, ctx, pid, { empCode: user.empCode, ten: empName }).catch((e) => {
        console.warn("[kho] tự nhập báo thiếu", e && e.message);
        return [];
      });
      return mmtbJson({ success: true, data: await khoPnChiTiet(env, pid, xemGia), inLai: inLai.size, tuNhap });
    }
    // Web kho đã in lại tem đổi thông tin (31/10/2026): bỏ đánh dấu cần in lại.
    if (sub === "/tem/da-in-lai" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const ids = khoTemIdList(body.ids);
      if (!ids.length) return mmtbJson({ success: false, error: "Chưa có tem nào" }, 400);
      await env.DB.prepare("UPDATE kho_tem SET can_in_lai = NULL, chua_in = NULL WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).run();
      return mmtbJson({ success: true, data: { ids } });
    }
    // Ngày in trên tem của cả phiếu (31/10/2026, mục Phiếu nhập): mặc định = ngày chứng từ; đổi ở đây thì ngày chứng từ (invoice)
    // giữ nguyên — phiếu dán dữ liệu không có invoice nên đổi luôn ngày của phiếu. Mọi tem của phiếu mang ngày mới (kể cả tem đã
    // đổi ngày riêng); tem khác ngày → cần in lại. Chỉ quyền Nhập kho + nhóm quản trị. Ghi lịch sử + 1 thông báo.
    const pnNgayMatch = sub.match(/^\/phieu-nhap\/([0-9a-f-]{36})\/ngay-tem$/);
    if (pnNgayMatch && method === "POST") {
      if (!(await khoCoQuyenNhap(env, user))) return mmtbJson({ success: false, error: "Chỉ người có quyền Nhập kho hoặc nhóm quản trị được đổi ngày in trên tem" }, 403);
      const pid = pnNgayMatch[1];
      const p = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
      if (!p) return mmtbJson({ success: false, error: "Không tìm thấy phiếu nhập này" }, 404);
      const body = await request.json().catch(() => ({}));
      const ngay = String(body.ngay || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ngay)) return mmtbJson({ success: false, error: "Chọn ngày in trên tem" }, 400);
      const cu = p.ngay_tem || p.ngay_chung_tu || "";
      const { results: tems } = await env.DB.prepare("SELECT id, label_date, created_by_emp FROM kho_tem WHERE phieu_nhap_id = ?").bind(pid).all();
      const doi = (tems || []).filter((t) => (t.label_date || "") !== ngay);
      if (cu === ngay && !doi.length) return mmtbJson({ success: true, data: await khoPnChiTiet(env, pid, xemGia), khongDoi: true, inLai: 0 });
      const cham = (iso) => {
        const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        return m ? `${Number(m[3])}.${Number(m[2])}.${m[1]}` : "trống";
      };
      const noiDung = `Ngày in trên tem: ${cham(cu)} → ${cham(ngay)}${doi.length ? ` (${doi.length} tem đổi theo)` : ""}`;
      await env.DB.batch([
        p.nguon === "DAN"
          ? env.DB.prepare("UPDATE kho_phieu_nhap SET ngay_chung_tu = ?, ngay_tem = NULL WHERE id = ?").bind(ngay, pid)
          : env.DB.prepare("UPDATE kho_phieu_nhap SET ngay_tem = ? WHERE id = ?").bind(ngay === p.ngay_chung_tu ? null : ngay, pid),
        env.DB.prepare(
          "UPDATE kho_tem SET label_date = ?, can_in_lai = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE phieu_nhap_id = ? AND COALESCE(label_date, '') <> ?"
        ).bind(ngay, pid, ngay),
        env.DB.prepare("INSERT INTO kho_phieu_nhap_sua (id, phieu_id, emp_code, emp_name, noi_dung, so_tem_in_lai) VALUES (?, ?, ?, ?, ?, ?)").bind(
          crypto.randomUUID(),
          pid,
          user.empCode,
          empName,
          noiDung,
          doi.length
        ),
      ]);
      khoBaoViec(env, ctx, user, async () => [await khoNguoiCoQuyen(env, "nhap"), await khoNhomQuanTri(env), (tems || []).map((t) => t.created_by_emp)], {
        loai: "phieu-nhap",
        tieuDe: `Phiếu nhập ${p.ma_phieu}: ngày in trên tem đổi thành ${cham(ngay)}${doi.length ? `, ${doi.length} tem cần in lại` : ""}`,
        noiDung: `${p.so_chung_tu ? `Chứng từ ${p.so_chung_tu}. ` : ""}${noiDung} (${empName})`,
        link: `/kho?v=nhap&pn=${pid}`,
      });
      return mmtbJson({ success: true, data: await khoPnChiTiet(env, pid, xemGia), inLai: doi.length });
    }
    // Đổi ngày in trên 1 tem rồi in lại ngay (31/10/2026; Phiếu nhập + Tồn kho): chỉ tem đó đổi, bỏ nhắc in lại của tem. Tem của
    // phiếu nhập ghi vào lịch sử sửa của phiếu. Chỉ quyền Nhập kho + nhóm quản trị.
    const temNgayMatch = sub.match(/^\/tem\/([A-Za-z0-9]{8})\/ngay$/);
    if (temNgayMatch && method === "POST") {
      if (!(await khoCoQuyenNhap(env, user))) return mmtbJson({ success: false, error: "Chỉ người có quyền Nhập kho hoặc nhóm quản trị được đổi ngày in trên tem" }, 403);
      const t = await env.DB.prepare("SELECT * FROM kho_tem WHERE id = ?").bind(temNgayMatch[1]).first();
      if (!t) return mmtbJson({ success: false, error: "Không tìm thấy tem này" }, 404);
      const body = await request.json().catch(() => ({}));
      const ngay = String(body.ngay || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ngay)) return mmtbJson({ success: false, error: "Chọn ngày in trên tem" }, 400);
      const cham = (iso) => {
        const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        return m ? `${Number(m[3])}.${Number(m[2])}.${m[1]}` : "trống";
      };
      const stmts = [env.DB.prepare("UPDATE kho_tem SET label_date = ?, can_in_lai = NULL, chua_in = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(ngay, t.id)];
      if ((t.label_date || "") !== ngay && t.phieu_nhap_id) {
        stmts.push(
          env.DB.prepare("INSERT INTO kho_phieu_nhap_sua (id, phieu_id, emp_code, emp_name, noi_dung, so_tem_in_lai) VALUES (?, ?, ?, ?, ?, 0)").bind(
            crypto.randomUUID(),
            t.phieu_nhap_id,
            user.empCode,
            empName,
            `Tem ${t.id} (${t.label_code}): ngày in ${cham(t.label_date)} → ${cham(ngay)}, in lại ngay`
          )
        );
      }
      await env.DB.batch(stmts);
      return mmtbJson({ success: true, data: khoTemRow(await env.DB.prepare("SELECT * FROM kho_tem WHERE id = ?").bind(t.id).first()) });
    }
    // Xoá phiếu tải nhầm: chỉ khi chưa tem nào nhập kho — xoá luôn tem của phiếu.
    if (pnMatch && method === "DELETE") {
      const pid = pnMatch[1];
      const p = await env.DB.prepare("SELECT * FROM kho_phieu_nhap WHERE id = ?").bind(pid).first();
      if (!p) return mmtbJson({ success: false, error: "Không tìm thấy phiếu nhập này" }, 404);
      // Link /chung-tu: chỉ xoá chứng từ chưa in tem nào (đã in thì nhờ bên kho xoá ở web kho).
      if (chungTu) {
        const c = await env.DB.prepare("SELECT COUNT(*) AS n FROM kho_tem WHERE phieu_nhap_id = ?").bind(pid).first();
        if (Number((c && c.n) || 0)) return mmtbJson({ success: false, error: `Chứng từ đã in ${c.n} tem, không xoá ở đây được — nhờ bên kho xoá ở web kho` }, 403);
      }
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM kho_tem WHERE phieu_nhap_id = ? AND nhap_total > 0").bind(pid).first();
      if (Number((n && n.n) || 0)) return mmtbJson({ success: false, error: `Phiếu đã có ${n.n} tem nhập kho, không xoá được` }, 409);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM kho_giao_dich WHERE tem_id IN (SELECT id FROM kho_tem WHERE phieu_nhap_id = ?)").bind(pid),
        // In theo invoice (31/10/2026): mỗi lần in là 1 đợt tem riêng.
        env.DB.prepare("DELETE FROM kho_tem_batches WHERE id = ? OR id IN (SELECT DISTINCT batch_id FROM kho_tem WHERE phieu_nhap_id = ?)").bind(p.batch_id || "", pid),
        env.DB.prepare("DELETE FROM kho_tem WHERE phieu_nhap_id = ?").bind(pid),
        env.DB.prepare("DELETE FROM kho_phieu_nhap_dong WHERE phieu_id = ?").bind(pid),
        env.DB.prepare("DELETE FROM kho_phieu_nhap_sua WHERE phieu_id = ?").bind(pid),
        env.DB.prepare("DELETE FROM kho_ncc_cl WHERE phieu_id = ?").bind(pid),
        env.DB.prepare("DELETE FROM kho_phieu_nhap WHERE id = ?").bind(pid),
      ]);
      return mmtbJson({ success: true, data: { id: pid } });
    }

    // ---- File nhập / File chuẩn (31/10/2026): mỗi tem của phiếu nhập (dán dữ liệu + tải chứng từ) là 1 dòng, cột như file kho
    // đang dùng. STT 1, 2, 3… từ trên xuống theo bộ lọc: phiếu mới nhất trước, trong phiếu theo thứ tự dòng dán / chứng từ
    // (31/10/2026 theo người dùng). SỐ LƯỢNG = số đã nhập kho (tem đã nhập) hoặc số điền sẵn khi quét.
    // Người phụ trách (người dán / tải) + nhóm quản trị được sửa ở File nhập; File chuẩn chỉ xem + tải Excel.
    if (sub === "/file-nhap" && method === "GET") {
      const where = [];
      const binds = [];
      const q = String(searchParams.get("q") || "").trim();
      if (q) {
        const like = `%${q}%`;
        where.push("(f.label_code LIKE ? OR f.ten_vat_tu LIKE ? OR f.ma_phieu LIKE ? OR f.color LIKE ? OR f.code_color LIKE ? OR f.created_by_name LIKE ?)");
        binds.push(like.toUpperCase(), like, like.toUpperCase(), like, like, like);
      }
      const from = searchParams.get("from");
      const to = searchParams.get("to");
      if (/^\d{4}-\d{2}-\d{2}$/.test(from || "")) {
        where.push("f.label_date >= ?");
        binds.push(from);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(to || "")) {
        where.push("f.label_date <= ?");
        binds.push(to);
      }
      const pn = searchParams.get("pn");
      if (pn) {
        where.push("f.phieu_nhap_id = ?");
        binds.push(pn);
      }
      const limit = Math.min(20000, Math.max(1, parseInt(searchParams.get("limit") || "5000", 10) || 5000));
      const [{ results }, phieu] = await Promise.all([
        env.DB.prepare(
          `WITH f AS (
             SELECT t.id, t.label_code, t.ten_vat_tu, t.dvt, t.so_luong, t.nhap_total, t.ton, t.label_date, t.created_by_emp, t.created_by_name,
                    date(t.created_at, '+7 hours') AS ngay_tao, t.phieu_nhap_id, p.ma_phieu,
                    CASE WHEN p.nguon = 'DAN' THEN d.color ELSE d.mau END AS color,
                    CASE WHEN p.nguon = 'DAN' THEN d.code_color END AS code_color,
                    d.qui_cach, p.created_at AS pn_at, t.phieu_nhap_dong AS pn_dong, t.copy_no,
                    d.sl AS sl_file, d.dvt AS dvt_file, d.sl_goc, d.dvt_goc, d.po, d.kho AS kho_vai, d.lot, d.so_cay, d.size, p.so_chung_tu, p.ngay_chung_tu,
                    CASE WHEN p.nguon = 'DAN' OR COALESCE(d.ncc_ten, '') != '' THEN d.ncc_ma ELSE p.ncc_ma END AS ncc_ma_dong,
                    CASE WHEN p.nguon = 'DAN' OR COALESCE(d.ncc_ten, '') != '' THEN d.ncc_ten ELSE p.ncc_ten END AS ncc_ten_dong,
                    ROUND(SUM(t.nhap_total) OVER (PARTITION BY t.phieu_nhap_id, t.phieu_nhap_dong), 3) AS thuc_dong,
                    SUM(CASE WHEN t.nhap_total > 0 THEN 1 ELSE 0 END) OVER (PARTITION BY t.phieu_nhap_id, t.phieu_nhap_dong) AS so_nhap_dong
             FROM kho_tem t JOIN kho_phieu_nhap p ON p.id = t.phieu_nhap_id
             LEFT JOIN kho_phieu_nhap_dong d ON d.phieu_id = t.phieu_nhap_id AND d.thu_tu = t.phieu_nhap_dong
           ),
           s AS (
             SELECT tem_id, emp_name, created_at, cu, moi, ROW_NUMBER() OVER (PARTITION BY tem_id ORDER BY created_at DESC, rowid DESC) AS rn FROM kho_tem_sua
           ),
           g AS (
             SELECT tem_id, emp_name, created_at, ROW_NUMBER() OVER (PARTITION BY tem_id ORDER BY created_at DESC, rowid DESC) AS rn
             FROM kho_giao_dich WHERE loai = 'NHAP' AND tem_id IN (SELECT id FROM kho_tem WHERE phieu_nhap_id IS NOT NULL)
           )
           SELECT f.*, s.emp_name AS sua_by, s.created_at AS sua_at, s.cu AS sua_cu, s.moi AS sua_moi, g.emp_name AS nhap_by, g.created_at AS nhap_at,
                  ROW_NUMBER() OVER (ORDER BY f.pn_at DESC, f.ma_phieu DESC, f.pn_dong, f.copy_no) AS stt
           FROM f LEFT JOIN s ON s.tem_id = f.id AND s.rn = 1 LEFT JOIN g ON g.tem_id = f.id AND g.rn = 1
           ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
           ORDER BY stt LIMIT ?`
        ).bind(...binds, limit).all(),
        env.DB.prepare("SELECT id, ma_phieu FROM kho_phieu_nhap ORDER BY created_at DESC LIMIT 500").all(),
      ]);
      const so = (v) => (v == null ? null : khoNum(v));
      return mmtbJson({
        success: true,
        data: (results || []).map((r) => {
          const daNhap = Number(r.nhap_total) > 0;
          return {
            id: r.id,
            stt: Number(r.stt),
            maPhieu: r.ma_phieu,
            phieuId: r.phieu_nhap_id,
            ma: r.label_code,
            ten: r.ten_vat_tu || "",
            color: r.color || "",
            codeColor: r.code_color || "",
            dvt: r.dvt || "",
            quiCach: r.qui_cach || "",
            soLuong: daNhap ? khoNum(r.nhap_total) : so(r.so_luong),
            daNhap,
            // Tem đã xuất / kiểm kê bớt: số mới không được nhỏ hơn phần đã ra khỏi tem.
            toiThieu: daNhap ? Math.max(0, khoNum(r.nhap_total - r.ton)) : 0,
            ngayNhap: r.label_date,
            nguoi: r.created_by_name || "",
            thoiGian: r.ngay_tao,
            sua: !!user.isExecutiveOrAdmin || r.created_by_emp === user.empCode,
            suaBy: r.sua_by || "",
            suaAt: r.sua_at || null,
            suaCu: so(r.sua_cu),
            suaMoi: so(r.sua_moi),
            nhapBy: daNhap ? r.nhap_by || "" : "",
            nhapAt: daNhap ? r.nhap_at || null : null,
            // Theo dòng file (31/10/2026): SL trên file, thực nhập cả dòng, thiếu (âm = dư) — tính ngay theo số đã nhập.
            dong: Number(r.pn_dong),
            slFile: so(r.sl_file),
            dvtFile: r.dvt_file || "",
            thucDong: khoNum(r.thuc_dong),
            soNhapDong: Number(r.so_nhap_dong || 0),
            thieu: r.sl_file == null ? null : Math.round((Number(r.sl_file) - Number(r.thuc_dong || 0)) * 1000) / 1000,
            slGoc: so(r.sl_goc),
            dvtGoc: r.dvt_goc || "",
            po: r.po || "",
            soChungTu: r.so_chung_tu || "",
            ngayChungTu: r.ngay_chung_tu || null,
            nccMa: r.ncc_ma_dong || "",
            nccTen: r.ncc_ten_dong || "",
            kho: r.kho_vai || "",
            lot: r.lot || "",
            soCay: r.so_cay == null ? null : Number(r.so_cay),
            size: r.size || "",
          };
        }),
        phieu: (phieu.results || []).map((p) => ({ id: p.id, maPhieu: p.ma_phieu })),
        gioiHan: limit,
      });
    }
    // Lưu SỐ LƯỢNG đã sửa (1 lần bấm Lưu = 1 thông báo). Tem chưa nhập: đổi số điền sẵn khi thủ kho quét. Tem đã nhập: đổi số
    // đã nhập, tồn kho đổi theo — ghi 1 lượt NHAP bằng phần chênh (âm khi bớt) để báo cáo Nhập – xuất vẫn khớp.
    if (sub === "/file-nhap/sua" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const items = new Map();
      // thay: số màn hình thấy lúc mở (đã nhập chưa + số) — bên kia (app / web khác) đổi sau đó thì không ghi đè (31/10/2026).
      const thayMap = new Map();
      for (const it of (Array.isArray(body.items) ? body.items : []).slice(0, 1000)) {
        const id = String((it && it.id) || "").toUpperCase();
        if (!KHO_TEM_ID_RE.test(id)) continue;
        const v = it.soLuong;
        items.set(id, v === null || v === undefined || v === "" ? null : Number(v));
        if (it.thay && typeof it.thay === "object") thayMap.set(id, { daNhap: !!it.thay.daNhap, soLuong: it.thay.soLuong == null ? null : khoNum(it.thay.soLuong) });
      }
      if (!items.size) return mmtbJson({ success: false, error: "Chưa có số lượng nào được sửa" }, 400);
      const { results } = await env.DB.prepare(
        `SELECT t.*, p.ma_phieu FROM kho_tem t JOIN kho_phieu_nhap p ON p.id = t.phieu_nhap_id WHERE t.id IN (SELECT value FROM json_each(?))`
      ).bind(JSON.stringify([...items.keys()])).all();
      const tems = new Map((results || []).map((t) => [t.id, t]));
      const loi = [];
      const doi = [];
      const xung = [];
      for (const [id, v] of items) {
        const t = tems.get(id);
        if (!t) {
          loi.push(`Tem ${id}: không còn trong File nhập (phiếu đã xoá?)`);
          continue;
        }
        const ten = `${t.ma_phieu} ${t.label_code}`;
        if (!user.isExecutiveOrAdmin && t.created_by_emp !== user.empCode) {
          loi.push(`${ten}: chỉ ${t.created_by_name || "người dán / tải"} hoặc nhóm quản trị được sửa`);
          continue;
        }
        const daNhap = Number(t.nhap_total) > 0;
        const thay = thayMap.get(id);
        if (thay) {
          const hienTai = daNhap ? khoNum(t.nhap_total) : t.so_luong == null ? null : khoNum(t.so_luong);
          const khac = hienTai === null || thay.soLuong === null ? hienTai !== thay.soLuong : Math.abs(hienTai - thay.soLuong) > 0.0005;
          if (thay.daNhap !== daNhap || khac) {
            xung.push({ t, ten, daNhap, hienTai });
            continue;
          }
        }
        if (v !== null && (!isFinite(v) || v <= 0 || v > 1e9)) {
          loi.push(`${ten}: số lượng phải lớn hơn 0`);
          continue;
        }
        const moi = v === null ? null : khoNum(v);
        if (daNhap) {
          if (moi === null) {
            loi.push(`${ten}: tem đã nhập kho, không để trống được`);
            continue;
          }
          const ra = khoNum(t.nhap_total - t.ton);
          if (moi < ra - 0.0005) {
            loi.push(`${ten}: tem đã xuất / kiểm kê bớt ${khoSoLe(ra)} ${t.dvt || ""}, số lượng không được nhỏ hơn ${khoSoLe(ra)}`.replace(/\s+,/g, ","));
            continue;
          }
          if (Math.abs(moi - khoNum(t.nhap_total)) < 0.0005) continue;
          doi.push({ t, cu: khoNum(t.nhap_total), moi, daNhap });
        } else {
          const cu = t.so_luong == null ? null : khoNum(t.so_luong);
          if (cu === moi) continue;
          doi.push({ t, cu, moi, daNhap });
        }
      }
      if (loi.length) return mmtbJson({ success: false, error: loi.slice(0, 8).join("\n") + (loi.length > 8 ? `\n… và ${loi.length - 8} tem nữa` : ""), loi }, 400);
      // Tem bên kia vừa đổi: không lưu, báo ai đổi thành bao nhiêu lúc nào (màn hình tải lại số mới, muốn đổi thì sửa lại).
      const xungDot = [];
      for (const x of xung.slice(0, 50)) {
        const info = await khoNhapInfo(env, x.t);
        const ai = x.daNhap ? info.daNhap : info.nguon;
        const so = x.hienTai === null ? "trống" : `${khoSoLe(x.hienTai)} ${x.t.dvt || ""}`.trim();
        xungDot.push({
          id: x.t.id,
          msg: x.daNhap
            ? `${x.ten}: vừa được ${(ai && ai.ten) || "thủ kho"} nhập kho ${so}${ai && ai.luc ? ` lúc ${khoLuc(ai.luc)}` : ""}`
            : `${x.ten}: số vừa được ${(ai && ai.ten) || "người khác"} đổi thành ${so}${ai && ai.luc ? ` lúc ${khoLuc(ai.luc)}` : ""}`,
        });
      }
      if (!doi.length) return mmtbJson({ success: true, data: { daLuu: 0, chuaLuu: [], xungDot } });
      const stmts = [];
      for (const { t, cu, moi, daNhap } of doi) {
        if (daNhap) {
          const delta = khoNum(moi - cu);
          stmts.push(
            env.DB.prepare(
              "UPDATE kho_tem SET so_luong = ?, nhap_total = ?, ton = ROUND(ton + ?, 3), dvt = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND nhap_total = ? AND ton + ? >= -0.0005"
            ).bind(moi, moi, delta, khoDvtNhap(t.dvt), t.id, cu, delta),
            env.DB.prepare(
              `INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, emp_code, emp_name)
               SELECT ?, id, 'NHAP', ?, ton, vi_tri, ?, ?, ? FROM kho_tem WHERE id = ? AND nhap_total = ?`
            ).bind(crypto.randomUUID(), delta, `Sửa ở File nhập: ${khoSoLe(cu)} → ${khoSoLe(moi)} ${khoDvtNhap(t.dvt)}`, user.empCode, empName, t.id, moi)
          );
        } else {
          // Số File nhập là mét (cột M / YARD, 2/11/2026) → tem mang đơn vị M; tem FT2 sửa ở cột (FT2), giữ FT2 (4/11/2026).
          stmts.push(env.DB.prepare("UPDATE kho_tem SET so_luong = ?, dvt = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND nhap_total = 0").bind(moi, khoDvtNhap(t.dvt), t.id));
        }
        stmts.push(
          env.DB.prepare(
            `INSERT INTO kho_tem_sua (id, tem_id, cu, moi, da_nhap, emp_code, emp_name)
             SELECT ?, id, ?, ?, ?, ?, ? FROM kho_tem WHERE id = ? AND ${daNhap ? "nhap_total = ?" : "nhap_total = 0 AND so_luong IS ?"}`
          ).bind(crypto.randomUUID(), cu, moi, daNhap ? 1 : 0, user.empCode, empName, t.id, moi)
        );
      }
      await env.DB.batch(stmts);
      // Đọc lại: tem nào vừa bị nhập / xuất ở điện thoại trong lúc sửa thì chưa lưu.
      const sau = new Map(
        ((await env.DB.prepare("SELECT id, so_luong, nhap_total FROM kho_tem WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(doi.map((d) => d.t.id))).all()).results || []).map(
          (r) => [r.id, r]
        )
      );
      const xong = doi.filter(({ t, moi, daNhap }) => {
        const r = sau.get(t.id);
        if (!r) return false;
        return daNhap ? Math.abs(khoNum(r.nhap_total) - moi) < 0.0005 : (r.so_luong == null ? null : khoNum(r.so_luong)) === moi && !(Number(r.nhap_total) > 0);
      });
      const chuaLuu = doi.filter((d) => !xong.includes(d)).map(({ t }) => `${t.ma_phieu} ${t.label_code}`);
      if (xong.length) {
        const soDaNhap = xong.filter((d) => d.daNhap).length;
        const sl = (v) => (v === null ? "trống" : khoSoLe(v));
        khoBaoViec(
          env,
          ctx,
          user,
          async () => [
            xong.map((d) => d.t.created_by_emp),
            await khoNhomQuanTri(env),
            soDaNhap
              ? (
                  (
                    await env.DB.prepare("SELECT DISTINCT emp_code FROM kho_giao_dich WHERE loai = 'NHAP' AND tem_id IN (SELECT value FROM json_each(?))")
                      .bind(JSON.stringify(xong.filter((d) => d.daNhap).map((d) => d.t.id)))
                      .all()
                  ).results || []
                ).map((r) => r.emp_code)
              : [],
          ],
          {
            loai: "file-nhap",
            tieuDe: xong.length === 1 ? `Sửa số lượng tem ${xong[0].t.label_code} ở File nhập` : `Sửa số lượng ${xong.length} tem ở File nhập`,
            noiDung: `${xong
              .slice(0, 4)
              .map(({ t, cu, moi }) => `${t.ma_phieu} ${t.label_code}: ${sl(cu)} → ${sl(moi)} ${t.dvt || ""}`.trim())
              .join("; ")}${xong.length > 4 ? "; …" : ""}.${soDaNhap ? ` ${soDaNhap} tem đã nhập kho, tồn kho đổi theo.` : ""} (${empName})`,
            link: "/kho?v=lich-su",
          }
        );
      }
      return mmtbJson({ success: true, data: { daLuu: xong.length, chuaLuu, xungDot } });
    }

    // ---- Lịch sử nhập – xuất – kiểm kê ----
    if (sub === "/giao-dich" && method === "GET") {
      const where = [];
      const binds = [];
      const loai = searchParams.get("loai");
      if (loai === "NHAP" || loai === "XUAT" || loai === "KIEMKE" || loai === "CHUYEN") {
        where.push("g.loai = ?");
        binds.push(loai);
      }
      if (searchParams.get("mine") === "1") {
        where.push("g.emp_code = ?");
        binds.push(user.empCode);
      }
      const from = searchParams.get("from");
      const to = searchParams.get("to");
      // Ngày lọc theo giờ VN, cột created_at lưu UTC.
      if (/^\d{4}-\d{2}-\d{2}$/.test(from || "")) {
        where.push("datetime(g.created_at, '+7 hours') >= ?");
        binds.push(`${from} 00:00:00`);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(to || "")) {
        where.push("datetime(g.created_at, '+7 hours') <= ?");
        binds.push(`${to} 23:59:59`);
      }
      const q = String(searchParams.get("q") || "").trim();
      if (q) {
        where.push("(g.tem_id LIKE ? OR t.label_code LIKE ? OR t.ten_vat_tu LIKE ? OR g.emp_name LIKE ? OR g.emp_code LIKE ? OR p.so LIKE ? OR p.ma_phieu LIKE ? OR g.noi_nhan LIKE ?)");
        const like = `%${q}%`;
        binds.push(like.toUpperCase(), like.toUpperCase(), like, like, like, like.toUpperCase(), like.toUpperCase(), like);
      }
      // 30/10/2026: lọc theo SO, phiếu xuất, nơi nhận, chỉ lượt có cảnh báo.
      const so = khoSoChuan(searchParams.get("so"));
      if (so) {
        where.push("p.so LIKE ?");
        binds.push(`%${so}%`);
      }
      const phieu = String(searchParams.get("phieu") || "");
      if (/^[0-9a-f-]{36}$/.test(phieu)) {
        where.push("g.phieu_xuat_id = ?");
        binds.push(phieu);
      }
      // 4/11/2026 (bỏ phiếu theo SO): lọc theo mã phiếu gõ tay, hoặc chỉ lượt xuất không theo phiếu.
      const maPhieu = String(searchParams.get("maPhieu") || "").trim().toUpperCase().slice(0, 40);
      if (maPhieu) {
        where.push("p.ma_phieu LIKE ?");
        binds.push(`%${maPhieu}%`);
      }
      if (searchParams.get("khongPhieu") === "1") where.push("g.loai = 'XUAT' AND g.phieu_xuat_id IS NULL");
      const noiNhan = khoViTriName(searchParams.get("noiNhan"));
      if (noiNhan) {
        where.push("g.noi_nhan = ?");
        binds.push(noiNhan);
      }
      if (searchParams.get("canhBao") === "1") where.push("COALESCE(g.canh_bao, '') != ''");
      const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      const limit = Math.min(5000, Math.max(1, parseInt(searchParams.get("limit") || "500", 10) || 500));
      const { results } = await env.DB.prepare(
        `SELECT g.*, t.label_code, t.ten_vat_tu, t.dvt, p.ma_phieu, p.so AS px_so FROM kho_giao_dich g
         LEFT JOIN kho_tem t ON t.id = g.tem_id LEFT JOIN kho_phieu_xuat p ON p.id = g.phieu_xuat_id ${whereSql}
         ORDER BY g.created_at DESC LIMIT ?`
      ).bind(...binds, limit).all();
      return mmtbJson({ success: true, data: (results || []).map(khoGiaoDichRow) });
    }

    // ---- Phòng 3D (17/11/2026): sơ đồ kệ trong phòng kho + số hàng từng ô, tìm mã SAP ra các ô đang chứa. ----
    // Kệ = danh mục kho_vi_tri; số tầng / ô = số đã khai, không thì số lớn nhất đang ghi trên tem, không nữa thì 4 × 3.
    // Sơ đồ (vị trí, hướng từng kệ trong phòng) lưu ở kho_cai_dat 'so_do_3d_v2' = { ten_key: { x, z, r } } — chưa có thì web tự xếp.
    // (19/11/2026: phòng mới — kệ 9 m × 1,3 m, K1–K15 một bên, kệ đồ lặt vặt đối diện — nên đổi sang khoá v2; sơ đồ cũ 'so_do_3d' giữ nguyên.)
    // dem: chỗ để ("K10 T2 Ô2" / "K16") → { tem: tem còn hàng, dong: dòng danh mục tồn kho } để tô màu ô.
    if (sub === "/so-do-3d" && method === "GET") {
      return mmtbJson({ success: true, data: { ...(await khoSoDo3D(env)), suaDuoc: !!user.isExecutiveOrAdmin } });
    }
    if (sub === "/so-do-3d/tim" && method === "GET") {
      return mmtbJson({ success: true, data: await khoTim3D(env, searchParams.get("q")) });
    }
    if (sub === "/so-do-3d" && method === "PUT") {
      if (!user.isExecutiveOrAdmin) return mmtbJson({ success: false, error: "Chỉ nhóm quản trị được sửa sơ đồ phòng kho" }, 403);
      const body = await request.json().catch(() => ({}));
      const vao = body && typeof body.soDo === "object" && body.soDo ? body.soDo : {};
      const soDo = {};
      for (const [k, v] of Object.entries(vao).slice(0, 300)) {
        if (!v || typeof v !== "object") continue;
        const so = (x, lim) => Math.max(-lim, Math.min(lim, Math.round((Number(x) || 0) * 100) / 100));
        soDo[String(k).slice(0, 80)] = { x: so(v.x, 200), z: so(v.z, 200), r: (((Math.round(Number(v.r) || 0) % 4) + 4) % 4), ...(v.an ? { an: true } : {}) };
      }
      await env.DB.prepare(
        `INSERT INTO kho_cai_dat (khoa, gia_tri, updated_by, updated_at) VALUES ('so_do_3d_v2', ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(khoa) DO UPDATE SET gia_tri = excluded.gia_tri, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`
      ).bind(JSON.stringify(soDo), empName).run();
      return mmtbJson({ success: true, data: { soDo } });
    }

    // Đồ vật tự thêm trong Phòng 3D (20/11/2026, nhóm quản trị): lưu cả danh sách { id, loai, x, z, r, dai?, chu? }.
    if (sub === "/so-do-3d/do-vat" && method === "PUT") {
      if (!user.isExecutiveOrAdmin) return mmtbJson({ success: false, error: "Chỉ nhóm quản trị được thêm đồ vật trong phòng kho" }, 403);
      const body = await request.json().catch(() => ({}));
      const vao = Array.isArray(body && body.doVat) ? body.doVat.slice(0, 600) : [];
      const so = (x, lo, hi) => Math.max(lo, Math.min(hi, Math.round((Number(x) || 0) * 1000) / 1000));
      const doVat = [];
      for (const v of vao) {
        if (!v || typeof v !== "object") continue;
        const loai = String(v.loai || "").slice(0, 20);
        if (!/^[A-Za-z]+$/.test(loai)) continue;
        const d = { id: String(v.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || Math.random().toString(36).slice(2, 10), loai, x: so(v.x, -300, 300), z: so(v.z, -300, 300), r: so(v.r, -100, 100) };
        if (v.dai != null) d.dai = so(v.dai, 0.3, 40);
        if (v.sau != null) d.sau = so(v.sau, 0.3, 60); // chiều sâu phòng tự thêm
        if (v.chu != null) d.chu = String(v.chu).slice(0, 600); // bảng sơ đồ kệ nhiều dòng
        if (v.cuaT != null) d.cuaT = Math.max(-1, Math.min(3, Math.round(Number(v.cuaT) || 0))); // cửa phòng tự thêm: vách (-1 = không cửa)
        if (v.cuaS != null) d.cuaS = so(v.cuaS, -30, 30); // cửa phòng: vị trí dọc vách (m)
        doVat.push(d);
      }
      await env.DB.prepare(
        `INSERT INTO kho_cai_dat (khoa, gia_tri, updated_by, updated_at) VALUES ('phong3d_do_vat', ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(khoa) DO UPDATE SET gia_tri = excluded.gia_tri, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`
      ).bind(JSON.stringify(doVat), empName).run();
      // Tường phòng (kéo tường ra / vào) + cờ keSan (dãy kệ sắt kem dựng sẵn đã nằm trong doVat): chỉ ghi khi có gửi lên.
      let tuong = null;
      if (body && body.tuong && typeof body.tuong === "object") {
        const t = body.tuong;
        const m = (x) => Math.max(-120, Math.min(120, Math.round((Number(x) || 0) * 100) / 100));
        tuong = { coLV: t.coLV !== false, cuaLV: t.cuaLV !== false, keSan: !!t.keSan, vpSan: !!t.vpSan, lvSan: !!t.lvSan, vachSan: !!t.vachSan };
        for (const k of ["trai", "phai", "sau", "truoc", "lvTrai", "lvPhai", "lvSau", "cuaX", "cuaRong"]) tuong[k] = m(t[k]);
        await env.DB.prepare(
          `INSERT INTO kho_cai_dat (khoa, gia_tri, updated_by, updated_at) VALUES ('phong3d_tuong', ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(khoa) DO UPDATE SET gia_tri = excluded.gia_tri, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`
        ).bind(JSON.stringify(tuong), empName).run();
      }
      return mmtbJson({ success: true, data: { doVat, tuong } });
    }

    // Link xem Phòng 3D không cần đăng nhập: GET xem mã đang dùng, POST tạo / đổi mã mới (link cũ hết dùng), DELETE tắt.
    if (sub === "/so-do-3d/link" && (method === "GET" || method === "POST" || method === "DELETE")) {
      if (!user.isExecutiveOrAdmin) return mmtbJson({ success: false, error: "Chỉ nhóm quản trị quản lý link xem Phòng 3D" }, 403);
      if (method === "POST") {
        const chu = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
        const b = crypto.getRandomValues(new Uint8Array(24));
        const ma = [...b].map((x) => chu[x % chu.length]).join("");
        await env.DB.prepare(
          `INSERT INTO kho_cai_dat (khoa, gia_tri, updated_by, updated_at) VALUES ('phong3d_link', ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(khoa) DO UPDATE SET gia_tri = excluded.gia_tri, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`
        ).bind(ma, empName).run();
      } else if (method === "DELETE") {
        await env.DB.prepare("DELETE FROM kho_cai_dat WHERE khoa = 'phong3d_link'").run();
      }
      const c = await env.DB.prepare("SELECT gia_tri, updated_by, updated_at FROM kho_cai_dat WHERE khoa = 'phong3d_link'").first();
      return mmtbJson({ success: true, data: c && c.gia_tri ? { ma: c.gia_tri, by: c.updated_by || "", at: c.updated_at || null } : null });
    }

    // ---- Danh mục vị trí kho ----
    if (sub === "/vi-tri" && method === "GET") {
      const [{ results }, dung] = await Promise.all([env.DB.prepare(`${KHO_VI_TRI_COUNT_SQL} GROUP BY v.id ORDER BY v.ten`).all(), khoTangODung(env)]);
      return mmtbJson({ success: true, data: (results || []).map((r) => khoViTriRow(r, dung)) });
    }
    if (sub === "/vi-tri" && method === "POST") {
      const cam = khoCam("ke");
      if (cam) return cam;
      const body = await request.json().catch(() => ({}));
      const ten = khoViTriName(body.ten);
      if (!ten) return mmtbJson({ success: false, error: "Nhập tên vị trí, ví dụ Kệ A-01" }, 400);
      // Tên kệ không được giống chỗ để có tầng / ô ("K7 T3") — tầng / ô chọn riêng bằng hàng nút.
      if (khoKeChinh(ten) !== ten) return mmtbJson({ success: false, error: `Chỉ nhập tên kệ (VD ${khoKeChinh(ten)}); tầng và ô chọn ở hàng nút bên dưới` }, 400);
      const dup = await env.DB.prepare("SELECT ten FROM kho_vi_tri WHERE ten_key = ?").bind(khoViTriKey(ten)).first();
      if (dup) return mmtbJson({ success: false, error: `Đã có vị trí ${dup.ten}` }, 409);
      const soTang = khoSoTangO(body.soTang);
      const soO = khoSoTangO(body.soO);
      const row = await khoEnsureViTri(env, ten, user, soTang, soO);
      const cauTruc = [soTang && `${soTang} tầng`, soO && `${soO} ô`].filter(Boolean).join(", ");
      if (row && row._moi) khoKeThayDoi(env, ctx, user, row.id, `Thêm kệ ${row.ten}${cauTruc ? ` (${cauTruc})` : ""}`);
      return mmtbJson({ success: true, data: khoViTriRow(row) });
    }
    // Dòng danh mục tồn kho ghi ở 1 kệ (trang kệ trên điện thoại, 12/11/2026).
    const viTriTonKho = sub.match(/^\/vi-tri\/([A-Za-z0-9]{8})\/ton-kho$/);
    if (viTriTonKho && method === "GET") {
      const v = await env.DB.prepare("SELECT ten FROM kho_vi_tri WHERE id = ?").bind(viTriTonKho[1].toUpperCase()).first();
      if (!v) return mmtbJson({ success: false, error: "Không tìm thấy vị trí kho này. Có thể đã bị xoá." }, 404);
      return mmtbJson({ success: true, data: await khoTonKhoCuaKe(env, v.ten) });
    }
    const viTriMatch = sub.match(/^\/vi-tri\/([A-Za-z0-9]{8})$/);
    if (viTriMatch) {
      const vid = viTriMatch[1].toUpperCase();
      const current = await env.DB.prepare(`${KHO_VI_TRI_COUNT_SQL} WHERE v.id = ? GROUP BY v.id`).bind(vid).first();
      if (!current) return mmtbJson({ success: false, error: "Không tìm thấy vị trí kho này. Có thể đã bị xoá." }, 404);
      if (method === "GET") return mmtbJson({ success: true, data: khoViTriRow(current, await khoTangODung(env, current.ten)) });
      if (method === "PATCH" || method === "DELETE") {
        const cam = khoCam("ke");
        if (cam) return cam;
      }
      if (method === "PATCH") {
        // Đổi tên (ten) và / hoặc số tầng / số ô đã khai (soTang, soO; gửi null = bỏ khai). Trường không gửi thì giữ nguyên.
        const body = await request.json().catch(() => ({}));
        const ten = "ten" in body ? khoViTriName(body.ten) : current.ten;
        if (!ten) return mmtbJson({ success: false, error: "Nhập tên vị trí mới" }, 400);
        if (ten !== current.ten && khoKeChinh(ten) !== ten) return mmtbJson({ success: false, error: `Chỉ nhập tên kệ (VD ${khoKeChinh(ten)}); tầng và ô chọn ở hàng nút bên dưới` }, 400);
        const dup = await env.DB.prepare("SELECT id, ten FROM kho_vi_tri WHERE ten_key = ? AND id != ?").bind(khoViTriKey(ten), vid).first();
        if (dup) return mmtbJson({ success: false, error: `Đã có vị trí ${dup.ten}` }, 409);
        const cu = { tang: current.so_tang == null ? null : Number(current.so_tang), o: current.so_o == null ? null : Number(current.so_o) };
        const moi = { tang: "soTang" in body ? khoSoTangO(body.soTang) : cu.tang, o: "soO" in body ? khoSoTangO(body.soO) : cu.o };
        const stmts = [];
        const parts = [];
        if (ten !== current.ten) {
          // Đổi tên kéo theo tem đang ghi tên cũ (giữ tầng / ô: "K7 T3 Ô1" → "<tên mới> T3 Ô1") và phiên kiểm kê đang mở;
          // lịch sử cũ giữ nguyên tên lúc đó.
          stmts.push(
            env.DB.prepare("UPDATE kho_vi_tri SET ten = ?, ten_key = ? WHERE id = ?").bind(ten, khoViTriKey(ten), vid),
            env.DB.prepare(`UPDATE kho_tem SET vi_tri = ? || substr(vi_tri, length(?) + 1), updated_at = CURRENT_TIMESTAMP WHERE ${khoTrongKeSql("vi_tri")}`)
              .bind(ten, current.ten, ...khoTrongKeBinds(current.ten)),
            env.DB.prepare("UPDATE kho_kiemke_phien SET vi_tri = ? WHERE vi_tri = ? AND status = 'OPEN'").bind(ten, current.ten)
          );
        }
        const doiSo = (a, b, donVi) => (a === b ? "" : a == null ? `${b} ${donVi}` : b == null ? `bỏ số ${donVi}` : `${a} → ${b} ${donVi}`);
        const soParts = [doiSo(cu.tang, moi.tang, "tầng"), doiSo(cu.o, moi.o, "ô")].filter(Boolean);
        if (soParts.length) stmts.push(env.DB.prepare("UPDATE kho_vi_tri SET so_tang = ?, so_o = ? WHERE id = ?").bind(moi.tang, moi.o, vid));
        if (!stmts.length) return mmtbJson({ success: true, data: khoViTriRow(current, await khoTangODung(env, current.ten)) });
        await env.DB.batch(stmts);
        if (ten !== current.ten) parts.push(`Đổi tên kệ ${current.ten} thành ${ten}`);
        if (soParts.length) parts.push(`${ten !== current.ten ? "" : `Kệ ${ten}: `}${soParts.join(", ")}`);
        khoKeThayDoi(env, ctx, user, vid, parts.join("; "));
        // Bớt số tầng / ô mà còn tem ghi ở tầng / ô lớn hơn → báo lại (tem giữ chỗ cũ; hàng nút vẫn hiện tới số đó).
        let canhBao = "";
        if ((moi.tang != null && (cu.tang == null || moi.tang < cu.tang)) || (moi.o != null && (cu.o == null || moi.o < cu.o))) {
          const { results: vt } = await env.DB.prepare(
            `SELECT vi_tri, COUNT(*) AS n FROM kho_tem WHERE ${khoTrongKeSql("vi_tri")} AND (ton > 0 OR nhap_total = 0) GROUP BY vi_tri`
          ).bind(...khoTrongKeBinds(ten)).all();
          const n = (vt || []).reduce((s, r) => {
            const p = khoTachViTri(r.vi_tri);
            return s + ((moi.tang != null && p.tang > moi.tang) || (moi.o != null && p.o > moi.o) ? Number(r.n) : 0);
          }, 0);
          if (n) canhBao = `Còn ${n} tem ghi ở tầng / ô lớn hơn số mới. Các tem này giữ chỗ cũ cho tới khi được chuyển hoặc kiểm kê lại.`;
        }
        const row = await env.DB.prepare(`${KHO_VI_TRI_COUNT_SQL} WHERE v.id = ? GROUP BY v.id`).bind(vid).first();
        return mmtbJson({ success: true, data: khoViTriRow(row, await khoTangODung(env, ten)), canhBao });
      }
      if (method === "DELETE") {
        // Chỉ xoá kệ trống: không còn tem có hàng / chờ nhập ghi ở đây, không có phiên kiểm kê đang mở.
        const busy = await env.DB.prepare(`SELECT COUNT(*) AS n FROM kho_tem WHERE ${khoTrongKeSql("vi_tri")} AND (ton > 0 OR nhap_total = 0)`)
          .bind(...khoTrongKeBinds(current.ten)).first();
        const n = Number((busy && busy.n) || 0);
        if (n) return mmtbJson({ success: false, error: `${current.ten} còn ${n} tem. Chuyển các tem này sang vị trí khác rồi mới xoá được.` }, 409);
        const open = await env.DB.prepare("SELECT id FROM kho_kiemke_phien WHERE vi_tri = ? AND status = 'OPEN' LIMIT 1").bind(current.ten).first();
        if (open) return mmtbJson({ success: false, error: `Đang có phiên kiểm kê ${current.ten} chưa kết thúc. Kết thúc phiên đó rồi mới xoá được.` }, 409);
        await env.DB.prepare("DELETE FROM kho_vi_tri WHERE id = ?").bind(vid).run();
        khoKeThayDoi(env, ctx, user, null, `Xoá kệ ${current.ten}`);
        return mmtbJson({ success: true, data: { id: vid } });
      }
    }

    // ---- Kiểm kê theo vị trí ----
    if (sub === "/kiem-ke" && method === "GET") {
      const { results } = await env.DB.prepare("SELECT * FROM kho_kiemke_phien ORDER BY created_at DESC LIMIT 200").all();
      return mmtbJson({ success: true, data: (results || []).map(khoPhienRow) });
    }
    // Tổng tem còn hàng theo kệ + danh sách xuất Excel (27/11/2026, tab Kiểm kê trên web).
    if (sub === "/kiem-ke/tong-tem" && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Xem trên web" }, 403);
      return mmtbJson({ success: true, data: await khoTongTemKiemKe(env) });
    }
    if (sub === "/kiem-ke/tong-tem/tem" && method === "GET") {
      if (mobile) return mmtbJson({ success: false, error: "Xem trên web" }, 403);
      const loai = searchParams.get("loai") === "co" ? "co" : "chua";
      return mmtbJson({ success: true, data: await khoTemKiemKeXuat(env, loai) });
    }
    if (sub === "/kiem-ke" && method === "POST") {
      const cam = khoCam("kiemke");
      if (cam) return cam;
      const body = await request.json().catch(() => ({}));
      const viTri = khoText(body.viTri, 80);
      if (!viTri) return mmtbJson({ success: false, error: "Vui lòng chọn vị trí kiểm kê" }, 400);
      // Chốt danh sách tem PHẢI CÓ tại vị trí lúc mở phiên (đang còn tồn) — nhập/xuất trong lúc đếm không làm lệch báo cáo.
      const { results } = await env.DB.prepare(`SELECT id FROM kho_tem WHERE ${khoTrongKeSql("vi_tri")} AND ton > 0`).bind(...khoTrongKeBinds(viTri)).all();
      const expected = (results || []).map((r) => r.id);
      const id = crypto.randomUUID();
      await env.DB.prepare(
        "INSERT INTO kho_kiemke_phien (id, vi_tri, expected_json, expected_count, emp_code, emp_name) VALUES (?, ?, ?, ?, ?, ?)"
      ).bind(id, viTri, JSON.stringify(expected), expected.length, user.empCode, empName).run();
      const phien = await env.DB.prepare("SELECT * FROM kho_kiemke_phien WHERE id = ?").bind(id).first();
      return mmtbJson({ success: true, data: await khoGetPhienDetail(env, phien) });
    }
    const phienMatch = sub.match(/^\/kiem-ke\/([0-9a-f-]{36})(\/scan|\/scan-nhieu|\/finish)?$/);
    if (phienMatch) {
      const phien = await env.DB.prepare("SELECT * FROM kho_kiemke_phien WHERE id = ?").bind(phienMatch[1]).first();
      if (!phien) return mmtbJson({ success: false, error: "Không tìm thấy phiên kiểm kê" }, 404);
      const action = phienMatch[2];
      if (!action && method === "GET") return mmtbJson({ success: true, data: await khoGetPhienDetail(env, phien) });
      if (phien.status !== "OPEN") return mmtbJson({ success: false, error: "Phiên kiểm kê đã kết thúc" }, 409);
      if (method === "POST") {
        const cam = khoCam("kiemke");
        if (cam) return cam;
      }
      // Có chọn tầng / ô đang đếm (tang, o — 28/10/2026): tem thuộc kệ đang kiểm được ghi lại chỗ theo tầng / ô đó (giữ ghi
      // chú vị trí); tem lạ vị trí giữ nguyên (chuyển về bằng nút Chuyển). Lịch sử kiểm kê ghi "Ghi chỗ K7 → K7 T2 Ô4".
      if ((action === "/scan" || action === "/scan-nhieu") && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const ids = action === "/scan" ? khoTemIdList([body.temId]) : khoTemIdList(body.temIds);
        if (!ids.length) return mmtbJson({ success: false, error: action === "/scan" ? `Không tìm thấy tem ${String(body.temId || "")}` : "Chưa có tem nào để ghi" }, action === "/scan" ? 404 : 400);
        const tang = khoSoTangO(body.tang);
        const o = khoSoTangO(body.o);
        const pre = await khoTemsByIds(env, ids);
        if (action === "/scan" && !pre.get(ids[0])) return mmtbJson({ success: false, error: `Không tìm thấy tem ${ids[0]}` }, 404);
        const expected = new Set(JSON.parse(phien.expected_json || "[]"));
        const dupRows = await env.DB.prepare(
          "SELECT tem_id FROM kho_giao_dich WHERE phien_id = ? AND loai = 'KIEMKE' AND tem_id IN (SELECT value FROM json_each(?))"
        ).bind(phien.id, JSON.stringify(ids)).all();
        const dup = new Set((dupRows.results || []).map((r) => r.tem_id));
        const choMoi = new Map();
        if (tang || o) {
          for (const t of pre.values()) {
            const cho = khoThuocKe(t.vi_tri, phien.vi_tri) ? khoChoMoi(t.vi_tri, phien.vi_tri, tang, o) : null;
            if (cho) choMoi.set(t.id, cho);
          }
        }
        const keRow = choMoi.size ? await env.DB.prepare("SELECT * FROM kho_vi_tri WHERE ten = ?").bind(phien.vi_tri).first() : null;
        const baoTangO = keRow ? await khoTangOMoi(env, keRow, tang, o) : null;
        const results = [];
        const stmts = [];
        for (const id of ids) {
          const t = pre.get(id);
          if (!t) {
            results.push({ temId: id, notFound: true });
            continue;
          }
          const cho = choMoi.get(id);
          const ghi = cho ? `Ghi chỗ ${t.vi_tri} → ${cho}` : null;
          results.push({ temId: id, tem: khoTemRow(cho ? { ...t, vi_tri: cho } : t), inExpected: expected.has(id), duplicate: dup.has(id) });
          if (cho) stmts.push(env.DB.prepare("UPDATE kho_tem SET vi_tri = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(cho, id));
          if (dup.has(id)) {
            if (ghi) stmts.push(env.DB.prepare("UPDATE kho_giao_dich SET ghi_chu = ? WHERE phien_id = ? AND tem_id = ? AND loai = 'KIEMKE'").bind(ghi, phien.id, id));
            continue;
          }
          stmts.push(
            env.DB.prepare(
              "INSERT INTO kho_giao_dich (id, tem_id, loai, so_luong, ton_sau, vi_tri, ghi_chu, phien_id, emp_code, emp_name) VALUES (?, ?, 'KIEMKE', ?, ?, ?, ?, ?, ?, ?)"
            ).bind(crypto.randomUUID(), id, khoNum(t.ton), khoNum(t.ton), phien.vi_tri, ghi, phien.id, user.empCode, empName),
            env.DB.prepare("UPDATE kho_tem SET last_kiemke_at = CURRENT_TIMESTAMP WHERE id = ?").bind(id)
          );
        }
        if (stmts.length) await env.DB.batch(stmts);
        if (keRow) khoKeThayDoi(env, ctx, user, keRow.id, baoTangO);
        if (action === "/scan") {
          const r = results[0];
          return mmtbJson({ success: true, data: { tem: r.tem, inExpected: r.inExpected, duplicate: r.duplicate } });
        }
        return mmtbJson({ success: true, data: { results, detail: await khoGetPhienDetail(env, phien) } });
      }
      if (action === "/finish" && method === "POST") {
        const detail = await khoGetPhienDetail(env, phien);
        const found = detail.scanned.filter((s) => s.inExpected).length;
        const extra = detail.scanned.length - found;
        await env.DB.prepare(
          "UPDATE kho_kiemke_phien SET status = 'DONE', found_count = ?, missing_count = ?, extra_count = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).bind(found, detail.missing.length, extra, phien.id).run();
        const done = await env.DB.prepare("SELECT * FROM kho_kiemke_phien WHERE id = ?").bind(phien.id).first();
        // Kiểm kê xong (30/10/2026: luôn báo, lệch thì ghi rõ) → người có quyền Kiểm kê + nhóm quản trị.
        const lech = detail.missing.length || extra;
        khoBaoViec(env, ctx, user, async () => [await khoNguoiCoQuyen(env, "kiemke"), await khoNhomQuanTri(env)], {
          loai: "kiem-ke",
          tieuDe: lech ? `Kiểm kê ${phien.vi_tri} bị lệch` : `Kiểm kê ${phien.vi_tri} xong, đủ tem`,
          noiDung: lech
            ? [detail.missing.length && `thiếu ${detail.missing.length} tem`, extra && `lạ vị trí ${extra} tem`].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase()) + ` (${empName})`
            : `Đủ ${found} tem (${empName})`,
          link: `/kho?p=${phien.id}`,
        });
        // Lệch → nhóm Zalo kiểm kê (9/11/2026).
        if (lech) khoNotifyBg(ctx, () => khoZaloKiemKe(env, detail, empName));
        return mmtbJson({ success: true, data: await khoGetPhienDetail(env, done) });
      }
    }

    return mmtbJson({ success: false, error: "Không tìm thấy" }, 404);
  } catch (err) {
    return mmtbJson({ success: false, error: err.message || "Lỗi máy chủ" }, 500);
  }
}

// ---- Web Push chuẩn RFC 8291 (aes128gcm) + RFC 8292 (VAPID) bằng Web Crypto — cùng cách tbsMayMoc
// (web-admin/src/lib/web-push-aes128gcm.ts, đã chạy được cả Android lẫn iPhone). Khoá VAPID riêng của trang này:
// VAPID_PUBLIC_KEY (điểm P-256 dạng raw, base64url) + secret VAPID_PRIVATE_KEY (d, base64url).
function kzB64uEncode(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function kzB64uDecode(str) {
  const s = String(str).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function kzConcat(...arrays) {
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrays) { out.set(a, o); o += a.length; }
  return out;
}
async function kzHmac(keyBytes, data) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
}
// HKDF-Expand 1 block — mọi độ dài cần (32/16/12 byte) đều ≤ 32 byte của SHA-256.
async function kzHkdfExpand(prk, info, length) {
  return (await kzHmac(prk, kzConcat(info, new Uint8Array([1])))).slice(0, length);
}

let __kzVapidKeyPromise = null;
function kzVapidPrivateKey(env) {
  if (!__kzVapidKeyPromise) {
    __kzVapidKeyPromise = (async () => {
      const pub = kzB64uDecode(env.VAPID_PUBLIC_KEY);
      return crypto.subtle.importKey(
        "jwk",
        { kty: "EC", crv: "P-256", d: env.VAPID_PRIVATE_KEY, x: kzB64uEncode(pub.slice(1, 33)), y: kzB64uEncode(pub.slice(33, 65)), ext: true },
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["sign"]
      );
    })().catch((e) => { __kzVapidKeyPromise = null; throw e; });
  }
  return __kzVapidKeyPromise;
}

async function kzSendWebPush(env, sub, payloadObj) {
  const enc = new TextEncoder();
  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const uaPublicRaw = kzB64uDecode(sub.p256dh);
  const authSecret = kzB64uDecode(sub.auth);
  const uaPublicKey = await crypto.subtle.importKey("raw", uaPublicRaw, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaPublicKey }, ephemeral.privateKey, 256));
  const asPublicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", ephemeral.publicKey));

  const prkKey = await kzHmac(authSecret, ecdhSecret);
  const ikm = await kzHkdfExpand(prkKey, kzConcat(enc.encode("WebPush: info\0"), uaPublicRaw, asPublicRaw), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await kzHmac(salt, ikm);
  const cek = await kzHkdfExpand(prk, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await kzHkdfExpand(prk, enc.encode("Content-Encoding: nonce\0"), 12);
  const cekKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce }, cekKey, kzConcat(enc.encode(JSON.stringify(payloadObj)), new Uint8Array([2]))
  ));
  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, encrypted.byteLength, false);
  const body = kzConcat(salt, recordSize, new Uint8Array([asPublicRaw.byteLength]), asPublicRaw, encrypted);

  const header = kzB64uEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = kzB64uEncode(enc.encode(JSON.stringify({
    aud: new URL(sub.endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: env.VAPID_CONTACT || "mailto:kho@example.com",
  })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await kzVapidPrivateKey(env), enc.encode(`${header}.${claims}`));
  const jwt = `${header}.${claims}.${kzB64uEncode(sig)}`;

  // Có timeout: 1 endpoint push treo không được giữ mãi lượt chạy nền.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    return await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "aes128gcm",
        TTL: String(3 * 24 * 3600),
        Urgency: "normal",
        Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
      },
      body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}
