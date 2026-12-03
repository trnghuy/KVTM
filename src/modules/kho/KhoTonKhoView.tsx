"use client";

import { useCallback, useEffect, useState } from "react";
import { IconClock, IconCube, IconLoader2, IconPackageOff, IconPrinter, IconRefresh, IconTag, IconX } from "@tabler/icons-react";
import {
  LOAI_LABEL,
  Tem,
  TemDetail,
  TemLoc,
  TemStats,
  TemStatus,
  ViTri,
  X_NHAN_TU_TEM_CU,
  X_THAY_BANG_TEM,
  daThay,
  fetchTem,
  fetchTems,
  fetchViTri,
  fmtDateTime,
  fmtQty,
  soLuot,
  mauHien,
  nccText,
  tenNgan,
  viTriText,
} from "./khoApi";
import { CODE } from "./khoFonts";
import { ChiTietDong, conLai, dongTheoDoi, dongVatTu } from "./khoTemChiTiet";
import { Qty, TemReplica } from "./KhoUi";
import { BTN_LINE, CARD, FilterSelect, RowMenu, SearchBox, StatCard, StatusPill, TD, TH } from "./KhoWebUi";
import { labelDateText, loadPrintSettings, printLabels } from "./temLabel";
import { InLaiMotTem } from "./KhoDoiNgayTem";

const PANEL = "rounded-2xl bg-white ring-1 ring-[#D5DBD6]";
const TONE_DD = { warn: "font-semibold text-[#B45309]", muted: "font-normal text-[#8A948F]" };

function DongPanel({ rows, top }: { rows: ChiTietDong[]; top?: React.ReactNode }) {
  return (
    <dl className={`${PANEL} overflow-hidden`}>
      {top}
      {rows.map((r, i) => (
        <div key={r.k} className={`flex justify-between gap-4 px-4 py-2.5 text-[14px] ${i || top ? "border-t border-[#E3E8E4]" : ""}`}>
          <dt className="shrink-0 text-[#5F6B64]">{r.k}</dt>
          <dd className={`min-w-0 break-words text-right ${r.tone ? TONE_DD[r.tone] : "font-semibold"}`}>{r.v}</dd>
        </div>
      ))}
    </dl>
  );
}

// Pill riêng cho tem mới chờ nhận tồn từ tem cũ / tem cũ đã thay (21/11/2026) — cùng kiểu StatusPill.
function PillPhu({ text, fg, bg }: { text: string; fg: string; bg: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[12.5px] font-medium" style={{ background: bg, color: fg }}>
      <span className="h-2 w-2 rounded-[2px]" style={{ background: fg }} />
      {text}
    </span>
  );
}
const LAN_TEM_CU = "Tồn đầu kỳ";
const so = (n: number | undefined) => (n === undefined ? "…" : n.toLocaleString("vi-VN"));

