"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import { FileNhapDong, fetchFileNhap, fmtDateTime, fmtQty, nccText, ngayGach, suaFileNhap } from "./khoApi";
import { CODE } from "./khoFonts";
import { so } from "./khoNhapExcel";
import { laFt2, mSangYd, soTrenFileText, thieuTheoFile, ydSangM } from "./khoDonVi";
import { Bao, Modal, Spin } from "./KhoPhieuXuatView";
import { BTN_LINE, BTN_MAIN, CARD, CardHead, FilterSelect, SearchBox, TH, NgayInput } from "./KhoWebUi";

// File nhập (nút cạnh "Dán dữ liệu" ở tab Phiếu nhập) và File chuẩn (menu trái) — 31/10/2026. Cùng 1 bảng: mỗi tem của phiếu
// nhập (dán dữ liệu + tải chứng từ NCU) là 1 dòng, cột như file kho đang dùng + mã phiếu, ngày dạng 31-10-2026; STT 1, 2, 3…
// từ trên xuống (phiếu mới nhất trước, trong phiếu theo thứ tự dòng dán), Excel cùng thứ tự. File nhập sửa được SL THỰC TẾ
// từng tem (người dán / tải + nhóm quản trị; tem đã nhập kho thì tồn kho đổi theo), bấm Lưu 1 lần = 1 thông báo. File chuẩn
// chỉ xem, lọc rồi tải Excel đúng phần đang lọc.
// 31/10/2026 (sau): SL TRÊN FILE / SL THỰC TẾ / SL THIẾU (theo dòng file: thiếu = file − đã nhập, tính ngay; dư ghi "Dư") +
// các cột của file chứng từ; ~22 cột cuộn ngang, ghim STT / mã phiếu / mã SAP. Số theo dòng file gộp ô ở File nhập, File
// chuẩn + Excel chỉ ghi ở tem đầu của dòng. Lưu kèm số màn hình thấy lúc mở — bên kia (app / web khác) vừa đổi thì không ghi đè.
// 2/11/2026: SL TRÊN FILE đúng như file (100 YD); SL THỰC TẾ 2 cột (M) + (YARD), File nhập sửa cột nào cột kia tự đổi, lưu bằng
// mét; SL THIẾU theo đơn vị trên file (PCS, KG… không so được). Excel có đủ 2 cột.
// 4/11/2026: thêm cột SL THỰC TẾ (FT2) — dòng file ghi FT2 (không có dòng file thì tem FT2) chỉ có số ở cột này (sửa được ở
// File nhập, lưu ft2), 2 cột (M) / (YARD) để trống; dòng khác cột FT2 trống. SL THIẾU của dòng FT2 so bằng ft2.

const COT = [
  "STT", "MÃ PHIẾU NHẬP", "MÃ SÁP", "TÊN VẬT TƯ", "COLOR", "CODE COLOR", "DVT", "QUI CÁCH", "SL TRÊN FILE", "SL THỰC TẾ (M)", "SL THỰC TẾ (YARD)",
  "SL THỰC TẾ (FT2)", "SL THIẾU", "NGÀY NHẬP", "NGƯỜI PHỤ TRÁCH", "THỜI GIAN", "PO", "SỐ CHỨNG TỪ", "NGÀY CHỨNG TỪ", "NCU", "SỐ GỐC", "KHỔ", "LOT NHUỘM", "SỐ CÂY",
  "SIZE",
];
const SO_PHAI = new Set([8, 9, 10, 11, 12, 20, 23]);
// 3 cột ghim bên trái khi cuộn ngang: STT, MÃ PHIẾU NHẬP, MÃ SÁP (rộng cố định để tính chỗ ghim).
const GHIM = [
  { w: 52, left: 0 },
  { w: 150, left: 52 },
  { w: 124, left: 202 },
];
const ghimStyle = (i: number) => ({ left: GHIM[i].left, minWidth: GHIM[i].w, width: GHIM[i].w, maxWidth: GHIM[i].w });
const DATE = "min-h-10 rounded-xl border border-[#D5DDD8] bg-white px-3 text-[14px] focus:border-[#0B6B3A] focus:outline-none";
const O = "border-l border-[#E3E8E5] px-2 py-2 align-top text-[13px] leading-snug text-[#26302B]";
const GIOI_HAN_EXCEL = 20000;

