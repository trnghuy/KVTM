"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { IconAlertTriangle, IconChecklist, IconChevronRight, IconCircleCheck, IconClock, IconFileSpreadsheet, IconLoader2, IconRefresh, IconX } from "@tabler/icons-react";
import {
  KiemKeDetail,
  KiemKeGanNhat,
  KiemKePhien,
  TongTemKiemKe,
  fetchKiemKe,
  fetchKiemKeList,
  fetchTemKiemKeXuat,
  fetchTongTemKiemKe,
  fmtDateTime,
  fmtQty,
} from "./khoApi";
import { taiExcelTemKiemKe } from "./khoBcExcel";
import { CODE } from "./khoFonts";
import { BTN_LINE, BTN_MAIN, CARD, RowMenu, StatCard, TD, TH } from "./KhoWebUi";

const PANEL = "rounded-2xl bg-white ring-1 ring-[#D5DBD6]";

// Tab "Kiểm kê": các phiên kiểm kê (mở và quét trên điện thoại /kho), xem kết quả đủ / thiếu / lạ vị trí.
// initOpenId: mở sẵn kết quả 1 phiên khi bấm từ chuông.
export default function KhoKiemKeView({ initOpenId }: { initOpenId?: string }) {
  const [list, setList] = useState<KiemKePhien[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(initOpenId || null);

  const load = useCallback(() => {
    fetchKiemKeList()
      .then((l) => {
        setList(l);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách phiên"));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const open = list?.filter((p) => p.status === "OPEN").length;
  // Phiên đóng khi nạp tồn SAP 27.11 (chưa quét tem nào) không tính là đã kiểm xong.
  const done = list?.filter((p) => p.status === "DONE" && !p.dongNap);
  const missing = done?.reduce((n, p) => n + p.missingCount, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard icon={IconChecklist} label="Tổng phiên" value={list?.length} tint="#E9F3EE" />
        <StatCard icon={IconClock} label="Đang kiểm" value={open} color="#B45309" tint="#FDEFD9" />
        <StatCard icon={IconCircleCheck} label="Đã xong" value={done?.length} color="#0B6B3A" tint="#E2F2E8" />
        <StatCard icon={IconAlertTriangle} label="Tem còn thiếu" value={missing} color="#C2410C" tint="#FDEBDD" />
      </div>

      <TongTem />

      <section className={`${CARD} p-4 sm:p-5`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[19px] font-bold">Phiên kiểm kê</h2>
            <p className="mt-0.5 max-w-2xl text-[14px] text-[#5B6660]">
              Kiểm kê làm trên điện thoại: chọn vị trí rồi quét lần lượt từng tem. Danh sách tem phải có được chốt lúc bắt đầu phiên.
            </p>
          </div>
          <button type="button" onClick={load} className={`${BTN_LINE} min-h-10 px-3`} aria-label="Tải lại">
            <IconRefresh size={18} />
          </button>
        </div>
        {error && <p className="mt-4 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">{error}</p>}
        <div className="mt-4 overflow-auto rounded-xl border border-[#E3E8E5]">
          <table className="w-full">
            <thead className="bg-[#F6F8F7]">
              <tr>
                {["Vị trí", "Tình trạng", "Phải có", "Quét đúng", "Còn thiếu", "Lạ vị trí", "Người kiểm", "Bắt đầu", "Kết thúc"].map((h, i) => (
                  <th key={h} className={`${TH} ${i >= 2 && i <= 5 ? "text-right" : ""} ${i === 0 ? "pl-4" : ""}`}>
                    {h}
                  </th>
                ))}
                <th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {list?.map((p) => {
                const isDone = p.status === "DONE";
                const dongNap = !!p.dongNap;
                return (
                  <tr key={p.id} onClick={() => setOpenId(p.id)} className="cursor-pointer border-t border-[#EEF1EF] hover:bg-[#F8FAF9]">
                    <td className={`${TD} whitespace-nowrap pl-4 font-semibold text-[#111]`}>{p.viTri}</td>
                    <td className={TD}>
                      <span
                        className="inline-flex whitespace-nowrap rounded-md px-2 py-1 text-[12.5px] font-medium"
                        style={dongNap ? { background: "#EEF1EF", color: "#5B6660" } : isDone ? { background: "#E6F4EC", color: "#0E7A43" } : { background: "#FDEFD9", color: "#B45309" }}
                        title={dongNap ? "Phiên đang mở được đóng khi nạp tồn SAP 27.11.2026, chưa quét tem nào" : undefined}
                      >
                        {dongNap ? "Đóng khi nạp SAP, chưa quét" : isDone ? "Đã xong" : "Đang kiểm"}
                      </span>
                    </td>
                    <td className={`${TD} text-right`}>{p.expectedCount}</td>
                    <td className={`${TD} text-right font-semibold text-[#0B6B3A]`}>{isDone && !dongNap ? p.foundCount : ""}</td>
                    <td className={`${TD} text-right font-semibold text-[#C2410C]`}>{isDone && !dongNap ? p.missingCount : ""}</td>
                    <td className={`${TD} text-right font-semibold text-[#B45309]`}>{isDone && !dongNap ? p.extraCount : ""}</td>
                    <td className={`${TD} whitespace-nowrap`}>{p.empName}</td>
                    <td className={`${TD} whitespace-nowrap text-[#5B6660]`}>{fmtDateTime(p.createdAt)}</td>
                    <td className={`${TD} whitespace-nowrap text-[#5B6660]`}>{fmtDateTime(p.finishedAt)}</td>
                    <td className="pr-2">
                      <RowMenu items={[{ label: "Xem kết quả kiểm kê", onClick: () => setOpenId(p.id) }]} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {list && !list.length && <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">Chưa có phiên kiểm kê nào. Mở trang kho trên điện thoại, chọn Kiểm kê để bắt đầu.</p>}
          {!list && !error && (
            <div className="flex justify-center py-10">
              <IconLoader2 size={24} className="animate-spin text-[#9AA59E]" />
            </div>
          )}
        </div>
      </section>
      {openId && <PhienModal id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

// Tem đang có trong kho (27/11/2026): tem còn hàng (đã nhập, tồn > 0) — tổng, đã có vị trí (theo kệ, bấm mở tầng/ô, kèm phiên
// kiểm kê gần nhất), chưa có vị trí; xuất Excel tem chưa có vị trí / tem theo kệ. Tem chưa quét nhập và tem về 0 không tính.
function KkGanNhat({ k }: { k: KiemKeGanNhat | null }) {
  if (!k) return <span className="text-[#9AA59E]">Chưa kiểm</span>;
  if (k.status === "DONE")
    return (
      <span className="whitespace-nowrap">
        <span className="font-medium text-[#0E7A43]">Xong</span> {fmtDateTime(k.finishedAt || k.createdAt)} · đúng {k.foundCount}/{k.expectedCount}
        {k.missingCount > 0 && <span className="text-[#C2410C]">, thiếu {k.missingCount}</span>}
        {k.extraCount > 0 && <span className="text-[#B45309]">, lạ {k.extraCount}</span>}
      </span>
    );
  return (
    <span className="whitespace-nowrap">
      <span className="font-medium text-[#B45309]">Đang kiểm</span> từ {fmtDateTime(k.createdAt)} · đã quét {k.daQuet}/{k.expectedCount}
    </span>
  );
}

function TongTem() {
  const [d, setD] = useState<TongTemKiemKe | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mo, setMo] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<"co" | "chua" | null>(null);
  const [xuatErr, setXuatErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    fetchTongTemKiemKe()
      .then(setD)
      .catch((e) => setErr(e instanceof Error ? e.message : "Không tải được tổng tem"));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const bat = (ke: string) =>
    setMo((s) => {
      const n = new Set(s);
      if (n.has(ke)) n.delete(ke);
      else n.add(ke);
      return n;
    });
  // Chống bấm 2 lần liền (trước khi nút kịp khoá) → chỉ tải 1 file.
  const dangXuat = useRef(false);
  async function xuat(loai: "co" | "chua") {
    if (!d || dangXuat.current) return;
    dangXuat.current = true;
    setBusy(loai);
    setXuatErr(null);
    try {
      // Lấy lại số tổng cùng lúc với danh sách → đầu file khớp số dòng (có người quét nhập / cất kệ sau khi mở trang).
      const [ds, tong] = await Promise.all([fetchTemKiemKeXuat(loai), fetchTongTemKiemKe().catch(() => d)]);
      await taiExcelTemKiemKe(loai, ds, tong);
    } catch (e) {
      setXuatErr(e instanceof Error ? e.message : "Không xuất được file");
    } finally {
      dangXuat.current = false;
      setBusy(null);
    }
  }
  const so = (n: number | undefined) => (n == null ? "…" : n.toLocaleString("vi-VN"));
  const nhom = d ? [...d.kes, ...(d.nhieuViTri ? [{ ke: "Nhiều vị trí", ...d.nhieuViTri, kiemKe: null }] : [])] : [];
  const nutXuat = (loai: "co" | "chua", chu: string) => (
    <button type="button" onClick={() => xuat(loai)} disabled={!d || !!busy} className={`${loai === "chua" ? BTN_MAIN : BTN_LINE} min-h-10 whitespace-nowrap px-3`}>
      {busy === loai ? <IconLoader2 size={18} className="animate-spin" /> : <IconFileSpreadsheet size={18} />}
      {chu}
    </button>
  );
  return (
    <section className={`${CARD} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-bold">Mã đang có trong kho</h2>
          <p className="mt-0.5 max-w-2xl text-[14px] text-[#5B6660]">
            Ô đếm theo mã SAP (1 mã tính 1, dù nhiều cây / nhiều tem), gồm cả mã chỉ có tồn SAP 27.11 chưa có tem quét nhập. "Mã chưa có vị trí" = mã không có tem nào ghi kệ. Bảng dưới ghi số tem
            thật và số mã theo kệ (dòng "Chưa có vị trí" đếm mã có ít nhất 1 tem chưa ghi kệ). Tem in rồi chưa quét nhập và tem đã về 0 không tính.{d && <> Số lúc {fmtDateTime(d.luc)}.</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {nutXuat("chua", "Xuất tem chưa có vị trí")}
          {nutXuat("co", "Xuất tem theo kệ")}
          <button type="button" onClick={load} className={`${BTN_LINE} min-h-10 px-3`} aria-label="Tải lại tổng tem">
            <IconRefresh size={18} />
          </button>
        </div>
      </div>
      {err && <p className="mt-4 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">{err}</p>}
      {xuatErr && <p className="mt-4 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">{xuatErr}</p>}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-[#F3F7F5] px-4 py-3">
          <p className="text-[13px] font-medium text-[#5B6660]">Tổng mã đang tồn</p>
          <p className="text-[26px] font-bold tabular-nums text-[#1B2620]">{so(d?.tongMa ?? d?.tong)}</p>
        </div>
        <div className="rounded-xl bg-[#E9F5EE] px-4 py-3">
          <p className="text-[13px] font-medium text-[#3F6B52]">Mã đã có vị trí</p>
          <p className="text-[26px] font-bold tabular-nums text-[#0B6B3A]">{so(d?.coViTriMa ?? d?.coViTri)}</p>
          {d && <p className="text-[13px] text-[#3F6B52]">{d.kes.length} kệ{d.nhieuViTri ? ` · ${so(d.nhieuViTri.soMa)} mã ghi nhiều vị trí` : ""}</p>}
        </div>
        <div className="rounded-xl bg-[#FDEFE3] px-4 py-3">
          <p className="text-[13px] font-medium text-[#8A4B1C]">Mã chưa có vị trí</p>
          <p className="text-[26px] font-bold tabular-nums text-[#C2410C]">{so(d?.chuaViTriMa ?? d?.chuaViTri)}</p>
          {d && (
            <p className="text-[13px] text-[#8A4B1C]">
              {d.chiSapMa ? `gồm ${so(d.chiSapMa)} mã chỉ có tồn SAP, chưa có tem quét nhập · ` : ""}quét cất kệ trên app để gán vị trí
            </p>
          )}
        </div>
      </div>
      <div className="mt-4 max-h-[560px] overflow-auto rounded-xl border border-[#E3E8E5]">
        <table className="w-full border-separate border-spacing-0">
          <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
            <tr>
              <th className={`${TH} pl-4`}>Kệ / tầng, ô</th>
              <th className={`${TH} text-right`}>Số tem</th>
              <th className={`${TH} text-right`}>Số mã SAP</th>
              <th className={TH}>Kiểm kê gần nhất</th>
            </tr>
          </thead>
          <tbody>
            {nhom.map((k) => {
              const open = mo.has(k.ke);
              const vang = k.ke === "Nhiều vị trí";
              return (
                <Fragment key={k.ke}>
                  <tr onClick={() => bat(k.ke)} className={`cursor-pointer ${vang ? "bg-[#FFF8EC] hover:bg-[#FCEFD9]" : "hover:bg-[#F8FAF9]"}`}>
                    <td className={`${TD} border-t border-[#EEF1EF] pl-4`}>
                      <button type="button" className="inline-flex items-center gap-1.5 whitespace-nowrap font-semibold text-[#111]" aria-expanded={open}>
                        <IconChevronRight size={16} className={`text-[#7B867F] transition-transform ${open ? "rotate-90" : ""}`} />
                        {vang ? <span className="text-[#9A5B00]">Nhiều vị trí (chưa chốt 1 ô)</span> : k.ke}
                        <span className="text-[13px] font-normal text-[#7B867F]">· {k.viTris.length} vị trí</span>
                      </button>
                    </td>
                    <td className={`${TD} border-t border-[#EEF1EF] text-right font-semibold tabular-nums`}>{k.soTem.toLocaleString("vi-VN")}</td>
                    <td className={`${TD} border-t border-[#EEF1EF] text-right tabular-nums`}>{k.soMa.toLocaleString("vi-VN")}</td>
                    <td className={`${TD} border-t border-[#EEF1EF] text-[13.5px]`}>{vang ? <span className="text-[#9A5B00]">Xem Lịch sử để chốt vị trí</span> : <KkGanNhat k={k.kiemKe} />}</td>
                  </tr>
                  {open &&
                    k.viTris.map((v) => (
                      <tr key={v.viTri} className="bg-[#FBFCFB]">
                        <td className={`${TD} border-t border-[#F1F4F2] pl-11 text-[#3A4540]`}>
                          {v.viTri === k.ke ? <span className="text-[#7B867F]">{k.ke} (không ghi tầng / ô)</span> : v.viTri}
                        </td>
                        <td className={`${TD} border-t border-[#F1F4F2] text-right tabular-nums`}>{v.soTem.toLocaleString("vi-VN")}</td>
                        <td className={`${TD} border-t border-[#F1F4F2] text-right tabular-nums text-[#5B6660]`}>{v.soMa.toLocaleString("vi-VN")}</td>
                        <td className={`${TD} border-t border-[#F1F4F2] text-[13.5px]`}>{vang ? "" : <KkGanNhat k={v.kiemKe} />}</td>
                      </tr>
                    ))}
                </Fragment>
              );
            })}
            {d && d.chuaViTri > 0 && (
              <tr className="bg-[#FDF6F0]">
                <td className={`${TD} border-t border-[#EEF1EF] pl-4 font-semibold text-[#8A4B1C]`}>
                  <span className="ml-[22px]">Chưa có vị trí</span>
                </td>
                <td className={`${TD} border-t border-[#EEF1EF] text-right font-semibold tabular-nums text-[#C2410C]`}>{d.chuaViTri.toLocaleString("vi-VN")}</td>
                <td className={`${TD} border-t border-[#EEF1EF] text-right tabular-nums`}>{d.soMaChuaViTri.toLocaleString("vi-VN")}</td>
                <td className={`${TD} border-t border-[#EEF1EF] text-[13.5px] text-[#8A4B1C]`}>Bấm "Xuất tem chưa có vị trí" để lấy danh sách</td>
              </tr>
            )}
            {d && !!d.chiSapMa && (
              <tr className="bg-[#FDF6F0]">
                <td className={`${TD} border-t border-[#EEF1EF] pl-4 font-semibold text-[#8A4B1C]`}>
                  <span className="ml-[22px]">Chỉ có tồn SAP, chưa có tem quét nhập</span>
                </td>
                <td className={`${TD} border-t border-[#EEF1EF] text-right tabular-nums text-[#9AA59E]`}>–</td>
                <td className={`${TD} border-t border-[#EEF1EF] text-right font-semibold tabular-nums text-[#C2410C]`}>{d.chiSapMa.toLocaleString("vi-VN")}</td>
                <td className={`${TD} border-t border-[#EEF1EF] text-[13.5px] text-[#8A4B1C]`}>Tồn SAP 27.11, chưa có tem nào quét nhập — in tem (nếu chưa có) rồi quét nhập trên app</td>
              </tr>
            )}
          </tbody>
        </table>
        {d && !d.tong && !d.chiSapMa && <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">Chưa có tem nào còn hàng trong kho.</p>}
        {!d && !err && (
          <div className="flex justify-center py-10">
            <IconLoader2 size={24} className="animate-spin text-[#9AA59E]" />
          </div>
        )}
      </div>
    </section>
  );
}

function PhienModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [d, setD] = useState<KiemKeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchKiemKe(id)
      .then(setD)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được phiên"));
  }, [id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const found = d ? d.scanned.filter((s) => s.inExpected) : [];
  const groups = d
    ? [
        { title: "Còn thiếu, chưa quét", color: "#C2410C", items: d.missing },
        { title: "Lạ vị trí, không thuộc danh sách", color: "#B45309", items: d.scanned.filter((s) => !s.inExpected) },
        { title: "Quét đúng", color: "#006838", items: found },
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Kết quả kiểm kê">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-black/35" />
      <div className="relative flex h-full w-full max-w-[560px] flex-col bg-[#F3F5F4] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#D5DBD6] bg-white px-5 py-3">
          <div>
            <div className="text-[20px] font-bold">Kiểm kê {d?.viTri || ""}</div>
            {d && (
              <div className="text-[13px] text-[#5F6B64]">
                {d.empName}, {fmtDateTime(d.createdAt)}
                {d.finishedAt ? ` đến ${fmtDateTime(d.finishedAt)}` : ", đang kiểm"}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[#F4F6F4]">
            <IconX size={19} />
          </button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && <p className="rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">{error}</p>}
          {!d && !error && (
            <div className="flex justify-center py-10">
              <IconLoader2 size={24} className="animate-spin text-[#9AA59E]" />
            </div>
          )}
          {d?.dongNap && (
            <p className="rounded-xl bg-[#EEF1EF] px-4 py-3 text-[14px] text-[#3E4943]">
              Phiên này đang mở thì được đóng khi nạp tồn SAP 27.11.2026, chưa quét tem nào — không phải kết quả kiểm kê. Danh sách "còn thiếu" bên dưới
              chỉ là các tem phải có lúc mở phiên.
            </p>
          )}
          {d && (
            <div className={`${CODE} text-[52px] font-bold leading-none text-black`}>
              {found.length}
              <span className="text-[30px] text-[#5F6B64]">/{d.expectedCount}</span>
              <span className="ml-3 align-middle [font-family:'Be_Vietnam_Pro',system-ui,sans-serif] text-[14px] font-normal text-[#5F6B64]">tem quét đúng vị trí</span>
            </div>
          )}
          {groups.map((g) => (
            <div key={g.title}>
              <h3 className="mb-2 text-[15px] font-bold" style={{ color: g.color }}>
                {g.title} <span className={`${CODE} text-[18px]`}>{g.items.length}</span>
              </h3>
              {!g.items.length ? (
                <p className="text-[14px] text-[#5F6B64]">Không có.</p>
              ) : (
                <ul className={`${PANEL} overflow-hidden`}>
                  {g.items.map((t, i) => (
                    <li key={t.id} className={`flex items-center justify-between gap-3 px-4 py-2.5 ${i ? "border-t border-[#E3E8E4]" : ""}`}>
                      <div className="min-w-0">
                        <span className={`${CODE} text-[18px] font-bold text-black`}>{t.labelCode || t.id}</span>
                        <span className={`${CODE} ml-2 text-[15px] text-[#5F6B64]`}>{t.id}</span>
                        {t.tenVatTu && <div className="truncate text-[13px] text-[#5F6B64]">{t.tenVatTu}</div>}
                      </div>
                      <div className="shrink-0 text-right text-[13px] text-[#5F6B64]">
                        {t.viTri && <div>{t.viTri}</div>}
                        <span className={`${CODE} text-[16px] font-bold text-[#1B2620]`}>{fmtQty(t.ton)}</span> {t.dvt}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
