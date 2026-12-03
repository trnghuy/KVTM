"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconArchive,
  IconArrowDownLeft,
  IconArrowUpRight,
  IconChevronDown,
  IconChevronRight,
  IconCircleCheck,
  IconClock,
  IconDatabase,
  IconFileSearch,
  IconFileSpreadsheet,
  IconLoader2,
  IconPackageExport,
  IconPackages,
  IconRefresh,
  IconShoppingCart,
  IconArrowsExchange,
  IconBuildingWarehouse,
  IconCalendarStats,
  IconChartDonut,
  IconChartLine,
  IconHeartbeat,
  IconListCheck,
  IconTrendingUp,
} from "@tabler/icons-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BcPareto,
  BcSap,
  BcSo,
  BcSoDong,
  BcSoTinhTrang,
  BcTheoNam,
  BcTongQuan,
  BcXntDong,
  BO_PHAN_TEN,
  type BoPhan,
  GiaoDich,
  NHOM_VT,
  fetchBcLichSu,
  fetchBcSo,
  fetchBcTheoNgay,
  fetchBcTongQuan,
  fetchBcXnt,
  fmtDate,
  fmtDateTime,
  fmtQty,
  boPhanSo,
  nhomVatTu,
  tenNhomVt,
} from "./khoApi";
import { CODE } from "./khoFonts";
import { Bao, Spin } from "./KhoPhieuXuatView";
import { ChuGiai, ChuThich, NhanTong, NHAN_LOC, NUT_LOC, OSo, TheBD, ThanhGon, ThanhLoc, type Thanh } from "./KhoBcUi";
import { BoPhanLoc, BoPhanPill, CARD, SearchBox, TD, TH } from "./KhoWebUi";

// Báo cáo kho (5/11/2026): Tổng quan, Xuất nhập tồn theo kỳ, Tình trạng vật tư theo SO. Người thường: số lượng / đếm (vật tư nhiều
// đơn vị, số lượng theo ĐVT chỉ có trong bảng từng mã). Nhóm quản trị (xemGia, máy chủ mới gửi tiền): ô Tổng quan chỉ hiện tiền
// theo giá file MB52, bảng Xuất nhập tồn / theo SO thêm cột tiền. Cả 3 trang lọc được theo nhóm vật tư (đầu mã).

// ───────────── Kỳ báo cáo: nút nhanh + từ ngày – đến ngày (ngày VN) ─────────────
const vnNay = () => new Date(Date.now() + 7 * 3600 * 1000);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const ngayVn = (s: string | null | undefined) => (s ? `${Number(s.slice(8, 10))}.${Number(s.slice(5, 7))}.${s.slice(0, 4)}` : "");
type Ky = { tu: string; den: string };
// Mốc bắt đầu báo cáo (27/11/2026, người dùng chốt; khớp KHO_BC_TU trong server.js): tồn đầu kỳ = tồn SAP 27.11.2026, báo cáo chỉ
// tính từ 28/11/2026 — kỳ chọn trước mốc tự kéo về mốc, ô ngày không cho chọn trước mốc.
const BC_TU = "2026-11-28";
const kep = (k: Ky): Ky => {
  const tu = k.tu < BC_TU ? BC_TU : k.tu;
  return { tu, den: k.den < tu ? tu : k.den };
};
const KY_NHANH_GOC: { id: string; ten: string; tinh: () => Ky }[] = [
  { id: "ngay", ten: "Hôm nay", tinh: () => ({ tu: iso(vnNay()), den: iso(vnNay()) }) },
  {
    id: "tuan",
    ten: "Tuần này",
    tinh: () => {
      const d = vnNay();
      const thu = (d.getUTCDay() + 6) % 7;
      const dau = new Date(d);
      dau.setUTCDate(d.getUTCDate() - thu);
      return { tu: iso(dau), den: iso(d) };
    },
  },
  { id: "thang", ten: "Tháng này", tinh: () => ({ tu: `${iso(vnNay()).slice(0, 8)}01`, den: iso(vnNay()) }) },
  { id: "nam", ten: "Năm nay", tinh: () => ({ tu: `${iso(vnNay()).slice(0, 4)}-01-01`, den: iso(vnNay()) }) },
];
const KY_NHANH = KY_NHANH_GOC.map((k) => ({ ...k, tinh: () => kep(k.tinh()) }));
// Mặc định Năm nay (5/11/2026) để mở ra là có số liệu; kẹp theo mốc BC_TU.
function useKy() {
  const [ky, datKy] = useState<Ky>(() => KY_NHANH[3].tinh());
  const setKy = (k: Ky) => datKy(kep(k));
  return [ky, setKy] as const;
}
// ───────────── Lọc nhóm vật tư: bấm để chọn / bỏ, chọn được nhiều nhóm; không chọn = tất cả. Nhớ trên máy này cho cả 3 trang. ─────────────
const NHOM_KEY = "kho.bcNhom";
function useNhom() {
  const [nhoms, setNhoms] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(NHOM_KEY) || "[]");
      return Array.isArray(v) ? v.filter((x) => NHOM_VT.some((n) => n.id === x)) : [];
    } catch {
      return [];
    }
  });
  const doi = (v: string[]) => {
    setNhoms(v);
    try {
      localStorage.setItem(NHOM_KEY, JSON.stringify(v));
    } catch {
      /* trình duyệt chặn lưu: vẫn lọc được, chỉ không nhớ */
    }
  };
  return [nhoms, doi] as const;
}
const nhomNhan = (nhoms: string[]) => (nhoms.length ? `, nhóm ${nhoms.map(tenNhomVt).join(", ")}` : "");