const soText = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));
const homNay = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const lichSu = (r: FileNhapDong) =>
  r.suaBy ? `Sửa lần cuối: ${r.suaBy}, ${fmtDateTime(r.suaAt)} (${r.suaCu == null ? "trống" : fmtQty(r.suaCu)} → ${r.suaMoi == null ? "trống" : fmtQty(r.suaMoi)})` : undefined;
const goc = (r: FileNhapDong) => (r.slGoc != null && r.dvtGoc && r.dvtGoc !== r.dvt ? `${fmtQty(r.slGoc)} ${r.dvtGoc}` : "");
const dongFile = (r: FileNhapDong) => ({ sl: r.slFile, dvt: r.dvtFile, slGoc: r.slGoc, dvtGoc: r.dvtGoc });
// Dòng FT2: theo đơn vị trên file, không có thì theo đơn vị trên tem.
const laDongFt2 = (r: FileNhapDong) => (r.dvtGoc || r.dvtFile ? laFt2(r.dvtGoc || r.dvtFile) : laFt2(r.dvt));
const ydText = (metText: string) => {
  const v = metText.trim() ? so(metText) : null;
  return v == null ? "" : soText(mSangYd(v));
};
// SL THIẾU theo đơn vị trên file (đã nhập cả dòng tính bằng mét); null = không so được.
const thieuDong = (r: FileNhapDong) => thieuTheoFile(dongFile(r), r.thucDong);
const ThieuO = ({ r }: { r: FileNhapDong }) => {
  if (r.slFile == null && r.slGoc == null) return null;
  const t = thieuDong(r);
  if (!t) return <span className="text-[#8A948F]">—</span>;
  return <SlThieu thieu={t.thieu} chuaNhap={!r.soNhapDong} dvt={t.dv} />;
};

// SL thiếu của 1 dòng file (dùng cả ở chi tiết phiếu): chưa nhập tem nào → cả số file, chữ xám; dư → "Dư x" màu cam.
export function SlThieu({ thieu, chuaNhap, dvt, chu }: { thieu: number | null; chuaNhap: boolean; dvt?: string; chu?: boolean }) {
  if (thieu == null) return null;
  const dv = dvt ? ` ${dvt}` : "";
  if (chuaNhap)
    return (
      <span className="text-[#8A948F]">
        {fmtQty(thieu)}
        {dv} <span className="whitespace-nowrap text-[12px]">chưa nhập</span>
      </span>
    );
  if (Math.abs(thieu) <= 0.0005) return <span className="font-semibold text-[#0E7A43]">Đủ</span>;
  if (thieu > 0)
    return (
      <span className="font-semibold text-[#B42318]">
        {chu ? "Thiếu " : ""}
        {fmtQty(thieu)}
        {dv}
      </span>
    );
  return (
    <span className="font-semibold text-[#C2410C]">
      Dư {fmtQty(-thieu)}
      {dv}
    </span>
  );
}

function useFileNhap(initPn = "") {
  const [q, setQ] = useState("");
  const [pn, setPn] = useState(initPn);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<FileNhapDong[] | null>(null);
  const [phieu, setPhieu] = useState<{ id: string; maPhieu: string }[]>([]);
  const [gioiHan, setGioiHan] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const loc = useMemo(() => ({ q: q.trim(), pn, from, to }), [q, pn, from, to]);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetchFileNhap(loc);
      setRows(r.data);
      setPhieu(r.phieu);
      setGioiHan(r.gioiHan);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được File nhập");
    } finally {
      setLoading(false);
    }
  }, [loc]);
  useEffect(() => {
    const t = setTimeout(load, loc.q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, loc.q]);
  const coLoc = !!(loc.q || pn || from || to);
  const xoaLoc = () => {
    setQ("");
    setPn("");
    setFrom("");
    setTo("");
  };
  return { q, setQ, pn, setPn, from, setFrom, to, setTo, rows, phieu, gioiHan, error, loading, load, loc, coLoc, xoaLoc };
}
type FileNhapState = ReturnType<typeof useFileNhap>;

