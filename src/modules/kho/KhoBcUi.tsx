"use client";

// Giao diện chung các trang báo cáo kho (20/11/2026, theo mẫu dashboard "ít chữ, dễ nhìn"): thanh lọc gọn, ô số to viền màu,
// thẻ biểu đồ có nút (i) chứa chú thích + nút "Bảng số liệu", thanh ngang gọn. Dùng ở Tổng quan, Xuất nhập tồn, Theo SO,
// Tiến độ VTM, Đánh giá nhà cung ứng.
import { useEffect, useRef, useState } from "react";
import { IconAdjustmentsHorizontal, IconChartBar, IconCheck, IconInfoCircle, IconTable } from "@tabler/icons-react";
import { NHOM_VT } from "./khoApi";
import { NgayInput } from "./KhoWebUi";

// Nút (i): rê chuột / chạm để xem chú thích.
// 27.11.2026: lúc ẩn dùng display:none (trước là invisible → vẫn chiếm chỗ, nút sát mép phải làm cả trang tràn ngang 11px ở 1366px);
// lúc hiện tính vị trí theo pixel: căn giữa dưới nút nhưng luôn cách 2 mép màn hình 8px (điện thoại 390px cũng không lòi ra).
export function ChuThich({ chu, sang }: { chu: React.ReactNode; sang?: boolean }) {
  const [dx, setDx] = useState<number | null>(null);
  const rongLucTinh = useRef(0);
  const doCanh = (e: React.SyntheticEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    rongLucTinh.current = vw;
    const w = Math.min(280, vw * 0.8);
    const trai = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, vw - 8 - w));
    setDx(Math.round(trai - r.left));
  };
  // Chỉ hiện khi đã tính xong vị trí (tránh chớp 1 khung ở giữa / lòi mép). Rời chuột + mất focus → ẩn; đổi cỡ / xoay màn khi đang mở → ẩn, lần sau tính lại.
  const thoi = (e: React.SyntheticEvent<HTMLElement>) => {
    const el = e.currentTarget;
    setTimeout(() => {
      if (!el.matches(":hover") && !el.contains(document.activeElement)) setDx(null);
    }, 0);
  };
  useEffect(() => {
    if (dx === null) return;
    // Chỉ khi CHIỀU RỘNG đổi (xoay màn / đổi cỡ cửa sổ); điện thoại cuộn làm thanh địa chỉ co giãn chỉ đổi chiều cao → giữ ô.
    const an = () => {
      if (document.documentElement.clientWidth !== rongLucTinh.current) setDx(null);
    };
    window.addEventListener("resize", an);
    return () => window.removeEventListener("resize", an);
  }, [dx]);
  return (
    <span
      className="group relative inline-flex align-middle"
      onMouseEnter={doCanh}
      onFocus={doCanh}
      onPointerDown={doCanh}
      onTouchStart={doCanh}
      onMouseLeave={thoi}
      onBlur={thoi}
    >
      <button
        type="button"
        aria-label="Chú thích"
        className={`rounded-full focus:outline-none ${sang ? "text-white/70 hover:text-white focus:text-white" : "text-[#94A3B8] hover:text-[#475569] focus:text-[#475569]"}`}
      >
        <IconInfoCircle size={17} />
      </button>
      <span
        role="tooltip"
        style={{ left: dx ?? 0 }}
        className={`pointer-events-none absolute top-full z-40 mt-2 hidden w-[280px] max-w-[80vw] rounded-xl bg-[#0F172A] px-3.5 py-2.5 text-[12.5px] font-normal normal-case leading-relaxed tracking-normal text-[#F8FAFC] shadow-xl ${dx === null ? "" : "group-focus-within:block group-hover:block"}`}
      >
        {chu}
      </span>
    </span>
  );
}

