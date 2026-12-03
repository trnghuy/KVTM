// Theo dõi xuất – chia số đã xuất về từng dòng file (01/12/2026). Không import gì để test chạy thẳng bằng node.
// Kho xuất theo MÃ của cả phiếu; file TEMPLATE có thể có cùng 1 mã ở nhiều dòng (theo size, SO…). Quy tắc (bạn chốt 01.12):
// rót theo thứ tự dòng — dòng trên đủ rồi mới sang dòng dưới; xuất dư thì cộng phần dư vào dòng cuối của mã đó.
// Difference = Requirement − Removed (dương = còn thiếu, âm = xuất dư).

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function chiaDaXuat(dong: { ma: string; sl: number }[], daXuat: Record<string, number>): number[] {
  const con: Record<string, number> = {};
  for (const [ma, n] of Object.entries(daXuat)) con[ma] = Math.max(0, Number(n) || 0);
  const cuoi: Record<string, number> = {};
  dong.forEach((d, i) => (cuoi[d.ma] = i));
  return dong.map((d, i) => {
    const conLai = con[d.ma] || 0;
    const lay = i === cuoi[d.ma] ? conLai : Math.min(Math.max(0, Number(d.sl) || 0), conLai);
    con[d.ma] = r3(conLai - lay);
    return r3(lay);
  });
}

export type DongXuat = {
  phieuId: string;
  maPhieu: string;
  soXkSap: string;
  trangThai: string;
  baseDate: string;
  plant: string;
  gl: string;
  costCenter: string;
  workCenter: string;
  pvsx: string;
  material: string; // mã trong file (mã gốc khi có mã thay thế)
  ma: string; // mã thực xuất
  ten: string;
  requirement: number;
  removed: number;
  difference: number;
  dvt: string;
  grid: string;
  text: string;
  sn: string;
  mua: string;
  mauSo: string;
  project: string;
  color: string;
  nguoiDeNghi: string;
  maThayThe: string;
};

type CtVao = {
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
type PhieuVao = { id: string; maPhieu: string; soXkSap: string; trangThai: string; workCenter: string; dong: { ma: string; ten: string; dvt: string; dinhMuc: number; daXuat: number }[] };

// Dòng chi tiết của 1 phiếu: từng dòng file (ct) + Removed đã chia. Mã có trên phiếu mà không có dòng file (phiếu cũ / sửa tay)
// → thêm 1 dòng theo số yêu cầu của phiếu, để tổng Removed luôn = số đã xuất của phiếu.
export function dongChiTietPhieu(p: PhieuVao, ct: CtVao[], tenTt: string): DongXuat[] {
  const daXuat: Record<string, number> = {};
  const ten: Record<string, string> = {};
  for (const d of p.dong) {
    daXuat[d.ma] = (daXuat[d.ma] || 0) + d.daXuat;
    ten[d.ma] = d.ten;
  }
  const coCt = new Set(ct.map((c) => c.ma));
  const trong = { baseDate: "", plant: "", gl: "", costCenter: "", workCenter: p.workCenter || "", pvsx: "", grid: "", text: "", sn: "", mua: "", mauSo: "", project: "", color: "", nguoiDeNghi: "" };
  const tat: CtVao[] = [
    ...ct,
    ...p.dong.filter((d) => !coCt.has(d.ma)).map((d) => ({ ...trong, ma: d.ma, maGoc: "", sl: d.dinhMuc, dvt: d.dvt })),
  ];
  const removed = chiaDaXuat(tat, daXuat);
  return tat.map((c, i) => ({
    phieuId: p.id,
    maPhieu: p.maPhieu,
    soXkSap: p.soXkSap || "",
    trangThai: tenTt,
    baseDate: c.baseDate,
    plant: c.plant,
    gl: c.gl,
    costCenter: c.costCenter,
    workCenter: c.workCenter || p.workCenter || "",
    pvsx: c.pvsx,
    material: c.maGoc || c.ma,
    ma: c.ma,
    ten: ten[c.ma] || "",
    requirement: r3(Number(c.sl) || 0),
    removed: removed[i],
    difference: r3((Number(c.sl) || 0) - removed[i]),
    dvt: c.dvt,
    grid: c.grid,
    text: c.text,
    sn: c.sn,
    mua: c.mua,
    mauSo: c.mauSo,
    project: c.project,
    color: c.color,
    nguoiDeNghi: c.nguoiDeNghi,
    maThayThe: c.maGoc ? c.ma : "",
  }));
}

export type DongTong = {
  plant: string;
  gl: string;
  costCenter: string;
  workCenter: string;
  ma: string;
  ten: string;
  dvt: string;
  requirement: number;
  removed: number;
  difference: number;
  soPhieu: number;
  maPhieu: string;
  so: string;
};

// Tổng theo mã SAP: 1 dòng = mã thực xuất + Plant + G/L + Cost Center + Work Center (khác nơi nhận thì tách dòng).
export function tongTheoMa(ds: DongXuat[]): DongTong[] {
  const m = new Map<string, DongTong & { _p: Set<string>; _so: Set<string> }>();
  for (const d of ds) {
    const k = [d.ma, d.plant, d.gl, d.costCenter, d.workCenter].join("|");
    const g = m.get(k) || { plant: d.plant, gl: d.gl, costCenter: d.costCenter, workCenter: d.workCenter, ma: d.ma, ten: d.ten, dvt: d.dvt, requirement: 0, removed: 0, difference: 0, soPhieu: 0, maPhieu: "", so: "", _p: new Set<string>(), _so: new Set<string>() };
    g.requirement = r3(g.requirement + d.requirement);
    g.removed = r3(g.removed + d.removed);
    g.ten = g.ten || d.ten;
    g.dvt = g.dvt || d.dvt;
    g._p.add(d.maPhieu);
    if (d.text) g._so.add(d.text);
    m.set(k, g);
  }
  return [...m.values()]
    .map(({ _p, _so, ...g }) => ({ ...g, difference: r3(g.requirement - g.removed), soPhieu: _p.size, maPhieu: [..._p].join(", "), so: [..._so].join(", ") }))
    .sort((a, b) => a.ma.localeCompare(b.ma) || a.costCenter.localeCompare(b.costCenter) || a.workCenter.localeCompare(b.workCenter));
}