function LocBar({ f }: { f: FileNhapState }) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <SearchBox value={f.q} onChange={f.setQ} placeholder="Tìm mã SÁP, tên, màu, mã phiếu, người phụ trách" className="w-full max-w-[400px]" />
      <FilterSelect
        value={f.pn}
        onChange={f.setPn}
        label="Mã phiếu nhập"
        options={f.phieu.map((p) => ({ value: p.id, label: p.maPhieu }))}
        allLabel="Tất cả phiếu"
        className="w-[200px]"
      />
      <span className="flex flex-wrap items-center gap-2 text-[14px] text-[#3F4A44]">
        Ngày nhập từ
        <NgayInput value={f.from} onChange={f.setFrom} aria-label="Ngày nhập từ" className={`${DATE} w-[150px]`} />
        đến
        <NgayInput value={f.to} onChange={f.setTo} aria-label="Ngày nhập đến" className={`${DATE} w-[150px]`} />
      </span>
      {f.coLoc && (
        <button type="button" onClick={f.xoaLoc} className="min-h-10 rounded-xl px-3 text-[14px] font-semibold text-[#0B6B3A] hover:bg-[#EEF5F0]">
          Bỏ lọc
        </button>
      )}
      {f.loading && <IconLoader2 size={18} className="animate-spin text-[#9AA59E]" />}
    </div>
  );
}

// Ô SL THỰC TẾ đang sửa: text = chữ trong ô, v = số đọc được (null = để trống), doi = khác số đã lưu.
type DanhGia = { text: string; v: number | null; loi: string | null; doi: boolean };
function danhGia(r: FileNhapDong, text: string): DanhGia {
  const t = text.trim();
  const so0 = t ? so(t) : null;
  const v = so0 == null ? null : Math.round(so0 * 1000) / 1000;
  if (t && v == null) return { text, v, loi: "Số không hợp lệ", doi: true };
  if (v != null && v <= 0) return { text, v, loi: "Phải lớn hơn 0", doi: true };
  if (r.daNhap && v == null) return { text, v, loi: "Đã nhập, không để trống", doi: true };
  if (r.daNhap && v != null && v < r.toiThieu - 0.0005) return { text, v, loi: `Đã xuất ${fmtQty(r.toiThieu)}, không nhỏ hơn`, doi: true };
  const doi = v == null ? r.soLuong != null : r.soLuong == null || Math.abs(v - r.soLuong) > 0.0005;
  return { text, v, loi: null, doi };
}

// yd: chữ ô YARD đang hiện; datYd: gõ ô YARD → số mét (được lưu) tự đổi.
type SuaO = { cua: (r: FileNhapDong) => DanhGia; dat: (id: string, text: string) => void; yd: (r: FileNhapDong) => string; datYd: (id: string, text: string) => void };

// Đếm dòng liền nhau cùng khoá (span[i] = số dòng nếu i là dòng đầu nhóm, 0 nếu không).
function demNhom(rows: FileNhapDong[], khoa: (r: FileNhapDong) => string) {
  const span = new Array<number>(rows.length).fill(0);
  for (let i = 1, dau = 0; i <= rows.length; i++) {
    if (i === rows.length || khoa(rows[i]) !== khoa(rows[dau])) {
      span[dau] = i - dau;
      dau = i;
    }
  }
  return span;
}

