"use client";

import { useEffect, useId, useRef, useState } from "react";
import { IconCalendar, IconChevronDown, IconDotsVertical, IconSearch } from "@tabler/icons-react";
import { BO_PHAN_TEN, BoPhan, TEM_STATUS_LABEL, TemStatus } from "./khoApi";
import { CODE } from "./khoFonts";

// Thành phần giao diện WEB kho vật tư (/work/kho-vat-tu) — theo ảnh mẫu người dùng duyệt 24/10/2026: nền xám rất nhạt,
// khung trắng viền mảnh, số thứ tự bước trong vòng tròn xanh, ô thống kê có biểu tượng tròn, trạng thái dạng nhãn nền màu,
// cuối mỗi dòng bảng có nút ⋮.

export const GREEN = "#0B6B3A";
export const CARD = "rounded-2xl border border-[#E3E8E5] bg-white shadow-[0_1px_2px_rgba(16,24,20,0.04)]";
export const SOFT = "rounded-xl border border-[#E1EAE4] bg-[#F7FAF8]";
export const TH = "whitespace-nowrap px-3 py-3 text-left text-[13px] font-semibold text-[#5B6660]";
export const TD = "px-3 py-2.5 text-[14px] text-[#26302B]";
export const BTN_MAIN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0B6B3A] px-5 text-[15px] font-semibold text-white hover:bg-[#08572F] disabled:cursor-not-allowed disabled:bg-[#9CC9AE] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/25";
export const BTN_LINE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#CFD8D2] bg-white px-5 text-[15px] font-semibold text-[#26302B] hover:bg-[#F5F8F6] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/20";

// Số bước (27/10/2026): chữ số kiểu chữ in trên tem, trong khung viền xanh như một nhãn nhỏ.
export function StepNo({ n, dark }: { n: number; dark?: boolean }) {
  return (
    <span
      className={`${CODE} inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-[1.5px] text-[19px] font-bold leading-none ${
        dark ? "border-white text-white" : "border-[#0B6B3A] text-[#0B6B3A]"
      }`}
    >
      {n}
    </span>
  );
}

// Dải tiêu đề thẻ (27/10/2026): nền navy như sidebar, chữ trắng 22px; n = số bước; children = nút / ô chọn bên phải.
// Tự bo 2 góc trên theo thẻ (CARD bo 16px, viền 1px) — thẻ không cần overflow-hidden, nên danh sách thả xuống của ô lọc không bị cắt.
// nhat = navy nhạt (xám xanh) cho thẻ cần tách khỏi bước chính (bước 2 In tem).
export function CardHead({ n, title, sub, nhat, children }: { n?: number; title: React.ReactNode; sub?: React.ReactNode; nhat?: boolean; children?: React.ReactNode }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-t-[15px] px-4 py-3.5 text-white sm:px-5 ${nhat ? "bg-[#4A5E7D]" : "bg-[#14233A]"}`}>
      <div className="flex min-w-0 items-start gap-3">
        {n != null && <StepNo n={n} dark />}
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[22px] font-bold leading-8 text-white">{title}</h2>
          {sub && <p className={`mt-0.5 text-[14px] leading-snug ${nhat ? "text-[#E2E8F1]" : "text-[#C3CDDB]"}`}>{sub}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

// Ô thống kê không biểu tượng (27/10/2026): nền màu nhạt, nhãn + con số cùng màu.
export const TONE = {
  blue: { bg: "#EAF1FB", fg: "#1D4F91" },
  green: { bg: "#E5F3EA", fg: "#0B6B3A" },
  amber: { bg: "#FDF1DC", fg: "#9A5B06" },
  red: { bg: "#FCEAE6", fg: "#B42318" },
} as const;
// value chữ (vd "8,86 tỷ") hiện y nguyên; title = số đầy đủ khi rê chuột; phu = dòng nhỏ dưới số.
export function Tile({ label, value, tone, title, phu }: { label: string; value: number | string | undefined; tone: keyof typeof TONE; title?: string; phu?: string }) {
  const c = TONE[tone];
  return (
    <div className="rounded-xl px-3.5 pb-3 pt-2.5" style={{ background: c.bg }} title={title}>
      <span className="block text-[13px] font-medium" style={{ color: c.fg }}>
        {label}
      </span>
      <span className={`${CODE} mt-1 block text-[30px] font-bold leading-none`} style={{ color: c.fg }}>
        {value === undefined ? "…" : typeof value === "number" ? value.toLocaleString("vi-VN") : value}
      </span>
      {phu && (
        <span className="mt-1.5 block text-[12.5px] leading-snug" style={{ color: c.fg }}>
          {phu}
        </span>
      )}
    </div>
  );
}

// Nhãn phía trên ô lọc / ô nhập.
export function Labeled({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <span className="mb-1.5 block text-[13px] font-medium text-[#3F4A44]">{label}</span>
      {children}
    </div>
  );
}

// Chấm màu cạnh tên màu: chỉ nhận tên màu tiếng Anh (BLACK, NAVY, CHOCOLATE BROWN…); mã Pantone không có chấm.
// "A / B" → chấm chia đôi 2 màu. Tên nhiều chữ / cụ thể đứng trước tên chung (NAVY trước BLUE, CHOCOLATE trước BROWN).
const MAU: [string, string][] = [
  ["OFF WHITE", "#F2EEE3"], ["ROYAL BLUE", "#2A4FB8"], ["SKY BLUE", "#86BCE8"], ["LIGHT BLUE", "#A9CBEA"], ["DARK BLUE", "#1E3A6E"],
  ["LIGHT GREY", "#C9CCD1"], ["LIGHT GRAY", "#C9CCD1"], ["DARK GREY", "#4A4F57"], ["DARK GRAY", "#4A4F57"], ["DARK BROWN", "#4E3220"],
  ["NAVY", "#1F2A4A"], ["BLACK", "#1A1A1A"], ["WHITE", "#FFFFFF"], ["IVORY", "#F4EEDC"], ["CREAM", "#F1E6C8"], ["BONE", "#E6DCC8"],
  ["BEIGE", "#D9C7A3"], ["SAND", "#CDB892"], ["KHAKI", "#B7A574"], ["CAMEL", "#B98A54"], ["TAN", "#C19A6B"], ["TAUPE", "#8B7D6B"],
  ["CHOCOLATE", "#5A3A22"], ["COFFEE", "#6F4E37"], ["BROWN", "#7A4E2D"], ["CHARCOAL", "#3B3F45"], ["STONE", "#B8B0A2"], ["SILVER", "#C0C4C8"],
  ["GREY", "#9AA0A6"], ["GRAY", "#9AA0A6"], ["GOLD", "#C9A13B"], ["BURGUNDY", "#6E1F2E"], ["MAROON", "#6B1E24"], ["WINE", "#6A2232"],
  ["RED", "#C8322F"], ["PINK", "#E890A9"], ["CORAL", "#EE7F6A"], ["PEACH", "#F4B596"], ["ORANGE", "#E8782A"], ["YELLOW", "#F0C93A"],
  ["OLIVE", "#6F7136"], ["MINT", "#A6DCC0"], ["LIME", "#A4C639"], ["TEAL", "#1F7A7A"], ["TURQUOISE", "#3BB6B0"], ["GREEN", "#2E8B57"],
  ["BLUE", "#2F6DB5"], ["PURPLE", "#6D3C96"], ["VIOLET", "#7F4FB8"], ["LILAC", "#C3A6D8"], ["LAVENDER", "#B9A7DB"],
];
export function mauHex(mau: string): string[] {
  const out: string[] = [];
  for (const part of mau.toUpperCase().split("/").slice(0, 2)) {
    const words = ` ${part.replace(/[^A-Z]+/g, " ").trim()} `;
    const hit = MAU.find(([name]) => words.includes(` ${name} `));
    if (hit && !out.includes(hit[1])) out.push(hit[1]);
  }
  return out;
}
export function MauDot({ mau }: { mau: string }) {
  const c = mauHex(mau);
  if (!c.length) return null;
  return (
    <span
      aria-hidden="true"
      className="mr-1.5 mt-1 inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-black/20"
      style={{ background: c.length === 2 ? `linear-gradient(90deg, ${c[0]} 50%, ${c[1]} 50%)` : c[0] }}
    />
  );
}

const PILL: Record<TemStatus, { bg: string; fg: string }> = {
  CHUA_NHAP: { bg: "#FFF1E6", fg: "#C2410C" },
  TRONG_KHO: { bg: "#E6F4EC", fg: "#0E7A43" },
  HET: { bg: "#EEF1EF", fg: "#5B6660" },
};

export function StatusPill({ status }: { status: TemStatus }) {
  const c = PILL[status];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[12.5px] font-medium" style={{ background: c.bg, color: c.fg }}>
      <span className="h-2 w-2 rounded-[2px]" style={{ background: c.fg }} />
      {TEM_STATUS_LABEL[status]}
    </span>
  );
}

export function StatCard({
  icon: Icon,
  label,
  value,
  color = "#1B2620",
  tint = "#EEF3F0",
  active,
  onClick,
  sub,
}: {
  icon: React.ComponentType<{ size?: number; stroke?: number }>;
  label: string;
  value: number | string | undefined;
  color?: string;
  tint?: string;
  active?: boolean;
  onClick?: () => void;
  // Dòng giải thích nhỏ dưới số (tuỳ chọn).
  sub?: React.ReactNode;
}) {
  const body = (
    <>
      <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-full" style={{ background: tint, color }}>
        <Icon size={19} stroke={2} />
      </span>
      <span className="mt-2 block text-[13px] text-[#5B6660]">{label}</span>
      <span className="mt-0.5 block text-[22px] font-bold leading-tight" style={{ color }}>
        {value === undefined ? "…" : typeof value === "number" ? value.toLocaleString("vi-VN") : value}
      </span>
      {sub && <span className="mt-1 block text-[12px] leading-snug text-[#7A857F]">{sub}</span>}
    </>
  );
  const cls = `rounded-xl border bg-white px-2 py-3.5 text-center ${active ? "border-[#0B6B3A] ring-2 ring-[#0B6B3A]/15" : "border-[#E3E8E5]"}`;
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={active} className={`${cls} hover:border-[#B9CFC2] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/20`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function SelectBox({ value, onChange, label, children, className = "" }: { value: string; onChange: (v: string) => void; label: string; children: React.ReactNode; className?: string }) {
  return (
    <span className={`relative inline-flex ${className}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="min-h-10 w-full appearance-none truncate rounded-xl border border-[#D5DDD8] bg-white pl-3.5 pr-9 text-[14px] text-[#26302B] focus:border-[#0B6B3A] focus:outline-none"
      >
        {children}
      </select>
      <IconChevronDown size={17} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#5B6660]" />
    </span>
  );
}

// Ô lọc (26/10/2026): tối đa 10 lựa chọn → ô chọn thường; hơn 10 → bấm mở danh sách có ô gõ tìm (không dấu, gõ một phần).
export type FilterOption = { value: string; label: string };
export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
export function FilterSelect({
  value,
  onChange,
  label,
  options,
  allLabel,
  className = "",
  onTay,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  options: FilterOption[];
  allLabel: string;
  className?: string;
  // Cho dùng chữ đã gõ khi không có trong danh sách (6/11/2026: NCU gõ tay ở Tải chứng từ) — luôn hiện ô tìm.
  onTay?: (q: string) => void;
}) {
  if (options.length <= 10 && !onTay) {
    return (
      <SelectBox value={value} onChange={onChange} label={label} className={className}>
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </SelectBox>
    );
  }
  return <ComboFilter value={value} onChange={onChange} label={label} options={options} allLabel={allLabel} className={className} onTay={onTay} />;
}

const TAY = "\u0000tay";
function ComboFilter({
  value,
  onChange,
  label,
  options,
  allLabel,
  className,
  onTay,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  options: FilterOption[];
  allLabel: string;
  className: string;
  onTay?: (q: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const listId = useId();
  const key = plain(q.trim());
  const list = [{ value: "", label: allLabel }, ...options].filter((o) => !key || plain(o.label).includes(key));
  // Chữ đã gõ không trùng hẳn lựa chọn nào → dòng "Dùng tên đã gõ" cuối danh sách.
  if (onTay && key && !options.some((o) => plain(o.label) === key)) list.push({ value: TAY, label: `Dùng tên đã gõ: “${q.trim()}”` });
  const current = options.find((o) => o.value === value)?.label || allLabel;
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const pick = (v: string) => {
    if (v === TAY) onTay?.(q.trim());
    else onChange(v);
    setOpen(false);
    setQ("");
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((h) => Math.min(list.length - 1, h + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => Math.max(0, h - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (list[hi]) pick(list[hi].value);
    } else if (e.key === "Escape") setOpen(false);
  };
  return (
    <div ref={ref} className={`relative inline-flex ${className}`}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          setHi(0);
        }}
        className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-xl border bg-white pl-3.5 pr-3 text-left text-[14px] text-[#26302B] focus:outline-none ${open ? "border-[#0B6B3A]" : "border-[#D5DDD8]"}`}
      >
        <span className="truncate">{current}</span>
        <IconChevronDown size={17} className={`shrink-0 text-[#5B6660] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-40 mt-1 w-full min-w-[260px] overflow-hidden rounded-xl border border-[#D5DDD8] bg-white shadow-[0_12px_28px_-8px_rgba(16,24,20,0.25)]">
          <div className="border-b border-[#EEF1EF] p-2">
            <span className="relative flex">
              <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7A857F]" />
              <input
                autoFocus
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setHi(0);
                }}
                onKeyDown={onKey}
                role="combobox"
                aria-expanded
                aria-controls={listId}
                aria-activedescendant={list[hi] ? `${listId}-${hi}` : undefined}
                aria-label={`Tìm trong ${label.toLowerCase()}`}
                placeholder={`Gõ để tìm ${label.toLowerCase()}`}
                className="min-h-9 w-full rounded-lg border border-[#D5DDD8] pl-9 pr-3 text-[14px] placeholder:text-[#8A948F] focus:border-[#0B6B3A] focus:outline-none"
              />
            </span>
          </div>
          <ul id={listId} role="listbox" aria-label={label} className="max-h-72 overflow-auto py-1">
            {list.map((o, i) => (
              <li
                key={o.value || "__all"}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={o.value === value}
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(o.value)}
                className={`cursor-pointer px-3.5 py-2 text-[14px] ${i === hi ? "bg-[#EEF7F1]" : ""} ${o.value === TAY ? "border-t border-[#EEF1EF] font-semibold text-[#0B6B3A]" : o.value === value ? "font-semibold text-[#0B6B3A]" : "text-[#26302B]"}`}
              >
                {o.label}
              </li>
            ))}
            {!list.length && <li className="px-3.5 py-3 text-[13px] text-[#5B6660]">Không có lựa chọn nào khớp “{q.trim()}”.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder, className = "" }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <span className={`relative inline-flex ${className}`}>
      <IconSearch size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7A857F]" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-h-10 w-full rounded-xl border border-[#D5DDD8] bg-white pl-10 pr-3 text-[14px] placeholder:text-[#8A948F] focus:border-[#0B6B3A] focus:outline-none"
      />
    </span>
  );
}

// Nút ⋮ cuối dòng — mở menu thao tác nhỏ.
export function RowMenu({ items }: { items: { label: string; onClick: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const MENU_W = 192;
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    // Định vị cố định theo nút — bảng nằm trong khung có thanh cuộn, menu tuyệt đối sẽ bị cắt ở các dòng cuối.
    const r = e.currentTarget.getBoundingClientRect();
    const h = items.length * 42 + 10;
    const top = r.bottom + 4 + h > window.innerHeight ? r.top - 4 - h : r.bottom + 4;
    setPos({ top, left: Math.max(8, r.right - MENU_W) });
    setOpen((v) => !v);
  };
  useEffect(() => {
    if (!open) return;
    const hide = () => setOpen(false);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={toggle}
        aria-label="Thao tác"
        aria-expanded={open}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5B6660] hover:bg-[#EEF3F0]"
      >
        <IconDotsVertical size={18} />
      </button>
      {open && (
        <div role="menu" style={{ top: pos.top, left: pos.left, width: MENU_W }} className="fixed z-50 overflow-hidden rounded-xl border border-[#E3E8E5] bg-white py-1 shadow-[0_12px_28px_-8px_rgba(16,24,20,0.25)]">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
              className="block w-full px-4 py-2.5 text-left text-[14px] text-[#26302B] hover:bg-[#F2F7F4]"
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Ô ngày kiểu Việt Nam (7/11/2026): ô type="date" của trình duyệt hiện theo ngôn ngữ máy (10/29/2026) — ô này hiện / gõ
// dd/mm/yyyy (29/10/2026, 29.10.2026, 29-10-2026), nút lịch bên phải mở bảng chọn ngày của trình duyệt. value / onChange vẫn là
// YYYY-MM-DD ("" = trống). className như ô cũ: lớp bố cục (w-, flex-, min-w-, mt-…) đặt ở khung ngoài, còn lại ở ô chữ.
const vnNgay = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
function docNgayVn(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
const BO_CUC = /^(w-|min-w-|max-w-|flex-|mt-|mb-|ml-|mr-|grow|shrink|basis-)/;
export function NgayInput({
  value,
  onChange,
  className = "",
  min,
  max,
  autoFocus,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  min?: string;
  max?: string;
  autoFocus?: boolean;
  "aria-label"?: string;
}) {
  const [chu, setChu] = useState(vnNgay(value));
  const [dangGo, setDangGo] = useState(false);
  const lich = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ô chữ theo giá trị mới khi không đang gõ
    if (!dangGo) setChu(vnNgay(value));
  }, [value, dangGo]);
  const lop = className.split(/\s+/).filter(Boolean);
  const sai = !!chu.trim() && docNgayVn(chu) == null;
  return (
    <span className={`relative inline-flex ${lop.filter((c) => BO_CUC.test(c)).join(" ")}`}>
      <input
        type="text"
        inputMode="numeric"
        value={chu}
        placeholder="dd/mm/yyyy"
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        aria-invalid={sai}
        onFocus={() => setDangGo(true)}
        onBlur={() => {
          setDangGo(false);
          setChu(vnNgay(value));
        }}
        onChange={(e) => {
          const v = e.target.value.slice(0, 10);
          setChu(v);
          const iso = docNgayVn(v);
          if (iso) onChange(iso);
          else if (!v.trim()) onChange("");
        }}
        className={`${lop.filter((c) => !BO_CUC.test(c)).join(" ")} w-full pr-10 tabular-nums ${sai ? "border-[#E8A27A]" : ""}`}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Chọn ngày trên lịch"
        onClick={() => {
          const el = lich.current as (HTMLInputElement & { showPicker?: () => void }) | null;
          try {
            el?.showPicker?.();
          } catch {
            el?.focus();
          }
        }}
        className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#5B6660] hover:bg-[#F1F4F2]"
      >
        <IconCalendar size={18} />
      </button>
      <input
        ref={lich}
        type="date"
        value={value}
        min={min}
        max={max}
        tabIndex={-1}
        aria-hidden
        onChange={(e) => onChange(e.target.value)}
        className="pointer-events-none absolute bottom-0 right-0 h-px w-px opacity-0"
      />
    </span>
  );
}

// Bộ phận theo mã SO (19/11/2026): nhãn KD / CN, rê chuột hiện tên đầy đủ.
const BP_MAU: Record<BoPhan, { bg: string; fg: string }> = { KD: { bg: "#EAF1FB", fg: "#1D4F91" }, CN: { bg: "#F1EAFB", fg: "#5B3E96" } };
export function BoPhanPill({ bp, dai }: { bp: BoPhan | "" | null | undefined; dai?: boolean }) {
  if (!bp) return null;
  const c = BP_MAU[bp];
  return (
    <span className="ml-1.5 inline-flex rounded-md px-1.5 py-0.5 align-middle text-[11.5px] font-bold leading-none" style={{ background: c.bg, color: c.fg }} title={BO_PHAN_TEN[bp]}>
      {dai ? BO_PHAN_TEN[bp] : bp}
    </span>
  );
}
// Lọc theo bộ phận: Tất cả / Kinh doanh / Công nghệ (dem: số dòng mỗi nhóm, tuỳ chọn).
export function BoPhanLoc({ value, onChange, dem }: { value: BoPhan | ""; onChange: (v: BoPhan | "") => void; dem?: Partial<Record<BoPhan | "", number>> }) {
  const ds: [BoPhan | "", string][] = [
    ["", "KD + CN"],
    ["KD", "Kinh doanh"],
    ["CN", "Công nghệ"],
  ];
  return (
    <div role="tablist" aria-label="Lọc theo bộ phận (theo mã SO)" className="inline-flex rounded-xl border border-[#D5DDD8] bg-white p-1">
      {ds.map(([k, ten]) => (
        <button
          key={k || "all"}
          type="button"
          onClick={() => onChange(k)}
          aria-pressed={value === k}
          title={k ? `SO của ${ten} (${k === "KD" ? "SKD…, PO…, NTA…" : "SKC…"})` : undefined}
          className={`min-h-9 rounded-lg px-3 text-[13.5px] font-semibold ${value === k ? "bg-[#14233A] text-white" : "text-[#3F4A44] hover:bg-[#F4F6F5]"}`}
        >
          {ten}
          {dem && dem[k] != null && <span className="ml-1 tabular-nums opacity-75">{dem[k]}</span>}
        </button>
      ))}
    </div>
  );
}
