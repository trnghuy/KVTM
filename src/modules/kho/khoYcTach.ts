// Tách yêu cầu xuất theo Project (02/12/2026, người dùng chốt): 1 lần tải file nhu cầu → mỗi Project 1 yêu cầu (nhiều màu được).
// Project của 1 SO lấy theo thứ tự: (a) cột Project của file (dòng đầu tiên của SO có Project) → (b) tra SO trong Tiến độ VTM /
// danh sách SO của kho → (c) "SO gốc" = SO bỏ phần chữ màu ở cuối (S036138617BBK / CHOC / TPE → S036138617). Mọi dòng của 1 SO
// luôn vào cùng 1 phiếu (máy chủ chặn 1 SO nằm ở 2 phiếu). Không tự gộp theo đuôi số SO — người tải sửa tên Project cho trùng để gộp.
// File thuần (không import) để test bằng node.

export type DongTach = { key: string; text: string; project: string; color: string };
export type TraSo = Record<string, { project: string; color: string }>;
export type NhomTach = {
  khoa: string; // khoá gộp: "P:<PROJECT>" hoặc "G:<SO gốc>" hoặc "K:" (không SO, không Project)
  ten: string; // tên hiện: Project, hoặc SO gốc khi chưa có Project
  coProject: boolean;
  keys: string[]; // key các dòng, theo thứ tự file
  so: string[];
  mau: string[];
};

const gon = (v: string) => String(v || "").replace(/\s+/g, "").toUpperCase();
const chu = (v: string) => String(v || "").replace(/\s+/g, " ").trim();

// SO gốc: bỏ phần chữ ở cuối (màu / loại mẫu). Còn quá ngắn (< 6 ký tự) hoặc không có số thì giữ nguyên SO.
export function soGoc(so: string): string {
  const s = gon(so);
  const g = s.replace(/[A-Z]+$/, "").replace(/[-_.]+$/, "");
  return g.length >= 6 && /\d/.test(g) ? g : s;
}

// Project của từng SO theo (a) → (b); SO không ra Project thì không có trong kết quả.
export function projectTheoSo(ds: DongTach[], tra: TraSo): Map<string, string> {
  const out = new Map<string, string>();
  for (const d of ds) {
    const so = gon(d.text);
    if (so && !out.has(so) && chu(d.project)) out.set(so, chu(d.project));
  }
  for (const d of ds) {
    const so = gon(d.text);
    const p = so && !out.has(so) ? chu(tra[so]?.project || "") : "";
    if (p) out.set(so, p);
  }
  return out;
}

// Điền Project / Color tra được vào dòng còn trống (để phiếu in, Theo dõi xuất và nút gộp của người duyệt dùng được).
// Trả mảng mới; dòng không đổi giữ nguyên đối tượng.
export function dienProject<T extends DongTach>(ds: T[], tra: TraSo): T[] {
  const pr = projectTheoSo(ds, tra);
  return ds.map((d) => {
    const so = gon(d.text);
    const p = so ? pr.get(so) : "";
    // Màu tra được chỉ dùng khi Project của SO cũng lấy từ tra cứu (file đã ghi Project khác thì màu tra không chắc đúng).
    const c = so && p && !chu(d.color) && chu(tra[so]?.project || "") === p ? chu(tra[so]?.color || "") : "";
    const dienP = !!p && !chu(d.project);
    if (!dienP && !c) return d;
    return { ...d, ...(dienP ? { project: p } : {}), ...(c ? { color: c } : {}) };
  });
}

// Chia dòng thành nhóm (mỗi nhóm = 1 yêu cầu), giữ thứ tự xuất hiện trong file.
export function tachNhom(ds: DongTach[], tra: TraSo = {}): NhomTach[] {
  const pr = projectTheoSo(ds, tra);
  const nhom = new Map<string, NhomTach>();
  for (const d of ds) {
    const so = gon(d.text);
    const p = so ? pr.get(so) || "" : chu(d.project);
    const goc = so ? soGoc(so) : "";
    const khoa = p ? `P:${p.toUpperCase()}` : goc ? `G:${goc}` : "K:";
    let n = nhom.get(khoa);
    if (!n) {
      n = { khoa, ten: p || goc || "Không SO, không Project", coProject: !!p, keys: [], so: [], mau: [] };
      nhom.set(khoa, n);
    }
    n.keys.push(d.key);
    if (so && !n.so.includes(so)) n.so.push(so);
    const mau = gon(d.color) || (so && goc !== so ? so.slice(goc.length).replace(/^[-_.]+/, "") : "");
    if (mau && !n.mau.includes(mau)) n.mau.push(mau);
  }
  return [...nhom.values()];
}