// Tab "Tồn kho": tồn theo từng tem (nhập cộng, xuất trừ), lọc theo trạng thái / vị trí / từ khoá.
// 21/11/2026 (tem mới thay tem tồn đầu kỳ): tem dán dữ liệu chưa nhập hiện "Chờ nhận … từ tem cũ" (không cộng tồn), tem cũ đã
// chuyển hết sang tem mới hiện "Đã thay"; tìm ra đúng 1 mã thì hiện 1 số tổng tồn của mã.
// initStatus: lọc sẵn theo trạng thái khi mở từ chuông (VD tem chờ nhập).
// doiNgay (31/10/2026): quyền Nhập kho / quản trị — "In lại tem này" cho sửa ngày in trên tem trước khi in.
export default function KhoTonKhoView({ initStatus, doiNgay = false }: { initStatus?: TemStatus; doiNgay?: boolean }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<TemLoc | "">(initStatus || "");
  const [viTri, setViTri] = useState("");
  const [viTriList, setViTriList] = useState<ViTri[]>([]);
  const [data, setData] = useState<{ list: Tem[]; stats: TemStats } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [inLai, setInLai] = useState<Tem | null>(null);

  const load = useCallback(async (params: { q: string; status: string; viTri: string }) => {
    setLoading(true);
    try {
      const r = await fetchTems({ ...params, limit: 1000 });
      setData({ list: r.data, stats: r.stats });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được danh sách tem");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load({ q, status, viTri }), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, status, viTri, load]);
  useEffect(() => {
    fetchViTri()
      .then(setViTriList)
      .catch(() => setViTriList([]));
  }, []);

  const s = data?.stats;
  const pick = (k: TemLoc) => setStatus(status === k ? "" : k);
  // Tìm ra đúng 1 mã → 1 số tổng tồn của mã (tem cũ + tem mới đã nhận; số chờ nhận không cộng).
  const motMa = data && data.list.length && data.list.length < 1000 && data.list.every((t) => t.labelCode === data.list[0].labelCode) ? data.list : null;
  const tongMa = motMa
    ? (() => {
        const dvs = [...new Set(motMa.filter((t) => t.ton > 0).map((t) => t.dvt))];
        const trong = motMa.filter((t) => t.nhapTotal > 0 && t.ton > 0).length;
        const cho = motMa.filter((t) => t.choNhan).length;
        return { ma: motMa[0].labelCode, ton: motMa.reduce((a, t) => a + t.ton, 0), dvt: dvs.join(" + ") || motMa[0].dvt, trong, cho };
      })()
    : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {/* 28/11/2026: ô đếm theo MÃ SAP (1 mã tính 1, dù nhiều cây / nhiều tem), khớp vòng tròn mã ở Báo cáo Tổng quan.
            Tổng mã = Mã còn tồn + Mã chưa nhập kho + Mã đã xuất hết. Bấm ô để xem tem của các mã đó; danh sách vẫn theo tem. */}
        <StatCard
          icon={IconTag}
          label="Tổng mã"
          value={s?.maTong}
          tint="#E9F3EE"
          active={status === "MA_TONG"}
          onClick={() => pick("MA_TONG")}
          sub="còn tồn + chưa nhập + đã xuất hết"
        />
        <StatCard
          icon={IconCube}
          label="Mã còn tồn"
          value={s?.maTrongKho}
          color="#0B6B3A"
          tint="#E2F2E8"
          active={status === "MA_TON"}
          onClick={() => pick("MA_TON")}
          sub="có tem đã nhập kho, còn hàng"
        />
        <StatCard
          icon={IconClock}
          label="Mã chưa nhập kho"
          value={s?.maChuaNhap}
          color="#C2410C"
          tint="#FDEBDD"
          active={status === "MA_CHUA"}
          onClick={() => pick("MA_CHUA")}
          sub="chỉ có tem in rồi, chưa quét nhập"
        />
        <StatCard
          icon={IconPackageOff}
          label="Mã đã xuất hết"
          value={s?.maHet}
          color="#5B6660"
          tint="#EEF1EF"
          active={status === "MA_HET"}
          onClick={() => pick("MA_HET")}
          sub={s ? (s.maHet ? "xuất hết hàng từ 28.11.2026" : "chưa có mã nào xuất hết") : undefined}
        />
      </div>

      <section className={`${CARD} p-4 sm:p-5`}>
        <div className="flex flex-wrap gap-3">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm mã trên tem, mã tem, vật tư, PO, nhà cung cấp" className="min-w-[240px] flex-1" />
          <FilterSelect
            value={viTri}
            onChange={setViTri}
            label="Vị trí kho"
            allLabel="Mọi vị trí"
            options={viTriList.map((v) => ({ value: v.viTri, label: v.viTri }))}
            className="w-full sm:w-[180px]"
          />
          <button type="button" onClick={() => load({ q, status, viTri })} className={`${BTN_LINE} min-h-10 px-3`} aria-label="Tải lại">
            {loading ? <IconLoader2 size={18} className="animate-spin" /> : <IconRefresh size={18} />}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              ["", `Mọi tem trên hệ thống · ${so(s?.banGhi)}`, "#1B2620", "#EEF3F0"],
              // Lọc theo tem (28/11/2026: ô đếm phía trên đã đổi sang số mã) — thủ kho vẫn xem đủ tem chờ quét / tem đã về 0.
              ["THAT", `Tem thật ở kho · ${so(s?.total)}`, "#0B6B3A", "#E2F2E8"],
              ["CHUA_NHAP", `Tem chờ quét nhập kho · ${so(s?.chuaNhap)}`, "#C2410C", "#FDEBDD"],
              ["HET", `Tem đã về 0 · ${so(s?.het)}`, "#5B6660", "#EEF1EF"],
              ["CHO_NHAN", `Tem mới chờ nhận tồn từ tem cũ · ${so(s?.choNhan)}`, "#2F5DB0", "#EEF4FF"],
              ["CU_CHO", `Tem cũ chờ chuyển tồn · ${so(s?.cuCho)}`, "#7A5B12", "#FBF3DF"],
              ["DA_THAY", `Tem cũ đã thay · ${so(s?.daThay)}`, "#5B6660", "#EEF1EF"],
            ] as const
          ).map(([k, ten, fg, bg]) => (
            <button
              key={k || "ALL"}
              type="button"
              aria-pressed={status === k}
              onClick={() => (k ? pick(k) : setStatus(""))}
              className="rounded-full border px-3 py-1.5 text-[13px] font-semibold"
              style={status === k ? { borderColor: fg, background: bg, color: fg } : { borderColor: "#D6DEDA", background: "#fff", color: "#3E4943" }}
            >
              {ten}
            </button>
          ))}
        </div>
        {tongMa && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-[#BFE3CD] bg-[#E8F5EE] px-4 py-2.5 text-[14px] text-[#245C3C]">
            <span className={`${CODE} text-[16px] font-extrabold text-[#1A2420]`}>{tongMa.ma}</span>
            <span>Tổng tồn của mã</span>
            <span className={`${CODE} text-[22px] font-extrabold text-[#1E7B4A]`}>
              {fmtQty(tongMa.ton)} {tongMa.dvt}
            </span>
            <span>
              · {tongMa.trong} tem trong kho{tongMa.cho ? `, ${tongMa.cho} tem mới chờ nhận tồn` : ""}
            </span>
          </div>
        )}
        {error && <p className="mt-4 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">{error}</p>}
        <div className="mt-4 max-h-[640px] overflow-auto rounded-xl border border-[#E3E8E5]">
          <table className="w-full">
            <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
              <tr>
                {["Mã trên tem", "Mã tem", "Ngày tem", "Vật tư", "Vị trí", "Đã nhập", "Đã xuất", "Tồn", "Trạng thái"].map((h, i) => (
                  <th key={h} className={`${TH} ${i >= 5 && i <= 7 ? "text-right" : ""} ${i === 0 ? "pl-4" : ""}`}>
                    {h}
                  </th>
                ))}
                <th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {data?.list.map((t) => {
                const thayRoi = daThay(t);
                const nhanTu = t.extra && t.extra[X_NHAN_TU_TEM_CU];
                return (
                <tr key={t.id} onClick={() => setOpenId(t.id)} className={`cursor-pointer border-t border-[#EEF1EF] hover:bg-[#F8FAF9] ${thayRoi ? "opacity-60" : ""}`}>
                  <td className={`${TD} whitespace-nowrap pl-4 font-semibold text-[#111]`}>{t.labelCode}</td>
                  <td className={`${TD} whitespace-nowrap text-[#5B6660]`}>
                    {t.id}
                    {t.batchFile && t.batchFile.startsWith(LAN_TEM_CU) && (
                      <span className="ml-1.5 rounded border border-[#DDE3E0] bg-[#F1F4F2] px-1.5 py-px text-[11.5px] font-semibold text-[#637069]">Tồn đầu kỳ</span>
                    )}
                  </td>
                  <td className={`${TD} whitespace-nowrap`}>{labelDateText(t.labelDate)}</td>
                  <td className={`${TD} max-w-[300px]`}>
                    <span className="block truncate">{t.tenVatTu}</span>
                    {t.choNhan && (
                      <span className="mt-0.5 block text-[12.5px] text-[#2F5DB0]">
                        ↳ Chờ nhận {fmtQty(t.choNhan.ton)} {t.choNhan.dvt} từ tem cũ {t.choNhan.temCu}
                        {t.choNhan.soTemMoi > 1 ? ` (chia cho ${t.choNhan.soTemMoi} tem mới)` : ""} — quét Nhập kho để nhận
                      </span>
                    )}
                    {nhanTu && <span className="mt-0.5 block text-[12.5px] text-[#8A9690]">↳ Nhận tồn từ tem cũ {nhanTu}</span>}
                    {thayRoi && (
                      <span className="mt-0.5 block text-[12.5px] text-[#8A9690]">
                        {t.extra && t.extra[X_THAY_BANG_TEM] ? `↳ Đã thay bằng tem ${t.extra[X_THAY_BANG_TEM]}` : "↳ Đã thay bằng tem mới (nạp lại kệ)"}
                      </span>
                    )}
                    {t.cuCho && <span className="mt-0.5 block text-[12.5px] text-[#7A5B12]">↳ Cây này đã dán tem mới — tồn chuyển sang tem mới khi quét Nhập kho</span>}
                  </td>
                  <td className={`${TD} whitespace-nowrap`}>{thayRoi ? "—" : viTriText(t.viTri, t.ghiChuVt)}</td>
                  <td className={`${TD} whitespace-nowrap text-right`}>{fmtQty(t.nhapTotal)}</td>
                  <td className={`${TD} whitespace-nowrap text-right`}>{fmtQty(t.xuatTotal)}</td>
                  <td className={`${TD} whitespace-nowrap text-right font-semibold text-[#111]`}>
                    {fmtQty(t.ton)} <span className="text-[12.5px] font-normal text-[#5B6660]">{t.dvt}</span>
                  </td>
                  <td className={TD}>
                    {thayRoi ? (
                      <PillPhu text="Đã thay" fg="#5B6660" bg="#EEF1EF" />
                    ) : t.choNhan ? (
                      <PillPhu text="Chờ nhận tồn" fg="#2F5DB0" bg="#EEF4FF" />
                    ) : t.cuCho ? (
                      <PillPhu text="Chờ chuyển tồn" fg="#7A5B12" bg="#FBF3DF" />
                    ) : (
                      <StatusPill status={t.status} />
                    )}
                  </td>
                  <td className="pr-2">
                    <RowMenu
                      items={[
                        { label: "Xem chi tiết tem", onClick: () => setOpenId(t.id) },
                        { label: "In lại tem này", onClick: () => (doiNgay ? setInLai(t) : printLabels([t], loadPrintSettings(), window.location.origin)) },
                      ]}
                    />
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
          {data && !data.list.length && <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">Không có tem nào khớp bộ lọc.</p>}
          {!data && !error && (
            <div className="flex justify-center py-10">
              <IconLoader2 size={24} className="animate-spin text-[#9AA59E]" />
            </div>
          )}
        </div>
        {data && data.list.length >= 1000 && <p className="mt-3 text-[13px] text-[#5B6660]">Đang hiện 1.000 tem mới nhất. Dùng ô tìm hoặc bộ lọc để thu hẹp.</p>}
      </section>

      {openId && <TemDetailModal id={openId} doiNgay={doiNgay} onClose={() => setOpenId(null)} onChanged={() => load({ q, status, viTri })} />}
      {inLai && (
        <InLaiMotTem
          tem={inLai}
          onClose={() => setInLai(null)}
          onDone={() => {
            setInLai(null);
            load({ q, status, viTri });
          }}
        />
      )}
    </div>
  );
}

// Ngăn chi tiết 1 tem (trượt từ phải): bản sao tem + tồn + thông tin + các mục Vật tư / Theo dõi / Cùng mã SAP (giống trang
// Thông tin tem trên điện thoại, 28/10/2026) + lịch sử — dùng chung cho tab Tồn kho và Nhập – xuất. Bấm tem cùng mã thì
// ngăn đổi sang tem đó.
// doiNgay: "In lại tem này" cho sửa ngày in trên tem (quyền Nhập kho / quản trị); onChanged: báo danh sách tải lại khi đổi ngày.
export function TemDetailModal({ id: firstId, onClose, doiNgay, onChanged }: { id: string; onClose: () => void; doiNgay?: boolean; onChanged?: () => void }) {
  const [id, setId] = useState(firstId);
  const [tem, setTem] = useState<TemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inLai, setInLai] = useState(false);
  const [lan, setLan] = useState(0);

  useEffect(() => {
    fetchTem(id)
      .then(setTem)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được tem"));
  }, [id, lan]);
  const openOther = (tid: string) => {
    setTem(null);
    setError(null);
    setId(tid);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Thông tin như thẻ trên điện thoại (tên ngắn, màu có mã thì hiện PANTONE) + vị trí kho.
  const mau = tem ? mauHien(tem.mau, tem.tenVatTu) : null;
  const fields: ChiTietDong[] = tem
    ? [
        { k: "Mã SAP", v: tem.labelCode },
        // Không bao giờ trống (khách yêu cầu, 28/10/2026).
        nccText(tem.nhaCungCap, tem.nccMa) ? { k: "Nhà cung ứng", v: nccText(tem.nhaCungCap, tem.nccMa) } : { k: "Nhà cung ứng", v: "Đang cập nhật", tone: "muted" as const },
        { k: "Tên vật tư", v: tenNgan(tem.tenVatTu) },
        mau && mau.text ? { k: mau.pantone ? "PANTONE" : "Màu", v: mau.text } : { k: "PANTONE", v: "Chưa ghi", tone: "muted" as const },
        tem.viTri || tem.ghiChuVt ? { k: "Vị trí kho", v: viTriText(tem.viTri, tem.ghiChuVt) } : { k: "Vị trí kho", v: "Chưa ghi vị trí", tone: "muted" as const },
      ].filter((r) => r.v && r.v.trim())
    : [];
  const bar = tem ? conLai(tem) : null;
  const cung = tem?.them?.cungMa;
  const cungTong = (cung?.tems || []).reduce((s, t) => s + t.ton, 0);
  const cungKhac = cung ? cung.tems.length + cung.het + cung.choNhap : 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Chi tiết tem">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-black/35" />
      <div className="relative flex h-full w-full max-w-[520px] flex-col bg-[#F3F5F4] shadow-2xl motion-safe:animate-[khoDrawer_200ms_ease-out]">
        <div className="flex items-center justify-between gap-3 border-b border-[#D5DBD6] bg-white px-5 py-3">
          <div className="min-w-0">
            <div className={`${CODE} text-[24px] font-bold leading-tight text-black`}>{tem?.labelCode || id}</div>
            <div className="text-[13px] text-[#5F6B64]">Mã tem {id}</div>
          </div>
          <div className="flex items-center gap-1.5">
            {tem && (
              <button
                type="button"
                onClick={() => (doiNgay ? setInLai(true) : printLabels([tem], loadPrintSettings(), window.location.origin))}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-[14px] font-semibold ring-1 ring-[#C9D1CB] hover:bg-[#F4F6F4]"
              >
                <IconPrinter size={17} /> In lại tem này
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[#F4F6F4]">
              <IconX size={19} />
            </button>
          </div>
        </div>
        <div key={id} className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && <p className="rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">{error}</p>}
          {!tem && !error && (
            <div className="flex justify-center py-10">
              <IconLoader2 size={24} className="animate-spin text-[#9AA59E]" />
            </div>
          )}
          {tem && (
            <>
              <TemReplica tem={tem} />
              <div className="flex items-end justify-between gap-4">
                <div>
                  <div className="text-[13px] text-[#5F6B64]">Tồn kho</div>
                  <Qty value={tem.ton} unit={tem.dvt} className="text-[40px] leading-none text-black" />
                </div>
                <div className="text-right text-[14px]">
                  <StatusPill status={tem.status} />
                </div>
              </div>
              <DongPanel rows={fields} />
              <div>
                <h3 className="mb-2 text-[16px] font-bold">Vật tư</h3>
                <DongPanel rows={dongVatTu(tem)} />
              </div>
              <div>
                <h3 className="mb-2 text-[16px] font-bold">Theo dõi</h3>
                <DongPanel
                  rows={dongTheoDoi(tem)}
                  top={
                    bar && (
                      <div className="px-4 py-3">
                        <div className="flex items-baseline justify-between gap-3 text-[14px]">
                          <span className="text-[#5F6B64]">Còn lại</span>
                          <b className={`${CODE} text-[18px]`}>{bar.pct}%</b>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#E5EAE6]" role="progressbar" aria-valuenow={bar.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Còn lại so với đã nhập">
                          <div className="h-full rounded-full bg-[#006838]" style={{ width: `${bar.pct}%` }} />
                        </div>
                        <div className="mt-1 text-[13px] text-[#5F6B64]">{bar.text}</div>
                      </div>
                    )
                  }
                />
              </div>
              {cung && cungKhac > 0 && (
                <div>
                  <h3 className="mb-2 text-[16px] font-bold">
                    Cùng mã SAP{" "}
                    <span className="text-[14px] font-semibold text-[#5F6B64]">
                      {cung.tems.length ? `${cung.tems.length} tem khác còn hàng, ${fmtQty(cungTong)} ${tem.dvt}` : "không còn tem khác còn hàng"}
                    </span>
                  </h3>
                  <ul className={`${PANEL} overflow-hidden`}>
                    {cung.tems.map((t, i) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => openOther(t.id)}
                          className={`flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[#F6F8F6] ${i ? "border-t border-[#E3E8E4]" : ""}`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-semibold">{t.viTri || "Chưa có vị trí"}</span>
                            <span className="block text-[13px] text-[#5F6B64]">Mã tem {t.id}</span>
                          </span>
                          <Qty value={t.ton} unit={t.dvt} className="text-[17px]" />
                        </button>
                      </li>
                    ))}
                    {(cung.het > 0 || cung.choNhap > 0) && (
                      <li className={`px-4 py-2.5 text-[13px] text-[#5F6B64] ${cung.tems.length ? "border-t border-[#E3E8E4]" : ""}`}>
                        {[cung.het && `+${cung.het} tem đã hết`, cung.choNhap && `${cung.choNhap} tem chờ nhập`].filter(Boolean).join(", ")}
                      </li>
                    )}
                  </ul>
                </div>
              )}
              <div>
                <h3 className="mb-2 text-[16px] font-bold">Lịch sử</h3>
                {!tem.history.length ? (
                  <p className="text-[14px] text-[#5F6B64]">Chưa có lần nhập, xuất hay kiểm kê nào.</p>
                ) : (
                  <ol className={`${PANEL} overflow-hidden`}>
                    {tem.history.map((g, i) => {
                      const color = g.loai === "NHAP" ? "#006838" : g.loai === "XUAT" ? "#C2410C" : g.loai === "CHUYEN" ? "#6B46C1" : "#1B2620";
                      return (
                        <li key={g.id} className={`flex items-start gap-3 px-4 py-2.5 ${i ? "border-t border-[#E3E8E4]" : ""}`}>
                          <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />
                          <div className="min-w-0 flex-1">
                            <div className="text-[15px] font-semibold" style={{ color }}>
                              {LOAI_LABEL[g.loai]}
                              {g.loai === "CHUYEN" && <span className="ml-2 text-[15px] font-bold">→ {g.viTri}</span>}
                              {(g.loai === "NHAP" || g.loai === "XUAT") && (
                                <span className={`${CODE} ml-2 text-[18px] font-bold`}>
                                  {soLuot(g)}
                                </span>
                              )}
                            </div>
                            <div className="text-[13px] text-[#5F6B64]">
                              {g.empName}, {fmtDateTime(g.createdAt)}
                            </div>
                            {g.ghiChu && <div className="text-[13px]">{g.ghiChu}</div>}
                          </div>
                          <div className="shrink-0 text-right text-[12px] text-[#5F6B64]">
                            Tồn
                            <div className={`${CODE} text-[16px] font-bold text-[#1B2620]`}>{fmtQty(g.tonSau)}</div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      <style>{`@keyframes khoDrawer{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}`}</style>
      {inLai && tem && (
        <InLaiMotTem
          tem={tem}
          onClose={() => setInLai(false)}
          onDone={() => {
            setInLai(false);
            setLan((x) => x + 1);
            onChanged?.();
          }}
        />
      )}
    </div>
  );
}
