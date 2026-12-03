"use client";

import { useEffect, useState } from "react";
import { NhapInv, NhapInvDong, NhapInvTem, baoThieuInv, fetchNhapInv, fmtDateTime, fmtQty, nhapInv } from "./khoApi";
import { laFt2, laMet, laYard, mSangYd, soTrenFile, thieuTheoFile, ydSangM } from "./khoDonVi";

// Nhập số thực tế theo invoice / phiếu nhập (31/10/2026) — phần tính toán dùng chung cho app (KhoMobileNhapInvoice) và web
// (KhoNhapThucTeWeb). Mỗi ô = 1 tem đã in, hoặc 1 cây của dòng chưa in tem (số ô = số tem dự kiến; lưu là tạo tem "chưa in"
// rồi nhập kho luôn, bên kho in sau). Ô để trống lúc mở (số có sẵn làm gợi ý), phải điền đủ mọi ô mới lưu được; 0 = không có
// hàng (tem không nhập / không tạo tem). Tem đã nhập: ô hiện số đã nhập, sửa được (hỏi lại, ghi đè). Tem bên kia vừa đổi thì
// máy chủ không lưu tem đó, báo ai đổi thành bao nhiêu.
// 2/11/2026: mỗi ô có 2 ô Mét / Yard (khoDonVi) — vals giữ số mét (số được lưu), yd giữ chữ ô Yard; gõ ô nào ô kia tự đổi.
// Thiếu / thừa theo đơn vị trên file. 4/11/2026: dòng file ghi FT2 chỉ 1 ô FT2 (vals giữ số ft2), so thiếu / thừa bằng ft2.
// 2/11/2026 (sau): không cho nhập thiếu, bỏ "0 = không có hàng". Lưu theo từng dòng: dòng điền đủ ô và đủ / dư số trên file thì
// lưu; dòng thiếu hoặc còn ô trống thì chưa lưu (giữ số đã gõ), liệt kê ở khung đỏ "Không đủ số lượng" ngay trên nút Nhập.
// Dòng PCS, KG… không so được với file thì không chặn.

export const soNhap = (raw: string) => {
  const t = raw.trim().replace(/\s/g, "").replace(",", ".");
  return t && /^\d+(\.\d+)?$/.test(t) ? Math.round(Number(t) * 1000) / 1000 : null;
};
export const soText = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
// "Nhập 5 tem", "Sửa 1 tem", "Nhập 5 tem, sửa 1 tem".
const viecLam = (moi: number, sua: number) => [moi ? `Nhập ${moi} tem` : "", sua ? `${moi ? "sửa" : "Sửa"} ${sua} tem` : ""].filter(Boolean).join(", ");

// 1 ô thực tế: tem đã in, hoặc cây thứ `cay` của dòng chưa in tem (tem = null).
export type O = { key: string; thuTu: number; cay: number; tem: NhapInvTem | null };
export const oCua = (d: NhapInvDong): O[] =>
  d.tems.length
    ? d.tems.map((t, i) => ({ key: t.id, thuTu: d.thuTu, cay: i + 1, tem: t }))
    : Array.from({ length: Math.max(1, d.soTemDuKien || 1) }, (_, i) => ({ key: `m:${d.thuTu}:${i + 1}`, thuTu: d.thuTu, cay: i + 1, tem: null }));