// Ô số to: viền màu bên trái, nhãn chữ hoa, icon góc phải, số lớn, nhãn nhỏ bên dưới.
export type MauO = { vien: string; so: string; nen: string; chu: string };
export const MAU_O = {
  duong: { vien: "#2563EB", so: "#0F172A", nen: "#EFF6FF", chu: "#1D4ED8" },
  la: { vien: "#15803D", so: "#15803D", nen: "#DCFCE7", chu: "#15803D" },
  cam: { vien: "#EA580C", so: "#EA580C", nen: "#FFEDD5", chu: "#C2410C" },
  tim: { vien: "#4F46E5", so: "#312E81", nen: "#EEF2FF", chu: "#4338CA" },
  vang: { vien: "#F59E0B", so: "#D97706", nen: "#FEF3C7", chu: "#B45309" },
  xam: { vien: "#94A3B8", so: "#0F172A", nen: "#F1F5F9", chu: "#475569" },
  hong: { vien: "#F43F5E", so: "#0F172A", nen: "#FFE4E6", chu: "#BE123C" },
  do: { vien: "#DC2626", so: "#DC2626", nen: "#FEE2E2", chu: "#B91C1C" },
} satisfies Record<string, MauO>;
export type TenMau = keyof typeof MAU_O;
export function OSo({
  nhan,
  so,
  title,
  mau,
  icon,
  the,
  theMau,
  chuThich,
}: {
  nhan: string;
  so: string | undefined;
  title?: string;
  mau: TenMau;
  icon?: React.ReactNode;
  the?: string;
  theMau?: TenMau;
  chuThich?: React.ReactNode;
}) {
  const m = MAU_O[mau];
  const t = MAU_O[theMau || mau];
  return (
    <div className="rounded-2xl border border-[#E5E9EE] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5" style={{ borderLeft: `4px solid ${m.vien}` }} title={title}>
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-1.5 pt-1 text-[12.5px] font-bold uppercase tracking-[0.08em] text-[#475569] sm:text-[13px]">
          {nhan}
          {chuThich && <ChuThich chu={chuThich} />}
        </span>
        {icon && (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: m.nen, color: m.vien }}>
            {icon}
          </span>
        )}
      </div>
      <div className="mt-1.5 text-[26px] font-extrabold leading-tight tracking-tight tabular-nums sm:text-[32px]" style={{ color: m.so }}>
        {so ?? <span className="inline-block h-8 w-28 animate-pulse rounded-lg bg-[#EEF2F6] align-middle" />}
      </div>
      {the && (
        <span className="mt-2 inline-block rounded-md px-2 py-0.5 text-[12.5px] font-semibold" style={{ background: t.nen, color: t.chu }}>
          {the}
        </span>
      )}
    </div>
  );
}
// Thay cho Tile cũ (cùng tham số): tone blue / green / amber / red → màu ô mới; dòng phụ ngắn thành nhãn nhỏ, dài thì vào nút (i).
const TONE_MAU: Record<"blue" | "green" | "amber" | "red", TenMau> = { blue: "duong", green: "la", amber: "vang", red: "do" };
export function OBc({ label, value, tone, title, phu, icon }: { label: string; value: number | string | undefined; tone: keyof typeof TONE_MAU; title?: string; phu?: string; icon?: React.ReactNode }) {
  const ngan = !!phu && phu.length <= 30;
  return (
    <OSo
      nhan={label}
      so={value === undefined ? undefined : typeof value === "number" ? value.toLocaleString("vi-VN") : value}
      title={title}
      mau={TONE_MAU[tone]}
      icon={icon}
      the={ngan ? phu : undefined}
      chuThich={phu && !ngan ? phu : undefined}
    />
  );
}

