// Gọi API Kho vật tư (TTPP) — xem handleKho trong public/_worker.js. Web (/work/kho-vat-tu) dùng đăng nhập
// chung (cookie tbs_token); trang điện thoại /kho đăng nhập 1 lần, đổi lấy cookie kho_token 1 năm.

export type TemStatus = "CHUA_NHAP" | "TRONG_KHO" | "HET";

export type Tem = {
  id: string;
  batchId: string;
  batchFile?: string;
  rowNo: number;
  copyNo: number;
  sapCode: string;
  maHang: string;
  code: string;
  labelCode: string;
  labelDate: string; // YYYY-MM-DD
  tenVatTu: string;
  soLuong: number | null;
  dvt: string;
  viTri: string;
  nhaCungCap: string;
  nccMa: string;
  mau: string;
  ghiChuVt: string; // ghi chú vị trí (27/10/2026): "cuối kệ", "nóc kệ", "THẢO LẤY (…)" — bỏ khi tem chuyển chỗ khác
  nguonKey: string; // dòng danh mục đã dùng để in: V:<id dòng VTM> | M:<mã SAP>; trống = in từ file Excel
  soPo: string;
  ghiChu: string;
  extra: Record<string, string>;
  // Tem tạo từ phiếu nhập theo chứng từ (31/10/2026): phiếu + số thứ tự dòng chứng từ.
  phieuNhapId?: string;
  phieuNhapDong?: number;
  // Chứng từ được sửa làm đổi mã SAP / tên / màu / ngày in trên tem (31/10/2026) → cần in lại tem.
  canInLai?: boolean;
  // Tem tạo lúc nhập số thực tế cho dòng chưa in tem (31/10/2026): đã nhập kho, chờ bên kho in.
  chuaIn?: boolean;
  nhapTotal: number;
  xuatTotal: number;
  ton: number;
  status: TemStatus;
  lastKiemKeAt: string | null;
  createdByName: string;
  createdAt: string;
  // Tem mới thay tem tồn đầu kỳ (21/11/2026, chỉ ở danh sách Tồn kho): tem dán dữ liệu chưa nhập mà mã còn tem tồn đầu kỳ —
  // số đó chờ chuyển sang tem này khi quét Nhập kho (không cộng vào tồn). soTemMoi: số tem mới chưa nhập cùng mã.
  choNhan?: { temCu: string; ton: number; dvt: string; viTri: string; soTemMoi: number };
  // 25/11/2026 (chỉ ở danh sách Tồn kho): daThayTem — tem cũ đã thay (kể cả tem cũ Kệ 1 đưa về 0 khi nạp lại kệ 10–12/11);
  // cuCho — tem cũ còn giữ tồn nhưng mã đã có tem mới chờ quét nhập (tồn sẽ chuyển sang tem mới).
  daThayTem?: boolean;
  cuCho?: boolean;
};
// Đánh dấu ở chi tiết tem (extra) khi tem mới nhận tồn từ tem cũ (21/11/2026).
export const X_NHAN_TU_TEM_CU = "Nhận tồn từ tem cũ";
export const X_THAY_BANG_TEM = "Thay bằng tem";
// Tem cũ đã chuyển hết tồn sang tem mới — hiện "Đã thay" thay cho "Đã xuất hết".
export const daThay = (t: Pick<Tem, "nhapTotal" | "ton" | "extra" | "daThayTem">) =>
  t.nhapTotal > 0 && t.ton <= 0.0005 && (!!(t.extra && t.extra[X_THAY_BANG_TEM]) || !!t.daThayTem);

export type GiaoDich = {
  id: string;
  temId: string;
  loai: "NHAP" | "XUAT" | "KIEMKE" | "CHUYEN" | "THAY";
  soLuong: number | null;
  tonSau: number | null;
  viTri: string;
  ghiChu: string;
  phienId: string | null;
  empCode: string;
  empName: string;
  createdAt: string;
  labelCode?: string;
  tenVatTu?: string;
  dvt?: string;
  // Xuất theo phiếu (30/10/2026): phiếu, SO, nơi nhận, cảnh báo (vượt định mức / mã không thuộc phiếu). Lượt xuất không có
  // phiếu = xuất ngay không theo phiếu (4/11/2026).
  phieuXuatId?: string | null;
  maPhieu?: string;
  so?: string;
  noiNhan?: string;
  canhBao?: string;
  // Dòng chứng từ SAP trong lịch sử báo cáo (5/11/2026): chỉ có ngày chứng từ, không có tem / tồn sau.
  nguon?: "SAP";
  ngay?: string;
};

// Đủ thông tin + lịch sử — 29/10/2026: chưa đăng nhập (quét QR bằng camera thường / Zalo) cũng nhận đủ như thủ kho.
export type TemDetail = Tem & { history: GiaoDich[]; them?: TemThem };

// Phần thêm ở trang chi tiết tem (28/10/2026, đã đăng nhập): nhóm hàng + ngày nhập (null = file không ghi ngày), lần
// nhập / xuất / cất kệ / kiểm kê gần nhất, lần kiểm kê kệ không quét thấy tem (sau lần quét gần nhất), tem khác cùng mã SAP.
export type TemThem = {
  nhom: string;
  ngayNhap: string | null;
  nhap: GiaoDich | null;
  xuat: GiaoDich | null;
  chuyen: GiaoDich | null;
  kiemKe: (GiaoDich & { dungKe: boolean }) | null;
  kiemKeSot: KiemKePhien | null;
  cungMa: { tems: { id: string; viTri: string; ton: number; dvt: string }[]; het: number; choNhap: number };
};

export type TemBatch = {
  id: string;
  file_name: string | null;
  row_count: number;
  label_count: number;
  created_by_name: string | null;
  created_at: string;
};

// 25/11/2026: total = tem thật ở kho (không tính tem cũ đã thay / đang chờ chuyển tồn sang tem mới) = trongKho + chuaNhap + het;
// banGhi = mọi tem trên hệ thống; trongKho không tính tem cũ chờ chuyển (cuCho).
export type TemStats = {
  total: number;
  chuaNhap: number;
  trongKho: number;
  het: number;
  daThay?: number;
  choNhan?: number;
  banGhi?: number;
  temMoi?: number;
  temCuCon?: number;
  cuCho?: number;
  // Đếm theo mã SAP (28/11/2026; bản máy chủ cũ không có): maBanGhi = mọi mã có tem; maTong = trong kho + chưa nhập + đã xuất hết.
  maBanGhi?: number;
  maTrongKho?: number;
  maChuaNhap?: number;
  maHet?: number;
  maTong?: number;
};
// Lọc danh sách Tồn kho: trạng thái tem + "chờ nhận tồn từ tem cũ" / "đã thay" (21/11/2026).
export type TemLoc = TemStatus | "CHO_NHAN" | "DA_THAY" | "CU_CHO" | "THAT" | "MA_TONG" | "MA_TON" | "MA_CHUA" | "MA_HET";

// Danh mục vị trí kho (kệ chính). total = số tem ghi ở đây; trongKho = tem còn hàng; choNhap = tem in rồi chưa nhập.
// soTang / soO = số đã khai (null = chưa khai); tangMax / oMax = hàng nút chọn tầng / ô hiện từ 1 tới số này (số đã khai
// hoặc số lớn nhất đang ghi trên tem của kệ).
export type ViTri = {
  id: string;
  viTri: string;
  soTang: number | null;
  soO: number | null;
  tangMax: number;
  oMax: number;
  total: number;
  trongKho: number;
  choNhap: number;
  createdByName: string;
  createdAt: string;
};

// 1 dòng trang Tồn kho trên điện thoại: gộp các tem cùng mã trên tem (+ cùng ĐVT).
export type TonKhoItem = { labelCode: string; tenVatTu: string; dvt: string; ton: number; temCount: number; temCon: number; choNhap: number; viTris: string[] };
// Mã trong danh mục tồn kho chưa vào kệ (chưa có vị trí, chưa có tem nằm trong kệ) — gộp theo mã.
export type ChuaVaoKeItem = { ma: string; ten: string; dvt: string; soLuong: number | null; soLo: number; nccMa: string; nccTen: string; mau: string; ngayNhap: string; temChuaCat: number };
export type ChuaVaoKePage = { data: ChuaVaoKeItem[]; total: number; more: boolean; nhoms: { nhom: string; n: number }[] };

export type KiemKePhien = {
  id: string;
  viTri: string;
  status: "OPEN" | "DONE";
  expectedCount: number;
  foundCount: number;
  missingCount: number;
  extraCount: number;
  empName: string;
  createdAt: string;
  finishedAt: string | null;
  // 28/11/2026: phiên đang mở bị đóng khi nạp tồn SAP 27.11, chưa quét tem nào (không phải kết quả kiểm kê).
  dongNap?: boolean;
};

export type ScannedTem = Partial<Tem> & { id: string; scannedAt: string; inExpected: boolean };
export type KiemKeDetail = KiemKePhien & { scanned: ScannedTem[]; missing: Tem[] };

export type ImportRow = {
  rowNo: number;
  sapCode: string;
  maHang: string;
  code: string;
  labelDate: string; // YYYY-MM-DD hoặc "" (= ngày in)
  copies: number;
  tenVatTu: string;
  soLuong: number | null;
  dvt: string;
  viTri: string;
  nhaCungCap: string;
  soPo: string;
  ghiChu: string;
  extra: Record<string, string>;
  nccMa?: string;
  mau?: string;
  nguonKey?: string;
  ghiChuVt?: string;
};

// 1 dòng danh mục vật tư để in tem. nguon TONKHO: 1 dòng file tồn kho TemTonKho (26/10/2026 — danh mục chỉ còn file
// này): đủ số lượng, NCU, màu, ngày nhập, vị trí. VTM / MB52: danh mục cũ (file VTM có ngày ở MŨ&TC / tồn SAP MB52).
export type VatTu = {
  khoa: string;
  nguon: "TONKHO" | "VTM" | "MB52" | "TAY"; // TAY: mã dán tay ở "Dán dữ liệu" (tab Phiếu nhập, 31/10/2026)
  ma: string;
  ten: string;
  dvt: string;
  nccMa: string;
  nccTen: string;
  mau: string;
  ngayNhap: string;
  soLuong: number | null;
  viTri: string;
  ghiChuVt: string;
  nhom: string;
  daIn: number;
};
export type DanhMucFile = { id: string; loai: "TONKHO" | "MB52" | "VTM" | "SO"; fileName: string; soDong: number; soMoi: number; createdByName: string; createdAt: string };
export type DanhMucStatus = {
  tonKho: { dong: number; ma: number; ke: number; viTri: number; ngay: number };
  mb52: number;
  vtm: number;
  vtmMa: number;
  ncc: number;
  nho: number;
  files: DanhMucFile[];
};
// 1 dòng file TemTonKho gửi lên: mã, tên, nhóm, ĐVT, số lượng, mã NCU, tên NCU, màu, ngày nhập (yyyy-mm-dd), vị trí.
// Cột 11 (27/10/2026): Ghi chú vị trí — không bắt buộc. Cột 12, 13 (28/10/2026): mã NCU, tên NCU trang web điền cho dòng file
// trống NCU (theo mã đã biết / đoán theo tên) — máy chủ chỉ ghi vào cột NCU, không tính vào id dòng.
export type TonKhoUploadRow = [string, string, string, string, number | null, string, string, string, string, string, string, string?, string?];

// Vị trí kèm ghi chú vị trí: "K12 – cuối kệ".
export const viTriText = (viTri: string, ghiChuVt?: string) => (viTri && ghiChuVt ? `${viTri} – ${ghiChuVt}` : viTri || ghiChuVt || "");

// Kệ chính của vị trí ghi trên tem (giống máy chủ): "K7 T3 Ô1" → "K7", "K5, K6" → "K5"; tên khác giữ nguyên.
export const keChinh = (viTri: string) => {
  const s = (viTri || "").trim().replace(/\s+/g, " ");
  const m = s.match(/^(.+?)(?:, .*| [TÔ]\d.*)$/);
  return m ? m[1] : s;
};
// Tem ghi viTri có nằm trong kệ ke không (kể cả tầng / ô của kệ).
export const thuocKe = (viTri: string | null | undefined, ke: string | null | undefined) => {
  const s = (viTri || "").trim().replace(/\s+/g, " ");
  return !!ke && (s === ke || (s.startsWith(ke) && /^(?: [TÔ]\d|, )/.test(s.slice(ke.length))));
};
// Kệ + tầng + ô → chỗ để ghi trên tem ("K7 T3 Ô1"); tầng / ô không chọn thì bỏ. Tách ngược: tachViTri (giống máy chủ).
export const ghepViTri = (ke: string, tang: number | null, o: number | null) => [ke, tang ? `T${tang}` : "", o ? `Ô${o}` : ""].filter(Boolean).join(" ");
export function tachViTri(viTri: string | null | undefined): { ke: string; tang: number | null; o: number | null } {
  const ke = keChinh(viTri || "");
  const rest = (viTri || "").trim().replace(/\s+/g, " ").slice(ke.length).split(", ")[0];
  const t = rest.match(/ T(\d+)/);
  const o = rest.match(/ Ô(\d+)/);
  return { ke, tang: t ? Number(t[1]) : null, o: o ? Number(o[1]) : null };
}
// "5 tầng, mỗi tầng 6 ô" (số đã khai) / "Chưa khai tầng, ô — đang ghi tới T5, Ô6" (theo tem).
export function keCauTruc(v: ViTri) {
  if (v.soTang || v.soO) return [v.soTang && `${v.soTang} tầng`, v.soO && `mỗi tầng ${v.soO} ô`].filter(Boolean).join(", ");
  const dung = [v.tangMax && `T${v.tangMax}`, v.oMax && `Ô${v.oMax}`].filter(Boolean).join(", ");
  return `Chưa khai tầng, ô${dung ? `, tem đang ghi tới ${dung}` : ""}`;
}

// Chỗ để mới khi cất / chuyển / kiểm kê tem vào kệ `ke` với tầng / ô đã chọn — giống khoChoMoi ở máy chủ: tem từ kệ khác
// → đúng chỗ đã chọn; tem đang trong kệ này giữ phần không chọn (đổi tầng mà không chọn ô thì bỏ ô cũ); null = đã ở đó.
export function choMoi(cur: string | null | undefined, ke: string, tang: number | null, o: number | null): string | null {
  if (!cur || !thuocKe(cur, ke)) return ghepViTri(ke, tang, o);
  const c = tachViTri(cur);
  const t = tang ?? c.tang;
  const oo = o ?? (t === c.tang ? c.o : null);
  return t === c.tang && oo === c.o ? null : ghepViTri(ke, t, oo);
}
export type Ncc = { khoa: string; ma: string; ten: string; tenDayDu?: string; phuTrach?: string; nhom?: string };
export type VtmUploadRow = { ma: string; nccMa: string; nccTen: string; moTa: string; mau: string; pantone: string; dvt: string; ngayNhap: string };
// NCU + màu theo mã, lấy từ MỌI dòng VTM (kể cả dòng ghi OK / CTT) — điền sẵn khi in mã không có ngày nhập.
export type VtmInfoRow = { ma: string; nccMa: string; nccTen: string; moTa: string; mau: string; pantone: string; dvt: string };
// Bộ lọc danh mục ở tab In tem.
// tang / o (11/11/2026): lọc tầng / ô trong kệ đang chọn — "1".."99", "0" = chưa ghi tầng / ô.
export type VatTuFilter = { q?: string; thang?: string; nhom?: string; ke?: string; tang?: string; o?: string; nccMa?: string; nccTen?: string; tt?: "" | "ngay" | "nccmau" | "thieu"; daIn?: "" | "chua" | "roi"; sort?: VatTuSort };
// Sắp xếp danh mục (27/10/2026): mới nhập, ngày nhập cũ nhất, mã SAP, vị trí kệ.
export type VatTuSort = "moi" | "cu" | "ma" | "ke";

// Kết quả quét nhiều tem 1 lần (điện thoại): tem bỏ qua kèm lý do.
export type Skipped = { temId: string; reason: string };

// Quyền trên app điện thoại (26/10/2026) — chỉ app điện thoại phân quyền; web máy tính không.
// "phieu" (30/10/2026): lập / duyệt phiếu xuất trên web (bộ phận Quản trị vật tư).
// "duyet" (4/11/2026): duyệt yêu cầu xuất (link /duyet-xuat, mục Duyệt yêu cầu xuất).
export type KhoQuyen = "nhap" | "xuat" | "chuyen" | "kiemke" | "ke" | "phieu" | "duyet";
export const KHO_QUYEN: KhoQuyen[] = ["nhap", "xuat", "chuyen", "kiemke", "ke", "phieu", "duyet"];
export const KHO_QUYEN_TEN: Record<KhoQuyen, string> = {
  nhap: "Nhập kho",
  xuat: "Xuất kho",
  chuyen: "Cất vào kệ, chuyển vị trí",
  kiemke: "Kiểm kê",
  ke: "Thêm, đổi tên, xoá kệ",
  phieu: "Lập / duyệt phiếu xuất",
  duyet: "Duyệt yêu cầu xuất",
};
export type MobileUser = { empCode: string; name: string; department: string; quyen: KhoQuyen[]; admin: boolean };
export type QuyenRow = {
  empCode: string;
  ten: string;
  phongBan: string;
  chucVu: string;
  quyen: KhoQuyen[];
  pinMacDinh: boolean;
  khoaDen: string | null;
  updatedByName: string;
  updatedAt: string;
};
export type ThongBao = { id: string; loai: string; tieuDe: string; noiDung: string; link: string; daDoc: boolean; createdAt: string };

