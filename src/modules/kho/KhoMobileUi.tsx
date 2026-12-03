"use client";

import { createContext, useContext, useState } from "react";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconBuildingWarehouse,
  IconChevronRight,
  IconHistory,
  IconHome,
  IconLock,
  IconKeyboard,
  IconLoader2,
  IconPackage,
  IconScan,
  IconSearch,
  IconStack2,
  IconUser,
  IconUserCircle,
  IconX,
} from "@tabler/icons-react";
import { GiaoDich, KHO_QUYEN_TEN, KhoQuyen, TEM_STATUS_LABEL, TemStatus, fmtDateTime, fmtQty, soLuot } from "./khoApi";
import { CODE } from "./khoFonts";

// Thành phần dùng chung của trang kho trên điện thoại (/kho) — giao diện theo ảnh mẫu 24/10/2026: nền xám xanh nhạt,
// thẻ trắng; màu theo việc: xanh = nhập, cam = xuất, tím = chuyển vị trí, xanh dương = kiểm kê.

export type Notify = (text: string, tone?: "ok" | "err") => void;
export type ScanMode = "tra-cuu" | "nhap" | "xuat";
// Xuất kho (4/11/2026): "xuat" = màn chọn Quét tem xuất ngay / Xuất theo yêu cầu; quét xuất ngay là scan mode "xuat"
// (/kho?v=xuat-ngay); "xuatyc" = danh sách yêu cầu xuất đã duyệt (id null) hoặc 1 yêu cầu (/kho?v=xuat&px=<id>, QR trên phiếu in).
export type View =
  | { name: "home" }
  | { name: "scan"; mode: ScanMode }
  | { name: "xuat" }
  | { name: "xuatyc"; id: string | null }
  | { name: "tonkho"; by: "ma" | "ke" | "chua" }
  | { name: "ma"; code: string }
  | { name: "ke"; id: string; tang?: number | null; o?: number | null }
  | { name: "catke"; id: string | null; tang?: number | null; o?: number | null }
  | { name: "kiemke" }
  | { name: "phien"; id: string }
  | { name: "tem"; id: string }
  | { name: "lichsu" }
  | { name: "taikhoan" }
  | { name: "thongbao" };
export type Go = (v: View, replace?: boolean) => void;

// Quyền trên app điện thoại (26/10/2026): KhoMobileApp cấp theo người đang đăng nhập; nút nào cần quyền thì hỏi useCan().
// Máy chủ cũng chặn — đây chỉ để ẩn nút người đó không được dùng.
export const CanContext = createContext<(q: KhoQuyen) => boolean>(() => true);
export const useCan = () => useContext(CanContext);

export const viewFromUrl = (): View => {
  if (typeof window === "undefined") return { name: "home" };
  const q = new URLSearchParams(window.location.search);
  const v = q.get("v");
  // Tầng / ô từ tem dán tầng, ô (kt, ko — 11/11/2026); không có = cả kệ.
  const so = (x: string | null) => (x && Number(x) > 0 ? Number(x) : null);
  const kt = so(q.get("kt"));
  const ko = kt ? so(q.get("ko")) : null;
  if (v === "cat-ke") return { name: "catke", id: q.get("k")?.toUpperCase() || null, tang: kt, o: ko };
  const t = q.get("t");
  if (t) return { name: "tem", id: t.toUpperCase() };
  const p = q.get("p");
  if (p) return { name: "phien", id: p };
  const k = q.get("k");
  if (k) return { name: "ke", id: k.toUpperCase(), tang: kt, o: ko };
  const ma = q.get("ma");
  if (ma) return { name: "ma", code: ma.toUpperCase() };
  if (v === "tra-cuu" || v === "nhap") return { name: "scan", mode: v };
  if (v === "xuat-ngay") return { name: "scan", mode: "xuat" };
  if (v === "xuat") {
    const px = q.get("px");
    return px && /^[0-9a-f-]{36}$/.test(px) ? { name: "xuatyc", id: px } : { name: "xuat" };
  }
  if (v === "xuat-yc") return { name: "xuatyc", id: null };
  if (v === "kiem-ke") return { name: "kiemke" };
  if (v === "ton-kho") return { name: "tonkho", by: q.get("theo") === "ke" ? "ke" : q.get("theo") === "chua" ? "chua" : "ma" };
  if (v === "lich-su") return { name: "lichsu" };
  if (v === "tai-khoan") return { name: "taikhoan" };
  if (v === "thong-bao") return { name: "thongbao" };
  return { name: "home" };
};

