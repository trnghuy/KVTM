"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconFileSpreadsheet, IconLoader2, IconPlus, IconPrinter, IconTrash, IconX } from "@tabler/icons-react";
import {
  PhieuChiTiet,
  PhieuTrangThai,
  PhieuXuat,
  YcDongGui,
  YcNhomGop,
  YcTrungSo,
  datSoXkSap,
  dongPhieuXuat,
  duyetPhieuXuat,
  fetchGoiYYeuCau,
  fetchPhieuChiTiet,
  fetchPhieuXuat,
  fetchGoiYGop,
  fetchTrungSo,
  fmtDateTime,
  fmtQty,
  soCuaPhieu,
  boPhanPhieu,
  type BoPhan,
  gopYeuCau,
  suaYeuCauXuat,
  tachPhieuGop,
  taoYeuCauXuat,
  taoYeuCauXuatNhieu,
  traProjectSo,
  traLaiYeuCau,
  ttTenPhieu,
  xoaPhieuXuat,
} from "./khoApi";
import { luuFileYeuCau } from "./khoFileGoc";
import { CODE } from "./khoFonts";
import { so } from "./khoNhapExcel";
import { MA_SAP_RE, YcDoc, docDanYeuCau, docFileYeuCau } from "./khoYeuCauExcel";
import { type TraSo, dienProject, tachNhom } from "./khoYcTach";
import { inPhieuXuat } from "./phieuXuatIn";
import { type BoLoc, type CotLoc, LOC_TRONG, apDungLoc, datLocCot, docLoc, giaTriCot, soCotDangLoc } from "./khoLocCot";
import { DaiDangLoc, TieuDeLoc } from "./KhoHopLoc";
import { NhanNgayXuat } from "./KhoUuTienXuat";
import { NgayNhapO, SuaChiaNgay } from "./KhoChiaNgayUi";
import { Bao, FileGocInfo, Info, Modal, PHIEU_TT_MAU, PhieuPill, Spin } from "./KhoPhieuXuatView";
import { BTN_LINE, BTN_MAIN, BoPhanLoc, BoPhanPill, CARD, CardHead, SearchBox, TD, TH } from "./KhoWebUi";

// Yêu cầu xuất (4/11/2026). Bên mẫu / kế hoạch tạo ở link /chung-tu (mục Tạo yêu cầu xuất) hoặc mục Phiếu xuất của web kho: tải file
// TEMPLATE hoặc dán dữ liệu → xem lại từng dòng (sửa, thêm, xoá) → gửi (6/11/2026: người tạo không điền đơn vị nhận / lý do /
// work center nữa — người duyệt điền trong hộp Duyệt, sửa được sau duyệt rồi in lại). Máy chủ gộp theo mã (Tổng
// yêu cầu), giữ từng dòng file. Người có quyền Duyệt yêu cầu xuất (link /duyet-xuat hoặc mục Duyệt yêu cầu xuất) duyệt / trả lại
// kèm lý do, ghi Số XK SAP, in PHIẾU XUẤT KHO có QR — thủ kho quét QR bằng app kho, gõ số thực xuất từng mã. Người tạo sửa / xoá
// được khi chưa duyệt; bị trả lại thì sửa xong lưu là gửi lại.
// 5/11/2026: cột Text của file = SO, bắt buộc. Mỗi SO 1 phiếu; các SO cùng Project tick gộp thành 1 phiếu (chỉ trong 1 lần tải).
// Mã YCX vẫn là mã phiếu, SO + Project hiện ở danh sách, chi tiết, phiếu in, app. SO đã nằm trong phiếu khác chưa đóng: cảnh báo
// vàng, vẫn cho tạo.

// 25/11/2026: yêu cầu đã duyệt, chưa đóng — người tạo / người duyệt vẫn sửa dòng được (in lại phiếu).
const daDuyetPhieu = (tt: string | undefined) => tt === "DA_DUYET" || tt === "DANG_XUAT" || tt === "DA_XUAT_DU";

type DongSua = {
  key: string;
  ma: string;
  sl: string;
  dvt: string;
  text: string;
  sn: string;
  mua: string;
  mauSo: string;
  project: string;
  color: string;
  nguoiDeNghi: string;
  maThayThe: string;
  grid: string;
};
let soKey = 0;
const khoaMoi = () => `d${++soKey}`;
const soText = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
const tuGui = (d: YcDongGui): DongSua => ({
  key: khoaMoi(),
  ma: d.ma || "",
  sl: soText(d.sl),
  dvt: d.dvt || "",
  text: d.text || "",
  sn: d.sn || "",
  mua: d.mua || "",
  mauSo: d.mauSo || "",
  project: d.project || "",
  color: d.color || "",
  nguoiDeNghi: d.nguoiDeNghi || "",
  maThayThe: d.maThayThe || "",
  grid: d.grid || "",
});
const ma10 = (v: string) => v.replace(/\s+/g, "").toUpperCase();
const laKhongSd = (v: string) => ma10(v).normalize("NFD").replace(/[̀-ͯ]/g, "") === "KHONGSD";
const maXuat = (d: DongSua) => (MA_SAP_RE.test(ma10(d.maThayThe)) && ma10(d.maThayThe) !== ma10(d.ma) ? ma10(d.maThayThe) : ma10(d.ma));
const guiDi = (d: DongSua): YcDongGui => ({
  ma: ma10(d.ma),
  sl: so(d.sl) ?? 0,
  dvt: d.dvt.trim().toUpperCase(),
  text: d.text,
  sn: d.sn,
  mua: d.mua,
  mauSo: d.mauSo,
  project: d.project,
  color: d.color,
  nguoiDeNghi: d.nguoiDeNghi,
  maThayThe: d.maThayThe.trim(),
  grid: d.grid,
});
// Lỗi 1 dòng (giống máy chủ kiểm) — có lỗi thì chưa gửi được.
function loiCua(d: DongSua): string | null {
  if (!MA_SAP_RE.test(ma10(d.ma))) return "Mã SAP 10 ký tự";
  if (laKhongSd(d.maThayThe)) return "Mã đã bỏ (KhôngSD)";
  const n = so(d.sl);
  if (n == null || !(n > 0)) return "Số lượng > 0";
  return null;
}
const soCua = (d: DongSua) => ma10(d.text);
// Tổng theo mã (đúng như phiếu sẽ in): mã thay thế thay cho mã gốc.
function gopTheoMa(ds: DongSua[]) {
  const m = new Map<string, { ma: string; sl: number; dvt: string; soDong: number; dvKhac: boolean; goc: Set<string> }>();
  for (const d of ds) {
    if (loiCua(d)) continue;
    const ma = maXuat(d);
    const g = m.get(ma) || { ma, sl: 0, dvt: "", soDong: 0, dvKhac: false, goc: new Set<string>() };
    const dv = d.dvt.trim().toUpperCase();
    if (dv && g.dvt && dv !== g.dvt) g.dvKhac = true;
    g.dvt = g.dvt || dv;
    g.sl = Math.round((g.sl + (so(d.sl) ?? 0)) * 1000) / 1000;
    g.soDong++;
    if (ma !== ma10(d.ma)) g.goc.add(ma10(d.ma));
    m.set(ma, g);
  }
  return [...m.values()];
}

