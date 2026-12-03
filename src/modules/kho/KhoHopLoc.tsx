"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconArrowDown, IconArrowUp, IconChevronDown, IconFilterFilled, IconFilterOff, IconSearch, IconSortAscendingLetters, IconSortDescendingLetters, IconX } from "@tabler/icons-react";
import { BoLoc, TRONG } from "./khoLocCot";
import { plain } from "./KhoWebUi";

// Hộp lọc cột kiểu Excel (03/12/2026, phương án 1A): nút ▾ ở tiêu đề cột → A→Z / Z→A, ô tìm, Chọn tất cả, tick từng giá trị
// (kèm số dòng), Xoá lọc cột này, Huỷ / Áp dụng. Cột đang lọc: phễu xanh + số giá trị đã tick. Định vị cố định theo nút (bảng
// nằm trong khung cuộn); màn hẹp (< 640px) thì trượt lên từ đáy.

const XANH = "#0B6B3A";
type GiaTri = { v: string; n: number };

export function TieuDeLoc({
  ten,
  cotKey,
  loc,
  layGiaTri,
  onApDung,
  onSapXep,
  canPhai,
}: {
  ten: string;
  cotKey: string;
  loc: BoLoc;
  layGiaTri: () => GiaTri[];
  onApDung: (chon: string[], tatCa: string[]) => void;
  onSapXep: (tang: boolean) => void;
  canPhai?: boolean;
}) {
  const [mo, setMo] = useState<{ top: number; left: number } | null>(null);
  const dangChon = loc.chon[cotKey] || [];
  const sx = loc.sapXep?.key === cotKey ? loc.sapXep : null;
  const nut = useRef<HTMLButtonElement>(null);
  const dong = useCallback(() => setMo(null), []);
  const moHop = () => {
    const r = nut.current?.getBoundingClientRect();
    if (!r) return;
    const W = 300;
    setMo({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - W - 8)) });
  };
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap ${canPhai ? "justify-end" : ""}`}>
      <span>{ten}</span>
      {sx && (sx.tang ? <IconArrowUp size={14} aria-label="A→Z" /> : <IconArrowDown size={14} aria-label="Z→A" />)}
      <button
        ref={nut}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (mo) setMo(null);
          else moHop();
        }}
        aria-label={dangChon.length ? `Lọc ${ten}, đang lọc ${dangChon.length} giá trị` : `Lọc ${ten}`}
        aria-haspopup="dialog"
        aria-expanded={!!mo}
        className={`inline-flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-md border px-0.5 text-[12px] font-bold ${
          dangChon.length ? "border-transparent text-white" : "border-[#D5DDD8] bg-white text-[#5B6660] hover:border-[#9FB3A8]"
        }`}
        style={dangChon.length ? { background: XANH } : undefined}
      >
        {dangChon.length ? (
          <>
            <IconFilterFilled size={13} />
            {dangChon.length}
          </>
        ) : (
          <IconChevronDown size={15} />
        )}
      </button>
      {mo && (
        <HopLoc
          ten={ten}
          vt={mo}
          nut={nut}
          giaTri={layGiaTri()}
          dangChon={dangChon}
          onDong={dong}
          onApDung={(chon, tat) => {
            onApDung(chon, tat);
            setMo(null);
          }}
          onSapXep={(tang) => {
            onSapXep(tang);
            setMo(null);
          }}
        />
      )}
    </span>
  );
}

function HopLoc({
  ten,
  vt,
  nut,
  giaTri,
  dangChon,
  onDong,
  onApDung,
  onSapXep,
}: {
  ten: string;
  vt: { top: number; left: number };
  nut: React.RefObject<HTMLButtonElement | null>;
  giaTri: GiaTri[];
  dangChon: string[];
  onDong: () => void;
  onApDung: (chon: string[], tatCa: string[]) => void;
  onSapXep: (tang: boolean) => void;
}) {
  const tatCa = useMemo(() => giaTri.map((g) => g.v), [giaTri]);
  const [chon, setChon] = useState<Set<string>>(() => new Set(dangChon.length ? dangChon : tatCa));
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const [hep] = useState(() => typeof window !== "undefined" && window.innerWidth < 640);
  const key = plain(q.trim());
  const hien = key ? giaTri.filter((g) => plain(g.v).includes(key)) : giaTri;
  const tickHet = hien.length > 0 && hien.every((g) => chon.has(g.v));
  const tickMot = hien.some((g) => chon.has(g.v));
  useEffect(() => {
    // Bấm lại chính nút ▾ thì để nút tự đóng (không đóng ở mousedown rồi mở lại ở click).
    const ngoai = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && !nut.current?.contains(e.target as Node) && onDong();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onDong();
    // Hộp định vị cố định theo nút ▾: chỉ đóng khi trang / bảng cuộn làm nút lệch chỗ (sự kiện cuộn đến trễ lúc vừa mở thì bỏ qua);
    // cuộn trong chính hộp thì không. Hộp trượt đáy (điện thoại) không đóng khi cuộn / đổi cỡ — bàn phím bật lên là đổi cỡ.
    const goc = nut.current?.getBoundingClientRect();
    const cuon = (e: Event) => {
      if (hep || !ref.current || ref.current.contains(e.target as Node)) return;
      const r = nut.current?.getBoundingClientRect();
      if (!r || !goc || Math.abs(r.top - goc.top) > 4 || Math.abs(r.left - goc.left) > 4) onDong();
    };
    const doiCo = () => !hep && onDong();
    document.addEventListener("mousedown", ngoai);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", cuon, true);
    window.addEventListener("resize", doiCo);
    return () => {
      document.removeEventListener("mousedown", ngoai);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", cuon, true);
      window.removeEventListener("resize", doiCo);
    };
  }, [onDong, hep, nut]);
  const doi = (v: string) =>
    setChon((s) => {
      const n = new Set(s);
      if (n.has(v)) n.delete(v);
      else n.add(v);
      return n;
    });
  const doiTatCa = () =>
    setChon((s) => {
      const n = new Set(s);
      for (const g of hien) {
        if (tickHet) n.delete(g.v);
        else n.add(g.v);
      }
      return n;
    });
  // Đang tìm: Áp dụng chỉ giữ giá trị đã tick trong kết quả tìm (như Excel).
  const apDung = () => onApDung(key ? hien.filter((g) => chon.has(g.v)).map((g) => g.v) : [...chon], tatCa);
  const soChon = (key ? hien : giaTri).filter((g) => chon.has(g.v)).length;

  const than = (
    <div
      ref={ref}
      role="dialog"
      aria-label={`Lọc ${ten}`}
      onClick={(e) => e.stopPropagation()}
      className={
        hep
          ? "fixed inset-x-0 bottom-0 z-[60] flex max-h-[85vh] flex-col rounded-t-2xl bg-white shadow-[0_-12px_32px_-8px_rgba(16,24,20,0.3)]"
          : "fixed z-[60] flex max-h-[min(520px,calc(100vh-24px))] w-[300px] flex-col overflow-hidden rounded-xl border border-[#D5DDD8] bg-white shadow-[0_12px_28px_-8px_rgba(16,24,20,0.25)]"
      }
      style={hep ? undefined : { top: Math.min(vt.top, window.innerHeight - 420), left: vt.left }}
    >
      <div className="flex items-center justify-between border-b border-[#EEF1EF] px-4 py-2.5">
        <span className="text-[15px] font-bold text-[#1B2620]">Lọc “{ten}”</span>
        <button type="button" onClick={onDong} aria-label="Đóng" className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5B6660] hover:bg-[#F2F5F3]">
          <IconX size={18} />
        </button>
      </div>
      <div className="space-y-2.5 border-b border-[#EEF1EF] p-3">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => onSapXep(true)} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#D5DDD8] text-[14px] font-semibold text-[#26302B] hover:bg-[#F6F8F7]">
            <IconSortAscendingLetters size={17} /> A → Z
          </button>
          <button type="button" onClick={() => onSapXep(false)} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#D5DDD8] text-[14px] font-semibold text-[#26302B] hover:bg-[#F6F8F7]">
            <IconSortDescendingLetters size={17} /> Z → A
          </button>
        </div>
        <span className="relative flex">
          <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7A857F]" />
          <input
            autoFocus={!hep}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && soChon > 0 && apDung()}
            placeholder={`Tìm trong ${ten.toLowerCase()}`}
            aria-label={`Tìm trong ${ten.toLowerCase()}`}
            className="min-h-10 w-full rounded-lg border border-[#D5DDD8] pl-9 pr-3 text-[14px] placeholder:text-[#8A948F] focus:border-[#0B6B3A] focus:outline-none"
          />
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {hien.length > 0 && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-[#EEF1EF] px-4 text-[14px] font-semibold">
            <input
              type="checkbox"
              checked={tickHet}
              ref={(el) => {
                if (el) el.indeterminate = !tickHet && tickMot;
              }}
              onChange={doiTatCa}
              className="h-5 w-5 shrink-0 accent-[#0B6B3A]"
            />
            {key ? "Chọn tất cả kết quả tìm" : "Chọn tất cả"}
          </label>
        )}
        <ul className="py-1">
          {hien.map((g) => (
            <li key={g.v}>
              <label className="flex min-h-10 cursor-pointer items-center gap-3 px-4 py-1 text-[14px] hover:bg-[#F6F8F7]">
                <input type="checkbox" checked={chon.has(g.v)} onChange={() => doi(g.v)} className="h-5 w-5 shrink-0 accent-[#0B6B3A]" />
                <span className={`min-w-0 flex-1 break-words ${g.v === TRONG ? "italic text-[#5B6660]" : "text-[#26302B]"}`}>{g.v}</span>
                <span className="shrink-0 text-[12.5px] tabular-nums text-[#7A857F]">{g.n}</span>
              </label>
            </li>
          ))}
          {!hien.length && <li className="px-4 py-4 text-[13.5px] text-[#5B6660]">Không có giá trị nào khớp “{q.trim()}”.</li>}
        </ul>
      </div>
      {dangChon.length > 0 && (
        <button type="button" onClick={() => onApDung([], tatCa)} className="flex min-h-10 items-center gap-1.5 border-t border-[#EEF1EF] px-4 text-left text-[13.5px] font-semibold text-[#B42318] hover:bg-[#FEF3F2]">
          <IconFilterOff size={16} /> Xoá lọc cột này
        </button>
      )}
      <div className={`flex items-center gap-2 border-t border-[#EEF1EF] px-3 py-2.5 ${hep ? "pb-[calc(env(safe-area-inset-bottom)_+_10px)]" : ""}`}>
        <span className="mr-auto text-[13px] text-[#5B6660]">
          Đã chọn {soChon} / {key ? hien.length : giaTri.length}
        </span>
        <button type="button" onClick={onDong} className="min-h-10 rounded-lg border border-[#D5DDD8] bg-white px-4 text-[14px] font-semibold text-[#26302B] hover:bg-[#F6F8F7]">
          Huỷ
        </button>
        <button type="button" disabled={!soChon} onClick={apDung} className="min-h-10 rounded-lg px-4 text-[14px] font-bold text-white disabled:opacity-40" style={{ background: XANH }}>
          Áp dụng
        </button>
      </div>
    </div>
  );
  return hep ? (
    <>
      <div className="fixed inset-0 z-[59] bg-black/35" aria-hidden onClick={onDong} />
      {than}
    </>
  ) : (
    than
  );
}

