// Chia số yêu cầu của 1 mã theo NGÀY NHẬP còn tồn (03/12/2026) — dùng chung máy chủ (lưu lúc duyệt) và trình duyệt (xem trước,
// sửa). Ngày cũ lấy trước; tồn không đủ thì phần còn lại là dòng ngày "" (thiếu). Không cộng dồn các ngày thành 1 dòng.
// Test: tests/kho/chia-ngay.test.mjs.

export type TonNgay = { ngay: string; ton: number };
export type ChiaNgay = { ngay: string; sl: number };

const r3 = (n: number) => Math.round(n * 1000) / 1000;
export const NGAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// can: số cần chia (tổng yêu cầu của mã); tonNgay: tồn theo ngày nhập (thứ tự bất kỳ, ngày trùng thì cộng).
export function chiaTheoNgay(can: number, tonNgay: TonNgay[]): ChiaNgay[] {
  const gop = new Map<string, number>();
  for (const t of tonNgay) if (t && NGAY_RE.test(t.ngay) && t.ton > 0.0005) gop.set(t.ngay, r3((gop.get(t.ngay) || 0) + t.ton));
  const out: ChiaNgay[] = [];
  let con = r3(Math.max(0, can || 0));
  for (const ngay of [...gop.keys()].sort()) {
    if (con <= 0.0005) break;
    const lay = r3(Math.min(con, gop.get(ngay)!));
    out.push({ ngay, sl: lay });
    con = r3(con - lay);
  }
  if (con > 0.0005) out.push({ ngay: "", sl: con });
  return out;
}

// Kiểm cách chia người duyệt sửa: mỗi dòng ngày hợp lệ ("" = thiếu), số > 0, không trùng ngày, tổng = số yêu cầu. Trả lỗi hoặc
// danh sách đã chuẩn (sắp theo ngày, thiếu cuối).
export function kiemChiaNgay(can: number, ds: unknown): { loi: string } | { ds: ChiaNgay[] } {
  if (!Array.isArray(ds) || !ds.length) return { loi: "Chưa có dòng ngày nhập nào" };
  const thay = new Set<string>();
  const out: ChiaNgay[] = [];
  for (const x of ds.slice(0, 50)) {
    const ngay = String((x && (x as ChiaNgay).ngay) || "").trim();
    const sl = r3(Number((x && (x as ChiaNgay).sl) ?? NaN));
    if (ngay && !NGAY_RE.test(ngay)) return { loi: `Ngày nhập không hợp lệ: ${ngay}` };
    if (!Number.isFinite(sl) || sl <= 0) return { loi: "Số lượng từng ngày phải lớn hơn 0" };
    if (thay.has(ngay)) return { loi: ngay ? `Trùng ngày nhập ${ngay}` : "Chỉ 1 dòng thiếu" };
    thay.add(ngay);
    out.push({ ngay, sl });
  }
  const tong = r3(out.reduce((n, x) => n + x.sl, 0));
  if (Math.abs(tong - r3(can)) > 0.0005) return { loi: `Tổng các ngày (${tong}) phải bằng số yêu cầu (${r3(can)})` };
  return { ds: out.sort((a, b) => (a.ngay === "" ? 1 : b.ngay === "" ? -1 : a.ngay.localeCompare(b.ngay))) };
}

// Dùng cách chia đã lưu nếu còn khớp số yêu cầu (dòng không bị sửa sau đó); không thì chia lại theo tồn hiện tại.
export function chonChiaNgay(can: number, daLuu: ChiaNgay[] | undefined, tonNgay: TonNgay[]): { ds: ChiaNgay[]; daLuu: boolean } {
  if (daLuu && daLuu.length) {
    const k = kiemChiaNgay(can, daLuu);
    if ("ds" in k) return { ds: k.ds, daLuu: true };
  }
  return { ds: chiaTheoNgay(can, tonNgay), daLuu: false };
}

// Cách chia kèm số ĐÃ XUẤT từng ngày (chi tiết phiếu, phiếu in, app kho). xuat: lượt xuất theo phiếu, gom theo ngày nhập của tem.
// - Cách chia đã lưu còn khớp → giữ; kho xuất từ ngày ngoài cách chia → lấy bớt dòng thiếu sang ngày đó, phần dư hiện dòng sl 0.
// - Phải chia lại (số yêu cầu đổi sau duyệt) mà đã có xuất → giữ các ngày đã xuất, chỉ chia phần còn lại theo tồn hiện tại.
export type ChiaNgayXuat = ChiaNgay & { daXuat: number };
export function chiaCoXuat(can: number, daLuu: ChiaNgay[] | undefined, tonNgay: TonNgay[], xuat: ChiaNgay[]): { ds: ChiaNgayXuat[]; daLuu: boolean } {
  const x = new Map<string, number>();
  for (const r of xuat || []) if (r && NGAY_RE.test(r.ngay) && r.sl > 0.0005) x.set(r.ngay, r3((x.get(r.ngay) || 0) + r.sl));
  const ngayX = [...x.keys()].sort();
  const c = chonChiaNgay(can, daLuu, tonNgay);
  let ds: ChiaNgay[];
  if (c.daLuu || !ngayX.length) ds = c.ds.map((r) => ({ ...r }));
  else {
    ds = [];
    let con = r3(Math.max(0, can || 0));
    for (const ngay of ngayX) {
      const lay = r3(Math.min(con, x.get(ngay)!));
      if (lay > 0.0005) ds.push({ ngay, sl: lay });
      con = r3(con - lay);
    }
    for (const r of chiaTheoNgay(con, tonNgay)) {
      const co = ds.find((d) => d.ngay === r.ngay);
      if (co) co.sl = r3(co.sl + r.sl);
      else ds.push({ ...r });
    }
  }
  for (const ngay of ngayX) {
    if (ds.some((d) => d.ngay === ngay)) continue;
    const thieu = ds.find((d) => d.ngay === "");
    const lay = thieu ? r3(Math.min(thieu.sl, x.get(ngay)!)) : 0;
    if (thieu) thieu.sl = r3(thieu.sl - lay);
    ds.push({ ngay, sl: lay });
  }
  return {
    ds: ds
      .filter((d) => d.sl > 0.0005 || x.has(d.ngay))
      .sort((a, b) => (a.ngay === "" ? 1 : b.ngay === "" ? -1 : a.ngay.localeCompare(b.ngay)))
      .map((d) => ({ ...d, daXuat: d.ngay ? x.get(d.ngay) || 0 : 0 })),
    daLuu: c.daLuu,
  };
}