// Lỗi API mang theo mã HTTP — app điện thoại dựa vào 401 (phải đăng nhập lại bằng PIN) / 403 (chưa được cấp quyền).
export class KhoApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
async function readJson(res: Response) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new KhoApiError(json.error || `Lỗi máy chủ (HTTP ${res.status})`, res.status);
  return json;
}
// App điện thoại gọi setKhoMobileClient() lúc mở: mọi lời gọi API kèm header X-Kho-App: mobile → máy chủ chỉ nhận phiên
// cấp sau khi nhập PIN và kiểm tra quyền từng chức năng. Link kho riêng /kho-vat-tu gọi setKhoWebClient(): header
// X-Kho-App: web → máy chủ chỉ nhận phiên "chỉ kho" của link đó. Web máy tính thường không gửi header này (không phân quyền).
let clientApp: "" | "mobile" | "web" | "chung-tu" | "duyet-xuat" = "";
export function setKhoMobileClient() {
  clientApp = "mobile";
}
export function setKhoWebClient() {
  clientApp = "web";
}
// Link /chung-tu (31/10/2026): header X-Kho-App: chung-tu → máy chủ chỉ nhận phiên kho_ct_token, chỉ mở mục chứng từ.
export function setKhoChungTuClient() {
  clientApp = "chung-tu";
}
// Link /duyet-xuat (4/11/2026): header X-Kho-App: duyet-xuat → máy chủ chỉ nhận phiên kho_dx_token, chỉ mở mục duyệt.
export function setKhoDuyetXuatClient() {
  clientApp = "duyet-xuat";
}
const kfetch = (url: string, init: RequestInit = {}) =>
  fetch(url, clientApp ? { ...init, headers: { ...(init.headers as Record<string, string> | undefined), "X-Kho-App": clientApp } } : init);
const postJson = (url: string, body: unknown, method = "POST") =>
  kfetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export async function fetchTem(id: string): Promise<TemDetail> {
  return (await readJson(await kfetch(`/api/kho/tem/${encodeURIComponent(id)}`, { cache: "no-store" }))).data;
}

export async function lookupTem(code: string): Promise<Tem[]> {
  return (await readJson(await kfetch(`/api/kho/lookup?code=${encodeURIComponent(code)}`, { cache: "no-store" }))).data;
}

export async function fetchTems(params: { q?: string; status?: string; viTri?: string; batchId?: string; labelCode?: string; ids?: string; limit?: number }): Promise<{ data: Tem[]; stats: TemStats }> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== "" && qs.set(k, String(v)));
  const json = await readJson(await kfetch(`/api/kho/tem?${qs}`, { cache: "no-store" }));
  return { data: json.data, stats: json.stats };
}

// Tem đã có của các dòng danh mục (khoá "T:…") — tab In tem in đúng tem đó thay vì tạo tem mới (tối đa 3.000 dòng).
export async function fetchTemTheoNguon(keys: string[]): Promise<Tem[]> {
  return (await readJson(await postJson("/api/kho/tem/theo-nguon", { keys }))).data;
}

export async function importBatch(fileName: string, rows: ImportRow[]): Promise<{ batch: TemBatch; tems: Tem[] }> {
  return (await readJson(await postJson("/api/kho/batches", { fileName, rows }))).data;
}

export async function fetchBatches(): Promise<TemBatch[]> {
  return (await readJson(await kfetch("/api/kho/batches", { cache: "no-store" }))).data;
}

export async function fetchBatch(id: string): Promise<{ batch: TemBatch; tems: Tem[] }> {
  return (await readJson(await kfetch(`/api/kho/batches/${encodeURIComponent(id)}`, { cache: "no-store" }))).data;
}

export async function moveTem(id: string, kind: "nhap" | "xuat", soLuong: number, ghiChu: string): Promise<Tem> {
  return (await readJson(await postJson(`/api/kho/tem/${encodeURIComponent(id)}/${kind}`, { soLuong, ghiChu }))).data;
}

// Xuất kho theo phiếu (30/10/2026): phiếu đã duyệt + nơi nhận; máy chủ trả cảnh báo + trạng thái phiếu sau lượt xuất.
// 4/11/2026: không gửi phiếu = xuất ngay không theo phiếu, nơi nhận không bắt buộc (có thì phải thuộc danh mục).
export type XuatDich = { phieuXuatId?: string; noiNhan?: string };
export type PhieuSauXuat = { id: string; maPhieu: string; trangThai: PhieuTrangThai } | null;
export async function xuatTem(id: string, soLuong: number, ghiChu: string, dich: XuatDich = {}): Promise<{ tem: Tem; canhBao: string; phieu: PhieuSauXuat }> {
  const json = await readJson(await postJson(`/api/kho/tem/${encodeURIComponent(id)}/xuat`, { soLuong, ghiChu, ...dich }));
  return { tem: json.data, canhBao: json.canhBao || "", phieu: json.phieu || null };
}

export async function fetchGiaoDich(params: {
  loai?: string;
  from?: string;
  to?: string;
  q?: string;
  mine?: string;
  so?: string;
  phieu?: string;
  maPhieu?: string;
  khongPhieu?: string;
  noiNhan?: string;
  canhBao?: string;
  limit?: string;
}): Promise<GiaoDich[]> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v && qs.set(k, v));
  return (await readJson(await kfetch(`/api/kho/giao-dich?${qs}`, { cache: "no-store" }))).data;
}

export async function fetchViTri(): Promise<ViTri[]> {
  return (await readJson(await kfetch("/api/kho/vi-tri", { cache: "no-store" }))).data;
}

export async function fetchViTriOne(id: string): Promise<ViTri> {
  return (await readJson(await kfetch(`/api/kho/vi-tri/${encodeURIComponent(id)}`, { cache: "no-store" }))).data;
}

// 1 kệ + tem đang nằm trên kệ (trừ tem đã hết) + dòng tồn kho của kệ — không cần đăng nhập (quét QR kệ bằng camera thường
// / Zalo, 29/10/2026).
export async function fetchKeXem(id: string): Promise<{ ke: ViTri; tems: Tem[]; tonKho: KeTonKho[] }> {
  const d = (await readJson(await kfetch(`/api/kho/vi-tri/${encodeURIComponent(id)}/xem`, { cache: "no-store" }))).data;
  return { ...d, tonKho: d.tonKho || [] };
}

// Dòng danh mục tồn kho (file tồn kho / file kiểm kê kệ) đang ghi ở 1 kệ (12/11/2026).
export type KeTonKho = { id: string; ma: string; ten: string; dvt: string; soLuong: number | null; viTri: string; mau: string; nccTen: string };
export async function fetchKeTonKho(id: string): Promise<KeTonKho[]> {
  return (await readJson(await kfetch(`/api/kho/vi-tri/${encodeURIComponent(id)}/ton-kho`, { cache: "no-store" }))).data;
}

export async function createViTri(ten: string, soTang: number | null = null, soO: number | null = null): Promise<ViTri> {
  return (await readJson(await postJson("/api/kho/vi-tri", { ten, soTang, soO }))).data;
}

export async function renameViTri(id: string, ten: string): Promise<ViTri> {
  return (await updateViTri(id, { ten })).data;
}

// Đổi tên và / hoặc số tầng / số ô đã khai (null = bỏ khai). canhBao: bớt số mà còn tem ghi ở tầng / ô lớn hơn.
export async function updateViTri(id: string, p: { ten?: string; soTang?: number | null; soO?: number | null }): Promise<{ data: ViTri; canhBao: string }> {
  const json = await readJson(await postJson(`/api/kho/vi-tri/${encodeURIComponent(id)}`, p, "PATCH"));
  return { data: json.data, canhBao: json.canhBao || "" };
}

// ---- Phòng 3D (17/11/2026) ----
// viTri = chỗ đặt kệ trong phòng (mét; r = số lần xoay 90°), null = chưa xếp (web tự xếp). dem: "K10 T2 Ô2" / "K16" → số tem
// còn hàng + số dòng danh mục tồn kho đang ghi ở đó.
export type Ke3D = {
  id: string; ten: string; key: string; tang: number; o: number; tem: number; viTri: { x: number; z: number; r: number; an?: boolean } | null;
};
// Đồ vật tự thêm trong phòng (20/11/2026): loai = loại đồ (bàn, ghế, người, cửa, vách…), x / z mét, r = góc xoay (radian), dai = chiều dài
// (bàn, vách, kệ, cửa, bảng), chu = chữ trên bảng.
export type DoVat3D = { id: string; loai: string; x: number; z: number; r: number; dai?: number; sau?: number; chu?: string; cuaT?: number; cuaS?: number }; // sau = chiều sâu (phòng); cuaT / cuaS = cửa phòng: vách (0 sau, 1 trước, 2 trái, 3 phải, -1 không cửa) / vị trí dọc vách (m, giữa = 0)
// Tường phòng dời ra / vào so với khung tự tính theo kệ (mét, dương = ra ngoài).
// keSan = dãy kệ sắt kem dựng sẵn đã thành đồ vật (đã lưu ít nhất 1 lần), không dựng lại mặc định.
export type Tuong3D = {
  trai: number; phai: number; sau: number; truoc: number;
  lvTrai?: number; lvPhai?: number; lvSau?: number; coLV?: boolean; // phòng làm việc phía trước kho (coLV false = tắt)
  cuaX?: number; cuaRong?: number; // cửa chính trên tường trước: dời (m) / rộng (m)
  cuaLV?: boolean; // false = bỏ cửa kính từ kho sang phòng làm việc
  keSan?: boolean; vpSan?: boolean; lvSan?: boolean; // đồ dựng sẵn (dãy kệ sắt kem / góc văn phòng / phòng làm việc) đã lưu thành đồ vật
  vachSan?: boolean; // 2 vạch vàng lối đi chính dựng sẵn đã lưu thành đồ vật (lineVang)
};
export type SoDo3D = { ke: Ke3D[]; dem: Record<string, { tem: number; dong: number }>; suaDuoc: boolean; doVat?: DoVat3D[]; tuong?: Tuong3D | null };
export type Tim3D = { nguon: "tem" | "ton-kho"; ma: string; ten: string; dvt: string; sl: number | null; soTem: number; viTri: string; ke: string; tang: number | null; o: number | null };
export async function fetchSoDo3D(): Promise<SoDo3D> {
  return (await readJson(await kfetch("/api/kho/so-do-3d", { cache: "no-store" }))).data;
}
export async function timMa3D(q: string): Promise<Tim3D[]> {
  return (await readJson(await kfetch(`/api/kho/so-do-3d/tim?q=${encodeURIComponent(q)}`, { cache: "no-store" }))).data;
}
export async function luuSoDo3D(soDo: Record<string, { x: number; z: number; r: number; an?: boolean }>): Promise<void> {
  await readJson(await postJson("/api/kho/so-do-3d", { soDo }, "PUT"));
}
export async function luuDoVat3D(doVat: DoVat3D[], tuong?: Tuong3D): Promise<void> {
  await readJson(await postJson("/api/kho/so-do-3d/do-vat", { doVat, ...(tuong ? { tuong } : {}) }, "PUT"));
}
// Link xem Phòng 3D không cần đăng nhập (18/11/2026): /phong-3d?k=<mã 24 ký tự>. Gọi thẳng fetch (không phiên kho).
export async function fetchSoDo3DXem(ma: string): Promise<SoDo3D> {
  return (await readJson(await fetch(`/api/kho/phong-3d-xem/${encodeURIComponent(ma)}`, { cache: "no-store" }))).data;
}
export async function timMa3DXem(ma: string, q: string): Promise<Tim3D[]> {
  return (await readJson(await fetch(`/api/kho/phong-3d-xem/${encodeURIComponent(ma)}/tim?q=${encodeURIComponent(q)}`, { cache: "no-store" }))).data;
}
export type Link3D = { ma: string; by: string; at: string | null } | null;
// Nhóm quản trị: xem / tạo (đổi) / tắt link xem.
export async function link3D(hanhDong: "xem" | "tao" | "tat"): Promise<Link3D> {
  const method = hanhDong === "tao" ? "POST" : hanhDong === "tat" ? "DELETE" : "GET";
  return (await readJson(await kfetch("/api/kho/so-do-3d/link", { method, cache: "no-store" }))).data;
}

export async function deleteViTri(id: string): Promise<void> {
  await readJson(await kfetch(`/api/kho/vi-tri/${encodeURIComponent(id)}`, { method: "DELETE" }));
}

// Chuyển 1 tem sang vị trí khác (theo mã vị trí, hoặc theo tên — tên mới thì tự thêm vào danh mục) + tầng / ô đã chọn.
// Không đổi tồn.
export type ChoDich = { viTriId?: string; viTri?: string; tang?: number | null; o?: number | null; ghiChu?: string; phienId?: string };
export async function chuyenTem(id: string, p: ChoDich): Promise<{ tem: Tem; from: string; to: string }> {
  return (await readJson(await postJson(`/api/kho/tem/${encodeURIComponent(id)}/chuyen`, p))).data;
}

export async function fetchTonKho(params: { q?: string; trangThai?: "trong-kho" | "cho-nhap" | "tat-ca" }): Promise<TonKhoItem[]> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v && qs.set(k, v));
  return (await readJson(await kfetch(`/api/kho/ton-kho?${qs}`, { cache: "no-store" }))).data;
}

export async function fetchChuaVaoKe(params: { q?: string; nhom?: string; limit?: number; offset?: number }): Promise<ChuaVaoKePage> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== "" && qs.set(k, String(v)));
  const json = await readJson(await kfetch(`/api/kho/chua-vao-ke?${qs}`, { cache: "no-store" }));
  return { data: json.data, total: json.total, more: json.more, nhoms: json.nhoms || [] };
}

export async function fetchKiemKeList(): Promise<KiemKePhien[]> {
  return (await readJson(await kfetch("/api/kho/kiem-ke", { cache: "no-store" }))).data;
}

// Tổng tem ở tab Kiểm kê (27/11/2026): tem đang còn hàng (đã nhập, tồn > 0), theo kệ → tầng/ô + phiên kiểm kê gần nhất phủ vị trí đó.
export type KiemKeGanNhat = KiemKePhien & { daQuet: number };
export type TongTemViTri = { viTri: string; soTem: number; soMa: number; kiemKe: KiemKeGanNhat | null };
export type TongTemKe = { ke: string; soTem: number; soMa: number; kiemKe: KiemKeGanNhat | null; viTris: TongTemViTri[] };
export type TongTemKiemKe = {
  tong: number;
  coViTri: number;
  chuaViTri: number;
  soMaChuaViTri: number;
  // Đếm theo mã SAP (28/11/2026; bản máy chủ cũ không có). chiSapMa = mã chỉ có tồn SAP, chưa có tem thật.
  tongMa?: number;
  coViTriMa?: number;
  chuaViTriMa?: number;
  chiSapMa?: number;
  kes: TongTemKe[];
  nhieuViTri: { soTem: number; soMa: number; viTris: TongTemViTri[] } | null;
  luc: string;
};
export type TemKiemKeXuat = {
  tem: string;
  ma: string;
  ten: string;
  ton: number;
  dvt: string;
  viTri: string;
  ke: string;
  nguon: string;
  viTriTonKho: string;
  nguoiNhap: string;
  lucNhap: string | null;
};
export async function fetchTongTemKiemKe(): Promise<TongTemKiemKe> {
  return (await readJson(await kfetch("/api/kho/kiem-ke/tong-tem", { cache: "no-store" }))).data;
}
export async function fetchTemKiemKeXuat(loai: "co" | "chua"): Promise<TemKiemKeXuat[]> {
  return (await readJson(await kfetch(`/api/kho/kiem-ke/tong-tem/tem?loai=${loai}`, { cache: "no-store" }))).data;
}

export async function fetchKiemKe(id: string): Promise<KiemKeDetail> {
  return (await readJson(await kfetch(`/api/kho/kiem-ke/${encodeURIComponent(id)}`, { cache: "no-store" }))).data;
}

export async function startKiemKe(viTri: string): Promise<KiemKeDetail> {
  return (await readJson(await postJson("/api/kho/kiem-ke", { viTri }))).data;
}

// tang / o: tầng / ô đang đếm — tem thuộc kệ đang kiểm được ghi lại chỗ theo đó (không chọn = giữ nguyên).
export async function scanKiemKe(phienId: string, temId: string, tang: number | null = null, o: number | null = null): Promise<{ tem: Tem; inExpected: boolean; duplicate: boolean }> {
  return (await readJson(await postJson(`/api/kho/kiem-ke/${encodeURIComponent(phienId)}/scan`, { temId, tang, o }))).data;
}

export async function finishKiemKe(phienId: string): Promise<KiemKeDetail> {
  return (await readJson(await postJson(`/api/kho/kiem-ke/${encodeURIComponent(phienId)}/finish`, {}))).data;
}

// ---- Quét nhiều tem 1 lần ----
// dich: bắt buộc khi xuất (phiếu đã duyệt + nơi nhận). canhBao: mã tem → cảnh báo của lượt đó.
export async function moveTemsNhieu(
  kind: "nhap" | "xuat",
  items: { temId: string; soLuong: number }[],
  ghiChu: string,
  dich?: XuatDich
): Promise<{ done: Tem[]; skipped: Skipped[]; canhBao?: Record<string, string>; phieu?: PhieuSauXuat }> {
  return (await readJson(await postJson(`/api/kho/tem/nhieu/${kind}`, { items, ghiChu, ...(dich || {}) }))).data;
}