const O = "h-9 w-full min-w-0 rounded-lg border border-[#D5DDD8] bg-white px-2 text-[13.5px] focus:border-[#0B6B3A] focus:outline-none";
const O_DAU = "min-h-11 w-full rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[15px] focus:border-[#0B6B3A] focus:outline-none";
const COT_SUA: { k: keyof DongSua; ten: string; w: string; so?: boolean }[] = [
  { k: "ma", ten: "Mã SAP", w: "w-[128px]" },
  { k: "sl", ten: "Số lượng", w: "w-[84px]", so: true },
  { k: "dvt", ten: "ĐVT", w: "w-[64px]" },
  { k: "text", ten: "SO (Text)", w: "w-[180px]" },
  { k: "project", ten: "Project", w: "w-[150px]" },
  { k: "maThayThe", ten: "Mã thay thế", w: "w-[120px]" },
  { k: "sn", ten: "SN", w: "w-[110px]" },
  { k: "mua", ten: "Mùa", w: "w-[64px]" },
  { k: "color", ten: "Color", w: "w-[76px]" },
];
// Trùng SO gom theo phiếu: "YCX-05112026-02 (SO a, b)".
const trungGon = (ds: YcTrungSo[]) => {
  const m = new Map<string, string[]>();
  for (const t of ds) m.set(t.maPhieu, [...new Set([...(m.get(t.maPhieu) || []), t.so])]);
  return [...m.entries()].map(([ma, sos]) => `${ma} (SO ${sos.join(", ")})`).join("; ");
};
// Cảnh báo vàng (trùng SO) — khác khung cam lỗi.
function Vang({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-[#F2D58A] bg-[#FFF8E1] px-4 py-3 text-[14px] text-[#7A4F00]">{children}</p>;
}
// Đầu phiếu người duyệt điền (6/11/2026): trong hộp Duyệt và sau duyệt (sửa rồi in lại). Đơn vị nhận + lý do bắt buộc.
type DauDuyet = { donViNhan: string; lyDo: string; workCenter: string; ghiChu: string };
const dauCua = (p: PhieuChiTiet): DauDuyet => ({ donViNhan: p.donViNhan || "", lyDo: p.lyDo || "", workCenter: p.workCenter || "", ghiChu: p.ghiChu || "" });
const dauGui = (d: DauDuyet): DauDuyet => ({ donViNhan: d.donViNhan.trim(), lyDo: d.lyDo.trim(), workCenter: d.workCenter.trim(), ghiChu: d.ghiChu.trim() });
const thieuDau = (d: DauDuyet) => (!d.donViNhan.trim() ? "Nhập đơn vị nhận hàng" : !d.lyDo.trim() ? "Nhập lý do xuất" : "");
let goiYNho: Promise<{ donViNhan: string[]; lyDo: string[] }> | null = null;
function useGoiYDau() {
  const [goiY, setGoiY] = useState<{ donViNhan: string[]; lyDo: string[] }>({ donViNhan: [], lyDo: [] });
  useEffect(() => {
    goiYNho = goiYNho || fetchGoiYYeuCau().catch(() => ((goiYNho = null), { donViNhan: [], lyDo: [] }));
    goiYNho.then(setGoiY);
  }, []);
  return goiY;
}
function DauFields({ v, onChange, id }: { v: DauDuyet; onChange: (v: DauDuyet) => void; id: string }) {
  const goiY = useGoiYDau();
  const o = (k: keyof DauDuyet, ten: string, batBuoc: boolean, placeholder: string, list?: string[]) => (
    <label className="block">
      <span className="mb-1 block text-[13.5px] font-semibold text-[#3F4A44]">
        {ten}
        {batBuoc && <span className="text-[#C2410C]"> *</span>}
      </span>
      <input list={list ? `${id}-${k}` : undefined} value={v[k]} onChange={(e) => onChange({ ...v, [k]: e.target.value })} placeholder={placeholder} className={O_DAU} />
      {list && (
        <datalist id={`${id}-${k}`}>
          {list.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      )}
    </label>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {o("donViNhan", "Đơn vị nhận hàng", true, "VD PHÂN XƯỞNG MẪU SK", goiY.donViNhan)}
      {o("lyDo", "Lý do xuất", true, "VD PTSP-PVSX-THANG 11", goiY.lyDo)}
      {o("workCenter", "Work center", false, "Không bắt buộc")}
      {o("ghiChu", "Ghi chú", false, "Không bắt buộc")}
    </div>
  );
}
// Hộp Duyệt: điền đầu phiếu → Xác nhận duyệt (xong tự mở hộp in phiếu).
// 03/12/2026: Số XK SAP bắt buộc, gửi cùng lần duyệt (tờ in mở ngay sau duyệt có đúng số này).
function DuyetHop({ p, sapDangGo, onClose, onDuyet }: { p: PhieuChiTiet; sapDangGo: string; onClose: () => void; onDuyet: (d: DauDuyet & { soXkSap: string }) => Promise<void> }) {
  const [v, setV] = useState<DauDuyet>(() => dauCua(p));
  const [sap, setSap] = useState(() => sapDangGo || p.soXkSap || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const thieu = thieuDau(v) || (!sap.trim() ? "Nhập Số XK SAP" : "");
  return (
    <Modal label={`Duyệt yêu cầu ${p.maPhieu}`} onClose={onClose} wide>
      <div className="space-y-4 overflow-y-auto p-5">
        <p className="text-[14px] text-[#3F4A44]">
          {p.dong.length} mã{soCuaPhieu(p).length ? `, SO ${soCuaPhieu(p).join(", ")}` : ""}
          {p.project ? `, Project ${p.project}` : ""}. Điền thông tin in trên phiếu xuất kho, duyệt xong máy mở hộp in phiếu.
        </p>
        <label className="block">
          <span className="mb-1 block text-[13.5px] font-semibold text-[#3F4A44]">
            Số XK SAP<span className="text-[#C2410C]"> *</span>
          </span>
          <input value={sap} onChange={(e) => setSap(e.target.value)} maxLength={40} placeholder="Số phiếu xuất kho trên SAP" aria-label="Số XK SAP" className={`${O_DAU} font-semibold`} />
        </label>
        <DauFields v={v} onChange={setV} id="duyet" />
        {error && <Bao loi>{error}</Bao>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E3E8E5] px-5 py-3.5">
        {thieu && <span className="mr-auto text-[14px] text-[#9A3412]">{thieu}</span>}
        <button type="button" onClick={onClose} className={BTN_LINE}>
          Thôi
        </button>
        <button
          type="button"
          disabled={!!thieu || busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onDuyet({ ...dauGui(v), soXkSap: sap.trim() });
            } catch (e) {
              setError(e instanceof Error ? e.message : "Không duyệt được");
              setBusy(false);
            }
          }}
          className={BTN_MAIN}
        >
          {busy && <IconLoader2 size={18} className="animate-spin" />} Xác nhận duyệt
        </button>
      </div>
    </Modal>
  );
}
export const baoDaGui = (ps: PhieuChiTiet[]) =>
  ps.length === 1
    ? `Đã gửi yêu cầu xuất ${ps[0].maPhieu} (${ps[0].so ? `SO ${soCuaPhieu(ps[0]).length > 1 ? `${soCuaPhieu(ps[0]).length} SO` : ps[0].so}, ` : ""}${ps[0].dong.length} mã). Đã báo người duyệt.`
    : `Đã gửi ${ps.length} yêu cầu xuất (${ps[0].maPhieu} … ${ps[ps.length - 1].maPhieu}). Đã báo người duyệt.`;

// ───────────────────────── Tạo / sửa yêu cầu xuất ─────────────────────────
export function TaoYeuCauModal({ sua, onClose, onDone }: { sua?: PhieuChiTiet; onClose: () => void; onDone: (ps: PhieuChiTiet[]) => void }) {
  const [ds, setDs] = useState<DongSua[]>(() =>
    sua
      ? sua.chiTiet.map((c) =>
          tuGui({ ...c, ma: c.maGoc || c.ma, maThayThe: c.maGoc ? c.ma : "", sl: c.sl })
        )
      : []
  );
  // Đơn vị nhận / lý do cũ (yêu cầu tạo trước 6/11/2026) giữ nguyên khi sửa; work center lấy từ file.
  const [workCenter, setWorkCenter] = useState(sua?.workCenter || "");
  const [ghiChu, setGhiChu] = useState(sua?.ghiChu || "");
  const [fileName, setFileName] = useState(sua?.fileName || "");
  // File TEMPLATE vừa chọn (6/11/2026) — gửi xong thì lưu làm file gốc của yêu cầu. Sửa mà không tải file khác: giữ file cũ.
  const [fileGoc, setFileGoc] = useState<{ file: File; bang: NonNullable<YcDoc["bang"]> } | null>(null);
  const [dan, setDan] = useState("");
  const [moDan, setMoDan] = useState(false);
  const [bao, setBao] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [trung, setTrung] = useState<YcTrungSo[]>([]);
  // Tách theo Project (02/12/2026): tạo mới thì mỗi Project 1 yêu cầu; Project của SO tra ở máy chủ khi file không có cột Project.
  // Sửa yêu cầu đã có thì không tách. Tick "Gộp hết" → 1 yêu cầu như cũ.
  const [tra, setTra] = useState<TraSo>({});
  const [gopHet, setGopHet] = useState(false);
  // Đang tra Project (khoá nút Gửi để khỏi tách theo SO gốc khi chưa tra xong) / tra lỗi (báo, vẫn gửi được theo SO gốc).
  const [dangTra, setDangTra] = useState(0);
  const [traLoi, setTraLoi] = useState(false);
  // File vừa tải + các sheet đọc được — đổi sheet khi máy chọn sai.
  const [fileDoc, setFileDoc] = useState<{ file: File; sheets: string[]; sheet: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nhanDoc = (kq: YcDoc, ten: string, thay: boolean) => {
    if (!kq.dong.length) throw new Error("Không đọc được dòng nào có mã SAP.");
    const moi = kq.dong.map(tuGui);
    setDs((x) => (thay ? moi : [...x, ...moi]));
    if (kq.workCenter) setWorkCenter(kq.workCenter);
    setBao(`Đọc được ${kq.dong.length} dòng (${ten}${kq.nguon ? `, ${kq.nguon}` : ""})${kq.boQua ? `, bỏ ${kq.boQua} dòng không phải mã SAP` : ""}. Xem lại rồi gửi.`);
    setError(null);
    if (sua) return;
    setTraLoi(false);
    const sos = [...new Set(moi.map(soCua).filter(Boolean))];
    if (!sos.length) return;
    setDangTra((n) => n + 1);
    traProjectSo(sos)
      .then((r) => {
        setTra((x) => ({ ...x, ...r }));
        // Chỉ điền vào các dòng vừa đọc (dòng đã sửa tay trước đó giữ nguyên).
        const keys = new Set(moi.map((d) => d.key));
        setDs((x) => {
          const dien = dienProject(x.filter((d) => keys.has(d.key)), r);
          const m = new Map(dien.map((d) => [d.key, d]));
          return x.map((d) => m.get(d.key) || d);
        });
      })
      .catch(() => setTraLoi(true))
      .finally(() => setDangTra((n) => n - 1));
  };
  async function chonFile(f: File, sheet?: string) {
    try {
      const kq = await docFileYeuCau(f, sheet);
      setFileName(f.name);
      setFileGoc(kq.bang ? { file: f, bang: kq.bang } : null);
      setFileDoc(kq.sheets && kq.sheets.length > 1 && kq.bang ? { file: f, sheets: kq.sheets, sheet: kq.bang.sheet } : null);
      nhanDoc(kq, f.name, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đọc được file");
    }
  }
  function docDan() {
    try {
      nhanDoc(docDanYeuCau(dan), "dữ liệu dán", false);
      setDan("");
      setMoDan(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đọc được dữ liệu dán");
    }
  }

  const dat = (key: string, k: keyof DongSua, v: string) => setDs((x) => x.map((d) => (d.key === key ? { ...d, [k]: v } : d)));
  const loi = ds.map(loiCua);
  const soLoi = loi.filter(Boolean).length;
  const tong = useMemo(() => gopTheoMa(ds), [ds]);
  const dvKhac = tong.filter((g) => g.dvKhac);
  // SO + Project của các dòng. Từ 02/12/2026 tạo mới tự tách mỗi Project 1 yêu cầu (bảng nhóm bên dưới), tick "Gộp hết" thì 1 yêu cầu.
  const soDs = useMemo(() => [...new Set(ds.map(soCua).filter(Boolean))], [ds]);
  const prDs = useMemo(() => [...new Set(ds.map((d) => d.project.trim()).filter(Boolean))], [ds]);
  const nhom = useMemo(() => (sua ? [] : tachNhom(ds, tra)), [ds, tra, sua]);
  const tach = !sua && !gopHet && nhom.length > 1;
  // Mã 2 đơn vị chỉ chặn khi nằm trong cùng 1 yêu cầu (tách rồi thì xét từng nhóm).
  const dvKhacGui = useMemo(() => {
    if (!tach) return dvKhac.length;
    const theoKey = new Map(ds.map((d) => [d.key, d]));
    return nhom.reduce((s, n) => s + gopTheoMa(n.keys.map((k) => theoKey.get(k)).filter((d): d is DongSua => !!d)).filter((g) => g.dvKhac).length, 0);
  }, [tach, dvKhac.length, ds, nhom]);
  const chan = !ds.length
    ? "Chưa có dòng nào"
    : soLoi
      ? `${soLoi} dòng còn lỗi`
      : dvKhacGui
        ? `${dvKhacGui} mã có 2 đơn vị khác nhau`
        : tach && nhom.length > 50
          ? `${nhom.length} yêu cầu — tối đa 50 mỗi lần gửi, sửa tên Project để gộp bớt hoặc tick Gộp hết`
          : dangTra > 0
            ? "Đang tra Project theo SO…"
            : "";
  // Số mã của từng nhóm (theo mã xuất) — tính 1 lần mỗi khi dòng / nhóm đổi.
  const soMaNhom = useMemo(() => {
    const theoKey = new Map(ds.map((d) => [d.key, d]));
    return new Map(nhom.map((n) => [n.khoa, new Set(n.keys.map((k) => theoKey.get(k)).filter((d): d is DongSua => !!d).map(maXuat)).size]));
  }, [ds, nhom]);
  // Đổi tên Project của 1 nhóm → ghi Project cho mọi dòng của nhóm (trùng tên nhóm khác thì gộp thành 1 yêu cầu).
  const doiTenNhom = (keys: string[], ten: string) => {
    const t = ten.replace(/\s+/g, " ").trim();
    if (!t) return;
    const ks = new Set(keys);
    setDs((x) => x.map((d) => (ks.has(d.key) && d.project !== t ? { ...d, project: t } : d)));
  };
  // Trùng SO với yêu cầu khác chưa đóng — hỏi máy chủ khi danh sách SO đổi.
  const soKey = soDs.join("|");
  useEffect(() => {
    if (!soKey) {
      setTrung([]);
      return;
    }
    const t = setTimeout(() => {
      fetchTrungSo(soKey.split("|"))
        .then((r) => setTrung(r.filter((x) => x.id !== sua?.id)))
        .catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [soKey, sua?.id]);
  async function gui() {
    if (chan || busy) return;
    setBusy(true);
    setError(null);
    try {
      const dau = { donViNhan: sua?.donViNhan || "", lyDo: sua?.lyDo || "", workCenter: workCenter.trim(), ghiChu: ghiChu.trim(), fileName };
      if (tach) {
        const theoKey = new Map(ds.map((d) => [d.key, d]));
        const ps = await taoYeuCauXuatNhieu(
          dau,
          nhom.map((n) => n.keys.map((k) => theoKey.get(k)).filter((d): d is DongSua => !!d).map(guiDi))
        );
        // 1 file gốc gắn cho cả N yêu cầu (ảnh Zalo / Theo dõi xuất của từng yêu cầu chỉ lấy dòng của nó).
        if (fileGoc) await luuFileYeuCau(ps.map((p) => p.id), fileGoc.file, fileGoc.bang);
        onDone(ps);
        return;
      }
      const p = sua ? await suaYeuCauXuat(sua.id, { ...dau, dong: ds.map(guiDi) }) : await taoYeuCauXuat(dau, ds.map(guiDi));
      // Sửa (nhất là người duyệt sửa yêu cầu người khác): lưu file gốc không được thì bỏ qua, dòng đã lưu rồi.
      if (fileGoc) await (sua ? luuFileYeuCau([p.id], fileGoc.file, fileGoc.bang).catch(() => {}) : luuFileYeuCau([p.id], fileGoc.file, fileGoc.bang));
      onDone([p]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không gửi được");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal label={sua ? `Sửa yêu cầu xuất ${sua.maPhieu}` : "Tạo yêu cầu xuất"} onClose={onClose} full>
      <div className="flex-1 space-y-4 overflow-y-auto bg-[#F3F5F4] p-4 sm:p-5">
        {sua && daDuyetPhieu(sua.trangThai) && (
          <Bao>
            Yêu cầu <b>đã duyệt</b>: sửa xong vẫn giữ đã duyệt, kho và người duyệt được báo để <b>in lại phiếu</b> (bỏ phiếu in cũ). Mã kho đã
            xuất thì không xoá được, số yêu cầu không được nhỏ hơn số đã xuất.
          </Bao>
        )}
        {sua?.traLai && (
          <Bao loi>
            Bị trả lại ({sua.traLai.by}
            {sua.traLai.at ? `, ${fmtDateTime(sua.traLai.at)}` : ""}): <b>{sua.traLai.lyDo}</b>. Sửa xong bấm Gửi lại.
          </Bao>
        )}
        <section className={`${CARD} p-4`}>
          <label className="block max-w-[720px]">
            <span className="mb-1 block text-[13.5px] font-semibold text-[#3F4A44]">Ghi chú cho người duyệt</span>
            <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="Không bắt buộc" className={O_DAU} />
          </label>
          <p className="mt-2 text-[13px] text-[#5B6660]">Đơn vị nhận hàng, lý do xuất và work center do người duyệt điền khi duyệt.</p>
        </section>

        <section className={CARD}>
          <div className="flex flex-wrap items-center gap-2.5 border-b border-[#E3E8E5] px-4 py-3">
            <h3 className="mr-auto text-[16px] font-bold">
              Các dòng yêu cầu{ds.length ? ` (${ds.length} dòng, ${soDs.length} SO, ${tong.length} mã)` : ""}
              {fileName && <span className="ml-2 text-[13px] font-normal text-[#5B6660]">file {fileName}</span>}
            </h3>
            {fileDoc && (
              <label className="flex items-center gap-1.5 text-[13.5px] text-[#3F4A44]">
                Sheet
                <select
                  value={fileDoc.sheet}
                  onChange={(e) => chonFile(fileDoc.file, e.target.value)}
                  aria-label="Chọn sheet của file"
                  className="h-11 rounded-lg border border-[#D5DDD8] bg-white px-2 text-[13.5px] focus:border-[#0B6B3A] focus:outline-none"
                >
                  {fileDoc.sheets.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button type="button" onClick={() => fileRef.current?.click()} className={BTN_LINE}>
              <IconFileSpreadsheet size={18} /> {ds.length ? "Tải file khác" : "Tải file TEMPLATE"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".xls,.xlsx"
              className="hidden"
              aria-label="Chọn file TEMPLATE yêu cầu xuất"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) chonFile(f);
              }}
            />
            <button type="button" onClick={() => setMoDan((v) => !v)} className={BTN_LINE}>
              Dán dữ liệu
            </button>
            <button type="button" onClick={() => setDs((x) => [...x, tuGui({ ma: "", sl: 0, dvt: "" })])} className={BTN_LINE}>
              <IconPlus size={18} /> Thêm dòng
            </button>
          </div>
          {moDan && (
            <div className="space-y-2 border-b border-[#E3E8E5] bg-[#F7FAF8] px-4 py-3">
              <p className="text-[13.5px] text-[#3F4A44]">
                Copy các dòng trong file TEMPLATE (có hay không có dòng tiêu đề) hoặc 3 cột <b>Mã SAP | Số lượng | ĐVT</b> rồi dán vào đây. Dòng dán thêm vào sau các
                dòng đang có. Dán 3 cột thì gõ thêm SO, Project, Color ở bảng nếu có (để người duyệt gộp được).
              </p>
              <textarea
                value={dan}
                onChange={(e) => setDan(e.target.value)}
                rows={5}
                aria-label="Dữ liệu dán"
                placeholder={"P12ST2Z701\t1,5\tM\nP12SN49576\t10\tPAA"}
                className="w-full rounded-xl border border-[#D5DDD8] bg-white px-3 py-2 font-mono text-[13px] focus:border-[#0B6B3A] focus:outline-none"
              />
              <div className="flex gap-2">
                <button type="button" onClick={docDan} disabled={!dan.trim()} className={BTN_MAIN}>
                  Đọc dữ liệu dán
                </button>
                <button type="button" onClick={() => setMoDan(false)} className={BTN_LINE}>
                  Thôi
                </button>
              </div>
            </div>
          )}
          {bao && (
            <div className="px-4 pt-3">
              <Bao>{bao}</Bao>
            </div>
          )}
          {!ds.length ? (
            <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">
              Tải file TEMPLATE (sheet TEMPLATE, cột Material / Số Lượng / ĐơnVị…) hoặc dán dữ liệu, hoặc bấm Thêm dòng để gõ tay.
            </p>
          ) : (
            <div className="max-h-[46vh] overflow-auto">
              <table className="w-max min-w-full">
                <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                  <tr>
                    <th className={`${TH} w-[44px] pl-4 text-right`}>#</th>
                    {COT_SUA.map((c) => (
                      <th key={c.k} className={`${TH} ${c.so ? "text-right" : ""}`}>
                        {c.ten}
                      </th>
                    ))}
                    <th className={TH} />
                  </tr>
                </thead>
                <tbody>
                  {ds.map((d, i) => (
                    <tr key={d.key} className={`border-t border-[#EEF1EF] align-top ${loi[i] ? "bg-[#FFF5F3]" : ""}`}>
                      <td className="py-1.5 pl-4 pr-2 text-right text-[12.5px] tabular-nums text-[#5B6660]">{i + 1}</td>
                      {COT_SUA.map((c) => (
                        <td key={c.k} className={`px-1 py-1.5 ${c.w}`}>
                          <input
                            value={d[c.k]}
                            onChange={(e) => dat(d.key, c.k, e.target.value)}
                            inputMode={c.so ? "decimal" : undefined}
                            aria-label={`${c.ten} dòng ${i + 1}`}
                            className={`${O} ${c.so ? "text-right tabular-nums" : ""} ${c.k === "ma" || c.k === "maThayThe" ? `${CODE} font-bold` : ""}`}
                          />
                        </td>
                      ))}
                      <td className="whitespace-nowrap px-2 py-1.5">
                        <div className="flex items-center gap-1.5">
                          {loi[i] && <span className="text-[12.5px] font-semibold text-[#B42318]">{loi[i]}</span>}
                          {!loi[i] && maXuat(d) !== ma10(d.ma) && <span className="text-[12.5px] text-[#5B6660]">xuất bằng {maXuat(d)}</span>}
                          <button type="button" onClick={() => setDs((x) => x.filter((y) => y.key !== d.key))} aria-label={`Xoá dòng ${i + 1}`} className="rounded-lg p-1.5 text-[#9A3412] hover:bg-[#FFF5EC]">
                            <IconTrash size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {nhom.length > 1 && (
          <section className={CARD} aria-label="Tách yêu cầu theo Project">
            <div className="flex flex-wrap items-center gap-3 border-b border-[#E3E8E5] px-4 py-3">
              <div className="mr-auto min-w-0">
                <h3 className="text-[16px] font-bold">{gopHet ? "Gộp hết thành 1 yêu cầu" : `Tách thành ${nhom.length} yêu cầu, mỗi Project 1 yêu cầu`}</h3>
                <p className="text-[13px] text-[#5B6660]">
                  Project lấy theo cột Project của file, không có thì tra theo SO, vẫn không ra thì gom theo SO bỏ chữ màu ở cuối. Sửa tên Project
                  cho trùng nhau để gộp 2 nhóm.
                </p>
                {traLoi && <p className="mt-1 text-[13px] font-semibold text-[#9A3412]">Không tra được Project theo SO, đang tách theo SO gốc — sửa tên Project nếu cần.</p>}
              </div>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[14px] font-semibold text-[#3F4A44]">
                <input type="checkbox" checked={gopHet} onChange={(e) => setGopHet(e.target.checked)} className="h-5 w-5 accent-[#0B6B3A]" />
                Gộp hết thành 1 yêu cầu
              </label>
            </div>
            {!gopHet && (
              <div className="max-h-[40vh] overflow-auto">
                <table className="w-full min-w-[640px]">
                  <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                    <tr>
                      <th className={`${TH} w-[44px] pl-4 text-right`}>#</th>
                      <th className={`${TH} w-[230px]`}>Project</th>
                      <th className={TH}>SO</th>
                      <th className={TH}>Màu</th>
                      <th className={`${TH} text-right`}>Dòng</th>
                      <th className={`${TH} pr-4 text-right`}>Mã</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nhom.map((n, i) => {
                      const soMa = soMaNhom.get(n.khoa) || 0;
                      return (
                        <tr key={`${n.keys[0]}|${n.khoa}`} className="border-t border-[#EEF1EF] align-top">
                          <td className="py-2 pl-4 pr-2 text-right text-[12.5px] tabular-nums text-[#5B6660]">{i + 1}</td>
                          <td className="px-1 py-1.5">
                            <input
                              defaultValue={n.coProject ? n.ten : ""}
                              placeholder={n.coProject ? "" : `${n.ten} (chưa có Project)`}
                              aria-label={`Project yêu cầu ${i + 1}`}
                              onBlur={(e) => {
                                const v = e.target.value.trim();
                                if (!v) e.target.value = n.coProject ? n.ten : "";
                                else if (v !== (n.coProject ? n.ten : "")) doiTenNhom(n.keys, v);
                              }}
                              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                              className={`${O} min-h-11 sm:min-h-9 ${n.coProject ? "font-semibold" : "italic"}`}
                            />
                          </td>
                          <td className="px-3 py-2 text-[13px] leading-snug">{n.so.length ? n.so.join(", ") : <span className="text-[#5B6660]">Không SO</span>}</td>
                          <td className="px-3 py-2 text-[13px]">{n.mau.join(", ")}</td>
                          <td className="px-3 py-2 text-right text-[13px] tabular-nums">{n.keys.length}</td>
                          <td className="py-2 pl-3 pr-4 text-right text-[13px] tabular-nums">{soMa}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        {trung.length > 0 && (
          <Vang>
            SO đã có trong yêu cầu khác chưa đóng: {trungGon(trung)}. Vẫn gửi được, nhưng kiểm tra lại để không xin trùng vật tư.
          </Vang>
        )}
        {tong.length > 0 && (
          <section className={CARD}>
            <div className="px-4 pb-1 pt-3">
              <h3 className="text-[16px] font-bold">Tổng theo mã, như trên phiếu in ({tong.length} mã)</h3>
              <p className="text-[13.5px] text-[#5B6660]">
                {soDs.length ? `SO ${soDs.join(", ")}` : "Chưa có SO"}
                {prDs.length ? `. Project ${prDs.join(", ")}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 p-4 pt-2">
              {tong.map((g) => (
                <span key={g.ma} className={`rounded-lg border px-2.5 py-1 text-[13px] ${g.dvKhac ? "border-[#F0B8A8] bg-[#FFF5F3] text-[#9A3412]" : "border-[#E1EAE4] bg-[#F7FAF8]"}`}>
                  <b className={CODE}>{g.ma}</b> {fmtQty(g.sl)} {g.dvt}
                  {g.soDong > 1 && <span className="text-[#5B6660]">, {g.soDong} dòng</span>}
                  {g.goc.size > 0 && <span className="text-[#5B6660]">, thay {[...g.goc].join(", ")}</span>}
                  {g.dvKhac && <b>{tach ? ", 2 đơn vị (khác yêu cầu)" : ", 2 đơn vị"}</b>}
                </span>
              ))}
            </div>
          </section>
        )}
        {error && <Bao loi>{error}</Bao>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E3E8E5] bg-white px-5 py-3">
        {chan &&
          (dangTra > 0 && chan === "Đang tra Project theo SO…" ? (
            <span className="mr-auto flex items-center gap-2 text-[14px] text-[#5B6660]">
              <IconLoader2 size={16} className="animate-spin" /> {chan}
            </span>
          ) : (
            <span className="mr-auto text-[14px] font-semibold text-[#9A3412]">{chan}</span>
          ))}
        <button type="button" onClick={onClose} className={BTN_LINE}>
          Thôi
        </button>
        <button type="button" onClick={gui} disabled={!!chan || busy} className={BTN_MAIN}>
          {busy && <IconLoader2 size={18} className="animate-spin" />} {sua ? (sua.trangThai === "TRA_LAI" ? "Gửi lại" : daDuyetPhieu(sua.trangThai) ? "Lưu, in lại sau" : "Lưu") : tach ? `Gửi ${nhom.length} yêu cầu` : "Gửi yêu cầu"}
        </button>
      </div>
    </Modal>
  );
}

// SO gọn trong ô bảng: SO đầu + "và n SO khác", Project dòng dưới.
// anProject: bảng Duyệt yêu cầu xuất có cột Project riêng (02.12.2026) nên không hiện lại Project dưới SO.
export function SoGon({ p, anProject }: { p: { so: string; project: string }; anProject?: boolean }) {
  const ds = soCuaPhieu(p);
  if (!ds.length) return <span className="text-[#8A948F]">Chưa có</span>;
  return (
    <>
      <span className={`${CODE} text-[14.5px] font-bold`} title={ds.join(", ")}>
        {ds[0]}
      </span>
      {ds.length > 1 && <span className="text-[13px] text-[#5B6660]"> và {ds.length - 1} SO khác</span>}
      {boPhanPhieu(p).map((b) => (
        <BoPhanPill key={b} bp={b} />
      ))}
      {/* Phiếu gộp nhiều Project: 1 dòng cắt gọn (rê chuột xem hết) — không kéo giãn cột SO (03/12/2026). */}
      {p.project && !anProject && (
        <span className="block max-w-[240px] truncate text-[12.5px] text-[#5B6660]" title={p.project}>
          {p.project}
        </span>
      )}
    </>
  );
}

// Cột Project của bảng Duyệt yêu cầu xuất (02.12.2026): tối đa 2 Project, mỗi Project 1 dòng, còn lại "và N Project khác"
// (rê chuột vào ô xem hết). Cột co vừa nội dung để Đơn vị nhận nằm sát.
function ProjectGon({ project }: { project: string }) {
  const ds = [...new Set((project || "").split(",").map((x) => x.trim()).filter(Boolean))];
  if (!ds.length) return <span className="text-[#8A948F]">Chưa có</span>;
  return (
    <>
      {ds.slice(0, 2).map((x) => (
        <span key={x} className="block text-[14px] font-semibold leading-snug">
          {x}
        </span>
      ))}
      {ds.length > 2 && <span className="block text-[12.5px] text-[#5B6660]">và {ds.length - 2} Project khác</span>}
    </>
  );
}

// ───────────────────────── Danh sách ─────────────────────────
const LOC: { id: "" | PhieuTrangThai; label: string }[] = [
  { id: "", label: "Tất cả" },
  { id: "NHAP", label: "Chờ duyệt" },
  { id: "TRA_LAI", label: "Trả lại" },
  { id: "DA_DUYET", label: "Đã duyệt, chưa xuất" },
  { id: "DANG_XUAT", label: "Đang xuất" },
  { id: "DA_XUAT_DU", label: "Đã xuất đủ" },
  { id: "DA_DONG", label: "Đã đóng" },
  { id: "DA_GOP", label: "Đã gộp" },
];

// Cột bảng danh sách + cách lọc kiểu Excel (03/12/2026). Mã phiếu xếp theo ngày tạo; SO / Project 1 phiếu có thể nhiều giá trị.
const splitPhay = (s: string) => (s || "").split(",").map((x) => x.trim());
const COT_YC: (CotLoc<PhieuXuat> & { th?: string })[] = [
  { key: "maPhieu", ten: "Mã phiếu", th: "pl-4", giaTri: (p) => [p.maPhieu], sapXep: (p) => p.createdAt || "" },
  { key: "so", ten: "SO", th: "w-px", giaTri: (p) => soCuaPhieu(p) },
  { key: "project", ten: "Project", th: "w-px", giaTri: (p) => splitPhay(p.project) },
  { key: "donViNhan", ten: "Đơn vị nhận", giaTri: (p) => [p.donViNhan] },
  { key: "lyDo", ten: "Lý do xuất", giaTri: (p) => [p.lyDo] },
  { key: "soMa", ten: "Mã", th: "text-right", giaTri: (p) => [String(p.soMa)], sapXep: (p) => p.soMa },
  { key: "trangThai", ten: "Trạng thái", giaTri: (p) => [ttTenPhieu(p)] },
  { key: "soXkSap", ten: "Số XK SAP", giaTri: (p) => [p.soXkSap] },
  { key: "nguoiTao", ten: "Người tạo", giaTri: (p) => [p.createdByName] },
  { key: "duyet", ten: "Duyệt", giaTri: (p) => [p.duyetByName || "Chưa"] },
];
const tenCotYc = (k: string) => (k === "uuTien" ? "Ưu tiên" : COT_YC.find((c) => c.key === k)?.ten || k);
// Bộ lọc nhớ theo máy, riêng từng màn (Tạo / Duyệt). localStorage có thể bị chặn → bỏ qua.
function useLocNho(cheDo: string) {
  const khoa = `kho_yc_loc_${cheDo}`;
  const [loc, setLoc] = useState<BoLoc>(LOC_TRONG);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc bộ lọc nhớ sau khi gắn (tránh lệch SSR)
      setLoc(docLoc(window.localStorage.getItem(khoa)));
    } catch {
      /* bị chặn */
    }
  }, [khoa]);
  const dat = useCallback(
    (f: (l: BoLoc) => BoLoc) =>
      setLoc((cu) => {
        const moi = f(cu);
        try {
          if (soCotDangLoc(moi) || moi.sapXep) window.localStorage.setItem(khoa, JSON.stringify(moi));
          else window.localStorage.removeItem(khoa);
        } catch {
          /* bị chặn */
        }
        return moi;
      }),
    [khoa]
  );
  return [loc, dat] as const;
}

// cheDo "tao": mục Tạo yêu cầu xuất (link /chung-tu); "duyet": mục Duyệt yêu cầu xuất (link /duyet-xuat, web kho). toi: MSNV đang
// dùng (người tạo thấy nút Sửa / Xoá yêu cầu của mình).
export default function KhoYeuCauXuatView({ cheDo, coQuyenDuyet, toi, initOpenId }: { cheDo: "tao" | "duyet"; coQuyenDuyet: boolean; toi: string; initOpenId?: string }) {
  const [list, setList] = useState<PhieuXuat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bao, setBao] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tt, setTt] = useState<"" | PhieuTrangThai>("");
  const [openId, setOpenId] = useState<string | null>(initOpenId || null);
  const [tao, setTao] = useState(false);
  // Gộp yêu cầu (người duyệt): nhóm gợi ý cùng Project + màu, các yêu cầu đã tick.
  const choGop = cheDo === "duyet" && coQuyenDuyet;
  const [nhomGop, setNhomGop] = useState<YcNhomGop[] | null>(null);
  const [chon, setChon] = useState<Set<string>>(() => new Set());
  const [gopBusy, setGopBusy] = useState(false);
  const loadGop = useCallback(() => {
    if (!choGop) return;
    fetchGoiYGop()
      .then((g) => {
        setNhomGop(g);
        setChon((x) => new Set([...x].filter((id) => g.some((n) => n.phieu.some((p) => p.id === id)))));
      })
      .catch(() => setNhomGop([]));
  }, [choGop]);
  useEffect(loadGop, [loadGop]);
  const doiChon = (id: string) =>
    setChon((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  async function gop(g: YcNhomGop, ids: string[]) {
    const ma = g.phieu.filter((p) => ids.includes(p.id)).map((p) => p.maPhieu);
    if (!confirm(`Gộp ${ma.join(", ")} (Project ${g.project}, màu ${g.mau}) thành 1 phiếu mới chờ duyệt? Các yêu cầu này sẽ thành "Đã gộp".`)) return;
    setGopBusy(true);
    setError(null);
    try {
      const moi = await gopYeuCau(ids);
      setBao(`Đã gộp ${ma.join(", ")} thành ${moi.maPhieu} (${moi.dong.length} mã), chờ duyệt.`);
      setChon(new Set());
      setOpenId(moi.id);
      load(q);
      loadGop();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không gộp được");
    } finally {
      setGopBusy(false);
    }
  }
  // Danh sách chờ duyệt KHÔNG theo ô tìm — để số Ưu tiên + câu hỏi "chưa tới lượt" đúng cả khi đang tìm 1 phiếu.
  const [choDs, setChoDs] = useState<PhieuXuat[] | null>(null);
  const load = useCallback(
    (query: string) => {
      fetchPhieuXuat({ loai: "YC", q: query.trim() })
        .then((r) => {
          setList(r);
          setError(null);
          if (!query.trim()) setChoDs(r.filter((p) => p.trangThai === "NHAP"));
        })
        .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách yêu cầu"));
      if (query.trim() && cheDo === "duyet")
        fetchPhieuXuat({ loai: "YC", trangThai: "NHAP" })
          .then(setChoDs)
          .catch(() => {});
    },
    [cheDo]
  );
  useEffect(() => {
    const t = setTimeout(() => load(q), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, load]);
  const reload = useCallback(() => {
    load(q);
    loadGop();
  }, [load, q, loadGop]);
  // 19/11/2026: lọc theo bộ phận (theo mã SO: Kinh doanh / Công nghệ).
  const [bp, setBp] = useState<BoPhan | "">("");
  // 03/12/2026: lọc cột kiểu Excel cộng dồn với nút trạng thái, ô tìm, KD / CN.
  const [loc, setLoc] = useLocNho(cheDo);
  const truocLoc = (list || []).filter((p) => (!tt || p.trangThai === tt) && (!bp || boPhanPhieu(p).includes(bp)));
  // 03/12/2026: vị trí trong thứ tự ưu tiên của yêu cầu chờ duyệt (máy chủ trả chờ duyệt theo ưu tiên → ngày xuất → ngày tạo).
  const thuTuCho = useMemo(() => {
    const m = new Map<string, { vt: number; truoc: number }>();
    let truoc = 0;
    (choDs || [])
      .filter((p) => p.trangThai === "NHAP")
      .forEach((p, i) => {
        m.set(p.id, { vt: i + 1, truoc });
        if (p.uuTien != null) truoc++;
      });
    return m;
  }, [choDs]);
  // Mục Duyệt: cột Ưu tiên đầu bảng, trước Mã phiếu (03/12/2026 chiều) — số thứ tự của yêu cầu chờ duyệt, phiếu khác để trống.
  const cot = useMemo<(CotLoc<PhieuXuat> & { th?: string })[]>(
    () =>
      cheDo === "duyet"
        ? [
            { key: "uuTien", ten: "Ưu tiên", th: "w-px pl-4", giaTri: (p) => (thuTuCho.has(p.id) ? [String(thuTuCho.get(p.id)!.vt)] : []), sapXep: (p) => thuTuCho.get(p.id)?.vt ?? "" },
            ...COT_YC.map((c) => (c.key === "maPhieu" ? { ...c, th: "" } : c)),
          ]
        : COT_YC,
    [cheDo, thuTuCho]
  );
  const shown = apDungLoc(truocLoc, cot, loc);
  const dangLoc = soCotDangLoc(loc) > 0;
  const dem = (k: "" | PhieuTrangThai) => (list ? (k ? list.filter((p) => p.trangThai === k).length : list.length) : undefined);

  return (
    <div className="space-y-4">
      <section className={CARD}>
        <CardHead
          title={cheDo === "tao" ? "Yêu cầu xuất kho" : "Duyệt yêu cầu xuất"}
          sub={
            cheDo === "tao"
              ? "Tải file TEMPLATE hoặc dán dữ liệu, xem lại rồi gửi. Người duyệt duyệt xong, kho in phiếu và xuất theo phiếu."
              : "Duyệt hoặc trả lại yêu cầu, ghi Số XK SAP, in phiếu xuất kho có QR để kho quét xuất trên app."
          }
        >
          {cheDo === "tao" && (
            <button type="button" onClick={() => setTao(true)} className={BTN_MAIN}>
              <IconPlus size={18} /> Tạo yêu cầu xuất
            </button>
          )}
        </CardHead>
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap gap-2">
            {LOC.map((l) => {
              const on = tt === l.id;
              const n = dem(l.id);
              const c = l.id ? PHIEU_TT_MAU[l.id] : { bg: "#FFFFFF", fg: "#1B2620" };
              return (
                <button
                  key={l.id || "all"}
                  type="button"
                  onClick={() => setTt(l.id)}
                  aria-pressed={on}
                  className={`min-h-10 rounded-xl border px-3.5 text-[14px] font-semibold ${on ? "border-[#14233A] ring-2 ring-[#14233A]/15" : "border-[#D5DDD8]"}`}
                  style={{ background: on ? c.bg : "#fff", color: c.fg }}
                >
                  {l.label}
                  {n != null && <span className="ml-1.5 tabular-nums opacity-80">{n}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <SearchBox value={q} onChange={setQ} placeholder="Tìm SO, Project, mã phiếu, đơn vị nhận, lý do, Số XK SAP, người tạo" className="w-full max-w-[560px]" />
            <BoPhanLoc value={bp} onChange={setBp} />
          </div>
          <DaiDangLoc
            loc={loc}
            tenCot={tenCotYc}
            onBoCot={(k) => setLoc((l) => datLocCot(l, k, [], []))}
            onBoHet={() => setLoc(() => LOC_TRONG)}
          />
          {bao && <Bao>{bao}</Bao>}
          {error && <Bao loi>{error}</Bao>}
          {choGop && nhomGop && nhomGop.length > 0 && (
            <div className="rounded-2xl border border-[#D7E6DC] bg-[#F4F9F6]">
              <div className="border-b border-[#D7E6DC] px-4 py-3">
                <h3 className="text-[16px] font-bold">Có thể gộp ({nhomGop.length} nhóm)</h3>
                <p className="text-[13.5px] text-[#5B6660]">
                  Yêu cầu chờ duyệt có mọi dòng cùng Project và cùng màu. Tick từ 2 yêu cầu trong 1 nhóm rồi bấm Gộp: máy tạo 1 phiếu mới chờ duyệt, các yêu cầu cũ
                  thành &quot;Đã gộp&quot;.
                </p>
              </div>
              <div className="grid gap-3 p-4 lg:grid-cols-2">
                {nhomGop.map((g) => {
                  const ids = g.phieu.filter((p) => chon.has(p.id)).map((p) => p.id);
                  return (
                    <div key={g.key} className="rounded-xl border border-[#E1EAE4] bg-white p-3">
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <span className="text-[15px] font-bold">
                          Project {g.project}, màu {g.mau}
                        </span>
                        <span className="shrink-0 text-[13px] text-[#5B6660]">{g.phieu.length} yêu cầu</span>
                      </div>
                      <ul className="space-y-1.5">
                        {g.phieu.map((p) => (
                          <li key={p.id}>
                            <label className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-1.5 ${chon.has(p.id) ? "border-[#0B6B3A] bg-[#F4F9F6]" : "border-[#E1EAE4]"}`}>
                              <input type="checkbox" checked={chon.has(p.id)} onChange={() => doiChon(p.id)} aria-label={`Chọn ${p.maPhieu} để gộp`} className="h-5 w-5 shrink-0 accent-[#0B6B3A]" />
                              <span className="min-w-0 flex-1">
                                <span className={`${CODE} text-[15px] font-bold`}>{p.maPhieu}</span>
                                <span className="ml-2 text-[13px] text-[#3F4A44]">SO {soCuaPhieu(p).join(", ") || "chưa có"}</span>
                                <span className="block truncate text-[12.5px] text-[#5B6660]">
                                  {p.donViNhan}, {p.soMa} mã, {p.createdByName} {fmtDateTime(p.createdAt)}
                                </span>
                              </span>
                              <button type="button" onClick={() => setOpenId(p.id)} className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-semibold text-[#0B6B3A] hover:bg-[#EAF5EE]">
                                Xem
                              </button>
                            </label>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#5B6660]">{ids.length ? `Đã chọn ${ids.length}` : "Tick từ 2 yêu cầu"}</span>
                        <button type="button" disabled={ids.length < 2 || gopBusy} onClick={() => gop(g, ids)} className={BTN_MAIN}>
                          {gopBusy && <IconLoader2 size={18} className="animate-spin" />} {ids.length >= 2 ? `Gộp ${ids.length} yêu cầu` : "Gộp"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="max-h-[640px] overflow-auto rounded-xl border border-[#E3E8E5]">
            <table className="w-full">
              <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                <tr>
                  {cot.map((c) => (
                    <th key={c.key} className={`${TH} ${c.th || ""} ${(loc.chon[c.key] || []).length ? "bg-[#EAF5EE] text-[#0B6B3A]" : ""}`}>
                      <TieuDeLoc
                        ten={c.ten}
                        cotKey={c.key}
                        loc={loc}
                        canPhai={c.key === "soMa"}
                        layGiaTri={() => giaTriCot(truocLoc, cot, loc, c.key)}
                        onApDung={(chon, tat) => setLoc((l) => datLocCot(l, c.key, chon, tat))}
                        onSapXep={(tang) => setLoc((l) => ({ ...l, sapXep: { key: c.key, tang } }))}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} onClick={() => setOpenId(p.id)} className="cursor-pointer border-t border-[#EEF1EF] hover:bg-[#F8FAF9]">
                    {cheDo === "duyet" && (
                      <td className={`${TD} whitespace-nowrap pl-4`}>
                        <OUuTien t={thuTuCho.get(p.id)} chuaXep={p.uuTien == null} />
                      </td>
                    )}
                    <td className={`${TD} whitespace-nowrap ${cheDo === "duyet" ? "" : "pl-4"}`}>
                      <button type="button" onClick={() => setOpenId(p.id)} className={`${CODE} text-[16px] font-bold text-black hover:underline`}>
                        {p.maPhieu}
                      </button>
                      {p.fileName && <span className="block max-w-[220px] truncate text-[12.5px] text-[#5B6660]">{p.fileName}</span>}
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>
                      <SoGon p={p} anProject />
                    </td>
                    <td className={`${TD} whitespace-nowrap`} title={p.project?.trim() || undefined}>
                      <ProjectGon project={p.project} />
                    </td>
                    <td className={`${TD} max-w-[200px] truncate`}>{p.donViNhan}</td>
                    <td className={`${TD} max-w-[200px] truncate`}>{p.lyDo}</td>
                    <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                      {p.trangThai === "DANG_XUAT" || p.trangThai === "DA_XUAT_DU" ? `${p.soMaDu}/${p.soMa}` : p.soMa}
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>
                      <PhieuPill tt={p.trangThai} loai={p.loai} />
                      {p.gopVao && <span className="block text-[12.5px] text-[#5B3E96]">vào {p.gopVao.maPhieu}</span>}
                      {p.trangThai === "NHAP" && p.ngayXuat && (
                        <span className="mt-1 flex flex-wrap items-center gap-1">
                          <NhanNgayXuat ngayXuat={p.ngayXuat} gon />
                        </span>
                      )}
                    </td>
                    <td className={`${TD} whitespace-nowrap font-semibold`}>{p.soXkSap}</td>
                    <td className={`${TD} whitespace-nowrap`}>
                      {p.createdByName}
                      <span className="block text-[12.5px] text-[#5B6660]">{fmtDateTime(p.createdAt)}</span>
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>
                      {p.duyetByName || <span className="text-[#8A948F]">Chưa</span>}
                      {p.duyetAt && <span className="block text-[12.5px] text-[#5B6660]">{fmtDateTime(p.duyetAt)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list && !shown.length && (
              <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">
                {dangLoc && truocLoc.length ? (
                  <>
                    Không có yêu cầu nào khớp bộ lọc cột.{" "}
                    <button type="button" onClick={() => setLoc((l) => ({ ...l, chon: {} }))} className="font-semibold text-[#0B6B3A] underline">
                      Bỏ lọc cột
                    </button>
                  </>
                ) : q || tt || bp ? "Không có yêu cầu nào khớp." : cheDo === "tao" ? "Chưa có yêu cầu xuất nào. Bấm Tạo yêu cầu xuất để tải file TEMPLATE." : "Chưa có yêu cầu xuất nào."}
              </p>
            )}
            {!list && !error && <Spin />}
          </div>
        </div>
      </section>
      {tao && (
        <TaoYeuCauModal
          onClose={() => setTao(false)}
          onDone={(ps) => {
            setTao(false);
            setBao(baoDaGui(ps));
            reload();
          }}
        />
      )}
      {openId && <YeuCauDrawer key={openId} id={openId} coQuyenDuyet={coQuyenDuyet} toi={toi} truocDo={thuTuCho.get(openId)?.truoc || 0} onClose={() => setOpenId(null)} onChanged={reload} onMo={setOpenId} />}
    </div>
  );
}

// ───────────────────────── Chi tiết 1 yêu cầu ─────────────────────────
// onMo: mở phiếu khác trong cùng khung (phiếu gộp, yêu cầu gốc).
export function YeuCauDrawer({
  id,
  coQuyenDuyet,
  toi,
  onClose,
  onChanged,
  onMo,
  truocDo = 0,
}: {
  id: string;
  coQuyenDuyet: boolean;
  toi: string;
  onClose: () => void;
  onChanged: () => void;
  onMo?: (id: string) => void;
  // 03/12/2026: số yêu cầu chờ duyệt đã xếp ưu tiên đứng trước phiếu này — duyệt phiếu chưa tới lượt thì hỏi xác nhận.
  truocDo?: number;
}) {
  const [p, setP] = useState<PhieuChiTiet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<"ma" | "file" | "xuat">("ma");
  const [sap, setSap] = useState("");
  const [traLai, setTraLai] = useState<string | null>(null);
  const [sua, setSua] = useState(false);
  const [moMa, setMoMa] = useState<string | null>(null);
  // 03/12/2026: mã đang sửa cách chia theo ngày nhập.
  const [suaNgay, setSuaNgay] = useState<string | null>(null);
  const [duyetMo, setDuyetMo] = useState(false);
  const [dau, setDau] = useState<DauDuyet>({ donViNhan: "", lyDo: "", workCenter: "", ghiChu: "" });
  const nhan = useCallback((d: PhieuChiTiet) => {
    setP(d);
    setSap(d.soXkSap);
    setDau(dauCua(d));
  }, []);
  useEffect(() => {
    fetchPhieuChiTiet(id)
      .then(nhan)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được yêu cầu"));
  }, [id, nhan]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sua && !duyetMo && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, sua, duyetMo]);

  async function run(key: string, fn: () => Promise<string | void>) {
    setBusy(key);
    setError(null);
    setMsg(null);
    try {
      const m = await fn();
      if (m) setMsg(m);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(null);
    }
  }
  const laToi = !!p && !!toi && p.createdByEmp === toi;
  const choDuyet = p?.trangThai === "NHAP";
  const chuaDuyet = choDuyet || p?.trangThai === "TRA_LAI";
  // Đã gộp: chỉ xem (kho in / xuất theo phiếu gộp).
  const daGop = p?.trangThai === "DA_GOP";
  const daDuyet = !!p && !chuaDuyet && !daGop;
  const suaSauDuyet = !!p && (laToi || coQuyenDuyet) && daDuyetPhieu(p.trangThai);
  const suaDuoc = !!p && ((laToi && chuaDuyet) || (coQuyenDuyet && choDuyet) || suaSauDuyet);
  const gopTu = p?.gopTu || [];
  const xoaDuoc = !!p && chuaDuyet && (laToi || coQuyenDuyet) && !gopTu.length;
  const tachDuoc = !!p && coQuyenDuyet && choDuyet && gopTu.length > 0;
  // Sau duyệt, chưa đóng: người duyệt sửa đầu phiếu rồi in lại.
  const suaDauDuoc = !!p && coQuyenDuyet && (p.trangThai === "DA_DUYET" || p.trangThai === "DANG_XUAT" || p.trangThai === "DA_XUAT_DU");
  const dauDoi = !!p && JSON.stringify(dauGui(dau)) !== JSON.stringify(dauGui(dauCua(p)));
  const soDs = p ? soCuaPhieu(p) : [];
  // Phiếu gộp nhiều SO: mỗi mã chia theo SO (cộng các dòng file cùng mã + cùng SO).
  const theoSo = useMemo(() => {
    const m = new Map<string, Map<string, number>>();
    for (const c of p?.chiTiet || []) {
      const a = m.get(c.ma) || new Map<string, number>();
      a.set(c.text, Math.round(((a.get(c.text) || 0) + c.sl) * 1000) / 1000);
      m.set(c.ma, a);
    }
    return m;
  }, [p]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Yêu cầu xuất ${p?.maPhieu || ""}`}>
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-black/35" />
      <div className="relative flex h-full w-full max-w-[1000px] flex-col bg-[#F3F5F4] shadow-2xl motion-safe:animate-[khoDrawer_200ms_ease-out]">
        <div className="flex items-start justify-between gap-3 border-b border-[#D5DBD6] bg-white px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={`${CODE} text-[26px] font-bold leading-tight text-black`}>{p?.maPhieu || "…"}</span>
              {p && <PhieuPill tt={p.trangThai} loai={p.loai} />}
            </div>
            {p && (
              <div className="mt-0.5 text-[14px] text-[#5B6660]">
                {soDs.length > 0 && (
                  <>
                    SO <b className={`${CODE} text-[15px] text-[#1B2620]`}>{soDs.join(", ")}</b>
                    {p.project && `, Project ${p.project}`}
                    <br />
                  </>
                )}
                {p.donViNhan || p.lyDo ? (
                  <>
                    <b className="text-[#1B2620]">{p.donViNhan || "Chưa có đơn vị nhận"}</b>, {p.lyDo || "chưa có lý do"}
                  </>
                ) : (
                  "Đơn vị nhận, lý do: người duyệt điền khi duyệt"
                )}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-[#F4F6F4]">
            <IconX size={19} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && <Bao loi>{error}</Bao>}
          {msg && <Bao>{msg}</Bao>}
          {!p && !error && <Spin />}
          {p && (
            <>
              {p.traLai && (
                <Bao loi>
                  Trả lại ({p.traLai.by}
                  {p.traLai.at ? `, ${fmtDateTime(p.traLai.at)}` : ""}): <b>{p.traLai.lyDo}</b>
                  {laToi ? ". Bấm Sửa, sửa xong Gửi lại." : ". Chờ người tạo sửa và gửi lại."}
                </Bao>
              )}
              {p.gopVao && (
                <p className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F1ECFA] px-4 py-3 text-[14px] text-[#4A2F80]">
                  <span>
                    Yêu cầu này đã được người duyệt gộp vào <b className={CODE}>{p.gopVao.maPhieu}</b>. Kho xuất theo phiếu gộp.
                  </span>
                  {onMo && (
                    <button type="button" onClick={() => onMo(p.gopVao!.id)} className="ml-auto rounded-lg border border-[#C9B8EA] bg-white px-3 py-1.5 font-semibold">
                      Mở {p.gopVao.maPhieu}
                    </button>
                  )}
                </p>
              )}
              {gopTu.length > 0 && (
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-[#F1ECFA] px-4 py-3 text-[14px] text-[#4A2F80]">
                  <span>Phiếu gộp từ</span>
                  {gopTu.map((g) =>
                    onMo ? (
                      <button key={g.id} type="button" onClick={() => onMo(g.id)} className={`${CODE} rounded-md bg-white px-2 py-0.5 font-bold underline-offset-2 hover:underline`}>
                        {g.maPhieu}
                      </button>
                    ) : (
                      <b key={g.id} className={CODE}>
                        {g.maPhieu}
                      </b>
                    )
                  )}
                  <span>({[...new Set(gopTu.map((g) => g.createdByName))].join(", ")} tạo)</span>
                </p>
              )}
              {(p.trungSo || []).length > 0 && chuaDuyet && (
                <Vang>
                  SO đã có trong yêu cầu khác chưa đóng: {trungGon(p.trungSo || [])}. Kiểm tra để không xuất trùng.
                </Vang>
              )}
              <section className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-2xl border border-[#E3E8E5] bg-white p-4 text-[14px] sm:grid-cols-4">
                <Info k={soDs.length > 1 ? `SO (${soDs.length})` : "SO"} v={soDs.join(", ") || "Chưa có"} wide />
                <Info k="Project" v={p.project || "Không có"} wide />
                {!suaDauDuoc && (
                  <>
                    <Info k="Đơn vị nhận hàng" v={p.donViNhan || "Chưa có"} wide />
                    <Info k="Lý do xuất" v={p.lyDo || "Chưa có"} wide />
                  </>
                )}
                <Info k="Xuất tại kho" v={p.xuatTaiKho || "Kho NVL SP"} />
                {p.ngayXuat && <Info k="Ngày xuất dự kiến" v={p.ngayXuat.split("-").reverse().join("/")} />}
                {!suaDauDuoc && <Info k="Work center" v={p.workCenter || "Không có"} />}
                <Info k="Tạo yêu cầu" v={`${p.createdByName}, ${fmtDateTime(p.createdAt)}`} wide />
                <Info k="Duyệt" v={p.duyetAt ? `${p.duyetByName}, ${fmtDateTime(p.duyetAt)}` : "Chưa duyệt"} wide />
                {p.suaSauDuyet && <Info k="Sửa sau duyệt" v={`${p.suaSauDuyet.by}, ${fmtDateTime(p.suaSauDuyet.at)} — in lại phiếu`} wide />}
                {p.dongAt && <Info k="Đóng phiếu" v={`${p.dongByName}, ${fmtDateTime(p.dongAt)}`} wide />}
                {p.fileGoc && p.fileGoc.length > 0 ? <FileGocInfo ds={p.fileGoc} /> : p.fileName && <Info k="File" v={p.fileName} wide />}
                {p.ghiChu && !suaDauDuoc && <Info k="Ghi chú" v={p.ghiChu} wide />}
                <div className="col-span-2 min-w-0">
                  <div className="text-[12.5px] text-[#5B6660]">Số XK SAP</div>
                  {coQuyenDuyet && !daGop ? (
                    <div className="mt-0.5 flex gap-2">
                      <input value={sap} onChange={(e) => setSap(e.target.value)} placeholder="Điền sau khi làm SAP" aria-label="Số XK SAP" className="min-h-10 min-w-0 flex-1 rounded-xl border border-[#D5DDD8] px-3 font-semibold focus:border-[#0B6B3A] focus:outline-none" />
                      <button
                        type="button"
                        disabled={busy === "sap" || sap.trim() === p.soXkSap}
                        onClick={() => run("sap", async () => (nhan(await datSoXkSap(p.id, sap.trim())), "Đã lưu Số XK SAP."))}
                        className={BTN_LINE}
                      >
                        Lưu
                      </button>
                    </div>
                  ) : (
                    <div className="font-semibold text-[#1B2620]">{p.soXkSap || "Chưa có"}</div>
                  )}
                </div>
              </section>
              {suaDauDuoc && (
                <section className="space-y-3 rounded-2xl border border-[#E3E8E5] bg-white p-4">
                  <h3 className="text-[15px] font-bold">Thông tin in trên phiếu</h3>
                  <DauFields v={dau} onChange={setDau} id="dau" />
                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    {dauDoi && thieuDau(dau) && <span className="mr-auto text-[14px] text-[#9A3412]">{thieuDau(dau)}</span>}
                    {dauDoi && (
                      <button type="button" onClick={() => setDau(dauCua(p))} className={BTN_LINE}>
                        Bỏ sửa
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!dauDoi || !!thieuDau(dau) || !!busy}
                      onClick={() => run("dau", async () => (nhan(await suaYeuCauXuat(p.id, dauGui(dau))), "Đã lưu. Bấm In phiếu để in lại."))}
                      className={BTN_LINE}
                    >
                      {busy === "dau" && <IconLoader2 size={18} className="animate-spin" />} Lưu
                    </button>
                  </div>
                </section>
              )}

              <div className="flex flex-wrap gap-2.5">
                {coQuyenDuyet && choDuyet && (
                  <>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => {
                        if (truocDo && !confirm(`Còn ${truocDo} yêu cầu ưu tiên hơn đang chờ duyệt (xem tab Thứ tự ưu tiên). Vẫn duyệt ${p.maPhieu} trước?`)) return;
                        setDuyetMo(true);
                      }}
                      className={BTN_MAIN}
                    >
                      Duyệt
                    </button>
                    <button type="button" disabled={!!busy} onClick={() => setTraLai(traLai == null ? "" : null)} className={BTN_LINE}>
                      Trả lại
                    </button>
                  </>
                )}
                {daDuyet && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => {
                      // 03/12/2026: Số XK SAP đang gõ mà chưa bấm Lưu → lưu trước rồi in số mới (trước đây tờ in trống).
                      const moi = sap.trim();
                      if (!coQuyenDuyet || moi === p.soXkSap) return inPhieuXuat(p, window.location.origin);
                      if (!moi) return setError("Nhập Số XK SAP trước khi in");
                      run("in", async () => {
                        const d = await datSoXkSap(p.id, moi);
                        nhan(d);
                        inPhieuXuat(d, window.location.origin);
                        return "Đã lưu Số XK SAP và mở hộp in phiếu.";
                      });
                    }}
                    className={daDuyet && !(coQuyenDuyet && choDuyet) ? BTN_MAIN : BTN_LINE}
                  >
                    {busy === "in" ? <IconLoader2 size={18} className="animate-spin" /> : <IconPrinter size={18} />} In phiếu
                  </button>
                )}
                {suaDuoc && (
                  <button type="button" disabled={!!busy} onClick={() => setSua(true)} className={BTN_LINE}>
                    {suaSauDuyet ? "Sửa dòng" : "Sửa"}
                  </button>
                )}
                {tachDuoc && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() =>
                      confirm(`Tách lại ${p.maPhieu}? ${gopTu.map((g) => g.maPhieu).join(", ")} trở về chờ duyệt, phiếu gộp bị xoá.`) &&
                      run("tach", async () => {
                        await tachPhieuGop(p.id);
                        onClose();
                      })
                    }
                    className={BTN_LINE}
                  >
                    Tách lại
                  </button>
                )}
                {xoaDuoc && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() =>
                      confirm(`Xoá yêu cầu ${p.maPhieu}?`) &&
                      run("xoa", async () => {
                        await xoaPhieuXuat(p.id);
                        onClose();
                      })
                    }
                    className={`${BTN_LINE} text-[#9A3412]`}
                  >
                    Xoá
                  </button>
                )}
                {coQuyenDuyet && (p.trangThai === "DA_DUYET" || p.trangThai === "DANG_XUAT" || p.trangThai === "DA_XUAT_DU") && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => confirm(`Đóng phiếu ${p.maPhieu}? Kho sẽ không xuất theo phiếu này nữa.`) && run("dong", async () => (nhan(await dongPhieuXuat(p.id)), "Đã đóng phiếu."))}
                    className={BTN_LINE}
                  >
                    Đóng phiếu
                  </button>
                )}
              </div>
              {traLai != null && (
                <div className="space-y-2 rounded-2xl border border-[#F0C9B8] bg-[#FFF8F4] p-4">
                  <label className="block text-[14px] font-semibold text-[#9A3412]" htmlFor="yc-tra-lai">
                    Lý do trả lại (người tạo sẽ thấy để sửa)
                  </label>
                  <textarea id="yc-tra-lai" value={traLai} onChange={(e) => setTraLai(e.target.value)} rows={2} className="w-full rounded-xl border border-[#E8C3B0] bg-white px-3 py-2 text-[14px] focus:outline-none" />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!traLai.trim() || !!busy}
                      onClick={() =>
                        run("tra", async () => {
                          nhan(await traLaiYeuCau(p.id, traLai.trim()));
                          setTraLai(null);
                          return "Đã trả lại, đã báo người tạo.";
                        })
                      }
                      className={BTN_MAIN}
                    >
                      Trả lại yêu cầu
                    </button>
                    <button type="button" onClick={() => setTraLai(null)} className={BTN_LINE}>
                      Thôi
                    </button>
                  </div>
                </div>
              )}

              <section className="rounded-2xl border border-[#E3E8E5] bg-white">
                <div role="tablist" className="flex gap-1 border-b border-[#E3E8E5] px-3 pt-2">
                  {(
                    [
                      ["ma", `Theo mã (${p.dong.length})`],
                      ["file", `Dòng trong file (${p.chiTiet.length})`],
                      ["xuat", `Lịch sử xuất (${p.lichSu.length})`],
                    ] as const
                  ).map(([k, ten]) => (
                    <button
                      key={k}
                      type="button"
                      role="tab"
                      aria-selected={tab === k}
                      onClick={() => setTab(k)}
                      className={`-mb-px min-h-10 border-b-2 px-3 text-[14px] font-semibold ${tab === k ? "border-[#0B6B3A] text-[#0B6B3A]" : "border-transparent text-[#5B6660]"}`}
                    >
                      {ten}
                    </button>
                  ))}
                </div>
                <div className="max-h-[52vh] overflow-auto">
                  {tab === "ma" && (
                    <table className="w-full">
                      <thead className="sticky top-0 bg-[#F6F8F7]">
                        <tr>
                          {["TT", "Mã SAP", "Tên vật tư", "ĐVT", "Yêu cầu", "Ngày nhập", "Đã xuất", "Còn lại", "Tồn kho", "Ghi chú"].map((h, i) => (
                            <th key={h} className={`${TH} ${i === 0 ? "pl-4 text-right" : ""} ${i === 4 || (i >= 6 && i <= 8) ? "text-right" : ""}`}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {p.dong.map((d, i) => {
                          const chia = soDs.length > 1 ? [...(theoSo.get(d.ma) || new Map<string, number>()).entries()] : [];
                          const coChia = chia.length > 1;
                          const mo = coChia && moMa === d.ma;
                          return [
                          <tr key={d.ma} onClick={coChia ? () => setMoMa(mo ? null : d.ma) : undefined} className={`border-t border-[#EEF1EF] ${coChia ? "cursor-pointer hover:bg-[#F8FAF9]" : ""}`}>
                            <td className={`${TD} pl-4 text-right tabular-nums text-[#5B6660]`}>{i + 1}</td>
                            <td className={`${TD} whitespace-nowrap`}>
                              <span className={`${CODE} text-[15px] font-bold`}>{d.ma}</span>
                              {coChia ? (
                                <button type="button" aria-expanded={mo} className="block text-[12.5px] font-semibold text-[#0B6B3A]">
                                  {mo ? "Ẩn chia theo SO" : `${chia.length} SO, xem chia`}
                                </button>
                              ) : (
                                chia.length === 1 && <span className="block text-[12.5px] text-[#5B6660]">chỉ SO {chia[0][0]}</span>
                              )}
                            </td>
                            <td className={`${TD} min-w-[180px] text-[13.5px]`}>{d.ten || <span className="text-[#8A948F]">Chưa có trong danh mục</span>}</td>
                            <td className={`${TD} whitespace-nowrap`}>{d.dvt}</td>
                            <td className={`${TD} whitespace-nowrap text-right font-bold tabular-nums`}>{fmtQty(d.dinhMuc)}</td>
                            <td className={`${TD} min-w-[170px]`}>
                              <NgayNhapO d={d} suaDuoc={coQuyenDuyet && !daGop && p.trangThai !== "DA_DONG"} onSua={() => setSuaNgay(suaNgay === d.ma ? null : d.ma)} />
                            </td>
                            <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{d.daXuat ? fmtQty(d.daXuat) : ""}</td>
                            <td className={`${TD} whitespace-nowrap text-right tabular-nums ${d.conLai > 0 ? "font-semibold text-[#C2410C]" : "text-[#0E7A43]"}`}>{d.conLai > 0 ? fmtQty(d.conLai) : "Đủ"}</td>
                            <td className={`${TD} whitespace-nowrap text-right tabular-nums ${(d.tonMa ?? 0) < d.conLai ? "font-semibold text-[#B42318]" : ""}`}>
                              {d.tonMa ? fmtQty(d.tonMa) : <span className="text-[#B42318]">Không có tồn</span>}
                            </td>
                            <td className={`${TD} text-[13px] text-[#5B6660]`}>{d.ghiChu}</td>
                          </tr>,
                          mo ? (
                            <tr key={`${d.ma}-so`} className="bg-[#F7FAF8]">
                              <td />
                              <td colSpan={9} className="px-3 pb-3 pt-1">
                                <div className="flex flex-wrap gap-2">
                                  {chia.map(([s, sl]) => (
                                    <span key={s} className="rounded-lg border border-[#E1EAE4] bg-white px-2.5 py-1 text-[13px]">
                                      SO <b className={CODE}>{s}</b>: <b>{fmtQty(sl)}</b> {d.dvt}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ) : null,
                          suaNgay === d.ma ? (
                            <tr key={`${d.ma}-ngay`} className="bg-[#F4F9F6]">
                              <td colSpan={10} className="px-3 py-2">
                                <SuaChiaNgay
                                  phieuId={p.id}
                                  d={d}
                                  onHuy={() => setSuaNgay(null)}
                                  onXong={(kq) => {
                                    nhan(kq);
                                    setSuaNgay(null);
                                    setMsg(daDuyet ? "Đã lưu cách chia theo ngày nhập. Bấm In phiếu để in lại." : "Đã lưu cách chia theo ngày nhập.");
                                  }}
                                />
                              </td>
                            </tr>
                          ) : null,
                          ];
                        })}
                      </tbody>
                    </table>
                  )}
                  {tab === "file" && (
                    <table className="w-full">
                      <thead className="sticky top-0 bg-[#F6F8F7]">
                        <tr>
                          {["#", "Mã SAP", "SL", "ĐVT", "SO (Text)", "SN", "Mùa", "Project", "Color"].map((h, i) => (
                            <th key={h} className={`${TH} ${i === 0 ? "pl-4 text-right" : ""} ${i === 2 ? "text-right" : ""}`}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {p.chiTiet.map((c) => (
                          <tr key={c.stt} className="border-t border-[#EEF1EF] text-[13.5px]">
                            <td className={`${TD} pl-4 text-right tabular-nums text-[#5B6660]`}>{c.stt}</td>
                            <td className={`${TD} whitespace-nowrap`}>
                              <span className={`${CODE} font-bold`}>{c.ma}</span>
                              {c.maGoc && <span className="block text-[12px] text-[#5B6660]">thay {c.maGoc}</span>}
                            </td>
                            <td className={`${TD} text-right tabular-nums`}>{fmtQty(c.sl)}</td>
                            <td className={TD}>{c.dvt}</td>
                            <td className={TD}>{c.text}</td>
                            <td className={`${TD} whitespace-nowrap`}>{c.sn}</td>
                            <td className={TD}>{c.mua}</td>
                            <td className={`${TD} whitespace-nowrap`}>{c.project}</td>
                            <td className={TD}>{c.color}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {tab === "xuat" &&
                    (p.lichSu.length ? (
                      <table className="w-full">
                        <thead className="sticky top-0 bg-[#F6F8F7]">
                          <tr>
                            {["Lúc", "Mã SAP", "Tem", "Số lượng", "Người xuất", "Cảnh báo"].map((h, i) => (
                              <th key={h} className={`${TH} ${i === 0 ? "pl-4" : ""} ${i === 3 ? "text-right" : ""}`}>
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {p.lichSu.map((g) => (
                            <tr key={g.id} className="border-t border-[#EEF1EF] text-[13.5px]">
                              <td className={`${TD} whitespace-nowrap pl-4`}>{fmtDateTime(g.createdAt)}</td>
                              <td className={`${TD} whitespace-nowrap`}>
                                <span className={`${CODE} font-bold`}>{g.labelCode}</span>
                              </td>
                              <td className={`${TD} whitespace-nowrap ${CODE}`}>{g.temId}</td>
                              <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                                {fmtQty(g.soLuong)} {g.dvt}
                              </td>
                              <td className={`${TD} whitespace-nowrap`}>{g.empName}</td>
                              <td className={`${TD} text-[#B45309]`}>{g.canhBao}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <p className="px-5 py-8 text-center text-[14px] text-[#5B6660]">Chưa có lượt xuất nào theo phiếu này.</p>
                    ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
      {sua && p && (
        <TaoYeuCauModal
          sua={p}
          onClose={() => setSua(false)}
          onDone={([d]) => {
            setSua(false);
            nhan(d);
            setMsg(p.trangThai === "TRA_LAI" ? "Đã gửi lại, đã báo người duyệt." : daDuyetPhieu(p.trangThai) ? "Đã lưu, đã báo kho. Bấm In phiếu để in lại." : "Đã lưu.");
            onChanged();
          }}
        />
      )}
      {duyetMo && p && (
        <DuyetHop
          p={p}
          sapDangGo={sap}
          onClose={() => setDuyetMo(false)}
          onDuyet={async (d) => {
            const kq = await duyetPhieuXuat(p.id, d);
            setDuyetMo(false);
            nhan(kq);
            setMsg("Đã duyệt. Đang mở hộp in phiếu xuất kho có QR (bấm In phiếu để in lại).");
            onChanged();
            inPhieuXuat(kq, window.location.origin);
          }}
        />
      )}
    </div>
  );
}

// Ô Ưu tiên ở bảng Duyệt: số thứ tự to (số 1 nền xanh), "chưa xếp" khi phiếu mới chưa ai xếp; phiếu đã duyệt / khác: gạch.
function OUuTien({ t, chuaXep }: { t?: { vt: number }; chuaXep: boolean }) {
  if (!t) return <span className="text-[#B9C3BD]">—</span>;
  return (
    <span className="flex items-center gap-2" aria-label={`Ưu tiên ${t.vt}`}>
      <span
        className={`flex h-9 min-w-9 items-center justify-center rounded-lg px-1.5 text-[18px] font-bold tabular-nums ${t.vt === 1 ? "bg-[#0B6B3A] text-white" : "border-2 border-[#0B6B3A] text-[#0B6B3A]"}`}
      >
        {t.vt}
      </span>
      {chuaXep && <span className="text-[12px] font-semibold leading-tight text-[#8A5A00]">chưa<br />xếp</span>}
    </span>
  );
}