// Thẻ biểu đồ: tiêu đề + (i) + phần bên phải (nhãn tổng / chú giải) + nút Bảng số liệu (đổi qua lại biểu đồ ↔ bảng).
export function TheBD({
  tieuDe,
  chuThich,
  phai,
  bang,
  icon,
  children,
  className = "",
}: {
  tieuDe: string;
  icon?: React.ReactNode;
  chuThich?: React.ReactNode;
  phai?: React.ReactNode;
  bang?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const [xemBang, setXemBang] = useState(false);
  return (
    <section className={`flex flex-col rounded-2xl border border-[#E5E9EE] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        {icon && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF3] text-[#15803D] ring-1 ring-inset ring-[#BBF7D0]">{icon}</span>}
        <h3 className="text-[18px] font-extrabold tracking-tight text-[#0F172A] sm:text-[19px]">{tieuDe}</h3>
        {chuThich && <ChuThich chu={chuThich} />}
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {phai}
          {bang && (
            <button
              type="button"
              onClick={() => setXemBang((v) => !v)}
              className="flex items-center gap-1.5 rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-[13px] font-semibold text-[#334155] hover:bg-[#E2E8F0]"
            >
              {xemBang ? <IconChartBar size={15} /> : <IconTable size={15} />} {xemBang ? "Biểu đồ" : "Bảng số liệu"}
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-1 flex-col">{xemBang && bang ? <div className="max-h-[340px] overflow-auto rounded-xl border border-[#E5E9EE]">{bang}</div> : children}</div>
    </section>
  );
}
export const NhanTong = ({ chu, mau = "la" }: { chu: string; mau?: TenMau }) => (
  <span className="rounded-md px-2 py-0.5 text-[12.5px] font-bold" style={{ background: MAU_O[mau].nen, color: MAU_O[mau].chu }}>
    {chu}
  </span>
);
export const ChuGiai = ({ mau, chu }: { mau: string; chu: string }) => (
  <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#334155]">
    <i className="inline-block h-3 w-3 rounded-[3px]" style={{ background: mau }} /> {chu}
  </span>
);
// Thanh ngang gọn: nhãn trái, thanh bo tròn, số bên phải.
export type Thanh = { nhan: React.ReactNode; khoa: string; n: number; mau?: string; phu?: string };
export function ThanhGon({ ds, donVi, mau, rong = 120 }: { ds: Thanh[]; donVi: string; mau: string; rong?: number }) {
  const max = Math.max(1, ...ds.map((d) => d.n));
  if (!ds.length) return <p className="py-8 text-center text-[14px] text-[#64748B]">Chưa có số liệu.</p>;
  return (
    <ul className="space-y-2.5">
      {ds.map((d) => (
        <li key={d.khoa} className="flex items-center gap-3" title={`${typeof d.nhan === "string" ? d.nhan : d.khoa}: ${d.n.toLocaleString("vi-VN")} ${donVi}`}>
          <span className="shrink-0 truncate text-right text-[13.5px] font-semibold text-[#334155]" style={{ width: rong }}>
            {d.nhan}
          </span>
          <span className="relative h-6 flex-1 overflow-hidden rounded-lg bg-[#F1F5F9]">
            <span className="absolute inset-y-0 left-0 rounded-lg" style={{ width: `${(d.n / max) * 100}%`, background: d.mau || mau, minWidth: d.n ? 4 : 0 }} />
          </span>
          <span className="w-[64px] shrink-0 text-right text-[14px] font-bold tabular-nums text-[#0F172A]">{d.n.toLocaleString("vi-VN")}</span>
        </li>
      ))}
    </ul>
  );
}

// Thanh lọc đầu trang báo cáo (lần 2, 20/11/2026, theo mẫu thẻ xanh đậm): nền xanh đậm chuyển màu + chấm mờ,
// hàng trên: kỳ nhanh (nút đang chọn màu xanh chanh) + ô từ ngày → đến ngày nền trắng + nút của trang bên phải;
// hàng dưới: chip nhóm vật tư (đang chọn nền trắng có dấu tích).
export type KyBc = { tu: string; den: string };
export function ThanhLoc({
  ky,
  onKy,
  kyNhanh,
  kyMin,
  nhoms,
  onNhoms,
  phai,
  duoi,
}: {
  ky?: KyBc;
  onKy?: (k: KyBc) => void;
  kyNhanh?: { id: string; ten: string; tinh: () => KyBc }[];
  /** Ngày nhỏ nhất được chọn (mốc bắt đầu báo cáo), hiện kèm 1 dòng chú thích. */
  kyMin?: string;
  nhoms?: string[];
  onNhoms?: (v: string[]) => void;
  phai?: React.ReactNode;
  duoi?: React.ReactNode;
}) {
  // Nhiều nút cùng ra 1 kỳ (vd. sau khi kẹp theo mốc kyMin): sáng nút vừa bấm; chưa bấm thì sáng nút sau cùng trùng (kỳ rộng nhất,
  // khớp mặc định Năm nay).
  const [bam, setBam] = useState<string | null>(null);
  const trung = ky ? (kyNhanh || []).filter((k) => {
    const x = k.tinh();
    return x.tu === ky.tu && x.den === ky.den;
  }) : [];
  const dangKy = trung.some((k) => k.id === bam) ? bam : trung[trung.length - 1]?.id;
  return (
    <section className="relative rounded-2xl bg-[linear-gradient(135deg,#0A4527_0%,#0E5C34_55%,#147040_100%)] p-3 text-white shadow-[0_12px_28px_-16px_rgba(10,69,39,0.8)] sm:p-4">
      {/* Lớp trang trí nằm trong khung riêng có overflow-hidden để chú thích (i) bật ra không bị cắt */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
        <div className="absolute inset-0 opacity-[0.08] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:14px_14px]" />
        <div className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[#B9DB6E]/20 blur-3xl" />
      </div>
      <div className="relative flex flex-wrap items-center gap-2.5">
        {ky && onKy && kyNhanh && (
          <div className="flex flex-wrap gap-0.5 rounded-xl bg-black/20 p-1 ring-1 ring-inset ring-white/10" role="group" aria-label="Chọn kỳ">
            {kyNhanh.map((k) => (
              <button
                key={k.id}
                type="button"
                aria-pressed={dangKy === k.id}
                onClick={() => {
                  setBam(k.id);
                  onKy(k.tinh());
                }}
                className={`rounded-lg px-3.5 py-1.5 text-[13.5px] font-semibold transition-colors ${
                  dangKy === k.id ? "bg-[#B9DB6E] text-[#0A3A21] shadow-sm" : "text-white/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                {k.ten}
              </button>
            ))}
          </div>
        )}
        {ky && onKy && (
          <div className="flex items-center gap-1 rounded-xl bg-white px-1.5 shadow-sm">
            <NgayInput value={ky.tu} min={kyMin} max={ky.den} onChange={(v) => v && onKy({ ...ky, tu: v })} className="h-9 w-[146px] rounded-lg border-0 bg-transparent px-2 text-[13.5px] font-semibold text-[#0F172A] focus:outline-none" aria-label="Từ ngày" />
            <span className="text-[#94A3B8]">→</span>
            <NgayInput value={ky.den} min={ky.tu} onChange={(v) => v && onKy({ ...ky, den: v })} className="h-9 w-[146px] rounded-lg border-0 bg-transparent px-2 text-[13.5px] font-semibold text-[#0F172A] focus:outline-none" aria-label="Đến ngày" />
          </div>
        )}
        {ky && kyMin && (
          <span className="text-[12.5px] font-medium text-white/80">
            Số liệu từ {kyMin.split("-").reverse().join(".")}
            {ky.tu === kyMin && ` · tồn đầu kỳ = tồn SAP ${new Date(Date.parse(`${kyMin}T00:00:00Z`) - 86400e3).toISOString().slice(0, 10).split("-").reverse().join(".")}`}
          </span>
        )}
        {!ky && nhoms && onNhoms && <ChipNhom nhoms={nhoms} onNhoms={onNhoms} />}
        {phai && <div className="ml-auto flex flex-wrap items-center gap-2">{phai}</div>}
      </div>
      {ky && nhoms && onNhoms && (
        <div className="relative mt-3 border-t border-white/10 pt-3">
          <ChipNhom nhoms={nhoms} onNhoms={onNhoms} />
        </div>
      )}
      {duoi && <div className="relative">{duoi}</div>}
    </section>
  );
}
function ChipNhom({ nhoms, onNhoms }: { nhoms: string[]; onNhoms: (v: string[]) => void }) {
  const chip = (dang: boolean) =>
    `flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors ${
      dang ? "border-white bg-white text-[#0A4527] shadow-sm" : "border-white/15 bg-white/[0.06] text-white/85 hover:bg-white/15 hover:text-white"
    }`;
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 pr-3" role="group" aria-label="Lọc nhóm vật tư">
      <span className="mr-1.5 flex shrink-0 items-center gap-1 text-[12px] font-bold uppercase tracking-wider text-[#B9DB6E]">
        <IconAdjustmentsHorizontal size={15} /> Nhóm
      </span>
      <button type="button" aria-pressed={!nhoms.length} onClick={() => onNhoms([])} className={chip(!nhoms.length)}>
        {!nhoms.length && <IconCheck size={14} stroke={2.6} />}
        Tất cả
      </button>
      {NHOM_VT.map((n) => {
        const dang = nhoms.includes(n.id);
        return (
          <button key={n.id} type="button" aria-pressed={dang} onClick={() => onNhoms(dang ? nhoms.filter((x) => x !== n.id) : [...nhoms, n.id])} className={chip(dang)}>
            {dang && <IconCheck size={14} stroke={2.6} />}
            {n.ten}
          </button>
        );
      })}
    </div>
  );
}
// Chữ nhãn trong thanh lọc (Giá MB52, Cách tính): nền xanh đậm nên chữ sáng.
export const NHAN_LOC = "flex items-center gap-1.5 text-[13px] font-semibold text-white/75";
// Nút gọn trong thanh lọc (Làm mới, Tải Excel…).
export const NUT_LOC = "flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-60";