export async function chuyenTemsNhieu(temIds: string[], p: ChoDich): Promise<{ to: string; moved: { tem: Tem; from: string }[]; skipped: Skipped[] }> {
  return (await readJson(await postJson("/api/kho/tem/nhieu/chuyen", { temIds, ...p }))).data;
}

export async function scanKiemKeNhieu(
  phienId: string,
  temIds: string[],
  tang: number | null = null,
  o: number | null = null
): Promise<{ results: { temId: string; tem?: Tem; inExpected?: boolean; duplicate?: boolean; notFound?: boolean }[]; detail: KiemKeDetail }> {
  return (await readJson(await postJson(`/api/kho/kiem-ke/${encodeURIComponent(phienId)}/scan-nhieu`, { temIds, tang, o }))).data;
}

// ---- Danh mục vật tư (file tồn kho TemTonKho; MB52 + VTM là danh mục cũ) ----
export async function fetchDanhMuc(): Promise<DanhMucStatus> {
  return (await readJson(await kfetch("/api/kho/danh-muc", { cache: "no-store" }))).data;
}

export async function uploadTonKho(
  fileName: string,
  rows: TonKhoUploadRow[]
): Promise<{ soDong: number; soMa: number; soMoi: number; soNcc: number; soKe: number; soKeMoi: number; nhieuViTri?: string[] }> {
  return (await readJson(await postJson("/api/kho/danh-muc/ton-kho", { fileName, rows }))).data;
}

export async function uploadMb52(fileName: string, rows: [string, string, string, string][]): Promise<{ soMa: number }> {
  return (await readJson(await postJson("/api/kho/danh-muc/mb52", { fileName, rows }))).data;
}

export async function uploadVtm(
  fileName: string,
  rows: VtmUploadRow[],
  ncc: { ma: string; ten: string }[],
  info: VtmInfoRow[]
): Promise<{ soDong: number; soMoi: number; soNcc: number; soInfo: number }> {
  return (await readJson(await postJson("/api/kho/danh-muc/vtm", { fileName, rows, ncc, info }))).data;
}

export async function fetchNcc(): Promise<Ncc[]> {
  return (await readJson(await kfetch("/api/kho/ncc", { cache: "no-store" }))).data;
}

// Mã đã có NCU: [mã, tên vật tư, nhóm hàng, tên NCU, mã NCU] — để điền / đoán NCU cho dòng trống khi tải file (khoDoanNcu).
export type NcuBiet = [string, string, string, string, string];
export async function fetchNcuBiet(): Promise<NcuBiet[]> {
  return (await readJson(await kfetch("/api/kho/ncu/biet", { cache: "no-store" }))).data;
}

export type VatTuPage = {
  data: VatTu[];
  total: number;
  more: boolean;
  thangs: { thang: string; n: number }[];
  nhoms: { nhom: string; n: number }[];
  kes: { ke: string; n: number }[]; // ke "-" = dòng tồn kho chưa có vị trí
};
export async function searchVatTu(params: VatTuFilter & { limit?: number; offset?: number }): Promise<VatTuPage> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== "" && qs.set(k, String(v)));
  const json = await readJson(await kfetch(`/api/kho/vat-tu?${qs}`, { cache: "no-store" }));
  return { data: json.data, total: json.total, more: json.more, thangs: json.thangs, nhoms: json.nhoms || [], kes: json.kes || [] };
}

// Lựa chọn của 6 ô lọc danh mục (27/10/2026): mỗi ô đếm theo 5 ô kia đang chọn (không tính ô tìm kiếm); lựa chọn 0 dòng
// không có trong danh sách. nccs.value = "m:<mã NCU>" | "t:<tên NCU chưa có mã>" — đúng giá trị ô Nhà cung ứng gửi lên.
export type VatTuLoc = {
  kes: { ke: string; n: number }[];
  nhoms: { nhom: string; n: number }[];
  thangs: { thang: string; n: number }[];
  nccs: { value: string; ten: string; ma: string; n: number }[];
  tt: { ngay: number; nccmau: number; thieu: number };
  daIn: { roi: number; chua: number };
  // Tầng / ô trong kệ đang lọc (rỗng khi chưa chọn kệ); so 0 = chưa ghi tầng / ô.
  tangs?: { so: number; n: number }[];
  os?: { so: number; n: number }[];
  // Tem theo 6 ô lọc (kệ theo vị trí hiện tại của tem) — 3 ô thống kê tab In tem.
  tem: { total: number; trongKho: number; chuaNhap: number; maTong?: number; maTrongKho?: number; maChuaNhap?: number };
};
export async function fetchVatTuLoc(params: Omit<VatTuFilter, "q" | "sort">): Promise<VatTuLoc> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== "" && qs.set(k, String(v)));
  return (await readJson(await kfetch(`/api/kho/vat-tu/loc?${qs}`, { cache: "no-store" }))).data;
}

// Nhóm vật tư theo đầu mã (file "ma vat tu" của kho, 5/11/2026 — máy chủ khoNhomVt cùng quy tắc): P12SL / NL Da, P12SS / NS PU,
// P12ST / NT Mesh (P12ST3… = Sockbed), P12SN Component, P12SA Packing, P12XM Theo mùa MU, P12XN Theo mùa PLM; còn lại Khác.
export type NhomVt = "DA" | "PU" | "MESH" | "SOCKBED" | "COMPONENT" | "PACKING" | "MUA_MU" | "MUA_PLM" | "KHAC";
export const NHOM_VT: { id: NhomVt; ten: string }[] = [
  { id: "DA", ten: "Da" },
  { id: "PU", ten: "PU" },
  { id: "MESH", ten: "Mesh" },
  { id: "SOCKBED", ten: "Sockbed" },
  { id: "COMPONENT", ten: "Component" },
  { id: "PACKING", ten: "Packing" },
  { id: "MUA_MU", ten: "Theo mùa MU" },
  { id: "MUA_PLM", ten: "Theo mùa PLM" },
  { id: "KHAC", ten: "Khác" },
];
export function nhomVatTu(ma: string): NhomVt {
  const m = (ma || "").toUpperCase();
  if (!m.startsWith("P12")) return "KHAC";
  const x = m.slice(3, 5);
  if (x === "SL" || x === "NL") return "DA";
  if (x === "SS" || x === "NS") return "PU";
  if (x === "ST" && m[5] === "3") return "SOCKBED";
  if (x === "ST" || x === "NT") return "MESH";
  return ({ SN: "COMPONENT", SA: "PACKING", XM: "MUA_MU", XN: "MUA_PLM" } as Record<string, NhomVt>)[x] || "KHAC";
}
export const tenNhomVt = (id: string) => NHOM_VT.find((n) => n.id === id)?.ten || id;

export async function fetchMobileMe(): Promise<MobileUser> {
  return (await readJson(await kfetch("/api/kho/mobile/me", { cache: "no-store" }))).user;
}

// Đăng nhập app điện thoại bằng MSNV + mã PIN kho: gửi thẳng lên máy chủ kho (kiểm tra MSNV trong bảng tài khoản + đúng PIN +
// có quyền) rồi nhận phiên kho. Không đi qua /api/auth/login — đăng nhập chung của trang kiểm tra mật khẩu thật, PIN không phải
// mật khẩu (4/11/2026, chuyển sang vpchuoiskechers).
export async function mobileLogin(empCode: string, pin: string): Promise<MobileUser> {
  const res = await fetch("/api/kho/mobile/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ empCode, pin }),
  });
  return (await readJson(res)).user;
}

// Đăng nhập chung (MSNV + mật khẩu) cho 2 link riêng. Tài khoản còn mật khẩu mặc định phải đổi ở trang đăng nhập chính trước.
async function dangNhapChung(empCode: string, password: string): Promise<string> {
  const loginRes = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empCode, password }) });
  const login = await loginRes.json().catch(() => ({}));
  if (!loginRes.ok || !login.success || !login.token) throw new Error(login.message || login.error || "Sai mã nhân viên hoặc mật khẩu");
  if (login.mustChangePwd) throw new Error("Tài khoản đang dùng mật khẩu mặc định. Vào trang đăng nhập chính (/login) đổi mật khẩu trước, rồi đăng nhập lại ở đây.");
  return login.token;
}

