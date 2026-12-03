"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconAlertTriangle, IconCircleCheck, IconLoader2, IconX } from "@tabler/icons-react";
import {
  FileGoc,
  PhieuChiTiet,
  PhieuTrangThai,
  PhieuXuat,
  SoRow,
  SoVatTu,
  dongPhieuXuat,
  duyetPhieuXuat,
  fetchPhieuChiTiet,
  fetchPhieuXuat,
  fetchSo,
  fetchSoChiTiet,
  fmtDate,
  fmtDateTime,
  fmtQty,
  suaPhieuXuat,
  taiFileGoc,
  taiFileSo,
  taoPhieuXuat,
  ttTenPhieu,
  xoaPhieuXuat,
} from "./khoApi";
import { CODE } from "./khoFonts";
import { SoParsed, parseSoFile } from "./khoSoExcel";
import { BTN_LINE, BTN_MAIN, CARD, CardHead, SearchBox, TD, TH } from "./KhoWebUi";
import { TaoYeuCauModal, YeuCauDrawer, baoDaGui } from "./KhoYeuCauXuat";

// Tab "Phiếu xuất" (30/10/2026): Quản trị vật tư lập phiếu xuất theo SO — mã SAP + định mức (ĐM SX/∑SL) lấy từ file VTM /
// Spec sheet, sửa được khi còn nháp — rồi duyệt. Kho chỉ xuất theo phiếu đã duyệt, trên app điện thoại (chọn phiếu → nơi
// nhận → quét tem). Phiếu tự "Đã xuất đủ" khi mọi mã đủ định mức, đóng tay được. Ai vào web kho cũng xem; lập / sửa / duyệt /
// đóng / xoá và tải file SO cần quyền "Lập / duyệt phiếu xuất" (hoặc nhóm quản trị).
// 4/11/2026: cùng danh sách có thêm loại "Yêu cầu xuất" (tải file TEMPLATE / dán dữ liệu, ai cũng tạo được — KhoYeuCauXuat.tsx);
// bấm vào yêu cầu xuất mở khung chi tiết của yêu cầu (duyệt / trả lại / in phiếu cần quyền Duyệt yêu cầu xuất).

const MA_SAP_RE = /^[A-Z0-9]{3}[A-Z]{2}[A-Z0-9]{5}$/;
const SO_RE = /^[A-Z0-9][A-Z0-9._/-]{2,59}$/;
const soOf = (s: string) => Number(String(s).trim().replace(",", "."));
const soChuan = (s: string) => s.replace(/\s+/g, "").toUpperCase();
const O_GOC = "min-h-10 rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[14px] focus:border-[#0B6B3A] focus:outline-none";
const O_NHAP = `${O_GOC} w-full`;

export const PHIEU_TT_MAU: Record<PhieuTrangThai, { bg: string; fg: string }> = {
  NHAP: { bg: "#EEF1EF", fg: "#4A5550" },
  DA_DUYET: { bg: "#EAF1FB", fg: "#1D4F91" },
  DANG_XUAT: { bg: "#FFF1E6", fg: "#C2410C" },
  DA_XUAT_DU: { bg: "#E6F4EC", fg: "#0E7A43" },
  DA_DONG: { bg: "#E4E7E5", fg: "#3F4A44" },
  TRA_LAI: { bg: "#FDECEC", fg: "#B42318" },
  DA_GOP: { bg: "#F1ECFA", fg: "#5B3E96" },
};
// loai YC: phiếu chưa duyệt hiện "Chờ duyệt".
export function PhieuPill({ tt, loai }: { tt: PhieuTrangThai; loai?: string }) {
  const c = PHIEU_TT_MAU[tt];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[12.5px] font-medium" style={{ background: c.bg, color: c.fg }}>
      <span className="h-2 w-2 rounded-[2px]" style={{ background: c.fg }} />
      {ttTenPhieu({ loai, trangThai: tt })}
    </span>
  );
}

const LOC: { id: "" | PhieuTrangThai; label: string }[] = [
  { id: "", label: "Tất cả phiếu" },
  { id: "NHAP", label: "Nháp, chờ duyệt" },
  { id: "DA_DUYET", label: "Đã duyệt, chưa xuất" },
  { id: "DANG_XUAT", label: "Đang xuất" },
  { id: "DA_XUAT_DU", label: "Đã xuất đủ" },
  { id: "DA_DONG", label: "Đã đóng" },
];