const tangOQs = (tang?: number | null, o?: number | null) => (tang ? `&kt=${tang}${o ? `&ko=${o}` : ""}` : "");
export const urlOfView = (v: View): string => {
  const e = encodeURIComponent;
  switch (v.name) {
    case "tem":
      return `/kho?t=${e(v.id)}`;
    case "phien":
      return `/kho?p=${e(v.id)}`;
    case "ke":
      return `/kho?k=${e(v.id)}${tangOQs(v.tang, v.o)}`;
    case "ma":
      return `/kho?ma=${e(v.code)}`;
    case "catke":
      return v.id ? `/kho?v=cat-ke&k=${e(v.id)}${tangOQs(v.tang, v.o)}` : "/kho?v=cat-ke";
    case "scan":
      return `/kho?v=${v.mode === "xuat" ? "xuat-ngay" : v.mode}`;
    case "xuat":
      return "/kho?v=xuat";
    case "xuatyc":
      return v.id ? `/kho?v=xuat&px=${e(v.id)}` : "/kho?v=xuat-yc";
    case "kiemke":
      return "/kho?v=kiem-ke";
    case "tonkho":
      return v.by === "ma" ? "/kho?v=ton-kho" : `/kho?v=ton-kho&theo=${v.by}`;
    case "lichsu":
      return "/kho?v=lich-su";
    case "taikhoan":
      return "/kho?v=tai-khoan";
    case "thongbao":
      return "/kho?v=thong-bao";
    default:
      return "/kho";
  }
};

export const readLocal = (k: string) => {
  try {
    return localStorage.getItem(k) || "";
  } catch {
    return "";
  }
};
export const writeLocal = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // trình duyệt chặn bộ nhớ — chỉ mất phần ghi nhớ
  }
};
// Ngày theo giờ VN (YYYY-MM-DD), lùi `back` ngày.
export const dayVN = (back = 0) => new Date(Date.now() + 7 * 3600 * 1000 - back * 86400000).toISOString().slice(0, 10);
export const timeOf = (utc: string) => fmtDateTime(utc).split(" ")[0];

export const FOCUS = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E7B4A]/30";
export const CARD = "rounded-2xl border border-[#E4E9E6] bg-white shadow-[0_1px_2px_rgba(16,24,20,0.04)]";

// Màu theo loại lượt: chữ (fg) đủ tương phản trên nền trắng / nền nhạt (bg); vạch trái thẻ (bar) tươi hơn.
export const LOAI: Record<GiaoDich["loai"], { label: string; fg: string; bg: string; bar: string }> = {
  NHAP: { label: "Nhập kho", fg: "#1E7B4A", bg: "#E5F3EB", bar: "#2E9461" },
  XUAT: { label: "Xuất kho", fg: "#C2410C", bg: "#FDEBE2", bar: "#F26A2B" },
  CHUYEN: { label: "Chuyển vị trí", fg: "#6B46C1", bg: "#EFE9FB", bar: "#8B6BD9" },
  KIEMKE: { label: "Kiểm kê", fg: "#2F5FB3", bg: "#E7EEFA", bar: "#5B86D6" },
  THAY: { label: "Thay tem", fg: "#2F5DB0", bg: "#EEF4FF", bar: "#4F7FD6" },
};
const STATUS_PILL: Record<TemStatus, { fg: string; bg: string }> = {
  CHUA_NHAP: { fg: "#B45309", bg: "#FDF0DC" },
  TRONG_KHO: { fg: "#1E7B4A", bg: "#E5F3EB" },
  HET: { fg: "#58635D", bg: "#ECEFED" },
};