// ───────────── Tiền: số gọn cho ô / biểu đồ (8,86 tỷ; 245,3 triệu), số đầy đủ cho bảng và khi rê chuột. ─────────────
const tienGon = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ`;
  if (a >= 1e6) return `${(n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} triệu`;
  return `${Math.round(n).toLocaleString("vi-VN")} đ`;
};
const tienDu = (n: number) => `${Math.round(n).toLocaleString("vi-VN")} đồng`;
const soTien = (n: number) => Math.round(n).toLocaleString("vi-VN");

// ───────────── Khung biểu đồ + thanh ngang (HTML) ─────────────
const XANH = "#0B6B3A";
// Khung biểu đồ / thanh ngang của các trang báo cáo: dùng thẻ + thanh kiểu mới (KhoBcUi), chú thích dài vào nút (i).
function KhungBieuDo({ tieuDe, phu, children, bang, className = "" }: { tieuDe: string; phu?: string; children: React.ReactNode; bang?: React.ReactNode; className?: string }) {
  return (
    <TheBD tieuDe={tieuDe} chuThich={phu} bang={bang} className={className}>
      {children}
    </TheBD>
  );
}
function ThanhNgang({ ds, donVi, rong = 150 }: { ds: Thanh[]; donVi: string; rong?: number }) {
  return <ThanhGon ds={ds} donVi={donVi} mau={XANH} rong={rong} />;
}
const BangNho = ({ cot, dong }: { cot: string[]; dong: (string | number)[][] }) => (
  <table className="w-full">
    <thead className="bg-[#F6F8F7]">
      <tr>
        {cot.map((c, i) => (
          <th key={c} className={`${TH} py-2 ${i ? "text-right" : ""}`}>
            {c}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {dong.map((r, i) => (
        <tr key={i} className="border-t border-[#EEF1EF]">
          {r.map((v, j) => (
            <td key={j} className={`${TD} py-1.5 text-[13px] ${j ? "text-right tabular-nums" : ""}`}>
              {typeof v === "number" ? v.toLocaleString("vi-VN") : v}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

// Lượt nhập / xuất theo ngày (đủ mọi ngày trong kỳ; kỳ dài hơn 92 ngày thì gộp theo tháng).
function chuoiNgay(ky: Ky, ds: { ngay: string; nhap: number; xuat: number }[]) {
  const m = new Map(ds.map((d) => [d.ngay, d]));
  const dai = (Date.parse(ky.den) - Date.parse(ky.tu)) / 86400000 > 92;
  const out: { nhan: string; nhap: number; xuat: number }[] = [];
  if (dai) {
    const thang = new Map<string, { nhan: string; nhap: number; xuat: number }>();
    for (const d of ds) {
      const k = d.ngay.slice(0, 7);
      const g = thang.get(k) || { nhan: `${Number(k.slice(5, 7))}.${k.slice(0, 4)}`, nhap: 0, xuat: 0 };
      g.nhap += d.nhap;
      g.xuat += d.xuat;
      thang.set(k, g);
    }
    for (let d = new Date(`${ky.tu.slice(0, 7)}-01T00:00:00Z`); iso(d) <= ky.den; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const k = iso(d).slice(0, 7);
      out.push(thang.get(k) || { nhan: `${Number(k.slice(5, 7))}.${k.slice(0, 4)}`, nhap: 0, xuat: 0 });
    }
    return out;
  }
  for (let d = new Date(`${ky.tu}T00:00:00Z`); iso(d) <= ky.den; d.setUTCDate(d.getUTCDate() + 1)) {
    const k = iso(d);
    const g = m.get(k);
    out.push({ nhan: `${d.getUTCDate()}.${d.getUTCMonth() + 1}`, nhap: g?.nhap || 0, xuat: g?.xuat || 0 });
  }
  return out;
}
// Ghi chú nguồn số nhập xuất SAP đã nạp (chỉ cộng vào số nhập / xuất, không đổi tồn) — chỉ khi kỳ đang xem chạm khoảng ngày SAP.
const coSap = (sap: BcSap | undefined, ky: Ky) => !!sap && sap.tu <= ky.den && sap.den >= ky.tu;
const sapNhan = (sap: BcSap | undefined, ky: Ky) => (sap && coSap(sap, ky) ? `Gồm nhập xuất SAP ${ngayVn(sap.tu)} – ${ngayVn(sap.den)}, mỗi dòng chứng từ SAP là 1 lượt.` : "");

// Tình trạng SO: màu trạng thái (giữ riêng, luôn kèm chữ).
export const SO_TT: Record<BcSoTinhTrang, { ten: string; mau: string; bg: string; fg: string }> = {
  CHO_MUA: { ten: "Chờ mua", mau: "#B42318", bg: "#FCEAE6", fg: "#B42318" },
  THIEU: { ten: "Thiếu", mau: "#D97706", bg: "#FDF1DC", fg: "#9A5B06" },
  DU_TON: { ten: "Đủ tồn", mau: "#0E7A43", bg: "#E5F3EA", fg: "#0B6B3A" },
  DA_XUAT_DU: { ten: "Đã xuất đủ", mau: "#5B6B80", bg: "#EEF1F5", fg: "#3D4A5C" },
};
const SO_TT_THU_TU: BcSoTinhTrang[] = ["CHO_MUA", "THIEU", "DU_TON", "DA_XUAT_DU"];
const TtPill = ({ tt, them }: { tt: BcSoTinhTrang; them?: string }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[13px] font-semibold" style={{ background: SO_TT[tt].bg, color: SO_TT[tt].fg }}>
    <span className="h-2 w-2 rounded-full" style={{ background: SO_TT[tt].mau }} aria-hidden />
    {SO_TT[tt].ten}
    {them}
  </span>
);

// ───────────── 1. Tổng quan ─────────────
// 20/11/2026 làm lại theo mẫu dashboard (ít chữ, dễ nhìn): thanh lọc gọn, 8 ô số to viền màu bên trái, biểu đồ trong thẻ có nút (i)
// chứa chú thích (thay cho dòng chữ dài), nút "Bảng số liệu" đổi qua lại biểu đồ / bảng.
const ngayGach = (s: string | null | undefined) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "");
const khoangNam = (m: BcTheoNam) => (m.den ? `${m.tu ? ngayVn(m.tu) : "trước"} – ${ngayVn(m.den)}` : "không có ngày nào");

const XANH_LA = "#15803D";
const CAM_DAM = "#EA580C";
function TqNhapXuat({ ky, ds, sap }: { ky: Ky; ds: { ngay: string; nhap: number; xuat: number }[]; sap?: BcSap }) {
  const data = useMemo(() => chuoiNgay(ky, ds), [ky, ds]);
  const tong = data.reduce((n, d) => n + d.nhap + d.xuat, 0);
  const nhan = data.length <= 16;
  const so = (v: unknown) => (Number(v) ? Number(v).toLocaleString("vi-VN") : "");
  return (
    <TheBD
      tieuDe="Lượt nhập và lượt xuất"
      icon={<IconArrowsExchange size={19} />}
      chuThich={`Mỗi lượt là 1 tem được nhập hoặc xuất, ${ngayVn(ky.tu)} – ${ngayVn(ky.den)}. Kỳ dài hơn 3 tháng thì gộp theo tháng. ${sapNhan(sap, ky)}`.trim()}
      phai={
        <>
          <ChuGiai mau={XANH_LA} chu="Lượt nhập" />
          <ChuGiai mau={CAM_DAM} chu="Lượt xuất" />
        </>
      }
      bang={<BangNho cot={["Ngày / tháng", "Lượt nhập", "Lượt xuất"]} dong={data.filter((d) => d.nhap || d.xuat).map((d) => [d.nhan, d.nhap, d.xuat])} />}
      className="lg:col-span-2"
    >
      {!tong && <p className="mb-1 text-[13.5px] text-[#64748B]">Chưa có lượt nhập hay xuất nào trong kỳ này.</p>}
      <div className="h-[300px]" role="img" aria-label="Biểu đồ cột lượt nhập và lượt xuất">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={3} margin={{ top: 22, right: 8, left: -4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#EEF2F6" />
            <XAxis dataKey="nhan" tick={{ fontSize: 12.5, fill: "#475569" }} tickLine={false} axisLine={{ stroke: "#CBD5E1" }} interval="preserveStartEnd" minTickGap={12} />
            <YAxis allowDecimals={false} domain={tong ? undefined : [0, 4]} tick={{ fontSize: 12, fill: "#64748B" }} tickFormatter={(v) => Number(v).toLocaleString("vi-VN")} tickLine={false} axisLine={false} width={52} />
            <Tooltip cursor={{ fill: "#F1F5F9" }} formatter={(v, ten) => [Number(v).toLocaleString("vi-VN"), ten]} />
            <Bar dataKey="nhap" name="Lượt nhập" fill={XANH_LA} radius={[5, 5, 0, 0]} maxBarSize={26}>
              {nhan && <LabelList dataKey="nhap" position="top" formatter={so} style={{ fontSize: 12, fontWeight: 700, fill: XANH_LA }} />}
            </Bar>
            <Bar dataKey="xuat" name="Lượt xuất" fill={CAM_DAM} radius={[5, 5, 0, 0]} maxBarSize={26}>
              {nhan && <LabelList dataKey="xuat" position="top" formatter={so} style={{ fontSize: 12, fontWeight: 700, fill: CAM_DAM }} />}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </TheBD>
  );
}
// Vật tư tồn kho theo năm (cột đứng): giá trị tiền với nhóm quản trị, số tem với người khác. Các cột không trùng nhau.
function TqTheoNam({ ds, xemGia }: { ds: BcTheoNam[]; xemGia: boolean }) {
  const data = ds.map((m) => ({ ...m, gt: xemGia ? m.tien || 0 : m.tem }));
  const tong = data.reduce((n, m) => n + m.gt, 0);
  const fmt = (v: number) => (xemGia ? tienGon(v) : v.toLocaleString("vi-VN"));
  return (
    <TheBD
      tieuDe="Vật tư tồn kho theo năm"
      icon={<IconCalendarStats size={19} />}
      chuThich={`${xemGia ? "Giá trị tem còn tồn" : "Số tem còn tồn"} theo ngày vào kho. ${ds.slice(0, 2).map((m) => `${m.nhan}: ${khoangNam(m)}`).join("; ")}.`}
      phai={<NhanTong chu={`Tổng: ${fmt(tong)}${xemGia ? "" : " tem"}`} />}
      bang={<BangNho cot={["Khoảng", "Từ – đến", "Số tem", ...(xemGia ? ["Giá trị (đồng)"] : [])]} dong={ds.map((m) => [m.nhan, khoangNam(m), m.tem, ...(xemGia ? [soTien(m.tien || 0)] : [])])} />}
    >
      {tong ? (
        // Cao giãn theo thẻ bên cạnh (Pareto) để 2 biểu đồ cùng đáy.
        <div className="min-h-[280px] flex-1" role="img" aria-label={`Biểu đồ cột ${xemGia ? "giá trị" : "số tem"} tồn kho theo năm`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 26, right: 8, left: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#EEF2F6" />
              <XAxis dataKey="nhan" tick={{ fontSize: 13, fill: "#334155", fontWeight: 600 }} tickLine={false} axisLine={{ stroke: "#CBD5E1" }} interval={0} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748B" }} tickLine={false} axisLine={false} width={xemGia ? 64 : 52} tickFormatter={(v) => (xemGia ? tienGon(Number(v)).replace(" đ", "") : Number(v).toLocaleString("vi-VN"))} />
              <Tooltip
                cursor={{ fill: "#F1F5F9" }}
                formatter={(v, _t, p) => [xemGia ? `${tienDu(Number(v))}, ${p.payload.tem.toLocaleString("vi-VN")} tem` : `${Number(v).toLocaleString("vi-VN")} tem`, xemGia ? "Giá trị" : "Số tem"]}
                labelFormatter={(l, p) => `${l}${p?.[0] ? ` (${khoangNam(p[0].payload as BcTheoNam)})` : ""}`}
              />
              <Bar dataKey="gt" fill={XANH_LA} radius={[6, 6, 0, 0]} maxBarSize={72}>
                <LabelList dataKey="gt" position="top" style={{ fontSize: 13, fontWeight: 800, fill: "#0F172A" }} formatter={(v) => (Number(v) ? fmt(Number(v)) : "")} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="py-10 text-center text-[14px] text-[#64748B]">Không có tem nào còn tồn.</p>
      )}
    </TheBD>
  );
}
// Tem theo trạng thái (21/11/2026, theo mẫu): vòng tròn có % tem trong kho ở giữa, dưới là 3 dòng chú giải số + %.
const phanTram = (n: number, tong: number) => (tong ? `${(Math.round((n / tong) * 1000) / 10).toLocaleString("vi-VN")}%` : "0%");
// 25/11/2026: đếm theo mã SAP (1 mã tính 1, dù có nhiều cây / nhiều tem); số tem để tham khảo ở dòng nhỏ.
function TqTrangThai({ o, nhoms }: { o: BcTongQuan["o"]; nhoms: string[] }) {
  const theoMa = o.maTrongKho !== undefined;
  const ds = [
    { ten: "Trong kho", n: theoMa ? o.maTrongKho || 0 : o.temTrongKho, mau: XANH_LA },
    { ten: "Chưa nhập kho", n: theoMa ? o.maChuaNhap || 0 : o.temChuaNhap, mau: "#F59E0B" },
    { ten: "Đã xuất hết", n: theoMa ? o.maHet || 0 : o.temHet, mau: "#CBD5E1" },
  ];
  const tong = ds.reduce((n, d) => n + d.n, 0);
  const don = theoMa ? "mã" : "tem";
  return (
    <TheBD
      tieuDe={theoMa ? "Mã SAP theo trạng thái" : "Tem theo trạng thái"}
      icon={<IconChartDonut size={19} />}
      chuThich={
        theoMa
          ? `Mỗi mã SAP tính 1, dù có nhiều cây / nhiều tem${nhomNhan(nhoms)}. Trong kho: còn ít nhất 1 tem đang tồn. Đã xuất hết: có lượt xuất từ ngày 28.11.2026 và nay hết tồn (mã cũ về 0 khi nạp tồn SAP 27.11 không tính). Chưa nhập kho: mã chỉ có tem đã in, chưa quét nhập (mã đã có tem trong kho mà in thêm tem mới vẫn tính Trong kho).`
          : `Tất cả tem đã in, tính tới hôm nay${nhomNhan(nhoms)}.`
      }
    >
      <div className="relative mx-auto h-[210px] w-[210px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={tong ? ds : [{ ten: "", n: 1, mau: "#E2E8F0" }]} dataKey="n" nameKey="ten" innerRadius={70} outerRadius={100} paddingAngle={tong ? 2 : 0} stroke="none" isAnimationActive={false}>
              {(tong ? ds : [{ mau: "#E2E8F0" }]).map((d, i) => (
                <Cell key={i} fill={d.mau} />
              ))}
            </Pie>
            {tong > 0 && <Tooltip formatter={(v, ten) => [`${Number(v).toLocaleString("vi-VN")} ${don}`, ten]} />}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[30px] font-extrabold leading-none tabular-nums text-[#0F172A]">{phanTram(ds[0].n, tong)}</span>
          <span className="mt-1 text-[12.5px] font-bold text-[#15803D]">trong kho</span>
          <span className="text-[12px] text-[#64748B]">
            {tong.toLocaleString("vi-VN")} {don}
          </span>
        </div>
      </div>
      <div className="mt-4 space-y-1.5">
        {ds.map((d) => (
          <div key={d.ten} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-[#F8FAFC]">
            <span className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: d.mau }} />
            <span className="flex-1 text-[14px] font-semibold text-[#334155]">{d.ten}</span>
            <span className="text-[15px] font-extrabold tabular-nums text-[#0F172A]">{d.n.toLocaleString("vi-VN")}</span>
            <span className={`${CODE} w-14 text-right text-[12.5px] text-[#64748B]`}>{phanTram(d.n, tong)}</span>
          </div>
        ))}
      </div>
    </TheBD>
  );
}