// gop: gộp ô MÃ PHIẾU NHẬP theo đợt + các số theo dòng file (File nhập); File chuẩn ghi mã phiếu từng dòng, số theo dòng file
// chỉ ở tem đầu của dòng (như file Excel).
function Bang({ rows, sua, gop }: { rows: FileNhapDong[]; sua?: SuaO; gop?: boolean }) {
  const ref = useRef<HTMLTableElement>(null);
  const oSo = (cot = "data-fn") => Array.from(ref.current?.querySelectorAll<HTMLInputElement>(`input[${cot}]`) || []);
  const cotCua = (el: HTMLInputElement) => (el.dataset.fy != null ? "data-fy" : el.dataset.ff != null ? "data-ff" : "data-fn");
  const toi = (el: HTMLInputElement, buoc: number) => {
    const ds = oSo(cotCua(el));
    const next = ds[ds.indexOf(el) + buoc];
    if (next) {
      next.focus();
      next.select();
    }
  };
  // Dán 1 cột số từ Excel: điền từ ô đang đứng xuống các ô sửa được bên dưới (cột M, YARD hoặc FT2, theo ô đang đứng).
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (!sua) return;
    const text = e.clipboardData.getData("text/plain");
    if (!/[\r\n\t]/.test(text)) return;
    e.preventDefault();
    const dong = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n").map((l) => l.split("\t")[0].trim());
    const cot = cotCua(e.currentTarget);
    const ds = oSo(cot);
    const tu = ds.indexOf(e.currentTarget);
    dong.forEach((v, i) => {
      const el = ds[tu + i];
      const id = el && (cot === "data-fy" ? el.dataset.fy : cot === "data-ff" ? el.dataset.ff : el.dataset.fn);
      if (id) (cot === "data-fy" ? sua.datYd : sua.dat)(id, v);
    });
  };
  const phim = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      toi(e.currentTarget, 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      toi(e.currentTarget, -1);
    }
  };
  // Đợt nhập (1 phiếu): vạch đậm đầu mỗi đợt. Dòng file (phiếu + số dòng): các tem của 1 dòng file.
  const span = demNhom(rows, (r) => r.phieuId);
  const spanDong = demNhom(rows, (r) => `${r.phieuId}:${r.dong}`);
  // Ô số theo dòng file: File nhập gộp ô; File chuẩn chỉ tem đầu của dòng.
  const oDong = (i: number, key: string, cls: string, node: React.ReactNode, bg: string) =>
    gop ? (
      spanDong[i] > 0 && (
        <td key={key} rowSpan={spanDong[i]} className={`${O} ${cls} ${bg}`}>
          {node}
        </td>
      )
    ) : (
      <td key={key} className={`${O} ${cls}`}>
        {spanDong[i] > 0 ? node : null}
      </td>
    );
  return (
    <table ref={ref} className="w-max min-w-full border-separate border-spacing-0">
      <thead>
        <tr>
          {COT.map((h, i) => (
            <th
              key={h}
              style={i < 3 ? ghimStyle(i) : undefined}
              className={`${TH} sticky top-0 border-b border-[#E3E8E5] bg-[#F6F8F7] px-2 text-[12.5px] ${i < 3 ? "z-20" : "z-10"} ${i ? "border-l" : "text-center"} ${
                SO_PHAI.has(i) ? "text-right" : ""
              } ${i === 2 ? "shadow-[2px_0_0_#D5DDD8]" : ""}`}
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const d = sua && r.sua ? sua.cua(r) : null;
          const khoa = sua && !r.sua;
          const bg = khoa ? "bg-[#EEF1EF]" : "bg-white";
          const vach = i && span[i] ? "border-t-[3px] border-t-[#14233A]" : "border-t border-t-[#E3E8E5]";
          const td = (cls: string) => `${O} ${vach} ${cls}`;
          const ft2 = laDongFt2(r);
          const trong = <td className={td("")} />;
          // Ô SL THỰC TẾ (số được lưu): cột (M) — dòng FT2 thì cột (FT2).
          const oThucTe = (cot: "data-fn" | "data-ff") =>
            d && sua ? (
              <td className={`border-l border-[#E3E8E5] ${vach} p-0 align-top ${d.loi ? "bg-[#FDE7E3]" : d.doi ? "bg-[#FFF4D6]" : ""}`}>
                <input
                  value={d.text}
                  {...{ [cot]: r.id }}
                  onChange={(e) => sua.dat(r.id, e.target.value)}
                  onPaste={onPaste}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={phim}
                  inputMode="decimal"
                  placeholder="Trống"
                  aria-label={`SL thực tế ${cot === "data-ff" ? "FT2" : "mét"} ${r.ma}, dòng ${r.stt}`}
                  aria-invalid={!!d.loi}
                  className={`h-9 w-full min-w-[150px] bg-transparent px-2 text-right text-[14px] font-semibold tabular-nums placeholder:font-normal placeholder:text-[#9AA59E] focus:bg-[#EEF7F1] focus:outline-none ${
                    r.daNhap || d.doi ? "text-[#1B2620]" : "text-[#8A948F]"
                  }`}
                />
                <span title={lichSu(r)} className={`block px-2 pb-1.5 text-right text-[11.5px] leading-tight ${d.loi ? "font-semibold text-[#B42318]" : "whitespace-nowrap text-[#5B6660]"}`}>
                  {d.loi ||
                    (r.daNhap
                      ? `Đã nhập: ${r.nhapBy || "thủ kho"}${r.nhapAt ? `, ${fmtDateTime(r.nhapAt)}` : ""}`
                      : ["chưa quét", r.suaBy ? "đã sửa" : ""].filter(Boolean).join(", "))}
                </span>
              </td>
            ) : (
              <td
                title={khoa ? `Chỉ ${r.nguoi || "người phụ trách"} hoặc nhóm quản trị sửa được` : lichSu(r)}
                className={td(`whitespace-nowrap text-right tabular-nums ${r.daNhap ? "font-semibold" : "text-[#8A948F]"}`)}
              >
                {r.soLuong == null ? "" : fmtQty(r.soLuong)}
                {!r.daNhap && r.soLuong != null && <span className="block text-[11.5px]">chưa quét</span>}
              </td>
            );
          return (
            <tr key={r.id} className={khoa ? "text-[#5B6660]" : ""}>
              <td style={ghimStyle(0)} className={`sticky z-[5] ${vach} ${bg} px-2 py-2 text-center align-top text-[12.5px] tabular-nums text-[#5B6660]`}>
                {r.stt}
              </td>
              {!gop ? (
                <td style={ghimStyle(1)} className={`sticky z-[5] ${td(`${bg} whitespace-nowrap font-semibold`)}`}>
                  {r.maPhieu}
                </td>
              ) : (
                span[i] > 0 && (
                  <td rowSpan={span[i]} style={ghimStyle(1)} className={`sticky z-[5] ${td("whitespace-nowrap bg-[#F2F6F3]")}`}>
                    <span className="sticky top-12 block">
                      <span className="block text-[14px] font-bold text-[#1B2620]">{r.maPhieu}</span>
                      <span className="block text-[12px] text-[#5B6660]">{span[i]} tem</span>
                    </span>
                  </td>
                )
              )}
              <td style={ghimStyle(2)} className={`sticky z-[5] shadow-[2px_0_0_#D5DDD8] ${td(`${bg} whitespace-nowrap`)}`}>
                <span className={`${CODE} text-[14px] font-bold text-black`}>{r.ma}</span>
              </td>
              <td className={td("min-w-[200px] max-w-[300px]")}>{r.ten}</td>
              <td className={td("min-w-[100px]")}>{r.color}</td>
              <td className={td("min-w-[100px]")}>{r.codeColor}</td>
              <td className={td("whitespace-nowrap")}>{r.dvt}</td>
              <td className={td("min-w-[80px]")}>{r.quiCach}</td>
              {oDong(i, "file", `${vach} whitespace-nowrap text-right font-semibold tabular-nums`, soTrenFileText(dongFile(r)), "bg-[#FAFBFA]")}
              {ft2 ? trong : oThucTe("data-fn")}
              {ft2 ? (
                trong
              ) : d && sua ? (
                <td className={`border-l border-[#E3E8E5] ${vach} p-0 align-top ${d.loi ? "bg-[#FDE7E3]" : d.doi ? "bg-[#FFF4D6]" : ""}`}>
                  <input
                    value={sua.yd(r)}
                    data-fy={r.id}
                    onChange={(e) => sua.datYd(r.id, e.target.value)}
                    onPaste={onPaste}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={phim}
                    inputMode="decimal"
                    placeholder="Trống"
                    aria-label={`SL thực tế yard ${r.ma}, dòng ${r.stt}`}
                    aria-invalid={!!d.loi}
                    className={`h-9 w-full min-w-[120px] bg-transparent px-2 text-right text-[14px] font-semibold tabular-nums placeholder:font-normal placeholder:text-[#9AA59E] focus:bg-[#EEF7F1] focus:outline-none ${
                      r.daNhap || d.doi ? "text-[#1B2620]" : "text-[#8A948F]"
                    }`}
                  />
                </td>
              ) : (
                <td className={td(`whitespace-nowrap text-right tabular-nums ${r.daNhap ? "font-semibold" : "text-[#8A948F]"}`)}>
                  {r.soLuong == null ? "" : fmtQty(mSangYd(r.soLuong))}
                </td>
              )}
              {ft2 ? oThucTe("data-ff") : trong}
              {oDong(i, "thieu", `${vach} whitespace-nowrap text-right tabular-nums`, <ThieuO r={r} />, "bg-[#FAFBFA]")}
              <td className={td("whitespace-nowrap tabular-nums")}>{ngayGach(r.ngayNhap)}</td>
              <td className={td("whitespace-nowrap")}>{r.nguoi}</td>
              <td className={td("whitespace-nowrap tabular-nums")}>{ngayGach(r.thoiGian)}</td>
              <td className={td("whitespace-nowrap")}>{r.po}</td>
              <td className={td("whitespace-nowrap font-semibold")}>{r.soChungTu}</td>
              <td className={td("whitespace-nowrap tabular-nums")}>{ngayGach(r.ngayChungTu)}</td>
              <td className={td("min-w-[150px] max-w-[240px]")}>{nccText(r.nccTen, r.nccMa)}</td>
              {oDong(i, "goc", `${vach} whitespace-nowrap text-right tabular-nums`, goc(r), "bg-[#FAFBFA]")}
              <td className={td("whitespace-nowrap")}>{r.kho}</td>
              <td className={td("whitespace-nowrap")}>{r.lot}</td>
              {oDong(i, "cay", `${vach} whitespace-nowrap text-right tabular-nums`, r.soCay == null ? "" : r.soCay, "bg-[#FAFBFA]")}
              <td className={td("whitespace-nowrap")}>{r.size}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Trong({ f }: { f: FileNhapState }) {
  return (
    <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">
      {f.coLoc ? "Không có dòng nào khớp bộ lọc." : "Chưa có tem nào từ phiếu nhập. In tem theo invoice hoặc dán dữ liệu ở tab Phiếu nhập, các tem in ra sẽ vào đây."}
    </p>
  );
}

// ───────────────────────── File nhập: sửa SL THỰC TẾ từng tem ─────────────────────────
export function FileNhapModal({ onClose, initPn }: { onClose: () => void; initPn?: string }) {
  const f = useFileNhap(initPn);
  const [draft, setDraft] = useState<Record<string, string>>({});
  // Chữ ô YARD đang gõ (draft giữ số mét được lưu).
  const [draftYd, setDraftYd] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [bao, setBao] = useState<{ text: string; loi?: boolean } | null>(null);
  // Dòng đã tải (kể cả dòng đang bị lọc mất) — để vẫn lưu được ô đã sửa trước khi đổi bộ lọc.
  const [daThay, setDaThay] = useState<Map<string, FileNhapDong>>(new Map());
  useEffect(() => {
    if (!f.rows) return;
    const rows = f.rows;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- gom các dòng đã tải để giữ ô đã sửa khi đổi bộ lọc
    setDaThay((m) => {
      const n = new Map(m);
      for (const r of rows) n.set(r.id, r);
      return n;
    });
  }, [f.rows]);

  const cua = useCallback((r: FileNhapDong) => danhGia(r, draft[r.id] ?? soText(r.soLuong)), [draft]);
  const dat = useCallback((id: string, text: string) => {
    setDraft((d) => ({ ...d, [id]: text }));
    setDraftYd((d) => ({ ...d, [id]: ydText(text) }));
  }, []);
  const datYd = useCallback((id: string, text: string) => {
    const v = text.trim() ? so(text) : null;
    setDraftYd((d) => ({ ...d, [id]: text }));
    setDraft((d) => ({ ...d, [id]: !text.trim() ? "" : v == null ? text : soText(ydSangM(v)) }));
  }, []);
  const yd = useCallback((r: FileNhapDong) => draftYd[r.id] ?? ydText(soText(r.soLuong)), [draftYd]);
  const boHet = () => {
    setDraft({});
    setDraftYd({});
  };
  const doi = useMemo(
    () =>
      Object.entries(draft)
        .map(([id, text]) => {
          const r = daThay.get(id);
          return r ? { r, d: danhGia(r, text) } : null;
        })
        .filter((x): x is { r: FileNhapDong; d: DanhGia } => !!x && x.d.doi),
    [draft, daThay]
  );
  const soLoi = doi.filter((x) => x.d.loi).length;
  const soSua = (f.rows || []).filter((r) => r.sua).length;

  async function luu() {
    if (!doi.length || soLoi || busy) return;
    const daNhap = doi.filter((x) => x.r.daNhap);
    const ai = [...new Set(daNhap.map((x) => x.r.nhapBy).filter(Boolean))];
    if (
      daNhap.length &&
      !confirm(`${daNhap.length} tem đã được ${ai.length ? ai.join(", ") : "thủ kho"} quét nhập kho. Lưu sẽ ghi đè số đã nhập, tồn kho của các tem này đổi theo số mới. Lưu?`)
    )
      return;
    setBusy(true);
    setBao(null);
    try {
      const r = await suaFileNhap(doi.map((x) => ({ id: x.r.id, soLuong: x.d.v, thay: { daNhap: x.r.daNhap, soLuong: x.r.soLuong } })));
      const xung = new Set(r.xungDot.map((x) => x.id));
      boHet();
      const phan = [
        r.daLuu ? `Đã lưu ${r.daLuu} tem.${daNhap.some((x) => !xung.has(x.r.id)) ? " Tồn kho đã đổi theo." : ""}` : "",
        r.xungDot.length
          ? `Chưa lưu ${r.xungDot.length} tem vì bên kia vừa đổi (đã hiện số mới, muốn đổi thì sửa lại): ${r.xungDot
              .slice(0, 4)
              .map((x) => x.msg)
              .join("; ")}${r.xungDot.length > 4 ? "; …" : ""}`
          : "",
        r.chuaLuu.length ? `Chưa lưu được ${r.chuaLuu.length} tem vì vừa được nhập / xuất trên điện thoại (${r.chuaLuu.slice(0, 4).join(", ")}${r.chuaLuu.length > 4 ? ", …" : ""}).` : "",
      ].filter(Boolean);
      setBao({ loi: !!(r.xungDot.length || r.chuaLuu.length), text: phan.join(" ") || "Không có gì thay đổi." });
      await f.load();
    } catch (e) {
      setBao({ loi: true, text: e instanceof Error ? e.message : "Không lưu được" });
    } finally {
      setBusy(false);
    }
  }
  const dong = () => {
    if (doi.length && !confirm(`Còn ${doi.length} ô đã sửa chưa lưu. Đóng và bỏ các thay đổi này?`)) return;
    onClose();
  };

  return (
    <Modal label="File nhập" onClose={dong} full>
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-5 py-4">
        <LocBar f={f} />
        <p className="text-[13.5px] leading-snug text-[#3F4A44]">
          Sửa SL THỰC TẾ từng tem ở cột (M) hoặc (YARD), cột kia tự đổi, rồi bấm Lưu (lưu bằng mét; dòng FT2 sửa ở cột (FT2), lưu ft2). Tem chưa quét (số xám): số mới được
          điền sẵn khi thủ kho quét. Tem đã quét nhập kho: tồn kho đổi theo. SL THIẾU = SL trên file − số đã nhập của cả dòng, theo đơn vị trên file. Copy 1 cột
          số trong Excel rồi dán vào ô đầu tiên để điền nhiều dòng một lần.
          {f.rows && f.rows.length > 0 && soSua < f.rows.length && (
            <span className="text-[#5B6660]"> Dòng nền xám chỉ xem: chỉ người phụ trách dòng đó và nhóm quản trị được sửa.</span>
          )}
        </p>
        {f.error && <Bao loi>{f.error}</Bao>}
        {bao && <Bao loi={bao.loi}>{bao.text}</Bao>}
        <div className="min-h-[200px] flex-1 overflow-auto rounded-xl border border-[#D5DDD8]">
          {f.rows && f.rows.length > 0 && <Bang rows={f.rows} sua={{ cua, dat, yd, datYd }} gop />}
          {f.rows && !f.rows.length && <Trong f={f} />}
          {!f.rows && !f.error && <Spin />}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E3E8E5] px-5 py-3.5">
        <span className="mr-auto text-[13.5px] text-[#3F4A44]">
          {f.rows ? (
            <>
              <b>{f.rows.length.toLocaleString("vi-VN")}</b> tem
              {f.rows.length >= f.gioiHan && <span className="text-[#5B6660]"> (mới nhất, lọc để xem dòng cũ hơn)</span>}
              {doi.length > 0 && (
                <>
                  , <b className="text-[#9A5B06]">{doi.length}</b> ô đã sửa chưa lưu
                </>
              )}
              {soLoi > 0 && <span className="font-semibold text-[#B42318]">, {soLoi} ô sai</span>}
            </>
          ) : (
            "Đang tải…"
          )}
        </span>
        <button type="button" onClick={boHet} disabled={!doi.length || busy} className={BTN_LINE}>
          Bỏ thay đổi
        </button>
        <button type="button" onClick={luu} disabled={!doi.length || !!soLoi || busy} className={BTN_MAIN}>
          {busy && <IconLoader2 size={18} className="animate-spin" />} Lưu{doi.length ? ` ${doi.length} ô` : ""}
        </button>
      </div>
    </Modal>
  );
}

// ───────────────────────── File chuẩn (menu trái): chỉ xem, lọc rồi tải Excel ─────────────────────────
export default function KhoFileChuanView() {
  const f = useFileNhap();
  const [excel, setExcel] = useState(false);
  const [loi, setLoi] = useState<string | null>(null);

  async function taiExcel() {
    setExcel(true);
    setLoi(null);
    try {
      const [XLSX, r] = await Promise.all([import("xlsx"), fetchFileNhap({ ...f.loc, limit: GIOI_HAN_EXCEL })]);
      const ds = [...r.data].sort((a, b) => a.stt - b.stt);
      // Số theo dòng file (SL TRÊN FILE, SL THIẾU, số gốc, số cây) chỉ ghi ở tem đầu của dòng — cộng cột không bị gấp đôi.
      const dau = demNhom(ds, (x) => `${x.phieuId}:${x.dong}`);
      const ws = XLSX.utils.aoa_to_sheet([
        COT,
        ...ds.map((d, i) => {
          const o = dau[i] > 0;
          const t = o ? thieuDong(d) : null;
          const thieu = !t ? "" : Math.abs(t.thieu) <= 0.005 ? "Đủ" : t.thieu < 0 ? `Dư ${fmtQty(-t.thieu)} ${t.dv}` : `${fmtQty(t.thieu)} ${t.dv}`;
          const ft2 = laDongFt2(d);
          const yard = d.soLuong == null || ft2 ? "" : mSangYd(d.soLuong);
          return [
            d.stt, d.maPhieu, d.ma, d.ten, d.color, d.codeColor, d.dvt, d.quiCach, o ? soTrenFileText(dongFile(d)) : "", ft2 ? "" : d.soLuong ?? "", yard,
            ft2 ? d.soLuong ?? "" : "", thieu,
            ngayGach(d.ngayNhap), d.nguoi, ngayGach(d.thoiGian), d.po, d.soChungTu, ngayGach(d.ngayChungTu), nccText(d.nccTen, d.nccMa), o ? goc(d) : "", d.kho, d.lot,
            o ? d.soCay ?? "" : "",
            d.size,
          ];
        }),
      ]);
      ws["!cols"] = [6, 17, 13, 40, 18, 18, 7, 16, 13, 14, 16, 15, 13, 12, 22, 12, 16, 18, 14, 28, 12, 9, 12, 8, 8].map((wch) => ({ wch }));
      ws["!autofilter"] = { ref: `A1:Y${ds.length + 1}` };
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "File chuẩn");
      XLSX.writeFile(wb, `File chuan nhap kho ${ngayGach(homNay())}.xlsx`);
    } catch (e) {
      setLoi(e instanceof Error ? e.message : "Không tải được file Excel");
    } finally {
      setExcel(false);
    }
  }

  const n = f.rows?.length || 0;
  return (
    <section className={CARD}>
      <CardHead title="File chuẩn" sub="Mỗi tem của phiếu nhập (in theo invoice và dán dữ liệu) là 1 dòng. Chỉ xem; muốn sửa số lượng thì vào Phiếu nhập, bấm File nhập.">
        <button type="button" onClick={taiExcel} disabled={excel || !n} className={BTN_MAIN}>
          {excel && <IconLoader2 size={18} className="animate-spin" />} Tải Excel{f.coLoc && n < f.gioiHan ? ` ${n.toLocaleString("vi-VN")} dòng` : ""}
        </button>
      </CardHead>
      <div className="space-y-4 p-4 sm:p-5">
        <LocBar f={f} />
        {f.error && <Bao loi>{f.error}</Bao>}
        {loi && <Bao loi>{loi}</Bao>}
        {f.rows && n > 0 && (
          <p className="text-[13.5px] text-[#3F4A44]">
            <b>{n.toLocaleString("vi-VN")}</b> tem{f.coLoc ? " khớp bộ lọc" : ""}
            {n >= f.gioiHan && <span className="text-[#5B6660]">, đang hiện {f.gioiHan.toLocaleString("vi-VN")} dòng mới nhất (file Excel lấy đủ)</span>}
            <span className="text-[#5B6660]">. Bảng rộng, kéo ngang để xem các cột chứng từ; STT, mã phiếu, mã SÁP đứng yên bên trái.</span>
          </p>
        )}
        <div className="max-h-[70vh] overflow-auto rounded-xl border border-[#D5DDD8]">
          {f.rows && n > 0 && <Bang rows={f.rows} />}
          {f.rows && !n && <Trong f={f} />}
          {!f.rows && !f.error && <Spin />}
        </div>
      </div>
    </section>
  );
}