// trong = chưa gõ; v = số đọc được; doi = sẽ lưu (chưa nhập có số / tem đã nhập đổi số).
export type Ket = { trong: boolean; v: number | null; loi: string | null; doi: boolean };
function ket(o: O, text: string): Ket {
  const s = text.trim();
  if (!s) return { trong: true, v: null, loi: null, doi: false };
  const v = soNhap(s);
  if (v == null) return { trong: false, v: null, loi: "Số không hợp lệ", doi: false };
  if (v <= 0) return { trong: false, v, loi: "Phải lớn hơn 0", doi: true };
  const t = o.tem;
  if (t?.daNhap) {
    if (v < t.toiThieu - 0.0005) return { trong: false, v, loi: `Đã xuất ${fmtQty(t.toiThieu)}`, doi: true };
    return { trong: false, v, loi: null, doi: Math.abs(v - t.daNhap.soLuong) > 0.0005 };
  }
  return { trong: false, v, loi: v > 1e9 ? "Số quá lớn" : null, doi: true };
}
// Giá trị ô lúc mở / sau khi lưu: tem đã nhập = số đã nhập; ô chưa lưu (dòng thiếu, chưa đủ ô) giữ số vừa gõ; dòng đã báo thiếu
// (9/11/2026) điền sẵn số kho đã đếm lúc báo.
const dauVao = (d: NhapInv, giu: Record<string, string> = {}) =>
  Object.fromEntries(
    d.dong.flatMap((dg) =>
      oCua(dg).map((o) => [
        o.key,
        o.tem?.daNhap ? soText(o.tem.daNhap.soLuong) : giu[o.key] ?? (dg.baoThieu?.so[o.key] != null ? soText(dg.baoThieu.so[o.key]) : ""),
      ])
    )
  );
// Đơn vị đã chọn lúc báo thiếu → chọn sẵn khi mở lại.
const dvVao = (d: NhapInv) => Object.fromEntries(d.dong.filter((dg) => dg.baoThieu?.dvt).map((dg) => [dg.thuTu, dg.baoThieu!.dvt]));
// Ô Yard theo số mét (chữ không đọc được thì để trống).
const ydCua = (metText: string) => {
  const v = soNhap(metText);
  return v == null ? "" : soText(mSangYd(v));
};
const ydVao = (vals: Record<string, string>) => Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, ydCua(v)]));

