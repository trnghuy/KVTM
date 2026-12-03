"use client";

import type { BcKy } from "./khoApi";

// Chọn kỳ báo cáo (26/11/2026, file Nhập / Xuất kho ở mục Phiếu nhập + mục Lịch sử): nút nhanh Tuần này / Tuần trước / Tháng này
// (từ đầu tháng đến nay, mặc định) / Tháng trước, hoặc chọn 1 tuần, 1 tháng, hay từ ngày – đến ngày. Ngày theo giờ VN, tuần bắt đầu
// thứ Hai, đến ngày không quá hôm nay.
const NGAY = 86400e3;
export const homNayVn = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const cong = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * NGAY).toISOString().slice(0, 10);
const thuHai = (d: string) => cong(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
const toiDa = (d: string) => (d > homNayVn() ? homNayVn() : d);
const cuoiThang = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
// "2026-W48" → thứ Hai của tuần ISO đó.
const tuanTu = (w: string) => {
  const m = /^(\d{4})-W(\d{2})$/.exec(w);
  if (!m) return null;
  const jan4 = `${m[1]}-01-04`;
  return cong(thuHai(jan4), (Number(m[2]) - 1) * 7);
};
// Ngày → "2026-W48" cho ô chọn tuần.
const tuanCua = (d: string) => {
  const t = new Date(`${cong(thuHai(d), 3)}T00:00:00Z`);
  const y = t.getUTCFullYear();
  const w = Math.floor((Date.parse(`${t.toISOString().slice(0, 10)}T00:00:00Z`) - Date.parse(`${thuHai(`${y}-01-04`)}T00:00:00Z`)) / (7 * NGAY)) + 1;
  return `${y}-W${String(w).padStart(2, "0")}`;
};

export const kyThangNay = (): BcKy => {
  const h = homNayVn();
  return { tu: `${h.slice(0, 8)}01`, den: h };
};
const NHANH: { id: string; label: string; ky: () => BcKy }[] = [
  { id: "tuan", label: "Tuần này", ky: () => ({ tu: thuHai(homNayVn()), den: homNayVn() }) },
  { id: "tuan-truoc", label: "Tuần trước", ky: () => ({ tu: cong(thuHai(homNayVn()), -7), den: cong(thuHai(homNayVn()), -1) }) },
  { id: "thang", label: "Tháng này", ky: kyThangNay },
  {
    id: "thang-truoc",
    label: "Tháng trước",
    ky: () => {
      const dau = `${homNayVn().slice(0, 8)}01`;
      const cuoi = cong(dau, -1);
      return { tu: `${cuoi.slice(0, 8)}01`, den: cuoi };
    },
  },
];
export const ngayNgan = (d: string) => d.split("-").reverse().join(".");
export const kyText = (k: BcKy) => (k.tu === k.den ? ngayNgan(k.tu) : `${ngayNgan(k.tu)} – ${ngayNgan(k.den)}`);

const O = "min-h-10 rounded-xl border border-[#D5DDD8] bg-white px-3 text-[14px] focus:border-[#0B6B3A] focus:outline-none";

export default function KhoKy({ ky, onChange }: { ky: BcKy; onChange: (k: BcKy) => void }) {
  const dung = (k: BcKy) => onChange({ tu: k.tu <= k.den ? k.tu : k.den, den: toiDa(k.tu <= k.den ? k.den : k.tu) });
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Chọn nhanh kỳ">
        {NHANH.map((n) => {
          const k = n.ky();
          const on = k.tu === ky.tu && k.den === ky.den;
          return (
            <button
              key={n.id}
              type="button"
              aria-pressed={on}
              onClick={() => dung(k)}
              className={`min-h-10 rounded-xl px-3.5 text-[14px] font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/25 ${
                on ? "bg-[#14233A] text-white" : "bg-white text-[#26302B] ring-1 ring-[#CFD8D2] hover:bg-[#F5F8F6]"
              }`}
            >
              {n.label}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-[#5B6660]">
        <label className="flex items-center gap-2">
          Tuần
          <input
            type="week"
            className={O}
            value={tuanCua(ky.tu)}
            onChange={(e) => {
              const t = tuanTu(e.target.value);
              if (t) dung({ tu: t, den: cong(t, 6) });
            }}
          />
        </label>
        <label className="flex items-center gap-2">
          Tháng
          <input
            type="month"
            className={O}
            value={ky.tu.slice(0, 7)}
            onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && dung({ tu: `${e.target.value}-01`, den: cuoiThang(e.target.value) })}
          />
        </label>
        <span className="flex flex-wrap items-center gap-2">
          Từ
          <input type="date" className={O} value={ky.tu} max={homNayVn()} onChange={(e) => e.target.value && dung({ tu: e.target.value, den: ky.den })} />
          đến
          <input type="date" className={O} value={ky.den} max={homNayVn()} onChange={(e) => e.target.value && dung({ tu: ky.tu, den: e.target.value })} />
        </span>
      </div>
    </div>
  );
}

// Bản gọn 1 hàng (mục Lịch sử, 26/11/2026 bạn chốt): ô chọn Kỳ (4 kỳ nhanh / Tự chọn ngày) + Từ – đến; bỏ ô chọn tuần / tháng.
export function KhoKyGon({ ky, onChange, oClass = O, kyClass = "" }: { ky: BcKy; onChange: (k: BcKy) => void; oClass?: string; kyClass?: string }) {
  const dung = (k: BcKy) => onChange({ tu: k.tu <= k.den ? k.tu : k.den, den: toiDa(k.tu <= k.den ? k.den : k.tu) });
  const dang = NHANH.find((n) => {
    const k = n.ky();
    return k.tu === ky.tu && k.den === ky.den;
  });
  return (
    <>
      <select
        value={dang?.id || "tu-chon"}
        onChange={(e) => {
          const n = NHANH.find((x) => x.id === e.target.value);
          if (n) dung(n.ky());
        }}
        className={`${oClass} ${kyClass} font-semibold`}
        aria-label="Chọn kỳ"
      >
        {NHANH.map((n) => (
          <option key={n.id} value={n.id}>
            {n.label}
          </option>
        ))}
        <option value="tu-chon">Tự chọn ngày</option>
      </select>
      <span className="inline-flex items-center gap-1 text-[14px] text-[#5B6660]">
        <input type="date" className={oClass} value={ky.tu} max={homNayVn()} aria-label="Từ ngày" onChange={(e) => e.target.value && dung({ tu: e.target.value, den: ky.den })} />
        →
        <input type="date" className={oClass} value={ky.den} max={homNayVn()} aria-label="Đến ngày" onChange={(e) => e.target.value && dung({ tu: ky.tu, den: e.target.value })} />
      </span>
    </>
  );
}