export function Bao({ loi, children }: { loi?: boolean; children: React.ReactNode }) {
  return loi ? (
    <p className="flex items-start gap-2 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">
      <IconAlertTriangle size={18} className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  ) : (
    <p className="flex items-start gap-2 rounded-xl bg-[#EAF5EE] px-4 py-3 text-[14px] text-[#08572F]">
      <IconCircleCheck size={18} className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function Spin() {
  return (
    <div className="flex justify-center py-10">
      <IconLoader2 size={24} className="animate-spin text-[#9AA59E]" />
    </div>
  );
}

// initOpenId: mở sẵn 1 phiếu (bấm thông báo).
// coQuyenDuyet / toi (4/11/2026): quyền Duyệt yêu cầu xuất, MSNV đang dùng — cho khung chi tiết yêu cầu xuất.
export default function KhoPhieuXuatView({ coQuyen, coQuyenDuyet = false, toi = "", initOpenId }: { coQuyen: boolean; coQuyenDuyet?: boolean; toi?: string; initOpenId?: string }) {
  const [list, setList] = useState<PhieuXuat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tt, setTt] = useState<"" | PhieuTrangThai>("");
  const [openId, setOpenId] = useState<string | null>(initOpenId || null);
  // Loại phiếu đang mở (null = chưa biết, mở từ thông báo — hỏi máy chủ rồi mở đúng khung).
  const [openLoai, setOpenLoai] = useState<"SO" | "YC" | null>(null);
  const [tao, setTao] = useState(false);
  const [taoYc, setTaoYc] = useState(false);
  const [soFile, setSoFile] = useState<File | null>(null);
  useEffect(() => {
    if (!openId || openLoai) return;
    let song = true;
    fetchPhieuChiTiet(openId)
      .then((p) => song && setOpenLoai(p.loai))
      .catch(() => song && setOpenLoai("SO"));
    return () => {
      song = false;
    };
  }, [openId, openLoai]);
  const mo = (p: PhieuXuat) => {
    setOpenLoai(p.loai);
    setOpenId(p.id);
  };
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback((query: string) => {
    fetchPhieuXuat({ q: query.trim() })
      .then((r) => {
        setList(r);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách phiếu"));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(q), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, load]);
  const reload = useCallback(() => load(q), [load, q]);

  const shown = (list || []).filter((p) => !tt || p.trangThai === tt);
  const dem = (k: "" | PhieuTrangThai) => (list ? (k ? list.filter((p) => p.trangThai === k).length : list.length) : undefined);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {LOC.map((l) => {
          const c = l.id ? PHIEU_TT_MAU[l.id] : { bg: "#FFFFFF", fg: "#1B2620" };
          const n = dem(l.id);
          const on = tt === l.id;
          return (
            <button
              key={l.id || "all"}
              type="button"
              onClick={() => setTt(l.id)}
              aria-pressed={on}
              className={`rounded-xl px-3.5 pb-3 pt-2.5 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/25 ${
                on ? "ring-2 ring-[#14233A] ring-offset-2 ring-offset-[#F3F5F4]" : "ring-1 ring-black/[0.06] hover:ring-black/20"
              }`}
              style={{ background: c.bg }}
            >
              <span className="block text-[13px] font-medium" style={{ color: c.fg }}>
                {l.label}
              </span>
              <span className={`${CODE} mt-1 block text-[30px] font-bold leading-none`} style={{ color: c.fg }}>
                {n === undefined ? "…" : n.toLocaleString("vi-VN")}
              </span>
            </button>
          );
        })}
      </div>

      <section className={CARD}>
        <CardHead title="Phiếu xuất" sub="Phiếu theo SO (định mức từ file VTM) và yêu cầu xuất (file TEMPLATE / dán dữ liệu). Duyệt xong thì kho xuất theo phiếu trên điện thoại.">
          <button
            type="button"
            onClick={() => setTaoYc(true)}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/40 px-5 text-[15px] font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
          >
            Tạo yêu cầu xuất
          </button>
          {coQuyen && (
            <>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/40 px-5 text-[15px] font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
              >
                Tải file SO (VTM)
              </button>
              <button type="button" onClick={() => setTao(true)} className={BTN_MAIN}>
                Lập phiếu mới
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                aria-label="Chọn file VTM / Spec sheet có cột SO#"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) setSoFile(f);
                }}
              />
            </>
          )}
        </CardHead>
        <div className="p-4 sm:p-5">
          {!coQuyen && (
            <p className="mb-4 rounded-xl border border-[#E3E8E5] bg-[#F7FAF8] px-4 py-3 text-[14px] text-[#3F4A44]">
              Bạn xem được phiếu. Lập, sửa, duyệt, đóng phiếu cần quyền <b>Lập / duyệt phiếu xuất</b>, nhóm quản trị cấp ở Cài đặt.
            </p>
          )}
          {msg && (
            <div className="mb-4">
              <Bao>{msg}</Bao>
            </div>
          )}
          <SearchBox value={q} onChange={setQ} placeholder="Tìm mã phiếu, SO, project, đơn vị nhận" className="w-full max-w-[420px]" />
          {error && (
            <div className="mt-4">
              <Bao loi>{error}</Bao>
            </div>
          )}
          <div className="mt-4 max-h-[640px] overflow-auto rounded-xl border border-[#E3E8E5]">
            <table className="w-full">
              <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                <tr>
                  {["Mã phiếu", "SO / loại", "Project, màu giày / đơn vị nhận", "Số đôi", "ETD", "Mã đã xuất đủ", "Trạng thái", "Người lập", "Lập lúc"].map((h, i) => (
                    <th key={h} className={`${TH} ${i === 0 ? "pl-4" : ""} ${i === 3 ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} onClick={() => mo(p)} className="cursor-pointer border-t border-[#EEF1EF] hover:bg-[#F8FAF9]">
                    <td className={`${TD} whitespace-nowrap pl-4`}>
                      <button type="button" onClick={() => mo(p)} className={`${CODE} text-[18px] font-bold text-black hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6B3A]`}>
                        {p.maPhieu}
                      </button>
                    </td>
                    <td className={`${TD} whitespace-nowrap font-semibold`}>
                      {p.loai === "YC" ? <span className="rounded-md bg-[#F1ECFB] px-2 py-1 text-[12.5px] font-semibold text-[#5B3BA8]">Yêu cầu xuất</span> : p.so}
                    </td>
                    <td className={`${TD} max-w-[260px]`}>
                      {p.loai === "YC" ? (
                        <>
                          <div className="truncate">{p.donViNhan}</div>
                          <div className="truncate text-[12.5px] text-[#5B6660]">{p.lyDo}</div>
                        </>
                      ) : (
                        <>
                          <div className="truncate">{p.project || <span className="text-[#8A948F]">Không có trong file</span>}</div>
                          {p.mauGiay && <div className="truncate text-[12.5px] text-[#5B6660]">{p.mauGiay}</div>}
                        </>
                      )}
                    </td>
                    <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{p.soDoi != null ? fmtQty(p.soDoi) : ""}</td>
                    <td className={`${TD} whitespace-nowrap`}>{p.etd ? fmtDate(p.etd) : ""}</td>
                    <td className={TD}>
                      <span className="flex items-center gap-2">
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[#E3E8E5]">
                          <span className="block h-full rounded-full bg-[#0B6B3A]" style={{ width: `${p.soMa ? Math.round((p.soMaDu / p.soMa) * 100) : 0}%` }} />
                        </span>
                        <span className="whitespace-nowrap tabular-nums">
                          {p.soMaDu}/{p.soMa}
                        </span>
                      </span>
                    </td>
                    <td className={TD}>
                      <PhieuPill tt={p.trangThai} loai={p.loai} />
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>{p.createdByName}</td>
                    <td className={`${TD} whitespace-nowrap text-[#5B6660]`}>{fmtDateTime(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list && !shown.length && (
              <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">
                {list.length || q
                  ? "Không có phiếu nào khớp."
                  : coQuyen
                    ? "Chưa có phiếu xuất nào. Bấm Lập phiếu mới rồi chọn SO, mã và định mức tự điền từ file VTM."
                    : "Chưa có phiếu xuất nào."}
              </p>
            )}
            {!list && !error && <Spin />}
          </div>
        </div>
      </section>

      {openId && openLoai === "SO" && <PhieuDrawer id={openId} coQuyen={coQuyen} onClose={() => setOpenId(null)} onChanged={reload} />}
      {openId && openLoai === "YC" && <YeuCauDrawer id={openId} coQuyenDuyet={coQuyenDuyet} toi={toi} onClose={() => setOpenId(null)} onChanged={reload} />}
      {taoYc && (
        <TaoYeuCauModal
          onClose={() => setTaoYc(false)}
          onDone={(ps) => {
            setTaoYc(false);
            setMsg(baoDaGui(ps));
            reload();
          }}
        />
      )}
      {tao && (
        <TaoPhieuModal
          onClose={() => setTao(false)}
          onCreated={(id) => {
            setTao(false);
            reload();
            setOpenLoai("SO");
            setOpenId(id);
          }}
        />
      )}
      {soFile && (
        <TaiSoModal
          file={soFile}
          onClose={() => setSoFile(null)}
          onDone={(m) => {
            setSoFile(null);
            setMsg(m);
          }}
        />
      )}
      <style>{`@keyframes khoDrawer{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}`}</style>
    </div>
  );
}

// ───────────────────────── Chi tiết 1 phiếu (khung trượt bên phải) ─────────────────────────
type DongSua = { ma: string; ten: string; dvt: string; dinhMuc: string };

function PhieuDrawer({ id, coQuyen, onClose, onChanged }: { id: string; coQuyen: boolean; onClose: () => void; onChanged: () => void }) {
  const [p, setP] = useState<PhieuChiTiet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dong, setDong] = useState<DongSua[]>([]);
  const [ghiChu, setGhiChu] = useState("");
  const [dirty, setDirty] = useState(false);
  const [maMoi, setMaMoi] = useState("");
  const [dmMoi, setDmMoi] = useState("");
  const [loiMoi, setLoiMoi] = useState<string | null>(null);

  const nhan = useCallback((d: PhieuChiTiet) => {
    setP(d);
    setDong(d.dong.map((x) => ({ ma: x.ma, ten: x.ten, dvt: x.dvt, dinhMuc: String(x.dinhMuc).replace(".", ",") })));
    setGhiChu(d.ghiChu);
    setDirty(false);
  }, []);
  useEffect(() => {
    fetchPhieuChiTiet(id)
      .then(nhan)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được phiếu"));
  }, [id, nhan]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sua = coQuyen && p?.trangThai === "NHAP";
  const loiDong = dong.find((d) => !(soOf(d.dinhMuc) > 0));
  const dongGui = () => dong.map((d) => ({ ma: d.ma, dinhMuc: soOf(d.dinhMuc) }));

  async function run(key: string, fn: () => Promise<string | void>) {
    setBusy(key);
    setError(null);
    setMsg(null);
    try {
      const m = await fn();
      if (m) setMsg(m);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(null);
    }
  }
  const luu = () =>
    run("luu", async () => {
      nhan(await suaPhieuXuat(id, { dong: dongGui(), ghiChu }));
      onChanged();
      return "Đã lưu phiếu nháp.";
    });
  const duyet = () => {
    if (!p || !confirm(`Duyệt phiếu ${p.maPhieu} (SO ${p.so}, ${dong.length} mã)?\nSau khi duyệt không sửa được nữa, kho xuất theo phiếu này trên điện thoại.`)) return;
    run("duyet", async () => {
      if (dirty) await suaPhieuXuat(id, { dong: dongGui(), ghiChu });
      const d = await duyetPhieuXuat(id);
      nhan(d);
      onChanged();
      return `Đã duyệt phiếu ${d.maPhieu}. Người có quyền Xuất kho được báo trên điện thoại.`;
    });
  };
  const dongPhieu = () => {
    if (!p || !confirm(`Đóng phiếu ${p.maPhieu}? Kho sẽ không xuất theo phiếu này được nữa.`)) return;
    run("dong", async () => {
      const d = await dongPhieuXuat(id);
      nhan(d);
      onChanged();
      return `Đã đóng phiếu ${d.maPhieu}.`;
    });
  };
  const xoa = () => {
    if (!p || !confirm(`Xoá phiếu nháp ${p.maPhieu}?`)) return;
    run("xoa", async () => {
      await xoaPhieuXuat(id);
      onChanged();
      onClose();
    });
  };
  const themMa = () => {
    const ma = soChuan(maMoi);
    const dm = soOf(dmMoi);
    if (!MA_SAP_RE.test(ma)) return setLoiMoi("Mã SAP gồm 10 ký tự, ví dụ P12ST1CK30.");
    if (dong.some((d) => d.ma === ma)) return setLoiMoi(`Mã ${ma} đã có trong phiếu.`);
    if (!(dm > 0)) return setLoiMoi("Nhập định mức lớn hơn 0.");
    setDong((x) => [...x, { ma, ten: "", dvt: "", dinhMuc: dmMoi.trim() }]);
    setDirty(true);
    setMaMoi("");
    setDmMoi("");
    setLoiMoi(null);
  };
  const dongGoc = (ma: string) => p?.dong.find((d) => d.ma === ma);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Phiếu xuất ${p?.maPhieu || ""}`}>
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-black/35" />
      <div className="relative flex h-full w-full max-w-[900px] flex-col bg-[#F3F5F4] shadow-2xl motion-safe:animate-[khoDrawer_200ms_ease-out]">
        <div className="flex items-start justify-between gap-3 border-b border-[#D5DBD6] bg-white px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={`${CODE} text-[26px] font-bold leading-tight text-black`}>{p?.maPhieu || "…"}</span>
              {p && <PhieuPill tt={p.trangThai} />}
            </div>
            {p && (
              <div className="mt-0.5 text-[14px] text-[#5B6660]">
                SO <b className="text-[#1B2620]">{p.so}</b>
                {p.project ? `, ${p.project}` : ""}
                {p.mauGiay ? `, ${p.mauGiay}` : ""}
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
              <section className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-2xl border border-[#E3E8E5] bg-white p-4 text-[14px] sm:grid-cols-4">
                <Info k="Số đôi" v={p.soDoi != null ? fmtQty(p.soDoi) : "Không có"} />
                <Info k="ETD" v={p.etd ? fmtDate(p.etd) : "Không có"} />
                <Info k="Lập phiếu" v={`${p.createdByName}, ${fmtDateTime(p.createdAt)}`} wide />
                <Info k="Duyệt" v={p.duyetAt ? `${p.duyetByName}, ${fmtDateTime(p.duyetAt)}` : "Chưa duyệt"} wide />
                {p.dongAt && <Info k="Đóng phiếu" v={`${p.dongByName}, ${fmtDateTime(p.dongAt)}`} wide />}
                {!sua && p.ghiChu && <Info k="Ghi chú" v={p.ghiChu} wide />}
              </section>

              <section className="rounded-2xl border border-[#E3E8E5] bg-white">
                <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-2 pt-3.5">
                  <h3 className="text-[16px] font-bold">Mã cần xuất ({dong.length})</h3>
                  <span className="text-[13px] text-[#5B6660]">
                    {sua ? "Sửa định mức, bỏ hoặc thêm mã rồi bấm Lưu. Duyệt xong thì không sửa được." : `${p.soMaDu}/${p.soMa} mã đã xuất đủ định mức`}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-[#F6F8F7]">
                      <tr>
                        <th className={`${TH} pl-4`}>Mã SAP</th>
                        <th className={TH}>Vật tư</th>
                        <th className={`${TH} text-right`}>Định mức</th>
                        <th className={`${TH} text-right`}>Đã xuất</th>
                        <th className={`${TH} text-right`}>Còn lại</th>
                        <th className={TH}>Đang ở kệ</th>
                        {sua && <th className="w-12" />}
                      </tr>
                    </thead>
                    <tbody>
                      {dong.map((d, i) => {
                        const g = dongGoc(d.ma);
                        const daXuat = g?.daXuat || 0;
                        const dm = soOf(d.dinhMuc);
                        const con = Math.max(0, Math.round((dm - daXuat) * 1000) / 1000);
                        const dvt = d.dvt || g?.dvt || "";
                        return (
                          <tr key={d.ma} className="border-t border-[#EEF1EF] align-top">
                            <td className={`${TD} whitespace-nowrap pl-4`}>
                              <span className={`${CODE} text-[17px] font-bold text-black`}>{d.ma}</span>
                            </td>
                            <td className={`${TD} min-w-[180px] max-w-[260px]`}>
                              {d.ten || g?.ten ? <span className="line-clamp-2">{d.ten || g?.ten}</span> : <span className="text-[#8A948F]">Tên lấy khi lưu</span>}
                            </td>
                            <td className={`${TD} whitespace-nowrap text-right`}>
                              {sua ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <input
                                    value={d.dinhMuc}
                                    onChange={(e) => {
                                      const v = e.target.value;
                                      setDong((x) => x.map((y, j) => (j === i ? { ...y, dinhMuc: v } : y)));
                                      setDirty(true);
                                    }}
                                    inputMode="decimal"
                                    aria-label={`Định mức ${d.ma}`}
                                    className={`${CODE} h-9 w-24 rounded-lg border px-2 text-right text-[17px] font-bold focus:outline-none ${
                                      dm > 0 ? "border-[#D5DDD8] focus:border-[#0B6B3A]" : "border-[#E8A27A] bg-[#FFF5EC]"
                                    }`}
                                  />
                                  <span className="w-8 text-left text-[12.5px] text-[#5B6660]">{dvt}</span>
                                </span>
                              ) : (
                                <span className="tabular-nums">
                                  <b>{fmtQty(dm)}</b> <span className="text-[12.5px] text-[#5B6660]">{dvt}</span>
                                </span>
                              )}
                            </td>
                            <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{daXuat > 0 ? fmtQty(daXuat) : <span className="text-[#8A948F]">0</span>}</td>
                            <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                              {dm > 0 && con <= 0 ? <span className="font-semibold text-[#0E7A43]">Đủ</span> : <b>{fmtQty(con)}</b>}
                              {daXuat > dm && dm > 0 && <div className="text-[12px] font-semibold text-[#B45309]">Vượt {fmtQty(Math.round((daXuat - dm) * 1000) / 1000)}</div>}
                            </td>
                            <td className={`${TD} min-w-[160px]`}>
                              {g?.ke?.length ? (
                                <span className="flex flex-wrap gap-1">
                                  {g.ke.map((k) => (
                                    <span key={k.viTri} className="whitespace-nowrap rounded-md bg-[#F1F4F2] px-1.5 py-0.5 text-[12.5px]" title={`${k.soTem} tem, ${fmtQty(k.ton)} ${dvt}`}>
                                      {k.viTri} <span className="text-[#5B6660]">({fmtQty(k.ton)})</span>
                                    </span>
                                  ))}
                                </span>
                              ) : (
                                <span className="text-[12.5px] text-[#8A948F]">{g ? "Không còn tồn" : ""}</span>
                              )}
                            </td>
                            {sua && (
                              <td className="pr-2 pt-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDong((x) => x.filter((_, j) => j !== i));
                                    setDirty(true);
                                  }}
                                  aria-label={`Bỏ mã ${d.ma} khỏi phiếu`}
                                  title="Bỏ mã này"
                                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9A3412] hover:bg-[#FFF5EC]"
                                >
                                  <IconX size={17} />
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!dong.length && (
                    <p className="border-t border-[#EEF1EF] px-5 py-6 text-center text-[14px] text-[#5B6660]">
                      {sua ? "Phiếu chưa có mã nào (SO gõ tay hoặc SO không có định mức). Thêm mã ở dòng dưới." : "Phiếu không có mã nào."}
                    </p>
                  )}
                </div>
                {sua && (
                  <div className="border-t border-[#EEF1EF] px-4 py-3">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        themMa();
                      }}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <span className="text-[14px] font-semibold text-[#3F4A44]">Thêm mã</span>
                      <input
                        value={maMoi}
                        onChange={(e) => setMaMoi(e.target.value.toUpperCase())}
                        placeholder="Mã SAP, VD P12ST1CK30"
                        aria-label="Mã SAP thêm vào phiếu"
                        className={`${O_GOC} w-[220px] uppercase placeholder:normal-case`}
                      />
                      <input value={dmMoi} onChange={(e) => setDmMoi(e.target.value)} inputMode="decimal" placeholder="Định mức" aria-label="Định mức của mã thêm" className={`${O_GOC} w-[120px]`} />
                      <button type="submit" className={`${BTN_LINE} min-h-10 px-4`}>
                        Thêm vào phiếu
                      </button>
                    </form>
                    {loiMoi && <p className="mt-1.5 text-[13px] font-semibold text-[#C2410C]">{loiMoi}</p>}
                  </div>
                )}
              </section>

              {sua && (
                <label className="block rounded-2xl border border-[#E3E8E5] bg-white p-4">
                  <span className="text-[14px] font-semibold text-[#3F4A44]">Ghi chú</span>
                  <input
                    value={ghiChu}
                    onChange={(e) => {
                      setGhiChu(e.target.value.slice(0, 300));
                      setDirty(true);
                    }}
                    placeholder="Ví dụ: xuất trước cho chuyền 3"
                    className={`${O_NHAP} mt-1.5`}
                  />
                </label>
              )}

              {p.ngoaiPhieu.length > 0 && (
                <section className="rounded-2xl border border-[#F3C9A8] bg-[#FFF8F1] p-4">
                  <h3 className="flex items-center gap-2 text-[15px] font-bold text-[#9A3412]">
                    <IconAlertTriangle size={18} /> Mã không thuộc phiếu nhưng đã xuất theo phiếu này
                  </h3>
                  <ul className="mt-2 space-y-1 text-[14px]">
                    {p.ngoaiPhieu.map((n) => (
                      <li key={n.ma}>
                        <b className={`${CODE} text-[16px]`}>{n.ma}</b> {n.ten && <span className="text-[#5B6660]">{n.ten}</span>}: đã xuất{" "}
                        <b>
                          {fmtQty(n.daXuat)} {n.dvt}
                        </b>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="rounded-2xl border border-[#E3E8E5] bg-white">
                <h3 className="px-4 pb-2 pt-3.5 text-[16px] font-bold">Các lần xuất theo phiếu ({p.lichSu.length})</h3>
                {p.lichSu.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-[#F6F8F7]">
                        <tr>
                          {["Thời gian", "Mã SAP", "Mã tem", "Số lượng", "Nơi nhận", "Người xuất", "Cảnh báo"].map((h, i) => (
                            <th key={h} className={`${TH} ${i === 0 ? "pl-4" : ""} ${i === 3 ? "text-right" : ""}`}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {p.lichSu.map((g) => (
                          <tr key={g.id} className="border-t border-[#EEF1EF]">
                            <td className={`${TD} whitespace-nowrap pl-4 text-[#5B6660]`}>{fmtDateTime(g.createdAt)}</td>
                            <td className={`${TD} whitespace-nowrap font-semibold`}>{g.labelCode}</td>
                            <td className={`${TD} whitespace-nowrap text-[#5B6660]`}>{g.temId}</td>
                            <td className={`${TD} whitespace-nowrap text-right font-semibold text-[#C2410C]`}>
                              −{fmtQty(g.soLuong)} <span className="text-[12.5px] font-normal text-[#5B6660]">{g.dvt}</span>
                            </td>
                            <td className={`${TD} whitespace-nowrap`}>{g.noiNhan}</td>
                            <td className={`${TD} whitespace-nowrap`}>{g.empName}</td>
                            <td className={`${TD} text-[13px] font-semibold text-[#B45309]`}>{g.canhBao}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="border-t border-[#EEF1EF] px-5 py-6 text-center text-[14px] text-[#5B6660]">
                    {p.trangThai === "NHAP" ? "Phiếu chưa duyệt nên kho chưa xuất được." : "Kho chưa xuất lần nào theo phiếu này."}
                  </p>
                )}
              </section>
            </>
          )}
        </div>

        {p && coQuyen && p.trangThai !== "DA_DONG" && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#D5DBD6] bg-white px-5 py-3">
            {sua ? (
              <>
                {loiDong && <span className="mr-auto text-[13px] font-semibold text-[#C2410C]">Định mức của {loiDong.ma} phải lớn hơn 0</span>}
                <button type="button" onClick={xoa} disabled={!!busy} className={`${BTN_LINE} mr-auto border-[#F3C9A8] text-[#9A3412] hover:bg-[#FFF5EC]`}>
                  {busy === "xoa" && <IconLoader2 size={18} className="animate-spin" />} Xoá phiếu nháp
                </button>
                <button type="button" onClick={luu} disabled={!dirty || !!loiDong || !!busy} className={BTN_LINE}>
                  {busy === "luu" && <IconLoader2 size={18} className="animate-spin" />} Lưu thay đổi
                </button>
                <button type="button" onClick={duyet} disabled={!dong.length || !!loiDong || !!busy} className={BTN_MAIN}>
                  {busy === "duyet" && <IconLoader2 size={18} className="animate-spin" />} Duyệt phiếu
                </button>
              </>
            ) : (
              <>
                <span className="mr-auto text-[13px] text-[#5B6660]">
                  {p.trangThai === "DA_XUAT_DU" ? "Mọi mã đã xuất đủ, phiếu tự dừng nhận xuất." : "Kho đang xuất theo phiếu này trên điện thoại."}
                </span>
                <button type="button" onClick={dongPhieu} disabled={!!busy} className={BTN_LINE}>
                  {busy === "dong" && <IconLoader2 size={18} className="animate-spin" />} Đóng phiếu
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// File gốc (6/11/2026): tên file + nút Tải về (máy chủ chỉ trả file cho người được mở). phu: ghi thêm sau tên (sheet).
export function FileGocInfo({ ds, phu = "" }: { ds: FileGoc[]; phu?: string }) {
  const [dang, setDang] = useState("");
  const [loi, setLoi] = useState<string | null>(null);
  if (!ds.length) return null;
  return (
    <div className="col-span-2 min-w-0">
      <div className="text-[12.5px] text-[#5B6660]">File gốc</div>
      {ds.map((f) => (
        <div key={f.id} className="flex flex-wrap items-center gap-x-1.5 font-semibold text-[#1B2620]">
          <span className="min-w-0 break-all">
            {f.ten}
            {ds.length > 1 && f.maPhieu ? ` (${f.maPhieu})` : ""}
            {phu}
          </span>
          <button
            type="button"
            disabled={!!dang}
            onClick={async () => {
              setDang(f.id);
              setLoi(null);
              try {
                await taiFileGoc(f);
              } catch (e) {
                setLoi(e instanceof Error ? e.message : "Không tải được file");
              } finally {
                setDang("");
              }
            }}
            className="-my-1 min-h-8 rounded-lg px-2 text-[13.5px] font-semibold text-[#0B6B3A] hover:bg-[#EEF7F1] disabled:opacity-60"
          >
            {dang === f.id ? "Đang tải…" : "Tải về"}
          </button>
        </div>
      ))}
      {loi && <div className="text-[13px] font-semibold text-[#B42318]">{loi}</div>}
    </div>
  );
}
export function Info({ k, v, wide }: { k: string; v: string; wide?: boolean }) {
  return (
    <div className={`min-w-0 ${wide ? "col-span-2" : ""}`}>
      <div className="text-[12.5px] text-[#5B6660]">{k}</div>
      <div className="font-semibold text-[#1B2620]">{v}</div>
    </div>
  );
}

// ───────────────────────── Lập phiếu mới: chọn SO → xem mã + định mức → lập phiếu nháp ─────────────────────────
// rong: 1320px; full: gần hết màn hình (bảng nhiều cột như File nhập).
// dauTrang (18/11/2026): nút / chữ đặt ngay sau tiêu đề (VD "Nhờ AI ghép" ở hộp xem lại chứng từ).
export function Modal({
  label,
  onClose,
  children,
  wide,
  rong,
  full,
  dauTrang,
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
  rong?: boolean;
  full?: boolean;
  dauTrang?: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={label}>
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-black/40" />
      <div className={`relative flex max-h-full w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ${full ? "h-full max-w-[1720px]" : rong ? "max-w-[1320px]" : wide ? "max-w-[1040px]" : "max-w-[520px]"}`}>
        <div className="flex items-center justify-between gap-3 border-b border-[#E3E8E5] px-5 py-3.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            <h3 className="text-[19px] font-bold">{label}</h3>
            {dauTrang}
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-[#F4F6F4]">
            <IconX size={19} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function TaoPhieuModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [ds, setDs] = useState<SoRow[] | null>(null);
  const [chon, setChon] = useState<{ so: string; tay: boolean } | null>(null);
  const [ct, setCt] = useState<(SoRow & { vatTu: SoVatTu[] }) | null>(null);
  const [ghiChu, setGhiChu] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(
      () =>
        fetchSo(q.trim())
          .then(setDs)
          .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách SO")),
      q ? 250 : 0
    );
    return () => clearTimeout(t);
  }, [q]);
  const pick = (so: string, tay: boolean) => {
    setChon({ so, tay });
    setCt(null);
    setError(null);
    if (!tay)
      fetchSoChiTiet(so)
        .then(setCt)
        .catch((e) => setError(e instanceof Error ? e.message : "Không tải được SO"));
  };
  const go = soChuan(q);
  const goTay = SO_RE.test(go) && !!ds && !ds.some((s) => s.so === go);
  const coDm = (ct?.vatTu || []).filter((v) => v.dinhMuc > 0);

  async function lap() {
    if (!chon || busy) return;
    setBusy(true);
    setError(null);
    try {
      const p = await taoPhieuXuat(chon.so, ghiChu.trim());
      onCreated(p.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lập được phiếu");
      setBusy(false);
    }
  }

  return (
    <Modal label="Lập phiếu xuất" onClose={onClose} wide>
      <div className="grid min-h-0 flex-1 lg:grid-cols-[380px_1fr]">
        <div className="flex min-h-0 flex-col border-b border-[#E3E8E5] lg:border-b-0 lg:border-r">
          <div className="p-4 pb-3">
            <span className="mb-1.5 block text-[14px] font-semibold text-[#3F4A44]">Chọn SO</span>
            <SearchBox value={q} onChange={setQ} placeholder="Gõ SO, project hoặc màu giày" className="w-full" />
          </div>
          <ul className="max-h-[52vh] min-h-[160px] flex-1 overflow-y-auto border-t border-[#EEF1EF] lg:max-h-none">
            {goTay && (
              <li>
                <button
                  type="button"
                  onClick={() => pick(go, true)}
                  className={`block w-full border-b border-[#EEF1EF] px-4 py-3 text-left hover:bg-[#F8FAF9] ${chon?.so === go ? "bg-[#EEF7F1]" : ""}`}
                >
                  <span className="block text-[15px] font-semibold">Dùng SO “{go}” gõ tay</span>
                  <span className="block text-[13px] text-[#5B6660]">Chưa có trong file VTM, phiếu trống, thêm mã bằng tay</span>
                </button>
              </li>
            )}
            {(ds || []).map((s) => (
              <li key={s.so}>
                <button
                  type="button"
                  onClick={() => pick(s.so, false)}
                  aria-pressed={chon?.so === s.so}
                  className={`block w-full border-b border-[#EEF1EF] px-4 py-2.5 text-left hover:bg-[#F8FAF9] ${chon?.so === s.so ? "bg-[#EEF7F1] shadow-[inset_3px_0_0_#0B6B3A]" : ""}`}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`${CODE} text-[18px] font-bold text-black`}>{s.so}</span>
                    <span className="shrink-0 text-[12.5px] text-[#5B6660]">{s.nguon === "TAY" ? "gõ tay" : `${s.soMa} mã`}</span>
                  </span>
                  <span className="block truncate text-[13.5px]">{[s.project, s.mauGiay].filter(Boolean).join(", ") || <span className="text-[#8A948F]">Không có project</span>}</span>
                  {(s.soDoi != null || s.etd) && (
                    <span className="block text-[12.5px] text-[#5B6660]">
                      {[s.soDoi != null ? `${fmtQty(s.soDoi)} đôi` : "", s.etd ? `ETD ${fmtDate(s.etd)}` : ""].filter(Boolean).join(", ")}
                    </span>
                  )}
                </button>
              </li>
            ))}
            {ds && !ds.length && !goTay && (
              <li className="px-4 py-6 text-center text-[14px] text-[#5B6660]">{q ? "Không có SO nào khớp." : "Chưa có SO nào. Bấm Tải file SO (VTM) ở tab Phiếu xuất trước."}</li>
            )}
            {!ds && (
              <li>
                <Spin />
              </li>
            )}
          </ul>
        </div>

        <div className="flex min-h-0 flex-col">
          {!chon ? (
            <div className="flex flex-1 items-center justify-center p-8 text-center text-[14px] text-[#5B6660]">
              Chọn 1 SO bên trái để xem các mã và định mức sẽ đưa vào phiếu.
            </div>
          ) : (
            <>
              <div className="border-b border-[#EEF1EF] px-5 py-3.5">
                <div className={`${CODE} text-[22px] font-bold text-black`}>SO {chon.so}</div>
                {ct && (
                  <div className="text-[13.5px] text-[#5B6660]">
                    {[ct.project, ct.mauGiay, ct.soDoi != null ? `${fmtQty(ct.soDoi)} đôi` : "", ct.etd ? `ETD ${fmtDate(ct.etd)}` : ""].filter(Boolean).join(", ")}
                  </div>
                )}
              </div>
              <div className="min-h-[160px] flex-1 overflow-y-auto">
                {chon.tay || (ct && !coDm.length) ? (
                  <p className="p-6 text-center text-[14px] text-[#5B6660]">
                    {chon.tay ? "SO gõ tay chưa có mã nào." : "SO này không có mã nào có định mức trong file."} Lập phiếu nháp rồi thêm mã và định mức bằng tay trước khi duyệt.
                  </p>
                ) : !ct ? (
                  !error && <Spin />
                ) : (
                  <table className="w-full">
                    <thead className="sticky top-0 bg-[#F6F8F7]">
                      <tr>
                        <th className={`${TH} pl-5`}>Mã SAP</th>
                        <th className={TH}>Vật tư</th>
                        <th className={TH}>Chi tiết</th>
                        <th className={`${TH} pr-5 text-right`}>Định mức</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ct.vatTu.map((v) => (
                        <tr key={v.ma} className={`border-t border-[#EEF1EF] ${v.dinhMuc > 0 ? "" : "opacity-50"}`}>
                          <td className={`${TD} whitespace-nowrap pl-5 font-semibold`}>{v.ma}</td>
                          <td className={`${TD} max-w-[260px] truncate`}>{v.ten}</td>
                          <td className={`${TD} max-w-[180px] truncate text-[13px] text-[#5B6660]`}>{v.chiTiet}</td>
                          <td className={`${TD} whitespace-nowrap pr-5 text-right tabular-nums`}>
                            {v.dinhMuc > 0 ? (
                              <>
                                <b>{fmtQty(v.dinhMuc)}</b> <span className="text-[12.5px] text-[#5B6660]">{v.dvt}</span>
                              </>
                            ) : (
                              <span className="text-[12.5px]">Không có, bỏ qua</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="space-y-3 border-t border-[#E3E8E5] px-5 py-3.5">
                {error && <Bao loi>{error}</Bao>}
                <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value.slice(0, 300))} placeholder="Ghi chú (không bắt buộc)" aria-label="Ghi chú phiếu" className={O_NHAP} />
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span className="mr-auto text-[13px] text-[#5B6660]">
                    {ct && coDm.length ? `${coDm.length} mã có định mức sẽ vào phiếu nháp, sửa được trước khi duyệt.` : "Phiếu lập ra ở trạng thái nháp."}
                  </span>
                  <button type="button" onClick={onClose} className={BTN_LINE}>
                    Huỷ
                  </button>
                  <button type="button" onClick={lap} disabled={busy || (!chon.tay && !ct)} className={BTN_MAIN}>
                    {busy && <IconLoader2 size={18} className="animate-spin" />} Lập phiếu nháp
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ───────────────────────── Tải file SO (VTM / Spec sheet) ─────────────────────────
function TaiSoModal({ file, onClose, onDone }: { file: File; onClose: () => void; onDone: (msg: string) => void }) {
  const [parsed, setParsed] = useState<SoParsed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    parseSoFile(file)
      .then(setParsed)
      .catch((e) => setError(e instanceof Error ? e.message : "Không đọc được file"));
  }, [file]);

  async function tai() {
    if (!parsed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await taiFileSo(parsed.fileName, parsed.rows);
      onDone(
        `Đã lưu ${r.soSo.toLocaleString("vi-VN")} SO từ file ${parsed.fileName}: ${r.soMoi.toLocaleString("vi-VN")} SO mới, ${(r.soSo - r.soMoi).toLocaleString("vi-VN")} SO cập nhật lại mã và định mức. SO cũ không có trong file giữ nguyên.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải lên được");
      setBusy(false);
    }
  }

  const s = parsed?.stats;
  return (
    <Modal label="Tải file SO" onClose={onClose}>
      <div className="space-y-3 px-5 py-4 text-[14px]">
        <p className="break-all font-semibold">{file.name}</p>
        {!parsed && !error && (
          <p className="flex items-center gap-2 text-[#5B6660]">
            <IconLoader2 size={18} className="animate-spin" /> Đang đọc file
          </p>
        )}
        {s && (
          <ul className="list-disc space-y-1 pl-5 text-[#3F4A44] marker:text-[#9AA59E]">
            <li>
              <b>{s.so.toLocaleString("vi-VN")} SO</b>, {s.ma.toLocaleString("vi-VN")} mã SAP ({s.hopLe.toLocaleString("vi-VN")} dòng SO × chi tiết × mã).
            </li>
            {s.boQua > 0 && <li>Bỏ qua {s.boQua.toLocaleString("vi-VN")} dòng không có mã SAP 10 ký tự (gia công, NEW SAP, trống).</li>}
            <li>SO đã có thì cập nhật lại mã và định mức theo file; SO không có trong file giữ nguyên.</li>
          </ul>
        )}
        {error && <Bao loi>{error}</Bao>}
      </div>
      <div className="flex justify-end gap-2 border-t border-[#E3E8E5] px-5 py-3.5">
        <button type="button" onClick={onClose} className={BTN_LINE}>
          Huỷ
        </button>
        <button type="button" onClick={tai} disabled={!parsed || busy} className={BTN_MAIN}>
          {busy && <IconLoader2 size={18} className="animate-spin" />} Tải lên
        </button>
      </div>
    </Modal>
  );
}
