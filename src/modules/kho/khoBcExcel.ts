// File Excel theo kỳ (26/11/2026): Nhập kho (2 sheet Đã nhập kho / Chờ nhập kho), Xuất kho (từng tem + tổng theo mã), Lịch sử (mỗi
// loại 1 sheet đúng cột của loại + tổng hợp theo phụ trách / loại). Thời điểm UTC → ô ngày giờ (máy người dùng ở giờ VN); ngày chứng từ dạng dd/mm/yyyy.
import type { BcChoNhap, BcDaNhap, BcKy, BcNguon, BcXuat, KiemKeGanNhat, LichSuDong, LichSuLoai, TemKiemKeXuat, TemNhieuViTri, TongTemKiemKe } from "./khoApi";
import { COT_LICH_SU, LICH_SU_TEN, fmtDate } from "./khoApi";

type Row = Record<string, string | number | Date | null>;
const luc = (utc: string | null | undefined) => {
  if (!utc) return null;
  const d = new Date(utc.includes("T") ? utc : `${utc.replace(" ", "T")}Z`);
  return isNaN(d.getTime()) ? utc : d;
};
const NGUON: Record<BcNguon, string> = { FILE: "Chứng từ", DAN: "Phiếu in tem (dán dữ liệu)", IN_TEM: "In tem (danh mục / file)" };
const tenFile = (loai: string, k: BcKy) => `${loai} ${k.tu} den ${k.den}.xlsx`;

async function ghiFile(ten: string, sheets: { ten: string; rows: Row[]; dau: string; rong?: number[] }[]) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    // Dòng 1: tiêu đề kỳ; dòng 3 trở đi: bảng (lọc được).
    const ws = XLSX.utils.aoa_to_sheet([[s.dau], []]);
    if (s.rows.length) XLSX.utils.sheet_add_json(ws, s.rows, { origin: "A3", dateNF: "dd/mm/yyyy hh:mm" });
    else XLSX.utils.sheet_add_aoa(ws, [["(Không có dòng nào trong kỳ)"]], { origin: "A3" });
    if (s.rows.length) {
      const cot = Object.keys(s.rows[0]).length;
      ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 2, c: 0 }, e: { r: 2 + s.rows.length, c: cot - 1 } }) };
    }
    if (s.rong) ws["!cols"] = s.rong.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, s.ten.slice(0, 31));
  }
  XLSX.writeFile(wb, ten, { cellDates: true, compression: true });
}

const ctCot = (r: BcDaNhap | BcChoNhap): Row => ({
  "Nguồn": NGUON[r.nguon],
  "Mã phiếu": r.maPhieu,
  "Số chứng từ": r.soChungTu,
  "Ngày chứng từ": r.ngayChungTu ? fmtDate(r.ngayChungTu) : "",
  "Nhà cung ứng": r.ncc,
  "File chứng từ": r.fileName,
  "Người tải": r.taiBy,
  "Lúc tải": luc(r.taiAt),
});

export async function taiExcelNhap(k: BcKy, daNhap: BcDaNhap[], choNhap: BcChoNhap[]) {
  const ky = `${fmtDate(k.tu)} – ${fmtDate(k.den)}`;
  await ghiFile(tenFile("Nhap kho", k), [
    {
      ten: "Đã nhập kho",
      dau: `ĐÃ NHẬP KHO ${ky} — từng tem quét nhập kho trong kỳ (không tính điều chỉnh khi thay tem). ${daNhap.length} tem.`,
      rows: daNhap.map((r) => ({
        "Ngày nhập": luc(r.luc),
        "Người nhập": r.nguoi,
        "Mã tem": r.tem,
        "Mã SAP": r.ma,
        "Vật tư": r.ten,
        "Màu": r.mau,
        "PO": r.po,
        "SL nhập": r.sl,
        "ĐVT": r.dvt,
        "Vị trí": r.viTri,
        ...ctCot(r),
        "SL dòng trên chứng từ": r.slChungTu,
        "ĐVT chứng từ": r.dvtChungTu,
        "Ghi chú": r.ghiChu,
      })),
      rong: [16, 20, 11, 14, 36, 14, 14, 9, 6, 12, 22, 16, 18, 13, 26, 30, 20, 16, 12, 10, 20],
    },
    {
      ten: "Chờ nhập kho",
      dau: `CHỜ NHẬP KHO — dòng chứng từ tải lên tới ${fmtDate(k.den)} chưa nhập đủ (trạng thái tính tới lúc tải file). ${choNhap.length} dòng.`,
      rows: choNhap.map((r) => ({
        ...ctCot(r),
        "Dòng": r.thuTu,
        "PO": r.po,
        "Mã SAP": r.ma,
        "Vật tư": r.ten,
        "Màu": r.mau,
        "SL trên chứng từ": r.sl,
        "ĐVT": r.dvt,
        "Số tem đã in": r.soTem,
        "Tem đã nhập": r.soTemNhap,
        "SL đã nhập": r.thucNhap,
        "SL còn chờ": r.conCho,
        "Trạng thái": r.trangThai,
      })),
      rong: [14, 16, 18, 13, 26, 30, 20, 16, 6, 14, 14, 36, 14, 10, 6, 10, 10, 10, 10, 14],
    },
  ]);
}

