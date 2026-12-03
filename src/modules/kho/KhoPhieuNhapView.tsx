"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconAlertTriangle, IconLoader2, IconSparkles, IconX } from "@tabler/icons-react";
import {
  Ncc,
  PN_TT_TEN,
  PhieuNhap,
  PhieuNhapChiTiet,
  PnDuKienVe,
  PhieuNhapDong,
  PhieuNhapGoiY,
  PhieuNhapTrangThai,
  Tem,
  aiGhepCot,
  fetchNcc,
  fetchNhapMau,
  fetchPhieuNhap,
  daInLai,
  doiNgayTemPhieu,
  fetchPhieuNhapChiTiet,
  fmtDateTime,
  fmtQty,
  goiYPhieuNhap,
  inTemPhieuNhap,
  nccText,
  nhanThieuDong,
  chatLuongDong,
  tuNhapText,
  taiFileGoc,
  taoPhieuNhap,
  xoaPhieuNhap,
} from "./khoApi";
import { luuFileChungTu } from "./khoFileGoc";
import { CODE } from "./khoFonts";
import { MA_SAP_RE, NhapDong, NhapMap, NhapMau, NhapSheet, SheetLech, chuKy, docDong, docFileNhap, docThongTin, sheetChon, soSanhSheet } from "./khoNhapExcel";
import { AiDeXuat, GhepCot } from "./KhoGhepCot";
import { BangSuaDong, DongSua, boQua, dongGui, khopNccFile, kiemTra, nccChac, nccLuaChon, nccTach, nccVal, tuNhapDong } from "./KhoChungTuSua";
import { DoiNgayModal, InLaiMotTem } from "./KhoDoiNgayTem";
import { BangNhapThucTe, NhapTheoInvoiceModal } from "./KhoNhapThucTeWeb";
import { loadPrintSettings, ngayTrenTem, printLabels } from "./temLabel";
import { Bao, FileGocInfo, Info, Modal, Spin } from "./KhoPhieuXuatView";
import DanDuLieuModal from "./KhoDanDuLieu";
import KhoXuatKyModal from "./KhoXuatKyModal";
import { FileNhapModal, SlThieu } from "./KhoFileNhap";
import { BTN_LINE, BTN_MAIN, CARD, CardHead, FilterSelect, SearchBox, SOFT, TD, TH, NgayInput } from "./KhoWebUi";
import { soTrenFile } from "./khoDonVi";

// Tab "Phiếu nhập" (31/10/2026): tải chứng từ nhập của NCU (invoice / bảng kê giao hàng, .xls / .xlsx) → máy đọc ra số chứng
// từ, ngày, các dòng (PO × mã SAP × số lượng; yard quy ra mét). Thủ kho quét tem nhập kho trên điện thoại như thường; phiếu
// so số thực nhập với chứng từ từng dòng. Chứng từ đã tải (cùng số + NCU) thì chặn, mở phiếu cũ. Giá chỉ nhóm quản trị thấy.
// Ai vào web kho cũng dùng được. Cách 2: "Dán dữ liệu" — dán vài dòng từ file Excel mã SAP (KhoDanDuLieu), phiếu nguồn DAN.
// 31/10/2026 (sau): tải chứng từ thành mục riêng ở menu trái (KhoChungTuView — xem lại rồi xác nhận lưu, chưa in tem); tab này
// gõ mã invoice → chọn dòng SAP + số tem → in (1 invoice = 1 phiếu, in nhiều lần được; ngày dưới QR = ngày chứng từ).

const ngayVN = (iso: string | null | undefined) => (iso ? ngayTrenTem(iso) : "");
const O_GOC = "min-h-10 rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[14px] focus:border-[#0B6B3A] focus:outline-none";
const origin = () => window.location.origin;

const PN_MAU: Record<PhieuNhapTrangThai, { bg: string; fg: string }> = {
  CHO_IN: { bg: "#EFE9FB", fg: "#6B46C1" },
  CHO_NHAP: { bg: "#FFF1E6", fg: "#C2410C" },
  DANG_NHAP: { bg: "#EAF1FB", fg: "#1D4F91" },
  DA_NHAP_DU: { bg: "#E6F4EC", fg: "#0E7A43" },
};
function PnPill({ tt }: { tt: PhieuNhapTrangThai }) {
  const c = PN_MAU[tt];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[12.5px] font-medium" style={{ background: c.bg, color: c.fg }}>
      <span className="h-2 w-2 rounded-[2px]" style={{ background: c.fg }} />
      {PN_TT_TEN[tt]}
    </span>
  );
}
// "Chờ in tem" (31/10/2026) lọc mọi chứng từ còn dòng chưa in (kể cả đã in một phần).
type Loc = "" | PhieuNhapTrangThai | "LECH";
const LOC: { id: Loc; label: string; bg: string; fg: string }[] = [
  { id: "", label: "Tất cả phiếu", bg: "#FFFFFF", fg: "#1B2620" },
  { id: "CHO_IN", label: "Chờ in tem", ...PN_MAU.CHO_IN },
  { id: "CHO_NHAP", label: "Chờ nhập kho", ...PN_MAU.CHO_NHAP },
  { id: "DANG_NHAP", label: "Đang nhập", ...PN_MAU.DANG_NHAP },
  { id: "DA_NHAP_DU", label: "Đã nhập đủ", ...PN_MAU.DA_NHAP_DU },
  { id: "LECH", label: "Có chênh lệch", bg: "#FCEAE6", fg: "#B42318" },
];

