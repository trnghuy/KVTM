"use client";

import { useCallback, useRef, useState } from "react";
import { IconAlertTriangle, IconArrowLeft, IconCheck, IconChevronRight, IconLoader2, IconX } from "@tabler/icons-react";
import QrCameraView, { QrMark } from "./QrCameraView";
import { KeQuet, Tem, fetchTem, fetchTems, keQuetKhoa, lookupTem, parseScannedKe, parseScannedKeChi, parseScannedTem } from "./khoApi";
import { CODE } from "./khoFonts";
import { Qty } from "./KhoUi";
import { labelDateText } from "./temLabel";
import { CARD, FOCUS, ManualInput, Notify, ScanMode, Sheet, useCan } from "./KhoMobileUi";

// Quét NHIỀU TEM 1 LẦN trên điện thoại (chốt với kho 25/10/2026): camera đọc mọi mã QR trong khung hình — lia camera dọc
// kệ thì danh sách cộng dồn, tem đã đọc không tính lại. Tem đọc được vào DANH SÁCH CHỜ (bỏ được tem quét nhầm); bấm nút
// xác nhận mới lưu. Dùng cho Cất vào kệ và Kiểm kê (KhoMobileViTri); khung camera + đổi chế độ dùng chung cho Nhập kho
// (KhoMobileNhap) và Xuất ngay (KhoMobileXuat, 4/11/2026 — màn xuất nhiều tem theo phiếu SO đã bỏ).

export type Entry = { id: string; tem: Tem | null; error?: string };

// Danh sách chờ: tem mới quét đứng đầu. Tem đã lưu xong hoặc đã bỏ khỏi danh sách thì camera không thêm lại (tem vẫn
// nằm trong khung hình); gõ tay mã tem thì vẫn thêm lại được.
export function useTemCollector() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const pending = useRef(new Set<string>());
  const handled = useRef(new Set<string>());

  const add = useCallback((ids: string[], force = false) => {
    const fresh = [...new Set(ids)].filter((id) => !pending.current.has(id) && (force || !handled.current.has(id)));
    if (!fresh.length) return 0;
    fresh.forEach((id) => {
      pending.current.add(id);
      handled.current.delete(id);
    });
    setEntries((prev) => [...fresh.map((id) => ({ id, tem: null })), ...prev]);
    if (navigator.vibrate) navigator.vibrate(60);
    fetchTems({ ids: fresh.join(","), limit: fresh.length })
      .then(({ data }) => {
        const map = new Map(data.map((t) => [t.id, t]));
        setEntries((prev) =>
          prev.map((e) => (fresh.includes(e.id) ? { id: e.id, tem: map.get(e.id) || null, error: map.has(e.id) ? undefined : "Không tìm thấy tem này" } : e))
        );
      })
      .catch(() => setEntries((prev) => prev.map((e) => (fresh.includes(e.id) ? { ...e, error: "Không tải được thông tin tem. Kiểm tra mạng rồi quét lại." } : e))));
    return fresh.length;
  }, []);

  const drop = useCallback((ids: string[]) => {
    ids.forEach((id) => {
      pending.current.delete(id);
      handled.current.add(id);
    });
    setEntries((prev) => prev.filter((e) => !ids.includes(e.id)));
  }, []);

  const patch = useCallback((id: string, p: Partial<Entry>) => setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...p } : e))), []);

  return {
    entries,
    add,
    // Bỏ khỏi danh sách (quét nhầm) hoặc đã lưu xong.
    drop,
    patch,
    isHandled: (id: string) => handled.current.has(id),
  };
}
export type Collector = ReturnType<typeof useTemCollector>;

// Tách các mã QR camera đọc được: QR tem (<origin>/t/<mã>) và QR dán kệ / tầng / ô (<origin>/k/<mã>[/<tầng>[/<ô>]]).
export function splitScanned(texts: string[]): { temIds: string[]; keIds: string[]; keScans: KeQuet[] } {
  const temIds: string[] = [];
  const keScans: KeQuet[] = [];
  for (const raw of texts) {
    const ke = parseScannedKeChi(raw);
    if (ke) keScans.push(ke);
    else {
      const { temId } = parseScannedTem(raw);
      if (temId) temIds.push(temId);
    }
  }
  return { temIds, keIds: keScans.map((k) => k.id), keScans };
}