// Sức khỏe kho (21/11/2026, theo mẫu radar): mỗi trục là % đạt của một tiêu chí, điểm = trung bình các trục.
function TqSucKhoe({ d }: { d: BcTongQuan }) {
  const o = d.o;
  const t = d.tien;
  const ti = (a: number, b: number) => (b > 0 ? Math.max(0, Math.min(100, Math.round((a / b) * 100))) : 100);
  // 28/11/2026: 2 trục đầu đếm theo mã SAP (máy chủ cũ: theo tem).
  const theoMa = o.maTrongKho !== undefined && o.maCoViTri !== undefined;
  const maTk = o.maTrongKho || 0;
  const daNhap = theoMa ? maTk + (o.maHet || 0) : o.temTrongKho + o.temHet;
  const chuaNhap = theoMa ? o.maChuaNhap || 0 : o.temChuaNhap;
  const tongKe = d.theoKe.reduce((n, k) => n + k.n, 0);
  const khongVt = d.theoKe.find((k) => !k.ke)?.n || 0;
  const s = d.soTheoTinhTrang;
  const truc = [
    { ten: "Đã nhập kho", v: ti(daNhap, daNhap + chuaNhap), y: theoMa ? "Mã SAP đã có tem quét nhập kho." : "Tem đã in đã được quét nhập kho." },
    theoMa
      ? { ten: "Có vị trí kệ", v: ti(o.maCoViTri || 0, maTk), y: "Mã đang tồn có tem ghi vị trí kệ." }
      : { ten: "Có vị trí kệ", v: ti(tongKe - khongVt, tongKe), y: "Tem đang tồn đã có vị trí kệ." },
    ...(o.temTren12 !== undefined ? [{ ten: "Tồn dưới 12 tháng", v: ti(o.temTrongKho - o.temTren12, o.temTrongKho), y: "Tem đang tồn vào kho chưa quá 12 tháng." }] : []),
    // Chưa có SO nào (chưa có yêu cầu xuất được duyệt) thì bỏ trục này, không hiện 100% (27/11/2026).
    ...(o.soTong > 0 ? [{ ten: "SO đủ vật tư", v: ti((s.DU_TON || 0) + (s.DA_XUAT_DU || 0), o.soTong), y: "SO đủ tồn hoặc đã xuất đủ." }] : []),
    ...(t ? [{ ten: "Tem có giá", v: ti(o.temTrongKho - t.temChuaGia, o.temTrongKho), y: "Tem đang tồn có giá MB52 / chứng từ." }] : []),
  ];
  const diem = Math.round(truc.reduce((n, x) => n + x.v, 0) / truc.length);
  const chuMau = diem >= 80 ? "#166534" : diem >= 60 ? "#A16207" : "#B91C1C";
  return (
    <TheBD
      tieuDe="Sức khỏe kho"
      icon={<IconHeartbeat size={19} />}
      chuThich={
        <>
          Mỗi trục là % đạt của 1 tiêu chí (100% là tốt nhất), điểm là trung bình các trục.
          {truc.map((x) => (
            <span key={x.ten} className="block">
              • {x.ten}: {x.y}
            </span>
          ))}
        </>
      }
      bang={<BangNho cot={["Tiêu chí", "Đạt"]} dong={truc.map((x) => [x.ten, `${x.v}%`])} />}
    >
      <div className="h-[250px]" role="img" aria-label={`Biểu đồ mạng nhện sức khỏe kho, ${diem} trên 100 điểm`}>
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={truc} outerRadius={truc.length <= 3 ? "56%" : "64%"} margin={{ top: 14, right: 56, bottom: 14, left: 56 }}>
            <PolarGrid stroke="#E2E8F0" />
            <PolarAngleAxis
              dataKey="ten"
              tick={(p) => {
                const { x, y, payload, textAnchor } = p as unknown as { x: number; y: number; payload: { value: string }; textAnchor: "start" | "middle" | "end" };
                const v = truc.find((t) => t.ten === payload.value)?.v ?? 0;
                return (
                  <text x={x} y={y} textAnchor={textAnchor} fontSize={12} fontWeight={600} fill="#334155">
                    <tspan x={x} dy={y < 120 ? -8 : 4}>
                      {payload.value}
                    </tspan>
                    <tspan x={x} dy={14} fontWeight={800} fill={v >= 80 ? "#166534" : v >= 60 ? "#A16207" : "#B91C1C"}>
                      {v}%
                    </tspan>
                  </text>
                );
              }}
            />
            <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
            <Radar dataKey="v" stroke="#166534" strokeWidth={2.5} fill="#22C55E" fillOpacity={0.22} dot={{ r: 4, fill: "#166534", strokeWidth: 0 }} isAnimationActive={false} />
            <Tooltip formatter={(v) => [`${v}%`, "Đạt"]} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-center text-[14px] font-bold" style={{ color: chuMau }}>
        Điểm sức khỏe kho: {diem} / 100
      </p>
    </TheBD>
  );
}

