"use client";

// Phòng 3D kho vật tư (17/11/2026, thiết kế lại 19/11/2026 theo ảnh kho thật):
// - Phòng có tường trắng (chỉ thấy mặt trong — nhìn từ ngoài vào thì tường gần tự trong suốt), cột, nền bê tông, góc văn phòng lát gạch có cửa ra vào.
// - K1–K15 xếp một bên (kệ dài 9 m = 3 ô × 3 m, sâu 1,3 m, 5 tầng), theo cặp K1-K2, K3-K4…; đối diện bên kia lối đi chính là dãy kệ đồ lặt
//   vặt dài, không tên (chỉ để vẽ, không phải kệ trong hệ thống). Kệ khác trong hệ thống (K16–K23, Tam Luật, Dệt Cuộn…) xếp khối ở đầu kho.
// - Nhóm kệ: K1–K4 PU, K5–K6 Da, K7–K14 Mesh, K15 Đế — bảng ghi chú treo trên tường sau bàn làm việc; trên kệ chỉ có bảng tên cùng màu nhóm +
//   nền màu dưới chân kệ; hàng trong ô vẽ theo loại (cuộn PU / cuộn vải mesh / tấm da / thùng đế). Nhãn tầng / ô chỉ hiện ở kệ đang xem gần.
// - Bấm chú thích để ẩn / hiện từng nhóm.
// - Bảng giới thiệu "KHO VẬT TƯ MẪU" trên đỉnh tường sau. Nút "Thêm đồ vật" (nhóm quản trị, 20/11/2026): tự đặt bàn ghế, người nam / nữ
//   ngồi / đứng, cửa, vách tường / kính, kệ, tủ, thùng, rổ, pallet, quạt, cây, bình chữa cháy, bảng chữ — kéo dời, xoay, dài / ngắn, lưu cho mọi người.
// - Ông chú (cao 1,6 m, áo sơ mi, quần tây, hơi khom) ngồi gõ máy tính ở bàn làm việc; bấm "Di chuyển" thì ông đứng dậy và mình điều khiển ông đi
//   trong kho (camera đi theo sau lưng, kéo chuột xoay góc nhìn, cuộn chuột / nút + − phóng to thu nhỏ). Không đi xuyên kệ / tường.
// Tầng đếm từ dưới lên, ô đếm từ đầu kệ có số tầng đi vào (ô 1 ở đầu gần lối đi chính). Gõ mã SAP → ô đang chứa mã nháy đỏ.
// Bấm 1 ô: danh sách tem + dòng tồn kho trong ô (kệ đồ lặt vặt: cả kệ). Nhóm quản trị: "Sửa sơ đồ" — kéo kệ, xoay 90°, lưu cho mọi người.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  IconArmchair, IconArrowBackUp, IconCopy, IconCube, IconDeviceFloppy, IconEye, IconEyeOff, IconHome, IconLink,
  IconCopyPlus, IconMaximize, IconMinimize, IconSofa, IconTrash, IconRefresh, IconRotate, IconRotateClockwise, IconRotateClockwise2, IconSearch, IconWalk, IconX, IconZoomIn, IconZoomOut,
} from "@tabler/icons-react";
import {
  fetchKeXem, fetchSoDo3D, fetchSoDo3DXem, link3D, luuDoVat3D, luuSoDo3D, timMa3D, timMa3DXem,
  type DoVat3D, type Ke3D, type KeTonKho, type Link3D, type SoDo3D, type Tem, type Tim3D, type Tuong3D,
} from "./khoApi";
import { CHU_BANG_SO_DO, CUA_PHONG, CUON, DS_DO, KE_CO_CHU, LO_TUONG, MAT_BAN, bienKe, cuaPhong, monDo, taoDoVat, taoNguoi, tuongPhong, type LoPhong, type Nguoi } from "./phong3dVe";

// ---------- Kích thước (mét) ----------
const TANG = 5;
const SO_O = 3;
const W = 3.0; // bề rộng 1 ô → kệ dài 9 m
const H = 0.58; // chiều cao 1 tầng
const D = 1.3; // chiều sâu (chiều ngang) kệ
const DE = 0.15; // sàn tầng 1 cách nền
const CAO_KE = DE + TANG * H + 0.12;
// Kệ đồ lặt vặt (khung sắt màu kem như ảnh): 4 tầng × 3 khoang 1 m, sâu 0,6 m
const LV = { tang: 4, o: 3, w: 1.0, h: 0.46, d: 0.6, de: 0.1 };
const CAO_LV = LV.de + LV.tang * LV.h + 0.05;
const TUONG_CAO = 3.8;
const BAN_KINH = 0.28; // người: bán kính va chạm
// Tường phòng dời ra / vào (mét, dương = ra ngoài) so với khung tự tính theo kệ.
// lv… = phòng làm việc phía trước kho (20/11/2026): tường trái / phải / trước của phòng đó.
// "cua" = cửa chính "Lối vào" (kéo dọc tường trước, giá trị ở tuong.cuaX).
type CanhTuong = "trai" | "phai" | "sau" | "truoc" | "lvTrai" | "lvPhai" | "lvSau" | "cua";
const TUONG0: Tuong3D = { trai: 0, phai: 0, sau: 0, truoc: 0 };
const TEN_TUONG: Record<CanhTuong, string> = {
  trai: "Tường trái",
  phai: "Tường phải (văn phòng)",
  sau: "Tường sau",
  truoc: "Tường trước (cửa)",
  lvTrai: "Tường trái",
  lvPhai: "Tường phải",
  lvSau: "Tường trước",
  cua: "Cửa chính (Lối vào)",
};
const CANH_KHO: CanhTuong[] = ["trai", "phai", "sau", "truoc"];
const CANH_LV: CanhTuong[] = ["lvTrai", "lvPhai", "lvSau"];
const khoaTuong = (c: CanhTuong) => (c === "cua" ? "cuaX" : c);
const tv = (t: Tuong3D, c: CanhTuong) => t[khoaTuong(c)] ?? 0;
const RONG_CUA = 1.5;
const soM = (v: number) => `${v > 0 ? "+" : ""}${v.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} m`;

type Pos = { x: number; z: number; r: number; an?: boolean }; // an = kệ đã ẩn khỏi phòng 3D (Sửa sơ đồ → Ẩn kệ)
type CellHit = { ke: Ke3D; tang: number | null; o: number | null };
// Dòng chữ trên thẻ nổi của vùng đang chọn (25/11/2026)
type DongNhan = { chu: string; loai?: "tieuDe" | "so" | "ma" | "mo" };
type MucChon = "o" | "tang" | "ke";
type Nhom = "PU" | "DA" | "MESH" | "DE" | "LV";
const NHOM: Record<Nhom, { ten: string; mau: string; ke: string }> = {
  PU: { ten: "PU", mau: "#7C3AED", ke: "K1–K4" },
  DA: { ten: "Da", mau: "#B45309", ke: "K5–K6" },
  MESH: { ten: "Mesh", mau: "#0E7490", ke: "K7–K14" },
  DE: { ten: "Đế", mau: "#DB2777", ke: "K15" },
  LV: { ten: "Kệ khác", mau: "#64748B", ke: "K16 trở đi" },
};
const DS_NHOM: Nhom[] = ["PU", "DA", "MESH", "DE", "LV"];

const keyO = (ke: string, tang: number | null, o: number | null) => [ke.toUpperCase(), tang ? `T${tang}` : "", o ? `Ô${o}` : ""].filter(Boolean).join(" ");
const soKe = (ten: string) => {
  const m = ten.match(/^K(\d+)$/i);
  return m ? Number(m[1]) : 1000 + ten.charCodeAt(0);
};
const nhomKe = (ten: string): Nhom => {
  const n = soKe(ten);
  if (n >= 1 && n <= 4) return "PU";
  if (n >= 5 && n <= 6) return "DA";
  if (n >= 7 && n <= 14) return "MESH";
  if (n === 15) return "DE";
  return "LV";
};
const laLV = (ten: string) => nhomKe(ten) === "LV";
// Kích thước nền 1 kệ chưa xoay: dài (trục x cục bộ) × sâu (trục z cục bộ)
const coKe = (ten: string) => (laLV(ten) ? { dai: LV.o * LV.w, sau: LV.d } : { dai: SO_O * W, sau: D });
// Tâm ô (x cục bộ): ô 1 ở đầu −x (đầu có nhãn tầng; khi tự xếp là đầu gần lối đi chính phía +z), ô 2, ô 3 đi vào trong.
const xO = (o: number) => (o - (SO_O + 1) / 2) * W;
const tachViTri = (v: string) => {
  const s = String(v || "").toUpperCase();
  const t = s.match(/ T(\d+)/);
  const o = s.match(/ Ô(\d+)/);
  return { tang: t ? Number(t[1]) : null, o: o ? Number(o[1]) : null };
};
// Khung nền (AABB) của kệ trong phòng
const nenKe = (ten: string, p: Pos) => {
  const c = coKe(ten);
  const doc = p.r % 2 === 1;
  const hx = (doc ? c.sau : c.dai) / 2, hz = (doc ? c.dai : c.sau) / 2;
  return { x1: p.x - hx, x2: p.x + hx, z1: p.z - hz, z2: p.z + hz };
};

// Tự xếp (19/11/2026): K1–K15 một bên — xoay ngang (r = 1, chiều dài kệ theo trục z, ô 1 ở đầu gần lối đi chính), từng cặp K1-K2, K3-K4… đứng
// sát nhau, giữa các cặp lối đi 1,5 m; K15 đứng riêng cuối dãy. Kệ đồ lặt vặt xếp thành 1 dãy đối diện, bên kia lối đi chính (rộng ~3,7 m).
const X0 = -15;
const BUOC_CAP = 2 * (D + 0.1) + 1.5;
const Z_KE = -5.5;
const Z_LV = 3.0;
function tuXep(kes: Ke3D[]): Record<string, Pos> {
  const out: Record<string, Pos> = {};
  const chinh = kes.filter((k) => !laLV(k.ten)).sort((a, b) => soKe(a.ten) - soKe(b.ten));
  const lv = kes.filter((k) => laLV(k.ten)).sort((a, b) => soKe(a.ten) - soKe(b.ten) || a.ten.localeCompare(b.ten));
  for (const k of chinh) {
    const n = soKe(k.ten);
    const cap = Math.ceil(n / 2) - 1;
    out[k.key] = { x: Math.round((X0 + cap * BUOC_CAP + (n % 2 ? -0.5 : 0.5) * (D + 0.1)) * 100) / 100, z: Z_KE, r: 1 };
  }
  // Kệ khác trong hệ thống (K16 trở đi, Tam Luật, Dệt Cuộn…) — 20/11/2026: không phải dãy kệ đồ lặt vặt đối diện; xếp thành khối ở đầu kho
  // bên trái (trước K1), mỗi cột 6 kệ, mặt trước quay về lối đi chính.
  const xDau = X0 - (D + 0.1) / 2 - D / 2 - 1.6 - (LV.o * LV.w) / 2;
  lv.forEach((k, i) => {
    const cot = Math.floor(i / 6), hang = i % 6;
    out[k.key] = { x: Math.round((xDau - cot * (LV.o * LV.w + 1.2)) * 100) / 100, z: Math.round((Z_KE - 4.0 + hang * 1.5) * 100) / 100, r: 0 };
  });
  return out;
}

// Dãy kệ sắt kem đối diện (không tên, không phải kệ trong hệ thống), dựng sẵn theo dãy kệ chính: mỗi đoạn 6 khoang × 1 m, cách nhau 0,4 m,
// từ đầu dãy kệ chính tới gần góc văn phòng. 20/11/2026: thành đồ vật "Kệ thường" (id kesan…) để người quản trị xoay / dời / xoá / đổi dài;
// lưu lần đầu xong (tuong.keSan) thì chỉ dùng danh sách đã lưu, không dựng lại.
function keSanMacDinh(kes: Ke3D[], pos: Record<string, Pos>): DoVat3D[] {
  const nens = kes.filter((k) => pos[k.key]).map((k) => ({ lv: laLV(k.ten), n: nenKe(k.ten, pos[k.key]) }));
  const chinh = nens.filter((v) => !v.lv).map((v) => v.n);
  if (!chinh.length) return [];
  const zLatVat = Math.max(...chinh.map((n) => n.z2)) + 3.7 + LV.d / 2;
  const xHet = Math.max(...nens.map((v) => v.n.x2)) + 1.4 - 0.8;
  const ds: DoVat3D[] = [];
  let x = Math.min(...chinh.map((n) => n.x1));
  for (let so = 0; xHet - x >= 1; so++) {
    const khoang = Math.min(6, Math.floor(xHet - x));
    ds.push({ id: `kesan${so}`, loai: "ke", x: Math.round((x + (khoang * LV.w) / 2) * 100) / 100, z: Math.round(zLatVat * 100) / 100, r: 0, dai: khoang });
    x += khoang * LV.w + 0.4;
  }
  return ds;
}

// Khung phòng: theo các kệ (cả kệ đã ẩn) + góc văn phòng cuối dãy, rồi dời tường theo `t`. lv = phòng làm việc phía trước (giáp tường trước,
// mặc định từ tường trái kho, rộng 14 m, sâu 6 m); d1–d2 = cửa kính từ kho sang phòng làm việc.
type KhungPhong = {
  nChinhX1: number; nChinhX2: number; nChinhZ2: number; zLatVat: number; minX: number; maxX: number; minZ: number; maxZ: number; OX: number; cua1: number; cua2: number;
  lv: null | { x1: number; x2: number; z1: number; z2: number; d1: number; d2: number };
};
function khungPhong(kes: Ke3D[], pos: Record<string, Pos>, t: Tuong3D): KhungPhong {
  const nens = kes.filter((k) => pos[k.key]).map((k) => ({ lv: laLV(k.ten), n: nenKe(k.ten, pos[k.key]) }));
  const chinh = nens.filter((v) => !v.lv).map((v) => v.n);
  const tat = nens.length ? nens.map((v) => v.n) : [{ x1: -15, x2: -15, z1: -6, z2: -1 }];
  const nChinhX1 = chinh.length ? Math.min(...chinh.map((n) => n.x1)) : -15;
  const nChinhZ2 = chinh.length ? Math.max(...chinh.map((n) => n.z2)) : -1;
  const nChinhX2 = chinh.length ? Math.max(...chinh.map((n) => n.x2)) : -10;
  // Dãy kệ sắt kem đối diện: cách đầu kệ chính 3,7 m (lối đi chính).
  const zLatVat = nChinhZ2 + 3.7 + LV.d / 2;
  const minX = Math.min(...tat.map((n) => n.x1), nChinhX1) - 1.4 - (t.trai || 0);
  const OX = Math.max(...tat.map((n) => n.x2)) + 1.4; // đầu góc văn phòng
  const maxX = Math.max(OX + 7 + (t.phai || 0), minX + 4);
  const minZ = Math.min(...tat.map((n) => n.z1)) - 0.6 - (t.sau || 0);
  const maxZ = Math.max(Math.max(...tat.map((n) => n.z2), zLatVat + LV.d / 2) + 0.35 + (t.truoc || 0), minZ + 4);
  // Cửa chính trên tường trước: mặc định ở góc văn phòng, rộng 1,5 m; dời (cuaX) / đổi rộng (cuaRong) được, luôn nằm trong tường.
  const rongCua = Math.max(0.8, Math.min(6, t.cuaRong || RONG_CUA));
  const cua1 = Math.max(minX + 0.3, Math.min(maxX - 0.3 - rongCua, OX + 4.4 + (t.cuaX || 0))), cua2 = cua1 + rongCua;
  let lv: KhungPhong["lv"] = null;
  if (t.coLV !== false) {
    const x1 = minX - (t.lvTrai || 0);
    const x2 = Math.max(x1 + 3, minX + 14 + (t.lvPhai || 0));
    const z1 = maxZ, z2 = maxZ + Math.max(2.5, 6 + (t.lvSau || 0));
    const o1 = Math.max(x1, minX), o2 = Math.min(x2, maxX);
    const coCua = o2 - o1 >= 2.4 && t.cuaLV !== false; // cửa kính từ kho sang phòng làm việc (bỏ được)
    lv = { x1, x2, z1, z2, d1: coCua ? o2 - 2.0 : NaN, d2: coCua ? o2 - 0.8 : NaN };
  }
  return { nChinhX1, nChinhX2, nChinhZ2, zLatVat, minX, maxX, minZ, maxZ, OX, cua1, cua2, lv };
}
const r2 = (v: number) => Math.round(v * 100) / 100;
const GOC90 = Math.round((Math.PI / 2) * 10000) / 10000;
const GOC180 = Math.round(Math.PI * 10000) / 10000;
// Góc văn phòng cuối dãy (trước 20/11/2026 vẽ cố định): bàn ông chú (id vpBan — ông chú ngồi theo bàn này), bảng sơ đồ kệ, tủ, bàn inox có rổ, thùng.
function vpMacDinh(k: KhungPhong): DoVat3D[] {
  const cz = (k.minZ + k.maxZ) / 2;
  return [
    { id: "vpBan", loai: "ban", x: r2(k.OX + 2.4), z: r2(k.minZ + 0.42), r: 0, dai: 1.4 },
    { id: "vpBang", loai: "bangSoDo", x: r2(k.OX + 2.4), z: r2(k.minZ + 0.03), r: 0, dai: 2.6, chu: CHU_BANG_SO_DO },
    { id: "vpTu", loai: "tu", x: r2(k.OX + 4.6), z: r2(k.minZ + 0.3), r: 0, dai: 1.2 },
    { id: "vpInox", loai: "banInoxRo", x: r2(k.OX + 5.4), z: r2(cz + 0.6), r: GOC90, dai: 1.6 },
    { id: "vpThung", loai: "thung", x: r2(k.OX + 6.4), z: r2(k.minZ + 1.4), r: 0 },
  ];
}
// 2 vạch vàng 2 bên lối đi chính (trước 20/11/2026 vẽ cố định) → đồ vật "lineVang" sửa / xoá / vẽ thêm được; dài quá 40 m thì chia đoạn.
function vachMacDinh(k: KhungPhong): DoVat3D[] {
  const ds: DoVat3D[] = [];
  const vach = (id: string, x1: number, x2: number, z: number) => {
    const L = x2 - x1;
    if (L < 0.3) return;
    const so = Math.ceil(L / 40);
    for (let i = 0; i < so; i++) ds.push({ id: `${id}${i ? `_${i}` : ""}`, loai: "lineVang", x: r2(x1 + (L / so) * (i + 0.5)), z: r2(z), r: 0, dai: r2(L / so) });
  };
  vach("vachSan1", k.nChinhX1, k.nChinhX2, k.nChinhZ2 + 0.25);
  vach("vachSan2", k.nChinhX1, k.OX - 0.8, k.zLatVat - LV.d / 2 - 0.25);
  return ds;
}
// Phòng làm việc phía trước: 2 dãy bàn có máy tính (dãy sát vách kính + dãy sát tường trước), người ngồi / ghế trống, tủ, chậu cây.
function lvMacDinh(k: KhungPhong): DoVat3D[] {
  const L = k.lv;
  if (!L) return [];
  const ds: DoVat3D[] = [];
  const zA = L.z1 + 0.65, zB = L.z2 - 0.65;
  const xHet = (isNaN(L.d1) ? L.x2 : L.d1) - 1.0;
  const choA = ["namNgoi", "nuNgoi", "ghe", "namNgoi"], choB = ["nuNgoi", "ghe", "namNgoi", "ghe"];
  for (let i = 0, x = L.x1 + 1.9; i < 4 && x <= xHet; i++, x += 1.9) {
    ds.push({ id: `lvBanA${i}`, loai: "ban", x: r2(x), z: r2(zA), r: 0, dai: 1.4 });
    ds.push({ id: `lvChoA${i}`, loai: choA[i], x: r2(x), z: r2(zA + 0.72), r: GOC180 });
    if (zB - zA > 2.6) {
      ds.push({ id: `lvBanB${i}`, loai: "ban", x: r2(x), z: r2(zB), r: GOC180, dai: 1.4 });
      ds.push({ id: `lvChoB${i}`, loai: choB[i], x: r2(x), z: r2(zB - 0.72), r: 0 });
    }
  }
  ds.push({ id: "lvTu", loai: "tu", x: r2(L.x1 + 0.3), z: r2((L.z1 + L.z2) / 2), r: GOC90, dai: 1.2 });
  ds.push({ id: "lvCay", loai: "cay", x: r2(L.x1 + 0.45), z: r2(L.z2 - 0.45), r: 0 });
  return ds;
}

// Bảng chi tiết kệ: màu theo tầng (T1 → T7) + 1 dòng mã (số tem · tồn; tồn 0 thì mờ).
const MAU_TANG = ["#0E7A43", "#2563EB", "#7C3AED", "#EA580C", "#DB2777", "#0891B2", "#CA8A04"];
type MaCT = { ma: string; tem: number; ton: number; sl: number | null; dvt: string };
function DongMaCT({ x }: { x: MaCT }) {
  const so = (v: number) => (Math.round(v * 1000) / 1000).toLocaleString("vi-VN");
  const het = x.tem ? x.ton <= 0 : !x.sl;
  return (
    <div className={`flex items-center justify-between gap-2 border-b border-[#F0F3F1] py-1.5 last:border-0 ${het ? "opacity-55" : ""}`}>
      <span className="font-mono text-[15px] font-bold text-[#0F1F17]">{x.ma}</span>
      <span className="flex shrink-0 items-center gap-1.5 text-[14px]">
        {x.tem > 0 && <span className="rounded-md bg-[#E5F3EB] px-1.5 py-0.5 text-[12.5px] font-bold text-[#0E7A43]">{x.tem} tem</span>}
        <b className="text-[#1F2A24]">{x.tem ? `${so(x.ton)} ${x.dvt}` : x.sl != null ? `${so(x.sl)} ${x.dvt}` : "—"}</b>
      </span>
    </div>
  );
}

// Phòng tự thêm (đồ vật "phong" / "phongLong" lồng thép): khung trên sàn; vuong90 = xoay bội số 90° (mới tính đi bộ / dính tường được).
const laPhong = (loai: string | undefined) => loai === "phong" || loai === "phongLong";
// Đồ mẫu trong phòng lồng thép (như khu giày mẫu ngoài kho): pallet thùng giấy dọc vách sau, chồng thùng dọc vách trái,
// bàn gỗ bày giày ở giữa (chừa lối từ cửa vào). Toạ độ cục bộ phòng → toạ độ sàn.
function doMauPhong(p: DoVat3D): DoVat3D[] {
  const W = p.dai ?? 6, D = p.sau ?? 5, c = Math.cos(p.r), sn = Math.sin(p.r);
  const ds: DoVat3D[] = [];
  const id = () => Math.random().toString(36).slice(2, 10);
  const dat = (loai: string, lx: number, lz: number, lr: number, dai?: number) =>
    ds.push({ id: id(), loai, x: r2(p.x + lx * c + lz * sn), z: r2(p.z - lx * sn + lz * c), r: Math.round((p.r + lr) * 10000) / 10000, ...(dai ? { dai } : {}) });
  const soPallet = Math.max(1, Math.floor((W - 0.6) / 1.35));
  for (let i = 0; i < soPallet; i++) dat("thungPallet", -W / 2 + 0.35 + 0.6 + i * 1.35, -D / 2 + 0.7, 0);
  if (D >= 3.5) for (let i = 0; i < Math.floor((D - 2.8) / 0.7); i++) dat("thung", -W / 2 + 0.4, -D / 2 + 1.75 + i * 0.7, GOC90);
  const zBan = D >= 4 ? 0.35 : 0.1;
  const dBan = Math.max(1, Math.min(2.5, Math.floor((W / 2 - 1.3) * 2) / 2));
  if (W >= 4.6) {
    dat("banGiay", -0.75 - dBan / 2, zBan, 0, dBan);
    dat("banGiay", 0.75 + dBan / 2, zBan, 0, dBan);
  } else dat("banGiay", 0, zBan - 0.6, 0, Math.max(1, Math.min(2, W - 1.2)));
  return ds;
}
function hcnPhong(p: DoVat3D) {
  const W = p.dai ?? 8, D = p.sau ?? 6;
  const doc = Math.abs(Math.sin(p.r)) > 0.7;
  const hx = (doc ? D : W) / 2, hz = (doc ? W : D) / 2;
  return { x1: p.x - hx, x2: p.x + hx, z1: p.z - hz, z2: p.z + hz, vuong90: Math.abs(Math.sin(2 * p.r)) < 0.05 };
}

function nhanSprite(text: string, opt: { size?: number; color?: string; bg?: string; scale?: number } = {}) {
  const size = opt.size || 64;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = `800 ${size}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + size * 0.8;
  c.width = w;
  c.height = Math.ceil(size * 1.5);
  ctx.font = `800 ${size}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  if (opt.bg) {
    ctx.fillStyle = opt.bg;
    const r = size * 0.35;
    ctx.beginPath();
    ctx.roundRect(0, 0, c.width, c.height, r);
    ctx.fill();
  }
  ctx.fillStyle = opt.color || "#0f1f17";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, c.width / 2, c.height / 2 + size * 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  const s = opt.scale || 0.5;
  sp.scale.set((s * c.width) / c.height, s, 1);
  return sp;
}