// Dòng file ghi FT2 (4/11/2026): 1 ô FT2, không có Yard. Dòng không có đơn vị trên file thì theo đơn vị trên tem.
export const dongFt2 = (d: NhapInvDong) => (d.dvtGoc || d.dvt ? laFt2(d.dvtGoc || d.dvt) : d.tems.some((t) => laFt2(t.dvt)));
// Đơn vị nhập của 1 dòng (7/11/2026, nút Đổi đơn vị): "M" = 2 ô Mét / Yard (lưu mét), "FT2", hoặc đơn vị khác (PRS, PAA, KG…) =
// 1 ô đúng đơn vị đó, lưu không quy đổi. Mặc định: file ghi M / YD (hoặc không ghi) → Mét / Yard; FT2 → FT2; khác → đơn vị file.
const dvKhoa = (v: string | null | undefined) => String(v || "").toUpperCase().replace(/[\s.]/g, "");
export function donViMacDinh(d: NhapInvDong): string {
  // Dòng đã nhập kho: theo đơn vị đã lưu trên tem (người nhập đã chọn lúc nhập).
  const daNhap = d.tems.find((t) => t.daNhap && t.dvt);
  if (daNhap) {
    const u = dvKhoa(daNhap.dvt);
    return laFt2(u) ? "FT2" : laMet(u) || laYard(u) ? "M" : u;
  }
  if (dongFt2(d)) return "FT2";
  const u = dvKhoa(soTrenFile(d).dvt || d.tems[0]?.dvt);
  return !u || laMet(u) || laYard(u) ? "M" : u;
}
const DV_THUONG = ["FT2", "PRS", "PAA", "PCS", "KG", "ROLL", "SET", "SHEET", "SF", "CONE", "GROSS"];
// Nút Đổi đơn vị: danh sách = đơn vị file (gợi ý, đầu danh sách) → Mét / Yard → đơn vị thường gặp → "Đơn vị khác…" (gõ tay).
export function DonViChon({ d, value, onChange, disabled, className = "" }: { d: NhapInvDong; value: string; onChange: (v: string) => void; disabled?: boolean; className?: string }) {
  const file = dvKhoa(soTrenFile(d).dvt);
  const goiY = file && !laMet(file) && !laYard(file) ? (laFt2(file) ? "FT2" : file) : "M";
  const ds = [...new Set([goiY, "M", ...DV_THUONG, value])].filter(Boolean);
  const ten = (u: string) => (u === "M" ? "Mét / Yard" : u) + (u === goiY && u !== "M" ? " (file)" : "");
  return (
    <select
      value={value}
      disabled={disabled}
      aria-label={`Đổi đơn vị ${d.ma}`}
      title="Đổi đơn vị nhập của dòng này"
      onChange={(e) => {
        if (e.target.value !== "__khac") return onChange(e.target.value);
        const u = dvKhoa(prompt("Gõ đơn vị (VD PRS, KG, ROLL):") || "");
        if (/^[A-Z0-9%"/+-]{1,12}$/.test(u)) onChange(laMet(u) || laYard(u) ? "M" : u);
      }}
      className={className}
    >
      {ds.map((u) => (
        <option key={u} value={u}>
          {ten(u)}
        </option>
      ))}
      <option value="__khac">Đơn vị khác…</option>
    </select>
  );
}

// Thiếu / thừa của cả dòng theo đơn vị trên file: undefined = chưa gõ ô nào; null = không so được (PCS, KG… hoặc file không có số).
export type ThieuKq = { thieu: number; dv: string } | null | undefined;
// Dòng chưa lưu được: thiếu so với file, hoặc còn ô chưa có số (đã gõ ô khác).
// thieu: dòng điền đủ ô mà vẫn thiếu (báo thiếu lên nhóm được).
export type KhongDu = { thuTu: number; ma: string; text: string; thieu?: boolean };
// 9/11/2026: dòng thiếu không lưu được → nút "Báo thiếu lên nhóm" gửi nhóm Zalo kho ngay (onBao).
export function KhongDuBox({ ds, onBao, busy }: { ds: KhongDu[]; onBao?: () => void; busy?: boolean }) {
  if (!ds.length) return null;
  const soBao = ds.filter((x) => x.thieu).length;
  return (
    <div role="alert" className="rounded-xl border-2 border-[#E5484D] bg-[#FFF1F1] px-3.5 py-2.5 text-[#8E1B1B]">
      <p className="text-[15px] font-bold">Không đủ số lượng, {ds.length === 1 ? "dòng này" : `${ds.length} dòng này`} chưa lưu được</p>
      <ul className="mt-1 space-y-0.5 text-[13.5px] leading-snug">
        {ds.map((x) => (
          <li key={x.thuTu}>
            <b>{x.ma}</b>: {x.text}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[12.5px] text-[#A23A3A]">Nhập đủ hoặc dư số trên file (hoặc số nhận đã xác nhận) mới lưu được. Các dòng khác vẫn lưu bình thường.</p>
      {onBao && soBao > 0 && (
        <>
          <button
            type="button"
            onClick={onBao}
            disabled={busy}
            className="mt-2.5 min-h-11 w-full rounded-xl bg-[#B42318] px-4 text-[15px] font-bold text-white hover:bg-[#9B1C14] disabled:opacity-60"
          >
            {busy ? "Đang gửi…" : `Báo thiếu lên nhóm (${soBao} dòng)`}
          </button>
          <p className="mt-1.5 text-[12.5px] text-[#A23A3A]">Gửi nhóm Zalo kho số đã đếm. Dòng thiếu chưa lưu vào kho; số đã gõ được giữ lại để nhập sau khi xử lý.</p>
        </>
      )}
    </div>
  );
}
export function ThieuThua({ t }: { t: ThieuKq }) {
  if (t === undefined) return null;
  if (t === null) return <span className="text-[#8A958F]">—</span>;
  if (Math.abs(t.thieu) <= 0.005) return <span className="font-bold text-[#1E7B4A]">Đủ</span>;
  const so = (
    <span className="block tabular-nums">
      {fmtQty(Math.abs(t.thieu))} <span className="text-[0.85em] font-semibold">{t.dv}</span>
    </span>
  );
  return t.thieu > 0 ? (
    <span className="font-bold leading-tight text-[#B42318]">Thiếu {so}</span>
  ) : (
    <span className="font-bold leading-tight text-[#B45309]">Thừa {so}</span>
  );
}

// baoXong: báo ra ngoài sau mỗi lần lưu (app: thanh thông báo).
export function useNhapThucTe(id: string, baoXong?: (text: string, loi: boolean) => void) {
  const [data, setData] = useState<NhapInv | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [yd, setYd] = useState<Record<string, string>>({});
  // Đơn vị người nhập đổi theo dòng (thứ tự dòng → "M" | "FT2" | "PRS"…); không có = mặc định của dòng.
  const [dvChon, setDvChon] = useState<Record<number, string>>({});
  // Lỗi máy chủ trả về: theo mã tem, hoặc "dong:<thứ tự>" cho cả dòng chưa in tem.
  const [loiO, setLoiO] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [bao, setBao] = useState<{ text: string; loi?: boolean } | null>(null);
  useEffect(() => {
    fetchNhapInv(id)
      .then((d) => {
        setData(d);
        const v = dauVao(d);
        setVals(v);
        setYd(ydVao(v));
        setDvChon(dvVao(d));
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được invoice"));
  }, [id]);

  const os = data ? data.dong.flatMap(oCua) : [];
  const kets = new Map(os.map((o) => [o.key, ket(o, vals[o.key] ?? "")]));
  const k = (o: O) => kets.get(o.key)!;
  const soLoi = os.filter((o) => k(o).loi).length;

  const donVi = (d: NhapInvDong) => dvChon[d.thuTu] ?? donViMacDinh(d);
  // Thiếu / thừa theo đơn vị trên file; file ghi yard thì cộng theo ô Yard (khỏi lệch do làm tròn). Đơn vị đã chọn khác Mét / Yard:
  // chỉ so khi trùng đơn vị file.
  // Đã xác nhận nhận thiếu (9/11/2026): so với số nhận thay số trên file.
  const thieuCua = (d: NhapInvDong): ThieuKq => {
    const f0 = soTrenFile(d);
    const f = d.nhanThieu ? { sl: d.nhanThieu.sl, dvt: f0.dvt } : f0;
    if (f.sl == null) return null;
    const os2 = oCua(d);
    const vs = os2.map((o) => kets.get(o.key)?.v ?? null);
    if (vs.every((v) => v == null)) return undefined;
    const tongMet = vs.reduce<number>((s, v) => s + (v ?? 0), 0);
    const dv = donVi(d);
    if (dv !== "M") return dv === dvKhoa(f.dvt) || (dv === "FT2" && laFt2(f.dvt)) ? { thieu: Math.round((f.sl - tongMet) * 100) / 100, dv: f.dvt || dv } : null;
    const tongYd = os2.reduce((s, o, i) => s + (vs[i] == null ? 0 : (soNhap(yd[o.key] ?? "") ?? mSangYd(vs[i] as number))), 0);
    return thieuTheoFile(f, tongMet, tongYd);
  };
  // Dòng nào lưu được: mọi ô có số, không ô sai, không thiếu so với file (không so được thì thôi).
  const khongDu: KhongDu[] = [];
  const dongLuu = new Set<number>();
  for (const d of data?.dong || []) {
    const oD = oCua(d);
    if (oD.some((o) => k(o).loi) || !oD.some((o) => k(o).doi)) continue;
    const trong = oD.filter((o) => k(o).trong).length;
    if (trong) {
      khongDu.push({ thuTu: d.thuTu, ma: d.ma, text: `còn ${trong} ô chưa có số` });
      continue;
    }
    const t = thieuCua(d);
    if (t && t.thieu > 0.005) {
      const muc = d.nhanThieu ? d.nhanThieu.sl : soTrenFile(d).sl;
      khongDu.push({
        thuTu: d.thuTu,
        ma: d.ma,
        text: `${d.nhanThieu ? "số nhận đã xác nhận" : "trên file"} ${fmtQty(muc)} ${t.dv}, nhập ${fmtQty((muc ?? 0) - t.thieu)} ${t.dv}, thiếu ${fmtQty(t.thieu)} ${t.dv}`,
        thieu: true,
      });
      continue;
    }
    dongLuu.add(d.thuTu);
  }
  const duoc = (o: O) => dongLuu.has(o.thuTu) && k(o).doi && !k(o).loi;
  const guiMoi = os.filter((o) => o.tem && !o.tem.daNhap && duoc(o));
  const guiSua = os.filter((o) => o.tem?.daNhap && duoc(o));
  const guiTao = os.filter((o) => !o.tem && duoc(o));
  const soMoi = guiMoi.length + guiTao.length;
  const coTheLuu = !!data && soMoi + guiSua.length > 0 && !busy;
  const maDong = (thuTu: number) => data?.dong.find((d) => d.thuTu === thuTu)?.ma || "";
  const tenLoi = (key: string) =>
    key.startsWith("dong:") ? `${maDong(Number(key.slice(5)))} (dòng chưa in tem)` : `${data?.dong.find((d) => d.tems.some((t) => t.id === key))?.ma || key} (${key})`;
  const loiCua = (o: O) => loiO[o.key] || (!o.tem ? loiO[`dong:${o.thuTu}`] : undefined);

  // Gõ ô Mét → ô Yard tự đổi; gõ ô Yard → số mét (được lưu) tự đổi, chữ sai giữ nguyên để báo "Số không hợp lệ".
  function datGiaTri(o: O, v: string) {
    setVals((x) => ({ ...x, [o.key]: v }));
    setYd((x) => ({ ...x, [o.key]: ydCua(v) }));
    boLoi(o);
  }
  function datYard(o: O, v: string) {
    const so = soNhap(v);
    setYd((x) => ({ ...x, [o.key]: v }));
    setVals((x) => ({ ...x, [o.key]: !v.trim() ? "" : so == null ? v : soText(ydSangM(so)) }));
    boLoi(o);
  }
  function boLoi(o: O) {
    const bo = [o.key, `dong:${o.thuTu}`].filter((x) => loiO[x]);
    if (bo.length)
      setLoiO((x) => {
        const n = { ...x };
        bo.forEach((b) => delete n[b]);
        return n;
      });
  }

  async function luu() {
    if (!coTheLuu || !data) return;
    const khac = guiMoi.filter((o) => o.tem!.soLuong != null && Math.abs((k(o).v ?? 0) - (o.tem!.soLuong as number)) > 0.0005);
    const ds = (list: O[], f: (o: O) => string) => list.slice(0, 4).map(f).join("; ") + (list.length > 4 ? "; …" : "");
    const dongTao = [...new Set(guiTao.map((o) => o.thuTu))];
    const hoi = [
      guiTao.length ? `${guiTao.length} tem mới cho ${dongTao.length} dòng chưa in tem (${dongTao.map(maDong).slice(0, 4).join(", ")}${dongTao.length > 4 ? ", …" : ""}): nhập kho luôn, bên kho in tem sau.` : "",
      khac.length ? `${khac.length} tem khác số có sẵn: ${ds(khac, (o) => `${maDong(o.thuTu)} có sẵn ${fmtQty(o.tem!.soLuong)}, nhập ${fmtQty(k(o).v)}`)}` : "",
      guiSua.length ? `${guiSua.length} tem sửa số đã nhập (ghi đè, tồn kho đổi theo): ${ds(guiSua, (o) => `${maDong(o.thuTu)} ${fmtQty(o.tem!.daNhap?.soLuong)} → ${fmtQty(k(o).v)}`)}` : "",
      khongDu.length ? `${khongDu.length} dòng không đủ số lượng (${khongDu.slice(0, 4).map((x) => x.ma).join(", ")}${khongDu.length > 4 ? ", …" : ""}): chưa lưu.` : "",
    ].filter(Boolean);
    if (hoi.length && !confirm(`${hoi.join("\n")}\n\n${viecLam(soMoi, guiSua.length)}?`)) return;
    setBusy(true);
    setBao(null);
    try {
      const r = await nhapInv(
        data.phieu.id,
        [
          ...guiMoi.map((o) => ({ temId: o.key, soLuong: k(o).v as number, thay: { soLuong: o.tem!.soLuong, nhapTotal: 0 }, sua: false })),
          ...guiSua.map((o) => ({ temId: o.key, soLuong: k(o).v as number, thay: { soLuong: o.tem!.soLuong, nhapTotal: o.tem!.nhapTotal }, sua: true })),
        ],
        note.trim(),
        dongTao.map((tt) => ({ thuTu: tt, soLuong: guiTao.filter((o) => o.thuTu === tt).map((o) => k(o).v as number) })),
        Object.fromEntries(data.dong.map((d) => [d.thuTu, donVi(d)]))
      );
      const hong = r.ketQua.filter((x) => !x.ok);
      setLoiO(Object.fromEntries(hong.map((x) => [x.temId || `dong:${x.thuTu}`, x.error || "Chưa lưu được"])));
      setData(r.phieu);
      const v = dauVao(r.phieu, vals);
      setVals(v);
      setYd(ydVao(v));
      const text = `Đã nhập ${r.daNhap} tem${r.daTao ? ` (${r.daTao} tem mới, chưa in)` : ""}${r.daSua ? `, sửa ${r.daSua} tem` : ""}.${
        hong.length ? ` ${hong.length} mục chưa lưu, xem báo ở trên.` : ""
      }`;
      setBao({ text, loi: hong.length > 0 });
      baoXong?.(text, hong.length > 0 && !r.daNhap && !r.daSua);
    } catch (e) {
      setBao({ loi: true, text: e instanceof Error ? e.message : "Không lưu được. Kiểm tra mạng rồi bấm lại." });
    } finally {
      setBusy(false);
    }
  }

  // Báo thiếu lên nhóm (9/11/2026): các dòng điền đủ ô mà vẫn thiếu → máy chủ lưu tạm số từng ô + gửi nhóm Zalo kho ngay.
  async function baoThieu() {
    if (!data || busy) return;
    const ds = khongDu.filter((x) => x.thieu);
    if (!ds.length) return;
    if (!confirm(`Báo thiếu lên nhóm Zalo kho ${ds.length} dòng (${ds.map((x) => x.ma).slice(0, 4).join(", ")}${ds.length > 4 ? ", …" : ""})? Các dòng này chưa lưu vào kho.`)) return;
    setBusy(true);
    setBao(null);
    try {
      const r = await baoThieuInv(data.phieu.id, {
        dong: ds.map((x) => {
          const d = data.dong.find((dg) => dg.thuTu === x.thuTu)!;
          return { thuTu: x.thuTu, so: Object.fromEntries(oCua(d).map((o) => [o.key, k(o).v ?? 0])), dvt: donVi(d) };
        }),
        ghiChu: note.trim(),
      });
      setData(r.data);
      const text = r.gui
        ? `Đã báo thiếu ${r.gui} dòng lên nhóm Zalo kho.${r.trung ? ` ${r.trung} dòng đã báo trước đó với cùng số, không gửi lại.` : ""}`
        : `Các dòng này đã báo với cùng số, không gửi lại.`;
      setBao({ text, loi: false });
      baoXong?.(text, false);
    } catch (e) {
      setBao({ loi: true, text: e instanceof Error ? e.message : "Không báo được. Kiểm tra mạng rồi bấm lại." });
    } finally {
      setBusy(false);
    }
  }
  // "Đã báo thiếu lúc 15:41 09/11/2026, NGUYỄN VĂN A" của 1 dòng (null = chưa báo).
  const daBao = (d: NhapInvDong) => (d.baoThieu ? `Đã báo thiếu lúc ${fmtDateTime(d.baoThieu.luc)}${d.baoThieu.by ? `, ${d.baoThieu.by}` : ""}` : null);

  const tems = data ? data.dong.flatMap((d) => d.tems) : [];
  return {
    baoThieu,
    daBao,
    data,
    error,
    vals,
    yd,
    datGiaTri,
    datYard,
    donVi,
    doiDonVi: (d: NhapInvDong, u: string) => setDvChon((x) => ({ ...x, [d.thuTu]: u })),
    thieuCua,
    khongDu,
    dongThieu: (d: NhapInvDong) => khongDu.some((x) => x.thuTu === d.thuTu),
    loiO,
    loiCua,
    tenLoi,
    note,
    setNote,
    busy,
    bao,
    kets,
    k,
    luu,
    coTheLuu,
    soTem: tems.length,
    daNhapN: tems.filter((t) => t.daNhap).length,
    chuaInN: data ? data.dong.filter((d) => !d.tems.length).length : 0,
    hint: !data ? "" : soLoi ? `${soLoi} ô sai, sửa lại` : "",
    nutLuu: soMoi + guiSua.length ? viecLam(soMoi, guiSua.length) + (khongDu.length ? ` (${khongDu.length} dòng chưa đủ, chưa lưu)` : "") : "Nhập",
  };
}

// 1 ô thực tế = 2 ô chồng nhau: số bên trái, đơn vị bên phải ("Mét" trên, "Yard" dưới); dòng FT2 chỉ 1 ô "FT2". attr: thuộc
// tính đánh dấu ô Mét (Enter nhảy sang ô Mét của tem kế tiếp), ô Yard mang thêm "-yd".
export function OMetYard({
  met,
  yard,
  onMet,
  onYard,
  ft2,
  don,
  attr,
  okey,
  phMet,
  phYard,
  inputCls,
  dvCls,
  disabled,
  invalid,
  label,
}: {
  met: string;
  yard: string;
  onMet: (v: string) => void;
  onYard: (v: string) => void;
  ft2?: boolean;
  don?: string; // 7/11/2026: 1 ô theo đơn vị này (PRS, KG…); không có = Mét / Yard (hoặc FT2)
  attr: string;
  okey: string;
  phMet?: string;
  phYard?: string;
  inputCls: string;
  dvCls: string;
  disabled?: boolean;
  invalid?: boolean;
  label: string;
}) {
  const sang = (el: HTMLInputElement) => {
    const all = Array.from(document.querySelectorAll<HTMLInputElement>(`input[${attr}],input[${attr}-yd]`));
    const next = all.slice(all.indexOf(el) + 1).find((x) => x.hasAttribute(attr));
    if (next) next.focus();
    else el.blur();
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      sang(e.currentTarget);
    }
  };
  const chung = { inputMode: "decimal" as const, enterKeyHint: "next" as const, disabled, onKeyDown, "aria-invalid": invalid, style: { outline: "none" } };
  const mot = don || (ft2 ? "FT2" : "");
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        <input {...chung} {...{ [attr]: okey }} value={met} onChange={(e) => onMet(e.target.value)} placeholder={phMet} aria-label={`${label}, ${mot || "mét"}`} className={inputCls} />
        <span className={`${dvCls} truncate`} title={mot || "Mét"}>
          {mot || "Mét"}
        </span>
      </div>
      {!mot && (
        <div className="flex items-center gap-1">
          <input {...chung} {...{ [`${attr}-yd`]: okey }} value={yard} onChange={(e) => onYard(e.target.value)} placeholder={phYard} aria-label={`${label}, yard`} className={inputCls} />
          <span className={dvCls}>Yard</span>
        </div>
      )}
    </div>
  );
}