// Tem còn tồn theo kệ (21/11/2026, theo mẫu): cột đứng, màu đậm dần theo số tem; "chưa có vị trí" màu xám.
const tronMau = (a: string, b: string, t: number) => {
  const h = (x: string, i: number) => parseInt(x.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(h(a, i) + (h(b, i) - h(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
};
// 28/11/2026: theo mã SAP khi máy chủ trả maCoViTri (n = số mã đang tồn ở kệ; 1 mã nằm 2 kệ tính ở cả 2), máy chủ cũ: theo tem.
function TqTheoKe({ ds, tongMa }: { ds: BcTongQuan["theoKe"]; tongMa?: number }) {
  const theoMa = tongMa !== undefined;
  const don = theoMa ? "mã" : "tem";
  const tong = theoMa ? tongMa : ds.reduce((n, k) => n + k.n, 0);
  const chuaVt = ds.find((k) => !k.ke)?.n || 0;
  const data = ds.filter((k) => k.ke).slice(0, 14).map((k) => ({ ke: k.ke, n: k.n }));
  const max = Math.max(1, ...data.map((x) => x.n));
  return (
    <TheBD
      tieuDe={theoMa ? "Mã tồn theo kệ" : "Tem tồn theo kệ"}
      icon={<IconBuildingWarehouse size={19} />}
      chuThich={
        theoMa
          ? `${data.length} kệ nhiều mã còn tồn nhất, tổng ${tong.toLocaleString("vi-VN")} mã đang tồn. Mỗi kệ đếm số mã SAP có tem còn tồn ở kệ đó (1 mã nằm 2 kệ thì tính ở cả 2). Chưa có vị trí: mã có tem còn tồn chưa ghi kệ, gồm mã chỉ có tồn SAP chưa có tem. Màu càng đậm càng nhiều mã. Bấm Bảng số liệu để xem đủ các kệ.`
          : `${data.length} kệ nhiều tem còn tồn nhất, tổng ${tong.toLocaleString("vi-VN")} tem đang tồn (gồm tem chưa có vị trí). Màu càng đậm càng nhiều tem. Bấm Bảng số liệu để xem đủ các kệ.`
      }
      bang={<BangNho cot={["Kệ", theoMa ? "Số mã" : "Số tem"]} dong={ds.map((k) => [k.ke || "Chưa có vị trí", k.n])} />}
    >
      <div className="mb-1 flex flex-wrap items-center gap-2 text-[12px] font-semibold text-[#64748B]">
        Ít
        <span className="h-2 w-24 rounded-full bg-[linear-gradient(90deg,#BBF7D0,#166534)]" />
        Nhiều
        {chuaVt > 0 && (
          <span className="ml-auto rounded-md border border-dashed border-[#CBD5E1] px-2 py-0.5 text-[#475569]">
            Chưa có vị trí: <b className="text-[#0F172A]">{chuaVt.toLocaleString("vi-VN")}</b> {don}
          </span>
        )}
      </div>
      {data.length ? (
        <div className="h-[290px]" role="img" aria-label={`Biểu đồ cột số ${don} còn tồn theo kệ`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 22, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#EEF2F6" />
              <XAxis dataKey="ke" tick={{ fontSize: 11.5, fill: "#334155", fontWeight: 700 }} tickLine={false} axisLine={{ stroke: "#CBD5E1" }} interval={0} tickFormatter={(v) => (String(v).length > 7 ? `${String(v).slice(0, 6)}…` : v)} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11.5, fill: "#64748B" }} tickLine={false} axisLine={false} width={40} tickFormatter={(v) => Number(v).toLocaleString("vi-VN")} />
              <Tooltip cursor={{ fill: "#F1F5F9" }} formatter={(v) => [`${Number(v).toLocaleString("vi-VN")} ${don}`, "Còn tồn"]} />
              <Bar dataKey="n" radius={[6, 6, 0, 0]} maxBarSize={30}>
                {data.map((x) => (
                  <Cell key={x.ke} fill={tronMau("#BBF7D0", "#166534", 0.15 + 0.85 * (x.n / max))} />
                ))}
                <LabelList dataKey="n" position="top" style={{ fontSize: 11.5, fontWeight: 800, fill: "#166534" }} formatter={(v) => Number(v).toLocaleString("vi-VN")} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="py-10 text-center text-[14px] text-[#64748B]">Không có tem nào còn tồn.</p>
      )}
    </TheBD>
  );
}

// Pareto ABC 80/20 (21/11/2026, theo mẫu): 3 ô nhóm A / B / C + cột 10 mã lớn nhất và đường % cộng dồn.
const LOP_ABC = [
  { k: "A", mo: "80% đầu", mau: "#166534", nen: "#F0FDF4", vien: "#BBF7D0" },
  { k: "B", mo: "15% tiếp", mau: "#A16207", nen: "#FFFBEB", vien: "#FDE68A" },
  { k: "C", mo: "5% cuối", mau: "#475569", nen: "#F8FAFC", vien: "#E2E8F0" },
] as const;
function TqPareto({ p }: { p: BcPareto }) {
  const tien = p.theo === "tien";
  const fmt = (v: number) => (tien ? tienGon(v) : `${v.toLocaleString("vi-VN")} tem`);
  return (
    <TheBD
      tieuDe="Pareto ABC tồn kho"
      icon={<IconChartLine size={19} />}
      chuThich={
        <>
          Cho biết {tien ? "tiền tồn kho" : "tem tồn kho"} dồn vào bao nhiêu mã. Xếp {p.soMa.toLocaleString("vi-VN")} mã đang tồn theo {tien ? "giá trị tồn cuối kỳ (giá MB52)" : "số tem đang tồn"}, lớn trước:
          <span className="block">• Nhóm A: số ít mã chiếm 80% đầu, cần theo dõi sát, ưu tiên xuất / kiểm kê.</span>
          <span className="block">• Nhóm B: các mã chiếm 15% tiếp theo.</span>
          <span className="block">• Nhóm C: rất nhiều mã nhưng chỉ chiếm 5% cuối, có thể gom ô kệ.</span>
          <span className="block">Cột xanh: 10 mã lớn nhất. Đường cam: % cộng dồn (ví dụ 71% = 10 mã này chiếm 71% tổng).</span>
        </>
      }
      bang={<BangNho cot={["Mã SAP", "Tên", tien ? "Giá trị" : "Số tem", "% cộng dồn"]} dong={p.top.map((x) => [x.ma, x.ten, tien ? soTien(x.gt) : x.gt, `${x.lk}%`])} />}
    >
      <div className="grid grid-cols-3 gap-2.5">
        {LOP_ABC.map((l) => {
          const x = p.lop[l.k];
          return (
            <div key={l.k} className="rounded-xl border px-3 py-2.5" style={{ background: l.nen, borderColor: l.vien }}>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[12.5px] font-extrabold uppercase tracking-wide" style={{ color: l.mau }}>
                  Nhóm {l.k}
                </span>
                <span className="rounded-md px-1.5 py-0.5 text-[11.5px] font-bold text-white" style={{ background: l.mau }}>
                  {p.soMa ? Math.round((x.ma / p.soMa) * 100) : 0}% mã
                </span>
              </div>
              <div className="mt-1 truncate text-[19px] font-extrabold tabular-nums text-[#0F172A]" title={tien ? tienDu(x.gt) : undefined}>
                {fmt(x.gt)}
              </div>
              <div className="text-[12px] text-[#64748B]">
                {x.ma.toLocaleString("vi-VN")} mã · {l.mo}
              </div>
            </div>
          );
        })}
      </div>
      {p.top.length ? (
        <div className="mt-4 h-[250px]" role="img" aria-label="Biểu đồ Pareto 10 mã tồn lớn nhất">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={p.top} margin={{ top: 22, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#EEF2F6" />
              <XAxis dataKey="ma" tick={{ fontSize: 10.5, fill: "#475569", fontWeight: 600 }} tickLine={false} axisLine={{ stroke: "#CBD5E1" }} interval={0} tickFormatter={(v) => String(v).slice(-6)} />
              <YAxis yAxisId="gt" tick={{ fontSize: 11.5, fill: "#64748B" }} tickLine={false} axisLine={false} width={tien ? 58 : 44} tickFormatter={(v) => (tien ? tienGon(Number(v)).replace(" đ", "") : Number(v).toLocaleString("vi-VN"))} />
              <YAxis yAxisId="lk" orientation="right" domain={[0, 100]} tick={{ fontSize: 11.5, fill: "#B45309" }} tickLine={false} axisLine={false} width={36} tickFormatter={(v) => `${v}%`} />
              <Tooltip
                cursor={{ fill: "#F1F5F9" }}
                formatter={(v, ten) => (ten === "% cộng dồn" ? [`${v}%`, ten] : [tien ? tienDu(Number(v)) : `${Number(v).toLocaleString("vi-VN")} tem`, ten])}
                labelFormatter={(l, pl) => `${l}${pl?.[0] ? ` · ${(pl[0].payload as BcPareto["top"][number]).ten}` : ""}`}
              />
              <Bar yAxisId="gt" dataKey="gt" name={tien ? "Giá trị tồn" : "Số tem"} fill="#166534" radius={[5, 5, 0, 0]} maxBarSize={34} />
              <Line yAxisId="lk" dataKey="lk" name="% cộng dồn" stroke="#F59E0B" strokeWidth={2.5} dot={{ r: 4, fill: "#F59E0B", stroke: "#fff", strokeWidth: 1.5 }} isAnimationActive={false}>
                <LabelList dataKey="lk" position="top" style={{ fontSize: 11, fontWeight: 700, fill: "#B45309" }} formatter={(v) => `${v}%`} />
              </Line>
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="py-10 text-center text-[14px] text-[#64748B]">Chưa có số liệu.</p>
      )}
    </TheBD>
  );
}

// SO theo tình trạng (21/11/2026): 1 thanh tỷ lệ chia màu + 4 ô số nhỏ.
function TqSo({ s, tong }: { s: Record<BcSoTinhTrang, number>; tong: number }) {
  return (
    <TheBD
      tieuDe="SO theo tình trạng vật tư"
      icon={<IconListCheck size={19} />}
      chuThich={`${tong.toLocaleString("vi-VN")} SO có yêu cầu xuất đã duyệt. Chờ mua: có mã hết tồn, không có hàng đang về. Thiếu: tồn ít hơn số còn cần.`}
      phai={<NhanTong chu={`${tong.toLocaleString("vi-VN")} SO`} mau="xam" />}
    >
      <div className="flex h-5 overflow-hidden rounded-full bg-[#F1F5F9]" role="img" aria-label="Tỷ lệ SO theo tình trạng">
        {SO_TT_THU_TU.map((k) =>
          s[k] ? <div key={k} className="h-full" style={{ width: `${(s[k] / Math.max(1, tong)) * 100}%`, background: SO_TT[k].mau }} title={`${SO_TT[k].ten}: ${s[k]}`} /> : null
        )}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        {SO_TT_THU_TU.map((k) => (
          <div key={k} className="flex items-center gap-3 rounded-xl border border-[#EEF2F6] bg-[#FBFCFD] px-3 py-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: SO_TT[k].bg, color: SO_TT[k].mau }}>
              {SO_ICON[k]}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-[#475569]">{SO_TT[k].ten}</span>
              <span className="text-[22px] font-extrabold leading-tight tabular-nums text-[#0F172A]">{(s[k] || 0).toLocaleString("vi-VN")}</span>
            </span>
            <span className={`${CODE} text-[12.5px] text-[#64748B]`}>{phanTram(s[k] || 0, tong)}</span>
          </div>
        ))}
      </div>
    </TheBD>
  );
}
const SO_ICON: Record<BcSoTinhTrang, React.ReactNode> = {
  CHO_MUA: <IconShoppingCart size={20} />,
  THIEU: <IconAlertCircle size={20} />,
  DU_TON: <IconCircleCheck size={20} />,
  DA_XUAT_DU: <IconPackageExport size={20} />,
};

export function KhoBaoCaoTongQuan() {
  const [ky, setKy] = useKy();
  const [nhoms, setNhoms] = useNhom();
  const [d, setD] = useState<BcTongQuan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dangTai, setDangTai] = useState(false);
  const load = useCallback(() => {
    setDangTai(true);
    fetchBcTongQuan(ky.tu, ky.den, nhoms)
      .then((r) => {
        setD(r);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được báo cáo"))
      .finally(() => setDangTai(false));
  }, [ky, nhoms]);
  useEffect(load, [load]);
  const o = d?.o;
  const t = d?.tien;
  const sapCo = !!d && coSap(d.sap, ky);
  const tien = (v: number | undefined) => (v === undefined ? undefined : tienGon(v));
  const dem = (v: number | undefined) => (v === undefined ? undefined : v.toLocaleString("vi-VN"));
  const IC = 20;
  return (
    <div className="space-y-5">
      {/* Thanh lọc: kỳ nhanh + từ ngày → đến ngày + nhóm vật tư */}
      <ThanhLoc
        ky={ky}
        onKy={setKy}
        kyNhanh={KY_NHANH}
        kyMin={BC_TU}
        nhoms={nhoms}
        onNhoms={setNhoms}
        phai={
          <>
            {t && (
              <span className={NHAN_LOC}>
                Giá MB52
                <ChuThich sang
                  chu={
                    <>
                      Giá trị tiền theo giá file MB52{t.giaNgay ? ` ngày ${ngayVn(t.giaNgay)}` : ""}, đơn vị đồng. Hàng ô trên theo kỳ chọn, hàng dưới tính tới hôm nay.{" "}
                      {t.temChuaGia > 0 && <>{t.temChuaGia.toLocaleString("vi-VN")} tem đang tồn chưa có giá được tính 0 đồng. </>}
                      Mã chưa có trong MB52 lấy đơn giá trên chứng từ NCU{t.tyGia ? `, USD đổi theo tỷ giá ${t.tyGia.toLocaleString("vi-VN")} đồng` : ", dòng USD chưa tính được vì chưa nhập tỷ giá (Cài đặt)"}.
                      {sapCo && d?.sap && ` Nhập, xuất trong kỳ gồm chứng từ SAP ${ngayVn(d.sap.tu)} – ${ngayVn(d.sap.den)}; số SAP không cộng trừ vào tồn.`}
                    </>
                  }
                />
              </span>
            )}
            <button type="button" onClick={load} disabled={dangTai} className={NUT_LOC}>
              <IconRefresh size={16} className={dangTai ? "animate-spin text-[#B9DB6E]" : "text-[#B9DB6E]"} /> Làm mới
            </button>
          </>
        }
      />
      {error && <Bao loi>{error}</Bao>}

      {/* 8 ô số */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {t || !d ? (
          <>
            <OSo nhan="Tồn đầu kỳ" so={tien(t?.tonDau)} title={t ? tienDu(t.tonDau) : undefined} mau="duong" icon={<IconArchive size={IC} />} the={d ? ngayGach(d.tu) : undefined} />
            <OSo nhan="Nhập trong kỳ" so={tien(t?.nhap)} title={t ? tienDu(t.nhap) : undefined} mau="la" icon={<IconArrowDownLeft size={IC} />} the={d ? (t && Math.abs(t.dieuChinh || 0) >= 1 ? `+ Nhập kho · Điều chỉnh ${tien(t.dieuChinh)}` : `+ Nhập kho${sapCo ? " & SAP" : ""}`) : undefined}
              chuThich={
                t && Math.abs(t.dieuChinh || 0) >= 1
                  ? `Chỉ tính nhập thật. Điều chỉnh ${tienDu(t.dieuChinh || 0)}: nạp tồn SAP làm tồn đầu kỳ, sửa số tổng của mã trên app, thay tem (tem cũ về 0, tem mới quét nhập bù lại). Tồn đầu / cuối kỳ đã tính đủ.`
                  : undefined
              }
            />
            <OSo nhan="Xuất trong kỳ" so={tien(t?.xuat)} title={t ? tienDu(t.xuat) : undefined} mau="cam" icon={<IconArrowUpRight size={IC} />} the={d ? `− Xuất kho${sapCo ? " & SAP" : ""}` : undefined} />
            <OSo nhan="Tồn cuối kỳ" so={tien(t?.tonCuoi)} title={t ? tienDu(t.tonCuoi) : undefined} mau="tim" icon={<IconDatabase size={IC} />} the={d ? ngayGach(d.den) : undefined} />
            <OSo nhan="Chờ nhập kho" so={tien(t?.choNhap)} title={t ? tienDu(t.choNhap) : undefined} mau="vang" icon={<IconClock size={IC} />} the={d ? "Chưa nhập / in tem" : undefined} />
            <OSo nhan="Yêu cầu chờ duyệt" so={tien(t?.ycChoDuyet)} title={t ? tienDu(t.ycChoDuyet) : undefined} mau="xam" icon={<IconFileSearch size={IC} />} the={t ? (t.ycChoDuyet ? "Cần duyệt" : "Đã xử lý hết") : undefined} />
            <OSo nhan="Thiếu theo SO" so={tien(t?.thieuSo)} title={t ? tienDu(t.thieuSo) : undefined} mau="hong" icon={<IconAlertCircle size={IC} />} the={t ? (t.thieuSo ? "Cần mua thêm" : "Đủ đáp ứng SO") : undefined} theMau={t && !t.thieuSo ? "la" : undefined} />
            <OSo nhan="Tồn trên 12 tháng" so={tien(t?.tonTren12)} title={t ? tienDu(t.tonTren12) : undefined} mau="do" icon={<IconAlertTriangle size={IC} />} the={d ? "Cảnh báo tồn lâu" : undefined} />
          </>
        ) : (
          <>
            {/* 28/11/2026: ô đếm theo mã SAP (1 mã tính 1), khớp vòng tròn "Mã SAP theo trạng thái". */}
            <OSo nhan="Tổng mã" so={o ? dem((o.maTrongKho ?? 0) + (o.maChuaNhap ?? 0) + (o.maHet ?? 0)) : undefined} mau="duong" icon={<IconPackages size={IC} />} the="Hiện tại" />
            <OSo nhan="Mã đang có tồn" so={dem(o?.maTrongKho ?? o?.maCoTon)} mau="la" icon={<IconArchive size={IC} />} the="Hiện tại" />
            <OSo nhan="Mã chưa nhập kho" so={dem(o?.maChuaNhap)} mau="vang" icon={<IconClock size={IC} />} the="Chỉ có tem in rồi" />
            <OSo nhan="Mã đã xuất hết" so={dem(o?.maHet)} mau="tim" icon={<IconDatabase size={IC} />} the="Từ 28.11.2026" />
            <OSo nhan="Lượt nhập" so={dem(o?.luotNhap)} mau="la" icon={<IconArrowDownLeft size={IC} />} the="Trong kỳ" />
            <OSo nhan="Lượt xuất" so={dem(o?.luotXuat)} mau="cam" icon={<IconArrowUpRight size={IC} />} the="Trong kỳ" />
            <OSo nhan="Yêu cầu chờ duyệt" so={dem(o?.ycChoDuyet)} mau="xam" icon={<IconFileSearch size={IC} />} the={o?.ycChoDuyet ? "Cần duyệt" : "Đã xử lý hết"} />
            <OSo nhan="SO thiếu / chờ mua" so={o ? dem(o.soThieu + o.soChoMua) : undefined} mau="hong" icon={<IconAlertCircle size={IC} />} the={o && o.soThieu + o.soChoMua ? "Cần xử lý" : "Đủ đáp ứng SO"} theMau={o && !(o.soThieu + o.soChoMua) ? "la" : undefined} />
          </>
        )}
      </div>

      {!d && !error && <Spin />}
      {d && (
        <>
          {/* Hàng 1 (theo mẫu): trạng thái tem · sức khỏe kho · tồn theo kệ */}
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2 xl:grid-cols-3">
            <TqTrangThai o={d.o} nhoms={nhoms} />
            <TqSucKhoe d={d} />
            <div className="lg:col-span-2 xl:col-span-1">
              <TqTheoKe ds={d.theoKe} tongMa={d.o.maCoViTri !== undefined ? d.o.maTrongKho : undefined} />
            </div>
          </div>
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            {d.pareto && <TqPareto p={d.pareto} />}
            <TqTheoNam ds={d.theoNam} xemGia={d.xemGia} />
            <TqNhapXuat ky={ky} ds={d.theoNgay} sap={d.sap} />
            <TheBD
              tieuDe="Top 10 mã xuất nhiều nhất"
              icon={<IconTrendingUp size={19} />}
              chuThich={d.topXuatDuPhong ? `Chưa có lượt xuất nào trong kỳ ${ngayVn(ky.tu)} – ${ngayVn(ky.den)}; đang hiện 10 mã nhiều tem đang tồn nhất.` : `Số lượt xuất trong kỳ ${ngayVn(ky.tu)} – ${ngayVn(ky.den)}.`}
              phai={<NhanTong chu={d.topXuatDuPhong ? "Theo tem đang tồn" : "Theo lượt xuất"} mau="cam" />}
              bang={<BangNho cot={["Mã SAP", "Tên", "Lượt"]} dong={d.topXuat.map((m) => [m.ma, m.ten, m.luot])} />}
            >
              <ThanhGon donVi="lượt" mau={CAM_DAM} rong={118} ds={d.topXuat.map((m) => ({ khoa: m.ma, nhan: <span className={`${CODE} font-bold text-[#0F172A]`} title={m.ten}>{m.ma}</span>, n: m.luot }))} />
            </TheBD>
            <TqSo s={d.soTheoTinhTrang} tong={d.o.soTong} />
          </div>
        </>
      )}
    </div>
  );
}

// ───────────── 2. Xuất nhập tồn ─────────────
const GIOI_HAN = 500;
// Giá trị = số lượng × đơn giá; chưa có giá (null / 0) → null (hiện "–"). Nhập / xuất trong kỳ dùng gtNhap / gtXuat của máy chủ
// (lượt app × đơn giá + thành tiền chứng từ SAP).
const giaTri = (sl: number, gia: number | null | undefined) => (gia ? sl * gia : null);
const gtNhapXuat = (sl: number, gt: number | undefined, gia: number | null | undefined) => (gt ? gt : giaTri(sl, gia));
export function KhoBaoCaoXnt() {
  const [ky, setKy] = useKy();
  const [nhoms, setNhoms] = useNhom();
  const [ds, setDs] = useState<BcXntDong[] | null>(null);
  const [xemGia, setXemGia] = useState(false);
  const [sap, setSap] = useState<BcSap>(null);
  const [ngay, setNgay] = useState<BcTongQuan["theoNgay"]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [chiPhatSinh, setChiPhatSinh] = useState(false);
  const [mo, setMo] = useState<string | null>(null);
  const [dangTai, setDangTai] = useState(false);
  const [excel, setExcel] = useState(false);
  // Bảng: mỗi lúc chỉ hiện cột số lượng hoặc cột giá trị (21/11/2026, bớt chữ).
  const [xemTien, setXemTien] = useState(false);
  const load = useCallback(() => {
    setDangTai(true);
    setMo(null);
    Promise.all([fetchBcXnt(ky.tu, ky.den, nhoms), fetchBcTheoNgay(ky.tu, ky.den, nhoms)])
      .then(([x, t]) => {
        setDs(x.dong);
        setXemGia(x.xemGia);
        setSap(x.sap);
        setNgay(t);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được báo cáo"))
      .finally(() => setDangTai(false));
  }, [ky, nhoms]);
  useEffect(load, [load]);
  const tim = q.trim().toUpperCase();
  const shown = useMemo(
    () => (ds || []).filter((d) => (!chiPhatSinh || d.luotNhap || d.luotXuat) && (!tim || d.ma.includes(tim) || d.ten.toUpperCase().includes(tim))),
    [ds, chiPhatSinh, tim]
  );
  const all = ds || [];
  const top = useMemo(
    () =>
      [...all]
        .filter((d) => d.luotNhap + d.luotXuat)
        .sort((a, b) => b.luotNhap + b.luotXuat - (a.luotNhap + a.luotXuat))
        .slice(0, 10),
    [all]
  );
  // Kỳ không có lượt nào: vẫn vẽ 10 mã nhiều tem nhất với 0 lượt.
  const topHien = top.length ? top : [...all].sort((a, b) => b.soTem - a.soTem).slice(0, 10);
  const tien = xemGia && xemTien;
  // 25/11/2026: cột Điều chỉnh (thay tem) chỉ hiện khi kỳ đang xem có điều chỉnh.
  const coDc = shown.some((d) => Math.abs(d.dieuChinh || 0) >= 0.0005);
  const tongGt = useMemo(() => {
    const c = (f: (d: BcXntDong) => number) => shown.reduce((n, d) => n + (giaTri(f(d), d.gia) || 0), 0);
    const g = (f: (d: BcXntDong) => number | null) => shown.reduce((n, d) => n + (f(d) || 0), 0);
    return {
      dau: c((d) => d.tonDau),
      nhap: g((d) => gtNhapXuat(d.nhap, d.gtNhap, d.gia)),
      xuat: g((d) => gtNhapXuat(d.xuat, d.gtXuat, d.gia)),
      dc: g((d) => (d.dieuChinh ? gtNhapXuat(d.dieuChinh, d.gtDieuChinh, d.gia) : 0)),
      cuoi: c((d) => d.tonCuoi),
      chuaGia: shown.filter((d) => !d.gia).length,
    };
  }, [shown]);
  async function taiExcel() {
    setExcel(true);
    try {
      const XLSX = await import("xlsx");
      const tien = (sl: number, gia: number | null | undefined) => {
        const v = giaTri(sl, gia);
        return v === null ? null : Math.round(v);
      };
      const rows: Record<string, string | number | null>[] = shown.map((d) => ({
        "Mã SAP": d.ma,
        "Nhóm vật tư": tenNhomVt(nhomVatTu(d.ma)),
        "Tên vật tư": d.ten,
        ĐVT: d.dvt,
        "Số tem": d.soTem,
        "Tồn đầu kỳ": d.tonDau,
        "Nhập trong kỳ": d.nhap,
        "Xuất trong kỳ": d.xuat,
        ...(coDc ? { "Điều chỉnh": d.dieuChinh || 0 } : {}),
        "Tồn cuối kỳ": d.tonCuoi,
        "Lượt nhập": d.luotNhap,
        "Lượt xuất": d.luotXuat,
        ...(xemGia
          ? {
              "Đơn giá (đồng)": d.gia ? Math.round(d.gia * 100) / 100 : null,
              "Giá trị tồn đầu": tien(d.tonDau, d.gia),
              "Giá trị nhập": d.nhap ? Math.round(gtNhapXuat(d.nhap, d.gtNhap, d.gia) || 0) || null : 0,
              "Giá trị xuất": d.xuat ? Math.round(gtNhapXuat(d.xuat, d.gtXuat, d.gia) || 0) || null : 0,
              ...(coDc ? { "Giá trị điều chỉnh": d.dieuChinh ? Math.round(gtNhapXuat(d.dieuChinh, d.gtDieuChinh, d.gia) || 0) || null : 0 } : {}),
              "Giá trị tồn cuối": tien(d.tonCuoi, d.gia),
            }
          : {}),
      }));
      if (xemGia)
        rows.push({
          "Mã SAP": "Tổng",
          "Tên vật tư": tongGt.chuaGia ? `${tongGt.chuaGia} mã chưa có giá, tính 0 đồng` : "",
          "Giá trị tồn đầu": Math.round(tongGt.dau),
          "Giá trị nhập": Math.round(tongGt.nhap),
          "Giá trị xuất": Math.round(tongGt.xuat),
          ...(coDc ? { "Giá trị điều chỉnh": Math.round(tongGt.dc) } : {}),
          "Giá trị tồn cuối": Math.round(tongGt.cuoi),
        });
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = [13, 12, 42, 6, 8, 12, 13, 13, 12, 10, 10, ...(xemGia ? [13, 15, 15, 15, 15] : [])].map((wch) => ({ wch }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Xuất nhập tồn");
      XLSX.writeFile(wb, `Xuat nhap ton ${ngayVn(ky.tu)} - ${ngayVn(ky.den)}${nhoms.length ? ` ${nhoms.map(tenNhomVt).join(" ")}` : ""}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xuất được file Excel");
    } finally {
      setExcel(false);
    }
  }
  return (
    <div className="space-y-4">
      <ThanhLoc
        ky={ky}
        onKy={setKy}
        kyNhanh={KY_NHANH}
        kyMin={BC_TU}
        nhoms={nhoms}
        onNhoms={setNhoms}
        phai={
          <>
            <span className={NHAN_LOC}>
              Cách tính
              <ChuThich sang chu={`Từng mã: tồn đầu kỳ, nhập, xuất trong kỳ, tồn cuối kỳ${xemGia ? " (số lượng và giá trị theo giá MB52)" : ""}. Bấm 1 mã để xem lịch sử nhập, xuất.${
            sap && coSap(sap, ky) ? ` Nhập, xuất gồm chứng từ SAP ${ngayVn(sap.tu)} – ${ngayVn(sap.den)}, chỉ để báo cáo: tồn đầu, tồn cuối vẫn theo tem.` : ""
          }`} />
            </span>
            <button type="button" onClick={load} disabled={dangTai} className={NUT_LOC}>
              <IconRefresh size={16} className={dangTai ? "animate-spin text-[#B9DB6E]" : "text-[#B9DB6E]"} /> Làm mới
            </button>
            <button type="button" onClick={taiExcel} disabled={excel || !shown.length} className={NUT_LOC}>
              {excel ? <IconLoader2 size={16} className="animate-spin" /> : <IconFileSpreadsheet size={16} className="text-[#B9DB6E]" />} Tải Excel
            </button>
          </>
        }
      />
      {error && <Bao loi>{error}</Bao>}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <OSo nhan="Mã có tồn / phát sinh" so={ds ? all.length.toLocaleString("vi-VN") : undefined} mau="duong" icon={<IconPackages size={20} />} the="Trong kỳ chọn" />
        <OSo nhan="Mã có nhập, xuất" so={ds ? all.filter((d) => d.luotNhap || d.luotXuat).length.toLocaleString("vi-VN") : undefined} mau="la" icon={<IconArrowDownLeft size={20} />} the="Có phát sinh" />
        <OSo nhan="Lượt nhập / xuất" so={ds ? all.reduce((n, d) => n + d.luotNhap + d.luotXuat, 0).toLocaleString("vi-VN") : undefined} mau="cam" icon={<IconArrowUpRight size={20} />} the="Tổng lượt" />
        <OSo nhan="Mã hết tồn cuối kỳ" so={ds ? all.filter((d) => Math.abs(d.tonCuoi) < 0.0005).length.toLocaleString("vi-VN") : undefined} mau="do" icon={<IconAlertTriangle size={20} />} the="Tồn cuối = 0" />
      </div>
      {ds && (
        <div className="grid gap-4 lg:grid-cols-2">
          <TqNhapXuat ky={ky} ds={ngay} sap={sap} />
          {/* 21/11/2026: cột đứng nhập (xanh) / xuất (cam) từng mã, số trên đầu cột (thay thanh ngang chồng màu khó đọc) */}
          <TheBD
            tieuDe="10 mã nhập, xuất nhiều nhất"
            icon={<IconTrendingUp size={19} />}
            chuThich={top.length ? `Số lượt nhập và lượt xuất trong kỳ ${ngayVn(ky.tu)} – ${ngayVn(ky.den)}, 10 mã nhiều lượt nhất.` : "Chưa có lượt nhập hay xuất nào trong kỳ; đang hiện 10 mã nhiều tem nhất."}
            phai={
              <>
                <ChuGiai mau={XANH_LA} chu="Lượt nhập" />
                <ChuGiai mau={CAM_DAM} chu="Lượt xuất" />
              </>
            }
            bang={<BangNho cot={["Mã SAP", "Tên", "Lượt nhập", "Lượt xuất"]} dong={topHien.map((d) => [d.ma, d.ten, d.luotNhap, d.luotXuat])} />}
            className="lg:col-span-2"
          >
            {topHien.length ? (
              <div className="h-[300px]" role="img" aria-label="Biểu đồ cột lượt nhập, lượt xuất 10 mã nhiều nhất">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topHien} barGap={3} margin={{ top: 22, right: 8, left: -4, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#EEF2F6" />
                    <XAxis dataKey="ma" tick={{ fontSize: 12, fill: "#334155", fontWeight: 700 }} tickLine={false} axisLine={{ stroke: "#CBD5E1" }} interval={0} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748B" }} tickFormatter={(v) => Number(v).toLocaleString("vi-VN")} tickLine={false} axisLine={false} width={48} />
                    <Tooltip cursor={{ fill: "#F1F5F9" }} formatter={(v, ten) => [Number(v).toLocaleString("vi-VN"), ten]} labelFormatter={(l, p) => `${l}${p?.[0] ? ` · ${(p[0].payload as BcXntDong).ten}` : ""}`} />
                    <Bar dataKey="luotNhap" name="Lượt nhập" fill={XANH_LA} radius={[5, 5, 0, 0]} maxBarSize={30}>
                      <LabelList dataKey="luotNhap" position="top" style={{ fontSize: 12, fontWeight: 700, fill: XANH_LA }} formatter={(v) => (Number(v) ? Number(v).toLocaleString("vi-VN") : "")} />
                    </Bar>
                    <Bar dataKey="luotXuat" name="Lượt xuất" fill={CAM_DAM} radius={[5, 5, 0, 0]} maxBarSize={30}>
                      <LabelList dataKey="luotXuat" position="top" style={{ fontSize: 12, fontWeight: 700, fill: CAM_DAM }} formatter={(v) => (Number(v) ? Number(v).toLocaleString("vi-VN") : "")} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-6 text-center text-[14px] text-[#5B6660]">Chưa có mã nào trong nhóm đang chọn.</p>
            )}
          </TheBD>
        </div>
      )}
      <section className={CARD}>
        <div className="flex flex-wrap items-center gap-3 border-b border-[#E3E8E5] px-4 py-3 sm:px-5">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm mã SAP hoặc tên vật tư" className="w-full max-w-[420px]" />
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-[14px] font-semibold text-[#3F4A44]">
            <input type="checkbox" checked={chiPhatSinh} onChange={(e) => setChiPhatSinh(e.target.checked)} className="h-5 w-5 accent-[#0B6B3A]" />
            Chỉ mã có nhập, xuất trong kỳ
          </label>
          <span className="ml-auto flex items-center gap-3">
            {xemGia && (
              <span className="inline-flex rounded-xl bg-[#F1F5F9] p-1" role="group" aria-label="Cột hiện trong bảng">
                {([
                  [false, "Số lượng"],
                  [true, "Giá trị (đồng)"],
                ] as const).map(([v, ten]) => (
                  <button
                    key={ten}
                    type="button"
                    aria-pressed={xemTien === v}
                    onClick={() => setXemTien(v)}
                    className={`rounded-lg px-3 py-1.5 text-[13px] font-semibold ${xemTien === v ? "bg-white text-[#0F172A] shadow-sm" : "text-[#64748B] hover:text-[#0F172A]"}`}
                  >
                    {ten}
                  </button>
                ))}
              </span>
            )}
            <span className="rounded-md bg-[#F1F5F9] px-2 py-1 text-[13px] font-bold text-[#334155]">{shown.length.toLocaleString("vi-VN")} mã</span>
          </span>
        </div>
        <div className="max-h-[680px] overflow-auto">
          <table className="w-full">
            <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
              <tr>
                {["Mã SAP / tên vật tư", "ĐVT", tien ? "Đơn giá" : "Số tem", "Tồn đầu kỳ", "Nhập", "Xuất", ...(coDc ? ["Điều chỉnh"] : []), "Tồn cuối kỳ"].map((h, i, a) => (
                  <th key={h} className={`${TH} ${i === 0 ? "pl-5" : ""} ${i >= 2 ? "text-right" : ""} ${i === a.length - 1 ? "pr-5" : ""}`} title={h === "Điều chỉnh" ? "Nạp tồn SAP làm tồn đầu kỳ, sửa số tổng của mã, thay tem (tem cũ về 0, tem mới quét nhập bù lại) — không tính Nhập" : undefined}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, GIOI_HAN).map((d) => {
                const k = `${d.ma}|${d.dvt}`;
                const sl = (v: number, mau: string, cuoi = false) => (
                  <td className={`${TD} text-right tabular-nums ${cuoi ? "pr-5 font-bold" : ""} ${v ? mau : "text-[#8A948F]"}`}>{v || cuoi ? fmtQty(v) : "–"}</td>
                );
                const dangMo = mo === k;
                const gt = (sl: number, cuoi = false, tien?: number) => {
                  const v = gtNhapXuat(sl, tien, d.gia);
                  return (
                    <td className={`${TD} whitespace-nowrap text-right tabular-nums ${cuoi ? "pr-5" : ""} ${v === null || !sl ? "text-[#8A948F]" : cuoi ? "font-bold" : ""}`}>
                      {v === null ? "–" : sl ? soTien(v) : "0"}
                    </td>
                  );
                };
                return (
                  <Fragment key={k}>
                    <tr onClick={() => setMo(dangMo ? null : k)} className={`cursor-pointer border-t border-[#EEF1EF] ${dangMo ? "bg-[#F7FAF8]" : "hover:bg-[#F8FAF9]"}`}>
                      <td className={`${TD} pl-5`}>
                        <span className="flex items-start gap-1.5">
                          {dangMo ? <IconChevronDown size={16} className="mt-1 shrink-0 text-[#5B6660]" /> : <IconChevronRight size={16} className="mt-1 shrink-0 text-[#5B6660]" />}
                          <span className="min-w-0">
                            <span className={`${CODE} block text-[15px] font-bold`}>{d.ma}</span>
                            <span className="block max-w-[360px] truncate text-[12.5px] text-[#64748B]" title={d.ten}>
                              {d.ten}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className={TD}>{d.dvt}</td>
                      {tien ? (
                        <>
                          <td className={`${TD} whitespace-nowrap text-right tabular-nums ${d.gia ? "" : "text-[13px] text-[#8A948F]"}`}>
                            {d.gia ? d.gia.toLocaleString("vi-VN", { maximumFractionDigits: 2 }) : "chưa có giá"}
                          </td>
                          {gt(d.tonDau)}
                          {gt(d.nhap, false, d.gtNhap)}
                          {gt(d.xuat, false, d.gtXuat)}
                          {coDc && gt(d.dieuChinh || 0, false, d.gtDieuChinh)}
                          {gt(d.tonCuoi, true)}
                        </>
                      ) : (
                        <>
                          <td className={`${TD} text-right tabular-nums`}>{d.soTem}</td>
                          {sl(d.tonDau, "")}
                          {sl(d.nhap, "font-semibold text-[#0B6B3A]")}
                          {sl(d.xuat, "font-semibold text-[#B45309]")}
                          {coDc && sl(d.dieuChinh || 0, "text-[#475569]")}
                          {sl(d.tonCuoi, "", true)}
                        </>
                      )}
                    </tr>
                    {dangMo && (
                      <tr className="bg-[#F7FAF8]">
                        <td colSpan={coDc ? 8 : 7} className="px-5 pb-4 pt-1">
                          <LichSuMa ma={d.ma} ky={ky} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            {tien && shown.length > 0 && (
              <tfoot className="sticky bottom-0 bg-[#F6F8F7]">
                <tr className="border-t-2 border-[#D5DDD8]">
                  <td colSpan={3} className={`${TD} pl-5 text-[13.5px] font-semibold`} title={tongGt.chuaGia ? `${tongGt.chuaGia.toLocaleString("vi-VN")} mã chưa có giá tính 0 đồng` : undefined}>
                    Tổng {shown.length.toLocaleString("vi-VN")} mã
                  </td>
                  {[tongGt.dau, tongGt.nhap, tongGt.xuat, ...(coDc ? [tongGt.dc] : []), tongGt.cuoi].map((v, i, a) => (
                    <td key={i} className={`${TD} whitespace-nowrap text-right font-bold tabular-nums ${i === a.length - 1 ? "pr-5" : ""}`} title={tienDu(v)}>
                      {soTien(v)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
          {shown.length > GIOI_HAN && (
            <p className="border-t border-[#EEF1EF] px-5 py-3 text-[13.5px] text-[#5B6660]">
              Đang hiện {GIOI_HAN}/{shown.length.toLocaleString("vi-VN")} mã. Gõ mã hoặc tên để tìm, file Excel có đủ.
            </p>
          )}
          {ds && !shown.length && <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">Không có mã nào khớp.</p>}
          {!ds && !error && <Spin />}
        </div>
      </section>
    </div>
  );
}
function LichSuMa({ ma, ky }: { ma: string; ky: Ky }) {
  const [ds, setDs] = useState<GiaoDich[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loai, setLoai] = useState<"NHAP" | "XUAT">("NHAP");
  useEffect(() => {
    fetchBcLichSu(ma, ky.tu, ky.den)
      .then(setDs)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được lịch sử"));
  }, [ma, ky]);
  const loc = (ds || []).filter((g) => g.loai === loai);
  return (
    <div className="overflow-hidden rounded-xl border border-[#E1EAE4] bg-white">
      <div role="tablist" className="flex gap-1 border-b border-[#EEF1EF] px-3 pt-1.5">
        {(
          [
            ["NHAP", "Lịch sử nhập"],
            ["XUAT", "Lịch sử xuất"],
          ] as const
        ).map(([k, ten]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={loai === k}
            onClick={() => setLoai(k)}
            className={`-mb-px min-h-9 border-b-2 px-3 text-[14px] font-semibold ${loai === k ? "border-[#0B6B3A] text-[#0B6B3A]" : "border-transparent text-[#5B6660]"}`}
          >
            {ten} {ds ? `(${ds.filter((g) => g.loai === k).length})` : ""}
          </button>
        ))}
      </div>
      {error && <p className="px-4 py-3 text-[13.5px] text-[#9A3412]">{error}</p>}
      {!ds && !error && <Spin />}
      {ds &&
        (loc.length ? (
          <table className="w-full">
            <thead className="bg-[#FAFBFA]">
              <tr>
                {["Lúc", "Tem", "Số lượng", "Tồn tem sau", "Người làm", loai === "XUAT" ? "Phiếu / nơi nhận" : "Ghi chú"].map((h, i) => (
                  <th key={h} className={`${TH} py-2 ${i === 2 || i === 3 ? "text-right" : ""}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loc.map((g) => (
                <tr key={g.id} className="border-t border-[#EEF1EF] text-[13.5px]">
                  <td className={`${TD} whitespace-nowrap py-2`}>{g.nguon === "SAP" ? fmtDate(g.ngay) : fmtDateTime(g.createdAt)}</td>
                  <td className={`${TD} whitespace-nowrap py-2 ${CODE}`}>{g.nguon === "SAP" ? <span className="text-[#5B6660]">SAP</span> : g.temId}</td>
                  <td className={`${TD} whitespace-nowrap py-2 text-right font-semibold tabular-nums`}>
                    {fmtQty(g.soLuong)} {g.dvt}
                  </td>
                  <td className={`${TD} whitespace-nowrap py-2 text-right tabular-nums`}>{fmtQty(g.tonSau)}</td>
                  <td className={`${TD} whitespace-nowrap py-2`}>{g.empName}</td>
                  <td className={`${TD} py-2 text-[#5B6660]`}>{loai === "XUAT" && g.nguon !== "SAP" ? [g.maPhieu || "Không theo phiếu", g.noiNhan].filter(Boolean).join(", ") : g.ghiChu}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-4 py-6 text-center text-[13.5px] text-[#5B6660]">Không có lượt {loai === "NHAP" ? "nhập" : "xuất"} nào của {ma} trong kỳ này.</p>
        ))}
    </div>
  );
}

// ───────────── 3. Tình trạng vật tư theo SO ─────────────
export function KhoBaoCaoSo() {
  const [nhoms, setNhoms] = useNhom();
  const [data, setData] = useState<{ xemGia: boolean; so: BcSo[]; dong: BcSoDong[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tt, setTt] = useState<"" | BcSoTinhTrang>("");
  // 19/11/2026: lọc theo bộ phận (theo mã SO).
  const [bp, setBp] = useState<BoPhan | "">("");
  const [mo, setMo] = useState<Set<string>>(() => new Set());
  const [dangTai, setDangTai] = useState(false);
  const [excel, setExcel] = useState(false);
  const load = useCallback(() => {
    setDangTai(true);
    fetchBcSo(nhoms)
      .then((r) => {
        setData(r);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được báo cáo"))
      .finally(() => setDangTai(false));
  }, [nhoms]);
  const xemGia = !!data?.xemGia;
  // Cần mua thêm theo mã: các SO cùng mã so với 1 tồn chung → tổng còn cần − tồn (không cộng thiếu từng SO).
  const canMua = useMemo(() => {
    const m = new Map<string, { con: number; ton: number; gia: number }>();
    for (const d of data?.dong || []) {
      const g = m.get(d.ma) || { con: 0, ton: d.ton, gia: d.gia || 0 };
      g.con += d.conCan;
      m.set(d.ma, g);
    }
    return [...m.values()].reduce((n, g) => n + Math.max(0, g.con - g.ton) * g.gia, 0);
  }, [data]);
  useEffect(load, [load]);
  const tim = q.trim().toUpperCase();
  const dongCua = useMemo(() => {
    const m = new Map<string, BcSoDong[]>();
    for (const d of data?.dong || []) m.set(d.so, [...(m.get(d.so) || []), d]);
    return m;
  }, [data]);
  const theoTim = useMemo(
    () =>
      (data?.so || []).filter(
        (s) => (!bp || boPhanSo(s.so) === bp) && (!tim || s.so.toUpperCase().includes(tim) || s.project.toUpperCase().includes(tim) || (dongCua.get(s.so) || []).some((d) => d.ma.includes(tim)))
      ),
    [data, tim, dongCua, bp]
  );
  const shown = theoTim.filter((s) => !tt || s.tinhTrang === tt);
  // Gõ đúng 1 SO → mở sẵn danh sách vật tư của SO đó.
  const moTat = shown.length === 1 && tim && shown[0].so.toUpperCase() === tim ? shown[0].so : null;
  const doiMo = (so: string) =>
    setMo((x) => {
      const n = new Set(x);
      if (n.has(so)) n.delete(so);
      else n.add(so);
      return n;
    });
  const dem = (k: BcSoTinhTrang) => (data ? data.so.filter((s) => s.tinhTrang === k).length : undefined);
  const maThieu = useMemo(() => {
    const m = new Map<string, { ma: string; ten: string; so: number; thieu: number; dvt: string }>();
    for (const d of data?.dong || []) {
      if (d.tinhTrang !== "THIEU" && d.tinhTrang !== "CHO_MUA") continue;
      const g = m.get(d.ma) || { ma: d.ma, ten: d.ten, so: 0, thieu: 0, dvt: d.dvt };
      g.so++;
      g.thieu += d.thieu;
      m.set(d.ma, g);
    }
    return [...m.values()].sort((a, b) => b.so - a.so || b.thieu - a.thieu).slice(0, 10);
  }, [data]);
  async function taiExcel() {
    setExcel(true);
    try {
      const XLSX = await import("xlsx");
      const rows = shown.flatMap((s) =>
        (dongCua.get(s.so) || []).map((d) => ({
          SO: s.so,
          "Bộ phận (theo SO)": boPhanSo(s.so) ? BO_PHAN_TEN[boPhanSo(s.so) as BoPhan] : "",
          Project: s.project,
          ETD: ngayVn(s.etd),
          "Phiếu yêu cầu": s.phieu.join(", "),
          "Mã SAP": d.ma,
          "Tên vật tư": d.ten,
          ĐVT: d.dvt,
          Cần: d.can,
          "Đã xuất": d.daXuat,
          "Còn cần": d.conCan,
          "Tồn kho (chung)": d.ton,
          "Dùng chung (SO)": d.soSoDung,
          "Đang nhập": d.dangNhap,
          "Tình trạng": SO_TT[d.tinhTrang].ten,
          Thiếu: d.thieu || null,
          ...(xemGia ? { "Đơn giá (đồng)": d.gia ? Math.round(d.gia * 100) / 100 : null, "Giá trị thiếu": d.thieu ? (d.gia ? d.tienThieu ?? null : null) : null } : {}),
        }))
      );
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = [20, 18, 10, 22, 13, 40, 6, 9, 9, 9, 13, 12, 10, 12, 9, ...(xemGia ? [13, 14] : [])].map((wch) => ({ wch }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Theo SO");
      const n = vnNay();
      XLSX.writeFile(wb, `Tinh trang vat tu theo SO ${n.getUTCDate()}.${n.getUTCMonth() + 1}.${n.getUTCFullYear()}${nhoms.length ? ` ${nhoms.map(tenNhomVt).join(" ")}` : ""}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xuất được file Excel");
    } finally {
      setExcel(false);
    }
  }
  return (
    <div className="space-y-4">
      <ThanhLoc
        nhoms={nhoms}
        onNhoms={setNhoms}
        phai={
          <>
            <span className={NHAN_LOC}>
              Cách tính
              <ChuThich sang chu={`SO lấy theo yêu cầu xuất đã duyệt. Mỗi SO so với tồn chung của từng mã; đang nhập = tem chưa nhập kho + chứng từ chưa in tem${xemGia ? ". Giá trị thiếu theo giá MB52" : ""}.`} />
            </span>
            <button type="button" onClick={load} disabled={dangTai} className={NUT_LOC}>
              <IconRefresh size={16} className={dangTai ? "animate-spin text-[#B9DB6E]" : "text-[#B9DB6E]"} /> Làm mới
            </button>
            <button type="button" onClick={taiExcel} disabled={excel || !shown.length} className={NUT_LOC}>
              {excel ? <IconLoader2 size={16} className="animate-spin" /> : <IconFileSpreadsheet size={16} className="text-[#B9DB6E]" />} Tải Excel
            </button>
          </>
        }
      />
      {error && <Bao loi>{error}</Bao>}
      <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${xemGia ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        <OSo nhan="Số SO" so={data ? data.so.length.toLocaleString("vi-VN") : undefined} mau="duong" icon={<IconDatabase size={20} />} the="Có yêu cầu xuất" />
        <OSo nhan="SO đủ vật tư" so={data ? ((dem("DU_TON") || 0) + (dem("DA_XUAT_DU") || 0)).toLocaleString("vi-VN") : undefined} mau="la" icon={<IconCircleCheck size={20} />} the="Đủ tồn / đã xuất đủ" />
        <OSo nhan="SO thiếu vật tư" so={data ? (dem("THIEU") || 0).toLocaleString("vi-VN") : undefined} mau="vang" icon={<IconAlertCircle size={20} />} the="Tồn ít hơn cần" />
        <OSo nhan="SO có mã chờ mua" so={data ? (dem("CHO_MUA") || 0).toLocaleString("vi-VN") : undefined} mau="do" icon={<IconShoppingCart size={20} />} the="Hết tồn, chưa có hàng về" />
        {xemGia && <OSo nhan="Cần mua thêm" so={data ? tienGon(canMua) : undefined} title={tienDu(canMua)} mau="do" icon={<IconAlertTriangle size={20} />} the="Theo giá MB52" />}
      </div>
      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <KhungBieuDo tieuDe="SO theo tình trạng" phu="Chờ mua: có mã hết tồn và không có hàng đang về. Thiếu: tồn ít hơn số còn cần">
            <ThanhNgang donVi="SO" ds={SO_TT_THU_TU.map((k) => ({ khoa: k, nhan: SO_TT[k].ten, n: dem(k) || 0, mau: SO_TT[k].mau }))} />
          </KhungBieuDo>
          <KhungBieuDo
            tieuDe="Mã thiếu ở nhiều SO nhất"
            phu="Số SO đang thiếu hoặc chờ mua mã này"
            bang={<BangNho cot={["Mã SAP", "Số SO", "Tổng thiếu"]} dong={maThieu.map((m) => [m.ma, m.so, `${fmtQty(m.thieu)} ${m.dvt}`])} />}
          >
            <ThanhNgang donVi="SO" rong={130} ds={maThieu.map((m) => ({ khoa: m.ma, nhan: <span className={`${CODE} font-bold`} title={m.ten}>{m.ma}</span>, n: m.so, mau: "#D97706" }))} />
          </KhungBieuDo>
        </div>
      )}
      <section className={CARD}>
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E3E8E5] px-4 py-3 sm:px-5">
          <SearchBox value={q} onChange={setQ} placeholder="Gõ SO, Project hoặc mã SAP" className="w-full max-w-[420px]" />
          <BoPhanLoc value={bp} onChange={setBp} />
          {([["", "Tất cả"], ...SO_TT_THU_TU.map((k) => [k, SO_TT[k].ten])] as [string, string][]).map(([k, ten]) => (
            <button
              key={k || "all"}
              type="button"
              aria-pressed={tt === k}
              onClick={() => setTt(k as "" | BcSoTinhTrang)}
              className={`min-h-10 rounded-xl border px-3.5 text-[14px] font-semibold ${tt === k ? "border-[#14233A] bg-[#F4F6F8] ring-2 ring-[#14233A]/15" : "border-[#D5DDD8] bg-white"}`}
            >
              {ten}
              <span className="ml-1.5 tabular-nums opacity-70">{k ? theoTim.filter((s) => s.tinhTrang === k).length : theoTim.length}</span>
            </button>
          ))}
        </div>
        <div className="max-h-[720px] overflow-auto">
          <table className="w-full">
            <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
              <tr>
                {["SO", "Project", "ETD", "Phiếu yêu cầu", "Số mã", "Tiến độ", "Thiếu", "Chờ mua", ...(xemGia ? ["Giá trị thiếu"] : []), "Tình trạng"].map((h, i) => (
                  <th key={h} className={`${TH} ${i === 0 ? "pl-5" : ""} ${i === 4 || i === 6 || i === 7 || (xemGia && i === 8) ? "text-right" : ""}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => {
                const dangMo = mo.has(s.so) || moTat === s.so;
                const xong = s.daXuatDu + s.duTon;
                return (
                  <Fragment key={s.so}>
                    <tr onClick={() => doiMo(s.so)} className={`cursor-pointer border-t border-[#EEF1EF] ${dangMo ? "bg-[#F7FAF8]" : "hover:bg-[#F8FAF9]"}`}>
                      <td className={`${TD} whitespace-nowrap pl-5`}>
                        <span className="flex items-center gap-1.5">
                          {dangMo ? <IconChevronDown size={16} className="text-[#5B6660]" /> : <IconChevronRight size={16} className="text-[#5B6660]" />}
                          <span className={`${CODE} text-[15px] font-bold`}>{s.so}</span>
                          <BoPhanPill bp={boPhanSo(s.so)} />
                        </span>
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>{s.project}</td>
                      <td className={`${TD} whitespace-nowrap`}>{ngayVn(s.etd) || <span className="text-[#8A948F]">–</span>}</td>
                      <td className={`${TD} max-w-[180px] truncate text-[13px] text-[#5B6660]`} title={s.phieu.join(", ")}>
                        {s.phieu.join(", ")}
                      </td>
                      <td className={`${TD} text-right tabular-nums`}>{s.soMa}</td>
                      <td className={`${TD} min-w-[140px]`}>
                        <span className="text-[13px] font-semibold tabular-nums">
                          {xong}/{s.soMa} mã đủ
                        </span>
                        <span className="mt-1 block h-2 overflow-hidden rounded-full bg-[#E6ECE8]">
                          <span className="block h-full rounded-full bg-[#0E7A43]" style={{ width: `${s.soMa ? (xong / s.soMa) * 100 : 0}%` }} />
                        </span>
                      </td>
                      <td className={`${TD} text-right font-semibold tabular-nums ${s.thieu ? "text-[#9A5B06]" : "text-[#8A948F]"}`}>{s.thieu || "–"}</td>
                      <td className={`${TD} text-right font-semibold tabular-nums ${s.choMua ? "text-[#B42318]" : "text-[#8A948F]"}`}>{s.choMua || "–"}</td>
                      {xemGia && (
                        <td
                          className={`${TD} whitespace-nowrap text-right tabular-nums ${s.tienThieu ? "font-semibold" : "text-[#8A948F]"}`}
                          title={s.tienThieu ? `${tienDu(s.tienThieu)}${s.thieuChuaGia ? `, ${s.thieuChuaGia} mã thiếu chưa có giá` : ""}` : undefined}
                        >
                          {s.tienThieu ? soTien(s.tienThieu) : s.thieuChuaGia ? "chưa có giá" : "–"}
                        </td>
                      )}
                      <td className={`${TD} whitespace-nowrap pr-5`}>
                        <TtPill tt={s.tinhTrang} />
                      </td>
                    </tr>
                    {dangMo && (
                      <tr className="bg-[#F7FAF8]">
                        <td colSpan={xemGia ? 10 : 9} className="px-5 pb-4 pt-1">
                          <div className="overflow-hidden rounded-xl border border-[#E1EAE4] bg-white">
                            <table className="w-full">
                              <thead className="bg-[#FAFBFA]">
                                <tr>
                                  {["Mã SAP", "Tên vật tư", "ĐVT", "Cần", "Đã xuất", "Còn cần", "Tồn kho", "Đang nhập", "Tình trạng", ...(xemGia ? ["Đơn giá", "Giá trị thiếu"] : [])].map((h, i) => (
                                    <th key={h} className={`${TH} py-2 ${(i >= 3 && i <= 7) || i >= 9 ? "text-right" : ""}`}>
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {(dongCua.get(s.so) || []).map((d) => (
                                  <tr key={d.ma} className="border-t border-[#EEF1EF] text-[13.5px]">
                                    <td className={`${TD} whitespace-nowrap py-2`}>
                                      <span className={`${CODE} text-[15px] font-bold`}>{d.ma}</span>
                                    </td>
                                    <td className={`${TD} min-w-[200px] py-2`}>{d.ten || <span className="text-[#8A948F]">Chưa có trong danh mục</span>}</td>
                                    <td className={`${TD} py-2`}>{d.dvt}</td>
                                    <td className={`${TD} py-2 text-right tabular-nums`}>{fmtQty(d.can)}</td>
                                    <td className={`${TD} py-2 text-right tabular-nums`}>{d.daXuat ? fmtQty(d.daXuat) : "0"}</td>
                                    <td className={`${TD} py-2 text-right font-bold tabular-nums`}>{fmtQty(d.conCan)}</td>
                                    <td className={`${TD} py-2 text-right tabular-nums`}>
                                      {fmtQty(d.ton)}
                                      {d.soSoDung > 1 && <span className="block text-[12px] text-[#5B6660]">dùng chung {d.soSoDung} SO</span>}
                                    </td>
                                    <td className={`${TD} py-2 text-right tabular-nums text-[#5B6660]`}>{d.dangNhap ? fmtQty(d.dangNhap) : "–"}</td>
                                    <td className={`${TD} whitespace-nowrap py-2`}>
                                      <TtPill tt={d.tinhTrang} them={d.thieu ? ` ${fmtQty(d.thieu)}` : undefined} />
                                    </td>
                                    {xemGia && (
                                      <>
                                        <td className={`${TD} whitespace-nowrap py-2 text-right tabular-nums ${d.gia ? "" : "text-[#8A948F]"}`}>
                                          {d.gia ? d.gia.toLocaleString("vi-VN", { maximumFractionDigits: 2 }) : "chưa có giá"}
                                        </td>
                                        <td className={`${TD} whitespace-nowrap py-2 text-right tabular-nums ${d.tienThieu ? "font-semibold" : "text-[#8A948F]"}`}>
                                          {d.tienThieu ? soTien(d.tienThieu) : "–"}
                                        </td>
                                      </>
                                    )}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {data && !shown.length && (
            <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">{q || tt ? "Không có SO nào khớp." : "Chưa có SO nào. SO lấy theo cột Text của yêu cầu xuất đã duyệt."}</p>
          )}
          {!data && !error && <Spin />}
        </div>
      </section>
    </div>
  );
}