// QR kệ / tầng / ô nằm trong khung hình suốt lúc quét (camera trả về mỗi khung hình) — chỉ lấy 1 lần mỗi lần tem "vào"
// khung: tem đọc liên tục thì bỏ qua, rời khung > 1,5 giây rồi quét lại thì lấy lại (quét Ô1 → Ô2 → Ô1 vẫn đổi được).
export function useKeQuetMoi() {
  const seen = useRef(new Map<string, number>());
  return useCallback((scans: KeQuet[]): KeQuet | null => {
    const now = Date.now();
    let moi: KeQuet | null = null;
    for (const k of scans) {
      const key = keQuetKhoa(k);
      const truoc = seen.current.get(key);
      if (!moi && (truoc === undefined || now - truoc > 1500)) moi = k;
      seen.current.set(key, now);
    }
    return moi;
  }, []);
}
export const temIdOf = (raw: string) => (parseScannedKe(raw) ? null : parseScannedTem(raw).temId);

// Tìm tem từ nội dung quét/gõ: mã tem 8 ký tự (hoặc link QR) → đúng 1 tem; mã in trên tem → có thể nhiều tem.
export async function resolveTems(raw: string): Promise<Tem[]> {
  const { temId, text } = parseScannedTem(raw);
  if (temId) {
    try {
      return [await fetchTem(temId)];
    } catch {
      // không phải mã tem — thử như mã in trên tem
    }
  }
  return lookupTem(text);
}

// Bảng chọn khi 1 mã in trên tem có nhiều tem.
export function ChooseTemSheet({ choices, onPick, onClose }: { choices: Tem[]; onPick: (t: Tem) => void; onClose: () => void }) {
  return (
    <Sheet title={`Có ${choices.length} tem cùng mã`} onClose={onClose}>
      <p className="text-[14px] text-[#637069]">Chọn đúng tem đang cầm, hoặc quét QR trên tem để khỏi phải chọn.</p>
      <ul className={`${CARD} overflow-hidden`}>
        {choices.map((t, i) => (
          <li key={t.id}>
            <button type="button" onClick={() => onPick(t)} className={`flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[#F7F9F8] ${i ? "border-t border-[#EEF1EF]" : ""}`}>
              <div className="min-w-0 flex-1">
                <div className={`${CODE} text-[20px] font-bold text-black`}>{t.id}</div>
                <div className="text-[13px] text-[#637069]">
                  Ngày nhập {labelDateText(t.labelDate)}, {t.viTri || "chưa ghi vị trí"}
                </div>
              </div>
              <Qty value={t.ton} unit={t.dvt} className="text-[20px]" />
              <IconChevronRight size={17} className="shrink-0 text-[#B4BDB8]" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// Gõ tay mã tem để thêm vào danh sách chờ (QR mờ / rách): mã có nhiều tem thì hiện bảng chọn.
export function ManualAdd({ onAdd, notify }: { onAdd: (id: string) => void; notify: Notify }) {
  const [choices, setChoices] = useState<Tem[] | null>(null);
  async function submit(raw: string) {
    try {
      const list = await resolveTems(raw);
      if (!list.length) notify(`Không tìm thấy tem ${parseScannedTem(raw).text}.`, "err");
      else if (list.length === 1) onAdd(list[0].id);
      else setChoices(list);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Lỗi khi tìm tem", "err");
    }
  }
  return (
    <>
      <div className="flex justify-center">
        <ManualInput onSubmit={submit} />
      </div>
      {choices && (
        <ChooseTemSheet
          choices={choices}
          onClose={() => setChoices(null)}
          onPick={(t) => {
            setChoices(null);
            onAdd(t.id);
          }}
        />
      )}
    </>
  );
}

// Khung màn quét nhiều tem: camera ở trên (đóng khung từng mã đã đọc), bảng danh sách ở dưới, nút xác nhận ghim ở đáy.
export function MultiScanFrame({
  onResults,
  markOf,
  paused,
  top,
  hint,
  children,
  footer,
}: {
  onResults: (texts: string[]) => void;
  markOf: (text: string) => QrMark;
  paused?: boolean;
  top: React.ReactNode;
  hint: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 flex flex-col bg-black">
      <div className="relative min-h-[30dvh] flex-1">
        <QrCameraView multi onResults={onResults} markOf={markOf} paused={paused} className="absolute inset-0" />
        <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/75 to-transparent px-3 pb-8 pt-[calc(env(safe-area-inset-top)_+_8px)] text-white">
          {top}
        </div>
        {/* Gợi ý che mất các mã ở mép dưới khung — chỉ hiện khi danh sách còn trống (bên gọi truyền chuỗi rỗng để ẩn). */}
        {hint && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-4">
            <span className="rounded-full bg-black/60 px-3.5 py-1.5 text-center text-[13px] text-white">{hint}</span>
          </div>
        )}
      </div>
      <div className="flex max-h-[62dvh] min-h-0 flex-col rounded-t-[24px] bg-[#F4F6F5]">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-3 pt-4">{children}</div>
        {footer && <div className="border-t border-[#E4E9E6] bg-white px-4 pb-[calc(env(safe-area-inset-bottom)_+_12px)] pt-3">{footer}</div>}
      </div>
    </div>
  );
}

export function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" onClick={onBack} aria-label="Quay lại" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/35 ${FOCUS}`}>
      <IconArrowLeft size={22} />
    </button>
  );
}

// Đổi chế độ ngay trên camera — khỏi quay về trang chủ khi đang nhập mà gặp tem cần xuất.
const MODE_LABEL: Record<ScanMode, string> = { "tra-cuu": "Tra cứu", nhap: "Nhập kho", xuat: "Xuất kho" };
const MODE_CHIP: Record<ScanMode, string> = { "tra-cuu": "#3E4943", nhap: "#1E7B4A", xuat: "#C2410C" };
export function ModeSwitch({ mode, onPick }: { mode: ScanMode; onPick: (m: ScanMode) => void }) {
  const can = useCan();
  return (
    <div role="radiogroup" aria-label="Chế độ quét" className="flex min-w-0 flex-1 gap-1 rounded-full bg-black/45 p-1 backdrop-blur">
      {(["tra-cuu", "nhap", "xuat"] as const).filter((m) => m === "tra-cuu" || can(m)).map((m) => {
        const on = m === mode;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => m !== mode && onPick(m)}
            className={`min-h-10 flex-1 whitespace-nowrap rounded-full px-2 text-[14px] font-bold ${on ? "text-white" : "text-white/75"} ${FOCUS}`}
            style={on ? { background: MODE_CHIP[m] } : undefined}
          >
            {MODE_LABEL[m]}
          </button>
        );
      })}
    </div>
  );
}