// Thẻ nổi nhiều dòng cho vùng đang chọn (25/11/2026): nền xanh than trong mờ, viền xanh ngọc, mũi nhọn chỉ xuống; dòng 1 to.
function theNoi(dong: DongNhan[]) {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  const font = (d: DongNhan) =>
    d.loai === "tieuDe" ? `800 58px "Be Vietnam Pro", "Segoe UI", sans-serif` : d.loai === "ma" ? `700 38px ui-monospace, Consolas, monospace` : `700 38px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  const cao = (d: DongNhan) => (d.loai === "tieuDe" ? 74 : 52);
  let w = 360;
  for (const d of dong) {
    ctx.font = font(d);
    w = Math.max(w, Math.ceil(ctx.measureText(d.chu).width) + 80);
  }
  const hThan = 34 + dong.reduce((n, d) => n + cao(d), 0) + 18;
  const nhon = 34;
  c.width = Math.min(w, 1400);
  c.height = hThan + nhon;
  const r = 30;
  ctx.fillStyle = "rgba(9, 32, 28, 0.88)";
  ctx.strokeStyle = "#2EE6B8";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(3, 3, c.width - 6, hThan - 6, r);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(c.width / 2 - 26, hThan - 5);
  ctx.lineTo(c.width / 2, hThan + nhon - 4);
  ctx.lineTo(c.width / 2 + 26, hThan - 5);
  ctx.closePath();
  ctx.fillStyle = "#2EE6B8";
  ctx.fill();
  // vạch màu bên trái
  ctx.fillStyle = "#2EE6B8";
  ctx.fillRect(22, 30, 8, hThan - 60);
  let y = 34;
  ctx.textBaseline = "top";
  for (const d of dong) {
    ctx.font = font(d);
    ctx.fillStyle = d.loai === "tieuDe" ? "#FFFFFF" : d.loai === "so" ? "#7CF3D2" : d.loai === "mo" ? "#9FB8B0" : "#E6F4EF";
    ctx.fillText(d.chu, 48, y + (d.loai === "tieuDe" ? 4 : 6));
    y += cao(d);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // Cỡ cố định trên màn hình (không to / nhỏ theo khoảng cách) — vòng lặp đặt lại scale theo chiều cao khung (xem hoatDongDuongVung).
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
  sp.renderOrder = 20;
  sp.userData = { cw: c.width, ch: c.height };
  sp.center.set(0.5, 0); // đáy (mũi nhọn) đặt đúng điểm neo
  return sp;
}

// Vân nền: bê tông xám (khu kệ) / gạch men trắng (góc văn phòng) / màn hình máy tính (bảng tính).
function texCanvas(w: number, h: number, ve: (ctx: CanvasRenderingContext2D) => void, lap?: [number, number]) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  ve(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (lap) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(lap[0], lap[1]);
  }
  return t;
}
function texBeTong(lap: [number, number]) {
  return texCanvas(
    256,
    256,
    (ctx) => {
      ctx.fillStyle = "#8b9196";
      ctx.fillRect(0, 0, 256, 256);
      let s = 12345;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 70; i++) {
        const v = Math.floor(120 + rnd() * 40);
        ctx.fillStyle = `rgba(${v},${v + 4},${v + 8},0.18)`;
        ctx.beginPath();
        ctx.ellipse(rnd() * 256, rnd() * 256, 10 + rnd() * 40, 6 + rnd() * 26, rnd() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 2500; i++) {
        const v = Math.floor(100 + rnd() * 90);
        ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
        ctx.fillRect(rnd() * 256, rnd() * 256, 1.5, 1.5);
      }
    },
    lap
  );
}
function texGach(lap: [number, number]) {
  return texCanvas(
    128,
    128,
    (ctx) => {
      ctx.fillStyle = "#eef0ec";
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.fillRect(10, 10, 60, 30);
      ctx.strokeStyle = "#c9cfca";
      ctx.lineWidth = 3;
      ctx.strokeRect(0, 0, 128, 128);
    },
    lap
  );
}
// Bảng giới thiệu trên đỉnh tường sau (20/11/2026): "KHO VẬT TƯ MẪU".
function texBienGioiThieu() {
  return texCanvas(1600, 300, (ctx) => {
    const gr = ctx.createLinearGradient(0, 0, 0, 300);
    gr.addColorStop(0, "#119153");
    gr.addColorStop(1, "#0B5E34");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 1600, 300);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, 1564, 264);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '900 150px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText("KHO VẬT TƯ MẪU", 800, 128);
    ctx.font = '600 44px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillStyle = "#d1fae5";
    ctx.fillText("SAMPLE MATERIAL WAREHOUSE  ·  PU · DA · MESH · ĐẾ", 800, 238);
  });
}

// Phím / nút điều khiển: camera (khi không đi bộ) và người (khi bấm Di chuyển).
type KieuDi = "toi" | "lui" | "trai" | "phai" | "xoayTrai" | "xoayPhai" | "ngang" | "cui" | "gan" | "xa" | "goc";
type PhimNguoi = "toi" | "lui" | "trai" | "phai" | "nhanh";

// xem: mã link xem không cần đăng nhập (trang /phong-3d?k=…) — chỉ xem + tìm, không sửa sơ đồ.
export default function KhoPhong3D({ xem }: { xem?: string } = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<SoDo3D | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tim, setTim] = useState<Tim3D[] | null>(null);
  const [dangTim, setDangTim] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null);
  const [chon, setChon] = useState<CellHit | null>(null);
  const [trongO, setTrongO] = useState<{ tems: Tem[]; tonKho: KeTonKho[] } | null>(null);
  // 25/11/2026: bấm 1 ô trên kệ → chọn ô; đổi sang cả tầng / cả kệ ở bảng bên.
  const [muc, setMuc] = useState<MucChon>("o");
  useEffect(() => setMuc("o"), [chon]);
  const [sua, setSua] = useState(false);
  const [keChon, setKeChon] = useState<string | null>(null);
  const [doi, setDoi] = useState(false);
  const [luu, setLuu] = useState<string | null>(null);
  const [lan, setLan] = useState(0);
  const [diBo, setDiBo] = useState(false);
  const [keGan, setKeGan] = useState<string | null>(null); // đang đi bộ: kệ ngay trước mặt ông chú
  const [chiTiet, setChiTiet] = useState<Ke3D | null>(null); // bảng "Xem chi tiết" cả kệ
  const [ctData, setCtData] = useState<{ tems: Tem[]; tonKho: KeTonKho[] } | null>(null);
  const [ctLoc, setCtLoc] = useState(""); // lọc mã trong bảng chi tiết kệ
  const nutKeRef = useRef<HTMLButtonElement>(null);
  const [anNhom, setAnNhom] = useState<Nhom[]>([]);
  const [keAn, setKeAn] = useState<string[]>([]); // kệ đã ẩn hẳn (lưu trong sơ đồ)
  const [dangChi, setDangChi] = useState<string | null>(null); // chỗ để đang vẽ đường dẫn tới (25/11/2026)
  const [hienTam, setHienTam] = useState<string | null>(null); // kệ đang ẩn nhưng tạm hiện vì bấm vào kết quả tìm mã
  const [toanMan, setToanMan] = useState(false);
  // Điện thoại không có requestFullscreen cho khung (iPhone Safari) → phủ kín màn hình bằng CSS (25/11/2026).
  const [phuMan, setPhuMan] = useState(false);
  // Điện thoại xoay ngang (rộng ≥ 640 nhưng thấp ≤ 500, 25/11/2026): giao diện gọn riêng — tiêu đề + ô tìm + nút 1 hàng mỏng,
  // khung 3D gần trọn màn hình, bảng đi bộ nhỏ. (Điện thoại dọc dùng lớp Tailwind mặc định / sm: như cũ.)
  const [ngang, setNgang] = useState(false);
  useEffect(() => {
    const f = () => setNgang(window.innerWidth >= 640 && window.innerHeight <= 500);
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  const [linkMo, setLinkMo] = useState(false);
  const [link, setLink] = useState<Link3D | undefined>(undefined);
  const [linkBao, setLinkBao] = useState<string | null>(null);
  // Đồ vật tự thêm (20/11/2026)
  const [suaDo, setSuaDo] = useState(false);
  const [doVat, setDoVat] = useState<DoVat3D[]>([]);
  const [doVatGoc, setDoVatGoc] = useState<DoVat3D[]>([]);
  const [chonDo, setChonDo] = useState<string | null>(null);
  const [loaiThem, setLoaiThem] = useState<string | null>(null);
  const [doiDo, setDoiDo] = useState(false);
  const [baoDo, setBaoDo] = useState<string | null>(null);
  const [tuong, setTuong] = useState<Tuong3D>(TUONG0);
  const [tuongGoc, setTuongGoc] = useState<Tuong3D>(TUONG0);
  // Cửa / cửa kính / cửa sổ gắn tường khoét lỗ tường → đổi chỗ / dài ngắn thì dựng lại cảnh (đồ khác đổi thì không).
  const khoaLo = useMemo(
    () =>
      doVat
        .filter((d) => LO_TUONG[d.loai])
        .map((d) => `${d.loai}:${d.x}:${d.z}:${d.r}:${d.dai ?? ""}`)
        .join("|"),
    [doVat]
  );

  // Trạng thái dùng trong vòng vẽ three.js (không render lại React).
  const st = useRef({
    pos: {} as Record<string, Pos>,
    nhay: new Set<string>(), // "K10 T2 Ô2" hoặc "K16" (cả kệ)
    sua: false,
    keChon: null as string | null,
    an: new Set<string>(), // key kệ đang ẩn
    doVat: [] as DoVat3D[],
    suaDo: false,
    loaiThem: null as string | null,
    chonDo: null as string | null,
    cb: null as null | {
      them: (loai: string, x: number, z: number, r?: number, dai?: number) => void;
      chon: (id: string | null) => void;
      keGan: (k: string | null) => void;
      doi: (id: string, x: number, z: number, r?: number) => void;
      tuong: (canh: CanhTuong, v: number) => void;
      doiPhong: (d: number, L: { x1: number; x2: number; z1: number; z2: number }) => void;
      cuaPhong: (id: string, t: number, sv: number) => void;
    },
    cam: null as null | { p: THREE.Vector3; t: THREE.Vector3 }, // giữ góc nhìn khi dựng lại cảnh (VD sau khi kéo tường)
    diBo: false,
    // 21/11/2026 chống kẹt tự đi / tự xoay: phim = nút đang giữ trên bảng Di chuyển; maGiu = phím bàn phím đang giữ
    // (theo ev.code nên bộ gõ tiếng Việt Unikey / Telex không làm sai keyup) + lúc nhận keydown cuối (tự nhả nếu mất keyup).
    phim: new Set<PhimNguoi>(),
    maGiu: new Map<string, number>(),
    // 25/11/2026: cần điều khiển tròn (điện thoại ngang): x âm = quay trái, y âm = đi tới; mỗi trục −1…1.
    can: { x: 0, y: 0 },
    bay: null as null | { t0: number; fromP: THREE.Vector3; toP: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3 },
    api: null as null | {
      bayToi: (keKey: string, tang: number | null, o: number | null) => void;
      datViTri: (k: string, p: Pos) => void;
      di: (k: KieuDi) => void;
      capNhatAn: () => void;
      batDiBo: (bat: boolean) => void;
      veBan: () => void;
      veDoVat: () => void;
      vienDo: () => void;
      boChonKe: () => void;
      // 25/11/2026: đường dẫn từ ông chú tới chỗ mã đang tìm; khối nổi bật vùng đang chọn (ô / tầng / cả kệ).
      chiDuong: (keKey: string, tang: number | null, o: number | null) => void;
      boDuong: () => void;
      nhinDuong: () => void;
      diTheoDuong: () => void;
      chonVung: (keKey: string, tang: number | null, o: number | null, dong: DongNhan[]) => void;
      boVung: () => void;
    },
    choDiTheo: false, // bấm "Đi tới đây" khi chưa đi bộ: bật đi bộ xong thì đi theo đường
  });

  useEffect(() => {
    let huy = false;
    setLoi(null);
    (xem ? fetchSoDo3DXem(xem) : fetchSoDo3D())
      .then((d) => {
        if (huy) return;
        d = { ...d, ke: d.ke.map((k) => (laLV(k.ten) ? { ...k, tang: LV.tang, o: LV.o } : { ...k, tang: TANG, o: SO_O })) };
        const tu = tuXep(d.ke);
        const pos: Record<string, Pos> = {};
        d.ke.forEach((k) => (pos[k.key] = k.viTri || tu[k.key]));
        st.current.pos = pos;
        setKeAn(d.ke.filter((k) => pos[k.key]?.an).map((k) => k.key));
        setHienTam(null);
        const dem: SoDo3D["dem"] = {};
        Object.entries(d.dem).forEach(([k, v]) => (dem[k.toUpperCase()] = v));
        setData({ ...d, dem });
        // Đồ dựng sẵn (dãy kệ sắt kem, góc văn phòng, phòng làm việc) chưa lưu lần nào thì dựng theo khung phòng; lưu rồi thì chỉ dùng bản đã lưu.
        const tg = d.tuong || TUONG0;
        const kp = khungPhong(d.ke, pos, tg);
        const dv = [
          ...(tg.keSan ? [] : keSanMacDinh(d.ke, pos)),
          ...(tg.vpSan ? [] : vpMacDinh(kp)),
          ...(tg.lvSan || tg.coLV === false ? [] : lvMacDinh(kp)),
          ...(tg.vachSan ? [] : vachMacDinh(kp)),
          ...(d.doVat || []),
        ];
        setDoVat(dv);
        setDoVatGoc(dv);
        setTuong(d.tuong || TUONG0);
        setTuongGoc(d.tuong || TUONG0);
        setDoiDo(false);
        setChonDo(null);
      })
      .catch((e) => !huy && setLoi(e instanceof Error ? e.message : "Không tải được sơ đồ kho"));
    return () => {
      huy = true;
    };
  }, [lan, xem]);

  // Tổng hàng cả kệ (tem + dòng tồn kho, mọi tầng / ô) — dùng cho kệ đồ lặt vặt.
  const tongKe = useMemo(() => {
    const m = new Map<string, { tem: number; dong: number }>();
    if (!data) return m;
    for (const k of data.ke) {
      const T = k.ten.toUpperCase();
      const s = { tem: 0, dong: 0 };
      for (const [kk, v] of Object.entries(data.dem)) {
        if (kk === T || kk.startsWith(`${T} `)) {
          s.tem += v.tem;
          s.dong += v.dong;
        }
      }
      m.set(k.key, s);
    }
    return m;
  }, [data]);

  // ---------- Dựng cảnh 3D ----------
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !data) return;
    const S = st.current;
    S.doVat = doVat; // bản mới nhất (effect đồng bộ doVat chạy sau effect này)
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // 21/11/2026 mượt hơn: bóng đổ không vẽ lại mỗi khung (nặng nhất cảnh) mà 1/3 khung — người đi vẫn có bóng theo kịp.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    // 21/11/2026: nền ngoài phòng màu da trời (trên đậm, xuống dưới nhạt) cho dịu mắt thay vì xám.
    {
      const c = document.createElement("canvas");
      c.width = 4;
      c.height = 256;
      const ctx = c.getContext("2d")!;
      const gr = ctx.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, "#8ecdf2");
      gr.addColorStop(0.55, "#bfe3f8");
      gr.addColorStop(1, "#e4f3fc");
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 4, 256);
      const tx = new THREE.CanvasTexture(c);
      tx.colorSpace = THREE.SRGBColorSpace;
      scene.background = tx;
    }
    const camera = new THREE.PerspectiveCamera(45, host.clientWidth / host.clientHeight, 0.1, 500);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 0.8;
    controls.maxDistance = 110;
    controls.zoomSpeed = 1.2;

    // ---- Khung phòng: theo các kệ + góc văn phòng ở cuối dãy ----
    const nens = data.ke.map((k) => ({ k, n: nenKe(k.ten, S.pos[k.key]) }));
    const nChinh = nens.filter((v) => !laLV(v.k.ten)).map((v) => v.n);
    // Tường: khung tự tính theo kệ, rồi dời ra / vào theo `tuong` (người quản trị kéo tường ở chế độ "Thêm đồ vật").
    const KP = khungPhong(data.ke, S.pos, tuong);
    const { nChinhX1, nChinhZ2, zLatVat, minX, OX, maxX, minZ, maxZ, cua1, cua2 } = KP;
    const LVP = KP.lv; // phòng làm việc phía trước (null = tắt)
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const rongX = maxX - minX, sauZ = maxZ - minZ;
    // Vật cản cho người đi (AABB): kệ (tính lại khi kéo kệ / ẩn kệ) + đồ cố định.
    const vatCo: { x1: number; x2: number; z1: number; z2: number }[] = [];

    scene.add(new THREE.HemisphereLight(0xffffff, 0xaeb8b2, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.45);
    sun.position.set(cx + 10, 26, cz + 12);
    sun.target.position.set(cx, 0, cz);
    scene.add(sun.target);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const nua = Math.max(rongX, sauZ + (LVP ? LVP.z2 - LVP.z1 : 0)) / 2 + 6;
    Object.assign(sun.shadow.camera, { left: -nua, right: nua, top: nua, bottom: -nua, near: 1, far: 90 });
    sun.shadow.bias = -0.0004;
    scene.add(sun);

    // Sàn: nền xám bên ngoài, bê tông trong kho, gạch men ở góc văn phòng
    // 20/11/2026: trước rộng hơn phòng 80 m (khung xám to) → giờ ôm sát kho + phòng làm việc + đồ vật đặt ngoài, chừa 3 m (datNenNgoai).
    const ngoai = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: "#cfe6f5", roughness: 1 }));
    ngoai.rotation.x = -Math.PI / 2;
    ngoai.position.y = -0.01;
    scene.add(ngoai);
    const datNenNgoai = (b?: THREE.Box3) => {
      const x1 = Math.min(minX, LVP ? LVP.x1 : minX, b && !b.isEmpty() ? b.min.x : minX) - 3;
      const x2 = Math.max(maxX, LVP ? LVP.x2 : maxX, b && !b.isEmpty() ? b.max.x : maxX) + 3;
      const z1 = Math.min(minZ, b && !b.isEmpty() ? b.min.z : minZ) - 3;
      const z2 = Math.max(maxZ, LVP ? LVP.z2 : maxZ, b && !b.isEmpty() ? b.max.z : maxZ) + 3;
      ngoai.scale.set(x2 - x1, z2 - z1, 1);
      ngoai.position.set((x1 + x2) / 2, -0.01, (z1 + z2) / 2);
    };
    datNenNgoai();
    const xKho2 = Math.min(OX, maxX); // tường phải kéo vào quá góc văn phòng thì sàn bê tông dừng ở tường
    const sanKho = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.max(0.1, xKho2 - minX), sauZ),
      new THREE.MeshStandardMaterial({ map: texBeTong([Math.max(0.1, xKho2 - minX) / 4, sauZ / 4]), roughness: 0.75, metalness: 0.05 })
    );
    sanKho.rotation.x = -Math.PI / 2;
    sanKho.position.set((minX + xKho2) / 2, 0, cz);
    sanKho.receiveShadow = true;
    scene.add(sanKho);
    const sanVp = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(0.1, maxX - OX), sauZ), new THREE.MeshStandardMaterial({ map: texGach([Math.max(0.1, maxX - OX) / 0.6, sauZ / 0.6]), roughness: 0.4 }));
    sanVp.rotation.x = -Math.PI / 2;
    sanVp.visible = maxX - OX > 0.2;
    sanVp.position.set((OX + maxX) / 2, 0.003, cz);
    sanVp.receiveShadow = true;
    scene.add(sanVp);
    if (LVP) {
      const w = LVP.x2 - LVP.x1, dz = LVP.z2 - LVP.z1;
      const sanLV = new THREE.Mesh(new THREE.PlaneGeometry(w, dz), new THREE.MeshStandardMaterial({ map: texGach([w / 0.6, dz / 0.6]), roughness: 0.4 }));
      sanLV.rotation.x = -Math.PI / 2;
      sanLV.position.set((LVP.x1 + LVP.x2) / 2, 0.003, (LVP.z1 + LVP.z2) / 2);
      sanLV.receiveShadow = true;
      scene.add(sanLV);
    }
    // Vạch vàng 2 bên lối đi chính: từ 20/11/2026 là đồ vật "lineVang" (vachMacDinh), người dùng tự vẽ thêm / sửa / xoá.

    // Tường: mặt phẳng chỉ vẽ mặt trong → nhìn từ ngoài vào thì tường phía mình tự ẩn, vẫn thấy rõ bên trong.
    const matTuong = new THREE.MeshStandardMaterial({ color: "#f3f4f1", roughness: 0.92, side: THREE.FrontSide });
    const matChan = new THREE.MeshStandardMaterial({ color: "#7d8a85", roughness: 0.8, side: THREE.FrontSide });
    const matTuongVien = new THREE.LineBasicMaterial({ color: "#8f9a95" });
    const matTuongs: THREE.Mesh[] = []; // mặt tường, bấm kéo được khi "Thêm đồ vật" (userData.canh)
    const veMat = (canh: CanhTuong | null, x1: number, z1: number, x2: number, z2: number, y1 = 0, y2 = TUONG_CAO, vienTren = true) => {
      const dai = Math.hypot(x2 - x1, z2 - z1);
      if (dai < 0.01) return;
      const goc = Math.atan2(-(z2 - z1), x2 - x1); // pháp tuyến hướng vào trong khi đi ngược chiều kim đồng hồ nhìn từ trên
      const m = new THREE.Mesh(new THREE.PlaneGeometry(dai, y2 - y1), matTuong);
      m.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
      m.rotation.y = goc;
      m.receiveShadow = true;
      if (canh) {
        m.userData.canh = canh;
        matTuongs.push(m);
      }
      scene.add(m);
      if (y1 === 0) {
        const c = new THREE.Mesh(new THREE.PlaneGeometry(dai, 0.14), matChan);
        c.position.set((x1 + x2) / 2, 0.07, (z1 + z2) / 2);
        c.rotation.y = goc;
        c.translateZ(0.012);
        if (canh) {
          c.userData.canh = canh;
          matTuongs.push(c);
        }
        scene.add(c);
      }
      if (vienTren) {
        const vien = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x1, y2, z1), new THREE.Vector3(x2, y2, z2)]);
        scene.add(new THREE.Line(vien, matTuongVien));
      }
    };
    // Lỗ trên 1 đoạn tường (thẳng trục x hoặc z) do cửa / cửa kính / cửa sổ gắn sát tường: t = vị trí theo chiều đoạn (0–1).
    const loTren = (x1: number, z1: number, x2: number, z2: number) => {
      const doc = Math.abs(z2 - z1) > Math.abs(x2 - x1);
      if (doc ? Math.abs(x2 - x1) > 0.01 : Math.abs(z2 - z1) > 0.01) return [];
      const v = doc ? x1 : z1, a0 = doc ? z1 : x1, dai = (doc ? z2 : x2) - a0;
      const out: { t1: number; t2: number; y1: number; y2: number }[] = [];
      for (const d of S.doVat) {
        const lo = LO_TUONG[d.loai];
        if (!lo || Math.abs((doc ? d.x : d.z) - v) > 0.12) continue;
        const L = d.dai ?? monDo(d.loai)?.dai?.mac ?? 1;
        const c = doc ? d.z : d.x;
        let t1 = (c - L / 2 - a0) / dai, t2 = (c + L / 2 - a0) / dai;
        if (t1 > t2) [t1, t2] = [t2, t1];
        t1 = Math.max(0, t1);
        t2 = Math.min(1, t2);
        if (t2 > t1) out.push({ t1, t2, y1: lo[0], y2: lo[1] });
      }
      return out.sort((p, q) => p.t1 - q.t1);
    };
    const veTuong = (canh: CanhTuong | null, x1: number, z1: number, x2: number, z2: number, y1 = 0, y2 = TUONG_CAO) => {
      const lo = loTren(x1, z1, x2, z2);
      if (!lo.length) return veMat(canh, x1, z1, x2, z2, y1, y2);
      const P = (k: number) => [x1 + (x2 - x1) * k, z1 + (z2 - z1) * k] as const;
      const cat = (ta: number, tb: number, ya: number, yb: number) => {
        if (tb - ta < 1e-4 || yb - ya < 0.01) return;
        const [ax, az] = P(ta), [bx, bz] = P(tb);
        veMat(canh, ax, az, bx, bz, ya, yb, yb === y2);
      };
      let k = 0;
      for (const o of lo) {
        const t1 = Math.max(k, o.t1);
        if (o.t2 <= t1) continue;
        cat(k, t1, y1, y2);
        cat(t1, o.t2, y1, Math.min(y2, Math.max(y1, o.y1))); // dưới lỗ (cửa sổ)
        cat(t1, o.t2, Math.max(y1, Math.min(y2, o.y2)), y2); // trên lỗ
        k = o.t2;
      }
      cat(k, 1, y1, y2);
    };
    // Bảng giới thiệu "KHO VẬT TƯ MẪU" gắn trên đỉnh tường sau, giữa dãy kệ chính.
    {
      const xb = nChinh.length ? (nChinhX1 + Math.max(...nChinh.map((n) => n.x2))) / 2 : cx;
      const rong = 9, cao = (rong * 300) / 1600;
      const nen = new THREE.Mesh(new THREE.BoxGeometry(rong + 0.2, cao + 0.2, 0.08), new THREE.MeshStandardMaterial({ color: "#1f2937", roughness: 0.6 }));
      nen.position.set(xb, TUONG_CAO + cao / 2 + 0.05, minZ + 0.02);
      scene.add(nen);
      const bien = new THREE.Mesh(new THREE.PlaneGeometry(rong, cao), new THREE.MeshBasicMaterial({ map: texBienGioiThieu() }));
      bien.position.set(xb, TUONG_CAO + cao / 2 + 0.05, minZ + 0.07);
      scene.add(bien);
    }
    // Đi quanh phòng: sau (minZ, trái → phải), phải, trước (phải → trái, chừa cửa), trái.
    veTuong("sau", minX, minZ, maxX, minZ);
    veTuong("phai", maxX, minZ, maxX, maxZ);
    veTuong("trai", minX, maxZ, minX, minZ);
    // Tường trước (phải → trái): chừa cửa chính; đoạn giáp phòng làm việc là vách kính (có cửa kính sang phòng làm việc).
    const matKinh = new THREE.MeshStandardMaterial({ color: "#bfe3ef", transparent: true, opacity: 0.25, roughness: 0.1, metalness: 0.2, depthWrite: false });
    const matNhomK = new THREE.MeshStandardMaterial({ color: "#c9ced1", metalness: 0.6, roughness: 0.35 });
    const hopK = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
      const k = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      k.position.set(x, y, z);
      scene.add(k);
      return k;
    };
    const vachKinh = (a: number, b: number, y1 = 0) => {
      hopK(a - b, TUONG_CAO - y1, 0.03, matKinh, (a + b) / 2, (y1 + TUONG_CAO) / 2, maxZ);
      if (y1 === 0) hopK(a - b, 0.1, 0.08, matNhomK, (a + b) / 2, 0.05, maxZ);
      hopK(a - b, 0.06, 0.08, matNhomK, (a + b) / 2, TUONG_CAO - 0.03, maxZ);
      const n = Math.max(1, Math.round((a - b) / 1.2));
      for (let i = 0; i <= n; i++) hopK(0.05, TUONG_CAO - y1, 0.08, matNhomK, b + ((a - b) * i) / n, (y1 + TUONG_CAO) / 2, maxZ);
    };
    {
      const o1 = LVP ? Math.max(LVP.x1, minX) : NaN, o2 = LVP ? Math.min(LVP.x2, maxX) : NaN;
      const coCuaLV = !!LVP && !isNaN(LVP.d1);
      const moc = [minX, maxX, cua1, cua2, ...(LVP ? [o1, o2] : []), ...(coCuaLV ? [LVP!.d1, LVP!.d2] : [])]
        .filter((x) => x >= minX && x <= maxX)
        .sort((a, b) => b - a);
      for (let i = 0; i + 1 < moc.length; i++) {
        const a = moc[i], b = moc[i + 1];
        if (a - b < 0.01) continue;
        const g = (a + b) / 2;
        const laCua = g > cua1 && g < cua2;
        const laCuaLV = coCuaLV && g > LVP!.d1 && g < LVP!.d2;
        const giapLV = !!LVP && g > o1 && g < o2;
        if (!giapLV) veTuong("truoc", a, maxZ, b, maxZ, laCua ? 2.25 : 0, TUONG_CAO);
        else if (laCua || laCuaLV) vachKinh(a, b, 2.25);
        else vachKinh(a, b);
      }
      if (coCuaLV) {
        for (const x of [LVP!.d1, LVP!.d2]) hopK(0.06, 2.25, 0.1, matNhomK, x, 1.125, maxZ);
        hopK(LVP!.d2 - LVP!.d1, 0.06, 0.1, matNhomK, (LVP!.d1 + LVP!.d2) / 2, 2.25, maxZ);
        // 20/11/2026: bỏ nhãn xanh "Phòng làm việc" tự gắn trên cửa — tên phòng dùng đồ vật "Biển tên phòng" (tự gõ, sửa / xoá được).
      }
    }
    // Phòng làm việc phía trước: tường phải, trước, trái (kéo được); đoạn tường sau lòi ra ngoài kho (nếu phòng rộng hơn kho về bên trái).
    if (LVP) {
      veTuong("lvPhai", LVP.x2, LVP.z1, LVP.x2, LVP.z2);
      veTuong("lvSau", LVP.x2, LVP.z2, LVP.x1, LVP.z2);
      veTuong("lvTrai", LVP.x1, LVP.z2, LVP.x1, LVP.z1);
      if (LVP.x1 < minX - 0.01) veTuong(null, LVP.x1, LVP.z1, Math.min(minX, LVP.x2), LVP.z1);
      if (LVP.x2 > maxX + 0.01) veTuong(null, Math.max(maxX, LVP.x1), LVP.z1, LVP.x2, LVP.z1);
    }
    // Khung cửa nhôm + cánh kính mở
    const matNhom = new THREE.MeshStandardMaterial({ color: "#c9ced1", metalness: 0.6, roughness: 0.35 });
    const cuaBam = (m: THREE.Mesh) => {
      m.userData.canh = "cua";
      matTuongs.push(m);
    };
    for (const x of [cua1, cua2]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.25, 0.14), matNhom);
      t.position.set(x, 1.125, maxZ);
      scene.add(t);
      cuaBam(t);
    }
    const tren = new THREE.Mesh(new THREE.BoxGeometry(cua2 - cua1, 0.1, 0.14), matNhom);
    tren.position.set((cua1 + cua2) / 2, 2.25, maxZ);
    scene.add(tren);
    cuaBam(tren);
    const canh = new THREE.Mesh(
      new THREE.BoxGeometry(cua2 - cua1 - 0.08, 2.15, 0.02),
      new THREE.MeshStandardMaterial({ color: "#bfe3ef", transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.2 })
    );
    canh.geometry.translate((cua2 - cua1 - 0.08) / 2, 0, 0);
    canh.position.set(cua1 + 0.04, 1.1, maxZ - 0.02);
    canh.rotation.y = 1.1; // mở vào trong phòng
    scene.add(canh);
    cuaBam(canh);
    const bienCua = nhanSprite("Lối vào", { bg: "#0E7A43", color: "#ffffff", size: 56, scale: 0.42 });
    bienCua.position.set((cua1 + cua2) / 2, 2.6, maxZ - 0.1);
    scene.add(bienCua);
    vatCo.push({ x1: cua1 - 0.1, x2: cua1 + 0.7, z1: maxZ - 1.4, z2: maxZ }); // cánh cửa mở

    // Cột trắng sát tường sau, ở giữa các lối đi giữa cặp kệ (cách 1 lối có 1 cột)
    const matCot = new THREE.MeshStandardMaterial({ color: "#f7f7f4", roughness: 0.85 });
    const matDo = new THREE.MeshStandardMaterial({ color: "#dc2626", roughness: 0.5 });
    const daySau = [...nChinh].sort((a, b) => a.x1 - b.x1);
    const xCot: number[] = [];
    for (let i = 1; i < daySau.length; i++) {
      const khe = daySau[i].x1 - daySau[i - 1].x2;
      if (khe >= 1.0) xCot.push((daySau[i].x1 + daySau[i - 1].x2) / 2);
    }
    const cotDung = [minX + 0.25, ...xCot.filter((_, i) => i % 2 === 1), OX - 0.25];
    for (const x of cotDung) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.5, TUONG_CAO, 0.5), matCot);
      c.position.set(x, TUONG_CAO / 2, minZ + 0.25);
      c.castShadow = true;
      c.receiveShadow = true;
      scene.add(c);
      vatCo.push({ x1: x - 0.25, x2: x + 0.25, z1: minZ, z2: minZ + 0.5 });
    }
    // Bình chữa cháy cạnh cột
    for (const x of cotDung.slice(1, 3)) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.5, 12), matDo);
      b.position.set(x + 0.36, 0.25, minZ + 0.15);
      b.castShadow = true;
      scene.add(b);
    }

    // ---- Kệ ----
    const matKhung = new THREE.MeshStandardMaterial({ color: "#1d4ed8", metalness: 0.3, roughness: 0.45 });
    const matCam = new THREE.MeshStandardMaterial({ color: "#ea580c", metalness: 0.2, roughness: 0.5 });
    const matGo = new THREE.MeshStandardMaterial({ color: "#d9bf93", roughness: 0.9 });
    const matKem = new THREE.MeshStandardMaterial({ color: "#ddd3bb", metalness: 0.25, roughness: 0.55 });
    const matVan = new THREE.MeshStandardMaterial({ color: "#e4d3b0", roughness: 0.9 });
    const matThung = new THREE.MeshStandardMaterial({ color: "#c49a6c", roughness: 0.95 });
    const matRo = new THREE.MeshStandardMaterial({ color: "#2563eb", roughness: 0.6 });
    const matKhungNhay = new THREE.MeshStandardMaterial({ color: "#ef4444", emissive: "#ef4444", emissiveIntensity: 0.6 });
    const bangMau = (ds: string[], r: number, m = 0) => ds.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }));
    const matPU = bangMau(["#1f2125", "#f1efe9", "#6b7280", "#1e3a5f", "#7c4a2d", "#9ca3af", "#3f3f46", "#b91c1c"], 0.32, 0.05);
    const matMesh = bangMau(["#4b5563", "#1f2937", "#e5e7eb", "#1e40af", "#64748b", "#0f766e", "#374151", "#cbd5e1"], 0.95);
    const matDaThuoc = bangMau(["#8b5a2b", "#a0522d", "#5c3a21", "#c08a5a", "#2b1d14", "#d2b48c"], 0.6);
    const matDe = bangMau(["#f8fafc", "#111827", "#d6b98c", "#e5e7eb"], 0.7);
    const groups = new Map<string, THREE.Group>();
    const nhanKe = new Map<string, { tang: THREE.Group; o: THREE.Group }>();
    const khungs = new Map<string, THREE.Mesh[]>();
    const cells: THREE.Mesh[] = [];
    const nenMau: THREE.Mesh[] = [];
    const geoCot = new THREE.BoxGeometry(0.08, 1, 0.08);
    const geoGiang = new THREE.BoxGeometry(0.035, 1, 0.035);
    const geoCotLV = new THREE.BoxGeometry(0.04, 1, 0.04);
    const R_CUON = 0.12;
    const geoCuon = new THREE.CylinderGeometry(R_CUON, R_CUON, D * 0.92, 18);
    const geoDa = new THREE.BoxGeometry(0.9, 0.045, D * 0.78);
    const geoThungDe = new THREE.BoxGeometry(0.62, 0.3, 0.5);
    const geoDe = new THREE.BoxGeometry(0.28, 0.03, 0.1);
    const geoThungLV = new THREE.BoxGeometry(0.42, 0.28, 0.4);
    const geoRo = new THREE.BoxGeometry(0.4, 0.17, 0.36);
    const bam = (x: string) => [...x].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    const bong = (m: THREE.Mesh) => {
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    // Hàng trong 1 ô kệ chính, vẽ theo loại: PU / Mesh = cuộn nằm ngang; Da = tấm da xếp chồng; Đế = thùng đế + đế giày.
    const doHang = (g: THREE.Group, nhom: Nhom, k: string, cx0: number, y0: number, n: number) => {
      if (!n) return;
      const so = Math.min(11, Math.max(1, Math.round(Math.log2(n + 1) * 2)));
      if (nhom === "PU" || nhom === "MESH") {
        const mats = nhom === "PU" ? matPU : matMesh;
        const lop1 = Math.min(so, 11);
        const tong = Math.min(so + Math.max(0, so - 8), 16);
        for (let i = 0; i < tong; i++) {
          const lop = i < lop1 ? 0 : 1;
          const j = lop ? i - lop1 : i;
          const soLop = lop ? tong - lop1 : lop1;
          const cu = new THREE.Mesh(geoCuon, mats[(bam(k) + i * 7) % mats.length]);
          cu.rotation.x = Math.PI / 2;
          cu.position.set(cx0 + (j - (soLop - 1) / 2) * (R_CUON * 2.05), y0 + R_CUON + lop * R_CUON * 1.75, ((bam(k + i) % 7) - 3) * 0.012);
          cu.castShadow = true;
          g.add(cu);
        }
      } else if (nhom === "DA") {
        for (let i = 0; i < so; i++) {
          const cot = i % 3;
          const cao = Math.floor(i / 3);
          const t = new THREE.Mesh(geoDa, matDaThuoc[(bam(k) + i * 5) % matDaThuoc.length]);
          t.position.set(cx0 + (cot - 1) * 0.95, y0 + 0.025 + cao * 0.05, ((bam(k + i) % 5) - 2) * 0.02);
          t.rotation.y = ((bam(k + i) % 9) - 4) * 0.03;
          t.castShadow = true;
          g.add(t);
        }
      } else if (nhom === "DE") {
        const soThung = Math.min(8, Math.max(1, Math.round(so * 0.7)));
        for (let i = 0; i < soThung; i++) {
          const t = new THREE.Mesh(geoThungDe, matThung);
          t.position.set(cx0 + ((i % 4) - 1.5) * 0.68, y0 + 0.15, (Math.floor(i / 4) ? -1 : 1) * 0.3);
          t.castShadow = true;
          g.add(t);
        }
        for (let i = 0; i < Math.min(6, so); i++) {
          const d = new THREE.Mesh(geoDe, matDe[(bam(k) + i) % matDe.length]);
          d.position.set(cx0 + ((i % 3) - 1) * 0.32 + 0.6, y0 + 0.315 + Math.floor(i / 3) * 0.032, 0.3);
          g.add(d);
        }
      }
    };

    for (const ke of data.ke) {
      const g = new THREE.Group();
      g.userData.key = ke.key;
      const nhom = nhomKe(ke.ten);
      const mauNhom = NHOM[nhom].mau;
      const khung: THREE.Mesh[] = [];
      const them = (m: THREE.Mesh, vao = true) => {
        bong(m);
        if (vao) khung.push(m);
        g.add(m);
        return m;
      };
      if (nhom === "LV") {
        // ---- Kệ đồ lặt vặt: khung sắt kem, ván gỗ, thùng giấy + rổ xanh; bấm vào xem cả kệ ----
        const rong = LV.o * LV.w;
        for (let i = 0; i <= LV.o; i++) {
          for (const sz of [-1, 1]) {
            const c = them(new THREE.Mesh(geoCotLV, matKem));
            c.scale.y = CAO_LV;
            c.position.set(rong / 2 - i * LV.w, CAO_LV / 2, (sz * LV.d) / 2);
          }
        }
        for (const x of [-rong / 2, rong / 2]) {
          for (let b = 1; b < 4; b++) {
            const s = them(new THREE.Mesh(geoCotLV, matKem));
            s.scale.set(0.5, CAO_LV, 0.5);
            s.position.set(x, CAO_LV / 2, -LV.d / 2 + (b * LV.d) / 4);
          }
        }
        for (let t = 0; t <= LV.tang; t++) {
          const y = LV.de + t * LV.h;
          them(new THREE.Mesh(new THREE.BoxGeometry(rong, 0.02, LV.d), t === LV.tang ? matKem : matVan), false).position.set(0, y, 0);
        }
        khungs.set(ke.key, khung);
        const tk = tongKe.get(ke.key) || { tem: 0, dong: 0 };
        const n = tk.tem + tk.dong;
        const soMon = n ? Math.min(LV.tang * LV.o * 2, Math.max(2, Math.round(Math.log2(n + 1) * 2.4))) : 0;
        const h0 = bam(ke.ten);
        for (let i = 0; i < soMon; i++) {
          const ch = (h0 + i * 7) % (LV.tang * LV.o * 2);
          const t = Math.floor(ch / (LV.o * 2));
          const o = Math.floor((ch % (LV.o * 2)) / 2);
          const nua2 = ch % 2;
          const laRo = (h0 + i) % 3 === 0;
          const m = new THREE.Mesh(laRo ? geoRo : geoThungLV, laRo ? matRo : matThung);
          const y = LV.de + t * LV.h + 0.01 + (laRo ? 0.085 : 0.14);
          m.position.set(rong / 2 - o * LV.w - LV.w / 2 + (nua2 ? 0.24 : -0.24), y, ((h0 + i) % 3 - 1) * 0.03);
          m.castShadow = true;
          g.add(m);
        }
        const T = ke.ten.toUpperCase();
        const mat = new THREE.MeshStandardMaterial({ color: "#ef4444", emissive: "#ff1f1f", emissiveIntensity: 0, transparent: true, opacity: 0, depthWrite: false });
        const box = new THREE.Mesh(new THREE.BoxGeometry(rong, CAO_LV, LV.d + 0.04), mat);
        box.position.set(0, CAO_LV / 2, 0);
        box.userData = { ke, tang: null, o: null, key: T, n };
        cells.push(box);
        g.add(box);
        const ten = nhanSprite(ke.ten, { bg: "#ffffff", color: "#334155", size: 64, scale: 0.42 });
        ten.position.set(0, CAO_LV + 0.32, 0);
        g.add(ten);
      } else {
        // ---- Kệ chính: khung xanh (cột + giằng chéo 2 đầu), thanh ngang cam, sàn gỗ ----
        const rong = SO_O * W;
        for (let i = 0; i <= SO_O; i++) {
          for (const sz of [-1, 1]) {
            const c = them(new THREE.Mesh(geoCot, matKhung));
            c.scale.y = CAO_KE;
            c.position.set(rong / 2 - i * W, CAO_KE / 2, (sz * D) / 2);
          }
        }
        for (const x of [-rong / 2, rong / 2]) {
          const buoc = (CAO_KE - 0.1) / TANG;
          for (let t = 0; t < TANG; t++) {
            const dai = Math.hypot(buoc, D);
            const gc = them(new THREE.Mesh(geoGiang, matKhung));
            gc.scale.y = dai;
            gc.position.set(x, 0.05 + (t + 0.5) * buoc, 0);
            gc.rotation.x = (t % 2 ? 1 : -1) * Math.atan2(D, buoc);
          }
          them(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, D), matKhung)).position.set(x, CAO_KE - 0.03, 0);
        }
        for (let t = 1; t <= TANG; t++) {
          const y = DE + (t - 1) * H;
          for (const sz of [-1, 1]) them(new THREE.Mesh(new THREE.BoxGeometry(rong, 0.09, 0.05), matCam)).position.set(0, y - 0.045, (sz * D) / 2);
          them(new THREE.Mesh(new THREE.BoxGeometry(rong - 0.02, 0.025, D - 0.06), matGo), false).position.set(0, y + 0.012, 0);
        }
        khungs.set(ke.key, khung);
        // Nền màu nhóm dưới chân kệ
        const nen = new THREE.Mesh(
          new THREE.PlaneGeometry(rong + 0.3, D + 0.3),
          new THREE.MeshBasicMaterial({ color: mauNhom, transparent: true, opacity: 0.28, depthWrite: false })
        );
        nen.rotation.x = -Math.PI / 2;
        nen.position.y = 0.015;
        g.add(nen);
        nenMau.push(nen);
        for (let t = 1; t <= TANG; t++) {
          for (let o = 1; o <= SO_O; o++) {
            const k = keyO(ke.ten, t, o);
            const d = data.dem[k];
            const n = d ? d.tem + d.dong : 0;
            const cx0 = xO(o);
            const y0 = DE + (t - 1) * H + 0.025;
            const mat = new THREE.MeshStandardMaterial({ color: "#ef4444", emissive: "#ff1f1f", emissiveIntensity: 0, transparent: true, opacity: 0, depthWrite: false });
            const box = new THREE.Mesh(new THREE.BoxGeometry(W * 0.94, H * 0.86, D * 0.96), mat);
            box.position.set(cx0, y0 + (H * 0.86) / 2, 0);
            box.userData = { ke, tang: t, o, key: k, n };
            cells.push(box);
            g.add(box);
            doHang(g, nhom, k, cx0, y0, n);
          }
        }
        // Bảng tên (màu nhóm) phía trên; số tầng ở đầu kệ có ô 1; số ô dưới chân (xepNhan() đặt theo cặp kệ; chỉ hiện ở kệ đang xem gần).
        const ten = nhanSprite(ke.ten, { bg: mauNhom, color: "#ffffff", size: 72, scale: 0.6 });
        ten.position.set(0, CAO_KE + 0.4, 0);
        g.add(ten);
        const nt = new THREE.Group();
        for (let t = 1; t <= TANG; t++) {
          const sp = nhanSprite(`T${t}`, { bg: "#ffffffd0", color: "#1e3a8a", size: 48, scale: 0.26 });
          sp.position.set(-rong / 2 - 0.32, DE + (t - 0.5) * H, 0);
          nt.add(sp);
        }
        g.add(nt);
        const no = new THREE.Group();
        for (let o = 1; o <= SO_O; o++) {
          const sp = nhanSprite(`Ô${o}`, { bg: "#ffffffd0", color: "#9a3412", size: 48, scale: 0.26 });
          sp.position.set(xO(o), 0.08, 0);
          no.add(sp);
        }
        g.add(no);
        nhanKe.set(ke.key, { tang: nt, o: no });
      }
      const p = S.pos[ke.key];
      g.position.set(p.x, 0, p.z);
      g.rotation.y = (p.r * Math.PI) / 2;
      groups.set(ke.key, g);
      scene.add(g);
    }

    // Dãy kệ sắt kem đối diện: giờ là đồ vật "Kệ thường" (xem keSanMacDinh) — vẽ chung với đồ vật tự thêm.

    // Nhãn tầng / ô theo cặp kệ (K1-K2, K3-K4…): 2 kệ cặp đứng sát cạnh nhau (cùng hướng) → một bộ T1–T5 ở giữa (gắn ở kệ số lẻ),
    // nhãn ô của mỗi kệ ở phía ngoài cặp. Không có cặp → nhãn ở mặt trước kệ. Chạy lại khi kéo / xoay kệ.
    const banCua = new Map<string, string>(); // kệ → kệ cặp đứng sát
    const xepNhan = () => {
      banCua.clear();
      const theoTen = new Map(data.ke.map((k) => [k.ten.toUpperCase(), k]));
      for (const ke of data.ke) {
        const nh = nhanKe.get(ke.key);
        const p = S.pos[ke.key];
        if (!nh || !p) continue;
        const so = soKe(ke.ten);
        const ban = so < 1000 ? theoTen.get(`K${so % 2 ? so + 1 : so - 1}`) : undefined;
        const pb = ban && !S.an.has(ban.key) ? S.pos[ban.key] : undefined;
        let zBan = 0;
        if (pb && ((pb.r - p.r) % 4 + 4) % 4 === 0) {
          const th = (p.r * Math.PI) / 2;
          const dx = pb.x - p.x, dz = pb.z - p.z;
          const lx = dx * Math.cos(th) - dz * Math.sin(th);
          const lz = dx * Math.sin(th) + dz * Math.cos(th);
          if (Math.abs(lx) < 0.6 && Math.abs(lz) > D * 0.9 && Math.abs(lz) < D + 1.5) zBan = lz;
        }
        if (zBan) {
          if (ban) banCua.set(ke.key, ban.key);
          nh.tang.userData.coBan = so % 2 === 1;
          nh.tang.position.z = zBan / 2;
          nh.o.position.z = -Math.sign(zBan) * (D / 2 + 0.3);
        } else {
          nh.tang.userData.coBan = true;
          nh.tang.position.z = D / 2;
          nh.o.position.z = D / 2 + 0.3;
        }
      }
    };

    // ---- Góc văn phòng (20/11/2026): bàn ông chú, bảng sơ đồ kệ, tủ, bàn inox, thùng giờ là đồ vật (vpMacDinh) — sửa / dời / xoá được.
    // Ở đây chỉ còn ghế xoay của ông chú: đi theo bàn "vpBan" (cập nhật trong veDoVat); xoá bàn thì ghế ẩn, ông chú đứng.
    const vp = new THREE.Group();
    scene.add(vp);
    const matSat = new THREE.MeshStandardMaterial({ color: "#9aa1a6", metalness: 0.7, roughness: 0.35 });
    const matDenVp = new THREE.MeshStandardMaterial({ color: "#1c1f23", roughness: 0.5 });
    const matGhe = new THREE.MeshStandardMaterial({ color: "#2f7d5b", roughness: 0.75 });
    const hop = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, cha: THREE.Object3D = vp) => {
      const k = bong(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m));
      k.position.set(x, y, z);
      cha.add(k);
      return k;
    };
    let banX = OX + 2.4, banZ = minZ + 0.42, banR = 0;
    let gheX = banX, gheZ = banZ + 0.72;
    // Ghế xoay xanh (lưng ghế phía +z cục bộ)
    const ghe = new THREE.Group();
    ghe.position.set(gheX, 0, gheZ);
    vp.add(ghe);
    hop(0.46, 0.08, 0.46, matGhe, 0, 0.4, 0, ghe);
    hop(0.42, 0.5, 0.06, matGhe, 0, 0.72, 0.24, ghe);
    hop(0.05, 0.36, 0.05, matSat, 0, 0.2, 0, ghe);
    for (let i = 0; i < 5; i++) {
      const c = hop(0.3, 0.03, 0.04, matDenVp, 0, 0.04, 0, ghe);
      c.rotation.y = (i * Math.PI * 2) / 5;
      c.geometry.translate(0.15, 0, 0);
    }

    // ---- Người ----
    const nguoi = taoNguoi();
    scene.add(nguoi.root);
    const N = { x: gheX, z: gheZ, yaw: Math.PI, phase: 0, amt: 0, ngoi: true, vt: 0, vq: 0 }; // vt / vq: tốc độ đi / quay hiện tại (tăng, giảm dần cho mượt)
    const vatDo: { x1: number; x2: number; z1: number; z2: number }[] = [];
    const DAU_Y = 1.35;
    const datNguoi = () => {
      nguoi.root.position.set(N.x, 0, N.z);
      nguoi.root.rotation.y = N.yaw;
    };
    datNguoi();
    const vatKe: { x1: number; x2: number; z1: number; z2: number }[] = [];
    const tinhVatKe = () => {
      vatKe.length = 0;
      for (const ke of data.ke) if (!S.an.has(ke.key)) vatKe.push(nenKe(ke.ten, S.pos[ke.key]));
    };
    // Chỗ đi được: trong kho, phòng làm việc, phòng tự thêm (xoay bội số 90°); qua tường ở cửa chính, cửa kính phòng làm việc,
    // cửa đi sẵn của phòng tự thêm và cửa / cửa kính gắn tường (tường đã khoét lỗ).
    const trongPhong = (x: number, z: number) => {
      const B = BAN_KINH;
      const trongHcn = (a: { x1: number; x2: number; z1: number; z2: number }) => x >= a.x1 + B && x <= a.x2 - B && z >= a.z1 + B && z <= a.z2 - B;
      if (trongHcn({ x1: minX, x2: maxX, z1: minZ, z2: maxZ })) return true;
      if (LVP && trongHcn(LVP)) return true;
      const quaCua = (a: number, b: number) => x >= a + B && x <= b - B && z > maxZ - B - 0.05 && z < maxZ + B + 0.05;
      if (LVP && !isNaN(LVP.d1) && quaCua(LVP.d1, LVP.d2)) return true;
      if (LVP && cua1 >= Math.max(LVP.x1, minX) && cua2 <= Math.min(LVP.x2, maxX) && quaCua(cua1, cua2)) return true; // cửa chính mở vào phòng làm việc
      const quaCuaDiem = (cx: number, cz: number, r: number, rong: number) => {
        const doc = Math.abs(Math.sin(r)) > 0.7; // cửa trên tường chạy theo trục z
        return doc ? Math.abs(x - cx) < B + 0.15 && Math.abs(z - cz) <= rong / 2 - B + 0.12 : Math.abs(z - cz) < B + 0.15 && Math.abs(x - cx) <= rong / 2 - B + 0.12;
      };
      for (const p of S.doVat) {
        if (laPhong(p.loai)) {
          const h = hcnPhong(p);
          if (!h.vuong90) continue;
          if (trongHcn(h)) return true;
          const cp = cuaPhong(p);
          if (cp) {
            const w = tuongPhong(p.dai ?? 8, p.sau ?? 6)[cp.t];
            const lx = w.o.x + w.u.x * cp.s, lz = w.o.z + w.u.z * cp.s, c = Math.cos(p.r), sn = Math.sin(p.r);
            if (quaCuaDiem(p.x + lx * c + lz * sn, p.z - lx * sn + lz * c, p.r + (cp.t >= 2 ? Math.PI / 2 : 0), CUA_PHONG)) return true;
          }
        } else if (LO_TUONG[p.loai] && LO_TUONG[p.loai][0] === 0 && quaCuaDiem(p.x, p.z, p.r, p.dai ?? monDo(p.loai)?.dai?.mac ?? 1)) return true;
      }
      return false;
    };
    const vuong = (x: number, z: number) => {
      if (!trongPhong(x, z)) return true;
      for (const b of vatKe) if (x > b.x1 - BAN_KINH && x < b.x2 + BAN_KINH && z > b.z1 - BAN_KINH && z < b.z2 + BAN_KINH) return true;
      for (const b of vatCo) if (x > b.x1 - BAN_KINH && x < b.x2 + BAN_KINH && z > b.z1 - BAN_KINH && z < b.z2 + BAN_KINH) return true;
      for (const b of vatDo) if (x > b.x1 - BAN_KINH && x < b.x2 + BAN_KINH && z > b.z1 - BAN_KINH && z < b.z2 + BAN_KINH) return true;
      return false;
    };

    // Ẩn kệ (chưa kiểm kê / theo nhóm): kệ ẩn thì không bấm được, không cản đường.
    const capNhatAn = () => {
      for (const [k, g] of groups) g.visible = !S.an.has(k);
      tinhVatKe();
      xepNhan();
    };
    capNhatAn();

    // ---- 2 người đi vòng vòng trong kho (20/11/2026): dọc lối đi chính, rẽ vào lối giữa các cặp kệ, đứng xem một lúc rồi đi tiếp ----
    const zLoi = (KP.nChinhZ2 + zLatVat - LV.d / 2) / 2;
    const xLoiA = nChinhX1 + 0.6, xLoiB = OX - 1.2;
    type Npc = { n: Nguoi; x: number; z: number; yaw: number; phase: number; amt: number; dich: { x: number; z: number; cho?: number; quay?: number }[]; cho: number; quay: number | null; ket: number };
    const npcs: Npc[] = [
      { n: taoNguoi({ toc: "#1f1f1f", ao: "#1e40af", quan: "#334155", kinh: false, khom: 0.03, da: "#d9a77f", ghiChep: "#b91c1c" }), x: xLoiA + 3, z: zLoi, yaw: Math.PI / 2, phase: 0, amt: 0, dich: [], cho: 0, quay: null, ket: 0 },
      { n: taoNguoi({ nu: true, toc: "#1a1410", ao: "#f472b6", quan: "#1f2937", kinh: false, khom: 0.02, da: "#e8bd98", ghiChep: "#0e7490" }), x: xLoiB - 4, z: zLoi + 0.5, yaw: -Math.PI / 2, phase: 0, amt: 0, dich: [], cho: 1, quay: null, ket: 0 },
    ];
    for (const c of npcs) {
      c.n.root.position.set(c.x, 0, c.z);
      c.n.root.rotation.y = c.yaw;
      scene.add(c.n.root);
    }
    const npcDich = (c: Npc) => {
      const loiCap = xCot.filter((x) => x > nChinhX1 && x < xLoiB);
      if (loiCap.length && Math.random() < 0.65) {
        const xa = loiCap[Math.floor(Math.random() * loiCap.length)];
        const zSau = minZ + 1.3 + Math.random() * Math.max(0.5, KP.nChinhZ2 - minZ - 2.8);
        // vào lối giữa 2 kệ, quay mặt sang 1 bên kệ đứng ghi chép
        c.dich = [{ x: xa, z: zLoi }, { x: xa, z: zSau, cho: 3 + Math.random() * 4, quay: Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2 }, { x: xa, z: zLoi }];
      } else {
        const dung = Math.random() < 0.45;
        c.dich = [{ x: xLoiA + Math.random() * (xLoiB - xLoiA), z: zLoi + (Math.random() - 0.5) * 0.8, cho: dung ? 2 + Math.random() * 3 : 0, ...(dung ? { quay: Math.PI } : {}) }];
      }
    };
    const diNpc = (c: Npc, dt: number, t: number) => {
      if (c.cho > 0) {
        c.cho -= dt;
        c.amt += (0 - c.amt) * Math.min(1, dt * 6);
        if (c.quay != null) {
          c.yaw += (((c.quay - c.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 4);
          c.n.root.rotation.y = c.yaw;
        }
        c.n.dung(c.phase, c.amt, t);
        return;
      }
      c.quay = null;
      if (!c.dich.length) npcDich(c);
      const d = c.dich[0];
      const dx = d.x - c.x, dz = d.z - c.z, kc = Math.hypot(dx, dz);
      if (kc < 0.15) {
        c.cho = d.cho || 0;
        c.quay = d.quay ?? null;
        c.dich.shift();
        return;
      }
      const muon = Math.atan2(dx, dz);
      const lech = ((muon - c.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      c.yaw += lech * Math.min(1, dt * 5);
      const v = Math.min(kc, 1.05 * dt * (Math.abs(lech) > 1 ? 0.3 : 1));
      const nx = c.x + Math.sin(c.yaw) * v, nz = c.z + Math.cos(c.yaw) * v;
      const vuongNguoi = Math.hypot(nx - N.x, nz - N.z) < 0.6 || npcs.some((o) => o !== c && Math.hypot(nx - o.x, nz - o.z) < 0.6);
      if (vuong(nx, nz) || vuongNguoi) {
        c.dich = [];
        c.cho = 0.4;
        if (++c.ket > 8) {
          // kẹt lâu (VD đồ vật đặt chắn lối) → đứng lại chỗ trống trên lối đi chính
          for (let k = 0; k < 20; k++) {
            const x = xLoiA + Math.random() * (xLoiB - xLoiA);
            if (!vuong(x, zLoi)) {
              c.x = x;
              c.z = zLoi;
              break;
            }
          }
          c.ket = 0;
        }
      } else {
        c.ket = 0;
        c.phase += (Math.hypot(nx - c.x, nz - c.z) / 0.62) * Math.PI;
        c.x = nx;
        c.z = nz;
        c.amt += (1 - c.amt) * Math.min(1, dt * 6);
      }
      c.n.root.position.set(c.x, 0, c.z);
      c.n.root.rotation.y = c.yaw;
      c.n.dung(c.phase, c.amt, t);
    };

    // ---- Ông chú tự đi khi không điều khiển (21/11/2026): ngồi ghế một lúc → đứng dậy đi vòng xưởng 3–4 chỗ (vào lối giữa kệ đứng xem,
    // hoặc chỗ trống bất kỳ: phòng làm việc, phòng lồng…) → về ghế ngồi → lặp lại. Tìm đường trên lưới 0,3 m (A*) tránh kệ, tường, đồ vật.
    // Bấm "Di chuyển" (đi bộ) thì người dùng điều khiển ngay; thôi đi bộ thì ông chú tự đi về ghế.
    type Diem = { x: number; z: number; cho?: number; quay?: number };
    // Tự đi ra kho khi bấm Đi bộ (25/11/2026): các điểm trên đường + hướng quay khi tới nơi.
    // sau: góc camera khi tới nơi (đi tới ô theo đường tìm mã) — đứng dọc lối đi nhìn chéo vào ô, không lọt vào kệ đối diện.
    const RK = { duong: [] as Diem[], quay: null as number | null, sau: null as null | { p: THREE.Vector3; t: THREE.Vector3 } };
    const TD = { con: 4 + Math.random() * 4, duong: [] as Diem[], chang: [] as Diem[], ve: false, cho: 0, quay: null as number | null, ket: 0, moc: { x: 0, z: 0, t: 0 }, lanKet: 0 };
    const O_LUOI = 0.3;
    const timDuong = (ax: number, az: number, bx: number, bz: number): Diem[] | null => {
      let x1 = minX, x2 = maxX, z1 = minZ, z2 = maxZ;
      const mo = (h: { x1: number; x2: number; z1: number; z2: number }) => {
        x1 = Math.min(x1, h.x1);
        x2 = Math.max(x2, h.x2);
        z1 = Math.min(z1, h.z1);
        z2 = Math.max(z2, h.z2);
      };
      if (LVP) mo(LVP);
      for (const p of S.doVat) if (laPhong(p.loai)) mo(hcnPhong(p));
      const W = Math.ceil((x2 - x1) / O_LUOI) + 1, H = Math.ceil((z2 - z1) / O_LUOI) + 1;
      if (W * H > 200000) return null;
      const X = (i: number) => x1 + i * O_LUOI, Z = (j: number) => z1 + j * O_LUOI;
      const o = new Int8Array(W * H); // 0 chưa xét, 1 đi được, 2 vướng
      const di = (i: number, j: number) => {
        if (i < 0 || j < 0 || i >= W || j >= H) return false;
        const k = j * W + i;
        if (!o[k]) o[k] = vuong(X(i), Z(j)) ? 2 : 1;
        return o[k] === 1;
      };
      const oGan = (x: number, z: number) => {
        const i0 = Math.round((x - x1) / O_LUOI), j0 = Math.round((z - z1) / O_LUOI);
        if (di(i0, j0)) return [i0, j0];
        for (let r = 1; r <= 6; r++) for (let dj = -r; dj <= r; dj++) for (let dii = -r; dii <= r; dii++) if (Math.max(Math.abs(dii), Math.abs(dj)) === r && di(i0 + dii, j0 + dj)) return [i0 + dii, j0 + dj];
        return null;
      };
      const s0 = oGan(ax, az), t0 = oGan(bx, bz);
      if (!s0 || !t0) return null;
      const sk = s0[1] * W + s0[0], tk = t0[1] * W + t0[0];
      const g = new Float32Array(W * H).fill(Infinity);
      const tu = new Int32Array(W * H).fill(-1);
      const dong = new Uint8Array(W * H);
      // hàng đợi ưu tiên nhị phân [f, k]
      const hf: number[] = [], hk: number[] = [];
      const day = (f: number, k: number) => {
        let i = hf.length;
        hf.push(f);
        hk.push(k);
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (hf[p] <= hf[i]) break;
          [hf[p], hf[i]] = [hf[i], hf[p]];
          [hk[p], hk[i]] = [hk[i], hk[p]];
          i = p;
        }
      };
      const lay = () => {
        const k = hk[0];
        const fl = hf.pop()!, kl = hk.pop()!;
        if (hf.length) {
          hf[0] = fl;
          hk[0] = kl;
          let i = 0;
          for (;;) {
            const l = i * 2 + 1, r = l + 1;
            let m = i;
            if (l < hf.length && hf[l] < hf[m]) m = l;
            if (r < hf.length && hf[r] < hf[m]) m = r;
            if (m === i) break;
            [hf[m], hf[i]] = [hf[i], hf[m]];
            [hk[m], hk[i]] = [hk[i], hk[m]];
            i = m;
          }
        }
        return k;
      };
      const hh = (k: number) => Math.hypot((k % W) - t0[0], Math.floor(k / W) - t0[1]);
      g[sk] = 0;
      day(hh(sk), sk);
      let lan = 0;
      while (hf.length && lan++ < 80000) {
        const k = lay();
        if (k === tk) break;
        if (dong[k]) continue;
        dong[k] = 1;
        const i = k % W, j = Math.floor(k / W);
        for (let dj = -1; dj <= 1; dj++)
          for (let dii = -1; dii <= 1; dii++) {
            if (!dii && !dj) continue;
            const ni = i + dii, nj = j + dj;
            if (!di(ni, nj)) continue;
            if (dii && dj && (!di(i + dii, j) || !di(i, j + dj))) continue; // không cắt góc
            if (vuong(X(i) + (dii * O_LUOI) / 2, Z(j) + (dj * O_LUOI) / 2)) continue; // vật mỏng nằm giữa 2 ô
            const nk = nj * W + ni, ng = g[k] + (dii && dj ? Math.SQRT2 : 1);
            if (ng < g[nk]) {
              g[nk] = ng;
              tu[nk] = k;
              day(ng + hh(nk), nk);
            }
          }
      }
      if (tu[tk] < 0 && tk !== sk) return null;
      const oDuong: Diem[] = [];
      for (let k = tk; k >= 0 && k !== sk; k = tu[k]) oDuong.push({ x: X(k % W), z: Z(Math.floor(k / W)) });
      oDuong.reverse();
      if (!vuong(bx, bz)) oDuong.push({ x: bx, z: bz });
      // Kéo thẳng đường: bỏ điểm giữa khi nhìn thấy thẳng tới điểm xa hơn (đi tự nhiên, không zic-zac theo ô)
      const thay = (a: Diem, b: Diem) => {
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.06);
        for (let q = 1; q < n; q++) if (vuong(a.x + ((b.x - a.x) * q) / n, a.z + ((b.z - a.z) * q) / n)) return false;
        return true;
      };
      const gon: Diem[] = [];
      let tuDiem: Diem = { x: ax, z: az };
      let i = 0;
      while (i < oDuong.length) {
        let xa = i;
        for (let q = oDuong.length - 1; q > i; q--)
          if (thay(tuDiem, oDuong[q])) {
            xa = q;
            break;
          }
        gon.push(oDuong[xa]);
        tuDiem = oDuong[xa];
        i = xa + 1;
      }
      return gon;
    };
    // Chỗ đứng cạnh ghế (đứng dậy / trước khi ngồi)
    const choDung = (): Diem => {
      const c = { x: gheX + Math.sin(banR) * 0.75, z: gheZ + Math.cos(banR) * 0.75 };
      if (!vuong(c.x, c.z)) return c;
      for (const [dx, dz] of [[0, 0.8], [0.8, 0], [-0.8, 0], [0, -0.8], [0.8, 0.8], [-0.8, 0.8]]) if (!vuong(c.x + dx, c.z + dz)) return { x: c.x + dx, z: c.z + dz };
      return c;
    };
    const lapVong = () => {
      TD.ve = false;
      TD.duong = [];
      TD.chang = [];
      const loiCap = xCot.filter((x) => x > nChinhX1 && x < xLoiB);
      const n = 3 + Math.floor(Math.random() * 2);
      for (let q = 0; q < n; q++) {
        if (loiCap.length && Math.random() < 0.55) {
          const xa = loiCap[Math.floor(Math.random() * loiCap.length)];
          const zSau = minZ + 1.3 + Math.random() * Math.max(0.5, KP.nChinhZ2 - minZ - 2.8);
          TD.chang.push({ x: xa, z: zSau, cho: 2.5 + Math.random() * 3, quay: Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2 });
        } else {
          // chỗ trống bất kỳ trong xưởng (kể cả phòng làm việc / phòng tự thêm)
          for (let k = 0; k < 30; k++) {
            const x = minX + Math.random() * (maxX - minX), z = minZ + Math.random() * ((LVP ? Math.max(maxZ, LVP.z2) : maxZ) - minZ);
            if (!vuong(x, z)) {
              TD.chang.push({ x, z, cho: Math.random() < 0.5 ? 1.5 + Math.random() * 2 : 0 });
              break;
            }
          }
        }
      }
    };
    const dungDay = () => {
      N.ngoi = false;
      const c = choDung();
      N.x = c.x;
      N.z = c.z;
      N.yaw = banR;
      datNguoi();
      lapVong();
      TD.cho = 0.6;
      TD.quay = null;
    };
    const ngoiXuong = () => {
      if (!S.doVat.some((d) => d.id === "vpBan")) {
        TD.cho = 3 + Math.random() * 3;
        lapVong();
        return;
      }
      N.ngoi = true;
      N.x = gheX;
      N.z = gheZ;
      N.yaw = banR + Math.PI;
      N.amt = 0;
      datNguoi();
      TD.con = 12 + Math.random() * 10;
      TD.ve = false;
    };
    const tuDi = (dt: number, t: number) => {
      if (TD.cho > 0) {
        TD.cho -= dt;
        N.amt += (0 - N.amt) * Math.min(1, dt * 6);
        if (TD.quay != null) N.yaw += (((TD.quay - N.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 4);
        datNguoi();
        nguoi.dung(N.phase, N.amt, t);
        return;
      }
      TD.quay = null;
      if (!TD.duong.length) {
        if (!TD.chang.length) {
          if (TD.ve) {
            ngoiXuong();
            return;
          }
          TD.ve = true;
          TD.chang = [{ ...choDung(), cho: 0.3, quay: banR + Math.PI }];
        }
        const c = TD.chang[0];
        const p = timDuong(N.x, N.z, c.x, c.z);
        if (!p || !p.length) {
          TD.chang.shift();
          TD.cho = 0.5;
          if (TD.ve && !TD.chang.length) ngoiXuong(); // không tìm được đường về ghế: ngồi luôn
          return;
        }
        TD.duong = p;
      }
      const d = TD.duong[0];
      const dx = d.x - N.x, dz = d.z - N.z, kc = Math.hypot(dx, dz);
      // Tới đúng điểm rẽ mới rẽ (rẽ sớm sát góc kệ thì đoạn kế bị góc chặn)
      if (kc < 0.02) {
        TD.duong.shift();
        if (!TD.duong.length) {
          const c = TD.chang.shift();
          TD.cho = c?.cho || 0;
          TD.quay = c?.quay ?? null;
        }
        return;
      }
      const muon = Math.atan2(dx, dz);
      const lech = ((muon - N.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      N.yaw += lech * Math.min(1, dt * 5);
      // Đi đúng đường thẳng tới điểm kế (đoạn này đã kiểm tra không vướng); xoay người chỉ để nhìn, không lệch đường → không cạ khung cửa.
      const v = Math.min(kc, 1.1 * dt * (Math.abs(lech) > 1.2 ? 0.25 : 1));
      const nx = N.x + (dx / kc) * v, nz = N.z + (dz / kc) * v;
      const vuongNguoi = npcs.some((o) => Math.hypot(nx - o.x, nz - o.z) < 0.6);
      let mx = nx, mz = nz;
      if (!vuongNguoi && vuong(mx, mz) && !vuong(N.x, N.z)) {
        // chạm mép vật cản: trượt dọc theo trục còn đi được
        if (!vuong(nx, N.z)) mz = N.z;
        else if (!vuong(N.x, nz)) mx = N.x;
      }
      // Chống kẹt: 1,5 s mà đi chưa được 15 cm → tìm đường lại từ chỗ đứng; 4 lần vẫn kẹt → bỏ điểm này.
      TD.moc.t += dt;
      if (TD.moc.t > 1.5) {
        if (Math.hypot(N.x - TD.moc.x, N.z - TD.moc.z) < 0.15) {
          TD.duong = [];
          if (++TD.lanKet >= 4) {
            TD.chang.shift();
            TD.lanKet = 0;
          }
        } else TD.lanKet = 0;
        TD.moc = { x: N.x, z: N.z, t: 0 };
        if (!TD.duong.length) return;
      }
      if (vuongNguoi || (vuong(mx, mz) && !vuong(N.x, N.z))) {
        // nhường người khác / gặp vật mới đặt: đứng chờ chút rồi tìm đường lại
        TD.cho = 0.5;
        TD.duong = [];
        if (++TD.ket > 8) {
          TD.chang.shift();
          TD.ket = 0;
        }
      } else {
        TD.ket = 0;
        N.phase += (Math.hypot(mx - N.x, mz - N.z) / 0.62) * Math.PI;
        N.x = mx;
        N.z = mz;
        N.amt += (1 - N.amt) * Math.min(1, dt * 6);
      }
      datNguoi();
      nguoi.dung(N.phase, N.amt, t);
    };
    // Kệ ngay trước mặt ông chú (đi bộ): hiện nút "Xem chi tiết" lơ lửng trước mặt.
    let keTruoc: string | null = null;
    const vTam = new THREE.Vector3();
    const xetKeTruoc = () => {
      let gan: string | null = null;
      if (S.diBo && !N.ngoi) {
        const fx = N.x + Math.sin(N.yaw) * 0.7, fz = N.z + Math.cos(N.yaw) * 0.7;
        let min = 1.0;
        for (const ke of data.ke) {
          if (S.an.has(ke.key)) continue;
          const n = nenKe(ke.ten, S.pos[ke.key]);
          const d = Math.hypot(Math.max(n.x1 - fx, 0, fx - n.x2), Math.max(n.z1 - fz, 0, fz - n.z2));
          if (d < min) {
            min = d;
            gan = ke.key;
          }
        }
      }
      if (gan !== keTruoc) {
        keTruoc = gan;
        S.cb?.keGan(gan);
      }
      const nut = nutKeRef.current;
      if (nut && gan) {
        vTam.set(N.x + Math.sin(N.yaw) * 0.45, 2.0, N.z + Math.cos(N.yaw) * 0.45).project(camera);
        nut.style.left = `${((vTam.x + 1) / 2) * host.clientWidth}px`;
        nut.style.top = `${((1 - vTam.y) / 2) * host.clientHeight}px`;
      }
    };

    // Nhãn T1–T5 / Ô1–Ô3 (20/11/2026: trước hiện ở mọi kệ, rối): chỉ hiện ở kệ gần tâm nhìn nhất (đang đi bộ: gần ông chú nhất, trong 3,5 m)
    // khi nhìn gần (camera cách tâm < 28 m) + kệ đang rê chuột; kèm kệ cặp sát bên (bộ T1–T5 gắn ở kệ số lẻ của cặp).
    let keRe: string | null = null;
    const hienNhan = () => {
      const tam = S.diBo ? new THREE.Vector3(N.x, 0, N.z) : controls.target;
      const xa = camera.position.distanceTo(controls.target);
      const hien = new Set<string>();
      if (xa < 28) {
        let gan: string | null = null;
        let min = 3.5;
        for (const ke of data.ke) {
          if (!nhanKe.has(ke.key) || S.an.has(ke.key)) continue;
          const n = nenKe(ke.ten, S.pos[ke.key]);
          const d = Math.hypot(Math.max(n.x1 - tam.x, 0, tam.x - n.x2), Math.max(n.z1 - tam.z, 0, tam.z - n.z2));
          if (d < min) {
            min = d;
            gan = ke.key;
          }
        }
        if (gan) hien.add(gan);
      }
      if (keRe && nhanKe.has(keRe)) hien.add(keRe);
      for (const k of [...hien]) {
        const b = banCua.get(k);
        if (b) hien.add(b);
      }
      for (const [k, nh] of nhanKe) {
        const co = hien.has(k) && !S.an.has(k);
        nh.tang.visible = co && nh.tang.userData.coBan !== false;
        nh.o.visible = co;
      }
    };

    // ---- Đồ vật tự thêm: dựng lại cả nhóm khi danh sách đổi (ít món, nhanh) ----
    const doGroup = new THREE.Group();
    scene.add(doGroup);
    // Biển chữ của kệ đồ vật (21/11/2026): các kệ cùng chữ, xếp thẳng 1 hàng, cách nhau ≤ 1,2 m → 1 biển dài cả hàng; kệ lẻ giữ biển riêng.
    const bienGroup = new THREE.Group();
    scene.add(bienGroup);
    let nguoiDo: { n: Nguoi; ngoi: boolean; lech: number }[] = [];
    const vienDo = new THREE.BoxHelper(new THREE.Object3D(), 0x2563eb);
    vienDo.visible = false;
    scene.add(vienDo);
    const giaiPhong = (o: THREE.Object3D) =>
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = (m as unknown as { material?: THREE.Material | THREE.Material[] }).material;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((y) => {
          (y as THREE.MeshBasicMaterial).map?.dispose();
          y.dispose();
        });
      });
    const nhomDo = (id: string | null) => (id ? doGroup.children.find((c) => c.userData.idDo === id) || null : null);
    const capNhatVienDo = () => {
      const g = S.suaDo ? nhomDo(S.chonDo) : null;
      vienDo.visible = !!g;
      if (g) vienDo.setFromObject(g);
    };
    // Điểm (x, z) nằm trên mặt bàn b? / độ cao mặt bàn cao nhất dưới điểm (0 = sàn) — để đặt cuộn lên bàn.
    const trenBan = (b: DoVat3D, x: number, z: number) => {
      const m = MAT_BAN[b.loai];
      if (!m) return false;
      const L = b.dai ?? monDo(b.loai)?.dai?.mac ?? 1, c = Math.cos(b.r), sn = Math.sin(b.r);
      const dx = x - b.x, dz = z - b.z;
      return Math.abs(dx * c - dz * sn) <= L / 2 && Math.abs(dx * sn + dz * c) <= m.sau / 2;
    };
    const caoMatBan = (x: number, z: number) => S.doVat.reduce((y, b) => (trenBan(b, x, z) ? Math.max(y, MAT_BAN[b.loai].cao) : y), 0);
    const veDoVat = () => {
      for (const c of [...doGroup.children]) {
        doGroup.remove(c);
        giaiPhong(c);
      }
      for (const c of [...bienGroup.children]) {
        bienGroup.remove(c);
        giaiPhong(c);
      }
      const keBien: { chu: string; b: THREE.Box3 }[] = [];
      nguoiDo = [];
      vatDo.length = 0;
      // Lỗ trên tường phòng tự thêm do cửa / cửa sổ nằm sát tường phòng (toạ độ cục bộ của phòng).
      const loPhong = (p: DoVat3D) => {
        const W = p.dai ?? 8, D = p.sau ?? 6, c = Math.cos(p.r), sn = Math.sin(p.r);
        const out: LoPhong[] = [];
        for (const d of S.doVat) {
          const lo = LO_TUONG[d.loai];
          if (!lo) continue;
          const dx = d.x - p.x, dz = d.z - p.z;
          const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
          const L = d.dai ?? monDo(d.loai)?.dai?.mac ?? 1;
          const them = (tuong: 0 | 1 | 2 | 3, sc: number) => out.push({ tuong, s1: sc - L / 2, s2: sc + L / 2, y1: lo[0], y2: lo[1] });
          if (Math.abs(lz + D / 2) < 0.15 && Math.abs(lx) <= W / 2) them(0, lx);
          else if (Math.abs(lz - D / 2) < 0.15 && Math.abs(lx) <= W / 2) them(1, -lx);
          else if (Math.abs(lx + W / 2) < 0.15 && Math.abs(lz) <= D / 2) them(2, -lz);
          else if (Math.abs(lx - W / 2) < 0.15 && Math.abs(lz) <= D / 2) them(3, lz);
        }
        return out;
      };
      for (const d of S.doVat) {
        // Kệ có chữ, xoay bội số 90°: biển vẽ riêng sau (gom theo hàng)
        const gomBien = KE_CO_CHU.includes(d.loai) && !!d.chu?.trim() && Math.abs(Math.sin(2 * d.r)) < 0.02;
        const r = taoDoVat(d, laPhong(d.loai) ? loPhong(d) : [], { khongBien: gomBien });
        r.g.position.set(d.x, CUON.includes(d.loai) ? caoMatBan(d.x, d.z) : 0, d.z);
        r.g.rotation.y = d.r;
        r.g.userData.idDo = d.id;
        doGroup.add(r.g);
        if (gomBien) {
          r.g.updateMatrixWorld(true);
          keBien.push({ chu: d.chu!.trim().toUpperCase(), b: new THREE.Box3().setFromObject(r.g) });
        }
        if (r.nguoi) nguoiDo.push({ n: r.nguoi, ngoi: !!r.ngoi, lech: (d.x * 7 + d.z * 3) % 10 });
        if (r.can) {
          r.g.updateMatrixWorld(true);
          const b = new THREE.Box3().setFromObject(r.g);
          vatDo.push({ x1: b.min.x, x2: b.max.x, z1: b.min.z, z2: b.max.z });
        }
      }
      {
        type U = { chu: string; doc: boolean; line: number; a: number; b: number; top: number };
        const us: U[] = keBien.map(({ chu, b }) => {
          const doc = b.max.z - b.min.z > b.max.x - b.min.x; // kệ dài theo trục z
          return doc
            ? { chu, doc, line: (b.min.x + b.max.x) / 2, a: b.min.z, b: b.max.z, top: b.max.y }
            : { chu, doc, line: (b.min.z + b.max.z) / 2, a: b.min.x, b: b.max.x, top: b.max.y };
        });
        us.sort((p, q) => p.a - q.a);
        const nhoms: U[][] = [];
        for (const u of us) {
          const g = nhoms.find((n) => n[0].chu === u.chu && n[0].doc === u.doc && Math.abs(n[0].line - u.line) < 0.35 && u.a - Math.max(...n.map((x) => x.b)) <= 1.2);
          if (g) g.push(u);
          else nhoms.push([u]);
        }
        for (const n of nhoms) {
          const a = Math.min(...n.map((x) => x.a)), b = Math.max(...n.map((x) => x.b));
          const top = Math.max(...n.map((x) => x.top)), line = n.reduce((t, x) => t + x.line, 0) / n.length;
          let w: number, hh: number;
          if (n.length > 1) {
            w = Math.max(1, b - a - 0.2);
            hh = Math.min(0.9, Math.max(0.56, w * 0.04));
          } else {
            w = Math.min(Math.max(1, Math.round(b - a)) - 0.05, 2.6);
            hh = (w * 220) / 1024;
          }
          const bien = bienKe(n[0].chu, w, hh);
          const giua = (a + b) / 2, y = top + 0.06 + hh / 2;
          if (n[0].doc) {
            bien.position.set(line, y, giua);
            bien.rotation.y = Math.PI / 2;
          } else bien.position.set(giua, y, line);
          bienGroup.add(bien);
        }
      }
      doGroup.updateMatrixWorld(true);
      datNenNgoai(new THREE.Box3().setFromObject(doGroup));
      // Ông chú ngồi ở bàn "vpBan" (dời / xoay bàn thì ghế + ông chú theo); không còn bàn thì ghế ẩn, ông chú đứng.
      const ban = S.doVat.find((d) => d.id === "vpBan");
      ghe.visible = !!ban;
      if (ban) {
        banX = ban.x;
        banZ = ban.z;
        banR = ban.r;
        gheX = ban.x + Math.sin(ban.r) * 0.72;
        gheZ = ban.z + Math.cos(ban.r) * 0.72;
        ghe.position.set(gheX, 0, gheZ);
        ghe.rotation.y = ban.r;
      }
      if (N.ngoi) {
        if (ban) {
          N.x = gheX;
          N.z = gheZ;
          N.yaw = banR + Math.PI;
        } else N.ngoi = false;
        datNguoi();
      }
      capNhatVienDo();
    };

    // Khung chọn khi sửa sơ đồ
    const vienChon = new THREE.BoxHelper(new THREE.Object3D(), 0xf59e0b);
    vienChon.visible = false;
    scene.add(vienChon);

    // Góc nhìn ban đầu: toàn cảnh từ phía cửa, cao, thấy hết dãy kệ.
    const fovNgang = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    const xaToanCanh = Math.max(18, (rongX / 2 + 2) / Math.tan(fovNgang / 2));
    const gocTam = new THREE.Vector3(cx, 0.5, (LVP ? (minZ + LVP.z2) / 2 : cz) + 2.5);
    // Màn hình dọc (điện thoại, 25/11/2026): nhìn từ cạnh phải kho, cao, để chiều dài dãy kệ chạy dọc màn hình — kho to gần gấp
    // đôi so với nhìn từ phía cửa (chiều ngang điện thoại hẹp). Màn hình ngang giữ như cũ.
    const doc = camera.aspect < 0.8;
    const fovDoc = (camera.fov * Math.PI) / 180;
    const xaDoc = Math.max(16, (sauZ / 2 + 1.5) / Math.tan(fovNgang / 2), (rongX / 2 + 1) / Math.tan(fovDoc / 2) / 1.25);
    const gocCam = doc
      ? gocTam.clone().add(new THREE.Vector3(0.62, 1, 0.12).normalize().multiplyScalar(Math.min(xaDoc, 95)))
      : gocTam.clone().add(new THREE.Vector3(0, 0.9, 0.85).normalize().multiplyScalar(Math.min(xaToanCanh * 0.98, 95)));
    camera.position.copy(S.cam ? S.cam.p : gocCam);
    controls.target.copy(S.cam ? S.cam.t : gocTam);
    controls.update();

    const dauNguoi = () => new THREE.Vector3(N.x, DAU_Y, N.z);
    const sauLung = () => {
      const f = new THREE.Vector3(Math.sin(N.yaw), 0, Math.cos(N.yaw));
      return dauNguoi().sub(f.multiplyScalar(3.2)).add(new THREE.Vector3(0, 1.25, 0));
    };

    // Bay camera tới 1 kệ / ô. Đang đi bộ thì đưa ông chú tới đứng trước ô đó (phía còn trống), camera sau lưng.
    const bayToi = (keKey: string, tang: number | null, o: number | null) => {
      const g = groups.get(keKey);
      const ke = data.ke.find((k) => k.key === keKey);
      if (!g || !ke) return;
      const lv = laLV(ke.ten);
      const local = lv
        ? new THREE.Vector3(0, CAO_LV / 2, 0)
        : new THREE.Vector3(tang && o && o <= SO_O ? xO(o) : 0, tang && tang <= TANG ? DE + (tang - 0.5) * H : CAO_KE / 2, 0);
      const target = g.localToWorld(local.clone());
      const truoc = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y);
      const doc = new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y); // về phía ô 1 (lối đi chính)
      const sau = coKe(ke.ten).sau;
      if (S.diBo) {
        // Chọn mặt kệ có chỗ đứng (cặp kệ sát nhau thì 1 mặt bị kệ bên cạnh che)
        let dung: THREE.Vector3 | null = null;
        for (const s of [1, -1]) {
          for (const xa of [0.55, 0.75, 1.0]) {
            const p = target.clone().add(truoc.clone().multiplyScalar(s * (sau / 2 + xa)));
            if (!vuong(p.x, p.z)) {
              dung = p;
              break;
            }
          }
          if (dung) break;
        }
        if (!dung) dung = target.clone().add(doc.clone().multiplyScalar(coKe(ke.ten).dai / 2 + 0.8));
        N.ngoi = false;
        N.x = dung.x;
        N.z = dung.z;
        N.yaw = Math.atan2(target.x - dung.x, target.z - dung.z);
        datNguoi();
        const ve = new THREE.Vector3(Math.sin(N.yaw), 0, Math.cos(N.yaw));
        const toP = dauNguoi().sub(ve.multiplyScalar(2.2)).add(new THREE.Vector3(0, 0.9, 0));
        S.bay = { t0: performance.now(), fromP: camera.position.clone(), toP, fromT: controls.target.clone(), toT: target.clone().lerp(dauNguoi(), 0.35) };
        return;
      }
      // Không đi bộ: camera đứng trong lối đi cạnh kệ, lệch về phía lối đi chính, cao hơn ô, nhìn chéo vào ô.
      let mat = 1;
      const thu = target.clone().add(truoc.clone().multiplyScalar(sau / 2 + 0.7));
      if (vuong(thu.x, thu.z)) mat = -1;
      // Ô cụ thể: đứng ở lối đi chính, ngay đầu lối giữa 2 kệ, nhìn dọc lối vào ô (lối giữa kệ chỉ 1,5 m, đứng trong đó bị che).
      const lech = tang && o && o <= SO_O ? xO(o) + (SO_O * W) / 2 + 3.6 : 6;
      const toP = target
        .clone()
        .add(truoc.clone().multiplyScalar(mat * (sau / 2 + (tang && o ? 0.7 : 2.5))))
        .add(doc.clone().multiplyScalar(lv ? 0 : lech))
        .add(new THREE.Vector3(0, tang && o ? 2.1 : 3.2, 0));
      if (lv) toP.add(truoc.clone().multiplyScalar(mat * 2.5));
      S.bay = { t0: performance.now(), fromP: camera.position.clone(), toP, fromT: controls.target.clone(), toT: target };
    };
    const datViTri = (k: string, p: Pos) => {
      const g = groups.get(k);
      if (!g) return;
      g.position.set(p.x, 0, p.z);
      g.rotation.y = (p.r * Math.PI) / 2;
      tinhVatKe();
      xepNhan();
      if (S.keChon === k) vienChon.setFromObject(g);
    };
    const di = (k: KieuDi) => {
      S.bay = null;
      const tam = controls.target;
      const off = camera.position.clone().sub(tam);
      const xa = off.length();
      if (k === "gan" || k === "xa") {
        const moi = Math.max(controls.minDistance, Math.min(controls.maxDistance, xa * (k === "gan" ? 0.86 : 1.16)));
        camera.position.copy(tam).add(off.setLength(moi));
        return;
      }
      if (k === "goc") {
        if (S.diBo) S.bay = { t0: performance.now(), fromP: camera.position.clone(), toP: sauLung(), fromT: tam.clone(), toT: dauNguoi() };
        else S.bay = { t0: performance.now(), fromP: camera.position.clone(), toP: gocCam.clone(), fromT: tam.clone(), toT: gocTam.clone() };
        return;
      }
      // Hướng nhìn trên mặt sàn (bỏ chiều cao) → tới / lùi; vuông góc → trái / phải. Bước theo độ xa.
      const toi = new THREE.Vector3(-off.x, 0, -off.z).normalize();
      const phai = new THREE.Vector3().crossVectors(toi, new THREE.Vector3(0, 1, 0)).normalize();
      const buoc = Math.max(0.25, Math.min(1.6, xa * 0.03));
      const doi = (v: THREE.Vector3) => {
        camera.position.add(v);
        tam.add(v);
      };
      if (k === "toi") doi(toi.multiplyScalar(buoc));
      else if (k === "lui") doi(toi.multiplyScalar(-buoc));
      else if (k === "trai") doi(phai.multiplyScalar(-buoc));
      else if (k === "phai") doi(phai.multiplyScalar(buoc));
      else if (k === "xoayTrai" || k === "xoayPhai") {
        off.applyAxisAngle(new THREE.Vector3(0, 1, 0), (k === "xoayTrai" ? 1 : -1) * (Math.PI / 90));
        camera.position.copy(tam).add(off);
      } else if (k === "ngang" || k === "cui") {
        const sph = new THREE.Spherical().setFromVector3(off);
        sph.phi = Math.max(0.15, Math.min(controls.maxPolarAngle, sph.phi + (k === "ngang" ? 0.025 : -0.025)));
        camera.position.copy(tam).add(new THREE.Vector3().setFromSpherical(sph));
      }
    };
    // Bấm "Di chuyển": ông chú đứng dậy cạnh ghế, quay ra phía kho; camera bay ra sau lưng.
    const batDiBo = (bat: boolean) => {
      S.diBo = bat;
      S.phim.clear();
      S.maGiu.clear();
      N.vt = 0;
      N.vq = 0;
      keRe = null;
      setHover(null);
      // Thôi đi bộ: ông chú đứng chút rồi tự đi về ghế ngồi (xem tuDi)
      TD.duong = [];
      TD.chang = [];
      TD.ve = false;
      TD.cho = bat ? 0 : 1.2;
      TD.quay = null;
      RK.duong = [];
      RK.quay = null;
      RK.sau = null;
      S.can.x = S.can.y = 0;
      if (!bat) return;
      const oBan = N.ngoi || N.z > zLatVat;
      if (N.ngoi) {
        N.ngoi = false;
        N.x = gheX + Math.sin(banR) * 0.75 - 0.1;
        N.z = gheZ + Math.cos(banR) * 0.75;
        N.yaw = banR - Math.PI / 2 - 0.35; // quay ra phía dãy kệ
        if (vuong(N.x, N.z)) N.z += 0.8;
        datNguoi();
      }
      // 25/11/2026: đang ở bàn / phòng làm việc → ông chú tự đi ra lối đi chính giữa kho (trước dãy kệ), tới nơi quay mặt vào kệ.
      // Người dùng bấm phím / nút / cần điều khiển bất kỳ lúc nào là thôi tự đi, điều khiển tay luôn.
      if (oBan) {
        const dich = { x: (xLoiA + xLoiB) / 2, z: zLoi };
        if (vuong(dich.x, dich.z)) dich.x = xLoiA + 3;
        const p = timDuong(N.x, N.z, dich.x, dich.z);
        if (p && p.length) {
          RK.duong = p;
          RK.quay = Math.PI;
        }
      }
      // Bấm "Đi tới đây" ở kết quả tìm khi chưa đi bộ → đi thẳng theo đường tới ô thay vì ra lối đi chính.
      if (S.choDiTheo) {
        S.choDiTheo = false;
        diTheoDuong();
      }
      S.bay = { t0: performance.now(), fromP: camera.position.clone(), toP: sauLung(), fromT: controls.target.clone(), toT: dauNguoi() };
    };
    const veBan = () => {
      TD.con = 15 + Math.random() * 10;
      TD.duong = [];
      TD.chang = [];
      TD.ve = false;
      N.ngoi = S.doVat.some((d) => d.id === "vpBan");
      N.x = gheX;
      N.z = gheZ;
      N.yaw = banR + Math.PI;
      N.amt = 0;
      datNguoi();
      const tam = new THREE.Vector3(banX, 1.3, banZ + 0.4);
      S.bay = { t0: performance.now(), fromP: camera.position.clone(), toP: tam.clone().add(new THREE.Vector3(1.6, 1.0, 3.4)), fromT: controls.target.clone(), toT: tam };
    };
    // ---- 25/11/2026: đường dẫn từ ông chú tới ô đang tìm (dải mũi tên chạy trên sàn, tự vẽ lại khi ông chú di chuyển) ----
    // Chỗ đứng trước ô: mặt kệ còn trống chỗ đứng (cặp kệ sát nhau thì 1 mặt bị che), giống lúc bay tới ô khi đi bộ.
    const choTruocO = (keKey: string, tang: number | null, o: number | null) => {
      const g = groups.get(keKey);
      const ke = data.ke.find((k) => k.key === keKey);
      if (!g || !ke) return null;
      const lv = laLV(ke.ten);
      const local = lv
        ? new THREE.Vector3(0, CAO_LV / 2, 0)
        : new THREE.Vector3(tang && o && o <= SO_O ? xO(o) : 0, tang && tang <= TANG ? DE + (tang - 0.5) * H : CAO_KE / 2, 0);
      const target = g.localToWorld(local.clone());
      const truoc = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y);
      const doc = new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y);
      const sau = coKe(ke.ten).sau;
      for (const sg of [1, -1])
        for (const xa of [0.55, 0.75, 1.0]) {
          const p = target.clone().add(truoc.clone().multiplyScalar(sg * (sau / 2 + xa)));
          if (!vuong(p.x, p.z)) return { target, dung: p, doc };
        }
      return { target, dung: target.clone().add(doc.clone().multiplyScalar(coKe(ke.ten).dai / 2 + 0.8)), doc };
    };
    const gDuong = new THREE.Group();
    scene.add(gDuong);
    const texMui = (() => {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 64;
      const x = c.getContext("2d")!;
      x.fillStyle = "rgba(14, 122, 67, 0.55)";
      x.fillRect(0, 0, 128, 64);
      x.strokeStyle = "#E9FFF6";
      x.lineWidth = 11;
      x.lineCap = "round";
      x.lineJoin = "round";
      x.beginPath();
      x.moveTo(44, 14);
      x.lineTo(76, 32);
      x.lineTo(44, 50);
      x.stroke();
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const DG = {
      dich: null as null | { keKey: string; tang: number | null; o: number | null },
      tu: { x: 0, z: 0 },
      t: 0,
      texs: [] as THREE.Texture[],
      diem: [] as Diem[],
      quay: 0,
      dichVong: null as THREE.Mesh | null,
    };
    const xoaNhom = (gr: THREE.Object3D) => {
      gr.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mt = m.material as THREE.Material | THREE.Material[] | undefined;
        for (const x of Array.isArray(mt) ? mt : mt ? [mt] : []) {
          const mp = (x as THREE.MeshBasicMaterial).map;
          if (mp && mp !== texMui) mp.dispose();
          x.dispose();
        }
      });
      gr.clear();
    };
    const xoaDuong = () => {
      xoaNhom(gDuong);
      DG.texs = [];
      DG.dichVong = null;
    };
    const veDuong = () => {
      xoaDuong();
      if (!DG.dich) return;
      const d = choTruocO(DG.dich.keKey, DG.dich.tang, DG.dich.o);
      if (!d) return;
      const tu = N.ngoi ? choDung() : { x: N.x, z: N.z };
      const p = timDuong(tu.x, tu.z, d.dung.x, d.dung.z);
      const diem: Diem[] = [tu, ...(p && p.length ? p : [{ x: d.dung.x, z: d.dung.z }])];
      DG.tu = { x: N.x, z: N.z };
      DG.diem = diem;
      DG.quay = Math.atan2(d.target.x - d.dung.x, d.target.z - d.dung.z);
      for (let i = 0; i + 1 < diem.length; i++) {
        const a = diem[i], b = diem[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z, dai = Math.hypot(dx, dz);
        if (dai < 0.05) continue;
        const tex = texMui.clone();
        tex.needsUpdate = true;
        tex.repeat.set(dai / 0.55, 1);
        DG.texs.push(tex);
        const doan = new THREE.Group();
        doan.position.set((a.x + b.x) / 2, 0.035 + i * 0.0004, (a.z + b.z) / 2);
        doan.rotation.y = Math.atan2(-dz, dx);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(dai + 0.02, 0.4), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
        m.rotation.x = -Math.PI / 2;
        m.renderOrder = 5;
        doan.add(m);
        gDuong.add(doan);
      }
      // khớp nối các khúc rẽ
      for (let i = 1; i + 1 < diem.length; i++) {
        const k = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshBasicMaterial({ color: "#0E7A43", transparent: true, opacity: 0.55, depthWrite: false }));
        k.rotation.x = -Math.PI / 2;
        k.position.set(diem[i].x, 0.034, diem[i].z);
        gDuong.add(k);
      }
      // điểm xuất phát (dưới chân ông chú) + đích: vòng xanh nhấp nháy dưới chỗ đứng, cột sáng đỏ chỉ lên ô
      const dau = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.32, 28), new THREE.MeshBasicMaterial({ color: "#E9FFF6", transparent: true, opacity: 0.9, depthWrite: false }));
      dau.rotation.x = -Math.PI / 2;
      dau.position.set(tu.x, 0.04, tu.z);
      gDuong.add(dau);
      const dich = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.46, 32), new THREE.MeshBasicMaterial({ color: "#22C55E", transparent: true, opacity: 0.9, depthWrite: false }));
      dich.rotation.x = -Math.PI / 2;
      dich.position.set(d.dung.x, 0.045, d.dung.z);
      gDuong.add(dich);
      DG.dichVong = dich;
      const cot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, d.target.y + 0.9, 10),
        new THREE.MeshBasicMaterial({ color: "#ef4444", transparent: true, opacity: 0.75, depthWrite: false })
      );
      cot.position.set(d.target.x, (d.target.y + 0.9) / 2, d.target.z);
      gDuong.add(cot);
    };
    const chiDuong = (keKey: string, tang: number | null, o: number | null) => {
      DG.dich = { keKey, tang, o };
      DG.t = 0;
      veDuong();
    };
    const boDuong = () => {
      DG.dich = null;
      xoaDuong();
    };
    // Camera nhìn từ trên cao thấy trọn đường đi (khi không đi bộ)
    const nhinDuong = () => {
      if (!DG.diem.length || !DG.dich) return;
      const d = choTruocO(DG.dich.keKey, DG.dich.tang, DG.dich.o);
      const xs = DG.diem.map((p) => p.x).concat(d ? [d.target.x] : []);
      const zs = DG.diem.map((p) => p.z).concat(d ? [d.target.z] : []);
      const x1 = Math.min(...xs), x2 = Math.max(...xs), z1 = Math.min(...zs), z2 = Math.max(...zs);
      const tam = new THREE.Vector3((x1 + x2) / 2, 0.6, (z1 + z2) / 2);
      const rong = Math.max(x2 - x1, (z2 - z1) * camera.aspect, 4);
      const fovNgang = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
      const xa = Math.min(70, Math.max(9, (rong / 2 + 2.5) / Math.tan(fovNgang / 2)));
      const toP = tam.clone().add(new THREE.Vector3(0, 1.25, 0.7).normalize().multiplyScalar(xa));
      S.bay = { t0: performance.now(), fromP: camera.position.clone(), toP, fromT: controls.target.clone(), toT: tam };
    };
    // Ông chú tự đi theo đường tới ô (đang đi bộ); chưa đi bộ thì chờ bật đi bộ xong (xem batDiBo).
    const diTheoDuong = () => {
      if (!DG.dich) return;
      if (!S.diBo) {
        S.choDiTheo = true;
        return;
      }
      veDuong();
      RK.duong = DG.diem.slice(1);
      RK.quay = DG.quay;
      const d = choTruocO(DG.dich.keKey, DG.dich.tang, DG.dich.o);
      RK.sau = d ? { p: d.dung.clone().add(d.doc.clone().multiplyScalar(2.6)).add(new THREE.Vector3(0, 1.75, 0)), t: d.target.clone() } : null;
    };

    // ---- 25/11/2026: khối nổi bật vùng đang chọn (ô / tầng / cả kệ) + thẻ nổi ghi bên trong chứa gì ----
    // Khác mẫu: hộp xanh ngọc trong mờ + viền sáng, 2 vòng lục giác lan ra dưới sàn, cột sáng nối lên thẻ nổi nền xanh than.
    const gVung = new THREE.Group();
    scene.add(gVung);
    const VG = { vong: [] as THREE.Mesh[], hop: null as THREE.Mesh | null, tia: null as THREE.Mesh | null, the: null as THREE.Sprite | null };
    const boVung = () => {
      xoaNhom(gVung);
      VG.vong = [];
      VG.hop = null;
      VG.tia = null;
      VG.the = null;
    };
    const chonVung = (keKey: string, tang: number | null, o: number | null, dong: DongNhan[]) => {
      boVung();
      const g = groups.get(keKey);
      const ke = data.ke.find((k) => k.key === keKey);
      if (!g || !ke) return;
      const lv = laLV(ke.ten);
      const kt = coKe(ke.ten);
      const caoKe = lv ? CAO_LV : CAO_KE;
      let cx = 0, cy = caoKe / 2, sx = kt.dai + 0.1, sy = caoKe + 0.04;
      if (!lv && tang && tang <= TANG) {
        cy = DE + (tang - 0.5) * H;
        sy = H;
        if (o && o <= SO_O) {
          cx = xO(o);
          sx = W;
        } else sx = SO_O * W + 0.06;
      }
      const sz = kt.sau + 0.1;
      const h = new THREE.Group();
      h.position.copy(g.position);
      h.rotation.y = g.rotation.y;
      gVung.add(h);
      const hop = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: "#14B8A6", transparent: true, opacity: 0.2, depthWrite: false }));
      hop.position.set(cx, cy, 0);
      hop.renderOrder = 6;
      h.add(hop);
      VG.hop = hop;
      for (const k of [1, 1.025]) {
        const vien = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sx * k, sy * k, sz * k)), new THREE.LineBasicMaterial({ color: "#5EF7D0", transparent: true, opacity: k === 1 ? 1 : 0.55 }));
        vien.position.copy(hop.position);
        vien.renderOrder = 7;
        h.add(vien);
      }
      // vòng lục giác dưới sàn
      const r0 = Math.max(sx, sz) * 0.55 + 0.3;
      for (let i = 0; i < 2; i++) {
        const v = new THREE.Mesh(new THREE.RingGeometry(r0, r0 + 0.07, 6), new THREE.MeshBasicMaterial({ color: "#2EE6B8", transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
        v.rotation.x = -Math.PI / 2;
        v.position.set(cx, 0.05, 0);
        v.userData.lech = i * 0.5;
        h.add(v);
        VG.vong.push(v);
      }
      // cột sáng ngắn + thẻ nổi ngay trên vùng chọn
      const dinh = cy + sy / 2 + 0.45;
      const tia = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, dinh - (cy + sy / 2), 8), new THREE.MeshBasicMaterial({ color: "#5EF7D0", transparent: true, opacity: 0.8, depthWrite: false }));
      tia.position.set(cx, (dinh + cy + sy / 2) / 2, 0);
      h.add(tia);
      VG.tia = tia;
      const the = theNoi(dong);
      the.position.set(cx, dinh, 0);
      h.add(the);
      VG.the = the;
    };
    const hoatDongDuongVung = (dt: number, now: number) => {
      for (const t of DG.texs) t.offset.x -= dt * 1.4;
      if (DG.dichVong) {
        const k = 1 + 0.25 * Math.sin(now / 220);
        DG.dichVong.scale.set(k, k, k);
      }
      if (DG.dich) {
        DG.t += dt;
        if (DG.t > 0.5) {
          DG.t = 0;
          if (Math.hypot(N.x - DG.tu.x, N.z - DG.tu.z) > 0.5) veDuong();
        }
      }
      for (const v of VG.vong) {
        const p = ((now / 1600 + (v.userData.lech as number)) % 1 + 1) % 1;
        const k = 1 + p * 0.6;
        v.scale.set(k, k, k);
        (v.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - p);
      }
      if (VG.hop) (VG.hop.material as THREE.MeshBasicMaterial).opacity = 0.14 + 0.1 * (0.5 + 0.5 * Math.sin(now / 300));
      if (VG.the) {
        // 1 dòng chữ thường (52 px trên ảnh thẻ) ≈ 19 px trên màn hình, khung nào cũng vậy (máy tính / điện thoại ngang, dọc).
        const cao = host.clientHeight || 600;
        const moiDonVi = 1 / (2 * Math.tan((camera.fov * Math.PI) / 360));
        const k = 19 / 52 / cao / moiDonVi;
        VG.the.scale.set(VG.the.userData.cw * k, VG.the.userData.ch * k, 1);
      }
      if (VG.tia) (VG.tia.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.35 * (0.5 + 0.5 * Math.sin(now / 250));
    };
    S.api = {
      bayToi,
      datViTri,
      di,
      capNhatAn,
      batDiBo,
      veBan,
      veDoVat,
      vienDo: capNhatVienDo,
      boChonKe: () => (vienChon.visible = false),
      chiDuong,
      boDuong,
      nhinDuong,
      diTheoDuong,
      chonVung,
      boVung,
    };
    veDoVat();

    // Bàn phím (khi không gõ ở ô nhập). Đang đi bộ: ↑ / W đi tới, ↓ / S lùi, ← → / A D quay, giữ Shift đi nhanh.
    // Không đi bộ: mũi tên / W A S D dời góc nhìn, Q E xoay, + − phóng, R F ngẩng / cúi.
    const phimCam: Record<string, KieuDi> = {
      ArrowUp: "toi", w: "toi", ArrowDown: "lui", s: "lui", ArrowLeft: "trai", a: "trai", ArrowRight: "phai", d: "phai",
      q: "xoayTrai", e: "xoayPhai", "+": "gan", "=": "gan", "-": "xa", r: "ngang", f: "cui",
    };
    // Đi bộ: theo ev.code (vị trí phím) — không phụ thuộc bộ gõ tiếng Việt / Caps Lock / Shift.
    const maDi: Record<string, PhimNguoi> = {
      ArrowUp: "toi", KeyW: "toi", ArrowDown: "lui", KeyS: "lui", ArrowLeft: "trai", KeyA: "trai", KeyQ: "trai", ArrowRight: "phai", KeyD: "phai", KeyE: "phai", ShiftLeft: "nhanh", ShiftRight: "nhanh",
    };
    const goPhim = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      return !(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
    };
    const onKey = (ev: KeyboardEvent) => {
      if (!goPhim(ev)) return;
      const ten = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (S.diBo) {
        if (ten === "+" || ten === "=" || ten === "-") {
          ev.preventDefault();
          di(ten === "-" ? "xa" : "gan");
          return;
        }
        if (!maDi[ev.code]) return;
        ev.preventDefault();
        S.maGiu.set(ev.code, performance.now());
        return;
      }
      const k = phimCam[ten];
      if (!k) return;
      ev.preventDefault();
      di(k);
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      S.maGiu.delete(ev.code);
      // Nhả Shift / phím bất kỳ mà trình duyệt báo key khác: bỏ luôn các phím cùng hướng cho chắc
      if (ev.key === "Shift") {
        S.maGiu.delete("ShiftLeft");
        S.maGiu.delete("ShiftRight");
      }
    };
    const nhaHet = () => {
      S.phim.clear();
      S.maGiu.clear();
    };
    const onAn = () => document.hidden && nhaHet();
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", nhaHet);
    document.addEventListener("visibilitychange", onAn);

    // Chuột: rê → chú thích ô; bấm → mở ô (hoặc chọn kệ khi sửa); kéo kệ khi sửa sơ đồ.
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    const sanPhang = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hien = (o: THREE.Object3D | null) => {
      for (let x = o; x; x = x.parent) if (!x.visible) return false;
      return true;
    };
    let keo: null | { key: string; dx: number; dz: number; daKeo: boolean } = null;
    let down: { x: number; y: number } | null = null;
    const datTia = (ev: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ptr.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
    };
    const hit = (ev: PointerEvent) => {
      datTia(ev);
      return ray.intersectObjects(cells, false).find((h) => hien(h.object)) || null;
    };
    const keCuaHit = (ev: PointerEvent) => {
      datTia(ev);
      const all = ray.intersectObjects([...groups.values()].filter((g) => g.visible), true)[0];
      let o: THREE.Object3D | null = all ? all.object : null;
      while (o && o.parent && o.parent.type !== "Scene") o = o.parent;
      return o && groups.get(o.userData.key) === o ? (o.userData.key as string) : null;
    };
    let keoDo: null | {
      id: string; dx: number; dz: number; x: number; z: number; daKeo: boolean; treo: boolean; r: number | null;
      x0: number; z0: number; con: { g: THREE.Object3D; id: string; x: number; z: number }[]; // con = đồ trong phòng tự thêm đang kéo
    } = null;
    const diemSan = () => {
      const p = new THREE.Vector3();
      return ray.ray.intersectPlane(sanPhang, p) ? p : null;
    };
    // Chuột đang trỏ lên mặt bàn (mặt phẳng cao ~0,8 m có bàn bên dưới) → điểm đó; dùng khi đặt / kéo cuộn.
    const matPhangBan = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8);
    const diemTrenBan = () => {
      const p = new THREE.Vector3();
      return ray.ray.intersectPlane(matPhangBan, p) && caoMatBan(p.x, p.z) > 0 ? p : null;
    };
    const doCuaHit = () => {
      const h = ray.intersectObjects(doGroup.children, true)[0];
      let o: THREE.Object3D | null = h ? h.object : null;
      while (o && o.parent && o.parent !== doGroup) o = o.parent;
      return o && o.parent === doGroup ? (o.userData.idDo as string) : null;
    };
    // Kéo tường (chế độ "Thêm đồ vật"): bấm vào mặt tường rồi kéo ra / vào; khung xanh mờ cho thấy chỗ mới, thả chuột thì dựng lại phòng.
    const tuongCuaHit = () => {
      const h = ray.intersectObjects([...matTuongs, ...[...groups.values()].filter((g) => g.visible)], true)[0];
      return h && h.object.userData.canh ? { canh: h.object.userData.canh as CanhTuong, p: h.point } : null;
    };
    const matBong = new THREE.MeshBasicMaterial({ color: "#2563eb", transparent: true, opacity: 0.28, depthWrite: false });
    // Đồ treo tường (cửa sổ, bảng sơ đồ kệ): đặt / kéo cách tường ≤ 1,2 m thì dính sát mặt trong tường đó, tự quay mặt vào phòng.
    const tuongDinh: { x: boolean; v: number; a: number; b: number; r: number; vao: number }[] = [
      { x: false, v: minZ, a: minX, b: maxX, r: 0, vao: 1 },
      { x: false, v: maxZ, a: minX, b: maxX, r: Math.PI, vao: -1 },
      { x: true, v: minX, a: minZ, b: maxZ, r: Math.PI / 2, vao: 1 },
      { x: true, v: maxX, a: minZ, b: maxZ, r: -Math.PI / 2, vao: -1 },
      ...(LVP
        ? [
            { x: false, v: LVP.z2, a: LVP.x1, b: LVP.x2, r: Math.PI, vao: -1 },
            { x: true, v: LVP.x1, a: LVP.z1, b: LVP.z2, r: Math.PI / 2, vao: 1 },
            { x: true, v: LVP.x2, a: LVP.z1, b: LVP.z2, r: -Math.PI / 2, vao: -1 },
            { x: false, v: maxZ, a: Math.max(LVP.x1, minX), b: Math.min(LVP.x2, maxX), r: 0, vao: 1 }, // vách kính, phía phòng làm việc
          ]
        : []),
    ];
    // Điểm đặt đồ gắn tường: trỏ trúng mặt tường thì lấy điểm trên tường, không thì điểm trên sàn.
    const diemTreo = () => {
      const h = ray.intersectObjects([...matTuongs, ...doGroup.children], true)[0];
      return h ? h.point : diemSan();
    };
    const dinhTuong = (x: number, z: number) => {
      let tot: { x: number; z: number; r: number } | null = null;
      let min = 1.2;
      const tuongPhong = S.doVat
        .filter((p) => laPhong(p.loai))
        .map(hcnPhong)
        .filter((h) => h.vuong90)
        .flatMap((h) => [
          { x: false, v: h.z1, a: h.x1, b: h.x2, r: 0, vao: 1 },
          { x: false, v: h.z2, a: h.x1, b: h.x2, r: Math.PI, vao: -1 },
          { x: true, v: h.x1, a: h.z1, b: h.z2, r: Math.PI / 2, vao: 1 },
          { x: true, v: h.x2, a: h.z1, b: h.z2, r: -Math.PI / 2, vao: -1 },
        ]);
      for (const w of [...tuongDinh, ...tuongPhong]) {
        const doc = w.x ? z : x, ngang = w.x ? x : z;
        if (doc < w.a || doc > w.b) continue;
        const kc = Math.abs(ngang - w.v);
        if ((ngang - w.v) * w.vao < -0.15) continue; // điểm ở phía ngoài tường này
        if (kc < min) {
          min = kc;
          const n = Math.round((w.v + w.vao * 0.03) * 100) / 100, dd = Math.round(doc * 20) / 20;
          tot = { x: w.x ? n : dd, z: w.x ? dd : n, r: Math.round(w.r * 10000) / 10000 };
        }
      }
      return tot;
    };
    // Kéo nền phòng làm việc (chỗ không có đồ): dời cả phòng dọc tường trước kho, đồ bên trong đi theo; thả chuột thì dựng lại.
    let keoPhong: null | { p0: number; d: number; bong: THREE.Mesh; x0: number; con: { g: THREE.Object3D; x: number }[] } = null;
    // Vẽ vạch vàng: bấm giữ trên sàn → kéo → thả. Đầu vạch tự dính vào đầu vạch cũ (< 0,3 m), hướng gần 0° / 45° / 90° thì tự thẳng.
    let veVach: null | { loai: string; ax: number; az: number; bx: number; bz: number; bong: THREE.Group } = null;
    // Kéo cửa phòng tự thêm: bấm giữ khe cửa rồi kéo dọc vách, kéo gần vách khác thì cửa nhảy sang vách đó.
    let keoCuaP: null | { id: string; t: number; sv: number; bong: THREE.Mesh } = null;
    const datCuaP = (q: THREE.Vector3) => {
      if (!keoCuaP) return null;
      const p = S.doVat.find((d) => d.id === keoCuaP!.id);
      if (!p) return null;
      const W = p.dai ?? 8, D = p.sau ?? 6, c = Math.cos(p.r), sn = Math.sin(p.r);
      const dx = q.x - p.x, dz = q.z - p.z;
      const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
      let tot = { t: 1, sv: 0, k: Infinity };
      tuongPhong(W, D).forEach((w, i) => {
        const m = w.len / 2 - CUA_PHONG / 2 - 0.1;
        if (m < 0) return;
        const sv = Math.max(-m, Math.min(m, Math.round(((lx - w.o.x) * w.u.x + (lz - w.o.z) * w.u.z) * 20) / 20));
        const k = Math.hypot(lx - (w.o.x + w.u.x * sv), lz - (w.o.z + w.u.z * sv));
        if (k < tot.k) tot = { t: i, sv, k };
      });
      const w = tuongPhong(W, D)[tot.t];
      const ox = w.o.x + w.u.x * tot.sv, oz = w.o.z + w.u.z * tot.sv;
      keoCuaP.t = tot.t;
      keoCuaP.sv = tot.sv;
      keoCuaP.bong.position.set(p.x + ox * c + oz * sn, 1.1, p.z - ox * sn + oz * c);
      keoCuaP.bong.rotation.y = p.r + w.r;
      return tot;
    };
    const dauVach = () => {
      const out: { x: number; z: number }[] = [];
      for (const d of S.doVat) {
        if (!monDo(d.loai)?.ve) continue;
        const h = (d.dai ?? 1) / 2, c = Math.cos(d.r), sn = Math.sin(d.r);
        out.push({ x: d.x + c * h, z: d.z - sn * h }, { x: d.x - c * h, z: d.z + sn * h });
      }
      return out;
    };
    const dinhDau = (x: number, z: number) => {
      let tot = { x: Math.round(x * 20) / 20, z: Math.round(z * 20) / 20 }, min = 0.3;
      for (const p of dauVach()) {
        const k = Math.hypot(p.x - x, p.z - z);
        if (k < min) {
          min = k;
          tot = { x: r2(p.x), z: r2(p.z) };
        }
      }
      return tot;
    };
    const datBongVach = () => {
      if (!veVach) return;
      const { ax, az, bx, bz, bong } = veVach;
      const L = Math.hypot(bx - ax, bz - az);
      bong.position.set((ax + bx) / 2, 0, (az + bz) / 2);
      bong.rotation.y = Math.atan2(-(bz - az), bx - ax);
      bong.scale.x = Math.max(0.02, L);
    };
    let keoTuong: null | { canh: CanhTuong; mat: THREE.Plane; p0: number; v0: number; v: number; bong: THREE.Mesh } = null;
    const datBong = () => {
      if (!keoTuong) return;
      const { canh, v, v0, bong } = keoTuong;
      const d = v - v0;
      const L = LVP || { x1: 0, x2: 0, z1: 0, z2: 0 };
      if (canh === "trai") bong.position.set(minX - d, TUONG_CAO / 2, cz);
      else if (canh === "phai") bong.position.set(maxX + d, TUONG_CAO / 2, cz);
      else if (canh === "sau") bong.position.set(cx, TUONG_CAO / 2, minZ - d);
      else if (canh === "truoc") bong.position.set(cx, TUONG_CAO / 2, maxZ + d);
      else if (canh === "cua") bong.position.set((cua1 + cua2) / 2 + d, 1.125, maxZ);
      else if (canh === "lvTrai") bong.position.set(L.x1 - d, TUONG_CAO / 2, (L.z1 + L.z2) / 2);
      else if (canh === "lvPhai") bong.position.set(L.x2 + d, TUONG_CAO / 2, (L.z1 + L.z2) / 2);
      else bong.position.set((L.x1 + L.x2) / 2, TUONG_CAO / 2, L.z2 + d);
    };
    const onDown = (ev: PointerEvent) => {
      down = { x: ev.clientX, y: ev.clientY };
      if (S.suaDo && ev.button === 0) {
        datTia(ev);
        const p = diemSan();
        if (S.loaiThem && monDo(S.loaiThem)?.ve) {
          if (!p) return;
          const a = dinhDau(p.x, p.z);
          const bong = new THREE.Group();
          const v = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.1), new THREE.MeshBasicMaterial({ color: "#f59e0b", transparent: true, opacity: 0.85, depthWrite: false }));
          v.rotation.x = -Math.PI / 2;
          v.position.y = 0.02;
          bong.add(v);
          scene.add(bong);
          veVach = { loai: S.loaiThem, ax: a.x, az: a.z, bx: a.x, bz: a.z, bong };
          datBongVach();
          controls.enabled = false;
          return;
        }
        if (S.loaiThem) {
          const treo = !!monDo(S.loaiThem)?.treo;
          const pt = treo ? diemTreo() : (CUON.includes(S.loaiThem) && diemTrenBan()) || p;
          if (pt) {
            const sn = treo ? dinhTuong(pt.x, pt.z) : null;
            S.cb?.them(S.loaiThem, sn ? sn.x : Math.round(pt.x * 20) / 20, sn ? sn.z : Math.round(pt.z * 20) / 20, sn?.r);
          }
          return;
        }
        const hCua = ray.intersectObjects(doGroup.children, true)[0];
        if (hCua && hCua.object.userData.cuaPhong) {
          let o: THREE.Object3D | null = hCua.object;
          while (o && o.parent && o.parent !== doGroup) o = o.parent;
          const pid = o?.userData.idDo as string | undefined;
          const pd = pid ? S.doVat.find((d) => d.id === pid) : null;
          if (pid && pd) {
            const cp = cuaPhong(pd);
            const bong = new THREE.Mesh(new THREE.BoxGeometry(CUA_PHONG, 2.2, 0.3), matBong);
            scene.add(bong);
            keoCuaP = { id: pid, t: cp?.t ?? 1, sv: cp?.s ?? 0, bong };
            if (p) datCuaP(p);
            S.chonDo = pid;
            S.cb?.chon(pid);
            capNhatVienDo();
            controls.enabled = false;
            return;
          }
        }
        const id = doCuaHit();
        const ht = id ? null : tuongCuaHit();
        if (ht) {
          const doc = ht.canh === "trai" || ht.canh === "phai" || ht.canh === "lvTrai" || ht.canh === "lvPhai" || ht.canh === "cua";
          const laLVc = ht.canh.startsWith("lv") && !!LVP;
          const dX = laLVc ? LVP!.x2 - LVP!.x1 : rongX, dZ = laLVc ? LVP!.z2 - LVP!.z1 : sauZ;
          const bong = new THREE.Mesh(
            ht.canh === "cua" ? new THREE.BoxGeometry(cua2 - cua1, 2.25, 0.3) : doc ? new THREE.BoxGeometry(0.16, TUONG_CAO, dZ) : new THREE.BoxGeometry(dX, TUONG_CAO, 0.16),
            matBong
          );
          scene.add(bong);
          const v0 = tv(tuong, ht.canh);
          keoTuong = { canh: ht.canh, mat: new THREE.Plane(new THREE.Vector3(0, 1, 0), -ht.p.y), p0: doc ? ht.p.x : ht.p.z, v0, v: v0, bong };
          datBong();
          S.chonDo = null;
          S.cb?.chon(null);
          capNhatVienDo();
          controls.enabled = false;
          return;
        }
        if (!id && !ht && LVP && p && p.x > LVP.x1 && p.x < LVP.x2 && p.z > LVP.z1 && p.z < LVP.z2) {
          const bong = new THREE.Mesh(new THREE.BoxGeometry(LVP.x2 - LVP.x1, TUONG_CAO, LVP.z2 - LVP.z1), matBong);
          const x0 = (LVP.x1 + LVP.x2) / 2;
          bong.position.set(x0, TUONG_CAO / 2, (LVP.z1 + LVP.z2) / 2);
          scene.add(bong);
          const con = doGroup.children
            .filter((g) => g.position.x >= LVP.x1 - 0.05 && g.position.x <= LVP.x2 + 0.05 && g.position.z >= LVP.z1 - 0.05 && g.position.z <= LVP.z2 + 0.05)
            .map((g) => ({ g, x: g.position.x }));
          keoPhong = { p0: p.x, d: 0, bong, x0, con };
          S.chonDo = null;
          S.cb?.chon(null);
          capNhatVienDo();
          controls.enabled = false;
          return;
        }
        S.chonDo = id;
        S.cb?.chon(id);
        capNhatVienDo();
        const g = nhomDo(id);
        if (id && g && p) {
          const treo = !!monDo(S.doVat.find((d) => d.id === id)?.loai || "")?.treo;
          const mon = S.doVat.find((d) => d.id === id);
          const h = mon && laPhong(mon.loai) ? hcnPhong(mon) : null;
          // Kéo bàn: các cuộn đang nằm trên bàn đi theo.
          const laBan = !!mon && !!MAT_BAN[mon.loai];
          const con = h
            ? doGroup.children
                .filter((c) => c !== g && c.position.x >= h.x1 - 0.05 && c.position.x <= h.x2 + 0.05 && c.position.z >= h.z1 - 0.05 && c.position.z <= h.z2 + 0.05)
                .map((c) => ({ g: c, id: c.userData.idDo as string, x: c.position.x, z: c.position.z }))
            : laBan
              ? doGroup.children
                  .filter((c) => {
                    const m2 = S.doVat.find((x) => x.id === c.userData.idDo);
                    return !!m2 && CUON.includes(m2.loai) && trenBan(mon!, m2.x, m2.z);
                  })
                  .map((c) => ({ g: c, id: c.userData.idDo as string, x: c.position.x, z: c.position.z }))
              : [];
          // Cuộn đang trên bàn: lấy điểm chuột trên mặt bàn làm gốc (khỏi lệch do góc nhìn)
          if (mon && CUON.includes(mon.loai) && g.position.y > 0) {
            const q = diemTrenBan();
            if (q) p.copy(q);
          }
          keoDo = { id, dx: g.position.x - p.x, dz: g.position.z - p.z, x: g.position.x, z: g.position.z, daKeo: false, treo, r: null, x0: g.position.x, z0: g.position.z, con };
          controls.enabled = false;
        }
        return;
      }
      if (!S.sua) return;
      const k = keCuaHit(ev);
      if (!k) return;
      const g = groups.get(k)!;
      const p = new THREE.Vector3();
      ray.ray.intersectPlane(sanPhang, p);
      keo = { key: k, dx: g.position.x - p.x, dz: g.position.z - p.z, daKeo: false };
      S.keChon = k;
      setKeChon(k);
      vienChon.setFromObject(g);
      vienChon.visible = true;
      controls.enabled = false;
    };
    const onMove = (ev: PointerEvent) => {
      if (keoCuaP) {
        datTia(ev);
        const q = diemSan();
        const tot = q ? datCuaP(q) : null;
        if (tot) {
          const r = host.getBoundingClientRect();
          setHover({ x: ev.clientX - r.left, y: ev.clientY - r.top, text: `Cửa phòng: vách ${["sau", "trước", "trái", "phải"][tot.t]}, ${tot.sv ? `lệch ${Math.abs(tot.sv).toLocaleString("vi-VN")} m so với giữa` : "giữa vách"} — thả chuột để đặt` });
        }
        return;
      }
      if (veVach) {
        datTia(ev);
        const q = diemSan();
        if (q) {
          let { x: bx, z: bz } = dinhDau(q.x, q.z);
          const dx = bx - veVach.ax, dz = bz - veVach.az, L = Math.hypot(dx, dz);
          if (L > 0.05) {
            const g = Math.atan2(dz, dx), g45 = Math.round(g / (Math.PI / 4)) * (Math.PI / 4);
            const dinh = dauVach().some((p) => Math.abs(p.x - bx) < 0.01 && Math.abs(p.z - bz) < 0.01);
            if (!dinh && Math.abs(g - g45) < 0.1) {
              const Lr = Math.round(L * 10) / 10;
              bx = r2(veVach.ax + Math.cos(g45) * Lr);
              bz = r2(veVach.az + Math.sin(g45) * Lr);
            }
          }
          veVach.bx = bx;
          veVach.bz = bz;
          datBongVach();
          const r = host.getBoundingClientRect();
          setHover({ x: ev.clientX - r.left, y: ev.clientY - r.top, text: `Vạch dài ${(Math.round(Math.hypot(bx - veVach.ax, bz - veVach.az) * 10) / 10).toLocaleString("vi-VN")} m — thả chuột để xong` });
        }
        return;
      }
      if (keoPhong) {
        datTia(ev);
        const q = diemSan();
        if (q) {
          keoPhong.d = Math.round((q.x - keoPhong.p0) * 10) / 10;
          keoPhong.bong.position.x = keoPhong.x0 + keoPhong.d;
          for (const c of keoPhong.con) c.g.position.x = c.x + keoPhong.d;
          const r = host.getBoundingClientRect();
          const d = keoPhong.d;
          setHover({ x: ev.clientX - r.left, y: ev.clientY - r.top, text: `Dời phòng làm việc: ${d ? `sang ${d > 0 ? "phải" : "trái"} ${Math.abs(d).toLocaleString("vi-VN")} m` : "chưa dời"} (kèm ${keoPhong.con.length} món bên trong)` });
        }
        return;
      }
      if (keoTuong) {
        datTia(ev);
        const q = new THREE.Vector3();
        if (ray.ray.intersectPlane(keoTuong.mat, q)) {
          const { canh, p0, v0 } = keoTuong;
          const raNgoai = canh === "trai" || canh === "lvTrai" ? p0 - q.x : canh === "phai" || canh === "lvPhai" || canh === "cua" ? q.x - p0 : canh === "sau" ? p0 - q.z : q.z - p0;
          const L = LVP || { x1: 0, x2: 4, z1: 0, z2: 4 };
          // Phòng kho còn ít nhất 4 m; phòng làm việc rộng ít nhất 3 m, sâu ít nhất 2,5 m.
          const nhoNhat =
            canh === "cua"
              ? -120
              : canh === "lvTrai" || canh === "lvPhai" ? v0 - (L.x2 - L.x1 - 3) : canh === "lvSau" ? v0 - (L.z2 - L.z1 - 2.5) : v0 - ((canh === "trai" || canh === "phai" ? rongX : sauZ) - 4);
          keoTuong.v = Math.max(nhoNhat, -120, Math.min(120, Math.round((v0 + raNgoai) * 10) / 10));
          datBong();
          const r = host.getBoundingClientRect();
          const dd = Math.abs(keoTuong.v - v0).toLocaleString("vi-VN");
          const huong = canh === "cua" ? (keoTuong.v > v0 ? "sang phải" : "sang trái") : keoTuong.v > v0 ? "ra ngoài" : "vào trong";
          setHover({ x: ev.clientX - r.left, y: ev.clientY - r.top, text: `${TEN_TUONG[canh]}: ${keoTuong.v === v0 ? "chưa dời" : `${huong} ${dd} m`} (so với gốc ${soM(keoTuong.v)})` });
        }
        return;
      }
      if (keoDo) {
        datTia(ev);
        const laCuon = CUON.includes(S.doVat.find((d) => d.id === keoDo!.id)?.loai || "");
        const p = (laCuon && diemTrenBan()) || diemSan();
        const g = nhomDo(keoDo.id);
        if (p && g) {
          // Đồ gắn tường: lấy điểm trên mặt tường đang trỏ (không cộng độ lệch lúc bấm) để dính đúng tường đó.
          const w = keoDo.treo ? diemTreo() : null;
          keoDo.x = Math.round(((w ? w.x : p.x + keoDo.dx)) * 20) / 20;
          keoDo.z = Math.round(((w ? w.z : p.z + keoDo.dz)) * 20) / 20;
          const sn = keoDo.treo ? dinhTuong(keoDo.x, keoDo.z) : null;
          if (sn) {
            keoDo.x = sn.x;
            keoDo.z = sn.z;
            keoDo.r = sn.r;
            g.rotation.y = sn.r;
          }
          g.position.set(keoDo.x, laCuon ? caoMatBan(keoDo.x, keoDo.z) : 0, keoDo.z);
          for (const c of keoDo.con) c.g.position.set(c.x + keoDo.x - keoDo.x0, c.g.position.y, c.z + keoDo.z - keoDo.z0);
          vienDo.setFromObject(g);
          keoDo.daKeo = true;
        }
        return;
      }
      if (S.suaDo) {
        datTia(ev);
        setHover(null);
        const hc = S.loaiThem ? null : ray.intersectObjects(doGroup.children, true)[0];
        let cur = S.loaiThem ? "crosshair" : hc?.object.userData.cuaPhong ? "ew-resize" : doCuaHit() ? "move" : "grab";
        if (cur === "grab" && LVP) {
          const q = diemSan();
          if (q && q.x > LVP.x1 && q.x < LVP.x2 && q.z > LVP.z1 && q.z < LVP.z2) cur = "move";
        }
        if (cur === "grab") {
          const ht = tuongCuaHit();
          if (ht) cur = ["trai", "phai", "lvTrai", "lvPhai", "cua"].includes(ht.canh) ? "ew-resize" : "ns-resize";
        }
        renderer.domElement.style.cursor = cur;
        return;
      }
      if (keo) {
        datTia(ev);
        const p = new THREE.Vector3();
        if (ray.ray.intersectPlane(sanPhang, p)) {
          const old = S.pos[keo.key];
          const np = { x: Math.round((p.x + keo.dx) * 4) / 4, z: Math.round((p.z + keo.dz) * 4) / 4, r: old.r };
          if (np.x !== old.x || np.z !== old.z) {
            S.pos = { ...S.pos, [keo.key]: np };
            datViTri(keo.key, np);
            keo.daKeo = true;
          }
        }
        return;
      }
      // Đang đi bộ: không hiện chú thích ô (cảnh chạy dưới chuột đứng yên làm chú thích nhảy liên tục).
      const h = S.diBo ? null : hit(ev);
      if (h) {
        const u = h.object.userData as { ke: Ke3D; tang: number | null; o: number | null; key: string; n: number };
        const r = host.getBoundingClientRect();
        const kk = "";
        let text: string;
        if (u.tang == null) {
          const tk = tongKe.get(u.ke.key) || { tem: 0, dong: 0 };
          text = `${u.ke.ten} · kệ đồ lặt vặt — ${tk.tem || tk.dong ? `${tk.tem} tem${tk.dong ? `, ${tk.dong} dòng tồn kho` : ""}` : "trống"}${kk}`;
        } else {
          const d = data.dem[u.key];
          text = `${u.ke.ten} (${NHOM[nhomKe(u.ke.ten)].ten}) · Tầng ${u.tang} · Ô ${u.o} — ${d ? `${d.tem} tem${d.dong ? `, ${d.dong} dòng tồn kho` : ""}` : "trống"}${kk}`;
        }
        keRe = u.ke.key;
        setHover({ x: ev.clientX - r.left, y: ev.clientY - r.top, text });
        renderer.domElement.style.cursor = S.sua ? "move" : "pointer";
      } else {
        keRe = null;
        setHover(null);
        renderer.domElement.style.cursor = S.sua ? "default" : "grab";
      }
    };
    const onUp = (ev: PointerEvent) => {
      if (keoCuaP) {
        const { id, t, sv, bong } = keoCuaP;
        scene.remove(bong);
        bong.geometry.dispose();
        keoCuaP = null;
        setHover(null);
        controls.enabled = true;
        const p = S.doVat.find((d) => d.id === id);
        const cu = p ? cuaPhong(p) : null;
        if (!cu || cu.t !== t || Math.abs(cu.s - sv) > 0.01) S.cb?.cuaPhong(id, t, sv);
        return;
      }
      if (veVach) {
        const { loai, ax, az, bx, bz, bong } = veVach;
        scene.remove(bong);
        giaiPhong(bong);
        veVach = null;
        setHover(null);
        controls.enabled = true;
        const L = Math.hypot(bx - ax, bz - az);
        if (L >= 0.3) S.cb?.them(loai, r2((ax + bx) / 2), r2((az + bz) / 2), Math.round(Math.atan2(-(bz - az), bx - ax) * 10000) / 10000, Math.min(40, r2(L)));
        return;
      }
      if (keoPhong) {
        const { d, bong, con } = keoPhong;
        scene.remove(bong);
        bong.geometry.dispose();
        keoPhong = null;
        setHover(null);
        controls.enabled = true;
        if (d && LVP) S.cb?.doiPhong(d, LVP);
        else for (const c of con) c.g.position.x = c.x;
        return;
      }
      if (keoTuong) {
        const { canh, v, v0, bong } = keoTuong;
        scene.remove(bong);
        bong.geometry.dispose();
        keoTuong = null;
        setHover(null);
        controls.enabled = true;
        if (v !== v0) S.cb?.tuong(canh, v); // dựng lại cảnh với tường mới
        return;
      }
      if (keoDo) {
        if (keoDo.daKeo) {
          const { x, z, x0, z0 } = keoDo;
          for (const c of keoDo.con) S.cb?.doi(c.id, Math.round((c.x + x - x0) * 100) / 100, Math.round((c.z + z - z0) * 100) / 100);
          S.cb?.doi(keoDo.id, x, z, keoDo.r ?? undefined);
        }
        keoDo = null;
        controls.enabled = true;
        return;
      }
      if (S.suaDo) return;
      if (keo) {
        if (keo.daKeo) setDoi(true);
        keo = null;
        controls.enabled = true;
        return;
      }
      if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 5) return;
      const h = hit(ev);
      if (h && !S.sua) {
        const u = h.object.userData as { ke: Ke3D; tang: number | null; o: number | null };
        setChon({ ke: u.ke, tang: u.tang, o: u.o });
      }
    };
    const onLeave = () => {
      keRe = null;
      setHover(null);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerup", onUp);
    renderer.domElement.addEventListener("pointerleave", onLeave);

    const ro = new ResizeObserver(() => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    ro.observe(host);

    let raf = 0;
    let truoc = performance.now();
    let soKhung = 0;
    // Máy yếu (trung bình < ~40 khung/giây trong 2 giây) → hạ độ nét màn hình về 1 cho đi bộ mượt; không tự nâng lại.
    let tbKhung = 1 / 60, giayCham = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - truoc) / 1000);
      truoc = now;
      if (++soKhung % 3 === 0) renderer.shadowMap.needsUpdate = true;
      tbKhung += (dt - tbKhung) * 0.05;
      giayCham = tbKhung > 0.025 ? giayCham + dt : 0;
      if (giayCham > 2 && renderer.getPixelRatio() > 1) {
        renderer.setPixelRatio(1);
        renderer.setSize(host.clientWidth, host.clientHeight);
        giayCham = 0;
      }
      const t = now / 1000;
      // Nháy đỏ các ô / kệ đang tìm
      const nhip = 0.5 + 0.5 * Math.sin(now / 160);
      for (const p of nguoiDo) {
        if (p.ngoi) p.n.ngoi(t + p.lech);
        else p.n.dung(0, 0, t + p.lech);
      }
      for (const c of cells) {
        const u = c.userData as { key: string };
        const m = c.material as THREE.MeshStandardMaterial;
        if (S.nhay.has(u.key)) {
          m.emissiveIntensity = 0.3 + 0.9 * nhip;
          m.opacity = 0.28 + 0.4 * nhip;
        } else if (m.opacity !== 0) {
          m.emissiveIntensity = 0;
          m.opacity = 0;
        }
      }
      for (const [k, ms] of khungs) {
        const ke = data.ke.find((x) => x.key === k)!;
        const ca = S.nhay.has(ke.ten.toUpperCase());
        for (const m of ms) {
          const want = ca && nhip > 0.5 ? matKhungNhay : m.userData.goc || (m.userData.goc = m.material);
          if (m.material !== want) m.material = want;
        }
      }
      // Người: ngồi gõ máy, hoặc đi theo phím / nút (không xuyên kệ, tường); camera đi theo.
      if (N.ngoi) {
        nguoi.ngoi(t);
        if (!S.diBo && (TD.con -= dt) <= 0) dungDay();
      } else if (!S.diBo) {
        tuDi(dt, t);
      } else {
        let tien = 0, quay = 0, nhanh = false;
        if (S.diBo) {
          // Phím bàn phím giữ lâu mà không có keydown lặp lại (mất keyup) → tự nhả, tránh ông chú tự đi / tự xoay mãi.
          for (const [ma, luc] of S.maGiu) if (now - luc > 1300) S.maGiu.delete(ma);
          const co = (k: PhimNguoi) => S.phim.has(k) || [...S.maGiu.keys()].some((m) => maDi[m] === k);
          tien = (co("toi") ? 1 : 0) - (co("lui") ? 1 : 0);
          quay = (co("trai") ? 1 : 0) - (co("phai") ? 1 : 0);
          nhanh = co("nhanh");
          // Cần điều khiển: đẩy lên = đi tới, sang trái / phải = quay; đẩy gần hết vòng = đi nhanh.
          const cx2 = S.can.x, cy2 = S.can.y;
          if (cx2 || cy2) {
            tien = Math.max(-1, Math.min(1, -cy2));
            quay = Math.max(-1, Math.min(1, -cx2)) * 0.85;
            if (Math.hypot(cx2, cy2) > 0.92 && cy2 < -0.5) nhanh = true;
          }
          if (tien || quay) {
            RK.duong = [];
            RK.quay = null;
            RK.sau = null;
          }
        }
        const cu = dauNguoi();
        const tuRa = !tien && !quay && (RK.duong.length > 0 || RK.quay != null);
        // Tăng / giảm tốc dần (~0,15 s) thay vì bật tắt đột ngột.
        const muonT = tien * (nhanh ? 2.8 : 1.5) * (tien < 0 ? 0.55 : 1);
        N.vt += (muonT - N.vt) * Math.min(1, dt * (muonT ? 9 : 14));
        N.vq += (quay * 1.9 - N.vq) * Math.min(1, dt * (quay ? 10 : 16));
        if (Math.abs(N.vt) < 0.01 && !muonT) N.vt = 0;
        if (Math.abs(N.vq) < 0.01 && !quay) N.vq = 0;
        if (!S.diBo) N.vt = N.vq = 0;
        let dYaw = N.vq * dt;
        N.yaw += dYaw;
        const buoc = tuRa ? 0 : N.vt * dt;
        let daDi = 0;
        if (tuRa) {
          // Đi đúng đường đã tìm (không vướng kệ / tường), xoay người theo hướng đi; hết đường thì quay mặt vào dãy kệ.
          if (RK.duong.length) {
            const d = RK.duong[0];
            const dx = d.x - N.x, dz = d.z - N.z, kc = Math.hypot(dx, dz);
            if (kc < 0.03) RK.duong.shift();
            else {
              const lech = ((Math.atan2(dx, dz) - N.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
              const q = lech * Math.min(1, dt * 6);
              N.yaw += q;
              dYaw += q;
              const v = Math.min(kc, 1.7 * dt * (Math.abs(lech) > 1.2 ? 0.3 : 1));
              N.x += (dx / kc) * v;
              N.z += (dz / kc) * v;
              daDi = v;
            }
          } else if (RK.quay != null) {
            const lech = ((RK.quay - N.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
            if (Math.abs(lech) < 0.02) {
              RK.quay = null;
              if (RK.sau) {
                S.bay = { t0: performance.now(), fromP: camera.position.clone(), toP: RK.sau.p, fromT: controls.target.clone(), toT: RK.sau.t };
                RK.sau = null;
              }
            }
            else {
              const q = lech * Math.min(1, dt * 5);
              N.yaw += q;
              dYaw += q;
            }
          }
        }
        if (buoc) {
          const nx = N.x + Math.sin(N.yaw) * buoc;
          const nz = N.z + Math.cos(N.yaw) * buoc;
          // Đang lỡ đứng lấn vào kệ / đồ vật (sau khi dời đồ, ra khỏi ghế…) thì vẫn cho bước để thoát ra, không kẹt cứng.
          const ket = vuong(N.x, N.z);
          if (ket || !vuong(nx, N.z)) {
            daDi += Math.abs(nx - N.x);
            N.x = nx;
          }
          if (ket || !vuong(N.x, nz)) {
            daDi += Math.abs(nz - N.z);
            N.z = nz;
          }
          if (!daDi) N.vt *= 0.5; // đâm vào vật cản: hãm lại
        }
        N.amt += ((daDi > 0.0005 || Math.abs(N.vq) > 0.2 ? 1 : 0) - N.amt) * Math.min(1, dt * 8);
        N.phase += daDi > 0 ? (daDi / 0.62) * Math.PI * (!tuRa && N.vt < 0 ? -1 : 1) : Math.abs(N.vq) > 0.2 ? dt * 5 : 0;
        datNguoi();
        nguoi.dung(N.phase, N.amt, t);
        if (S.diBo && tuRa && S.bay && (RK.duong.length > 0 || RK.quay != null)) {
          // Vừa bấm Đi bộ: camera đang bay ra sau lưng → cập nhật đích bay theo ông chú đang tự đi (không ngắt giữa chừng).
          S.bay.toP = sauLung();
          S.bay.toT = dauNguoi();
        } else if (S.diBo && (daDi > 0 || dYaw)) {
          S.bay = null;
          const moi = dauNguoi();
          const off = camera.position.clone().sub(controls.target);
          if (dYaw) off.applyAxisAngle(new THREE.Vector3(0, 1, 0), dYaw);
          controls.target.add(moi.clone().sub(cu));
          controls.target.lerp(moi, Math.min(1, dt * 4));
          camera.position.copy(controls.target).add(off);
        }
      }
      for (const c of npcs) diNpc(c, dt, t);
      hoatDongDuongVung(dt, now);
      xetKeTruoc();
      if (S.bay) {
        const p = Math.min(1, (now - S.bay.t0) / 1100);
        const e = 1 - Math.pow(1 - p, 3);
        camera.position.lerpVectors(S.bay.fromP, S.bay.toP, e);
        controls.target.lerpVectors(S.bay.fromT, S.bay.toT, e);
        if (p >= 1) S.bay = null;
      }
      controls.update();
      hienNhan();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);
    if (S.diBo) batDiBo(true);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", nhaHet);
      document.removeEventListener("visibilitychange", onAn);
      renderer.domElement.removeEventListener("pointerleave", onLeave);
      ro.disconnect();
      S.cam = { p: camera.position.clone(), t: controls.target.clone() };
      controls.dispose();
      S.api = null;
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = (m as unknown as { material?: THREE.Material | THREE.Material[] }).material;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
          const map = (x as THREE.MeshStandardMaterial).map;
          if (map) map.dispose();
          x.dispose();
        });
      });
      matKhungNhay.dispose();
      matBong.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [data, tongKe, tuong, khoaLo]);

  useEffect(() => {
    st.current.sua = sua;
    if (!sua) {
      st.current.keChon = null;
      setKeChon(null);
    }
  }, [sua]);

  // Kệ đang ẩn: chưa kiểm kê (khi bật nút) + nhóm đã tắt ở chú thích.
  useEffect(() => {
    if (!data) return;
    const an = new Set<string>();
    for (const k of data.ke) if (anNhom.includes(nhomKe(k.ten)) || keAn.includes(k.key)) an.add(k.key);
    if (hienTam) an.delete(hienTam);
    st.current.an = an;
    st.current.api?.capNhatAn();
  }, [data, anNhom, keAn, hienTam]);

  useEffect(() => {
    st.current.api?.batDiBo(diBo);
  }, [diBo]);

  // ---- Đồ vật tự thêm ----
  useEffect(() => {
    st.current.doVat = doVat;
    st.current.api?.veDoVat();
  }, [doVat]);
  useEffect(() => {
    st.current.suaDo = suaDo;
    st.current.loaiThem = loaiThem;
    st.current.chonDo = chonDo;
    st.current.api?.vienDo();
  }, [suaDo, loaiThem, chonDo]);
  useEffect(() => {
    st.current.cb = {
      them: (loai, x, z, r, dai) => {
        const m = monDo(loai);
        const d: DoVat3D = {
          id: Math.random().toString(36).slice(2, 10), loai, x, z, r: r ?? 0,
          ...(m?.dai ? { dai: dai ?? m.dai.mac } : {}), ...(m?.sau ? { sau: m.sau.mac } : {}), ...(m?.chu ? { chu: m.chu } : {}),
        };
        setDoVat((ds) => [...ds, d, ...(loai === "phongLong" ? doMauPhong(d) : [])]);
        setChonDo(d.id);
        if (!m?.ve) setLoaiThem(null);
        setDoiDo(true);
      },
      chon: (id) => setChonDo(id),
      keGan: (k) => setKeGan(k),
      doi: (id, x, z, r) => {
        setDoVat((ds) => ds.map((d) => (d.id === id ? { ...d, x, z, ...(r != null ? { r } : {}) } : d)));
        setDoiDo(true);
      },
      tuong: (canh, v) => {
        setTuong((t) => ({ ...t, [khoaTuong(canh)]: v }));
        setDoiDo(true);
      },
      doiPhong: (d, L) => doiPhongLV(d, L),
      cuaPhong: (id, t, sv) => {
        setDoVat((ds) => ds.map((d) => (d.id === id ? { ...d, cuaT: t, cuaS: sv } : d)));
        setChonDo(id);
        setDoiDo(true);
      },
    };
  }, []);
  // Dời cả phòng làm việc phía trước (dọc tường trước kho) kèm mọi đồ vật đang nằm trong phòng.
  const doiRongCua = (d: number) => {
    setTuong((t) => ({ ...t, cuaRong: Math.max(0.8, Math.min(6, Math.round(((t.cuaRong || RONG_CUA) + d) * 10) / 10)) }));
    setDoiDo(true);
  };
  const doiPhongLV = (d: number, L: { x1: number; x2: number; z1: number; z2: number }) => {
    if (!d) return;
    const trong = (v: DoVat3D) => v.x >= L.x1 - 0.05 && v.x <= L.x2 + 0.05 && v.z >= L.z1 - 0.05 && v.z <= L.z2 + 0.05;
    setDoVat((ds) => ds.map((v) => (trong(v) ? { ...v, x: r2(v.x + d) } : v)));
    setTuong((t) => ({ ...t, lvTrai: Math.round((tv(t, "lvTrai") - d) * 100) / 100, lvPhai: Math.round((tv(t, "lvPhai") + d) * 100) / 100 }));
    setDoiDo(true);
  };
  const suaMon = (f: (d: DoVat3D) => DoVat3D) => {
    if (!chonDo) return;
    setDoVat((ds) => ds.map((d) => (d.id === chonDo ? f(d) : d)));
    setDoiDo(true);
  };
  const xoaMon = () => {
    if (!chonDo) return;
    setDoVat((ds) => ds.filter((d) => d.id !== chonDo));
    setChonDo(null);
    setDoiDo(true);
  };
  const nhanBan = () => {
    const d = doVat.find((x) => x.id === chonDo);
    if (!d) return;
    const moi = { ...d, id: Math.random().toString(36).slice(2, 10), x: Math.round((d.x + 0.8) * 20) / 20, z: Math.round((d.z + 0.8) * 20) / 20 };
    setDoVat((ds) => [...ds, moi]);
    setChonDo(moi.id);
    setDoiDo(true);
  };
  const luuDo = async () => {
    setBaoDo("Đang lưu…");
    try {
      await luuDoVat3D(doVat, { ...tuong, keSan: true, vpSan: true, lvSan: tuong.lvSan || tuong.coLV !== false, vachSan: true });
      setDoVatGoc(doVat);
      setTuongGoc(tuong);
      setDoiDo(false);
      setBaoDo("Đã lưu — mọi người mở Phòng 3D đều thấy");
      setTimeout(() => setBaoDo(null), 3000);
    } catch (e) {
      setBaoDo(e instanceof Error ? e.message : "Chưa lưu được");
    }
  };
  const thoatDo = () => {
    if (doiDo && !confirm("Bỏ các thay đổi chưa lưu?")) return;
    setDoVat(doVatGoc);
    if (tuong !== tuongGoc) setTuong(tuongGoc);
    setDoiDo(false);
    setSuaDo(false);
    setChonDo(null);
    setLoaiThem(null);
    setBaoDo(null);
  };
  // Phím: Delete xoá món đang chọn, Esc thôi chọn loại đang thêm
  useEffect(() => {
    if (!suaDo) return;
    const f = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (ev.key === "Escape") setLoaiThem(null);
      if (ev.key === "Delete" && chonDo) {
        setDoVat((ds) => ds.filter((d) => d.id !== chonDo));
        setChonDo(null);
        setDoiDo(true);
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [suaDo, chonDo]);
  const doiTuong = (canh: CanhTuong, d: number) => {
    setTuong((t) => ({ ...t, [khoaTuong(canh)]: Math.max(-120, Math.min(120, Math.round((tv(t, canh) + d) * 10) / 10)) }));
    setDoiDo(true);
  };
  const monChon = doVat.find((d) => d.id === chonDo) || null;
  const lvRect = suaDo && data && tuong.coLV !== false ? khungPhong(data.ke, st.current.pos, tuong).lv : null;
  const loaiMonChon = monChon ? monDo(monChon.loai) : undefined;

  // Toàn màn hình (cả thanh tìm + phòng 3D)
  useEffect(() => {
    const f = () => setToanMan(document.fullscreenElement === rootRef.current && !!rootRef.current);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  const doiToanMan = () => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (phuMan) setPhuMan(false);
    else if (el.requestFullscreen) el.requestFullscreen().catch(() => setPhuMan(true));
    else setPhuMan(true);
  };

  // Danh sách hàng trong ô đang chọn (kệ đồ lặt vặt: cả kệ)
  useEffect(() => {
    if (!chon) {
      setTrongO(null);
      return;
    }
    let huy = false;
    setTrongO(null);
    fetchKeXem(chon.ke.id)
      .then((r) => {
        if (huy) return;
        const dung = (v: string) => {
          if (chon.tang == null || muc === "ke") return true;
          const p = tachViTri(v);
          return p.tang === chon.tang && (muc === "tang" || p.o === chon.o);
        };
        setTrongO({ tems: r.tems.filter((t) => t.ton > 0 && dung(t.viTri)), tonKho: r.tonKho.filter((t) => dung(t.viTri)) });
      })
      .catch(() => !huy && setTrongO({ tems: [], tonKho: [] }));
    return () => {
      huy = true;
    };
  }, [chon, muc]);

  // Khối nổi bật 3D + thẻ nổi "bên trong chứa gì" cho vùng đang chọn (25/11/2026)
  useEffect(() => {
    const api = st.current.api;
    if (!chon) {
      api?.boVung();
      return;
    }
    const laCaKe = chon.tang == null || muc === "ke";
    const tangC = laCaKe ? null : chon.tang;
    const oC = laCaKe || muc === "tang" ? null : chon.o;
    const ten = laCaKe ? `Kệ ${chon.ke.ten}` : oC ? `${chon.ke.ten} · Tầng ${tangC} · Ô ${oC}` : `${chon.ke.ten} · Tầng ${tangC}`;
    const dong: DongNhan[] = [{ chu: ten, loai: "tieuDe" }];
    if (!trongO) dong.push({ chu: "Đang xem trong đó có gì…", loai: "mo" });
    else {
      const theoMa = new Map<string, { sl: number; dvt: string }>();
      for (const t of trongO.tems) {
        const x = theoMa.get(t.labelCode) || { sl: 0, dvt: t.dvt };
        x.sl += t.ton;
        theoMa.set(t.labelCode, x);
      }
      for (const t of trongO.tonKho) if (!theoMa.has(t.ma)) theoMa.set(t.ma, { sl: t.soLuong || 0, dvt: t.dvt || "" });
      if (!theoMa.size) dong.push({ chu: "Trống — chưa có hàng", loai: "mo" });
      else {
        dong.push({ chu: `${theoMa.size.toLocaleString("vi-VN")} mã · ${trongO.tems.length.toLocaleString("vi-VN")} tem`, loai: "so" });
        const top = [...theoMa.entries()].sort((a, b) => b[1].sl - a[1].sl).slice(0, 3);
        for (const [ma, x] of top) dong.push({ chu: `${ma}   ${x.sl ? `${x.sl.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} ${x.dvt}` : ""}`.trim(), loai: "ma" });
        if (theoMa.size > 3) dong.push({ chu: `+ ${theoMa.size - 3} mã khác — xem bảng bên`, loai: "mo" });
      }
    }
    api?.chonVung(chon.ke.key, tangC, oC, dong);
  }, [chon, muc, trongO]);

  const timKiem = useCallback(async () => {
    const s = q.trim();
    if (s.length < 3) {
      setTim(null);
      st.current.nhay = new Set();
      return;
    }
    setDangTim(true);
    try {
      const r = xem ? await timMa3DXem(xem, s) : await timMa3D(s);
      setTim(r);
      // Kệ đồ lặt vặt, chỗ để ngoài khung 5 tầng × 3 ô (VD "K4 T5 Ô5" từ file tồn kho cũ) hoặc chưa ghi tầng / ô → nháy cả kệ.
      st.current.nhay = new Set(r.map((x) => (!laLV(x.ke) && x.tang && x.o && x.tang <= TANG && x.o <= SO_O ? keyO(x.ke, x.tang, x.o) : x.ke.toUpperCase())));
      const dau = r[0];
      const ke = dau && data?.ke.find((k) => k.ten.toUpperCase() === dau.ke.toUpperCase());
      // 25/11/2026: hiện đường dẫn từ ông chú tới chỗ để đầu tiên; không đi bộ thì camera lên cao thấy trọn đường.
      if (ke) {
        st.current.api?.chiDuong(ke.key, dau.tang, dau.o);
        if (!st.current.diBo) st.current.api?.nhinDuong();
        setDangChi(keyO(dau.ke, dau.tang, dau.o));
      } else {
        st.current.api?.boDuong();
        setDangChi(null);
      }
    } catch (e) {
      setTim([]);
      setLoi(e instanceof Error ? e.message : "Không tìm được");
    } finally {
      setDangTim(false);
    }
  }, [q, data, xem]);

  const boTim = () => {
    setHienTam(null);
    setQ("");
    setTim(null);
    st.current.nhay = new Set();
    st.current.api?.boDuong();
    setDangChi(null);
  };

  // Gom kết quả theo chỗ để
  const nhomTim = useMemo(() => {
    const m = new Map<string, { viTri: string; ke: string; tang: number | null; o: number | null; ma: Set<string>; tem: number; dong: number }>();
    for (const r of tim || []) {
      const k = keyO(r.ke, r.tang, r.o);
      const g = m.get(k) || { viTri: k, ke: r.ke, tang: r.tang, o: r.o, ma: new Set<string>(), tem: 0, dong: 0 };
      g.ma.add(r.ma);
      if (r.nguon === "tem") g.tem += r.soTem;
      else g.dong += 1;
      m.set(k, g);
    }
    return [...m.values()];
  }, [tim]);

  const xoay = () => {
    const k = st.current.keChon;
    if (!k) return;
    const p = st.current.pos[k];
    const np = { ...p, r: (p.r + 1) % 4 };
    st.current.pos = { ...st.current.pos, [k]: np };
    st.current.api?.datViTri(k, np);
    setDoi(true);
  };
  // Ẩn / hiện kệ hẳn (lưu cùng sơ đồ): kệ ẩn không vẽ, không cản đường, link xem cũng không thấy. Tìm mã ra kệ ẩn thì bấm vào để tạm hiện.
  const datAn = (keys: string[], an: boolean) => {
    const pos = { ...st.current.pos };
    for (const k of keys) if (pos[k]) pos[k] = an ? { ...pos[k], an: true } : (({ an: _bo, ...p }) => p)(pos[k]);
    st.current.pos = pos;
    setKeAn(Object.keys(pos).filter((k) => pos[k].an));
    if (an && st.current.keChon && keys.includes(st.current.keChon)) {
      st.current.keChon = null;
      setKeChon(null);
      st.current.api?.boChonKe();
    }
    setDoi(true);
  };
  const tuXepLai = () => {
    if (!data) return;
    const tu = tuXep(data.ke);
    for (const k of Object.keys(tu)) if (st.current.pos[k]?.an) tu[k] = { ...tu[k], an: true };
    st.current.pos = tu;
    Object.entries(tu).forEach(([k, p]) => st.current.api?.datViTri(k, p));
    setDoi(true);
  };
  const luuSoDo = async () => {
    setLuu("Đang lưu…");
    try {
      await luuSoDo3D(st.current.pos);
      setDoi(false);
      setLuu("Đã lưu sơ đồ phòng kho");
      setTimeout(() => setLuu(null), 2500);
    } catch (e) {
      setLuu(e instanceof Error ? e.message : "Chưa lưu được");
    }
  };
  const huySua = () => {
    setSua(false);
    setDoi(false);
    setLan((x) => x + 1);
  };

  // "Xem chi tiết" cả kệ (đi bộ tới gần kệ): hàng theo tầng → ô → mã.
  useEffect(() => {
    if (!chiTiet) {
      setCtData(null);
      return;
    }
    let huy = false;
    setCtData(null);
    fetchKeXem(chiTiet.id)
      .then((r) => !huy && setCtData({ tems: r.tems.filter((t) => t.ton > 0), tonKho: r.tonKho }))
      .catch(() => !huy && setCtData({ tems: [], tonKho: [] }));
    return () => {
      huy = true;
    };
  }, [chiTiet]);
  useEffect(() => {
    if (!diBo) setKeGan(null);
  }, [diBo]);
  const bangCT = useMemo(() => {
    if (!chiTiet || !ctData) return null;
    type Ma = { ma: string; tem: number; ton: number; sl: number | null; dvt: string };
    const o = new Map<string, Map<string, Ma>>(); // "t-o" | "khac"
    const lay = (viTri: string, ma: string) => {
      const p = tachViTri(viTri);
      const k = p.tang && p.o ? `${p.tang}-${p.o}` : "khac";
      if (!o.has(k)) o.set(k, new Map());
      const m = o.get(k)!;
      const M = ma.toUpperCase();
      if (!m.has(M)) m.set(M, { ma: M, tem: 0, ton: 0, sl: null, dvt: "" });
      return m.get(M)!;
    };
    for (const t of ctData.tems) {
      const x = lay(t.viTri, t.labelCode);
      x.tem += 1;
      x.ton += t.ton;
      x.dvt = x.dvt || t.dvt;
    }
    for (const t of ctData.tonKho) {
      const x = lay(t.viTri, t.ma);
      if (t.soLuong != null) x.sl = (x.sl || 0) + t.soLuong;
      x.dvt = x.dvt || t.dvt;
    }
    const soMa = new Set([...o.values()].flatMap((m) => [...m.keys()])).size;
    const tang = Array.from({ length: chiTiet.tang }, (_, i) => i + 1).map((tg) => ({
      tang: tg,
      o: Array.from({ length: chiTiet.o }, (_, j) => j + 1).map((oo) => ({ o: oo, ds: [...(o.get(`${tg}-${oo}`)?.values() || [])].sort((a, b) => a.ma.localeCompare(b.ma)) })),
    }));
    return { soMa, soTem: ctData.tems.length, tang, khac: [...(o.get("khac")?.values() || [])].sort((a, b) => a.ma.localeCompare(b.ma)) };
  }, [chiTiet, ctData]);
  const locMa = (x: { ma: string }) => !ctLoc.trim() || x.ma.includes(ctLoc.trim().toUpperCase());
  // Bảng bên phải khi chọn ô / đi tìm (26/11/2026, bạn chốt "bảng to bên phải"): hàng gom theo tầng → ô → mã như Chi tiết kệ.
  const [oLoc, setOLoc] = useState("");
  const bangO = useMemo(() => {
    if (!chon || !trongO) return null;
    const o = new Map<string, Map<string, MaCT>>();
    const lay = (viTri: string, ma: string) => {
      const p = tachViTri(viTri);
      const k = chon.tang != null && p.tang && p.o ? `${p.tang}-${p.o}` : "khac";
      if (!o.has(k)) o.set(k, new Map());
      const m = o.get(k)!;
      const M = ma.toUpperCase();
      if (!m.has(M)) m.set(M, { ma: M, tem: 0, ton: 0, sl: null, dvt: "" });
      return m.get(M)!;
    };
    for (const t of trongO.tems) {
      const x = lay(t.viTri, t.labelCode);
      x.tem += 1;
      x.ton += t.ton;
      x.dvt = x.dvt || t.dvt;
    }
    for (const t of trongO.tonKho) {
      const x = lay(t.viTri, t.ma);
      if (t.soLuong != null) x.sl = (x.sl || 0) + t.soLuong;
      x.dvt = x.dvt || t.dvt;
    }
    const sx = (m?: Map<string, MaCT>) => [...(m?.values() || [])].sort((a, b) => a.ma.localeCompare(b.ma));
    const soMa = new Set([...o.values()].flatMap((m) => [...m.keys()])).size;
    // Ô đang chọn luôn hiện (kể cả trống); xem cả tầng / cả kệ thì chỉ hiện ô có hàng. Tầng cao ở trên như kệ thật.
    const tangs = new Map<number, { o: number; ds: MaCT[] }[]>();
    for (const k of o.keys()) {
      if (k === "khac") continue;
      const [tg, oo] = k.split("-").map(Number);
      if (!tangs.has(tg)) tangs.set(tg, []);
      tangs.get(tg)!.push({ o: oo, ds: sx(o.get(k)) });
    }
    if (chon.tang != null && muc === "o" && !tangs.has(chon.tang)) tangs.set(chon.tang, [{ o: chon.o, ds: [] }]);
    const tang = [...tangs.entries()].sort((a, b) => b[0] - a[0]).map(([tg, ds]) => ({ tang: tg, o: ds.sort((a, b) => a.o - b.o) }));
    return { soMa, soTem: trongO.tems.length, tang, khac: sx(o.get("khac")) };
  }, [chon, trongO, muc]);
  useEffect(() => setOLoc(""), [chon]);
  const locMaO = (x: { ma: string }) => !oLoc.trim() || x.ma.includes(oLoc.trim().toUpperCase());
  useEffect(() => {
    setCtLoc("");
    if (!chiTiet) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setChiTiet(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [chiTiet]);

  const tongTem = data ? data.ke.reduce((s, k) => s + k.tem, 0) : 0;

  return (
    // Điện thoại (25/11/2026): tiêu đề + nút gọn 1 hàng (nút chỉ còn biểu tượng), ô tìm 1 hàng riêng, khung 3D chiếm phần còn lại;
    // bảng kết quả / ô đang chọn hiện dạng bảng trượt dưới đáy, chú thích 1 hàng cuộn ngang. Máy tính giữ như cũ (sm: trở lên).
    <div
      ref={rootRef}
      className={`flex flex-col ${ngang ? "gap-1.5" : "gap-2 sm:gap-3"} ${
        phuMan
          ? "fixed inset-0 z-[70] h-[100dvh] bg-[#F4F7F5] p-2"
          : toanMan
            ? `h-screen bg-[#F4F7F5] ${ngang ? "p-2" : "min-h-[480px] p-3"}`
            : xem
              ? ngang
                ? "h-[calc(100dvh-24px)]"
                : "h-[calc(100dvh-24px)] min-h-[480px] sm:h-[calc(100vh-24px)]"
              : ngang
                ? "h-[calc(100dvh-112px)] min-h-[300px]"
                : "h-[calc(100dvh-112px)] min-h-[480px] sm:min-h-[560px]"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className={ngang ? "flex shrink-0 items-center" : "flex min-w-0 flex-1 items-center gap-2 sm:flex-none sm:pr-2"}>
          <span className={ngang ? "hidden" : "hidden h-10 w-10 items-center justify-center rounded-xl bg-[#E5F3EB] text-[#0E7A43] sm:flex"}>
            <IconCube size={22} />
          </span>
          <div className="min-w-0">
            <h2 className={ngang ? "whitespace-nowrap text-[15px] font-bold leading-tight text-[#1B2620]" : "truncate text-[16px] font-bold leading-tight text-[#1B2620] sm:text-[18px]"}>Phòng 3D kho vật tư</h2>
            <p className={ngang ? "hidden" : "truncate text-[12.5px] text-[#5B6660] sm:whitespace-normal sm:text-[13px]"}>
              {data ? (
                <>
                  {data.ke.length} kệ · {tongTem.toLocaleString("vi-VN")} tem còn hàng
                </>
              ) : (
                "Đang tải…"
              )}
              <span className="hidden sm:inline"> · Tầng đếm từ dưới lên, ô đếm từ đầu kệ có số tầng đi vào</span>
            </p>
          </div>
        </div>
        {!diBo && (
        <form
          className={ngang ? "flex min-w-0 flex-1 items-center gap-2" : "order-last flex w-full items-center gap-2 sm:order-none sm:ml-auto sm:w-auto sm:min-w-[260px] sm:max-w-[420px] sm:flex-1"}
          onSubmit={(e) => {
            e.preventDefault();
            timKiem();
          }}
        >
          <div className="relative flex-1">
            <IconSearch size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7A867F]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value.toUpperCase())}
              placeholder="Nhập mã SAP để tìm"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              className={`w-full rounded-xl border border-[#D5DED8] bg-white pl-9 pr-9 font-mono outline-none focus:border-[#0E7A43] focus:ring-2 focus:ring-[#0E7A43]/20 ${ngang ? "h-9 text-[16px]" : "h-11 text-[16px] sm:h-10 sm:text-[15px]"}`}
            />
            {q && (
              <button type="button" onClick={boTim} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#7A867F] hover:bg-[#EEF2EF]" aria-label="Xoá tìm">
                <IconX size={16} />
              </button>
            )}
          </div>
          <button type="submit" disabled={dangTim} className={`shrink-0 rounded-xl bg-[#0E7A43] px-4 text-[15px] font-bold text-white hover:bg-[#0B6437] disabled:opacity-60 ${ngang ? "h-9" : "h-11 sm:h-10"}`}>
            {dangTim ? "Đang tìm…" : "Tìm"}
          </button>
        </form>
        )}
        {!diBo && (
        <button
          type="button"
          onClick={() => setLan((x) => x + 1)}
          className={`flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#D5DED8] bg-white text-[14px] font-semibold text-[#3E4943] hover:bg-[#F4F6F5] ${ngang ? "h-9 w-9" : "h-10 w-10 sm:w-auto sm:px-3"}`}
          title="Tải lại số liệu"
          aria-label="Tải lại số liệu"
        >
          <IconRefresh size={17} /> <span className={ngang ? "hidden" : "hidden sm:inline"}>Tải lại</span>
        </button>
        )}
        <button
          type="button"
          onClick={() => setDiBo((v) => !v)}
          className={`${diBo ? "ml-auto " : ""}flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[14px] font-bold ${ngang ? "h-9" : "h-10 sm:px-3"} ${diBo ? "bg-[#1D4ED8] text-white" : "border border-[#BFD0F5] bg-[#EEF3FE] text-[#1D4ED8] hover:bg-[#E0E9FD]"}`}
          title="Điều khiển ông chú đi trong kho"
        >
          <IconWalk size={18} /> {diBo ? "Thôi đi bộ" : <><span className={ngang ? "" : "sm:hidden"}>Đi bộ</span><span className={ngang ? "hidden" : "hidden sm:inline"}>Di chuyển</span></>}
        </button>
        {data?.suaDuoc && !xem && !sua && !diBo && (
          <button
            type="button"
            onClick={() => {
              setLinkMo((v) => !v);
              setLinkBao(null);
              if (link === undefined) link3D("xem").then(setLink).catch((e) => setLinkBao(e instanceof Error ? e.message : "Không tải được link"));
            }}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[#D5DED8] bg-white px-2.5 text-[14px] font-semibold text-[#3E4943] hover:bg-[#F4F6F5] sm:px-3"
            title="Link xem Phòng 3D không cần đăng nhập"
            aria-label="Link xem"
          >
            <IconLink size={17} /> <span className="hidden sm:inline">Link xem</span>
          </button>
        )}
        {data?.suaDuoc && !xem && !sua && !suaDo && !diBo && (
          <button
            type="button"
            onClick={() => setSuaDo(true)}
            className="hidden h-10 items-center gap-1.5 rounded-xl border border-[#C7B8F5] bg-[#F5F3FF] px-3 text-[14px] font-semibold text-[#6D28D9] hover:bg-[#EDE9FE] sm:flex"
            title="Tự đặt bàn ghế, người, cửa, vách, kệ, đồ vật vào phòng"
          >
            <IconSofa size={17} /> Thêm đồ vật
          </button>
        )}
        {data?.suaDuoc && !xem && !sua && !suaDo && !diBo && (
          <button type="button" onClick={() => setSua(true)} className="hidden h-10 rounded-xl border border-[#F5C78A] bg-[#FFF7EC] px-3 sm:block text-[14px] font-semibold text-[#B45309] hover:bg-[#FDEFD9]">
            Sửa sơ đồ
          </button>
        )}
      </div>

      {linkMo && !xem && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#C9D6F2] bg-[#F3F7FE] px-3 py-2 text-[14px] text-[#1E3A8A]">
          <b>Link xem Phòng 3D (không cần đăng nhập):</b>
          {link === undefined && !linkBao && <span>Đang tải…</span>}
          {link === null && <span>Chưa có link. Bấm Tạo link để có link gửi cho người khác.</span>}
          {link && (
            <>
              <input
                readOnly
                value={`${typeof window !== "undefined" ? window.location.origin : ""}/phong-3d?k=${link.ma}`}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Link xem Phòng 3D"
                className="min-w-[260px] flex-1 rounded-lg border border-[#C9D6F2] bg-white px-2 py-1.5 font-mono text-[13px]"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard
                    ?.writeText(`${window.location.origin}/phong-3d?k=${link.ma}`)
                    .then(() => setLinkBao("Đã chép link"))
                    .catch(() => setLinkBao("Chưa chép được, bôi đen ô link rồi Ctrl+C"));
                }}
                className="flex items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 py-1.5 font-bold text-white"
              >
                <IconCopy size={16} /> Chép link
              </button>
            </>
          )}
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (link && !confirm("Tạo link mới? Link cũ sẽ không mở được nữa.")) return;
                link3D("tao")
                  .then((l) => {
                    setLink(l);
                    setLinkBao("Đã tạo link mới");
                  })
                  .catch((e) => setLinkBao(e instanceof Error ? e.message : "Chưa tạo được"));
              }}
              className="rounded-lg border border-[#C9D6F2] bg-white px-3 py-1.5 font-semibold"
            >
              {link ? "Đổi link mới" : "Tạo link"}
            </button>
            {link && (
              <button
                type="button"
                onClick={() => {
                  if (!confirm("Tắt link xem? Ai đang giữ link sẽ không mở được nữa.")) return;
                  link3D("tat")
                    .then((l) => {
                      setLink(l);
                      setLinkBao("Đã tắt link");
                    })
                    .catch((e) => setLinkBao(e instanceof Error ? e.message : "Chưa tắt được"));
                }}
                className="rounded-lg border border-[#F3B4B4] bg-white px-3 py-1.5 font-semibold text-[#B42318]"
              >
                Tắt link
              </button>
            )}
          </div>
          <span className="w-full text-[12.5px] text-[#4B5F8C]">
            Người có link xem được sơ đồ kệ, tìm mã SAP và xem hàng trong từng ô; không sửa được gì.{link?.by ? ` Tạo bởi ${link.by}.` : ""}
            {linkBao ? ` ${linkBao}.` : ""}
          </span>
        </div>
      )}
      {sua && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#F5C78A] bg-[#FFF7EC] px-3 py-2 text-[14px] text-[#92400E]">
          <b>Sửa sơ đồ:</b> kéo kệ trên sàn để đặt đúng chỗ thật, chọn kệ rồi bấm Xoay. Mặt có số ô là mặt trước kệ. Tường phòng tự giãn theo kệ khi tải lại.
          <span className="font-semibold">{keChon ? `Đang chọn: ${data?.ke.find((k) => k.key === keChon)?.ten || ""}` : "Chưa chọn kệ"}</span>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={xoay} disabled={!keChon} className="flex items-center gap-1 rounded-lg border border-[#E0B57A] bg-white px-3 py-1.5 font-semibold disabled:opacity-50">
              <IconRotateClockwise2 size={16} /> Xoay 90°
            </button>
            <button type="button" onClick={() => keChon && datAn([keChon], true)} disabled={!keChon} className="flex items-center gap-1 rounded-lg border border-[#E0B57A] bg-white px-3 py-1.5 font-semibold disabled:opacity-50">
              <IconEyeOff size={16} /> Ẩn kệ này
            </button>
            {data && data.ke.some((k) => laLV(k.ten) && !keAn.includes(k.key)) && (
              <button
                type="button"
                onClick={() => data && datAn(data.ke.filter((k) => laLV(k.ten)).map((k) => k.key), true)}
                className="flex items-center gap-1 rounded-lg border border-[#E0B57A] bg-white px-3 py-1.5 font-semibold"
                title="K16 trở đi, Kệ Tam Luật, Dệt Cuộn…"
              >
                <IconEyeOff size={16} /> Ẩn nhóm Kệ khác
              </button>
            )}
            <button type="button" onClick={tuXepLai} className="rounded-lg border border-[#E0B57A] bg-white px-3 py-1.5 font-semibold">
              Tự xếp lại
            </button>
            <button type="button" onClick={huySua} className="flex items-center gap-1 rounded-lg border border-[#E0B57A] bg-white px-3 py-1.5 font-semibold">
              <IconArrowBackUp size={16} /> Thoát
            </button>
            <button type="button" onClick={luuSoDo} disabled={!doi} className="flex items-center gap-1 rounded-lg bg-[#0E7A43] px-3 py-1.5 font-bold text-white disabled:opacity-50">
              <IconDeviceFloppy size={16} /> Lưu sơ đồ
            </button>
          </div>
          {keAn.length > 0 && (
            <div className="flex w-full flex-wrap items-center gap-1.5 text-[13px]">
              <span className="font-semibold">Đang ẩn {keAn.length} kệ (bấm để hiện lại):</span>
              {keAn
                .map((k) => data?.ke.find((x) => x.key === k))
                .filter((k): k is Ke3D => !!k)
                .sort((a, b) => a.ten.localeCompare(b.ten, "vi", { numeric: true }))
                .map((k) => (
                  <button key={k.key} type="button" onClick={() => datAn([k.key], false)} className="flex items-center gap-1 rounded-full border border-[#E0B57A] bg-white px-2 py-0.5 font-semibold hover:bg-[#FFEFD8]">
                    <IconEye size={13} /> {k.ten}
                  </button>
                ))}
              <button type="button" onClick={() => datAn(keAn, false)} className="font-semibold underline">
                Hiện tất cả
              </button>
            </div>
          )}
          {luu && <span className="w-full text-[13px]">{luu}</span>}
        </div>
      )}
      {!sua && luu && <div className="text-[13px] text-[#0E7A43]">{luu}</div>}
      {loi && <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-[14px] text-[#991B1B]">{loi}</div>}

      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-[#DCE4DE] bg-[#CFE8F7]">
        <div ref={hostRef} className="absolute inset-0" />
        {!data && !loi && <div className="absolute inset-0 flex items-center justify-center text-[15px] text-[#5B6660]">Đang dựng phòng kho…</div>}
        {/* Đi bộ tới gần kệ: nút lơ lửng trước mặt ông chú */}
        <button
          ref={nutKeRef}
          type="button"
          onClick={() => {
            const ke = data?.ke.find((k) => k.key === keGan);
            if (ke) setChiTiet(ke);
          }}
          className="absolute z-20 flex -translate-x-1/2 -translate-y-full items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0E7A43] px-3.5 py-2 text-[14px] font-bold text-white shadow-lg ring-2 ring-white hover:bg-[#0B6638]"
          style={{ display: diBo && keGan ? "flex" : "none" }}
        >
          <IconEye size={17} /> Xem chi tiết {data?.ke.find((k) => k.key === keGan)?.ten || ""}
        </button>
        {chiTiet && (
          // Bảng chi tiết kệ (20/11/2026): giữa màn hình, to rõ; mỗi tầng 1 màu, các ô xếp cột cạnh nhau, có ô lọc mã.
          <div className="pointer-events-none absolute inset-y-3 right-3 z-30 flex w-[min(470px,calc(100%-24px))]">
            <div
              role="dialog"
              aria-label={`Chi tiết kệ ${chiTiet.ten}`}
              className="pointer-events-auto flex max-h-full w-full flex-col self-start overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10"
            >
              <div className="relative px-4 py-3.5 text-white" style={{ background: `linear-gradient(120deg, ${NHOM[nhomKe(chiTiet.ten)].mau}, #0F1F17)` }}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pr-10">
                  <div className="text-[26px] font-black leading-none tracking-tight">Kệ {chiTiet.ten}</div>
                  <span className="rounded-full bg-white/20 px-3 py-1 text-[14px] font-bold ring-1 ring-white/40">{NHOM[nhomKe(chiTiet.ten)].ten}</span>
                  <div className="flex w-full flex-wrap gap-1.5 text-[13px] font-semibold">
                    <span className="rounded-lg bg-white/15 px-2.5 py-1">{chiTiet.tang} tầng</span>
                    <span className="rounded-lg bg-white/15 px-2.5 py-1">{chiTiet.o} ô mỗi tầng</span>
                    {bangCT && <span className="rounded-lg bg-white px-2.5 py-1 text-[#0F1F17]">{bangCT.soMa.toLocaleString("vi-VN")} mã</span>}
                    {bangCT && <span className="rounded-lg bg-white/15 px-2.5 py-1">{bangCT.soTem.toLocaleString("vi-VN")} tem</span>}
                  </div>
                </div>
                <div className="mt-1.5 text-[12px] text-white/80">Tầng đếm từ dưới lên · ô đếm từ đầu kệ có số tầng đi vào · Esc để đóng</div>
                <button type="button" onClick={() => setChiTiet(null)} className="absolute right-3 top-3 rounded-xl bg-white/15 p-2 hover:bg-white/30" aria-label="Đóng">
                  <IconX size={22} />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E3EAE5] bg-[#F7FAF8] px-3 py-2.5">
                <div className="relative w-full">
                  <input
                    value={ctLoc}
                    onChange={(e) => setCtLoc(e.target.value)}
                    placeholder="Lọc mã trong kệ…"
                    className="w-full rounded-xl border border-[#C9D6CF] bg-white px-3 py-2 font-mono text-[15px] outline-none focus:border-[#0E7A43]"
                  />
                </div>
                {bangCT &&
                  [...bangCT.tang].reverse().map((tg) => (
                    <a
                      key={tg.tang}
                      href={`#ct-tang-${tg.tang}`}
                      onClick={(e) => {
                        e.preventDefault();
                        document.getElementById(`ct-tang-${tg.tang}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                      className="flex-1 rounded-lg px-2 py-1.5 text-center text-[13.5px] font-bold text-white shadow-sm"
                      style={{ background: MAU_TANG[(tg.tang - 1) % MAU_TANG.length] }}
                    >
                      T{tg.tang} · {tg.o.reduce((s2, x) => s2 + x.ds.length, 0)}
                    </a>
                  ))}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                {!bangCT && <div className="py-10 text-center text-[16px] text-[#5B6660]">Đang tải…</div>}
                {bangCT &&
                  [...bangCT.tang].reverse().map((tg) => {
                    const mau = MAU_TANG[(tg.tang - 1) % MAU_TANG.length];
                    const n = tg.o.reduce((s2, x) => s2 + x.ds.length, 0);
                    return (
                      <section key={tg.tang} id={`ct-tang-${tg.tang}`} className="mb-3 scroll-mt-2 overflow-hidden rounded-2xl border-2" style={{ borderColor: mau + "55" }}>
                        <div className="sticky top-0 z-[1] flex items-center justify-between px-3.5 py-2 text-white" style={{ background: mau }}>
                          <b className="text-[18px]">Tầng {tg.tang}</b>
                          <span className="rounded-full bg-white/25 px-3 py-0.5 text-[14px] font-bold">{n ? `${n} mã` : "trống"}</span>
                        </div>
                        <div className="grid gap-px" style={{ background: mau + "33" }}>
                          {tg.o.map((oo) => {
                            const ds = oo.ds.filter(locMa);
                            return (
                              <div key={oo.o} className="bg-white">
                                <div className="flex items-center justify-between px-3 py-2 text-[14px] font-bold" style={{ background: mau + "14", color: mau }}>
                                  <span className="text-[16px]">Ô {oo.o}</span>
                                  <span>{oo.ds.length ? `${ds.length !== oo.ds.length ? `${ds.length}/` : ""}${oo.ds.length} mã` : "trống"}</span>
                                </div>
                                <div className="px-3 pb-2">
                                  {ds.map((x) => (
                                    <DongMaCT key={x.ma} x={x} />
                                  ))}
                                  {!oo.ds.length && <div className="py-3 text-center text-[13px] text-[#9AA59F]">Chưa có mã</div>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                {bangCT && bangCT.khac.length > 0 && (
                  <section className="mb-2 overflow-hidden rounded-2xl border-2 border-[#F3D9B0]">
                    <div className="bg-[#F59E0B] px-4 py-2.5 text-[18px] font-bold text-white">Chưa ghi tầng / ô ({bangCT.khac.length} mã)</div>
                    <div className="px-3 py-2">
                      {bangCT.khac.filter(locMa).map((x) => (
                        <DongMaCT key={x.ma} x={x} />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </div>
        )}
        {hover && (
          <div className="pointer-events-none absolute z-10 max-w-[420px] rounded-lg bg-[#0F1F17]/90 px-2.5 py-1.5 text-[13px] font-semibold text-white" style={{ left: hover.x + 14, top: hover.y + 12 }}>
            {hover.text}
          </div>
        )}

        {/* Phóng to / thu nhỏ / toàn cảnh / toàn màn hình — luôn hiện */}
        {data && (
          <div className={`absolute z-10 flex flex-col ${ngang ? "left-2 top-2 gap-1" : "left-2 top-2 gap-1 sm:left-3 sm:top-3 sm:gap-1.5"}`}>
            {!(ngang && diBo) && (
              <NutGiu ten="Phóng to (cuộn chuột lên)" onLap={() => st.current.api?.di("gan")} nho={ngang}>
                <IconZoomIn size={20} />
              </NutGiu>
            )}
            {!(ngang && diBo) && (
              <NutGiu ten="Thu nhỏ (cuộn chuột xuống)" onLap={() => st.current.api?.di("xa")} nho={ngang}>
                <IconZoomOut size={20} />
              </NutGiu>
            )}
            <NutGiu ten={diBo ? "Về sau lưng ông chú" : "Về góc nhìn toàn cảnh"} onLap={() => st.current.api?.di("goc")} lap={false} nho={ngang}>
              <IconHome size={19} />
            </NutGiu>
            <NutGiu ten={toanMan || phuMan ? "Thoát toàn màn hình" : "Toàn màn hình"} onLap={doiToanMan} lap={false} nho={ngang}>
              {toanMan || phuMan ? <IconMinimize size={19} /> : <IconMaximize size={19} />}
            </NutGiu>
          </div>
        )}

        {suaDo && data && (
          <div className="absolute left-16 top-3 z-20 flex max-h-[calc(100%-24px)] w-[300px] flex-col overflow-hidden rounded-2xl border border-[#D8CCF7] bg-white shadow-lg">
            <div className="flex items-center gap-2 border-b border-[#EEE9FB] px-3 py-2.5">
              <IconSofa size={18} className="text-[#6D28D9]" />
              <b className="flex-1 text-[15px] text-[#3B1D8F]">Thêm đồ vật</b>
              <button type="button" onClick={thoatDo} className="rounded-lg p-1 text-[#5B6660] hover:bg-[#F1EEFB]" aria-label="Thoát thêm đồ vật">
                <IconX size={16} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2 text-[13px]">
              <p className="mb-2 text-[12.5px] leading-snug text-[#5B6660]">
                {loaiThem ? (
                  <>
                    {monDo(loaiThem)?.ve ? (
                      <>
                        <b>Đang vẽ {monDo(loaiThem)?.ten.replace(" (vẽ)", "").toLowerCase()}</b>: bấm giữ chuột trên sàn rồi kéo, thả chuột là xong 1 vạch; vẽ tiếp được nhiều vạch. Đầu vạch tự nối vào vạch cũ, gần thẳng / chéo 45° thì tự thẳng. Muốn xoay góc nhìn thì bấm Xong trước.{" "}
                      </>
                    ) : (
                      <>
                        Bấm lên sàn chỗ muốn đặt <b>{monDo(loaiThem)?.ten}</b>.{" "}
                      </>
                    )}
                    <button type="button" className="font-semibold text-[#6D28D9] underline" onClick={() => setLoaiThem(null)}>
                      {monDo(loaiThem)?.ve ? "Xong" : "Thôi"}
                    </button>
                  </>
                ) : (
                  "Chọn 1 món rồi bấm lên sàn để đặt. Bấm vào món đã đặt để chọn, kéo để dời chỗ. Bấm giữ vào tường rồi kéo để dời tường."
                )}
              </p>
              {[...new Set(DS_DO.map((m) => m.nhom))].map((nh) => (
                <div key={nh} className="mb-2">
                  <div className="mb-1 text-[11.5px] font-bold uppercase tracking-wide text-[#7A867F]">{nh}</div>
                  <div className="grid grid-cols-2 gap-1">
                    {DS_DO.filter((m) => m.nhom === nh).map((m) => (
                      <button
                        key={m.loai}
                        type="button"
                        onClick={() => setLoaiThem((v) => (v === m.loai ? null : m.loai))}
                        className={`rounded-lg border px-2 py-1.5 text-left font-semibold ${loaiThem === m.loai ? "border-[#6D28D9] bg-[#6D28D9] text-white" : "border-[#E5E0F5] bg-white text-[#2E2650] hover:bg-[#F5F3FF]"}`}
                      >
                        {m.ten}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {monChon && (
                <div className="mt-2 rounded-xl border border-[#BFD0F5] bg-[#F3F7FE] p-2.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <b className="text-[14px] text-[#1E3A8A]">Đang chọn: {loaiMonChon?.ten || monChon.loai}</b>
                    <button type="button" onClick={() => setChonDo(null)} className="rounded p-0.5 text-[#5B6660] hover:bg-white" aria-label="Bỏ chọn">
                      <IconX size={14} />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => suaMon((d) => ({ ...d, r: Math.round((d.r + Math.PI / 12) * 10000) / 10000 }))} className="flex items-center gap-1 rounded-lg border border-[#C9D6F2] bg-white px-2 py-1 font-semibold text-[#1D4ED8]">
                      <IconRotate size={15} /> Xoay trái
                    </button>
                    <button type="button" onClick={() => suaMon((d) => ({ ...d, r: Math.round((d.r - Math.PI / 12) * 10000) / 10000 }))} className="flex items-center gap-1 rounded-lg border border-[#C9D6F2] bg-white px-2 py-1 font-semibold text-[#1D4ED8]">
                      <IconRotateClockwise size={15} /> Xoay phải
                    </button>
                    <button type="button" onClick={() => suaMon((d) => ({ ...d, r: Math.round((d.r + Math.PI / 2) * 10000) / 10000 }))} className="flex items-center gap-1 rounded-lg border border-[#C9D6F2] bg-white px-2 py-1 font-semibold text-[#1D4ED8]">
                      <IconRotateClockwise2 size={15} /> Quay 90°
                    </button>
                  </div>
                  {loaiMonChon?.dai && (
                    <div className="mt-2 flex items-center gap-1.5">
                      <span className="text-[#3E4943]">Dài</span>
                      <button
                        type="button"
                        onClick={() => suaMon((d) => ({ ...d, dai: Math.max(loaiMonChon.dai!.min, Math.round(((d.dai ?? loaiMonChon.dai!.mac) - loaiMonChon.dai!.buoc) * 100) / 100) }))}
                        className="h-7 w-7 rounded-lg border border-[#C9D6F2] bg-white font-bold text-[#1D4ED8]"
                        aria-label="Ngắn lại"
                      >
                        −
                      </button>
                      <b className="min-w-[56px] text-center">{(monChon.dai ?? loaiMonChon.dai.mac).toLocaleString("vi-VN")} m</b>
                      <button
                        type="button"
                        onClick={() => suaMon((d) => ({ ...d, dai: Math.min(loaiMonChon.dai!.max, Math.round(((d.dai ?? loaiMonChon.dai!.mac) + loaiMonChon.dai!.buoc) * 100) / 100) }))}
                        className="h-7 w-7 rounded-lg border border-[#C9D6F2] bg-white font-bold text-[#1D4ED8]"
                        aria-label="Dài ra"
                      >
                        +
                      </button>
                    </div>
                  )}
                  {loaiMonChon?.sau && (
                    <div className="mt-2 flex items-center gap-1.5">
                      <span className="text-[#3E4943]">Sâu</span>
                      <button
                        type="button"
                        onClick={() => suaMon((d) => ({ ...d, sau: Math.max(loaiMonChon.sau!.min, Math.round(((d.sau ?? loaiMonChon.sau!.mac) - loaiMonChon.sau!.buoc) * 100) / 100) }))}
                        className="h-7 w-7 rounded-lg border border-[#C9D6F2] bg-white font-bold text-[#1D4ED8]"
                        aria-label="Nông lại"
                      >
                        −
                      </button>
                      <b className="min-w-[56px] text-center">{(monChon.sau ?? loaiMonChon.sau.mac).toLocaleString("vi-VN")} m</b>
                      <button
                        type="button"
                        onClick={() => suaMon((d) => ({ ...d, sau: Math.min(loaiMonChon.sau!.max, Math.round(((d.sau ?? loaiMonChon.sau!.mac) + loaiMonChon.sau!.buoc) * 100) / 100) }))}
                        className="h-7 w-7 rounded-lg border border-[#C9D6F2] bg-white font-bold text-[#1D4ED8]"
                        aria-label="Sâu thêm"
                      >
                        +
                      </button>
                    </div>
                  )}
                  {laPhong(monChon.loai) && (
                    <div className="mt-2 flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#3E4943]">Vách</span>
                        {(
                          [
                            ["phong", "Tường trắng"],
                            ["phongLong", "Lồng thép đen"],
                          ] as const
                        ).map(([l, t]) => (
                          <button
                            key={l}
                            type="button"
                            onClick={() => suaMon((d) => ({ ...d, loai: l }))}
                            className={`flex-1 rounded-lg border px-2 py-1 font-semibold ${monChon.loai === l ? "border-[#1D4ED8] bg-[#1D4ED8] text-white" : "border-[#C9D6F2] bg-white text-[#1D4ED8]"}`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[#3E4943]">Cửa</span>
                        {(
                          [
                            [1, "Trước"],
                            [0, "Sau"],
                            [2, "Trái"],
                            [3, "Phải"],
                            [-1, "Không"],
                          ] as const
                        ).map(([t, ten]) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => suaMon((d) => ({ ...d, cuaT: t, cuaS: 0 }))}
                            className={`rounded-lg border px-2 py-1 font-semibold ${(monChon.cuaT ?? 1) === t ? "border-[#1D4ED8] bg-[#1D4ED8] text-white" : "border-[#C9D6F2] bg-white text-[#1D4ED8]"}`}
                          >
                            {ten}
                          </button>
                        ))}
                      </div>
                      {cuaPhong(monChon) && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[#3E4943]">Dời cửa</span>
                          {[-0.5, 0.5].map((b) => (
                            <button
                              key={b}
                              type="button"
                              onClick={() =>
                                suaMon((d) => {
                                  const cp = cuaPhong(d);
                                  if (!cp) return d;
                                  const moi = cuaPhong({ ...d, cuaS: Math.round((cp.s + b) * 100) / 100 });
                                  return { ...d, cuaT: cp.t, cuaS: moi ? moi.s : cp.s };
                                })
                              }
                              className="h-7 w-8 rounded-lg border border-[#C9D6F2] bg-white font-bold text-[#1D4ED8]"
                              aria-label={b < 0 ? "Dời cửa một phía" : "Dời cửa phía kia"}
                            >
                              {b < 0 ? "◀" : "▶"}
                            </button>
                          ))}
                          <b className="min-w-[72px] text-center">{cuaPhong(monChon)!.s ? `${Math.abs(cuaPhong(monChon)!.s).toLocaleString("vi-VN")} m` : "giữa vách"}</b>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setDoVat((ds) => [...ds, ...doMauPhong(monChon)]);
                          setDoiDo(true);
                        }}
                        className="rounded-lg border border-[#C9D6F2] bg-white px-2 py-1 font-semibold text-[#1D4ED8]"
                      >
                        Bày đồ mẫu: pallet thùng + bàn giày
                      </button>
                    </div>
                  )}
                  {laPhong(monChon.loai) && (
                    <p className="mt-1.5 text-[11.5px] leading-snug text-[#5B6660]">
                      Kéo phòng thì đồ bên trong đi theo. Dời cửa: bấm giữ ngay khe cửa trên hình rồi kéo dọc vách (kéo gần vách khác thì cửa nhảy sang vách đó), hoặc dùng nút ở trên. Gắn thêm cửa / cửa sổ / biển tên lên tường phòng được. Muốn đi bộ từ kho sang phòng: đặt phòng sát tường kho rồi gắn cửa lên tường kho chỗ giáp phòng.
                    </p>
                  )}
                  {monChon.loai === "bangSoDo" && (
                    <>
                      <textarea
                        value={monChon.chu ?? CHU_BANG_SO_DO}
                        maxLength={600}
                        rows={7}
                        onChange={(e) => {
                          const v = e.target.value;
                          suaMon((d) => ({ ...d, chu: v }));
                        }}
                        className="mt-2 w-full rounded-lg border border-[#C9D6F2] bg-white px-2 py-1.5 font-mono text-[12.5px] leading-snug outline-none focus:border-[#1D4ED8]"
                      />
                      <p className="mt-1 text-[11.5px] leading-snug text-[#5B6660]">
                        Dòng 1: tiêu đề. Dòng có dấu <b>|</b> là &quot;kệ | nhóm&quot;, VD <span className="font-mono">K1 – K4 | PU</span> (chữ PU, DA, MESH, ĐẾ tự tô màu nhóm). Dòng khác: ghi chú nhỏ.
                      </p>
                    </>
                  )}
                  {monChon.loai === "bienTen" && (
                    <>
                      <textarea
                        value={monChon.chu ?? ""}
                        maxLength={120}
                        rows={2}
                        onChange={(e) => {
                          const v = e.target.value;
                          suaMon((d) => ({ ...d, chu: v }));
                        }}
                        placeholder="Tên phòng"
                        className="mt-2 w-full rounded-lg border border-[#C9D6F2] bg-white px-2 py-1.5 text-[14px] leading-snug outline-none focus:border-[#1D4ED8]"
                      />
                      <p className="mt-1 text-[11.5px] leading-snug text-[#5B6660]">Dòng 1: tên phòng (chữ to). Dòng 2 (nếu muốn): chữ nhỏ bên dưới.</p>
                    </>
                  )}
                  {KE_CO_CHU.includes(monChon.loai) && (
                    <div className="mt-2 flex flex-col gap-1.5">
                      <input
                        value={monChon.chu ?? ""}
                        maxLength={40}
                        onChange={(e) => {
                          const v = e.target.value;
                          suaMon((d) => ({ ...d, chu: v }));
                        }}
                        placeholder="Chữ trên kệ, VD: Kệ phụ liệu"
                        className="w-full rounded-lg border border-[#C9D6F2] bg-white px-2 py-1.5 text-[14px] outline-none focus:border-[#1D4ED8]"
                      />
                      <div className="flex gap-1.5">
                        {!monChon.chu && (
                          <button type="button" onClick={() => suaMon((d) => ({ ...d, chu: "Kệ phụ liệu" }))} className="flex-1 rounded-lg border border-[#C9D6F2] bg-white px-2 py-1 font-semibold text-[#1D4ED8]">
                            Ghi &quot;Kệ phụ liệu&quot;
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const chu = monChon.chu ?? "";
                            setDoVat((ds) => ds.map((d) => (d.loai === monChon.loai ? { ...d, chu } : d)));
                            setDoiDo(true);
                          }}
                          className="flex-1 rounded-lg border border-[#C9D6F2] bg-white px-2 py-1 font-semibold text-[#1D4ED8]"
                          title="Ghi cùng chữ này cho mọi kệ cùng loại trong phòng"
                        >
                          Ghi cho mọi {loaiMonChon?.ten.toLowerCase() || "kệ cùng loại"} ({doVat.filter((d) => d.loai === monChon.loai).length})
                        </button>
                      </div>
                      <p className="text-[11.5px] leading-snug text-[#5B6660]">Chữ hiện trên biển xanh trên nóc kệ (2 mặt). Để trống = không có biển.</p>
                    </div>
                  )}
                  {(monChon.loai === "bang" || monChon.loai === "tenKhuVuc") && (
                    <input
                      value={monChon.chu ?? ""}
                      maxLength={60}
                      onChange={(e) => {
                        const v = e.target.value;
                        suaMon((d) => ({ ...d, chu: v }));
                      }}
                      placeholder={monChon.loai === "tenKhuVuc" ? "Tên khu vực" : "Chữ trên bảng"}
                      className="mt-2 w-full rounded-lg border border-[#C9D6F2] bg-white px-2 py-1.5 text-[14px] outline-none focus:border-[#1D4ED8]"
                    />
                  )}
                  <div className="mt-2 flex gap-1.5">
                    <button type="button" onClick={nhanBan} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#C9D6F2] bg-white px-2 py-1 font-semibold text-[#1D4ED8]">
                      <IconCopyPlus size={15} /> Nhân bản
                    </button>
                    <button type="button" onClick={xoaMon} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#F3B4B4] bg-white px-2 py-1 font-semibold text-[#B42318]">
                      <IconTrash size={15} /> Xoá
                    </button>
                  </div>
                </div>
              )}
              <div className="mb-2 mt-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11.5px] font-bold uppercase tracking-wide text-[#7A867F]">Tường phòng</span>
                  {([...CANH_KHO, ...CANH_LV, "cua"] as CanhTuong[]).some((c) => tv(tuong, c) !== 0) || (tuong.cuaRong && tuong.cuaRong !== RONG_CUA) ? (
                    <button
                      type="button"
                      onClick={() => {
                        setTuong((t) => ({ ...TUONG0, coLV: t.coLV, cuaLV: t.cuaLV, keSan: t.keSan, vpSan: t.vpSan, lvSan: t.lvSan, vachSan: t.vachSan }));
                        setDoiDo(true);
                      }}
                      className="text-[12px] font-semibold text-[#6D28D9] underline"
                    >
                      Về như cũ
                    </button>
                  ) : null}
                </div>
                <p className="mb-1.5 text-[12px] leading-snug text-[#5B6660]">Bấm giữ vào tường rồi kéo ra / vào, hoặc dùng nút − / + (mỗi lần 0,5 m). Kéo cửa &quot;Lối vào&quot; để dời cửa. Kéo nền phòng làm việc để dời cả phòng.</p>
                {[...CANH_KHO, ...(tuong.coLV !== false ? CANH_LV : [])].map((c, i) => (
                  <div key={c}>
                    {i === 0 && <div className="mb-1 text-[12px] font-semibold text-[#3E4943]">Kho</div>}
                    {c === "lvTrai" && (
                      <>
                        <div className="mb-1 mt-2 text-[12px] font-semibold text-[#3E4943]">Cửa chính (Lối vào) — kéo cửa hoặc dùng nút</div>
                        <div className="mb-1 flex items-center gap-1.5">
                          <span className="min-w-0 flex-1 truncate text-[#3E4943]">Dời</span>
                          <button type="button" onClick={() => doiTuong("cua", -0.5)} className="h-7 rounded-lg border border-[#E5E0F5] bg-white px-2 font-bold text-[#6D28D9]" aria-label="Dời cửa chính sang trái">
                            ◀
                          </button>
                          <b className={`min-w-[58px] text-center ${tuong.cuaX ? "text-[#6D28D9]" : "text-[#7A867F]"}`}>{tuong.cuaX ? soM(tuong.cuaX) : "gốc"}</b>
                          <button type="button" onClick={() => doiTuong("cua", 0.5)} className="h-7 rounded-lg border border-[#E5E0F5] bg-white px-2 font-bold text-[#6D28D9]" aria-label="Dời cửa chính sang phải">
                            ▶
                          </button>
                        </div>
                        <div className="mb-1 flex items-center gap-1.5">
                          <span className="min-w-0 flex-1 truncate text-[#3E4943]">Rộng</span>
                          <button type="button" onClick={() => doiRongCua(-0.1)} className="h-7 w-7 rounded-lg border border-[#E5E0F5] bg-white font-bold text-[#6D28D9]" aria-label="Cửa chính hẹp lại">
                            −
                          </button>
                          <b className="min-w-[58px] text-center text-[#3E4943]">{(tuong.cuaRong || RONG_CUA).toLocaleString("vi-VN")} m</b>
                          <button type="button" onClick={() => doiRongCua(0.1)} className="h-7 w-7 rounded-lg border border-[#E5E0F5] bg-white font-bold text-[#6D28D9]" aria-label="Cửa chính rộng ra">
                            +
                          </button>
                        </div>
                        <div className="mb-1 mt-2 text-[12px] font-semibold text-[#3E4943]">Phòng làm việc phía trước</div>
                      </>
                    )}
                    <div className="mb-1 flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate text-[#3E4943]">{TEN_TUONG[c]}</span>
                      <button type="button" onClick={() => doiTuong(c, -0.5)} className="h-7 w-7 rounded-lg border border-[#E5E0F5] bg-white font-bold text-[#6D28D9]" aria-label={`${TEN_TUONG[c]} vào trong`}>
                        −
                      </button>
                      <b className={`min-w-[58px] text-center ${tv(tuong, c) ? "text-[#6D28D9]" : "text-[#7A867F]"}`}>{tv(tuong, c) ? soM(tv(tuong, c)) : "gốc"}</b>
                      <button type="button" onClick={() => doiTuong(c, 0.5)} className="h-7 w-7 rounded-lg border border-[#E5E0F5] bg-white font-bold text-[#6D28D9]" aria-label={`${TEN_TUONG[c]} ra ngoài`}>
                        +
                      </button>
                    </div>
                  </div>
                ))}
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-[#3E4943]">
                  <input
                    type="checkbox"
                    checked={tuong.coLV !== false}
                    onChange={(e) => {
                      const bat = e.target.checked;
                      setTuong((t) => ({ ...t, coLV: bat }));
                      setDoiDo(true);
                    }}
                  />
                  Có phòng làm việc phía trước kho
                </label>
                {tuong.coLV !== false && (
                  <label className="mt-1 flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-[#3E4943]">
                    <input
                      type="checkbox"
                      checked={tuong.cuaLV !== false}
                      onChange={(e) => {
                        const bat = e.target.checked;
                        setTuong((t) => ({ ...t, cuaLV: bat }));
                        setDoiDo(true);
                      }}
                    />
                    Có cửa kính từ kho sang phòng làm việc
                  </label>
                )}
                {lvRect && (
                  <div className="mt-1.5 rounded-lg bg-[#F5F3FF] px-2 py-1.5">
                    <div className="mb-1 text-[12px] leading-snug text-[#5B6660]">
                      <b>Dời cả phòng</b> (kèm đồ bên trong): bấm giữ vào nền phòng rồi kéo sang trái / phải, hoặc:
                    </div>
                    <div className="flex gap-1.5">
                      {[-2, -0.5, 0.5, 2].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => doiPhongLV(d, lvRect)}
                          className="flex-1 rounded-lg border border-[#E5E0F5] bg-white px-1 py-1 text-[12.5px] font-bold text-[#6D28D9]"
                          aria-label={`Dời phòng làm việc sang ${d < 0 ? "trái" : "phải"} ${Math.abs(d)} m`}
                        >
                          {d < 0 ? "◀" : ""} {Math.abs(d).toLocaleString("vi-VN")} m {d > 0 ? "▶" : ""}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="mt-2 text-[12px] text-[#7A867F]">{doVat.length} món đã đặt · phím Delete xoá món đang chọn</div>
            </div>
            <div className="flex items-center gap-2 border-t border-[#EEE9FB] px-3 py-2">
              {baoDo && <span className="min-w-0 flex-1 truncate text-[12.5px] text-[#0E7A43]">{baoDo}</span>}
              <div className="ml-auto flex gap-2">
                <button type="button" onClick={thoatDo} className="flex items-center gap-1 rounded-lg border border-[#D5DED8] bg-white px-3 py-1.5 text-[13px] font-semibold">
                  <IconArrowBackUp size={15} /> Thoát
                </button>
                <button type="button" onClick={luuDo} disabled={!doiDo} className="flex items-center gap-1 rounded-lg bg-[#0E7A43] px-3 py-1.5 text-[13px] font-bold text-white disabled:opacity-50">
                  <IconDeviceFloppy size={15} /> Lưu
                </button>
              </div>
            </div>
          </div>
        )}

        {diBo && data && (
          <BangDiBo
            nho={ngang}
            onCan={(x, y) => {
              st.current.can.x = x;
              st.current.can.y = y;
            }}
            trai={!!chiTiet || (!ngang && !!(tim || chon))}
            onDi={(k) => st.current.api?.di(k)}
            phim={st.current.phim}
            onVeBan={() => {
              setDiBo(false);
              st.current.api?.veBan();
            }}
            onDong={() => setDiBo(false)}
          />
        )}

        {/* Chú thích nhóm kệ: bấm để ẩn / hiện nhóm (đang đi bộ thì ẩn cho gọn) */}
        {/* Điện thoại: 1 hàng cuộn ngang sát đáy; đang mở bảng kết quả / ô (bảng trượt dưới đáy) thì ẩn cho khỏi che. */}
        <div
          className={`absolute z-10 ${diBo ? "hidden" : tim || chon ? (ngang ? "hidden" : "hidden sm:flex") : "flex"} items-center rounded-xl bg-white/90 text-[#3E4943] shadow-sm ${
            ngang
              ? "bottom-2 left-12 max-w-[calc(100%-56px)] flex-nowrap gap-1 overflow-x-auto whitespace-nowrap px-1.5 py-1 text-[12px]"
              : "bottom-2 left-2 right-2 flex-nowrap gap-1 overflow-x-auto whitespace-nowrap px-1.5 py-1.5 text-[12px] sm:bottom-3 sm:left-3 sm:right-auto sm:max-w-[calc(100%-24px)] sm:flex-wrap sm:gap-1.5 sm:whitespace-normal sm:px-2.5 sm:py-2 sm:text-[12.5px]"
          }`}
        >
          {DS_NHOM.map((nh) => {
            const tat = anNhom.includes(nh);
            return (
              <button
                key={nh}
                type="button"
                onClick={() => setAnNhom((ds) => (ds.includes(nh) ? ds.filter((x) => x !== nh) : [...ds, nh]))}
                className={`flex shrink-0 items-center gap-1 rounded-lg border px-1.5 py-1 font-semibold sm:gap-1.5 sm:px-2 ${tat ? "border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] line-through" : "border-transparent hover:bg-[#F1F5F9]"}`}
                title={tat ? "Bấm để hiện nhóm này" : "Bấm để ẩn nhóm này"}
              >
                <i className="inline-block h-3 w-3 rounded-sm" style={{ background: tat ? "#CBD5E1" : NHOM[nh].mau }} />
                {NHOM[nh].ten} <span className="font-normal text-[#64748B]">{NHOM[nh].ke}</span>
              </button>
            );
          })}
          <span className="flex shrink-0 items-center gap-1.5 px-1">
            <i className="inline-block h-3 w-3 rounded-sm bg-[#ef4444]" /> Mã đang tìm
          </span>
          <span className="hidden px-1 text-[#64748B] lg:inline">Kéo chuột: xoay · Cuộn: phóng to / thu nhỏ · Chuột phải: dời</span>
        </div>

        {(tim || chon) && (
          // Điện thoại: bảng trượt dưới đáy (chừa nửa trên thấy chỗ nháy đỏ). Máy tính (26/11/2026): bảng to bên phải (~1/3 màn hình),
          // đầu màu như Chi tiết kệ; xem ô thì cao hết khung, kết quả tìm thì cao vừa nội dung. Bảng Xoay dời sang trái cho khỏi che.
          <aside
            className={`absolute inset-x-2 bottom-2 z-10 flex max-h-[46%] flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10 sm:inset-x-auto sm:right-3 sm:top-3 sm:w-[420px] lg:w-[34%] lg:min-w-[440px] lg:max-w-[580px] ${
              chon ? "sm:bottom-3 sm:max-h-none" : "sm:bottom-auto sm:max-h-[calc(100%-24px)]"
            }`}
          >
            {chon ? (
              <>
                <div className="relative px-4 py-3.5 text-white" style={{ background: `linear-gradient(120deg, ${NHOM[nhomKe(chon.ke.ten)].mau}, #0F1F17)` }}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pr-10">
                    <div className="text-[24px] font-black leading-none tracking-tight">
                      {chon.tang == null || muc === "ke" ? `Kệ ${chon.ke.ten}` : muc === "tang" ? `${chon.ke.ten} · Tầng ${chon.tang}` : `${chon.ke.ten} · Tầng ${chon.tang} · Ô ${chon.o}`}
                    </div>
                    <div className="flex w-full flex-wrap gap-1.5 text-[13px] font-semibold">
                      <span className="rounded-lg bg-white/20 px-2.5 py-1 ring-1 ring-white/40">{NHOM[nhomKe(chon.ke.ten)].ten}</span>
                      {bangO && <span className="rounded-lg bg-white px-2.5 py-1 text-[#0F1F17]">{bangO.soMa.toLocaleString("vi-VN")} mã</span>}
                      {bangO && <span className="rounded-lg bg-white/15 px-2.5 py-1">{bangO.soTem.toLocaleString("vi-VN")} tem</span>}
                    </div>
                  </div>
                  <div className="mt-1.5 text-[12px] text-white/80">
                    {chon.tang == null ? "Kệ đồ lặt vặt — hàng cả kệ" : `Tầng ${chon.tang} đếm từ dưới lên · Ô ${chon.o} đếm từ đầu kệ đi vào`}
                  </div>
                  {chon.tang != null && (
                    <div className="mt-2 inline-flex rounded-xl bg-white/15 p-1 text-[14px] font-bold ring-1 ring-white/30" role="group" aria-label="Xem theo">
                      {(
                        [
                          ["o", `Ô ${chon.o}`],
                          ["tang", `Cả tầng ${chon.tang}`],
                          ["ke", `Cả kệ ${chon.ke.ten}`],
                        ] as const
                      ).map(([k, t]) => (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={muc === k}
                          onClick={() => setMuc(k)}
                          className={`rounded-lg px-3 py-1 ${muc === k ? "bg-white text-[#0F1F17]" : "text-white hover:bg-white/20"}`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                  <button type="button" onClick={() => setChon(null)} className="absolute right-3 top-3 rounded-xl bg-white/15 p-2 hover:bg-white/30" aria-label="Đóng">
                    <IconX size={22} />
                  </button>
                </div>
                <div className="border-b border-[#E3EAE5] bg-[#F7FAF8] px-3 py-2.5">
                  <input
                    value={oLoc}
                    onChange={(e) => setOLoc(e.target.value)}
                    placeholder="Lọc mã trong này…"
                    className="w-full rounded-xl border border-[#C9D6CF] bg-white px-3 py-2 font-mono text-[15px] outline-none focus:border-[#0E7A43]"
                  />
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                  {!bangO && <div className="py-10 text-center text-[16px] text-[#5B6660]">Đang tải…</div>}
                  {bangO && !bangO.tang.length && !bangO.khac.length && (
                    <div className="py-10 text-center text-[16px] text-[#5B6660]">{chon.tang == null ? "Kệ này đang trống." : muc === "o" ? "Ô này đang trống." : "Đang trống."}</div>
                  )}
                  {bangO &&
                    bangO.tang.map((tg) => {
                      const mau = MAU_TANG[(tg.tang - 1) % MAU_TANG.length];
                      const n = tg.o.reduce((s2, x) => s2 + x.ds.length, 0);
                      return (
                        <section key={tg.tang} className="mb-3 overflow-hidden rounded-2xl border-2" style={{ borderColor: mau + "55" }}>
                          <div className="sticky top-0 z-[1] flex items-center justify-between px-3.5 py-2 text-white" style={{ background: mau }}>
                            <b className="text-[18px]">Tầng {tg.tang}</b>
                            <span className="rounded-full bg-white/25 px-3 py-0.5 text-[14px] font-bold">{n ? `${n} mã` : "trống"}</span>
                          </div>
                          <div className="grid gap-px" style={{ background: mau + "33" }}>
                            {tg.o.map((oo) => {
                              const ds = oo.ds.filter(locMaO);
                              return (
                                <div key={oo.o} className="bg-white">
                                  <div className="flex items-center justify-between px-3 py-2 text-[14px] font-bold" style={{ background: mau + "14", color: mau }}>
                                    <span className="text-[16px]">Ô {oo.o}</span>
                                    <span>{oo.ds.length ? `${ds.length !== oo.ds.length ? `${ds.length}/` : ""}${oo.ds.length} mã` : "trống"}</span>
                                  </div>
                                  <div className="px-3 pb-2">
                                    {ds.map((x) => (
                                      <DongMaCT key={x.ma} x={x} />
                                    ))}
                                    {!oo.ds.length && <div className="py-3 text-center text-[13px] text-[#9AA59F]">Chưa có mã</div>}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      );
                    })}
                  {bangO && bangO.khac.length > 0 && (
                    <section className="mb-2 overflow-hidden rounded-2xl border-2 border-[#F3D9B0]">
                      <div className="bg-[#F59E0B] px-4 py-2.5 text-[18px] font-bold text-white">
                        {chon.tang == null ? `Hàng trong kệ (${bangO.khac.length} mã)` : `Chưa ghi tầng / ô (${bangO.khac.length} mã)`}
                      </div>
                      <div className="px-3 py-2">
                        {bangO.khac.filter(locMaO).map((x) => (
                          <DongMaCT key={x.ma} x={x} />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 border-b border-[#EEF2EF] px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[20px] font-black">Kết quả “{q}”</div>
                    <div className="text-[14px] text-[#5B6660]">{nhomTim.length ? `${nhomTim.length} chỗ để đang nháy đỏ` : "Không thấy mã này ở kệ nào"}</div>
                    {dangChi && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px]">
                        <span className="font-semibold text-[#0E7A43]">Đường xanh dưới sàn: ông chú → {dangChi}</span>
                        <button
                          type="button"
                          onClick={() => {
                            st.current.api?.diTheoDuong();
                            if (!diBo) setDiBo(true);
                          }}
                          className="flex items-center gap-1 rounded-lg bg-[#0E7A43] px-2 py-1 font-bold text-white hover:bg-[#0B6437]"
                        >
                          <IconWalk size={14} /> Đi tới đây
                        </button>
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={boTim} className="rounded-lg p-1.5 text-[#5B6660] hover:bg-[#EEF2EF]" aria-label="Đóng">
                    <IconX size={18} />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-2">
                  {nhomTim.map((g) => {
                    const ke = data?.ke.find((k) => k.ten.toUpperCase() === g.ke.toUpperCase());
                    return (
                      <button
                        type="button"
                        key={g.viTri}
                        onClick={() => {
                          if (!ke) return;
                          if (keAn.includes(ke.key)) setHienTam(ke.key);
                          st.current.api?.chiDuong(ke.key, g.tang, g.o);
                          setDangChi(g.viTri);
                          if (!st.current.diBo) st.current.api?.bayToi(ke.key, g.tang, g.o);
                        }}
                        className="w-full rounded-xl px-3 py-2 text-left hover:bg-[#FEF2F2]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[17px] font-bold text-[#B91C1C]">{g.viTri}</span>
                          <span className="text-[13.5px] text-[#5B6660]">
                            {[g.tem ? `${g.tem} tem` : "", g.dong ? `${g.dong} dòng tồn kho` : ""].filter(Boolean).join(", ")}
                          </span>
                        </div>
                        <div className="truncate font-mono text-[14px] text-[#3E4943]">{[...g.ma].slice(0, 4).join(", ")}{g.ma.size > 4 ? "…" : ""}</div>
                        {!g.tang && <div className="text-[12px] text-[#B45309]">Chưa ghi tầng / ô — nháy cả kệ</div>}
                        {ke && keAn.includes(ke.key) && hienTam !== ke.key && <div className="text-[12px] text-[#B45309]">Kệ này đã ẩn khỏi phòng — bấm để tạm hiện</div>}
                        {ke && !keAn.includes(ke.key) && st.current.an.has(ke.key) && <div className="text-[12px] text-[#B45309]">Kệ này đang bị ẩn — bấm hiện lại để thấy</div>}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

// Nút tròn nhỏ trên khung 3D: giữ để lặp (phóng to / thu nhỏ), hoặc bấm 1 lần.
function NutGiu({ ten, onLap, lap = true, nho, children }: { ten: string; onLap: () => void; lap?: boolean; nho?: boolean; children: React.ReactNode }) {
  const id = useRef<number | null>(null);
  const dung = () => {
    if (id.current != null) window.clearInterval(id.current);
    id.current = null;
  };
  useEffect(() => dung, []);
  return (
    <button
      type="button"
      aria-label={ten}
      title={ten}
      onPointerDown={(e) => {
        e.preventDefault();
        dung();
        onLap();
        if (lap) id.current = window.setInterval(onLap, 90);
      }}
      onPointerUp={dung}
      onPointerLeave={dung}
      onPointerCancel={dung}
      onContextMenu={(e) => e.preventDefault()}
      className={`flex select-none items-center justify-center border border-[#D5DED8] bg-white/95 text-[#1B2620] shadow-sm hover:bg-[#F4F6F5] active:bg-[#0E7A43] active:text-white ${nho ? "h-9 w-9 rounded-lg" : "h-9 w-9 rounded-lg sm:h-10 sm:w-10 sm:rounded-xl"}`}
    >
      {children}
    </button>
  );
}

// Cần điều khiển tròn (25/11/2026, điện thoại xoay ngang — kiểu cần trong game di động): đế tròn trong mờ có 4 mũi tên, núm xanh
// đậm kéo được trong vòng; onDoi(x, y) mỗi trục −1…1 (vùng chết 15% ở giữa), thả tay → (0, 0).
function CanDieuKhien({ onDoi }: { onDoi: (x: number, y: number) => void }) {
  const R = 64; // bán kính đế (px)
  const NUM = 27; // bán kính núm
  const [p, setP] = useState({ x: 0, y: 0 });
  const giu = useRef<number | null>(null);
  const goc = useRef<DOMRect | null>(null);
  const doi = (cx: number, cy: number) => {
    const r = goc.current;
    if (!r) return;
    let x = cx - (r.left + r.width / 2), y = cy - (r.top + r.height / 2);
    const m = Math.hypot(x, y), max = R - NUM + 6;
    if (m > max) {
      x = (x / m) * max;
      y = (y / m) * max;
    }
    setP({ x, y });
    const vx = x / max, vy = y / max;
    const chet = Math.hypot(vx, vy) < 0.15;
    fRef.current(chet ? 0 : vx, chet ? 0 : vy);
  };
  const tha = () => {
    giu.current = null;
    setP({ x: 0, y: 0 });
    fRef.current(0, 0);
  };
  // Gọi qua ref: cha dựng lại (hàm onDoi mới) giữa lúc đang kéo thì không bị đặt về 0; chỉ đặt về 0 khi bảng đóng.
  const fRef = useRef(onDoi);
  fRef.current = onDoi;
  useEffect(() => () => fRef.current(0, 0), []);
  const muiTen = "pointer-events-none absolute text-white/70";
  return (
    <div
      role="application"
      aria-label="Cần điều khiển: kéo núm lên để đi tới, sang trái / phải để quay"
      className="relative select-none rounded-full border border-white/50 bg-[radial-gradient(circle,rgba(255,255,255,0.10),rgba(15,30,25,0.35))] shadow-[0_0_0_2px_rgba(255,255,255,0.15),0_6px_20px_rgba(0,0,0,0.35)] backdrop-blur-[2px]"
      style={{ width: R * 2, height: R * 2, touchAction: "none" }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        giu.current = e.pointerId;
        goc.current = e.currentTarget.getBoundingClientRect();
        doi(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (giu.current === e.pointerId) doi(e.clientX, e.clientY);
      }}
      onPointerUp={tha}
      onPointerCancel={tha}
      onLostPointerCapture={tha}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="pointer-events-none absolute inset-[18%] rounded-full border border-white/30" />
      <span className={`${muiTen} left-1/2 top-1 -translate-x-1/2 text-[13px]`}>▲</span>
      <span className={`${muiTen} bottom-1 left-1/2 -translate-x-1/2 text-[13px]`}>▼</span>
      <span className={`${muiTen} left-1.5 top-1/2 -translate-y-1/2 text-[13px]`}>◀</span>
      <span className={`${muiTen} right-1.5 top-1/2 -translate-y-1/2 text-[13px]`}>▶</span>
      <span
        className="pointer-events-none absolute left-1/2 top-1/2 flex items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#3B5BA9,#1B2D63)] text-white/85 shadow-[0_4px_12px_rgba(0,0,0,0.45)] ring-2 ring-[#9DB4F0]/70"
        style={{ width: NUM * 2, height: NUM * 2, marginLeft: -NUM, marginTop: -NUM, transform: `translate(${p.x}px, ${p.y}px)` }}
      >
        <IconWalk size={22} />
      </span>
    </div>
  );
}

// Bảng điều khiển ông chú: giữ nút thì đi / quay liên tục (thả ra thì dừng). Phím: ↑ ↓ / W S đi, ← → / A D quay, giữ Shift đi nhanh.
// Bảng đi bộ (20/11/2026 làm lại theo mẫu): 2 khối tối — "Di chuyển" (▲ đi tới, ▼ lùi, ◀ ▶ quay, Giữa = camera về sau lưng)
// + "Xoay & phóng to" (Gần / Xa, Xoay ↺ ↻ quanh ông chú, Cao / Thấp góc nhìn). Giữ nút thì chạy liên tục.
function BangDiBo({
  phim,
  onVeBan,
  onDong,
  onDi,
  trai,
  nho,
  onCan,
}: {
  phim: Set<PhimNguoi>;
  onVeBan: () => void;
  onDong: () => void;
  onDi: (k: KieuDi) => void;
  trai?: boolean;
  nho?: boolean;
  onCan?: (x: number, y: number) => void;
}) {
  const [nhanh, setNhanh] = useState(false);
  const lap = useRef<ReturnType<typeof setInterval> | null>(null);
  const dung = () => {
    if (lap.current) clearInterval(lap.current);
    lap.current = null;
  };
  // Ngón tay / chuột nào đang giữ nút nào: thả ngón đó ở bất kỳ đâu (kể cả khi nút bị ẩn / dựng lại giữa chừng) → nhả đúng nút đó.
  const dangGiu = useRef(new Map<number, () => void>());
  useEffect(() => {
    const giuMap = dangGiu.current;
    const thaHet = () => {
      phim.clear();
      dung();
      giuMap.clear();
    };
    const tha = (e: PointerEvent) => {
      const f = giuMap.get(e.pointerId);
      if (!f) return;
      giuMap.delete(e.pointerId);
      f();
    };
    window.addEventListener("pointerup", tha);
    window.addEventListener("pointercancel", tha);
    window.addEventListener("blur", thaHet);
    return () => {
      window.removeEventListener("pointerup", tha);
      window.removeEventListener("pointercancel", tha);
      window.removeEventListener("blur", thaHet);
      thaHet();
    };
  }, [phim]);
  const giu = (bat: () => void, tat: () => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      dangGiu.current.set(e.pointerId, tat);
      bat();
    },
    onPointerUp: tat,
    onPointerCancel: tat,
    onLostPointerCapture: tat,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const kieu = "flex select-none items-center justify-center rounded-xl border text-white shadow-sm transition-colors";
  const thuong = "border-white/25 bg-white/[0.08] hover:bg-white/[0.16] active:bg-white/30";
  // Nút đi bộ (giữ = đi / quay liên tục, dùng chung bộ phím với bàn phím)
  const nutPhim = (k: PhimNguoi, chu: React.ReactNode, ten: string, phimChu: string) => (
    <button type="button" aria-label={ten} title={`${ten} (phím ${phimChu})`} {...giu(() => phim.add(k), () => phim.delete(k))} className={`${kieu} ${thuong} relative ${nho ? "h-10 w-10 text-[17px]" : "h-11 w-11 text-[18px] sm:h-12 sm:w-12 sm:text-[19px]"}`}>
      {chu}
      <span className={`pointer-events-none absolute bottom-0.5 right-1 hidden text-[11px] font-black leading-none text-[#e2c275] ${nho ? "" : "sm:inline"}`}>{phimChu}</span>
    </button>
  );
  // Nút camera (giữ = lặp lại)
  const nutCam = (k: KieuDi, chu: React.ReactNode, ten: string, nhan?: boolean) => (
    <button
      type="button"
      aria-label={ten}
      title={ten}
      {...giu(
        () => {
          onDi(k);
          dung();
          lap.current = setInterval(() => onDi(k), 70);
        },
        dung
      )}
      className={`${kieu} gap-1 font-bold ${nho ? "h-9 min-w-[56px] px-1.5 text-[13px]" : "h-10 min-w-[58px] px-1.5 text-[13px] sm:h-11 sm:min-w-[64px] sm:px-2 sm:text-[14px]"} ${nhan ? "border-[#4ade80]/60 bg-[#2F6B4F] hover:bg-[#3a805f]" : thuong}`}
    >
      {chu}
    </button>
  );
  const khung = `rounded-2xl border border-white/10 bg-[#1f2a26]/90 shadow-xl backdrop-blur-sm ${nho ? "p-1.5" : "p-2 sm:p-3"}`;
  const tieuDe = `text-center font-extrabold uppercase tracking-[0.12em] text-[#cfe3d6] ${nho ? "mb-1 text-[11px]" : "mb-2 text-[12px]"}`;
  return (
    // Mỗi bảng 1 bên: Di chuyển góc trái dưới, Xoay & phóng to góc phải dưới. trai = đang mở bảng chi tiết kệ bên phải → bảng Xoay
    // dời sang cạnh bảng Di chuyển cho khỏi bị che.
    <>
      {nho && onCan ? (
        // Điện thoại ngang (25/11/2026): cần điều khiển tròn thay bảng mũi tên — giữ núm kéo lên đi tới, kéo xuống lùi, sang trái /
        // phải quay; kéo sát mép = đi nhanh. Thả tay là dừng.
        <div className="absolute bottom-2 left-2 z-20 flex flex-col items-start gap-1.5">
          <div className="flex gap-1.5">
            <button type="button" onClick={onDong} className="flex items-center gap-1 rounded-lg bg-[#1f2a26]/80 px-2 py-1 text-[12px] font-bold text-[#cfe3d6]" aria-label="Thôi đi bộ">
              <IconX size={13} /> Thôi
            </button>
            <button type="button" onClick={onVeBan} title="Về bàn ngồi" aria-label="Về bàn ngồi" className="flex items-center rounded-lg bg-[#1f2a26]/80 px-2 py-1 text-[#cfe3d6]">
              <IconArmchair size={15} />
            </button>
          </div>
          <CanDieuKhien onDoi={onCan} />
        </div>
      ) : (
      <div className={`${khung} absolute bottom-2 left-2 z-20 ${nho ? "" : "sm:bottom-3 sm:left-3"}`} style={{ touchAction: "none" }}>
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className={tieuDe + " mb-0"}>Di chuyển</span>
          <button type="button" onClick={onDong} className="rounded-lg p-1 text-[#cfe3d6] hover:bg-white/10" aria-label="Thôi đi bộ" title="Thôi đi bộ">
            <IconX size={15} />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <span />
          {nutPhim("toi", "▲", "Đi tới", "W")}
          <span />
          {nutPhim("trai", "◀", "Quay trái", "A")}
          <button
            type="button"
            onClick={() => onDi("goc")}
            title="Camera về sau lưng ông chú"
            className={`${kieu} ${nho ? "h-10 w-10 text-[13px]" : "h-11 w-11 text-[13px] sm:h-12 sm:w-12 sm:text-[14px]"} border-[#e2c275] bg-[#c9a34e] font-extrabold text-[#2b2207] hover:bg-[#d6b25c]`}
          >
            Giữa
          </button>
          {nutPhim("phai", "▶", "Quay phải", "D")}
          <span />
          {nutPhim("lui", "▼", "Lùi lại", "S")}
          <span />
        </div>
        <div className={`flex gap-1.5 ${nho ? "mt-1.5" : "mt-2"}`}>
          <button
            type="button"
            onClick={() => {
              const v = !nhanh;
              setNhanh(v);
              if (v) phim.add("nhanh");
              else phim.delete("nhanh");
            }}
            className={`flex-1 rounded-lg border px-2 py-1 text-[12.5px] font-bold ${nhanh ? "border-[#4ade80]/60 bg-[#2F6B4F] text-white" : "border-white/25 bg-white/[0.08] text-[#cfe3d6] hover:bg-white/[0.16]"}`}
          >
            {nhanh ? "Đang nhanh" : "Đi nhanh"}
          </button>
          <button type="button" onClick={onVeBan} title="Về bàn ngồi" className="flex items-center justify-center rounded-lg border border-white/25 bg-white/[0.08] px-2 py-1 text-[#cfe3d6] hover:bg-white/[0.16]">
            <IconArmchair size={16} />
          </button>
        </div>
        <div className={`mt-2 hidden text-center text-[11px] leading-tight text-[#9fb3a8] ${nho ? "" : "sm:block"}`}>
          Phím <b className="text-[#e2c275]">W A S D</b> hoặc ↑ ← ↓ →
          <br />
          Shift = đi nhanh
        </div>
      </div>
      )}
      <div className={`${khung} absolute bottom-2 z-20 ${nho ? "" : "sm:bottom-3"} ${trai ? "left-[212px]" : nho ? "right-2" : "right-2 sm:right-3"}`} style={{ touchAction: "none" }}>
        <div className={tieuDe}>Xoay &amp; phóng to</div>
        <div className="grid grid-cols-2 gap-1.5">
          {nutCam("gan", <><span className="text-[18px] leading-none">＋</span> Gần</>, "Phóng to (lại gần)", true)}
          {nutCam("xa", <><span className="text-[18px] leading-none">－</span> Xa</>, "Thu nhỏ (ra xa)")}
          {nutCam("xoayTrai", <>↺ Xoay</>, "Xoay góc nhìn sang trái")}
          {nutCam("xoayPhai", <>Xoay ↻</>, "Xoay góc nhìn sang phải")}
          {nutCam("cui", <><span className="rounded bg-[#3b82f6] px-1 text-[11px] leading-4">▲</span> Cao</>, "Nhìn từ trên cao")}
          {nutCam("ngang", <><span className="rounded bg-[#3b82f6] px-1 text-[11px] leading-4">▼</span> Thấp</>, "Nhìn thấp ngang tầm")}
        </div>
        <div className={`mt-2 hidden text-center text-[11px] leading-tight text-[#9fb3a8] ${nho ? "" : "sm:block"}`}>Giữ nút để xoay / phóng liên tục</div>
      </div>
    </>
  );
}