export async function taiExcelXuat(k: BcKy, xuat: BcXuat[]) {
  const ky = `${fmtDate(k.tu)} – ${fmtDate(k.den)}`;
  const tong = new Map<string, { ma: string; ten: string; dvt: string; sl: number; tem: number; lan: Set<string> }>();
  for (const r of xuat) {
    const key = `${r.ma}|${r.dvt}`;
    const x = tong.get(key) || { ma: r.ma, ten: r.ten, dvt: r.dvt, sl: 0, tem: 0, lan: new Set<string>() };
    x.sl += r.sl || 0;
    x.tem++;
    if (r.noiNhan) x.lan.add(r.noiNhan);
    tong.set(key, x);
  }
  await ghiFile(tenFile("Xuat kho", k), [
    {
      ten: "Xuất kho (từng tem)",
      dau: `XUẤT KHO ${ky} — từng lượt quét xuất. ${xuat.length} lượt.`,
      rows: xuat.map((r) => ({
        "Ngày xuất": luc(r.luc),
        "Người xuất": r.nguoi,
        "Mã tem": r.tem,
        "Mã SAP": r.ma,
        "Vật tư": r.ten,
        "SL xuất": r.sl,
        "ĐVT": r.dvt,
        "Tồn sau": r.tonSau,
        "Vị trí": r.viTri,
        "Nơi nhận": r.noiNhan,
        "Yêu cầu xuất": r.maPhieu,
        "SO": r.so,
        "Project": r.project,
        "Số XK SAP": r.soXkSap,
        "Người tạo yêu cầu": r.ycBy,
        "Lúc tạo": luc(r.ycAt),
        "Người duyệt": r.duyetBy,
        "Lúc duyệt": luc(r.duyetAt),
        "Ghi chú": r.ghiChu,
      })),
      rong: [16, 20, 11, 14, 36, 9, 6, 9, 12, 18, 16, 16, 14, 14, 20, 16, 20, 16, 24],
    },
    {
      ten: "Tổng theo mã",
      dau: `TỔNG XUẤT THEO MÃ ${ky}.`,
      rows: [...tong.values()]
        .sort((a, b) => a.ma.localeCompare(b.ma))
        .map((x) => ({ "Mã SAP": x.ma, "Vật tư": x.ten, "ĐVT": x.dvt, "Tổng SL xuất": Math.round(x.sl * 1000) / 1000, "Số tem": x.tem, "Nơi nhận": [...x.lan].join(", ") })),
      rong: [14, 40, 6, 12, 8, 30],
    },
  ]);
}