// ---- Link kho riêng /kho-vat-tu (28/10/2026): đăng nhập bằng tài khoản web chung rồi đổi sang phiên "chỉ kho" (cookie
// kho_web_token, nhớ tới khi Đăng xuất) — phiên này không mở được trang nào khác của web. ----
export type KhoWebUser = { empCode: string; name: string; department: string };
export async function fetchKhoWebMe(): Promise<KhoWebUser> {
  return (await readJson(await kfetch("/api/kho/web/me", { cache: "no-store" }))).user;
}
export async function khoWebLogin(empCode: string, password: string): Promise<KhoWebUser> {
  const token = await dangNhapChung(empCode, password);
  const res = await kfetch("/api/kho/web/session", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" });
  return (await readJson(res)).user;
}
export async function khoWebLogout(): Promise<void> {
  await kfetch("/api/kho/web/logout", { method: "POST" });
}
// Link /chung-tu: cùng cách đăng nhập (tài khoản web chung) nhưng đổi sang phiên riêng của link này.
export async function fetchKhoCtMe(): Promise<KhoWebUser> {
  return (await readJson(await kfetch("/api/kho/ct/me", { cache: "no-store" }))).user;
}
export async function khoCtLogin(empCode: string, password: string): Promise<KhoWebUser> {
  const token = await dangNhapChung(empCode, password);
  const res = await kfetch("/api/kho/ct/session", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" });
  return (await readJson(res)).user;
}
export async function khoCtLogout(): Promise<void> {
  await kfetch("/api/kho/ct/logout", { method: "POST" });
}
// Link /duyet-xuat (4/11/2026): cùng cách đăng nhập; máy chủ chỉ cấp phiên cho người có quyền Duyệt yêu cầu xuất.
export async function fetchKhoDxMe(): Promise<KhoWebUser> {
  return (await readJson(await kfetch("/api/kho/dx/me", { cache: "no-store" }))).user;
}
export async function khoDxLogin(empCode: string, password: string): Promise<KhoWebUser> {
  const token = await dangNhapChung(empCode, password);
  const res = await kfetch("/api/kho/dx/session", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" });
  return (await readJson(res)).user;
}
export async function khoDxLogout(): Promise<void> {
  await kfetch("/api/kho/dx/logout", { method: "POST" });
}

// ---- Phân quyền app điện thoại (⚙ Cài đặt trên web kho — nhóm quản trị) ----
// phieu: được lập / duyệt phiếu xuất (quyền "phieu" hoặc nhóm quản trị).
// nhap (31/10/2026): quyền Nhập kho hoặc nhóm quản trị — được đổi ngày in trên tem.
// duyet (4/11/2026): quyền Duyệt yêu cầu xuất hoặc nhóm quản trị — thấy mục Duyệt yêu cầu xuất.
// uuTien (3/12/2026): được xếp thứ tự ưu tiên + ngày xuất của yêu cầu chờ duyệt.
export async function fetchQuyenMe(): Promise<{ canManage: boolean; phieu?: boolean; nhap?: boolean; duyet?: boolean; uuTien?: boolean }> {
  return (await readJson(await kfetch("/api/kho/quyen/me", { cache: "no-store" }))).data;
}

// ---- Phiếu xuất theo SO (30/10/2026) ----
export type SoRow = { so: string; project: string; mauGiay: string; soDoi: number | null; etd: string | null; mua: string; loaiMau: string; nguon: string; soMa: number; dungMa: boolean };
export type SoVatTu = { ma: string; ten: string; dvt: string; dinhMuc: number; chiTiet: string };
export type NoiNhan = { id: string; ten: string };
// DANG_XUAT: đã duyệt và đã có lượt xuất (máy chủ suy ra).
// TRA_LAI (4/11/2026): yêu cầu xuất bị trả lại, chờ người tạo sửa.
export type PhieuTrangThai = "NHAP" | "DA_DUYET" | "DANG_XUAT" | "DA_XUAT_DU" | "DA_DONG" | "TRA_LAI" | "DA_GOP";
export const PHIEU_TT_TEN: Record<PhieuTrangThai, string> = {
  NHAP: "Nháp",
  DA_DUYET: "Đã duyệt",
  DANG_XUAT: "Đang xuất",
  DA_XUAT_DU: "Đã xuất đủ",
  DA_DONG: "Đã đóng",
  TRA_LAI: "Trả lại",
  DA_GOP: "Đã gộp",
};
// Yêu cầu xuất chưa duyệt gọi là "Chờ duyệt" (phiếu theo SO: "Nháp").
export const ttTenPhieu = (p: { loai?: string; trangThai: PhieuTrangThai }) => (p.loai === "YC" && p.trangThai === "NHAP" ? "Chờ duyệt" : PHIEU_TT_TEN[p.trangThai]);
// tonMa / mau / quyCach: có ở chi tiết phiếu (tổng tồn của mã, màu + quy cách theo tem mới nhất — in phiếu yêu cầu xuất).
export type PhieuDong = {
  ma: string;
  ten: string;
  dvt: string;
  dinhMuc: number;
  daXuat: number;
  conLai: number;
  ke?: { viTri: string; soTem: number; ton: number }[];
  ghiChu?: string;
  tonMa?: number;
  mau?: string;
  quyCach?: string;
  // 03/12/2026 (yêu cầu xuất): số yêu cầu chia theo ngày nhập (ngay "" = phần thiếu), ngayLuu = cách chia đã lưu (lúc duyệt / người
  // duyệt sửa) — false là máy chia theo tồn hiện tại; tonNgay = tồn còn lại của mã theo ngày nhập.
  ngay?: { ngay: string; sl: number; daXuat: number }[];
  ngayLuu?: boolean;
  tonNgay?: { ngay: string; ton: number }[];
};
export type PhieuXuat = {
  id: string;
  maPhieu: string;
  so: string;
  project: string;
  mauGiay: string;
  soDoi: number | null;
  etd: string | null;
  trangThai: PhieuTrangThai;
  ghiChu: string;
  soMa: number;
  soMaDu: number;
  createdByName: string;
  createdAt: string;
  duyetByName: string;
  duyetAt: string | null;
  dongByName: string;
  dongAt: string | null;
  coMa?: boolean;
  dong?: PhieuDong[];
  // Yêu cầu xuất (4/11/2026): loai YC — đầu phiếu như phiếu xuất kho SAP; Số XK SAP điền sau; trả lại kèm lý do.
  loai: "SO" | "YC";
  donViNhan: string;
  lyDo: string;
  xuatTaiKho: string;
  soXkSap: string;
  workCenter: string;
  fileName: string;
  createdByEmp: string;
  traLai: { lyDo: string; by: string; at: string | null } | null;
  suaSauDuyet?: { by: string; at: string } | null; // 25/11/2026: sửa dòng sau khi duyệt (cần in lại phiếu)
  // Đã được người duyệt gộp vào phiếu khác (trạng thái DA_GOP, 5/11/2026).
  gopVao: { id: string; maPhieu: string } | null;
  // 03/12/2026: thứ tự ưu tiên (1 = duyệt trước) + ngày xuất dự kiến YYYY-MM-DD của yêu cầu chờ duyệt.
  uuTien?: number | null;
  ngayXuat?: string | null;
  uuTienBy?: string;
  uuTienAt?: string | null;
};
// 1 dòng file TEMPLATE / dán tay của yêu cầu xuất (maGoc: mã trong file khi đã đổi sang mã thay thế).
export type YcChiTiet = {
  stt: number;
  ma: string;
  maGoc: string;
  sl: number;
  dvt: string;
  text: string;
  sn: string;
  mua: string;
  mauSo: string;
  project: string;
  color: string;
  nguoiDeNghi: string;
  grid: string;
};
export type PhieuChiTiet = PhieuXuat & {
  dong: PhieuDong[];
  ngoaiPhieu: { ma: string; ten: string; dvt: string; daXuat: number }[];
  lichSu: GiaoDich[];
  chiTiet: YcChiTiet[];
  // SO của phiếu đang nằm trong yêu cầu khác chưa đóng (5/11/2026).
  trungSo?: YcTrungSo[];
  // Phiếu do người duyệt gộp: các yêu cầu gốc.
  gopTu?: { id: string; maPhieu: string; createdByName: string }[];
  // File gốc (6/11/2026): file TEMPLATE của yêu cầu (phiếu gộp: file của các yêu cầu gốc).
  fileGoc?: FileGoc[];
};
// Nhóm yêu cầu chờ duyệt gộp được (cùng Project + cùng COLOR ở mọi dòng).
export type YcNhomGop = { key: string; project: string; mau: string; phieu: PhieuXuat[] };
export type YcTrungSo = { so: string; id: string; maPhieu: string };
// SO của yêu cầu xuất (5/11/2026): nhiều SO cùng Project nối bằng ", ".
export const soCuaPhieu = (p: { so: string }) => String(p.so || "").split(",").map((s) => s.trim()).filter(Boolean);
// Bộ phận theo mã SO (19/11/2026, theo biểu mẫu KD / CN): SKD…, PO…, NTA…, AKS…, RSH…, ODM… = Kinh doanh; SKC… (SK khác) = Công nghệ.
// Sửa vài lỗi gõ hay gặp (thiếu chữ S đầu "KCFW…", thừa "SO SKCF…", "P0" thay "PO"). Đúng ~99,7 % trên 2 biểu mẫu. "" = không nhận ra
// (VD "CHỜ", "SHOWROOM"). Cùng quy tắc với khoBoPhanSo (máy chủ).
export type BoPhan = "KD" | "CN";
export function boPhanSo(so: string | null | undefined): BoPhan | "" {
  const u = String(so || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^(SKD|SOSKD|KD)/.test(u)) return "KD";
  if (/^(SK|SOSK|SSK|KC|KS)/.test(u)) return "CN";
  if (/^(PO|P0|NTA|AKS|RSH|ODM)/.test(u)) return "KD";
  return "";
}
export const BO_PHAN_TEN: Record<BoPhan, string> = { KD: "Kinh doanh", CN: "Công nghệ" };
// Bộ phận của 1 phiếu (có thể nhiều SO).
export const boPhanPhieu = (p: { so: string }) => [...new Set(soCuaPhieu(p).map(boPhanSo).filter(Boolean))] as BoPhan[];
export type SoFileRow = { so: string; project: string; mauGiay: string; soDoi: number | null; etd: string; mua: string; loaiMau: string; ma: string; ten: string; dvt: string; dinhMuc: number; chiTiet: string };

export async function fetchSo(q = "", ma = ""): Promise<SoRow[]> {
  const qs = new URLSearchParams();
  if (q) qs.set("q", q);
  if (ma) qs.set("ma", ma);
  return (await readJson(await kfetch(`/api/kho/so?${qs}`, { cache: "no-store" }))).data;
}
export async function fetchSoChiTiet(so: string): Promise<SoRow & { vatTu: SoVatTu[] }> {
  return (await readJson(await kfetch(`/api/kho/so/${encodeURIComponent(so)}`, { cache: "no-store" }))).data;
}
export async function taiFileSo(fileName: string, rows: SoFileRow[]): Promise<{ soSo: number; soMoi: number; soMa: number; soDongDoc: number; boQua: number }> {
  return (await readJson(await postJson("/api/kho/so/tai-file", { fileName, rows }))).data;
}
export async function fetchNoiNhan(): Promise<NoiNhan[]> {
  return (await readJson(await kfetch("/api/kho/noi-nhan", { cache: "no-store" }))).data;
}
export async function themNoiNhan(ten: string): Promise<NoiNhan> {
  return (await readJson(await postJson("/api/kho/noi-nhan", { ten }))).data;
}
export async function suaNoiNhan(id: string, ten: string): Promise<NoiNhan> {
  return (await readJson(await postJson(`/api/kho/noi-nhan/${encodeURIComponent(id)}`, { ten }, "PATCH"))).data;
}
export async function xoaNoiNhan(id: string): Promise<void> {
  await readJson(await kfetch(`/api/kho/noi-nhan/${encodeURIComponent(id)}`, { method: "DELETE" }));
}
// mo: chỉ phiếu đang xuất được (đã duyệt) kèm dòng — màn chọn phiếu trên app; ma: phiếu có mã này xếp trước.
export async function fetchPhieuXuat(p: { trangThai?: string; q?: string; mo?: boolean; ma?: string; loai?: "SO" | "YC" } = {}): Promise<PhieuXuat[]> {
  const qs = new URLSearchParams();
  if (p.trangThai) qs.set("trangThai", p.trangThai);
  if (p.loai) qs.set("loai", p.loai);
  if (p.q) qs.set("q", p.q);
  if (p.mo) qs.set("mo", "1");
  if (p.ma) qs.set("ma", p.ma);
  return (await readJson(await kfetch(`/api/kho/phieu-xuat?${qs}`, { cache: "no-store" }))).data;
}
export async function fetchPhieuChiTiet(id: string): Promise<PhieuChiTiet> {
  return (await readJson(await kfetch(`/api/kho/phieu-xuat/${encodeURIComponent(id)}`, { cache: "no-store" }))).data;
}
export async function taoPhieuXuat(so: string, ghiChu = ""): Promise<PhieuChiTiet> {
  return (await readJson(await postJson("/api/kho/phieu-xuat", { so, ghiChu }))).data;
}
export async function suaPhieuXuat(id: string, p: { dong?: { ma: string; dinhMuc: number }[]; ghiChu?: string }): Promise<PhieuChiTiet> {
  return (await readJson(await postJson(`/api/kho/phieu-xuat/${encodeURIComponent(id)}`, p, "PATCH"))).data;
}
// Yêu cầu xuất (6/11/2026): người duyệt gửi kèm đơn vị nhận + lý do (bắt buộc), work center, ghi chú.
export async function duyetPhieuXuat(id: string, dau: Partial<YcDau> & { soXkSap?: string } = {}): Promise<PhieuChiTiet> {
  return (await readJson(await postJson(`/api/kho/phieu-xuat/${encodeURIComponent(id)}/duyet`, dau))).data;
}
export async function dongPhieuXuat(id: string): Promise<PhieuChiTiet> {
  return (await readJson(await postJson(`/api/kho/phieu-xuat/${encodeURIComponent(id)}/dong`, {}))).data;
}
export async function xoaPhieuXuat(id: string): Promise<void> {
  await readJson(await kfetch(`/api/kho/phieu-xuat/${encodeURIComponent(id)}`, { method: "DELETE" }));
}

// ---- Yêu cầu xuất (4/11/2026): tải file TEMPLATE / dán dữ liệu → duyệt → in phiếu có QR → app xuất mỗi mã 1 ô ----
// 1 dòng gửi lên (maThayThe: cột MÃ THAY THẾ của file — mã SAP khác thì xuất bằng mã đó; "KhôngSD" máy chủ báo lỗi).
export type YcDongGui = {
  ma: string;
  sl: number;
  dvt: string;
  text?: string;
  sn?: string;
  mua?: string;
  mauSo?: string;
  project?: string;
  color?: string;
  nguoiDeNghi?: string;
  maThayThe?: string;
  grid?: string;
};
export type YcDau = { donViNhan: string; lyDo: string; workCenter?: string; ghiChu?: string; fileName?: string };
export async function taoYeuCauXuat(dau: YcDau, dong: YcDongGui[]): Promise<PhieuChiTiet> {
  return (await readJson(await postJson("/api/kho/yeu-cau-xuat", { ...dau, dong }))).data;
}
// 02/12/2026: 1 lần tải tạo nhiều yêu cầu (mỗi Project 1 yêu cầu) — máy chủ kiểm hết các phiếu rồi mới ghi.
export async function taoYeuCauXuatNhieu(dau: YcDau, phieu: YcDongGui[][]): Promise<PhieuChiTiet[]> {
  return (await readJson(await postJson("/api/kho/yeu-cau-xuat", { ...dau, phieu: phieu.map((dong) => ({ dong })) }))).data;
}
// Project / màu của SO tra trong Tiến độ VTM + danh sách SO của kho (SO không tra được thì không có trong kết quả).
export async function traProjectSo(so: string[]): Promise<Record<string, { project: string; color: string }>> {
  // Hết 15 giây coi như tra lỗi (màn tạo yêu cầu báo, vẫn tách theo SO gốc) — không khoá nút Gửi mãi khi mạng treo.
  const tra = postJson("/api/kho/yeu-cau-xuat/project-so", { so }).then(readJson);
  const het = new Promise<never>((_, loi) => setTimeout(() => loi(new Error("Tra Project quá lâu")), 15000));
  return (await Promise.race([tra, het])).data || {};
}
export async function fetchTrungSo(so: string[]): Promise<YcTrungSo[]> {
  return (await readJson(await postJson("/api/kho/yeu-cau-xuat/trung-so", { so }))).data;
}
// Gộp yêu cầu (5/11/2026, người duyệt): nhóm gợi ý, gộp các yêu cầu đã tick, tách lại phiếu gộp chưa duyệt.
export async function fetchGoiYGop(): Promise<YcNhomGop[]> {
  return (await readJson(await kfetch("/api/kho/yeu-cau-xuat/goi-y-gop", { cache: "no-store" }))).data;
}
// 03/12/2026: lưu thứ tự ưu tiên (đầu danh sách = duyệt trước) + ngày xuất ("" = chưa chọn).
export async function luuUuTien(thuTu: { id: string; ngayXuat: string }[]): Promise<{ daLuu: number; boQua: number }> {
  return (await readJson(await postJson("/api/kho/yeu-cau-xuat/uu-tien", { thuTu }))).data;
}
export async function gopYeuCau(ids: string[]): Promise<PhieuChiTiet> {
  return (await readJson(await postJson("/api/kho/yeu-cau-xuat/gop", { ids }))).data;
}
// Báo cáo (5/11/2026). Kỳ tu / den: ngày VN YYYY-MM-DD; nhoms: lọc nhóm vật tư (rỗng = mọi nhóm). Tiền (gia, tien…) máy chủ chỉ gửi
// cho nhóm quản trị (xemGia) — giá đồng / ĐVT theo file MB52, mã chưa có trong MB52 lấy đơn giá chứng từ × tỷ giá.
export type BcXntDong = {
  ma: string;
  dvt: string;
  ten: string;
  soTem: number;
  tonDau: number;
  nhap: number;
  xuat: number;
  tonCuoi: number;
  luotNhap: number;
  luotXuat: number;
  gia?: number | null;
  // Giá trị nhập / xuất trong kỳ (đồng, nhóm quản trị): lượt app × đơn giá + thành tiền trên chứng từ SAP.
  gtNhap?: number;
  gtXuat?: number;
  // 25/11/2026: điều chỉnh thay tem (tem cũ đưa về 0 khi in lại tem theo kiểm kê + phần tem mới quét bù lại) — không tính Nhập.
  dieuChinh?: number;
  gtDieuChinh?: number;
};
// Khoảng ngày nhập xuất SAP đã nạp (chỉ cộng vào số nhập / xuất của báo cáo, không đổi tồn); null = chưa nạp file nào.
export type BcSap = { tu: string; den: string; dong: number } | null;
export type BcSoTinhTrang = "DA_XUAT_DU" | "DU_TON" | "THIEU" | "CHO_MUA";
export type BcSoDong = {
  so: string;
  ma: string;
  ten: string;
  dvt: string;
  can: number;
  daXuat: number;
  conCan: number;
  ton: number;
  dangNhap: number;
  soSoDung: number;
  tinhTrang: BcSoTinhTrang;
  thieu: number;
  gia?: number | null;
  tienThieu?: number;
};
export type BcSo = {
  so: string;
  project: string;
  etd: string | null;
  mua: string;
  loaiMau: string;
  phieu: string[];
  soMa: number;
  daXuatDu: number;
  duTon: number;
  thieu: number;
  choMua: number;
  tinhTrang: BcSoTinhTrang;
  tienThieu?: number;
  thieuChuaGia?: number;
};
// Tồn kho theo năm: 6 tháng gần nhất, phần còn lại năm nay, 2 năm trước (+ cũ hơn nếu có). den null = khoảng trống.
export type BcTheoNam = { id: string; nhan: string; tu: string | null; den: string | null; tem: number; tien?: number };
export type BcTien = {
  tonDau: number;
  nhap: number;
  xuat: number;
  tonCuoi: number;
  dieuChinh?: number; // 25/11/2026: giá trị điều chỉnh thay tem trong kỳ (đồng)
  choNhap: number;
  ycChoDuyet: number;
  thieuSo: number;
  tonTren12: number;
  temChuaGia: number;
  tyGia: number | null;
  giaNgay: string | null;
};
export type BcPareto = {
  theo: "tien" | "tem";
  tong: number;
  soMa: number;
  lop: Record<"A" | "B" | "C", { ma: number; gt: number }>;
  top: { ma: string; ten: string; gt: number; lk: number }[];
};
export type BcTongQuan = {
  tu: string;
  den: string;
  xemGia: boolean;
  o: {
    maCoTon: number;
    temTrongKho: number;
    temChuaNhap: number;
    temHet: number;
    maTrongKho?: number; // 25/11/2026: đếm theo mã SAP (1 mã tính 1)
    maChuaNhap?: number;
    maHet?: number;
    maCoViTri?: number; // 28/11/2026: mã đang tồn có ≥ 1 tem ghi vị trí kệ
    luotNhap: number;
    luotXuat: number;
    ycChoDuyet: number;
    phieuDangXuat: number;
    phieuChuaXuat: number;
    soThieu: number;
    soChoMua: number;
    soTong: number;
    // Số tem đang tồn vào kho trước 12 tháng (21/11/2026; bản máy chủ cũ không có).
    temTren12?: number;
  };
  tien: BcTien | null;
  // Pareto ABC (21/11/2026): theo giá trị tồn (nhóm quản trị) hoặc số tem đang tồn.
  pareto?: BcPareto;
  sap: BcSap;
  theoNgay: { ngay: string; nhap: number; xuat: number }[];
  theoKe: { ke: string; n: number }[];
  theoNam: BcTheoNam[];
  topXuat: { ma: string; ten: string; luot: number }[];
  // true = kỳ không có lượt xuất nào, topXuat là 10 mã nhiều tem đang tồn nhất (0 lượt).
  topXuatDuPhong: boolean;
  soTheoTinhTrang: Record<BcSoTinhTrang, number>;
};
const kyQs = (tu: string, den: string, them: Record<string, string> = {}) => new URLSearchParams({ tu, den, ...them }).toString();
const nhomQs = (nhoms: string[]): Record<string, string> => (nhoms.length ? { nhom: nhoms.join(",") } : {});
export async function fetchBcXnt(tu: string, den: string, nhoms: string[] = []): Promise<{ tu: string; den: string; xemGia: boolean; sap: BcSap; dong: BcXntDong[] }> {
  return (await readJson(await kfetch(`/api/kho/bao-cao/xnt?${kyQs(tu, den, nhomQs(nhoms))}`, { cache: "no-store" }))).data;
}
export async function fetchBcLichSu(ma: string, tu: string, den: string): Promise<GiaoDich[]> {
  return (await readJson(await kfetch(`/api/kho/bao-cao/xnt/lich-su?${kyQs(tu, den, { ma })}`, { cache: "no-store" }))).data;
}
export async function fetchBcSo(nhoms: string[] = []): Promise<{ xemGia: boolean; so: BcSo[]; dong: BcSoDong[] }> {
  const qs = new URLSearchParams(nhomQs(nhoms)).toString();
  return (await readJson(await kfetch(`/api/kho/bao-cao/so${qs ? `?${qs}` : ""}`, { cache: "no-store" }))).data;
}
export async function fetchBcTongQuan(tu: string, den: string, nhoms: string[] = []): Promise<BcTongQuan> {
  return (await readJson(await kfetch(`/api/kho/bao-cao/tong-quan?${kyQs(tu, den, nhomQs(nhoms))}`, { cache: "no-store" }))).data;
}
// Chỉ lượt nhập / xuất theo ngày (biểu đồ trang Xuất nhập tồn).
export async function fetchBcTheoNgay(tu: string, den: string, nhoms: string[] = []): Promise<BcTongQuan["theoNgay"]> {
  return (await readJson(await kfetch(`/api/kho/bao-cao/tong-quan?${kyQs(tu, den, { ...nhomQs(nhoms), chi: "ngay" })}`, { cache: "no-store" }))).data.theoNgay;
}
// Tỷ giá USD → đồng (nhóm quản trị, Cài đặt) + thông tin bảng giá MB52 đã nạp.
export type TyGia = { tyGia: number | null; nguoiSua: string; luc: string | null; giaNgay: string | null; soMa: number; soMaCoGia: number };
export async function fetchTyGia(): Promise<TyGia> {
  return (await readJson(await kfetch("/api/kho/cai-dat/ty-gia", { cache: "no-store" }))).data;
}
export async function luuTyGia(tyGia: number | null): Promise<TyGia> {
  return (await readJson(await postJson("/api/kho/cai-dat/ty-gia", { tyGia }, "PUT"))).data;
}
// Thông báo Zalo nhóm kho (5/11/2026, nhóm quản trị): bot, nhóm nhận tin, nhóm bot đã thấy, 20 tin gần nhất.
// 9/11/2026: nhóm kiểm kê riêng (nhomKk, loai "kk") + tin NHAC_DUYET / TOM_TAT / IN_LAI / KIEM_KE.
export type ZaloNhomLoai = "kho" | "kk";
export type ZaloTin = { id: string; loai: "XUAT_THIEU" | "NHAP_THIEU" | "NHAC_DUYET" | "TOM_TAT" | "IN_LAI" | "KIEM_KE" | "THU" | string; noiDung: string; ok: boolean; loi: string; luc: string };
export type ZaloNhom = { id: string; ten: string; tinCuoi: string; nguoi: string; luc: string };
export type ZaloCaiDat = {
  coToken: boolean;
  bot?: { ten?: string; loi?: string } | null;
  nhom: { id: string; ten: string } | null;
  nhomKk: { id: string; ten: string } | null;
  nhoms: ZaloNhom[];
  tin: ZaloTin[];
  thay?: number;
  // Hỏi bot khi tag (13/11/2026): đang bật webhook chưa, web có Workers AI không, 10 câu hỏi gần nhất.
  hoi?: { bat: boolean; coAi: boolean; gan: ZaloHoi[]; hook?: ZaloHook[] };
  // getWebhookInfo (chỉ khi đang bật, chỉ GET /zalo): Zalo đang đẩy tin về đâu.
  webhook?: string | null;
  quaHook?: boolean;
  canhBao?: string;
};
// Nhật ký mọi lần Zalo gọi webhook (14/11/2026): hợp lệ (đúng mã bí mật) không, tóm tắt tin, bot xử lý ra sao.
export type ZaloHook = { id: number; hopLe: boolean; tomTat: string; ketQua: string; luc: string };
export type ZaloHoi = { id: string; nguoi: string; cauHoi: string; lenh: string; ai: boolean; traLoi: string; loi: string; luc: string };
export async function batHoiZalo(bat: boolean): Promise<ZaloCaiDat> {
  return (await readJson(await postJson("/api/kho/zalo/hoi", { bat }))).data;
}
export async function fetchZalo(): Promise<ZaloCaiDat> {
  return (await readJson(await kfetch("/api/kho/zalo", { cache: "no-store" }))).data;
}
export async function luuNhomZalo(nhomId: string | null, nhomTen = "", loai: ZaloNhomLoai = "kho"): Promise<ZaloCaiDat> {
  return (await readJson(await postJson("/api/kho/zalo", { nhomId, nhomTen, loai }, "PUT"))).data;
}
export async function timNhomZalo(): Promise<ZaloCaiDat> {
  return (await readJson(await postJson("/api/kho/zalo/tim-nhom", {}))).data;
}
export async function guiThuZalo(loai: ZaloNhomLoai = "kho"): Promise<ZaloCaiDat> {
  return (await readJson(await postJson("/api/kho/zalo/gui-thu", { loai }))).data;
}
// Theo dõi xuất (5/11/2026): yêu cầu đã duyệt + từng mã yêu cầu / đã xuất / lần xuất gần nhất.
export type TheoDoiDong = PhieuDong & { lanCuoi: { by: string; at: string; soLan: number } | null };
export type TheoDoiPhieu = Omit<PhieuXuat, "dong"> & { dong: TheoDoiDong[] };
export async function fetchTheoDoiXuat(): Promise<TheoDoiPhieu[]> {
  return (await readJson(await kfetch("/api/kho/phieu-xuat/theo-doi", { cache: "no-store" }))).data;
}
// Excel chi tiết theo mẫu TEMPLATE (01/12/2026): từng dòng file gốc của phiếu (ma = mã thực xuất, maGoc = mã trong file khi có
// mã thay thế) + cột đầu dòng đọc từ file gốc.
export type TheoDoiCt = {
  stt: number;
  ma: string;
  maGoc: string;
  sl: number;
  dvt: string;
  grid: string;
  text: string;
  sn: string;
  mua: string;
  mauSo: string;
  project: string;
  color: string;
  nguoiDeNghi: string;
  baseDate: string;
  plant: string;
  gl: string;
  costCenter: string;
  workCenter: string;
  pvsx: string;
};
export async function fetchTheoDoiChiTiet(ids: string[]): Promise<Record<string, TheoDoiCt[]>> {
  return (await readJson(await postJson("/api/kho/phieu-xuat/theo-doi/chi-tiet", { ids }))).data;
}
export async function tachPhieuGop(id: string): Promise<{ id: string; tachRa: { id: string; maPhieu: string }[] }> {
  return (await readJson(await postJson(`/api/kho/phieu-xuat/${encodeURIComponent(id)}/tach`, {}))).data;
}
// Sửa đầu phiếu / thay cả danh sách dòng (người tạo khi chưa duyệt — đang trả lại thì lưu là gửi lại; người duyệt khi chờ duyệt).
export async function suaYeuCauXuat(id: string, p: Partial<YcDau> & { dong?: YcDongGui[] }): Promise<PhieuChiTiet> {
  return (await readJson(await postJson(`/api/kho/phieu-xuat/${encodeURIComponent(id)}`, p, "PATCH"))).data;
}
export async function traLaiYeuCau(id: string, lyDo: string): Promise<PhieuChiTiet> {
  return (await readJson(await postJson(`/api/kho/phieu-xuat/${encodeURIComponent(id)}/tra-lai`, { lyDo }))).data;
}
export async function datSoXkSap(id: string, soXkSap: string): Promise<PhieuChiTiet> {
  return (await readJson(await postJson(`/api/kho/phieu-xuat/${encodeURIComponent(id)}/sap`, { soXkSap }))).data;
}
export async function fetchGoiYYeuCau(): Promise<{ donViNhan: string[]; lyDo: string[] }> {
  return (await readJson(await kfetch("/api/kho/yeu-cau-xuat/goi-y", { cache: "no-store" }))).data;
}
// Tem còn tồn của từng mã trên phiếu, nhập cũ trước (app tự trừ tem khi gõ 1 số cho cả mã).
export type TemTon = { id: string; ton: number; dvt: string; viTri: string; nhapAt: string; dauKy?: boolean; ngayNhap?: string };
// 03/12/2026: người duyệt sửa cách chia 1 mã theo ngày nhập (tổng = số yêu cầu; ngay "" = thiếu).
export async function luuChiaNgay(id: string, ma: string, ngay: { ngay: string; sl: number }[]): Promise<PhieuChiTiet> {
  return (await readJson(await postJson(`/api/kho/phieu-xuat/${encodeURIComponent(id)}/ngay`, { ma, ngay }))).data;
}
export async function fetchTemTheoMa(phieuId: string): Promise<Record<string, TemTon[]>> {
  return (await readJson(await kfetch(`/api/kho/phieu-xuat/${encodeURIComponent(phieuId)}/tem-ma`, { cache: "no-store" }))).data;
}

// ---- Phiếu nhập theo chứng từ NCU (31/10/2026) ----
// CHO_IN (31/10/2026): chứng từ tải ở mục "Tải chứng từ", chưa in tem dòng nào.
export type PhieuNhapTrangThai = "CHO_IN" | "CHO_NHAP" | "DANG_NHAP" | "DA_NHAP_DU";
export const PN_TT_TEN: Record<PhieuNhapTrangThai, string> = { CHO_IN: "Chờ in tem", CHO_NHAP: "Chờ nhập kho", DANG_NHAP: "Đang nhập", DA_NHAP_DU: "Đã nhập đủ" };
export type PhieuNhap = {
  id: string;
  maPhieu: string;
  nguon: "FILE" | "DAN"; // DAN: dán dữ liệu (số chứng từ có thể trống)
  soChungTu: string;
  ngayChungTu: string | null;
  // Ngày in trên tem (31/10/2026): mặc định = ngày chứng từ, đổi riêng được ở mục Phiếu nhập (invoice giữ ngày).
  ngayTem: string | null;
  nccMa: string;
  nccTen: string;
  fileName: string;
  sheet: string;
  ghiChu: string;
  createdByName: string;
  createdAt: string;
  trangThai: PhieuNhapTrangThai;
  soDong: number;
  soTem: number;
  soTemNhap: number;
  soDongLech: number;
  soDongChuaIn: number;
  soTemInLai: number;
  soTemChuaIn: number;
};
// lech: thực nhập − chứng từ, chỉ có khi mọi tem của dòng đã nhập. Giá chỉ có khi xemGia (nhóm quản trị).
// thieu (31/10/2026): SL trên file − thực nhập tới lúc này (âm = dư), null khi dòng chưa in tem / không có số trên file.
export type PhieuNhapDong = {
  thuTu: number;
  dongExcel: number | null;
  po: string;
  ma: string;
  ten: string;
  tenCt: string;
  mau: string;
  slGoc: number | null;
  dvtGoc: string;
  sl: number | null;
  dvt: string;
  kho: string;
  lot: string;
  soCay: number | null;
  quiCach: string;
  color: string;
  codeColor: string;
  nccMa: string; // dán tay: NCU từng dòng (theo danh mục / NCU chung)
  nccTen: string;
  size: string; // 7/11/2026: cột Size của chứng từ
  soTem: number;
  soTemDuKien: number;
  soTemNhap: number;
  thucNhap: number;
  lech: number | null;
  thieu: number | null;
  soTemInLai: number;
  soTemChuaIn: number;
  inBy: string;
  inAt: string | null;
  // 19/11/2026: chất lượng (đánh giá NCU) — null = Đạt (mặc định).
  chatLuong?: { khongDat: boolean; ghiChu: string; by: string; at: string | null } | null;
  nhanThieu: NhanThieu | null;
  donGia?: number | null;
  thanhTien?: number | null;
  tienTe?: string;
};
// Xác nhận nhận thiếu (9/11/2026): số thực nhận theo đơn vị trên file, ghi chú, người + lúc xác nhận.
export type NhanThieu = { sl: number; ghiChu: string; by: string; at: string | null };
// lichSu (31/10/2026): các lần sửa chứng từ, mới nhất trước — noiDung nhiều dòng (mỗi thay đổi 1 dòng).
export type PhieuNhapSua = { ten: string; luc: string; noiDung: string; soTemInLai: number };
// coTheNhanThieu (9/11/2026): người tải chứng từ / nhóm quản trị — được bấm Xác nhận nhận thiếu.
// duKienVe (26/11/2026): ETA trong file VTM của các mã trên chứng từ (tu–den, soMa/tongMa mã tìm được; ds: từng mã, SO, ETA mới nhất,
// ETA đầu tiên, file đã ghi OK). null = phiếu dán tay / không mã nào có ETA.
export type PnDuKienVe = { tu: string; den: string; soMa: number; tongMa: number; ds: { ma: string; so: string; eta: string; etaDau: string; ok: boolean }[] };
export type PhieuNhapChiTiet = PhieuNhap & {
  dong: PhieuNhapDong[];
  tems: Tem[];
  xemGia: boolean;
  lichSu: PhieuNhapSua[];
  fileGoc?: FileGoc | null;
  coTheNhanThieu?: boolean;
  duKienVe?: PnDuKienVe | null;
};

// ---- File gốc (6/11/2026): file chứng từ / file TEMPLATE yêu cầu xuất lưu trên máy chủ ngay sau khi tạo phiếu — mở lại được,
// và máy chủ vẽ ảnh từ bảng đã đọc (bang) để gửi kèm tin nhóm Zalo khi thiếu. trang: ảnh trang PDF (chứng từ PDF). ----
export type FileGoc = { id: string; ten: string; kichThuoc: number; by: string; at: string; maPhieu?: string };
export type FileGocBang = { sheet: string; aoa: string[][]; header: number; gia?: number[]; cot?: { ma?: number; text?: number; maThayThe?: number }; ngayVn?: boolean };
export async function luuFileGoc(loai: "CT" | "YC", phieuIds: string[], file: File, bang: FileGocBang | null, trang?: Blob | null): Promise<{ id: string; ten: string }> {
  const fd = new FormData();
  fd.append("loai", loai);
  fd.append("phieuIds", JSON.stringify(phieuIds));
  fd.append("file", file, file.name);
  if (bang) fd.append("bang", JSON.stringify(bang));
  if (trang) fd.append("trang", trang, "trang.png");
  return (await readJson(await kfetch("/api/kho/file", { method: "POST", body: fd }))).data;
}
// Mở / tải lại file gốc (tải về máy với đúng tên file).
export async function taiFileGoc(f: { id: string; ten: string }): Promise<void> {
  const res = await kfetch(`/api/kho/file/${f.id}`, { cache: "no-store" });
  if (!res.ok) await readJson(res);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = f.ten;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
// Sửa chứng từ đã tải (31/10/2026): đầu chứng từ + toàn bộ dòng (dòng cũ có thuTu, dòng mới không; dòng cũ không gửi = xoá).
export type PhieuNhapSuaGui = {
  soChungTu: string;
  ngayChungTu: string;
  nccMa: string;
  nccTen: string;
  ghiChu: string;
  dong: {
    thuTu: number | null;
    po: string;
    ma: string;
    ten: string;
    mau: string;
    slGoc: number | null;
    dvtGoc: string;
    sl: number;
    dvt: string;
    kho: string;
    lot: string;
    soCay: number | null;
    soTem: number;
    donGia?: number | null;
    thanhTien?: number | null;
    tienTe?: string;
  }[];
};
// Dòng kho đã báo thiếu, nay đủ sau khi sửa chứng từ / xác nhận nhận thiếu → máy chủ tự nhập đúng số đã báo (13/11/2026).
export type TuNhapBaoThieu = { thuTu: number; ma: string; so: number; dv: string; nguoi: string };
export const tuNhapText = (ds: TuNhapBaoThieu[]) =>
  ds.length
    ? ` Đã tự nhập kho ${ds.length} dòng theo số kho đã báo thiếu: ${ds
        .slice(0, 3)
        .map((x) => `${x.ma} ${fmtQty(x.so)} ${x.dv} (${x.nguoi})`)
        .join("; ")}${ds.length > 3 ? "; …" : ""}, kho không cần nhập lại.`
    : "";
export async function suaPhieuNhap(
  id: string,
  body: PhieuNhapSuaGui
): Promise<{ phieu: PhieuNhapChiTiet; inLai: number; khongDoi: boolean; tuNhap: TuNhapBaoThieu[] }> {
  const json = await readJson(await postJson(`/api/kho/phieu-nhap/${encodeURIComponent(id)}`, body, "PUT"));
  return { phieu: json.data, inLai: Number(json.inLai || 0), khongDoi: !!json.khongDoi, tuNhap: Array.isArray(json.tuNhap) ? json.tuNhap : [] };
}
// Xác nhận nhận thiếu 1 dòng (sl: số thực nhận theo đơn vị trên file, ghiChu bắt buộc) hoặc huỷ xác nhận (huy).
export async function nhanThieuDong(
  id: string,
  body: { thuTu: number; sl?: number; ghiChu?: string; huy?: boolean }
): Promise<{ phieu: PhieuNhapChiTiet; tuNhap: TuNhapBaoThieu[] }> {
  const json = await readJson(await postJson(`/api/kho/phieu-nhap/${encodeURIComponent(id)}/nhan-thieu`, body));
  return { phieu: json.data, tuNhap: Array.isArray(json.tuNhap) ? json.tuNhap : [] };
}
// Chất lượng 1 dòng chứng từ (19/11/2026): khongDat + ghiChu (lý do) hoặc khongDat = false để về Đạt.
export async function chatLuongDong(id: string, body: { thuTu: number; khongDat: boolean; ghiChu?: string }): Promise<PhieuNhapChiTiet> {
  return (await readJson(await postJson(`/api/kho/phieu-nhap/${encodeURIComponent(id)}/chat-luong`, body))).data;
}

// ---- Đánh giá nhà cung ứng (19/11/2026) ----
export type DgNcc = {
  khoa: string;
  ma: string;
  ten: string;
  soChungTu: number;
  han: { dung: number; tre: number; quaHan: number; cho: number; okChuaNhap: number; treTb: number; doiEta: number; tyLe: number | null };
  soLuong: { du: number; thieu: number; cho: number; tyLe: number | null };
  chatLuong: { dat: number; khongDat: number; tyLe: number | null };
  diem: number | null;
};
export type DgEta = {
  khoa: string;
  so: string;
  ma: string;
  moTa: string;
  mau: string;
  sl: number | null;
  dvt: string;
  etaDau: string;
  etaCuoi: string;
  soLanDoi: number;
  nccTen: string;
  treNgay: number;
};
export type DgTre = DgEta & { ve: string | null; loai: "tre" | "quaHan" };
export type DgDuKien = DgEta & { nhom: "homNay" | "tuan" | "quaHan" };
type DgDong = { khoa: string; pid: string; maPhieu: string; soChungTu: string; ngay: string | null; thuTu: number; ma: string; ten: string; dvt: string };
export type DgThieu = DgDong & {
  sl: number | null;
  thuc: number;
  nhanThieu: { sl: number; ghiChu: string } | null;
  baoThieu: { thieu: number; dv: string; ghiChu: string } | null;
};
export type DgCl = DgDong & { ghiChu: string; nguoi: string; luc: string | null };
export type DanhGiaNcc = { tu: string | null; homNay: string; ncc: DgNcc[]; tre: DgTre[]; thieu: DgThieu[]; chatLuong: DgCl[]; duKien: DgDuKien[] };
export async function fetchDanhGiaNcc(ngay: number, bp: BoPhan | "" = ""): Promise<DanhGiaNcc> {
  return (await readJson(await kfetch(`/api/kho/danh-gia-ncc?ngay=${ngay}${bp ? `&bp=${bp}` : ""}`, { cache: "no-store" }))).data;
}

// Đổi ngày in trên tem cả phiếu (31/10/2026) — tem khác ngày được đánh dấu cần in lại.
export async function doiNgayTemPhieu(id: string, ngay: string): Promise<{ phieu: PhieuNhapChiTiet; inLai: number; khongDoi: boolean }> {
  const json = await readJson(await postJson(`/api/kho/phieu-nhap/${encodeURIComponent(id)}/ngay-tem`, { ngay }));
  return { phieu: json.data, inLai: Number(json.inLai || 0), khongDoi: !!json.khongDoi };
}
// Đổi ngày in trên 1 tem rồi in lại ngay → tem sau khi đổi.
export async function doiNgayTem(id: string, ngay: string): Promise<Tem> {
  return (await readJson(await postJson(`/api/kho/tem/${encodeURIComponent(id)}/ngay`, { ngay }))).data;
}
// Web kho đã in lại tem đổi thông tin → bỏ đánh dấu cần in lại.
export async function daInLai(ids: string[]): Promise<void> {
  await readJson(await postJson("/api/kho/tem/da-in-lai", { ids }));
}
export type PhieuNhapGui = {
  nguon?: "DAN";
  // Mục "Tải chứng từ" (31/10/2026): chỉ lưu chứng từ, chưa in tem.
  chiLuu?: boolean;
  soChungTu: string;
  ngayChungTu: string;
  nccMa: string;
  nccTen: string;
  fileName: string;
  sheet: string;
  ghiChu: string;
  mau: { sig: string; map: unknown } | null;
  dong: {
    dongExcel: number | null;
    po: string;
    ma: string;
    ten: string;
    tenCt: string;
    mau: string;
    slGoc: number | null;
    dvtGoc: string;
    sl: number | null;
    dvt: string;
    kho: string;
    lot: string;
    soCay: number | null;
    soTem: number;
    donGia: number | null;
    thanhTien: number | null;
    tienTe: string;
    quiCach?: string;
    color?: string;
    codeColor?: string;
  }[];
};
export type PhieuNhapTrung = { id: string; maPhieu: string; createdByName: string; createdAt: string };
export type PhieuNhapGoiY = {
  // color / codeColor / quiCach / kho: theo mã đã dán tay trước đó (màu còn theo danh mục tồn kho).
  ma: Record<string, { ten: string; dvt: string; nccMa: string; nccTen: string; color: string; codeColor: string; quiCach: string; kho: string }>;
  ncc: { ma: string; ten: string; n: number }[];
  trung: PhieuNhapTrung | null;
};
// nguon (26/11/2026): "FILE" = chỉ chứng từ tải lên, "DAN" = chỉ phiếu dán tay; bỏ trống = cả hai. Máy chủ lấy 300 phiếu mới nhất.
export async function fetchPhieuNhap(q = "", nguon?: "FILE" | "DAN"): Promise<PhieuNhap[]> {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (nguon) p.set("nguon", nguon);
  return (await readJson(await kfetch(`/api/kho/phieu-nhap?${p}`, { cache: "no-store" }))).data;
}
export async function fetchPhieuNhapChiTiet(id: string): Promise<PhieuNhapChiTiet> {
  return (await readJson(await kfetch(`/api/kho/phieu-nhap/${encodeURIComponent(id)}`, { cache: "no-store" }))).data;
}
// nccMa / nccTen bỏ trống (undefined) = để máy chủ gợi ý NCU theo danh mục rồi kiểm tra trùng theo NCU đó.
// AI đề xuất ghép cột chứng từ (6/11/2026): gửi ~45 dòng đầu của sheet (chữ), nhận cách ghép + invoice / ngày / NCU đọc được.
export async function aiGhepCot(aoa: unknown[][]): Promise<{ map: NhapMapApi; soChungTu: string; ngay: string; nccTen: string }> {
  const rows = aoa.slice(0, 45).map((r) => (r || []).slice(0, 30).map((v) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 60)));
  return (await readJson(await postJson("/api/kho/phieu-nhap/ai-ghep", { aoa: rows }))).data;
}
export type NhapMapApi = { header: number; cols: Record<string, number> };
export async function goiYPhieuNhap(p: { mas: string[]; soChungTu: string; nccMa?: string; nccTen?: string }): Promise<PhieuNhapGoiY> {
  return (await readJson(await postJson("/api/kho/phieu-nhap/goi-y", p))).data;
}
export async function taoPhieuNhap(body: PhieuNhapGui): Promise<PhieuNhapChiTiet> {
  return (await readJson(await postJson("/api/kho/phieu-nhap", body))).data;
}
// In tem theo invoice (31/10/2026): các dòng đã chọn + số tem mỗi dòng → tem vừa tạo (để in) + phiếu sau khi in.
// soTem = tổng số cây của dòng (18/11/2026): dòng đã in → in lại tem cũ; lớn hơn số đang có → chỉ tạo + in các cây thêm.
// soMoi = số tem mới tạo; soDongInLai = số dòng chỉ in lại tem cũ.
export async function inTemPhieuNhap(
  id: string,
  dong: { thuTu: number; soTem: number }[]
): Promise<{ tems: Tem[]; soMoi: number; soDongInLai: number; phieu: PhieuNhapChiTiet }> {
  return (await readJson(await postJson(`/api/kho/phieu-nhap/${encodeURIComponent(id)}/in-tem`, { dong }))).data;
}
export async function xoaPhieuNhap(id: string): Promise<void> {
  await readJson(await kfetch(`/api/kho/phieu-nhap/${encodeURIComponent(id)}`, { method: "DELETE" }));
}
export async function fetchNhapMau(): Promise<{ sig: string; map: unknown; nccTen: string }[]> {
  return (await readJson(await kfetch("/api/kho/phieu-nhap/mau", { cache: "no-store" }))).data;
}

// File nhập / File chuẩn (31/10/2026): mỗi tem của phiếu nhập 1 dòng. soLuong = số đã nhập kho (daNhap) hoặc số điền sẵn khi
// quét (null = để trống, thủ kho nhập tay). sua = được sửa (người dán / tải + nhóm quản trị). toiThieu = phần đã xuất / kiểm
// kê bớt khỏi tem — số mới không được nhỏ hơn. Ngày dạng YYYY-MM-DD (giờ VN).
export type FileNhapDong = {
  id: string;
  stt: number;
  maPhieu: string;
  phieuId: string;
  ma: string;
  ten: string;
  color: string;
  codeColor: string;
  dvt: string;
  quiCach: string;
  soLuong: number | null;
  daNhap: boolean;
  toiThieu: number;
  ngayNhap: string;
  nguoi: string;
  thoiGian: string;
  sua: boolean;
  suaBy: string;
  suaAt: string | null;
  suaCu: number | null;
  suaMoi: number | null;
  nhapBy: string;
  nhapAt: string | null;
  // Theo dòng file (31/10/2026): dong = số thứ tự dòng trong phiếu; slFile = SL trên file; thucDong = tổng số đã nhập các tem
  // của dòng; thieu = slFile − thucDong (âm = dư); các cột của file chứng từ.
  dong: number;
  slFile: number | null;
  // Đơn vị của dòng file (slFile); số + đơn vị đúng như file nằm ở slGoc / dvtGoc khi dòng đã đổi yard → mét (2/11/2026).
  dvtFile: string;
  thucDong: number;
  soNhapDong: number;
  thieu: number | null;
  slGoc: number | null;
  dvtGoc: string;
  po: string;
  soChungTu: string;
  ngayChungTu: string | null;
  nccMa: string;
  nccTen: string;
  kho: string;
  lot: string;
  soCay: number | null;
  size: string;
};
export type FileNhapLoc = { q?: string; from?: string; to?: string; pn?: string; limit?: number };
export async function fetchFileNhap(loc: FileNhapLoc): Promise<{ data: FileNhapDong[]; phieu: { id: string; maPhieu: string }[]; gioiHan: number }> {
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(loc)) if (v !== undefined && v !== "") p[k] = String(v);
  return readJson(await kfetch(`/api/kho/file-nhap?${new URLSearchParams(p)}`, { cache: "no-store" }));
}
// thay: số màn hình thấy lúc mở — bên kia vừa đổi thì máy chủ không lưu tem đó, trả xungDot (ai đổi thành bao nhiêu).
export async function suaFileNhap(
  items: { id: string; soLuong: number | null; thay: { daNhap: boolean; soLuong: number | null } }[]
): Promise<{ daLuu: number; chuaLuu: string[]; xungDot: { id: string; msg: string }[] }> {
  const d = (await readJson(await postJson("/api/kho/file-nhap/sua", { items }))).data;
  return { ...d, xungDot: d.xungDot || [] };
}

// Khung nhập số trên app (31/10/2026): số điền sẵn từ đâu (sửa ở File nhập / lúc dán / trên chứng từ / lúc in tem), ai đã
// nhập kho bao nhiêu, số trên file của dòng phiếu (dòng 2 tem: so cả dòng).
export type NhapNguon = { loai: "FILE_NHAP" | "DAN" | "CHUNG_TU" | "IN_TEM"; ten: string; luc: string | null; soChungTu?: string };
// Tem mới thay tem tồn đầu kỳ (21/11/2026): cu = tem tồn đầu kỳ còn hàng của mã; moi = id các tem mới chưa nhập cùng mã.
export type ThayTemCu = { cu: { id: string; ton: number; dvt: string; viTri: string; ngay: string }[]; moi: string[] };
export type NhapInfo = {
  thayTemCu?: ThayTemCu | null;
  tem: Tem;
  nguon: NhapNguon | null;
  daNhap: { soLuong: number; ten: string; luc: string | null } | null;
  toiThieu: number;
  // slGoc / dvtGoc: số + đơn vị đúng như file (vd 100 YD), null khi dòng không đổi đơn vị.
  // soTemNhap: số tem của dòng đã nhập kho (tem cuối của dòng mà cả dòng thiếu so với file thì không cho lưu).
  dong: {
    maPhieu: string;
    soChungTu: string;
    sl: number | null;
    dvt: string;
    slGoc: number | null;
    dvtGoc: string;
    soTem: number;
    soTemNhap: number;
    thuc: number;
  } | null;
};
export async function fetchNhapInfo(id: string): Promise<NhapInfo> {
  return (await readJson(await kfetch(`/api/kho/tem/${encodeURIComponent(id)}/nhap-info`, { cache: "no-store" }))).data;
}
// Nhập / sửa số đã nhập 1 tem kèm số màn hình thấy (thay). Bên kia vừa đổi → { ok: false, info } (thông tin mới để hiện lại).
export async function nhapTemApp(
  id: string,
  // thayTemCu: id tem tồn đầu kỳ → tem này nhận tồn từ tem cũ; cayMoi: mã có tem tồn đầu kỳ nhưng đây là cây mới (21/11/2026).
  // tuDong (web Nhập số thực tế, 27/11/2026): mã còn tem tồn đầu kỳ thì máy chủ tự chọn thay tem cũ đủ số.
  p: { soLuong: number; ghiChu: string; thay: { soLuong: number | null; nhapTotal: number }; sua?: boolean; thayTemCu?: string; cayMoi?: boolean; tuDong?: boolean }
): Promise<{ ok: true; tem: Tem; sua: boolean; thay?: { cu: string; conLai: number } } | { ok: false; error: string; info: NhapInfo | null }> {
  const res = await postJson(`/api/kho/tem/${encodeURIComponent(id)}/nhap`, p);
  const json = await res.json().catch(() => ({}));
  if (res.ok && json.success) return { ok: true, tem: json.data, sua: !!json.sua, thay: json.thay || undefined };
  if (res.status === 409 && json.xungDot) return { ok: false, error: json.error || "Số vừa bị đổi", info: json.info || null };
  throw new KhoApiError(json.error || `Lỗi máy chủ (HTTP ${res.status})`, res.status);
}
// Tổng của mã (27/11/2026): web lưu tồn theo tem (mỗi cây 1 tem); khung Xuất ngay trừ trên tổng của mã (tem nhập trước trừ trước),
// khung Nhập kho hiện tổng + sửa số tổng. nhom: theo đơn vị tem, tems = tem còn hàng nhập trước → sau. danhMuc: dòng danh mục chưa
// có tem nào (chờ in tem).
export type TongMaNhom = { dvt: string; tong: number; soTem: number; tems: TemTon[] };
export type TongMa = { ma: string; nhom: TongMaNhom[]; danhMuc: { sl: number; soDong: number; dvt: string } };
export async function fetchTongMa(temId: string): Promise<TongMa> {
  return (await readJson(await kfetch(`/api/kho/tem/${encodeURIComponent(temId)}/tong-ma`, { cache: "no-store" }))).data;
}
// Sửa số tổng của mã (đơn vị dvt) thành tongMoi; tongCu = số màn hình đang thấy. Số vừa đổi ở máy khác → { ok: false, data mới }.
export async function suaTongMa(
  temId: string,
  p: { dvt: string; tongCu: number; tongMoi: number; ghiChu?: string }
): Promise<{ ok: true; khongDoi: boolean; data: TongMa } | { ok: false; error: string; data: TongMa | null }> {
  const res = await postJson(`/api/kho/tem/${encodeURIComponent(temId)}/sua-tong`, p);
  const json = await res.json().catch(() => ({}));
  if (res.ok && json.success) return { ok: true, khongDoi: !!json.khongDoi, data: json.data };
  if (res.status === 409) return { ok: false, error: json.error || "Số tổng vừa đổi", data: json.data || null };
  throw new KhoApiError(json.error || `Lỗi máy chủ (HTTP ${res.status})`, res.status);
}
// Quay về đầu (26/11/2026): nhập lộn số → tem về chưa nhập (số đã nhập 0, tồn 0, giữ vị trí), nhập lại. nhapTotal = số màn hình
// thấy; bên kia vừa đổi → { ok: false, info } (thông tin mới). Tem đã xuất / kiểm kê đổi tồn → lỗi (chỉ sửa số).
export async function quayVeDauTem(
  id: string,
  p: { nhapTotal: number; ghiChu?: string }
): Promise<{ ok: true; tem: Tem; info: NhapInfo; traVe: string | null } | { ok: false; error: string; info: NhapInfo | null }> {
  const res = await postJson(`/api/kho/tem/${encodeURIComponent(id)}/quay-ve-dau`, p);
  const json = await res.json().catch(() => ({}));
  if (res.ok && json.success) return { ok: true, ...json.data };
  if (res.status === 409 && json.xungDot) return { ok: false, error: json.error || "Số vừa bị đổi", info: json.info || null };
  throw new KhoApiError(json.error || `Lỗi máy chủ (HTTP ${res.status})`, res.status);
}
// Nhập theo invoice trên app (31/10/2026): các dòng của chứng từ + tem từng dòng (dòng chưa in tem: tems rỗng).
export type NhapInvTem = {
  id: string;
  copyNo: number;
  soLuong: number | null;
  nhapTotal: number;
  toiThieu: number;
  dvt: string;
  chuaIn?: boolean;
  nguon: NhapNguon | null;
  daNhap: { soLuong: number; ten: string; luc: string | null } | null;
};
// soTemDuKien: dòng chưa in tem có bấy nhiêu ô "Cây 1, Cây 2…" để gõ số thực tế (lưu là tạo tem + nhập kho).
export type NhapInvDong = {
  thuTu: number;
  ma: string;
  ten: string;
  mau: string;
  sl: number | null;
  dvt: string;
  slGoc: number | null;
  dvtGoc: string;
  nhanThieu?: NhanThieu | null;
  // Đã báo thiếu lên nhóm (9/11/2026): số kho đếm từng ô (khoá = mã tem | m:<dòng>:<cây>), đơn vị đã chọn, người + lúc báo.
  baoThieu?: { so: Record<string, number>; dvt: string; by: string; luc: string; thieu: number | null; dv: string } | null;
  soTemDuKien: number;
  tems: NhapInvTem[];
};
export type NhapInv = {
  phieu: { id: string; maPhieu: string; soChungTu: string; nccMa: string; nccTen: string; ngayChungTu: string | null };
  dong: NhapInvDong[];
};
// tao: tem vừa tạo cho dòng chưa in tem; thuTu (không temId): lỗi của cả dòng chưa in tem.
export type NhapInvKetQua = { temId?: string; thuTu?: number; ok: boolean; error?: string; xungDot?: boolean; sua?: boolean; khongDoi?: boolean; tao?: boolean };
// Báo thiếu lên nhóm Zalo (9/11/2026): dòng thiếu không lưu được → gửi số kho đếm; máy chủ lưu tạm + gửi nhóm ngay (trùng số thì không gửi lại).
export async function baoThieuInv(
  id: string,
  body: { dong: { thuTu: number; so: Record<string, number>; dvt: string }[]; ghiChu: string }
): Promise<{ data: NhapInv; gui: number; trung: number; loi: string[] }> {
  const j = await readJson(await postJson(`/api/kho/phieu-nhap/${encodeURIComponent(id)}/bao-thieu`, body));
  return { data: j.data, gui: Number(j.gui || 0), trung: Number(j.trung || 0), loi: j.loi || [] };
}
export async function fetchNhapInv(id: string): Promise<NhapInv> {
  return (await readJson(await kfetch(`/api/kho/phieu-nhap/${encodeURIComponent(id)}/nhap-app`, { cache: "no-store" }))).data;
}
// Lưu cả danh sách 1 lần bấm; tem bên kia vừa đổi thì không lưu, ketQua của tem đó ok = false kèm câu báo. moi: dòng chưa in
// tem → tạo tem theo các số (> 0) rồi nhập kho luôn (31/10/2026).
export async function nhapInv(
  id: string,
  items: { temId: string; soLuong: number; thay: { soLuong: number | null; nhapTotal: number }; sua: boolean }[],
  ghiChu: string,
  moi: { thuTu: number; soLuong: number[] }[] = [],
  // 7/11/2026: đơn vị đã chọn theo dòng ("M" = ô Mét / Yard, "FT2", "PRS"…) — tem nhập xong mang đơn vị đó.
  donVi: Record<number, string> = {}
): Promise<{ ketQua: NhapInvKetQua[]; daNhap: number; daSua: number; daTao: number; phieu: NhapInv }> {
  return (await readJson(await postJson(`/api/kho/phieu-nhap/${encodeURIComponent(id)}/nhap-app`, { items, ghiChu, moi, donVi }))).data;
}
export const NHAP_NGUON_TEN: Record<NhapNguon["loai"], string> = {
  FILE_NHAP: "Sửa ở File nhập",
  DAN: "Số lúc dán dữ liệu",
  CHUNG_TU: "Số trên chứng từ",
  IN_TEM: "Số lúc in tem",
};
// 31-10-2026 — cách ghi ngày ở File nhập / File chuẩn (người dùng yêu cầu dd-mm-yyyy; tem vẫn 31.10.2026).
export const ngayGach = (iso: string | null | undefined) => {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};
// goiY: phòng ban / chức vụ đang có trong bảng tài khoản (nhiều người trước) — gợi ý ở ô tạo tài khoản / sửa thông tin.
export type QuyenGoiY = { phongBan: string[]; chucVu: string[] };
export async function fetchQuyen(): Promise<{ data: QuyenRow[]; pinMacDinh: string; goiY: QuyenGoiY }> {
  const json = await readJson(await kfetch("/api/kho/quyen", { cache: "no-store" }));
  return { data: json.data, pinMacDinh: json.pinMacDinh, goiY: json.goiY || { phongBan: [], chucVu: [] } };
}
// Tạo tài khoản cho MSNV chưa có (nhân viên thường, mật khẩu web mặc định) + cấp quyền app kho cùng lúc (29/10/2026).
// MSNV đã có tài khoản → KhoApiError 409. pin trống = PIN mặc định. Họ tên máy chủ lưu chữ HOA.
export type TaoTaiKhoan = { empCode: string; ten: string; phongBan: string; chucVu: string; pin: string; quyen: KhoQuyen[] };
export async function taoTaiKhoanKho(p: TaoTaiKhoan): Promise<QuyenRow> {
  return (await readJson(await postJson("/api/kho/quyen/tao", p))).data;
}
// Sửa họ tên / phòng ban / chức vụ của 1 người trong danh sách — ghi vào bảng tài khoản chung.
export async function suaThongTinKho(empCode: string, p: { ten: string; phongBan: string; chucVu: string }): Promise<QuyenRow> {
  return (await readJson(await postJson(`/api/kho/quyen/${encodeURIComponent(empCode)}/thong-tin`, p, "PATCH"))).data;
}
export async function lookupNhanVien(msnv: string): Promise<{ empCode: string; ten: string; phongBan: string; daCo: boolean }> {
  return (await readJson(await kfetch(`/api/kho/quyen/nv?msnv=${encodeURIComponent(msnv)}`, { cache: "no-store" }))).data;
}
export async function addQuyen(empCode: string, quyen: KhoQuyen[]): Promise<QuyenRow> {
  return (await readJson(await postJson("/api/kho/quyen", { empCode, quyen }))).data;
}
export async function updateQuyen(empCode: string, quyen: KhoQuyen[]): Promise<QuyenRow> {
  return (await readJson(await postJson(`/api/kho/quyen/${encodeURIComponent(empCode)}`, { quyen }, "PATCH"))).data;
}
export async function setQuyenPin(empCode: string, pin: string): Promise<QuyenRow> {
  return (await readJson(await postJson(`/api/kho/quyen/${encodeURIComponent(empCode)}/pin`, { pin }))).data;
}
export async function removeQuyen(empCode: string): Promise<void> {
  await readJson(await kfetch(`/api/kho/quyen/${encodeURIComponent(empCode)}`, { method: "DELETE" }));
}

// ---- Thông báo app điện thoại ----
export async function fetchThongBao(): Promise<{ data: ThongBao[]; chuaDoc: number }> {
  const json = await readJson(await kfetch("/api/kho/thong-bao", { cache: "no-store" }));
  return { data: json.data, chuaDoc: json.chuaDoc };
}
export async function docThongBao(ids?: string[]): Promise<void> {
  await readJson(await postJson("/api/kho/thong-bao/doc", { ids }));
}
// Chuông web kho: việc cần xử lý + hoạt động mới từ điện thoại kể từ mốc since (giờ UTC của máy chủ, null = 24 giờ qua).
export type ChuongData = {
  choNhap: { n: number; cuNhat: string | null };
  kiemKeMo: KiemKePhien[];
  kiemKeThieu: KiemKePhien[];
  hoatDong: { moi: number; theoLoai: Record<GiaoDich["loai"], number>; data: GiaoDich[] };
  // Thay đổi kệ (thêm / đổi tên / xoá kệ, thêm / bớt tầng, ô) kể từ lần mở chuông trước — ai cũng thấy.
  keThayDoi: { id: string; viTriId: string | null; tieuDe: string; empName: string; createdAt: string }[];
  now: string;
};
export async function fetchChuong(since: string | null): Promise<ChuongData> {
  const qs = since ? `?since=${encodeURIComponent(since)}` : "";
  return (await readJson(await kfetch(`/api/kho/chuong${qs}`, { cache: "no-store" }))).data;
}
export async function fetchPushKey(): Promise<string | null> {
  return (await readJson(await kfetch("/api/kho/push/vapid", { cache: "no-store" }))).data.publicKey;
}
// web: bật trên web máy tính — máy chủ gửi link mục trên web kho (đường dẫn web kho đang dùng) thay cho link app.
// chao (4/11/2026, người dùng bấm Bật): máy mới bật thì máy chủ gửi ngay 1 thông báo "Đã bật"; thu = mã trả về của dịch vụ thông báo.
export async function pushSubscribe(subscription: PushSubscriptionJSON, web?: string, chao = false): Promise<{ thu?: number }> {
  const json = await readJson(await postJson("/api/kho/push/subscribe", { subscription, ...(web ? { nguon: "WEB", base: web } : {}), ...(chao ? { chao: true } : {}) }));
  return { thu: typeof json.thu === "number" ? json.thu : undefined };
}
export async function pushUnsubscribe(endpoint: string): Promise<void> {
  await readJson(await postJson("/api/kho/push/unsubscribe", { endpoint }));
}

export async function mobileLogout() {
  await kfetch("/api/kho/mobile/logout", { method: "POST" }).catch(() => {});
}

// ---- Hiển thị ----

export const TEM_STATUS_LABEL: Record<TemStatus, string> = {
  CHUA_NHAP: "Chưa nhập kho",
  TRONG_KHO: "Trong kho",
  HET: "Đã xuất hết",
};

export const LOAI_LABEL: Record<GiaoDich["loai"], string> = { NHAP: "Nhập kho", XUAT: "Xuất kho", KIEMKE: "Kiểm kê", CHUYEN: "Chuyển vị trí", THAY: "Thay tem" };

// created_at lưu UTC "YYYY-MM-DD HH:MM:SS" (CURRENT_TIMESTAMP của D1) → giờ VN.
export function fmtDateTime(utc: string | null | undefined): string {
  if (!utc) return "";
  const d = new Date(utc.includes("T") ? utc : `${utc.replace(" ", "T")}Z`);
  if (isNaN(d.getTime())) return utc;
  return d.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
}

export function fmtDate(iso: string | null | undefined): string {
  const [y, m, d] = String(iso || "").slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : String(iso || "");
}

// "SHENG HUANG – 41000012" (tên – mã NCU), thiếu phần nào thì bỏ phần đó.
export function nccText(ten: string | undefined, ma: string | undefined): string {
  return [ten, ma].map((v) => (v || "").trim()).filter(Boolean).join(" – ");
}

// Màu trên tem: cột COLOR, kèm PANTONE khi PANTONE chưa nằm trong COLOR ("Parisian Night, 19-4022TPG") — giống
// khoMauText ở worker (máy chủ mới là nơi quyết định; hàm này để xem trước file VTM).
const plainKey = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "D").toUpperCase().replace(/[^A-Z0-9]/g, "");
export function mauText(mau: string, pantone: string): string {
  const m = (mau || "").trim();
  const p = (pantone || "").trim();
  if (!p || (m && plainKey(m).includes(plainKey(p)))) return m;
  return m ? `${m}, ${p}` : p;
}

// Trang chi tiết tem + tem in (chốt 28/10/2026): tên vật tư ngắn = phần trước dấu "_" đầu tiên của tên SAP, cắt từ mã
// PANTONE hoặc chữ BLACK / WHITE trở đi (màu đã hiện riêng), bỏ khổ vải ở cuối — "ZY-SH2906 WP_54"_CHOCO 19-0912 TPX" →
// "ZY-SH2906 WP", "SH-7430-HABR-15-1309 TPG-58"" → "SH-7430-HABR", "0.3MM APEX HM B8L-BLACK-54"" → "0.3MM APEX HM B8L".
const CAT_TEN_RE = /(?<![A-Za-z0-9])(\d{2}-\d{4}(?!\d)|(BLACK|BLK|WHITE|WHT)(?![A-Za-z]))/i;
export function tenNgan(ten: string | null | undefined): string {
  const s = (ten || "").replace(/^["'\s]+/, "").trim();
  let t = s.split("_")[0];
  const cat = t.search(CAT_TEN_RE);
  if (cat > 0) t = t.slice(0, cat);
  t = t
    .replace(/[\s\-–/,]*\d{2,3}(\.\d+)?\s*("|''|”)+\s*$/, "")
    .replace(/[\s\-–/,+]+$/, "")
    .trim();
  return t || s.split("_")[0].trim() || s;
}

// Màu hiển thị (trang chi tiết + tem in, chốt 28/10/2026):
// - Có chữ BLACK / WHITE (cả BLK, WHT) thì CHỈ hiện BLACK / WHITE, bỏ mọi chữ + mã khác ("BLACK + NAT" → BLACK,
//   "19-4023TPX/BLK" → BLACK, "CHOCOLATE BROWN / BLACK / WHITE, 19-0912 TPX / BLACK / WHITE" → BLACK / WHITE).
// - Không có đen / trắng mà có mã PANTONE thì hiện mã — "CHOCOLATE BROWN, 19-0912 TPX" → "19-0912 TPX" (màu nhiều lớp lấy
//   phần mã sau dấu phẩy); ghi chú kèm mã ("(10/4/2026)", "tiệp liệu") bỏ đi.
// - Không có cả hai: tên SAP có mã PANTONE thì lấy mã đó ("SH-7430-HABR-15-1309 TPG-58"" → 15-1309 TPG); cột màu trống thì
//   lấy cả BLACK / WHITE trong tên; còn lại hiện tên màu như cũ (HONEY).
// ranh giới là ký tự không phải chữ / số (kể cả "_" trong tên SAP: "…19-3906TPX_51381")
const PANTONE_RE = /(?<![A-Za-z0-9])(\d{2})-(\d{4})\s*(TPX|TPG|TCX|TSX|TN)?(?![A-Za-z0-9])/gi;
const DEN_TRANG_RE = /(?<![A-Z])(BLACK|BLK|WHITE|WHT)(?![A-Z])/gi;
const maPantone = (s: string) => [...s.matchAll(PANTONE_RE)].map(([, a, b, c]) => `${a}-${b}${c ? ` ${c.toUpperCase()}` : ""}`);
const denTrangOf = (s: string) => [...new Set([...s.matchAll(DEN_TRANG_RE)].map(([w]) => (/^(BLACK|BLK)$/i.test(w) ? "BLACK" : "WHITE")))];
export function mauHien(mau: string | null | undefined, ten?: string | null): { text: string; pantone: boolean } {
  const m = (mau || "").replace(/^["'\s]+/, "").replace(/\s+/g, " ").trim();
  const denTrang = denTrangOf(m);
  if (denTrang.length) return { text: denTrang.join(" / "), pantone: false };
  if (!maPantone(m).length) {
    const tuTen = maPantone(ten || "");
    if (tuTen.length) return { text: tuTen[0], pantone: true };
    // cột màu trống: BLACK / WHITE ở phần tên đã cắt khỏi tên ngắn ("NYLEX_BLACK_54"", "…B8L-BLACK-54"") hoặc dính liền
    // cuối chữ ("…chenille meshWhite")
    const s = (ten || "").replace(/^["'\s]+/, "").trim();
    const dinh = [...s.matchAll(/(?<=[a-z])(White|Black)(?![a-z])/g)].map(([w]) => w).join(" ");
    const dtTen = m ? [] : denTrangOf(`${s.slice(tenNgan(s).length)} ${dinh}`);
    if (dtTen.length) return { text: dtTen.join(" / "), pantone: false };
    // cột màu trống, màu không ở dạng mã số: lấy phần sau "_" của tên SAP, bỏ khổ (54", 56"XYD) / số trơn (6/11/2026:
    // "1.46MM SOHO NUBUCK WP_COOL GRAY 7C" → COOL GRAY 7C — tên Pantone C, chứng từ TONG HONG không có cột màu)
    const sau = m
      ? []
      : s
          .split("_")
          .slice(1)
          .map((p) => p.replace(/(?<![A-Za-z0-9.])\d{2,3}(\.\d+)?\s*("|''|”)+\s*X?\s*(YDS?)?(?![A-Za-z0-9])/gi, " ").replace(/^[\s\-–/,+]+|[\s\-–/,+]+$/g, "").trim())
          .filter((p) => /[A-Za-z]{2}/.test(p) && !p.includes("%"));
    return { text: m || sau.join(" / ").toUpperCase(), pantone: false };
  }
  const phay = m.indexOf(",");
  const src = (phay >= 0 && maPantone(m.slice(phay + 1)).length ? m.slice(phay + 1) : m).replace(/\([^)]*\)?/g, " ");
  const parts = src.split("/").flatMap((p) => {
    const ma = maPantone(p);
    if (ma.length) return [ma.join(" ")];
    const ten = p.trim();
    // mảnh ngày / số còn sót sau khi tách theo "/" (VD "10/4/2026" không có ngoặc) thì bỏ
    return ten && !/^[\d\s.\-]+$/.test(ten) ? [ten] : [];
  });
  return { text: parts.join(" / "), pantone: true };
}

// "2026-10" → "Tháng 10/2026"
export function thangText(thang: string): string {
  const [y, m] = thang.split("-");
  return y && m ? `Tháng ${Number(m)}/${y}` : thang;
}

export function fmtQty(n: number | null | undefined): string {
  return n == null ? "—" : n.toLocaleString("vi-VN", { maximumFractionDigits: 3 });
}
// Số của 1 lượt nhập / xuất kèm dấu: nhập +, xuất −. Lượt NHAP âm = sửa bớt số đã nhập ở File nhập (31/10/2026) → −.
export function soLuot(g: Pick<GiaoDich, "loai" | "soLuong">): string {
  const n = Number(g.soLuong || 0);
  return `${(g.loai === "XUAT") === n >= 0 ? "−" : "+"}${fmtQty(Math.abs(n))}`;
}

// Đọc mã tem từ nội dung quét/gõ: link QR (<origin>/t/<mã> hoặc /kho?t=<mã>) → mã tem 8 ký tự; còn lại trả nguyên
// văn (mã in trên tem như P12SN3AK35 — tra bằng lookupTem).
export const TEM_ID_RE = /^[A-HJ-NP-Z2-9]{8}$/;
// Khoá so trùng tên vị trí — giống khoViTriKey ở worker ("kệ a-01" = "Kệ A-01").
export const viTriKey = (v: string) => v.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

// QR dán kệ: <origin>/k/<mã vị trí> (hoặc /kho?k=<mã>) → mã vị trí 8 ký tự.
export function parseScannedKe(raw: string): string | null {
  const m = raw.trim().match(/\/k\/([A-Za-z0-9]{8})(?:[/?#]|$)/) || raw.trim().match(/[?&]k=([A-Za-z0-9]{8})(?:&|$)/);
  return m ? m[1].toUpperCase() : null;
}
// Tem dán tầng / ô (11/11/2026): <origin>/k/<mã kệ>/<tầng>[/<ô>] (worker đổi thành /kho?k=<mã>&kt=<tầng>&ko=<ô>). Tem kệ
// thường → tang = o = null. Bản app cũ chỉ đọc parseScannedKe nên vẫn hiểu là tem kệ.
export type KeQuet = { id: string; tang: number | null; o: number | null };
export function parseScannedKeChi(raw: string): KeQuet | null {
  const s = raw.trim();
  const so = (v: string | undefined) => (v && Number(v) > 0 ? Number(v) : null);
  const m = s.match(/\/k\/([A-Za-z0-9]{8})(?:\/(\d{1,2})(?:\/(\d{1,2}))?)?\/?(?:[?#]|$)/);
  if (m) {
    const tang = so(m[2]);
    return { id: m[1].toUpperCase(), tang, o: tang ? so(m[3]) : null };
  }
  const id = parseScannedKe(s);
  if (!id) return null;
  const tang = so(s.match(/[?&]kt=(\d{1,2})(?:&|$)/)?.[1]);
  return { id, tang, o: tang ? so(s.match(/[?&]ko=(\d{1,2})(?:&|$)/)?.[1]) : null };
}
export const keQuetKhoa = (k: KeQuet) => `${k.id}/${k.tang || 0}/${k.o || 0}`;

export function parseScannedTem(raw: string): { temId: string | null; text: string } {
  const text = raw.trim();
  const m = text.match(/\/t\/([A-Za-z0-9]{8})(?:[/?#]|$)/) || text.match(/[?&]t=([A-Za-z0-9]{8})(?:&|$)/);
  if (m) return { temId: m[1].toUpperCase(), text };
  const up = text.toUpperCase();
  return { temId: TEM_ID_RE.test(up) ? up : null, text: up };
}

// ---- Tiến độ VTM (6/11/2026): file VTM hằng tuần → mỗi SO / mã SAP qua các bước tình trạng file → chứng từ → nhập / tồn →
// yêu cầu xuất / đã xuất. ----
export type TdTt = "OK" | "DANG_VE" | "CTT" | "CXL" | "CHUA";
export type TdDongGui = {
  so: string; stt: number; ma: string; maGoc: string; project: string; colorGiay: string; mauSo: string; ss: string; etd: string; sample: string;
  classify: string; nccMa: string; nccTen: string; user: string; nguonNcu: string; chiTiet: string; moTa: string; mau: string; pantone: string;
  dvt: string; dm: number | null; reservation: string; muTc: string; gc: string; plm: string; sockbed: string; eta: string; ghiChu: string;
};
export type TdLoc = { q?: string; tt?: TdTt | ""; project?: string; ncc?: string; user?: string; classify?: string; etdTu?: string; etdDen?: string; bp?: BoPhan | "" };
export type TdDem = {
  dong: number; so: number; ma: number; ok: number; dangVe: number; ctt: number; cxl: number; chua: number; chuaMa: number;
  maCoCt: number; maDaNhap: number; capCoYc: number; capXuatDu: number; cap: number;
  // 25/11/2026: tình trạng đếm theo mã trong từng SO (cap = 1 mã trong 1 SO); vtChuaMa = vật tư chưa có mã SAP (1 vật tư trong 1 SO).
  capOk?: number; capDangVe?: number; capCtt?: number; capCxl?: number; capChua?: number; vtChuaMa?: number;
};
type TdTtDem = { ok: number; dangVe: number; ctt: number; cxl: number; chua: number; etaSom: string };
export type TdSo = TdTtDem & {
  so: string; project: string; colorGiay: string; etd: string; ss: string; mauSo: string; sample: string; dong: number; soMa: number; chuaMa: number;
  etaMuon: string; maCoCt: number; maDaNhap: number; maCoYc: number; maXuatDu: number;
};
export type TdMa = TdTtDem & {
  ma: string; moTa: string; nccTen: string; dvt: string; mau: string; soSo: number; can: number; ctSl: number; ctDvt: string; ctSo: number; temIn: number;
  nhap: number; ton: number; tonDvt: string; ycTao: number; ycDuyet: number; daXuat: number; soCoYc: number;
};
export type TdTong = {
  file: { fileName: string; etaCot: string; soSo: number; soDong: number; by: string; at: string } | null;
  tongDong: number;
  dem: TdDem;
  loc: { project: string[]; ncc: string[]; user: string[]; classify: string[] };
  ds: (TdSo | TdMa)[];
};
export type TdChiTiet = Omit<TdDongGui, "dm"> & {
  dm: number | null; tt: TdTt; etaNgay: string; soSoDung: number;
  buoc: { ctSl: number; ctDvt: string; ctSo: number; ct: string[]; temIn: number; nhap: number; ton: number; dvt: string } | null;
  yc: { tao: number; duyet: number; daXuat: number; phieu: string[] } | null;
};
const tdQs = (l: TdLoc, them: Record<string, string> = {}) =>
  new URLSearchParams(Object.fromEntries(Object.entries({ ...l, ...them }).filter(([, v]) => v)) as Record<string, string>).toString();
export async function fetchTienDoVtm(tab: "so" | "ma", loc: TdLoc): Promise<TdTong> {
  return (await readJson(await kfetch(`/api/kho/vtm-td?${tdQs(loc, { tab })}`, { cache: "no-store" }))).data;
}
export async function fetchTienDoChiTiet(loai: "so" | "ma" | "excel", v: string, loc: TdLoc): Promise<TdChiTiet[]> {
  const url = loai === "excel" ? `/api/kho/vtm-td/excel?${tdQs(loc)}` : `/api/kho/vtm-td/${loai}/${encodeURIComponent(v)}?${tdQs(loc)}`;
  return (await readJson(await kfetch(url, { cache: "no-store" }))).data;
}
export async function guiTienDoVtm(p: { fileName: string; rows: TdDongGui[]; cuoi?: boolean; etaCot?: string; tongSo?: number; tongDong?: number }): Promise<{ soDong: number; soSo: number; danhMuc: number }> {
  return (await readJson(await postJson("/api/kho/vtm-td", p))).data;
}
// Link /chung-tu: mã SAP của chứng từ đã tải + yêu cầu xuất đã tạo.
export type TheoDoiMa = {
  ma: string; ten: string; dvt: string; ctSl: number; ct: string[]; temDuKien: number; temIn: number; nhap: number; ton: number;
  ycSl: number; duyetSl: number; daXuat: number; phieu: string[];
};
export async function fetchTheoDoiMa(cuaToi: boolean): Promise<TheoDoiMa[]> {
  return (await readJson(await kfetch(`/api/kho/theo-doi-ma${cuaToi ? "?cuaToi=1" : ""}`, { cache: "no-store" }))).data;
}

// ---- Báo cáo theo kỳ + Lịch sử (26/11/2026): tu / den = ngày VN (YYYY-MM-DD, gồm cả 2 ngày), tối đa 3 tháng. Thời điểm (luc,
// taiAt…) là UTC "YYYY-MM-DD HH:MM:SS" — hiện bằng fmtDateTime. ----
export type BcNguon = "FILE" | "DAN" | "IN_TEM";
export type BcChungTu = { maPhieu: string; nguon: BcNguon; soChungTu: string; ngayChungTu: string | null; ncc: string; fileName: string; taiBy: string; taiAt: string | null };
export type BcDaNhap = BcChungTu & {
  luc: string;
  nguoi: string;
  tem: string;
  ma: string;
  ten: string;
  sl: number | null;
  dvt: string;
  viTri: string;
  po: string;
  mau: string;
  slChungTu: number | null;
  dvtChungTu: string;
  ghiChu: string;
};
export type BcChoNhap = BcChungTu & {
  thuTu: number;
  po: string;
  ma: string;
  ten: string;
  mau: string;
  sl: number | null;
  dvt: string;
  soTem: number;
  soTemNhap: number;
  thucNhap: number;
  conCho: number | null;
  trangThai: string;
};
export type BcXuat = {
  luc: string;
  nguoi: string;
  tem: string;
  ma: string;
  ten: string;
  sl: number | null;
  dvt: string;
  tonSau: number | null;
  viTri: string;
  noiNhan: string;
  maPhieu: string;
  so: string;
  project: string;
  soXkSap: string;
  ycBy: string;
  ycAt: string | null;
  duyetBy: string;
  duyetAt: string | null;
  ghiChu: string;
};
export type LichSuLoai =
  | "CHUNG_TU"
  | "PHIEU_IN_TEM"
  | "SUA_PHIEU"
  | "TAO_TEM"
  | "SUA_TEM"
  | "NHAP"
  | "XUAT"
  | "CHUYEN"
  | "KIEMKE"
  | "THAY_TEM"
  | "PHIEN_KK"
  | "YEU_CAU"
  | "NHAN_THIEU"
  | "CHAT_LUONG"
  | "TAI_FILE"
  | "KE"
  | "QUAY_VE"
  | "DIEU_CHINH";
export const LICH_SU_TEN: Record<LichSuLoai, string> = {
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
  PHIEN_KK: "Phiên kiểm kê",
  YEU_CAU: "Yêu cầu xuất",
  NHAN_THIEU: "Xác nhận nhận thiếu",
  CHAT_LUONG: "Đánh giá chất lượng",
  TAI_FILE: "Tải file danh mục / tồn kho / VTM",
  KE: "Sửa kệ",
  QUAY_VE: "Quay về đầu (nhập sai)",
  DIEU_CHINH: "Điều chỉnh tồn (nạp tồn SAP / sửa số tổng)",
};
export type LichSuDong = {
  luc: string;
  loai: LichSuLoai;
  doiTuong: string;
  ma: string;
  ten: string;
  noiDung: string;
  sl: number | null;
  dvt: string;
  viTri: string;
  nguoi: string;
  /** Cột riêng của loại (khoá theo COT_LICH_SU). */
  ct: Record<string, string | number | null>;
};
// Cột riêng từng loại (26/11/2026, bạn chốt): chọn 1 loại → bảng + Excel đổi sang các cột này (sau Thời gian · Phụ trách).
// kieu "so" = số canh phải; "ma" = chữ đậm (mã phiếu / tem / SAP); "dai" = chữ dài, cột rộng.
export type LichSuCot = { k: string; t: string; kieu?: "so" | "ma" | "dai"; rong: number };
const C = (k: string, t: string, rong: number, kieu?: LichSuCot["kieu"]): LichSuCot => ({ k, t, rong, kieu });
const TEM_SAP = [C("tem", "Mã tem", 11, "ma"), C("ma", "Mã SAP", 14, "ma"), C("ten", "Vật tư", 34, "dai")];
export const COT_LICH_SU: Record<LichSuLoai, LichSuCot[]> = {
  CHUNG_TU: [C("maPhieu", "Mã phiếu", 16, "ma"), C("soCt", "Số chứng từ", 18), C("ngayCt", "Ngày chứng từ", 12), C("ncc", "Nhà cung ứng", 26), C("soDong", "Số dòng", 8, "so"), C("file", "File", 34, "dai")],
  PHIEU_IN_TEM: [C("maPhieu", "Mã phiếu", 16, "ma"), C("soDong", "Số dòng", 8, "so")],
  SUA_PHIEU: [C("maPhieu", "Mã phiếu", 16, "ma"), C("soCt", "Số chứng từ", 18), C("suaGi", "Sửa gì", 60, "dai"), C("temInLai", "Tem cần in lại", 10, "so")],
  TAO_TEM: [C("file", "File / nguồn", 40, "dai"), C("soDong", "Số dòng", 8, "so"), C("soTem", "Số tem", 8, "so")],
  SUA_TEM: [...TEM_SAP, C("truoc", "Trước", 30, "dai"), C("sau", "Sau", 30, "dai")],
  NHAP: [...TEM_SAP, C("sl", "SL", 9, "so"), C("dvt", "ĐVT", 6), C("viTri", "Vị trí", 12), C("maPhieu", "Mã phiếu", 16, "ma"), C("soCt", "Số chứng từ", 18), C("ncc", "Nhà cung ứng", 24)],
  XUAT: [...TEM_SAP, C("sl", "SL xuất", 9, "so"), C("dvt", "ĐVT", 6), C("tonSau", "Tồn sau", 9, "so"), C("viTri", "Vị trí", 12), C("yeuCau", "Yêu cầu xuất", 16, "ma"), C("noiNhan", "Nơi nhận", 18)],
  CHUYEN: [...TEM_SAP, C("sl", "SL", 9, "so"), C("dvt", "ĐVT", 6), C("tuViTri", "Từ vị trí", 14), C("viTri", "Đến vị trí", 12), C("ghiChu", "Ghi chú", 40, "dai")],
  KIEMKE: [...TEM_SAP, C("sl", "SL", 9, "so"), C("dvt", "ĐVT", 6), C("viTri", "Vị trí", 12), C("ghiChu", "Ghi chú", 30, "dai")],
  THAY_TEM: [C("tem", "Mã tem cũ", 11, "ma"), C("ma", "Mã SAP", 14, "ma"), C("ten", "Vật tư", 34, "dai"), C("sl", "SL về 0", 9, "so"), C("dvt", "ĐVT", 6), C("ghiChu", "Ghi chú", 40, "dai")],
  PHIEN_KK: [C("viTri", "Kệ / ô", 12, "ma"), C("viec", "Bắt đầu / Kết thúc", 12), C("canCo", "Cần có", 8, "so"), C("du", "Đủ", 8, "so"), C("thieu", "Thiếu", 8, "so"), C("la", "Lạ", 8, "so")],
  YEU_CAU: [C("maYc", "Mã yêu cầu", 16, "ma"), C("viec", "Việc", 12), C("so", "SO", 14), C("project", "Project", 16), C("soXk", "Số XK SAP", 14), C("lyDo", "Lý do", 30, "dai")],
  NHAN_THIEU: [C("maPhieu", "Mã phiếu", 16, "ma"), C("soCt", "Số chứng từ", 18), C("ma", "Mã SAP", 14, "ma"), C("ten", "Vật tư", 34, "dai"), C("sl", "SL thiếu", 9, "so"), C("dvt", "ĐVT", 6), C("ghiChu", "Ghi chú", 30, "dai")],
  CHAT_LUONG: [C("maPhieu", "Mã phiếu", 16, "ma"), C("soCt", "Số chứng từ", 18), C("ma", "Mã SAP", 14, "ma"), C("ten", "Vật tư", 30, "dai"), C("ketQua", "Kết quả", 10), C("ghiChu", "Ghi chú", 30, "dai")],
  TAI_FILE: [C("loaiFile", "Loại file", 24), C("file", "Tên file", 40, "dai"), C("soDong", "Số dòng", 8, "so"), C("soMoi", "Số dòng mới", 10, "so")],
  KE: [C("ke", "Kệ", 10, "ma"), C("noiDung", "Nội dung sửa", 60, "dai")],
  QUAY_VE: [...TEM_SAP, C("sl", "SL bỏ / trả về", 11, "so"), C("dvt", "ĐVT", 6), C("viTri", "Vị trí", 12), C("ghiChu", "Ghi chú", 50, "dai")],
  // 27/11/2026: nạp tồn SAP làm tồn đầu kỳ / sửa số tổng của mã trên app — SL âm = bớt, dương = thêm.
  DIEU_CHINH: [...TEM_SAP, C("sl", "SL (+/−)", 9, "so"), C("dvt", "ĐVT", 6), C("tonSau", "Tồn tem sau", 10, "so"), C("viTri", "Vị trí", 12), C("ghiChu", "Ghi chú", 50, "dai")],
};
// Tem ghi nhiều vị trí (26/11/2026): vị trí có dấu phẩy (vd "K21, K20") — danh sách ở Lịch sử để xuất Excel chốt 1 vị trí.
export type TemNhieuViTri = {
  tem: string;
  ma: string;
  ten: string;
  viTri: string;
  cacViTri: string[];
  ton: number;
  dvt: string;
  daNhap: boolean;
  nguon: string;
  taoLuc: string;
  gdCuoi: string | null;
};
export async function fetchTemNhieuViTri(): Promise<TemNhieuViTri[]> {
  return (await readJson(await kfetch("/api/kho/lich-su/nhieu-vi-tri", { cache: "no-store" }))).data;
}
export const laNhieuViTri = (v: string | null | undefined) => /[,;]/.test(v || "");
export type BcKy = { tu: string; den: string };
const bcKyQs = (k: BcKy) => new URLSearchParams({ tu: k.tu, den: k.den }).toString();
export async function fetchBcNhap(k: BcKy): Promise<BcKy & { daNhap: BcDaNhap[]; choNhap: BcChoNhap[] }> {
  return (await readJson(await kfetch(`/api/kho/bao-cao/nhap?${bcKyQs(k)}`, { cache: "no-store" }))).data;
}
export async function fetchBcXuat(k: BcKy): Promise<BcKy & { xuat: BcXuat[] }> {
  return (await readJson(await kfetch(`/api/kho/bao-cao/xuat?${bcKyQs(k)}`, { cache: "no-store" }))).data;
}
export async function fetchLichSu(k: BcKy): Promise<BcKy & { ds: LichSuDong[] }> {
  return (await readJson(await kfetch(`/api/kho/lich-su?${bcKyQs(k)}`, { cache: "no-store" }))).data;
}

// ---- Người dùng web + chức năng được giao (bản tách riêng: worker/taikhoan.js) ----
// null = tất cả (nhóm quản trị).
export async function fetchManHinh(): Promise<string[] | null> {
  const d = (await readJson(await kfetch("/api/kho/man-hinh", { cache: "no-store" }))).data;
  return d.tatCa ? null : d.ds;
}
export type NguoiDungWeb = {
  empCode: string; name: string; department: string; title: string; quanTri: boolean; hoatDong: boolean; coMatKhau: boolean; doiMk: boolean; manHinh: string[];
};
export type NguoiTuFile = { dong: number; empCode: string; name: string; department: string; title: string };
// tao[].matKhau: mật khẩu ngẫu nhiên máy cấp (trống khi dùng mật khẩu chung).
export type KetQuaNhapNguoi = { tao: { empCode: string; name: string; matKhau: string }[]; daCo: string[]; loi: { dong: number; empCode: string; loi: string }[] };
export async function fetchNguoiDung(): Promise<NguoiDungWeb[]> {
  return (await readJson(await kfetch("/api/kho/nguoi-dung", { cache: "no-store" }))).data;
}
export async function nhapNguoiDung(nguoi: NguoiTuFile[], matKhau: string): Promise<KetQuaNhapNguoi> {
  return (await readJson(await postJson("/api/kho/nguoi-dung/nhap", { nguoi, matKhau }))).data;
}
export async function giaoChucNang(ma: string[], ds: string[], quanTri?: boolean): Promise<void> {
  await readJson(await postJson("/api/kho/nguoi-dung/quyen", { ma, ds, quanTri }));
}
export async function datMatKhauNguoiDung(empCode: string, password: string): Promise<void> {
  await readJson(await postJson("/api/kho/nguoi-dung/mat-khau", { empCode, password }));
}
export async function khoaNguoiDung(empCode: string, hoatDong: boolean): Promise<void> {
  await readJson(await postJson("/api/kho/nguoi-dung/trang-thai", { empCode, hoatDong }));
}