// Dải "Đang lọc …" dưới ô tìm: mỗi cột đang lọc 1 thẻ (bấm × bỏ lọc cột đó) + Bỏ lọc (bỏ hết, cả sắp xếp).
export function DaiDangLoc({ loc, tenCot, onBoCot, onBoHet }: { loc: BoLoc; tenCot: (k: string) => string; onBoCot: (k: string) => void; onBoHet: () => void }) {
  const ds = Object.entries(loc.chon).filter(([, v]) => v.length);
  if (!ds.length && !loc.sapXep) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
      <span className="font-semibold text-[#3F4A44]">{ds.length ? "Đang lọc" : "Đang sắp xếp"}</span>
      {ds.map(([k, v]) => (
        <span key={k} className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg border border-[#BFDCCB] bg-[#EEF7F1] pl-2.5 pr-1 text-[#14532D]">
          <IconFilterFilled size={13} className="shrink-0" />
          <span className="min-w-0 truncate">
            <b>{tenCot(k)}:</b> {v.slice(0, 2).join(", ")}
            {v.length > 2 && ` +${v.length - 2}`}
          </span>
          <button type="button" onClick={() => onBoCot(k)} aria-label={`Bỏ lọc ${tenCot(k)}`} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-[#D9EDE1]">
            <IconX size={15} />
          </button>
        </span>
      ))}
      {loc.sapXep && (
        <span className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#D5DDD8] bg-white px-2.5 text-[#3F4A44]">
          Xếp {tenCot(loc.sapXep.key)} {loc.sapXep.tang ? "A → Z" : "Z → A"}
        </span>
      )}
      <button type="button" onClick={onBoHet} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 font-semibold text-[#B42318] hover:bg-[#FEF3F2]">
        <IconFilterOff size={16} /> Bỏ lọc
      </button>
    </div>
  );
}