export function AppBar({ title, sub, onBack, right }: { title: string; sub?: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 bg-[#F4F6F5]/95 px-3 pb-2.5 pt-[calc(env(safe-area-inset-top)_+_10px)] backdrop-blur">
      <div className="flex min-h-12 items-center gap-1.5">
        {onBack && (
          <button type="button" onClick={onBack} aria-label="Quay lại" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full active:bg-[#E6EBE8] ${FOCUS}`}>
            <IconArrowLeft size={23} />
          </button>
        )}
        <div className={`min-w-0 flex-1 ${onBack ? "" : "pl-1"}`}>
          <h1 className="truncate text-[20px] font-bold leading-tight">{title}</h1>
          {sub && <p className="truncate text-[13px] text-[#637069]">{sub}</p>}
        </div>
        {right}
      </div>
    </header>
  );
}

export function WarehouseMark({ size = 48 }: { size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-2xl bg-[#1E7B4A] text-white shadow-[0_8px_16px_-10px_rgba(30,123,74,0.9)]"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <IconBuildingWarehouse size={Math.round(size * 0.54)} stroke={1.8} />
    </span>
  );
}

// Màn chặn khi người dùng mở chức năng không được cấp quyền (VD bấm link /kho?v=nhap mà không có quyền Nhập kho).
export function NoPermission({ q, onBack }: { q: KhoQuyen; onBack: () => void }) {
  return (
    <>
      <AppBar title={KHO_QUYEN_TEN[q]} onBack={onBack} />
      <main className="px-4 pt-6">
        <div className={`${CARD} flex flex-col items-center px-5 py-8 text-center`}>
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FDF0DC] text-[#B45309]">
            <IconLock size={28} />
          </span>
          <p className="mt-3 text-[17px] font-bold">Bạn chưa được cấp quyền {KHO_QUYEN_TEN[q]}</p>
          <p className="mt-1 text-[14px] text-[#637069]">Liên hệ quản lý kho để được cấp quyền.</p>
        </div>
      </main>
    </>
  );
}

export function Pill({ fg, bg, children, className = "" }: { fg: string; bg: string; children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold ${className}`} style={{ color: fg, background: bg }}>
      {children}
    </span>
  );
}

export function StatusPill({ status }: { status: TemStatus }) {
  return <Pill {...STATUS_PILL[status]}>{TEM_STATUS_LABEL[status]}</Pill>;
}

export function IconTile({ icon: Icon, fg, bg, size = 40 }: { icon: typeof IconScan; fg: string; bg: string; size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-xl" style={{ width: size, height: size, color: fg, background: bg }} aria-hidden>
      <Icon size={Math.round(size * 0.52)} />
    </span>
  );
}

export function Spinner() {
  return (
    <div className="flex justify-center py-16">
      <IconLoader2 size={28} className="animate-spin text-[#637069]" />
    </div>
  );
}

export function ErrorBox({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-[#F3C9A8] bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">
      <IconAlertTriangle size={18} className="mt-px shrink-0" />
      <span>{text}</span>
    </div>
  );
}

export function EmptyCard({ children }: { children: React.ReactNode }) {
  return <p className={`${CARD} px-4 py-5 text-[14px] text-[#637069]`}>{children}</p>;
}

// Ô tìm kiếm — viền xanh vẽ ở khung ngoài; ô nhập tắt viền focus chung của site (globals.css *:focus-visible).
export function SearchField({ value, onChange, placeholder, autoFocus = false }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 rounded-2xl border border-[#DCE3DF] bg-white pl-3.5 focus-within:border-[#1E7B4A] focus-within:ring-4 focus-within:ring-[#1E7B4A]/15">
      <IconSearch size={19} className="shrink-0 text-[#637069]" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        enterKeyHint="search"
        style={{ outline: "none" }}
        className="min-w-0 flex-1 bg-transparent py-3 pr-2 text-[16px] text-[#1A2420] placeholder:text-[#8A958F]"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Xoá ô tìm" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-r-2xl text-[#637069]">
          <IconX size={18} />
        </button>
      )}
    </span>
  );
}

// Hàng nút lọc (chọn 1). Cuộn ngang khi chật.
export function Chips<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]">
      {items.map((it) => {
        const on = it.id === value;
        return (
          <button
            key={it.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(it.id)}
            className={`min-h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13.5px] font-semibold ${
              on ? "bg-[#1A2420] text-white" : "border border-[#DCE3DF] bg-white text-[#3E4943] active:bg-[#F1F4F2]"
            } ${FOCUS}`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

// Bảng trượt lên từ đáy — chuyển động chỉ để cho thấy nội dung vừa mở ra.
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 bg-black/55" />
      <div className="relative max-h-[92dvh] overflow-y-auto rounded-t-[24px] bg-[#F4F6F5] px-4 pt-3 motion-safe:animate-[khoSheet_200ms_ease-out]">
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[#CBD3CE]" />
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="min-w-0 truncate text-[18px] font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E4E9E6] bg-white ${FOCUS}`}>
            <IconX size={19} />
          </button>
        </div>
        <div className="space-y-4 pb-[calc(env(safe-area-inset-bottom)_+_16px)]">{children}</div>
      </div>
    </div>
  );
}

export function ManualInput({ onSubmit, dark = false, placeholder = "Mã tem hoặc mã trên tem" }: { onSubmit: (code: string) => void; dark?: boolean; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[14px] font-semibold ${
          dark ? "bg-white/12 text-white ring-1 ring-white/25" : "border border-[#E4E9E6] bg-white active:bg-[#F1F4F2]"
        } ${FOCUS}`}
      >
        <IconKeyboard size={18} /> Gõ mã tem
      </button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        // Xoá ô sau mỗi lần tìm — cất vào kệ / kiểm kê gõ liên tiếp nhiều mã.
        if (code.trim()) onSubmit(code.trim());
        setCode("");
      }}
      className="flex w-full gap-2"
    >
      <input
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        placeholder={placeholder}
        aria-label="Mã tem"
        autoFocus
        autoCapitalize="characters"
        // 1 viền xanh của chính ô — tắt viền focus chung của site (globals.css *:focus-visible) cho khỏi 2 lớp viền.
        style={{ outline: "none" }}
        className={`${CODE} min-w-0 flex-1 rounded-xl border border-[#D6DEDA] bg-white px-4 py-2.5 text-[20px] font-bold text-black focus:border-[#1E7B4A] focus:ring-4 focus:ring-[#1E7B4A]/15`}
      />
      <button type="submit" className={`rounded-xl bg-[#1E7B4A] px-5 text-[15px] font-bold text-white ${FOCUS}`}>
        Tìm
      </button>
    </form>
  );
}

// 1 lượt nhập / xuất / chuyển / kiểm kê: vạch màu trái + bên phải là số lượng có dấu (hoặc vị trí mới) + nhãn loại.
export function MoveCard({ g, onOpen }: { g: GiaoDich; onOpen: () => void }) {
  const t = LOAI[g.loai];
  return (
    <button type="button" onClick={onOpen} className={`${CARD} relative flex w-full items-center gap-3 overflow-hidden py-3 pl-4 pr-2 text-left active:bg-[#F7F9F8] ${FOCUS}`}>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: t.bar }} />
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F1F4F2] text-[#86928C]" aria-hidden>
        <IconPackage size={22} stroke={1.6} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold tracking-tight">{g.labelCode || g.temId}</span>
        <span className="block truncate text-[13px] text-[#637069]">{g.tenVatTu || `Mã tem ${g.temId}`}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[12px] text-[#637069]">
          <IconUser size={13} className="shrink-0" aria-hidden />
          <span className="truncate">{g.empName}</span>
        </span>
        {g.loai === "XUAT" && (
          <span className="block truncate text-[12px] text-[#637069]">
            {g.maPhieu ? `Phiếu ${g.maPhieu}` : "Không theo phiếu"}
            {g.noiNhan && (
              <>
                , nơi nhận <b className="text-[#3E4943]">{g.noiNhan}</b>
              </>
            )}
          </span>
        )}
        {g.canhBao && <span className="block truncate text-[12px] font-semibold text-[#B45309]">{g.canhBao}</span>}
      </span>
      <span className="flex max-w-[44%] shrink-0 flex-col items-end gap-0.5">
        {g.loai === "NHAP" || g.loai === "XUAT" ? (
          <span className="text-[16px] font-bold leading-tight tabular-nums" style={{ color: t.fg }}>
            {soLuot(g)} <span className="text-[12px] font-semibold">{g.dvt}</span>
          </span>
        ) : g.loai === "CHUYEN" ? (
          <span className="max-w-full truncate text-[14px] font-bold leading-tight" style={{ color: t.fg }}>
            → {g.viTri}
          </span>
        ) : (
          <span className="text-[13px] font-semibold leading-tight tabular-nums text-[#3E4943]">
            Tồn {fmtQty(g.tonSau)} <span className="text-[12px]">{g.dvt}</span>
          </span>
        )}
        <span className="text-[12px] tabular-nums text-[#637069]">{timeOf(g.createdAt)}</span>
        <Pill fg={t.fg} bg={t.bg}>
          {t.label}
        </Pill>
      </span>
      <IconChevronRight size={17} className="shrink-0 text-[#B4BDB8]" aria-hidden />
    </button>
  );
}

// Thanh điều hướng dưới đáy (chỉ ở 4 trang chính). Nút Quét tròn ở giữa — trong tầm ngón cái, quét được cả tem lẫn QR kệ.
export type TabId = "home" | "tonkho" | "lichsu" | "taikhoan";
export const TABBAR_SPACE = "pb-[calc(env(safe-area-inset-bottom)_+_96px)]";
export function TabBar({ active, go }: { active: TabId; go: Go }) {
  const item = (id: TabId, label: string, Icon: typeof IconHome, view: View) => {
    const on = id === active;
    return (
      <button
        type="button"
        onClick={() => !on && go(view)}
        aria-current={on ? "page" : undefined}
        className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11.5px] ${on ? "font-bold text-[#1E7B4A]" : "font-medium text-[#6F7A74]"} ${FOCUS}`}
      >
        <Icon size={24} stroke={on ? 2.2 : 1.7} aria-hidden />
        {label}
      </button>
    );
  };
  return (
    <nav aria-label="Điều hướng" className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E4E9E6] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-1">
        {item("home", "Trang chủ", IconHome, { name: "home" })}
        {item("tonkho", "Tồn kho", IconStack2, { name: "tonkho", by: "ma" })}
        <button
          type="button"
          onClick={() => go({ name: "scan", mode: "tra-cuu" })}
          className={`flex min-h-[58px] flex-col items-center justify-end gap-0.5 pb-1.5 text-[11.5px] font-semibold text-[#1E7B4A] ${FOCUS}`}
        >
          <span className="-mt-6 flex h-[58px] w-[58px] items-center justify-center rounded-full bg-[#1E7B4A] text-white shadow-[0_10px_20px_-10px_rgba(30,123,74,0.95)] ring-4 ring-white active:bg-[#17643C]">
            <IconScan size={27} stroke={2} aria-hidden />
          </span>
          Quét
        </button>
        {item("lichsu", "Lịch sử", IconHistory, { name: "lichsu" })}
        {item("taikhoan", "Tài khoản", IconUserCircle, { name: "taikhoan" })}
      </div>
    </nav>
  );
}