// Lịch sử (26/11/2026, bạn chốt): chọn 1 loại → 1 sheet đúng cột của loại đó; "Tất cả" → mỗi loại có việc trong kỳ 1 sheet riêng
// (cột riêng từng loại) + sheet Tổng hợp (số việc theo phụ trách × loại).
export async function taiExcelLichSu(k: BcKy, ds: LichSuDong[], loc: string, chiLoai?: LichSuLoai) {
  const ky = `${fmtDate(k.tu)} – ${fmtDate(k.den)}`;
  const theoLoai = new Map<LichSuLoai, LichSuDong[]>();
  for (const r of ds) theoLoai.set(r.loai, [...(theoLoai.get(r.loai) || []), r]);
  const loais = (Object.keys(LICH_SU_TEN) as LichSuLoai[]).filter((l) => theoLoai.has(l) && (!chiLoai || l === chiLoai));
  const sheets: { ten: string; rows: Row[]; dau: string; rong?: number[] }[] = loais.map((l) => {
    const cot = COT_LICH_SU[l] || [];
    const rows = theoLoai.get(l) || [];
    return {
      ten: (l === "TAI_FILE" ? "Tải file (DM, tồn kho, VTM)" : LICH_SU_TEN[l]).replace(/[\\/?*:[\]]/g, "-"),
      dau: `${LICH_SU_TEN[l].toUpperCase()} ${ky}${loc ? ` — ${loc}` : ""}. ${rows.length} dòng, mới nhất trước.`,
      rows: rows.map((r) => ({ "Thời gian": luc(r.luc), "Phụ trách": r.nguoi, ...Object.fromEntries(cot.map((c) => [c.t, r.ct?.[c.k] ?? null])) })),
      rong: [16, 22, ...cot.map((c) => c.rong)],
    };
  });
  if (!chiLoai) {
    const theoNguoi = new Map<string, Map<LichSuLoai, number>>();
    for (const r of ds) {
      const n = r.nguoi || "(không rõ)";
      const m = theoNguoi.get(n) || new Map<LichSuLoai, number>();
      m.set(r.loai, (m.get(r.loai) || 0) + 1);
      theoNguoi.set(n, m);
    }
    sheets.unshift({
      ten: "Tổng hợp",
      dau: `LỊCH SỬ KHO VẬT TƯ ${ky}${loc ? ` — ${loc}` : ""} — số việc theo người phụ trách và loại. ${ds.length} việc; chi tiết từng loại ở các sheet sau.`,
      rows: [...theoNguoi.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([n, m]) => ({ "Phụ trách": n, ...Object.fromEntries(loais.map((l) => [LICH_SU_TEN[l], m.get(l) || null])), "Tổng": [...m.values()].reduce((s, v) => s + v, 0) })),
      rong: [24, ...loais.map(() => 14), 9],
    });
  }
  await ghiFile(tenFile(chiLoai ? `Lich su kho - ${khongDau(LICH_SU_TEN[chiLoai])}` : "Lich su kho", k), sheets);
}
// Tem ghi nhiều vị trí (26/11/2026): 1 sheet để kho chốt 1 vị trí (cột "Vị trí chốt" để trống điền tay); chốt xong quét cất kệ trên app.
export async function taiExcelNhieuViTri(ds: TemNhieuViTri[]) {
  const homNay = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const maxVt = Math.max(2, ...ds.map((r) => r.cacViTri.length));
  await ghiFile(`Tem nhieu vi tri ${homNay}.xlsx`, [
    {
      ten: "Tem nhiều vị trí",
      dau: `TEM ĐANG GHI NHIỀU VỊ TRÍ (1 tem chỉ được 1 vị trí) — ${ds.length} tem, ngày ${homNay.split("-").reverse().join("/")}. Ra kệ tìm cây, quét cất kệ trên app vào đúng ô là xong (tem tự rời danh sách).`,
      rows: ds.map((r) => ({
        "Mã tem": r.tem,
        "Mã SAP": r.ma,
        "Vật tư": r.ten,
        "Vị trí đang ghi": r.viTri,
        ...Object.fromEntries(Array.from({ length: maxVt }, (_, i) => [`Vị trí ${i + 1}`, r.cacViTri[i] || ""])),
        "Tồn": r.ton,
        "ĐVT": r.dvt,
        "Tình trạng": r.daNhap ? "Đã nhập kho" : "Chưa nhập kho",
        "Nguồn": r.nguon,
        "Ngày tạo tem": luc(r.taoLuc),
        "Giao dịch gần nhất": luc(r.gdCuoi),
        "Vị trí chốt": "",
      })),
      rong: [11, 14, 34, 26, ...Array.from({ length: maxVt }, () => 14), 10, 6, 14, 30, 16, 16, 14],
    },
  ]);
}
// Tab Kiểm kê (27/11/2026): tem còn hàng chưa có vị trí / đã có vị trí (kèm sheet tổng theo kệ → tầng/ô).
export async function taiExcelTemKiemKe(loai: "co" | "chua", ds: TemKiemKeXuat[], tong: TongTemKiemKe) {
  const homNay = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const ngay = homNay.split("-").reverse().join("/");
  const dong = (r: TemKiemKeXuat) => ({
    "Mã tem": r.tem,
    "Mã SAP": r.ma,
    "Vật tư": r.ten,
    ...(loai === "co" ? { "Kệ": r.ke, "Vị trí": r.viTri } : {}),
    "Tồn": r.ton,
    "ĐVT": r.dvt,
    "Nguồn tem": r.nguon,
    "Vị trí của mã trong tồn kho": r.viTriTonKho,
    "Người nhập": r.nguoiNhap,
    "Lúc nhập": luc(r.lucNhap),
    ...(loai === "chua" ? { "Vị trí cất": "" } : {}),
  });
  const kk = (k: KiemKeGanNhat | null) =>
    !k ? "Chưa kiểm" : k.status === "DONE" ? `Xong ${fmtDate(k.finishedAt || k.createdAt)}: đúng ${k.foundCount}/${k.expectedCount}, thiếu ${k.missingCount}, lạ ${k.extraCount}` : `Đang kiểm từ ${fmtDate(k.createdAt)} (đã quét ${k.daQuet}/${k.expectedCount})`;
  const keRows: Row[] = [];
  for (const k of tong.kes) {
    keRows.push({ "Kệ": k.ke, "Tầng / ô": "(cả kệ)", "Số tem": k.soTem, "Số mã SAP": k.soMa, "Kiểm kê gần nhất": kk(k.kiemKe) });
    for (const v of k.viTris) keRows.push({ "Kệ": k.ke, "Tầng / ô": v.viTri === k.ke ? `${k.ke} (không ghi tầng / ô)` : v.viTri, "Số tem": v.soTem, "Số mã SAP": v.soMa, "Kiểm kê gần nhất": kk(v.kiemKe) });
  }
  if (tong.nhieuViTri) {
    keRows.push({ "Kệ": "Nhiều vị trí", "Tầng / ô": "(cả nhóm)", "Số tem": tong.nhieuViTri.soTem, "Số mã SAP": tong.nhieuViTri.soMa, "Kiểm kê gần nhất": "" });
    for (const v of tong.nhieuViTri.viTris) keRows.push({ "Kệ": "Nhiều vị trí", "Tầng / ô": v.viTri, "Số tem": v.soTem, "Số mã SAP": v.soMa, "Kiểm kê gần nhất": "" });
  }
  const tomTat = `Tem còn hàng ${tong.tong} · đã có vị trí ${tong.coViTri} · chưa có vị trí ${tong.chuaViTri} — ngày ${ngay}`;
  await ghiFile(loai === "chua" ? `Tem chua co vi tri ${homNay}.xlsx` : `Tem theo ke ${homNay}.xlsx`, [
    loai === "chua"
      ? {
          ten: "Tem chưa có vị trí",
          dau: `TEM CÒN HÀNG CHƯA CÓ VỊ TRÍ — ${ds.length} tem. ${tomTat}. Ra kho tìm cây, quét cất kệ trên app là tem có vị trí.`,
          rows: ds.map(dong),
          rong: [11, 14, 34, 10, 6, 36, 22, 22, 16, 14],
        }
      : {
          ten: "Tem theo kệ",
          dau: `TEM CÒN HÀNG ĐÃ CÓ VỊ TRÍ — ${ds.length} tem. ${tomTat}.`,
          rows: ds.map(dong),
          rong: [11, 14, 34, 12, 18, 10, 6, 36, 22, 22, 16],
        },
    { ten: "Tổng theo kệ", dau: `TỔNG TEM CÒN HÀNG THEO KỆ — ${tomTat}`, rows: keRows, rong: [16, 26, 10, 12, 52] },
  ]);
}
const khongDau = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[\\/?*:"<>|()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