// 1 dòng trong danh sách chờ. tone: ok = sẽ lưu, odd = vẫn lưu nhưng cần chú ý (VD tem lạ vị trí khi kiểm kê),
// warn = bỏ qua (kèm lý do), wait = đang tải.
export function PendingRow({ e, tone, note, right, onRemove }: { e: Entry; tone: "ok" | "odd" | "warn" | "wait"; note: React.ReactNode; right?: React.ReactNode; onRemove: () => void }) {
  const code = e.tem?.labelCode || e.id;
  return (
    <li className={`flex items-center gap-3 py-2.5 pl-3 pr-1.5 ${tone === "warn" ? "bg-[#FFF8EE]" : ""}`}>
      {tone === "wait" ? (
        <IconLoader2 size={19} className="shrink-0 animate-spin text-[#637069]" aria-label="Đang tải" />
      ) : tone === "warn" || tone === "odd" ? (
        <IconAlertTriangle size={19} className="shrink-0 text-[#B45309]" aria-label={tone === "warn" ? "Bỏ qua" : "Cần chú ý"} />
      ) : (
        <IconCheck size={19} stroke={3} className="shrink-0 text-[#1E7B4A]" aria-label="Sẽ lưu" />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-bold tracking-tight">
          {code} <span className="text-[12.5px] font-semibold text-[#637069]">{e.id}</span>
        </div>
        {/* Cảnh báo / lý do bỏ qua hiện tới 2 dòng cho đọc đủ; ghi chú thường 1 dòng. */}
        <div className={`text-[12.5px] ${tone === "warn" || tone === "odd" ? "line-clamp-2 font-semibold leading-snug text-[#B45309]" : "truncate text-[#637069]"}`}>{note}</div>
      </div>
      {right}
      <button type="button" onClick={onRemove} aria-label={`Bỏ tem ${e.id} khỏi danh sách`} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#637069] active:bg-[#EEF1EF] ${FOCUS}`}>
        <IconX size={18} />
      </button>
    </li>
  );
}

export function PendingHead({ count, onClear, label = "Danh sách chờ" }: { count: number; onClear: () => void; label?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-0.5">
      <h2 className="text-[15px] font-bold">
        {label}
        {count > 0 && <span className="ml-1.5 rounded-full bg-[#E6EBE8] px-2 py-0.5 text-[13px] tabular-nums">{count}</span>}
      </h2>
      {count > 0 && (
        <button type="button" onClick={onClear} className={`min-h-9 rounded-full px-3 text-[13.5px] font-semibold text-[#637069] active:bg-[#E6EBE8] ${FOCUS}`}>
          Bỏ hết
        </button>
      )}
    </div>
  );
}

export function ConfirmButton({ label, color, disabled, busy, onClick, hint }: { label: string; color: string; disabled: boolean; busy: boolean; onClick: () => void; hint?: string }) {
  return (
    <>
      {hint && <p className="mb-2 text-center text-[13px] font-semibold text-[#B45309]">{hint}</p>}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || busy}
        className={`inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-bold text-white disabled:opacity-40 ${FOCUS}`}
        style={{ background: color }}
      >
        {busy && <IconLoader2 size={19} className="animate-spin" />} {label}
      </button>
    </>
  );
}