// initInvId: mở sẵn khung in tem của 1 chứng từ (bấm thông báo "Chứng từ mới … chờ in tem"). doiNgay: quyền Nhập kho / quản
// trị — đổi ngày in trên tem (cả phiếu, từng tem khi in lại).
// nguon (26/11/2026): "FILE" = mục Phiếu nhập (chỉ chứng từ tải lên), "DAN" = Phiếu in tem (dán dữ liệu mã SAP) trong mục In tem.
export default function KhoPhieuNhapView({
  initOpenId,
  initInvId,
  doiNgay = false,
  nguon = "FILE",
}: {
  initOpenId?: string;
  initInvId?: string;
  doiNgay?: boolean;
  nguon?: "FILE" | "DAN";
}) {
  const laDan = nguon === "DAN";
  const [list, setList] = useState<PhieuNhap[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [loc, setLoc] = useState<Loc>("");
  const [openId, setOpenId] = useState<string | null>(initOpenId || null);
  const [invId, setInvId] = useState<string | null>(initInvId || null);
  const [dan, setDan] = useState(false);
  // Xuất Excel theo kỳ (26/11/2026): file Nhập kho + file Xuất kho theo tuần / tháng.
  const [kyMo, setKyMo] = useState(false);
  // Nhập số thực tế theo invoice trên web (31/10/2026, cùng bảng với app).
  const [nhapInvMo, setNhapInvMo] = useState(false);
  // File nhập (31/10/2026): "" = mọi phiếu, id = mở sẵn lọc theo 1 phiếu (nút Sửa số lượng ở chi tiết phiếu).
  const [fn, setFn] = useState<string | null>(null);

  const load = useCallback((query: string) => {
    fetchPhieuNhap(query.trim(), nguon)
      .then((r) => {
        setList(r);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách phiếu nhập"));
  }, [nguon]);
  useEffect(() => {
    const t = setTimeout(() => load(q), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, load]);
  const reload = useCallback(() => load(q), [load, q]);

  const khop = (p: PhieuNhap, l: Loc) => (!l ? true : l === "LECH" ? p.soDongLech > 0 : l === "CHO_IN" ? p.soDongChuaIn > 0 : p.trangThai === l);
  const shown = (list || []).filter((p) => khop(p, loc));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {LOC.map((l) => {
          const n = list ? list.filter((p) => khop(p, l.id)).length : undefined;
          const on = loc === l.id;
          return (
            <button
              key={l.id || "all"}
              type="button"
              onClick={() => setLoc(l.id)}
              aria-pressed={on}
              className={`rounded-xl px-3.5 pb-3 pt-2.5 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/25 ${
                on ? "ring-2 ring-[#14233A] ring-offset-2 ring-offset-[#F3F5F4]" : "ring-1 ring-black/[0.06] hover:ring-black/20"
              }`}
              style={{ background: l.bg }}
            >
              <span className="block text-[13px] font-medium" style={{ color: l.fg }}>
                {l.label}
              </span>
              <span className={`${CODE} mt-1 block text-[30px] font-bold leading-none`} style={{ color: l.fg }}>
                {n === undefined ? "…" : n.toLocaleString("vi-VN")}
              </span>
            </button>
          );
        })}
      </div>

      <section className={CARD}>
        <CardHead
          title={laDan ? "Phiếu in tem (dán dữ liệu)" : "Phiếu nhập theo chứng từ"}
          sub={
            laDan
              ? "Dán các dòng mã SAP từ Excel thành phiếu để in tem dán lên vật tư (không cần chứng từ). Thủ kho quét tem nhập kho trên điện thoại."
              : "Chứng từ đã tải lên: gõ mã invoice để chọn mã SAP in tem. Phiếu dán dữ liệu nằm ở mục In tem → Phiếu in tem. Thủ kho quét tem nhập kho trên điện thoại."
          }
        >
          {!laDan && (
          <>
          <button
            type="button"
            onClick={() => setFn("")}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/40 px-5 text-[15px] font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
          >
            File nhập
          </button>
          <button
            type="button"
            onClick={() => setNhapInvMo(true)}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/40 px-5 text-[15px] font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
          >
            Nhập theo invoice
          </button>
          <button
            type="button"
            onClick={() => setKyMo(true)}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white px-5 text-[15px] font-semibold text-[#14233A] hover:bg-white/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
          >
            Xuất Excel theo kỳ
          </button>
          </>
          )}
          {laDan && (
          <button
            type="button"
            onClick={() => setDan(true)}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/40 px-5 text-[15px] font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
          >
            Dán dữ liệu
          </button>
          )}
        </CardHead>
        <div className="p-4 sm:p-5">
          {!laDan && (
            <TimInvoice
              soCho={(list || []).filter((p) => p.soDongChuaIn > 0).length}
              onPick={setInvId}
              onXemCho={() => setLoc("CHO_IN")}
            />
          )}
          <SearchBox
            value={q}
            onChange={setQ}
            placeholder={laDan ? "Tìm mã phiếu, mã SAP, PO" : "Tìm mã phiếu, số chứng từ, NCU, mã SAP, PO"}
            className={`${laDan ? "" : "mt-4"} w-full max-w-[460px]`}
          />
          {error && (
            <div className="mt-4">
              <Bao loi>{error}</Bao>
            </div>
          )}
          <div className="mt-4 max-h-[640px] overflow-auto rounded-xl border border-[#E3E8E5]">
            <table className="w-full">
              <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                <tr>
                  {(laDan
                    ? ["Mã phiếu", "Ngày dán", "Dòng", "Tem đã nhập", "Chênh lệch", "Trạng thái", "Người dán"]
                    : ["Mã phiếu", "Số chứng từ", "Nhà cung ứng", "Ngày chứng từ", "Dòng", "Tem đã nhập", "Chênh lệch", "Trạng thái", "Tải lên"]
                  ).map((h, i) => (
                    <th key={h} className={`${TH} ${i === 0 ? "pl-4" : ""} ${i === (laDan ? 2 : 4) ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} onClick={() => setOpenId(p.id)} className="cursor-pointer border-t border-[#EEF1EF] hover:bg-[#F8FAF9]">
                    <td className={`${TD} whitespace-nowrap pl-4`}>
                      <button type="button" onClick={() => setOpenId(p.id)} className={`${CODE} text-[18px] font-bold text-black hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6B3A]`}>
                        {p.maPhieu}
                      </button>
                    </td>
                    {!laDan && (
                      <>
                        <td className={`${TD} whitespace-nowrap font-semibold`}>{p.soChungTu || <span className="font-normal text-[#5B6660]">Dán tay</span>}</td>
                        <td className={`${TD} max-w-[220px] truncate`}>{nccText(p.nccTen, p.nccMa) || <span className="text-[#8A948F]">Chưa rõ</span>}</td>
                      </>
                    )}
                    <td className={`${TD} whitespace-nowrap`}>{ngayVN(p.ngayChungTu)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{p.soDong}</td>
                    <td className={TD}>
                      <span className="flex items-center gap-2">
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[#E3E8E5]">
                          <span className="block h-full rounded-full bg-[#0B6B3A]" style={{ width: `${p.soTem ? Math.round((p.soTemNhap / p.soTem) * 100) : 0}%` }} />
                        </span>
                        <span className="whitespace-nowrap tabular-nums">
                          {p.soTemNhap}/{p.soTem}
                        </span>
                      </span>
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>{p.soDongLech ? <span className="font-semibold text-[#B42318]">{p.soDongLech} dòng</span> : ""}</td>
                    <td className={TD}>
                      <span className="flex flex-wrap items-center gap-2">
                        <PnPill tt={p.trangThai} />
                        {p.soTemInLai > 0 && <span className="whitespace-nowrap text-[13px] font-semibold text-[#B45309]">{p.soTemInLai} tem cần in lại</span>}
                        {p.soTemChuaIn > 0 && <span className="whitespace-nowrap text-[13px] font-semibold text-[#6B46C1]">{p.soTemChuaIn} tem chưa in</span>}
                        {p.soDongChuaIn > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInvId(p.id);
                            }}
                            className="min-h-8 whitespace-nowrap rounded-lg border border-[#C9B8F0] bg-white px-2.5 text-[13px] font-semibold text-[#5B3FA8] hover:bg-[#F5F1FD]"
                          >
                            In tem {p.soDongChuaIn < p.soDong ? `(${p.soDongChuaIn} dòng chưa in)` : ""}
                          </button>
                        )}
                      </span>
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>
                      {p.createdByName}
                      <span className="block text-[12.5px] text-[#5B6660]">{fmtDateTime(p.createdAt)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list && !shown.length && (
              <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">
                {list.length || q
                  ? "Không có phiếu nào khớp."
                  : laDan
                    ? "Chưa có phiếu in tem nào. Bấm Dán dữ liệu để dán các dòng mã SAP từ Excel."
                    : "Chưa có chứng từ nào. Chứng từ tải ở mục Tải chứng từ sẽ hiện ở đây để in tem."}
              </p>
            )}
            {!list && !error && <Spin />}
          </div>
        </div>
      </section>

      {openId && (
        <PhieuNhapDrawer
          id={openId}
          doiNgay={doiNgay}
          onClose={() => setOpenId(null)}
          onChanged={reload}
          onSuaSl={() => {
            setFn(openId);
            setOpenId(null);
          }}
          onInTem={() => {
            setInvId(openId);
            setOpenId(null);
          }}
        />
      )}
      {invId && (
        <InTheoInvoiceModal
          id={invId}
          onClose={() => {
            setInvId(null);
            reload();
          }}
          onPrinted={reload}
        />
      )}
      {fn !== null && (
        <FileNhapModal
          initPn={fn}
          onClose={() => {
            setFn(null);
            reload();
          }}
        />
      )}
      {kyMo && <KhoXuatKyModal onClose={() => setKyMo(false)} />}
      {nhapInvMo && (
        <NhapTheoInvoiceModal
          onClose={() => {
            setNhapInvMo(false);
            reload();
          }}
          onDaLuu={reload}
        />
      )}
      {dan && (
        <DanDuLieuModal
          onClose={() => setDan(false)}
          onOpen={(id) => {
            setDan(false);
            setOpenId(id);
          }}
          onCreated={(id) => {
            setDan(false);
            reload();
            setOpenId(id);
          }}
        />
      )}
      <style>{`@keyframes khoDrawer{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}`}</style>
    </div>
  );
}

// Ngày dự kiến về (26/11/2026) cạnh số chứng từ ở đầu khung chi tiết — ETA trong file VTM của các mã trên chứng từ (xem máy chủ
// khoPnDuKienVe). Rê chuột: từng mã, SO, ETA (ETA đầu tiên nếu đã dời).
function DuKienVe({ d }: { d?: PnDuKienVe | null }) {
  if (!d)
    return (
      <span className="ml-3 whitespace-nowrap text-[13.5px] text-[#8A948F]">
        · Ngày dự kiến về: <span className="italic">chưa có trong file VTM</span>
      </span>
    );
  const ngan = (iso: string) => ngayVN(iso);
  const khoang = d.tu === d.den ? ngan(d.tu) : `${ngan(d.tu).slice(0, 5)} – ${ngan(d.den)}`;
  const chiTiet = d.ds
    .map((x) => `${x.ma}: SO ${x.so}, ETA ${ngan(x.eta)}${x.etaDau && x.etaDau !== x.eta ? ` (ETA đầu ${ngan(x.etaDau)})` : ""}${x.ok ? ", file VTM đã ghi OK" : ""}`)
    .join("\n");
  return (
    <span className="ml-3 inline-flex flex-wrap items-center gap-x-1.5 whitespace-nowrap text-[14px]" title={chiTiet}>
      <span className="text-[#5B6660]">· Ngày dự kiến về</span>
      <b className="rounded-md bg-[#FFF4E0] px-1.5 py-0.5 text-[#9A5B00]">{khoang}</b>
      <span className="text-[12.5px] text-[#8A948F]">
        theo file VTM{d.soMa < d.tongMa ? ` (${d.soMa}/${d.tongMa} mã)` : ""}
      </span>
    </span>
  );
}

// ───────────────────────── Ô gõ mã invoice (chứng từ đã tải) → mở khung in tem ─────────────────────────
function TimInvoice({ soCho, onPick, onXemCho }: { soCho: number; onPick: (id: string) => void; onXemCho: () => void }) {
  const [q, setQ] = useState("");
  const [ds, setDs] = useState<PhieuNhap[] | null>(null);
  const [mo, setMo] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = q.trim();
    if (!t) return;
    const h = setTimeout(
      () =>
        fetchPhieuNhap(t, "FILE")
          .then((r) => setDs(r.filter((p) => p.nguon !== "DAN" && p.soChungTu).slice(0, 8)))
          .catch(() => setDs([])),
      250
    );
    return () => clearTimeout(h);
  }, [q]);
  useEffect(() => {
    if (!mo) return;
    const out = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setMo(false);
    document.addEventListener("mousedown", out);
    return () => document.removeEventListener("mousedown", out);
  }, [mo]);
  const chon = (p: PhieuNhap) => {
    setMo(false);
    setQ("");
    onPick(p.id);
  };
  return (
    <div className={`${SOFT} flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3`}>
      <span className="text-[15px] font-bold text-[#1B2620]">In tem theo invoice</span>
      <div ref={ref} className="relative w-full max-w-[380px]">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setDs(null);
            setMo(true);
          }}
          onFocus={() => setMo(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && ds && ds.length === 1) chon(ds[0]);
            if (e.key === "Escape") setMo(false);
          }}
          placeholder="Gõ mã invoice, ví dụ 2026-10-16-1HC"
          aria-label="Gõ mã invoice để in tem"
          className="min-h-11 w-full rounded-xl border-2 border-[#6B46C1]/40 bg-white px-3.5 text-[15px] font-semibold placeholder:font-normal placeholder:text-[#8A948F] focus:border-[#6B46C1] focus:outline-none"
        />
        {mo && q.trim() && (
          <ul className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-[340px] overflow-auto rounded-xl border border-[#E1E6E3] bg-white py-1 shadow-[0_14px_32px_-12px_rgba(20,35,58,0.35)]">
            {!ds && (
              <li className="flex items-center gap-2 px-4 py-3 text-[14px] text-[#5B6660]">
                <IconLoader2 size={16} className="animate-spin" /> Đang tìm
              </li>
            )}
            {ds && !ds.length && <li className="px-4 py-3 text-[14px] text-[#5B6660]">Không có chứng từ nào khớp. Chứng từ phải được tải ở mục Tải chứng từ trước.</li>}
            {ds?.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => chon(p)} className="block w-full px-4 py-2.5 text-left hover:bg-[#F5F1FD]">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[15px] font-bold">{p.soChungTu}</span>
                    <span className={`shrink-0 text-[12.5px] font-semibold ${p.soDongChuaIn ? "text-[#6B46C1]" : "text-[#0E7A43]"}`}>
                      {p.soDongChuaIn ? `${p.soDongChuaIn}/${p.soDong} dòng chưa in` : "Đã in hết"}
                    </span>
                  </span>
                  <span className="block truncate text-[12.5px] text-[#5B6660]">
                    {nccText(p.nccTen, p.nccMa) || "NCU chưa rõ"}, ngày {ngayVN(p.ngayChungTu)}, {p.maPhieu}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {soCho > 0 && (
        <button type="button" onClick={onXemCho} className="min-h-10 rounded-xl px-2 text-[14px] font-semibold text-[#5B3FA8] hover:underline">
          {soCho} chứng từ còn dòng chờ in tem
        </button>
      )}
    </div>
  );
}

// ───────────────────────── In tem theo invoice: chọn dòng SAP + số tem → in ─────────────────────────
function InTheoInvoiceModal({ id, onClose, onPrinted }: { id: string; onClose: () => void; onPrinted: () => void }) {
  const [p, setP] = useState<PhieuNhapChiTiet | null>(null);
  const [chon, setChon] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bao, setBao] = useState<string | null>(null);
  const datLai = useCallback((ct: PhieuNhapChiTiet) => {
    setP(ct);
    // Mặc định chọn mọi dòng chưa in (mỗi dòng 1 tem).
    setChon(Object.fromEntries(ct.dong.map((d) => [d.thuTu, !d.soTem])));
  }, []);
  useEffect(() => {
    fetchPhieuNhapChiTiet(id)
      .then(datLai)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được chứng từ"));
  }, [id, datLai]);

  // 18/11/2026 (chiều): mỗi dòng chứng từ đúng 1 tem (số lượng tổng của dòng, nhập 1 ô). Dòng chưa in → 1 tem mới; dòng đã in → in lại
  // đúng tem cũ (dòng in trước đó nhiều tem thì in lại đủ các tem đó, không thêm).
  const dsChon = (p?.dong || []).filter((d) => chon[d.thuTu]);
  const soIn = (d: PhieuNhapDong) => d.soTem || 1;
  const tongTem = dsChon.reduce((s, d) => s + soIn(d), 0);
  const chuaIn = (p?.dong || []).filter((d) => !d.soTem);
  const hetChuaIn = chuaIn.length > 0 && chuaIn.every((d) => chon[d.thuTu]);

  async function inTem() {
    if (!p || !dsChon.length || busy) return;
    const inLai = dsChon.filter((d) => d.soTem > 0);
    if (inLai.length && !confirm(`In lại đúng tem cũ: ${inLai.map((d) => `${d.ma} (${d.soTem} tem)`).join(", ")}\n\nTiếp tục?`)) return;
    setBusy(true);
    setError(null);
    setBao(null);
    try {
      const r = await inTemPhieuNhap(
        p.id,
        dsChon.map((d) => ({ thuTu: d.thuTu, soTem: 1 }))
      );
      printLabels(r.tems, loadPrintSettings(), origin());
      datLai(r.phieu);
      setBao(
        `Đã gửi in ${r.tems.length} tem` +
          (r.soDongInLai ? ` (${r.soDongInLai} dòng in lại đúng tem cũ)` : "") +
          ". Thủ kho quét tem nhập kho trên điện thoại."
      );
      onPrinted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không in được");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal label={p ? `In tem: invoice ${p.soChungTu || p.maPhieu}` : "In tem theo invoice"} onClose={onClose} rong>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {error && <Bao loi>{error}</Bao>}
        {bao && <Bao>{bao}</Bao>}
        {!p && !error && <Spin />}
        {p && (
          <>
            <section className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-2xl border border-[#E3E8E5] bg-white p-4 text-[14px] sm:grid-cols-4">
              <Info k="Mã invoice" v={p.soChungTu || "(không có)"} />
              <Info k={p.ngayTem !== p.ngayChungTu ? "Ngày in dưới QR (đổi riêng)" : "Ngày chứng từ (in dưới QR)"} v={ngayVN(p.ngayTem)} />
              <Info k="Nhà cung ứng" v={nccText(p.nccTen, p.nccMa) || "Chưa rõ"} />
              <Info k="Phiếu nhập" v={`${p.maPhieu}, ${p.soDong - p.soDongChuaIn}/${p.soDong} dòng đã in`} />
              <Info k="Tải lên" v={`${p.createdByName}, ${fmtDateTime(p.createdAt)}`} wide />
              {p.fileName && <Info k="File" v={`${p.fileName}${p.sheet ? `, sheet ${p.sheet}` : ""}`} wide />}
            </section>
            <div className="flex flex-wrap items-center gap-3 text-[14px]">
              {chuaIn.length > 0 && (
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={hetChuaIn}
                    onChange={(e) => setChon((c) => ({ ...c, ...Object.fromEntries(chuaIn.map((d) => [d.thuTu, e.target.checked])) }))}
                    className="h-[18px] w-[18px] accent-[#0B6B3A]"
                  />
                  Chọn {chuaIn.length} dòng chưa in
                </label>
              )}
              <span className="text-[#5B6660]">Mỗi dòng 1 tem, ghi sẵn số lượng tổng của dòng. Dòng đã in: in lại đúng tem cũ (cùng mã QR).</span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-[#E3E8E5]">
              <table className="w-full">
                <thead className="bg-[#F6F8F7]">
                  <tr>
                    <th className="w-12" />
                    {["Mã SAP", "Vật tư", "SL trên file", "Khổ, lot, số cây", "Đã in", "Số tem in"].map((h, i) => (
                      <th key={h} className={`${TH} ${i === 2 || i === 5 ? "text-right" : ""}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {p.dong.map((d) => {
                    const on = !!chon[d.thuTu];
                    return (
                      <tr key={d.thuTu} className={`border-t border-[#EEF1EF] align-top ${on ? "bg-[#F4FAF6]" : ""}`}>
                        <td className="pl-4 pt-3">
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={(e) => setChon((c) => ({ ...c, [d.thuTu]: e.target.checked }))}
                            aria-label={`Chọn dòng ${d.ma}`}
                            className="h-[18px] w-[18px] accent-[#0B6B3A]"
                          />
                        </td>
                        <td className={`${TD} whitespace-nowrap`}>
                          <span className={`${CODE} text-[17px] font-bold text-black`}>{d.ma}</span>
                          <span className="block text-[12.5px] text-[#5B6660]">
                            Dòng {d.dongExcel ?? d.thuTu}
                            {d.po ? `, PO ${d.po}` : ""}
                          </span>
                        </td>
                        <td className={`${TD} min-w-[180px] max-w-[280px]`}>
                          <div className="truncate">{d.ten || d.tenCt}</div>
                          <div className="truncate text-[12.5px] text-[#5B6660]">{d.mau}</div>
                        </td>
                        <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                          {d.sl != null ? (
                            <>
                              <b>{fmtQty(d.sl)}</b> <span className="text-[12.5px] text-[#5B6660]">{d.dvt}</span>
                            </>
                          ) : (
                            <span className="text-[#8A948F]">Không ghi</span>
                          )}
                          {d.slGoc != null && d.dvtGoc && d.dvtGoc !== d.dvt && (
                            <span className="block text-[12.5px] text-[#5B6660]">
                              {fmtQty(d.slGoc)} {d.dvtGoc}
                            </span>
                          )}
                        </td>
                        <td className={`${TD} whitespace-nowrap text-[13px]`}>
                          {[d.kho && `khổ ${d.kho}`, d.lot && `lot ${d.lot}`, d.soCay != null && `${d.soCay} cây`].filter(Boolean).join(", ")}
                        </td>
                        <td className={`${TD} whitespace-nowrap text-[13px]`}>
                          {d.soTem ? (
                            <span className="text-[#0E7A43]">
                              <b>Đã in {d.soTem} tem</b>
                              <span className="block text-[#5B6660]">
                                {d.inBy}
                                {d.inAt ? `, ${fmtDateTime(d.inAt)}` : ""}
                              </span>
                            </span>
                          ) : (
                            <span className="font-semibold text-[#6B46C1]">Chưa in</span>
                          )}
                        </td>
                        <td className={`${TD} whitespace-nowrap text-right text-[14px] ${on ? "" : "text-[#8A948F]"}`}>
                          <b className={CODE}>{soIn(d)}</b> {d.soTem ? "tem cũ" : "tem"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E3E8E5] px-5 py-3.5">
        <span className="mr-auto text-[13.5px] text-[#3F4A44]">
          {p && (
            <>
              Đã chọn <b>{dsChon.length}</b> dòng, <b>{tongTem}</b> tem
            </>
          )}
        </span>
        <button type="button" onClick={onClose} className={BTN_LINE}>
          Đóng
        </button>
        <button type="button" onClick={inTem} disabled={!p || !dsChon.length || busy} className={BTN_MAIN}>
          {busy && <IconLoader2 size={18} className="animate-spin" />} In {tongTem || ""} tem
        </button>
      </div>
    </Modal>
  );
}

// ───────────────────────── Tải chứng từ: đọc file → xem lại → xác nhận lưu (chưa in tem) ─────────────────────────
// Mục "Tải chứng từ" (31/10/2026): xem lại → bấm "Xác nhận lưu" mới lưu; chưa in tem (bên phiếu nhập in theo mã invoice).
// Bảng dòng sửa được trước khi lưu (BangSuaDong — thêm / xoá dòng, giá khi xemGia); đổi sheet / ghép lại cột thì bảng đọc lại.
export function TaiChungTuModal({
  file,
  xemGia = false,
  onClose,
  onCreated,
  onOpen,
}: {
  file: File;
  xemGia?: boolean;
  onClose: () => void;
  onCreated: (p: PhieuNhapChiTiet) => void;
  onOpen: (id: string) => void;
}) {
  const [sheets, setSheets] = useState<NhapSheet[] | null>(null);
  const [idx, setIdx] = useState(0);
  // Cách ghép cột người dùng tự chọn, theo sheet (ghi đè cách máy dò).
  const [ghep, setGhep] = useState<Record<number, NhapMap>>({});
  const [ghepMo, setGhepMo] = useState(false);
  const [soCt, setSoCt] = useState("");
  const [ngay, setNgay] = useState("");
  const [ncc, setNcc] = useState("");
  // NCU máy tự chọn theo gì (file / mã) — người dùng chọn / gõ tay thì thôi tự chọn.
  const [nccNguon, setNccNguon] = useState<"" | "file" | "ma" | "ai">("");
  // AI đề xuất ghép cột theo sheet (6/11/2026): tự gọi 1 lần khi máy không dò ra, hoặc bấm "Nhờ AI ghép".
  const [aiDx, setAiDx] = useState<Record<number, AiDeXuat>>({});
  const [aiDang, setAiDang] = useState<number | null>(null);
  const [aiLoi, setAiLoi] = useState<Record<number, string>>({});
  const aiDaGoi = useRef(new Set<number>());
  const [aiSoCt, setAiSoCt] = useState("");
  const nccTay = useRef(false);
  const [ghiChu, setGhiChu] = useState("");
  // Bảng đã sửa, gắn với lần đọc file (src) — đọc lại (sheet / ghép cột khác) thì về bảng mới.
  const [sua, setSua] = useState<{ src: NhapDong[]; rows: DongSua[] } | null>(null);
  const [goiY, setGoiY] = useState<PhieuNhapGoiY | null>(null);
  const [dsNcc, setDsNcc] = useState<Ncc[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Số chứng từ / ngày điền theo sheet đang chọn (người dùng sửa rồi thì giữ).
  const daSua = useRef({ soCt: false, ngay: false });
  const apThongTin = useCallback((s: NhapSheet | undefined, map: NhapMap | null) => {
    if (!s || !map) return;
    const tt = docThongTin(s.aoa, map.header);
    if (!daSua.current.soCt) setSoCt(tt.soChungTu);
    if (!daSua.current.ngay) setNgay(tt.ngay);
  }, []);

  useEffect(() => {
    Promise.all([fetchNhapMau().catch(() => []), fetchNcc().catch(() => [] as Ncc[])])
      .then(async ([mau, nccs]) => {
        setDsNcc(nccs);
        const ds = await docFileNhap(file, mau as NhapMau[]);
        const i = sheetChon(ds);
        setSheets(ds);
        setIdx(i);
        if (!ds[i]?.map) setGhepMo(true);
        apThongTin(ds[i], ds[i]?.map ?? null);
      })
      .catch((e) => setError(e instanceof Error ? `Không đọc được file: ${e.message}` : "Không đọc được file"));
  }, [file, apThongTin]);

  const sheet = sheets?.[idx];
  const map = ghep[idx] ?? sheet?.map ?? null;
  const goiAi = useCallback(
    (i: number) => {
      const s = sheets?.[i];
      if (!s) return;
      aiDaGoi.current.add(i);
      setAiDang(i);
      setAiLoi((x) => ({ ...x, [i]: "" }));
      aiGhepCot(s.aoa)
        .then((d) => {
          const cols = Object.fromEntries(Object.entries(d.map.cols).filter(([, c]) => Number.isInteger(c))) as NhapMap["cols"];
          if (cols.ma === undefined && cols.sl === undefined) throw new Error("AI không tìm ra cột Mã SAP / Số lượng trong sheet này. Ghép tay trên bảng.");
          setAiDx((x) => ({ ...x, [i]: { map: { header: d.map.header, cols }, soChungTu: d.soChungTu, ngay: d.ngay, nccTen: d.nccTen } }));
          setGhepMo(true);
        })
        .catch((e) => setAiLoi((x) => ({ ...x, [i]: e instanceof Error ? e.message : "AI chưa ghép được. Ghép tay trên bảng." })))
        .finally(() => setAiDang((x) => (x === i ? null : x)));
    },
    [sheets]
  );
  // Máy tự dò không ra cột Mã SAP / Số lượng → tự nhờ AI 1 lần cho sheet đó.
  useEffect(() => {
    if (sheet && !map && !aiDaGoi.current.has(idx)) goiAi(idx);
  }, [sheet, map, idx, goiAi]);
  const dong = useMemo(() => (sheet && map ? docDong(sheet, map) : []), [sheet, map]);
  const rowsGoc = useMemo(() => dong.map(tuNhapDong), [dong]);
  const rows = sua && sua.src === dong ? sua.rows : rowsGoc;
  const daSuaBang = rows !== rowsGoc;
  const { gui, loi: loiBang } = kiemTra(rows, xemGia);
  const boDong = rows.filter(boQua).length;
  const masKey = [...new Set(gui.filter((r) => MA_SAP_RE.test(r.ma)).map((r) => r.ma))].join(",");
  // Đổi sheet / ghép lại cột: bảng đọc lại từ file, chỗ đã sửa trong bảng mất — hỏi trước.
  const boSua = () => !daSuaBang || confirm("Các chỗ đã sửa trong bảng sẽ mất, bảng đọc lại từ file. Tiếp tục?");
  const chonSheet = (i: number) => {
    if (!sheets || !boSua()) return;
    setIdx(i);
    setDoiChieu(null); // đổi sheet (kể cả quay về sheet đã tick) → phải đối chiếu + tick lại
    apThongTin(sheets[i], ghep[i] ?? sheets[i].map);
    if (!(ghep[i] ?? sheets[i].map)) setGhepMo(true);
  };
  // So các sheet cùng lô (27/11/2026, ZE YOU ZY20261116T: máy chọn P L lệch màu / số lượng 3 dòng so với CI): khác nhau thì
  // khung đỏ liệt kê, phải tick "đã đối chiếu giấy" cho đúng sheet đang dùng mới lưu được.
  const lech = useMemo(() => {
    const out: { j: number; ten: string; ds: SheetLech[] }[] = [];
    if (!sheets || !sheet || !map) return out;
    sheets.forEach((s, j) => {
      const m = ghep[j] ?? s.map;
      if (j === idx || !m || !s.soMa) return;
      const r = soSanhSheet(dong, docDong(s, m));
      if (r && r.length) out.push({ j, ten: s.name, ds: r });
    });
    return out;
  }, [sheets, sheet, map, idx, ghep, dong]);
  const [doiChieu, setDoiChieu] = useState<number | null>(null);
  const canDoiChieu = lech.length > 0 && doiChieu !== idx;

  // Gợi ý theo danh mục (tên, NCU) + kiểm tra trùng chứng từ — gọi lại khi đổi mã / số chứng từ / NCU.
  useEffect(() => {
    if (!masKey) return;
    const t = setTimeout(() => {
      const n = ncc ? nccTach(ncc) : null;
      goiYPhieuNhap({ mas: masKey.split(","), soChungTu: soCt.trim(), ...(n ? { nccMa: n.ma, nccTen: n.ten } : {}) })
        .then(setGoiY)
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [masKey, soCt, ncc]);

  const nccOptions = useMemo(() => nccLuaChon(goiY, dsNcc, ncc), [goiY, dsNcc, ncc]);

  const tongTem = gui.reduce((s, r) => s + (parseInt(r.soTem, 10) || 0), 0);
  const trung = goiY?.trung || null;
  const thieu =
    (!soCt.trim() ? "Nhập mã invoice" : !ngay ? "Chọn ngày chứng từ" : !ncc ? "Chọn nhà cung ứng" : !gui.length ? "Chưa có dòng nào có mã SAP" : loiBang) ||
    (canDoiChieu ? "Các sheet trong file khác nhau: đối chiếu giấy rồi tick xác nhận ở khung đỏ" : null);
  const tt = sheet && map ? docThongTin(sheet.aoa, map.header) : null;
  useEffect(() => {
    if (nccTay.current || ncc) return;
    const f = khopNccFile(tt?.nccFile, dsNcc);
    const c = f ? null : nccChac(goiY?.ncc);
    if (f || c) {
      setNcc(nccVal((f || c)!.ma, (f || c)!.ten));
      setNccNguon(f ? "file" : "ma");
    }
  }, [tt?.nccFile, dsNcc, goiY, ncc]);
  const chonNcc = (v: string) => {
    nccTay.current = true;
    setNcc(v);
    setNccNguon("");
  };

  async function tao() {
    if (!sheet || !map || thieu || trung || busy) return;
    setBusy(true);
    setError(null);
    try {
      const n = nccTach(ncc);
      const p = await taoPhieuNhap({
        chiLuu: true,
        soChungTu: soCt.trim(),
        ngayChungTu: ngay,
        nccMa: n.ma,
        nccTen: n.ten,
        fileName: file.name,
        sheet: sheet.name,
        ghiChu: ghiChu.trim(),
        mau: ghep[idx] ? { sig: chuKy(sheet.aoa, map.header), map } : null,
        dong: gui.map((r) => ({ dongExcel: r.dongExcel, tenCt: r.tenCt, ...dongGui(r, goiY) })),
      });
      // File gốc + bảng đã đọc (6/11/2026) — lưu lỗi thì bỏ qua, chứng từ đã lưu.
      await luuFileChungTu(p.id, file, sheet.name, sheet.aoa, map.header, [map.cols.donGia, map.cols.thanhTien]);
      onCreated(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được chứng từ");
      setBusy(false);
    }
  }

  return (
    <Modal
      label="Xem lại chứng từ trước khi lưu"
      onClose={onClose}
      full
      dauTrang={
        // 18/11/2026: máy tự ghép sai thì bấm ngay ở đầu hộp, không phải mở Ghép cột trước. AI đề xuất → mở bảng ghép cột để kiểm tra rồi Dùng.
        sheet ? (
          <button
            type="button"
            onClick={() => {
              setGhepMo(true);
              goiAi(idx);
            }}
            disabled={aiDang === idx}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#DB2777] px-4 text-[14.5px] font-bold text-white shadow-md ring-2 ring-[#F5D0FE] hover:brightness-110 disabled:opacity-70"
          >
            {aiDang === idx ? <IconLoader2 size={18} className="animate-spin" /> : <IconSparkles size={18} />}
            {aiDang === idx ? "AI đang đọc file…" : "Ghép sai? Nhờ AI ghép"}
          </button>
        ) : null
      }
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px]">
          <span className="min-w-0 break-all font-semibold">{file.name}</span>
          {sheets && sheets.length > 1 && (
            <label className="flex items-center gap-2 text-[#3F4A44]">
              Sheet
              <select
                value={idx}
                onChange={(e) => chonSheet(Number(e.target.value))}
                aria-label="Chọn sheet"
                className={`${O_GOC} min-h-9`}
              >
                {sheets.map((s, i) => (
                  <option key={s.name} value={i}>
                    {s.name}
                    {s.soMa ? ` (${s.soMa} dòng có mã SAP)` : s.map ? " (không có mã SAP)" : " (chưa nhận ra bảng)"}
                  </option>
                ))}
              </select>
            </label>
          )}
          {sheet && (
            <button type="button" onClick={() => setGhepMo((v) => !v)} className="min-h-9 rounded-lg px-2 text-[14px] font-semibold text-[#0B6B3A] hover:underline">
              {ghepMo ? "Ẩn ghép cột" : map ? "Ghép lại cột" : "Ghép cột"}
            </button>
          )}
          {map && !ghepMo && (
            <span className="text-[13px] text-[#5B6660]">
              {sheet?.daLuu && !ghep[idx]
                ? "Dùng cách ghép cột đã lưu cho mẫu này."
                : ghep[idx]
                  ? "Dùng cách ghép cột vừa chọn (lưu cho lần sau)."
                  : map.header < 0
                    ? "Máy tự nhận bảng (file không có dòng tiêu đề)."
                    : `Máy tự nhận bảng ở dòng ${map.header + 1}.`}
            </span>
          )}
        </div>
        {/* 4/11/2026: file không có mã SAP (chỉ mã riêng của NCU) vẫn mở bảng — gõ mã SAP cho dòng nào thì dòng đó được lưu. */}
        {sheet && map && lech.length > 0 && (
          <div role="alert" className="space-y-3 rounded-xl border-2 border-[#F04438] bg-[#FEF3F2] px-4 py-3 text-[14px] text-[#7A271A]">
            {lech.map((l) => (
              <div key={l.j} className="space-y-2">
                <p className="flex items-start gap-2 font-bold text-[#B42318]">
                  <IconAlertTriangle size={20} className="mt-px shrink-0" />
                  <span>
                    Sheet “{sheet.name}” (đang dùng) và sheet “{l.ten}” khác nhau ở {l.ds.length} mã (màu · số lượng). Đối chiếu chứng từ giấy để chọn đúng sheet trước khi lưu.
                  </span>
                </p>
                <div className="overflow-x-auto rounded-lg border border-[#FECDCA] bg-white">
                  <table className="w-full text-[13.5px]">
                    <thead className="bg-[#FEE4E2] text-left text-[12.5px] font-semibold text-[#912018]">
                      <tr>
                        <th className="px-2 py-1.5 sm:px-3">Mã SAP</th>
                        <th className="px-2 py-1.5 sm:px-3">“{sheet.name}” (đang dùng)</th>
                        <th className="px-2 py-1.5 sm:px-3">“{l.ten}”</th>
                      </tr>
                    </thead>
                    <tbody>
                      {l.ds.slice(0, 30).map((d) => (
                        <tr key={d.ma} className="border-t border-[#FEE4E2] align-top">
                          <td className={`${CODE} whitespace-nowrap px-2 py-1.5 sm:px-3`}>{d.ma}</td>
                          <td className="break-words px-2 py-1.5 sm:px-3">{d.a}</td>
                          <td className="break-words px-2 py-1.5 sm:px-3">{d.b}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {l.ds.length > 30 && <p className="px-3 py-1.5 text-[12.5px] text-[#912018]">… và {l.ds.length - 30} mã nữa</p>}
                </div>
                <button type="button" onClick={() => chonSheet(l.j)} className={`${BTN_LINE} min-h-10`}>
                  Dùng sheet “{l.ten}”
                </button>
              </div>
            ))}
            <label className="flex min-h-10 cursor-pointer items-center gap-2.5 border-t border-[#FECDCA] pt-3 font-semibold text-[#7A271A]">
              <input type="checkbox" checked={doiChieu === idx} onChange={(e) => setDoiChieu(e.target.checked ? idx : null)} className="h-5 w-5 shrink-0 accent-[#B42318]" />
              Đã đối chiếu chứng từ giấy, sheet “{sheet.name}” là đúng
            </label>
          </div>
        )}
        {sheet && map && !sheet.soMa && dong.length > 0 && (
          <Bao>File không có mã SAP (chỉ có mã riêng của NCU). Gõ mã SAP vào cột Mã SAP của từng dòng; dòng để trống sẽ bỏ qua khi lưu.</Bao>
        )}

        {!sheets && !error && (
          <p className="flex items-center gap-2 text-[14px] text-[#5B6660]">
            <IconLoader2 size={18} className="animate-spin" /> Đang đọc file
          </p>
        )}
        {error && <Bao loi>{error}</Bao>}

        {sheet && ghepMo && (
          <GhepCot
            key={`${idx}-${aiDx[idx] ? "ai" : ""}`}
            sheet={sheet}
            map={map}
            deXuat={aiDx[idx] || null}
            ai={{ dang: aiDang === idx, loi: aiLoi[idx] || null, onGoi: () => goiAi(idx) }}
            onApply={(m) => {
              if (!boSua()) return;
              setGhep((g) => ({ ...g, [idx]: m }));
              setDoiChieu(null); // ghép lại cột → bảng + danh sách lệch đổi → tick lại
              setGhepMo(false);
              apThongTin(sheet, m);
              // AI đọc được invoice / ngày / NCU: điền vào ô máy chưa đọc được và người dùng chưa gõ.
              const dx = aiDx[idx];
              if (!dx) return;
              const t = docThongTin(sheet.aoa, m.header);
              if (!daSua.current.soCt && !t.soChungTu && dx.soChungTu) {
                setSoCt(dx.soChungTu);
                setAiSoCt(dx.soChungTu);
              }
              if (!daSua.current.ngay && !t.ngay && dx.ngay) setNgay(dx.ngay);
              if (!nccTay.current && !ncc && dx.nccTen) {
                const f = khopNccFile(dx.nccTen, dsNcc);
                setNcc(f ? nccVal(f.ma, f.ten) : nccVal("", dx.nccTen.toUpperCase()));
                setNccNguon("ai");
              }
            }}
          />
        )}

        {sheet && map && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block">
                <span className="text-[13px] font-semibold text-[#3F4A44]">
                  Mã invoice (số chứng từ)<span className="text-[#C2410C]"> *</span>
                </span>
                {/* Máy không đọc được mã invoice trong file (31/10/2026): ô viền cam, tự đặt con trỏ, nhắc gõ tay — chưa gõ thì khoá nút lưu. */}
                <input
                  value={soCt}
                  onChange={(e) => {
                    daSua.current.soCt = true;
                    setSoCt(e.target.value.slice(0, 80));
                  }}
                  autoFocus={!tt?.soChungTu}
                  placeholder="Gõ mã invoice"
                  aria-invalid={!soCt.trim()}
                  className={`${O_GOC} mt-1 w-full font-semibold ${soCt.trim() ? "" : "border-2 border-[#E8A27A] bg-[#FFF5EC] placeholder:font-normal focus:border-[#C2410C]"}`}
                />
                <span className={`mt-1 block text-[12.5px] ${soCt.trim() ? "text-[#5B6660]" : "font-semibold text-[#B45309]"}`}>
                  {!soCt.trim()
                    ? tt?.soChungTu
                      ? "Mã invoice bắt buộc, gõ lại mã trên chứng từ"
                      : "Không thấy mã invoice trong file, gõ mã bằng tay (bắt buộc)"
                    : tt?.soChungTu && soCt.trim() === tt.soChungTu
                      ? "Máy đọc từ file, sửa được"
                      : aiSoCt && soCt.trim() === aiSoCt
                        ? "AI đọc từ file, kiểm tra lại"
                        : "Gõ tay"}
                </span>
              </label>
              <label className="block">
                <span className="text-[13px] font-semibold text-[#3F4A44]">
                  Ngày chứng từ<span className="text-[#C2410C]"> *</span>
                </span>
                <NgayInput
                  value={ngay}
                  onChange={(v) => {
                    daSua.current.ngay = true;
                    setNgay(v);
                  }}
                  className={`${O_GOC} mt-1 w-full`}
                  aria-label="Ngày chứng từ"
                />
                <span className="mt-1 block text-[12.5px] text-[#5B6660]">{ngay ? `In dưới QR: ${ngayVN(ngay)}` : "Máy chưa đọc được ngày, chọn tay"}</span>
              </label>
              <div className="block">
                <span className="text-[13px] font-semibold text-[#3F4A44]">
                  Nhà cung ứng<span className="text-[#C2410C]"> *</span>
                </span>
                <FilterSelect value={ncc} onChange={chonNcc} label="Nhà cung ứng" options={nccOptions} allLabel="Chọn nhà cung ứng" className="mt-1 w-full" onTay={(q) => chonNcc(nccVal("", q.toUpperCase()))} />
                <span className={`mt-1 block truncate text-[12.5px] ${ncc ? "text-[#5B6660]" : "font-semibold text-[#B45309]"}`} title={tt?.nccFile}>
                  {!ncc
                    ? tt?.nccFile
                      ? `Trên file: ${tt.nccFile} (chưa có trong danh mục, chọn hoặc gõ tên)`
                      : "Máy chưa chắc NCU nào, chọn hoặc gõ tên"
                    : nccNguon === "file"
                      ? `Theo tên trên file: ${tt?.nccFile}`
                      : nccNguon === "ma"
                        ? "Theo mã SAP đã có trong danh mục, kiểm tra lại"
                        : nccNguon === "ai"
                          ? "Theo AI đọc từ file, kiểm tra lại"
                        : !nccTach(ncc).ma
                          ? "Tên gõ tay (chưa có mã NCU)"
                          : tt?.nccFile
                            ? `Trên file: ${tt.nccFile}`
                            : ""}
                </span>
              </div>
              <label className="block">
                <span className="text-[13px] font-semibold text-[#3F4A44]">Ghi chú</span>
                <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value.slice(0, 300))} placeholder="Không bắt buộc" className={`${O_GOC} mt-1 w-full`} />
              </label>
            </div>

            {trung && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F3C9A8] bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">
                <span className="flex items-start gap-2">
                  <IconAlertTriangle size={18} className="mt-px shrink-0" />
                  Chứng từ {soCt.trim()} của {nccText(nccTach(ncc).ten, nccTach(ncc).ma)} đã tải lúc {fmtDateTime(trung.createdAt)} bởi {trung.createdByName} (phiếu {trung.maPhieu}). Không lưu
                  lại để tránh in tem 2 lần.
                </span>
                <button type="button" onClick={() => onOpen(trung.id)} className={`${BTN_LINE} min-h-10`}>
                  Mở chứng từ đã tải
                </button>
              </div>
            )}

            <BangSuaDong rows={rows} onChange={(r) => setSua({ src: dong, rows: r })} xemGia={xemGia} goiY={goiY} dsNcc={dsNcc} />
            {!dong.length && <p className="text-[14px] text-[#5B6660]">Không đọc được dòng nào có số lượng. Bấm Ghép lại cột để chọn đúng cột, hoặc Thêm dòng để gõ tay.</p>}
            <p className="text-[13px] text-[#5B6660]">
              Xem lại mã invoice, ngày, NCU và các dòng (sửa thẳng trong bảng, thêm / xoá dòng được) rồi bấm Xác nhận lưu. Chưa in tem ở bước này: bên phiếu nhập gõ
              mã invoice để chọn dòng in. Số tem dự kiến mỗi dòng theo số cây (không có thì 1), lúc in sửa được. Yard tự quy ra mét (× 0,9144).
            </p>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E3E8E5] px-5 py-3.5">
        <span className="mr-auto text-[13.5px] text-[#3F4A44]">
          {sheet && map ? (
            <>
              <b>{gui.length}</b> dòng, <b>{tongTem}</b> tem dự kiến
              {boDong > 0 && <span className="font-semibold text-[#B42318]">, {boDong} dòng thiếu mã SAP bỏ qua</span>}
              {thieu && !trung && <span className="text-[#B45309]">. {thieu}</span>}
            </>
          ) : (
            ""
          )}
        </span>
        <button type="button" onClick={onClose} className={BTN_LINE}>
          Huỷ
        </button>
        <button type="button" onClick={tao} disabled={!!thieu || !!trung || busy || !map} className={BTN_MAIN}>
          {busy && <IconLoader2 size={18} className="animate-spin" />} Xác nhận lưu chứng từ
        </button>
      </div>
    </Modal>
  );
}

// ───────────────────────── Chi tiết phiếu nhập ─────────────────────────
// onSuaSl / onInTem: nút "Sửa số lượng" (File nhập lọc sẵn phiếu) / "In tem" (dòng chưa in) — mục Tải chứng từ không truyền thì ẩn.
// onSua (31/10/2026): nút "Sửa chứng từ" (mục Tải chứng từ). link: link /chung-tu — không in tem, chỉ hiện số tem cần in lại;
// chỉ xoá được chứng từ chưa in tem. Web kho: tem đổi thông tin do sửa chứng từ có nút "In lại n tem đã đổi" (in xong bỏ nhắc).
export function PhieuNhapDrawer({
  id,
  onClose,
  onChanged,
  onSuaSl,
  onInTem,
  onSua,
  link,
  doiNgay,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
  onSuaSl?: () => void;
  onInTem?: () => void;
  onSua?: () => void;
  link?: boolean;
  doiNgay?: boolean;
}) {
  const [p, setP] = useState<PhieuNhapChiTiet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [lan, setLan] = useState(0);
  // Đổi ngày in trên tem (31/10/2026): cả phiếu (ngayMo) / 1 tem khi in lại (temMo).
  const [ngayMo, setNgayMo] = useState(false);
  const [temMo, setTemMo] = useState<Tem | null>(null);
  const [bao, setBao] = useState<string | null>(null);
  // Xác nhận nhận thiếu (9/11/2026): dòng đang mở khung xác nhận.
  const [ntMo, setNtMo] = useState<PhieuNhapDong | null>(null);
  useEffect(() => {
    fetchPhieuNhapChiTiet(id)
      .then(setP)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được phiếu nhập"));
  }, [id, lan]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const temDong = (thuTu: number) => (p?.tems || []).filter((t) => t.phieuNhapDong === thuTu);
  // Cột giá: chỉ nhóm quản trị, và chỉ khi chứng từ có giá (phiếu dán tay không có).
  const coGia = !!p?.xemGia && p.dong.some((d) => d.donGia != null || d.thanhTien != null);
  const temInLai = (p?.tems || []).filter((t) => t.canInLai);
  // Tem tạo lúc nhập số thực tế cho dòng chưa in tem: đã nhập kho, chờ in (31/10/2026).
  const temChuaIn = (p?.tems || []).filter((t) => t.chuaIn);
  const [nhapMo, setNhapMo] = useState(false);
  const lichSu = p?.lichSu || [];
  // In (lại) tem; tem nào đang chờ in lại (chứng từ đã sửa) thì bỏ nhắc sau khi gửi lệnh in.
  const inTem = async (tems: Tem[]) => {
    if (!tems.length) return;
    printLabels(tems, loadPrintSettings(), origin());
    const ids = tems.filter((t) => t.canInLai || t.chuaIn).map((t) => t.id);
    if (!ids.length) return;
    try {
      await daInLai(ids);
      setLan((x) => x + 1);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa bỏ được nhắc in lại");
    }
  };
  const huyNhanThieu = async (d: PhieuNhapDong) => {
    if (!p || !confirm(`Huỷ xác nhận nhận thiếu dòng ${d.ma}? Kho sẽ phải nhập đủ số trên file mới lưu được.`)) return;
    setBusy(`nt:${d.thuTu}`);
    setError(null);
    try {
      setP((await nhanThieuDong(p.id, { thuTu: d.thuTu, huy: true })).phieu);
      setBao(`Đã huỷ xác nhận nhận thiếu ${d.ma}.`);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không huỷ được");
    } finally {
      setBusy(null);
    }
  };
  // Chất lượng (19/11/2026, đánh giá NCU): mặc định Đạt; Không đạt + lý do, hoặc bỏ về Đạt.
  const datChatLuong = async (d: PhieuNhapDong, khongDat: boolean) => {
    if (!p) return;
    let ghiChu = "";
    if (khongDat) {
      ghiChu = (prompt(`Lý do ${d.ma} không đạt chất lượng (VD: sai màu, lỗi bề mặt, sai khổ, ẩm mốc):`) || "").trim();
      if (!ghiChu) return;
    } else if (!confirm(`Bỏ đánh giá Không đạt của ${d.ma}, coi là Đạt?`)) return;
    setBusy(`cl:${d.thuTu}`);
    setError(null);
    try {
      setP(await chatLuongDong(p.id, { thuTu: d.thuTu, khongDat, ghiChu }));
      setBao(khongDat ? `Đã ghi ${d.ma} không đạt chất lượng: ${ghiChu}.` : `${d.ma}: chất lượng Đạt.`);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa ghi được chất lượng");
    } finally {
      setBusy(null);
    }
  };
  const xoa = async () => {
    if (!p) return;
    const hoi = p.soTem
      ? `Xoá phiếu ${p.maPhieu} và ${p.soTem} tem của phiếu? Chỉ xoá được khi chưa tem nào nhập kho.`
      : `Xoá chứng từ ${p.soChungTu || p.maPhieu}? Chứng từ chưa in tem nào.`;
    if (!confirm(hoi)) return;
    setBusy("xoa");
    setError(null);
    try {
      await xoaPhieuNhap(p.id);
      onChanged();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xoá được");
      setBusy(null);
    }
  };
  async function xuatExcel() {
    if (!p) return;
    setBusy("excel");
    try {
      const XLSX = await import("xlsx");
      const rows = p.dong.map((d) => ({
        Dòng: d.dongExcel ?? d.thuTu,
        PO: d.po,
        "Mã SAP": d.ma,
        "Vật tư": d.ten,
        "Tên trên chứng từ": d.tenCt,
        Màu: d.mau,
        "SL gốc trên file": d.slGoc,
        "ĐVT gốc": d.dvtGoc,
        "SL trên file": d.sl,
        ĐVT: d.dvt,
        "SL thực tế": d.soTem ? d.thucNhap : null,
        "SL thiếu": d.thieu == null ? (d.soTem ? null : "Chưa in tem") : d.thieu < -0.0005 ? `Dư ${fmtQty(-d.thieu)}` : d.thieu,
        "Số tem": d.soTem,
        "Tem đã nhập": d.soTemNhap,
        "Số nhận (xác nhận thiếu)": d.nhanThieu ? d.nhanThieu.sl : null,
        "Ghi chú nhận thiếu": d.nhanThieu ? d.nhanThieu.ghiChu : "",
        "Người xác nhận": d.nhanThieu ? `${d.nhanThieu.by}${d.nhanThieu.at ? `, ${fmtDateTime(d.nhanThieu.at)}` : ""}` : "",
        Khổ: d.kho,
        "Lot nhuộm": d.lot,
        "Qui cách": d.quiCach,
        COLOR: d.color,
        "CODE COLOR": d.codeColor,
        NCU: nccText(d.nccTen || p.nccTen, d.nccMa || p.nccMa),
        ...(coGia ? { "Đơn giá": d.donGia ?? null, "Thành tiền": d.thanhTien ?? null, "Tiền tệ": d.tienTe || "" } : {}),
      }));
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      const dau = p.soChungTu ? `chứng từ ${p.soChungTu}, ${nccText(p.nccTen, p.nccMa)}` : "dán tay";
      XLSX.utils.sheet_add_aoa(ws, [[`Phiếu ${p.maPhieu}, ${dau}, ngày ${ngayVN(p.ngayChungTu)}`]], { origin: { r: rows.length + 2, c: 0 } });
      XLSX.utils.book_append_sheet(wb, ws, "Phiếu nhập");
      XLSX.writeFile(wb, `Phieu nhap ${p.maPhieu}${p.soChungTu ? ` - ${p.soChungTu}` : ""}.xlsx`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Phiếu nhập ${p?.maPhieu || ""}`}>
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-black/35" />
      <div className="relative flex h-full w-full max-w-[1120px] flex-col bg-[#F3F5F4] shadow-2xl motion-safe:animate-[khoDrawer_200ms_ease-out]">
        <div className="flex items-start justify-between gap-3 border-b border-[#D5DBD6] bg-white px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={`${CODE} text-[26px] font-bold leading-tight text-black`}>{p?.maPhieu || "…"}</span>
              {p && <PnPill tt={p.trangThai} />}
            </div>
            {p && (
              <div className="mt-0.5 text-[14px] text-[#5B6660]">
                {p.soChungTu ? (
                  <>
                    Chứng từ <b className="text-[#1B2620]">{p.soChungTu}</b>
                  </>
                ) : (
                  "Phiếu in tem (dán dữ liệu)"
                )}
                {nccText(p.nccTen, p.nccMa) ? `, ${nccText(p.nccTen, p.nccMa)}` : ""}
                {p.nguon !== "DAN" && <DuKienVe d={p.duKienVe} />}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-[#F4F6F4]">
            <IconX size={19} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && <Bao loi>{error}</Bao>}
          {bao && <Bao>{bao}</Bao>}
          {!p && !error && <Spin />}
          {p && (
            <>
              <section className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-2xl border border-[#E3E8E5] bg-white p-4 text-[14px] sm:grid-cols-4">
                {p.nguon !== "DAN" && p.ngayTem !== p.ngayChungTu && <Info k="Ngày chứng từ" v={ngayVN(p.ngayChungTu)} />}
                <div className="min-w-0">
                  <div className="text-[12.5px] text-[#5B6660]">{p.nguon === "DAN" || p.ngayTem !== p.ngayChungTu ? "Ngày in trên tem" : "Ngày chứng từ (in trên tem)"}</div>
                  <div className="flex flex-wrap items-center gap-x-1.5 font-semibold text-[#1B2620]">
                    {ngayVN(p.ngayTem)}
                    {doiNgay && !link && (
                      <button type="button" onClick={() => setNgayMo(true)} className="-my-1 min-h-8 rounded-lg px-2 text-[13.5px] font-semibold text-[#0B6B3A] hover:bg-[#EEF7F1]">
                        Đổi
                      </button>
                    )}
                  </div>
                </div>
                <Info k="Tem đã nhập kho" v={`${p.soTemNhap}/${p.soTem} tem`} />
                <Info k="Tải lên" v={`${p.createdByName}, ${fmtDateTime(p.createdAt)}`} wide />
                {p.nguon === "DAN" ? (
                  <Info k="Nguồn" v={`Dán dữ liệu${p.nccTen ? `, NCU chung ${nccText(p.nccTen, p.nccMa)}` : ""}`} wide />
                ) : p.fileGoc ? (
                  <FileGocInfo ds={[p.fileGoc]} phu={p.sheet ? `, sheet ${p.sheet}` : ""} />
                ) : (
                  <Info k="File" v={`${p.fileName}${p.sheet ? `, sheet ${p.sheet}` : ""}`} wide />
                )}
                {p.ghiChu && <Info k="Ghi chú" v={p.ghiChu} wide />}
                {lichSu.length > 0 && <Info k="Sửa lần cuối" v={`${lichSu[0].ten}, ${fmtDateTime(lichSu[0].luc)}`} wide />}
                {temInLai.length > 0 && <Info k="Tem cần in lại" v={`${temInLai.length} tem (chứng từ đã sửa mã / tên / màu / ngày)`} wide />}
                {temChuaIn.length > 0 && <Info k="Tem chưa in" v={`${temChuaIn.length} tem (đã nhập số thực tế, chờ in)`} wide />}
              </section>

              {nhapMo && (
                <section className="rounded-2xl border-2 border-[#0B6B3A]/40 bg-white p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[16px] font-bold">Nhập số thực tế ({p.dong.length} dòng)</h3>
                    <button type="button" onClick={() => setNhapMo(false)} className={`${BTN_LINE} min-h-10`}>
                      Xong
                    </button>
                  </div>
                  <BangNhapThucTe
                    id={p.id}
                    onDaLuu={() => {
                      setLan((x) => x + 1);
                      onChanged();
                    }}
                  />
                </section>
              )}
              {!nhapMo && (
                <section className="rounded-2xl border border-[#E3E8E5] bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 pt-3.5">
                    <h3 className="text-[16px] font-bold">
                      {p.nguon === "DAN" ? "Dữ liệu dán" : "Chứng từ"} và thực nhập ({p.dong.length} dòng)
                    </h3>
                    <span className="flex flex-wrap items-center gap-3">
                      <span className="text-[13px] text-[#5B6660]">SL thiếu = SL trên file − SL thực tế đã nhập kho.</span>
                      {!link && (
                        <button type="button" onClick={() => setNhapMo(true)} className={`${BTN_LINE} min-h-10 px-4 text-[14px]`}>
                          Nhập số thực tế
                        </button>
                      )}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-[#F6F8F7]">
                        <tr>
                          <th className={`${TH} pl-4`}>Mã SAP</th>
                          <th className={TH}>Vật tư</th>
                          <th className={`${TH} text-right`}>SL trên file</th>
                          <th className={`${TH} text-right`}>SL thực tế</th>
                          <th className={TH}>SL thiếu</th>
                          <th className={`${TH} text-right`}>Tem</th>
                          {coGia && <th className={`${TH} text-right`}>Đơn giá</th>}
                          {coGia && <th className={`${TH} text-right`}>Thành tiền</th>}
                          <th className="w-20" />
                        </tr>
                      </thead>
                      <tbody>
                        {p.dong.map((d) => (
                          <tr key={d.thuTu} className="border-t border-[#EEF1EF] align-top">
                            <td className={`${TD} whitespace-nowrap pl-4`}>
                              <span className={`${CODE} text-[17px] font-bold text-black`}>{d.ma}</span>
                              {d.po && <div className="text-[12.5px] text-[#5B6660]">PO {d.po}</div>}
                            </td>
                            <td className={`${TD} min-w-[170px] max-w-[230px]`}>
                              <div className="truncate">{d.ten || d.tenCt}</div>
                              <div className="truncate text-[12.5px] text-[#5B6660]">
                                {[d.mau, d.size && `size ${d.size}`, d.kho && `khổ ${d.kho}`, d.lot && `lot ${d.lot}`, d.quiCach && `qui cách ${d.quiCach}`].filter(Boolean).join(", ")}
                              </div>
                              {d.nccTen && <div className="truncate text-[12.5px] text-[#5B6660]">{p.nguon === "DAN" ? "NCU" : "NCU gốc"} {nccText(d.nccTen, d.nccMa)}</div>}
                            </td>
                            <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                              {d.sl != null ? (
                                <>
                                  <b>{fmtQty(d.sl)}</b> <span className="text-[12.5px] text-[#5B6660]">{d.dvt}</span>
                                </>
                              ) : (
                                <span className="text-[13px] text-[#8A948F]">Không ghi ({d.dvt})</span>
                              )}
                              {d.sl != null && d.dvtGoc && d.dvtGoc !== d.dvt && (
                                <div className="text-[12.5px] text-[#5B6660]">
                                  {fmtQty(d.slGoc)} {d.dvtGoc} {p.nguon === "DAN" ? "đã dán" : "trên chứng từ"}
                                </div>
                              )}
                            </td>
                            <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                              {d.soTemNhap ? <b>{fmtQty(d.thucNhap)}</b> : <span className="text-[#8A948F]">{d.soTem ? "chưa quét" : ""}</span>}
                            </td>
                            <td className={`${TD} whitespace-nowrap`}>
                              {d.soTem ? <SlThieu thieu={d.thieu} chuaNhap={!d.soTemNhap} dvt={d.dvt} chu /> : <span className="text-[13px] font-semibold text-[#6B46C1]">Chưa in tem</span>}
                              <NhanThieuO
                                d={d}
                                coThe={!!p.coTheNhanThieu}
                                busy={busy === `nt:${d.thuTu}`}
                                onMo={() => setNtMo(d)}
                                onHuy={() => huyNhanThieu(d)}
                              />
                              <ChatLuongO d={d} sua={!link} busy={busy === `cl:${d.thuTu}`} onDat={(kd) => datChatLuong(d, kd)} />
                            </td>
                            <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                              {d.soTemNhap}/{d.soTem}
                              {d.soTemInLai > 0 && <div className="text-[12px] font-semibold text-[#B45309]">{d.soTemInLai} cần in lại</div>}
                              {d.soTemChuaIn > 0 && <div className="text-[12px] font-semibold text-[#6B46C1]">{d.soTemChuaIn} chưa in</div>}
                            </td>
                            {coGia && (
                              <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                                {d.donGia != null ? `${d.donGia.toLocaleString("vi-VN")} ${d.tienTe || ""}` : ""}
                              </td>
                            )}
                            {coGia && (
                              <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                                {d.thanhTien != null ? `${d.thanhTien.toLocaleString("vi-VN")} ${d.tienTe || ""}` : ""}
                              </td>
                            )}
                            <td className="pr-3 pt-2 text-right">
                              {!link && d.soTem > 0 && (
                                <button type="button" onClick={() => inTem(temDong(d.thuTu))} className="min-h-9 whitespace-nowrap rounded-lg px-2.5 text-[13.5px] font-semibold text-[#0B6B3A] hover:bg-[#EEF7F1]">
                                  {d.soTemChuaIn >= d.soTem ? "In tem" : "In lại"}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {coGia && (
                    <p className="border-t border-[#EEF1EF] px-4 py-2.5 text-[12.5px] text-[#5B6660]">
                      {link ? "Đơn giá, thành tiền không in trên tem, không hiện trên app kho." : "Đơn giá, thành tiền chỉ nhóm quản trị thấy (không in trên tem, không hiện trên app)."}
                    </p>
                  )}
                </section>
              )}

              {lichSu.length > 0 && (
                <section className="rounded-2xl border border-[#E3E8E5] bg-white">
                  <h3 className="px-4 pb-1 pt-3.5 text-[16px] font-bold">Lịch sử sửa chứng từ ({lichSu.length})</h3>
                  <ol className="divide-y divide-[#EEF1EF]">
                    {lichSu.map((s, i) => (
                      <li key={`${s.luc}${i}`} className="px-4 py-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[14px]">
                          <span className="font-semibold">{s.ten}</span>
                          <span className="text-[13px] text-[#5B6660]">
                            {fmtDateTime(s.luc)}
                            {s.soTemInLai > 0 && <span className="font-semibold text-[#B45309]">, {s.soTemInLai} tem cần in lại</span>}
                          </span>
                        </div>
                        <ul className="mt-1 space-y-0.5 text-[13.5px] leading-snug text-[#3F4A44]">
                          {s.noiDung.split("\n").map((l, j) => (
                            <li key={j}>{l}</li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              <section className="rounded-2xl border border-[#E3E8E5] bg-white">
                <h3 className="px-4 pb-2 pt-3.5 text-[16px] font-bold">Tem của phiếu ({p.tems.length})</h3>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-[#F6F8F7]">
                      <tr>
                        {["Mã tem", "Mã SAP", "Ngày in", "Số lượng sẵn", "Đã nhập", "Vị trí", "Trạng thái"].map((h, i) => (
                          <th key={h} className={`${TH} ${i === 0 ? "pl-4" : ""} ${i === 3 || i === 4 ? "text-right" : ""}`}>
                            {h}
                          </th>
                        ))}
                        {!link && <th className="w-20" />}
                      </tr>
                    </thead>
                    <tbody>
                      {p.tems.map((t) => (
                        <tr key={t.id} className="border-t border-[#EEF1EF]">
                          <td className={`${TD} whitespace-nowrap pl-4 font-semibold`}>{t.id}</td>
                          <td className={`${TD} whitespace-nowrap`}>{t.labelCode}</td>
                          <td className={`${TD} whitespace-nowrap tabular-nums`}>
                            {ngayVN(t.labelDate)}
                            {t.labelDate !== p.ngayTem && <span className="block text-[12px] text-[#5B6660]">đổi riêng</span>}
                          </td>
                          <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{t.soLuong != null ? `${fmtQty(t.soLuong)} ${t.dvt}` : <span className="text-[#8A948F]">Nhập tay</span>}</td>
                          <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{t.nhapTotal ? `${fmtQty(t.nhapTotal)} ${t.dvt}` : ""}</td>
                          <td className={`${TD} whitespace-nowrap`}>{t.viTri}</td>
                          <td className={`${TD} whitespace-nowrap`}>
                            {t.nhapTotal ? <span className="text-[#0E7A43]">Đã nhập kho</span> : <span className="text-[#C2410C]">Chờ nhập</span>}
                            {t.canInLai && <span className="ml-2 font-semibold text-[#B45309]">Cần in lại</span>}
                            {t.chuaIn && <span className="ml-2 font-semibold text-[#6B46C1]">Chưa in</span>}
                          </td>
                          {!link && (
                            <td className="pr-3 text-right">
                              <button
                                type="button"
                                onClick={() => (doiNgay ? setTemMo(t) : inTem([t]))}
                                className="min-h-9 whitespace-nowrap rounded-lg px-2.5 text-[13.5px] font-semibold text-[#0B6B3A] hover:bg-[#EEF7F1]"
                              >
                                {t.chuaIn ? "In tem" : "In lại"}
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>

        {p && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#D5DBD6] bg-white px-5 py-3">
            {(link ? p.soTem === 0 : p.soTemNhap === 0) && (
              <button type="button" onClick={xoa} disabled={!!busy} className={`${BTN_LINE} mr-auto border-[#F3C9A8] text-[#9A3412] hover:bg-[#FFF5EC]`}>
                {busy === "xoa" && <IconLoader2 size={18} className="animate-spin" />} {p.soTem ? "Xoá phiếu" : "Xoá chứng từ"}
              </button>
            )}
            {onSuaSl && p.tems.length > 0 && (
              <button type="button" onClick={onSuaSl} disabled={!!busy} className={BTN_LINE}>
                Sửa số lượng
              </button>
            )}
            <button type="button" onClick={xuatExcel} disabled={!!busy} className={BTN_LINE}>
              {busy === "excel" && <IconLoader2 size={18} className="animate-spin" />} Xuất Excel
            </button>
            {onSua && p.nguon !== "DAN" && (
              <button type="button" onClick={onSua} disabled={!!busy} className={link ? BTN_MAIN : BTN_LINE}>
                Sửa chứng từ
              </button>
            )}
            {!link && temChuaIn.length > 0 && (
              <button type="button" onClick={() => inTem(temChuaIn)} className={BTN_MAIN}>
                In {temChuaIn.length} tem chưa in
              </button>
            )}
            {!link && temInLai.length > 0 && (
              <button type="button" onClick={() => inTem(temInLai)} className={BTN_MAIN}>
                In lại {temInLai.length} tem đã đổi
              </button>
            )}
            {!link && p.tems.length > 0 && (
              <button type="button" onClick={() => inTem(p.tems)} className={(onInTem && p.soDongChuaIn) || temInLai.length || temChuaIn.length ? BTN_LINE : BTN_MAIN}>
                In lại {p.tems.length} tem
              </button>
            )}
            {!link && onInTem && p.soDongChuaIn > 0 && (
              <button type="button" onClick={onInTem} className={temInLai.length || temChuaIn.length ? BTN_LINE : BTN_MAIN}>
                In tem ({p.soDongChuaIn} dòng chưa in)
              </button>
            )}
          </div>
        )}
      </div>

      {ngayMo && p && (
        <DoiNgayModal
          tieuDe={`Đổi ngày in trên tem, phiếu ${p.maPhieu}`}
          ngay={p.ngayTem || ""}
          nutLuu="Lưu"
          ghiChu={[
            p.tems.length ? `${p.tems.length} tem của phiếu đổi theo, tem đã in sẽ hiện "Cần in lại".` : "Tem in sau sẽ mang ngày này.",
            p.nguon !== "DAN" ? `Ngày chứng từ (invoice) ${ngayVN(p.ngayChungTu)} giữ nguyên.` : "",
          ]
            .filter(Boolean)
            .join(" ")}
          onClose={() => setNgayMo(false)}
          onLuu={async (ngay) => {
            const r = await doiNgayTemPhieu(p.id, ngay);
            setP(r.phieu);
            setNgayMo(false);
            setBao(
              r.khongDoi
                ? "Ngày in trên tem không đổi."
                : `Đã đổi ngày in trên tem thành ${ngayVN(ngay)}.${r.inLai ? ` ${r.inLai} tem cần in lại: bấm "In lại ${r.inLai} tem đã đổi".` : ""}`
            );
            onChanged();
          }}
        />
      )}
      {ntMo && p && (
        <NhanThieuModal
          d={ntMo}
          onClose={() => setNtMo(null)}
          onLuu={async (sl, ghiChu) => {
            const r = await nhanThieuDong(p.id, { thuTu: ntMo.thuTu, sl, ghiChu });
            setP(r.phieu);
            setNtMo(null);
            setBao(
              `Đã xác nhận nhận thiếu ${ntMo.ma}: nhận ${fmtQty(sl)}.${r.tuNhap.length ? tuNhapText(r.tuNhap) : " Kho nhập từ số này trở lên là lưu được."}`
            );
            onChanged();
          }}
        />
      )}
      {temMo && (
        <InLaiMotTem
          tem={temMo}
          onClose={() => setTemMo(null)}
          onDone={(t) => {
            setTemMo(null);
            setBao(`Đã gửi lệnh in lại tem ${t.id}, ngày in ${ngayVN(t.labelDate)}.`);
            setLan((x) => x + 1);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

// Chất lượng 1 dòng (19/11/2026, đánh giá nhà cung ứng): chỉ dòng đã nhập kho. Mặc định Đạt; web kho bấm "Không đạt" + lý do, bấm
// "Bỏ" để về Đạt. Link /chung-tu chỉ xem.
function ChatLuongO({ d, sua, busy, onDat }: { d: PhieuNhapDong; sua: boolean; busy: boolean; onDat: (khongDat: boolean) => void }) {
  if (!d.soTemNhap) return null;
  const c = d.chatLuong;
  if (c?.khongDat) {
    return (
      <div className="mt-1.5 max-w-[260px] whitespace-normal rounded-lg bg-[#FCEAE6] px-2.5 py-1.5 text-[12.5px] leading-snug text-[#8F1D14]">
        <div className="font-semibold">Chất lượng: Không đạt</div>
        {c.ghiChu && <div>{c.ghiChu}</div>}
        <div className="text-[#A05A52]">
          {c.by}
          {c.at ? `, ${fmtDateTime(c.at)}` : ""}
        </div>
        {sua && (
          <button type="button" onClick={() => onDat(false)} disabled={busy} className="mt-1 font-semibold text-[#0B6B3A] underline-offset-2 hover:underline disabled:opacity-50">
            {busy ? "Đang lưu…" : "Bỏ (coi là Đạt)"}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="mt-1.5 flex items-center gap-2 text-[12.5px]">
      <span className="font-semibold text-[#0B6B3A]">Chất lượng: Đạt</span>
      {sua && (
        <button type="button" onClick={() => onDat(true)} disabled={busy} className="rounded-md border border-[#F3B4B4] bg-white px-1.5 py-0.5 font-semibold text-[#B42318] hover:bg-[#FFF5F4] disabled:opacity-50">
          {busy ? "Đang lưu…" : "Không đạt"}
        </button>
      )}
    </div>
  );
}

// Xác nhận nhận thiếu (9/11/2026) trong ô SL thiếu: đã xác nhận → số nhận / file, ghi chú, người + lúc, nút Huỷ (khi kho chưa nhập
// tem nào của dòng); chưa → nút "Xác nhận nhận thiếu" cho người tải chứng từ / nhóm quản trị ở dòng chưa nhập đủ.
function NhanThieuO({ d, coThe, busy, onMo, onHuy }: { d: PhieuNhapDong; coThe: boolean; busy: boolean; onMo: () => void; onHuy: () => void }) {
  const f = soTrenFile(d);
  const nt = d.nhanThieu;
  if (nt) {
    return (
      <div className="mt-1.5 max-w-[260px] whitespace-normal rounded-lg bg-[#FFF4E5] px-2.5 py-1.5 text-[12.5px] leading-snug text-[#7C2D12]">
        <div className="font-semibold">
          Nhận thiếu: nhận {fmtQty(nt.sl)} / file {fmtQty(f.sl)} {f.dvt}
        </div>
        {nt.ghiChu && <div>{nt.ghiChu}</div>}
        <div className="text-[#9A6B4F]">
          {nt.by}
          {nt.at ? `, ${fmtDateTime(nt.at)}` : ""}
        </div>
        {coThe && !d.soTemNhap && (
          <button type="button" onClick={onHuy} disabled={busy} className="mt-1 font-semibold text-[#B42318] underline-offset-2 hover:underline disabled:opacity-50">
            {busy ? "Đang huỷ…" : "Huỷ xác nhận"}
          </button>
        )}
      </div>
    );
  }
  const du = d.soTem > 0 && d.soTemNhap >= d.soTem && (d.thieu ?? 0) <= 0.005;
  if (!coThe || du || f.sl == null) return null;
  return (
    <button type="button" onClick={onMo} className="mt-1.5 block min-h-8 rounded-lg border border-[#E8C9A8] bg-white px-2.5 text-[13px] font-semibold text-[#9A3412] hover:bg-[#FFF8F1]">
      Xác nhận nhận thiếu
    </button>
  );
}
function NhanThieuModal({ d, onClose, onLuu }: { d: PhieuNhapDong; onClose: () => void; onLuu: (sl: number, ghiChu: string) => Promise<void> }) {
  const f = soTrenFile(d);
  const [sl, setSl] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [busy, setBusy] = useState(false);
  const [loi, setLoi] = useState<string | null>(null);
  const so = Number(sl.trim().replace(",", "."));
  const hopLe = sl.trim() !== "" && Number.isFinite(so) && so >= 0 && f.sl != null && so < f.sl;
  const luu = async () => {
    if (!hopLe) return setLoi(`Số thực nhận phải từ 0 tới nhỏ hơn ${fmtQty(f.sl)} ${f.dvt}`);
    if (!ghiChu.trim()) return setLoi("Ghi chú lý do nhận thiếu");
    setBusy(true);
    setLoi(null);
    try {
      await onLuu(so, ghiChu.trim());
    } catch (e) {
      setLoi(e instanceof Error ? e.message : "Không lưu được");
      setBusy(false);
    }
  };
  return (
    <Modal label={`Xác nhận nhận thiếu ${d.ma}`} onClose={onClose}>
      <div className="space-y-3.5 px-5 py-4 text-[14px]">
        <p className="text-[#3F4A44]">
          {d.ten || d.tenCt}
          <br />
          Trên file: <b>{fmtQty(f.sl)} {f.dvt}</b>
          {d.soTemNhap ? `, kho đã nhập ${d.soTemNhap}/${d.soTem} tem` : ""}
        </p>
        <label className="block">
          <span className="mb-1 block font-semibold">Số thực nhận ({f.dvt || "đơn vị trên file"})</span>
          <input
            value={sl}
            onChange={(e) => setSl(e.target.value.slice(0, 20))}
            inputMode="decimal"
            autoFocus
            placeholder={`Nhỏ hơn ${fmtQty(f.sl)}`}
            className="h-11 w-full rounded-xl border border-[#D5DDD8] px-3 text-[16px] font-bold tabular-nums focus:border-[#0B6B3A] focus:outline-none"
          />
        </label>
        {hopLe && f.sl != null && (
          <p className="text-[13.5px] font-semibold text-[#9A3412]">
            Thiếu {fmtQty(Math.round((f.sl - so) * 1000) / 1000)} {f.dvt}
          </p>
        )}
        <label className="block">
          <span className="mb-1 block font-semibold">Ghi chú</span>
          <textarea
            value={ghiChu}
            onChange={(e) => setGhiChu(e.target.value.slice(0, 300))}
            rows={3}
            placeholder="VD: NCU giao thiếu, hẹn giao bù tuần sau"
            className="w-full rounded-xl border border-[#D5DDD8] px-3 py-2 focus:border-[#0B6B3A] focus:outline-none"
          />
        </label>
        <p className="text-[13px] text-[#5B6660]">Số trên file giữ nguyên. Kho nhập từ số thực nhận trở lên là lưu được. Huỷ xác nhận được khi kho chưa nhập tem nào của dòng.</p>
        {loi && <p className="font-semibold text-[#B42318]">{loi}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-[#E3E8E5] px-5 py-3">
        <button type="button" onClick={onClose} className={`${BTN_LINE} min-h-10 px-4`}>
          Đóng
        </button>
        <button type="button" onClick={luu} disabled={busy} className={`${BTN_MAIN} min-h-10 px-4`}>
          {busy && <IconLoader2 size={17} className="mr-1.5 inline animate-spin" />}Xác nhận nhận thiếu
        </button>
      </div>
    </Modal>
  );
}
