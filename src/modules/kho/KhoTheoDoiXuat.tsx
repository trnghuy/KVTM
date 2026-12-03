"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconChevronDown, IconChevronRight, IconFileSpreadsheet, IconLoader2, IconRefresh } from "@tabler/icons-react";
import { BO_PHAN_TEN, BoPhan, PhieuTrangThai, TheoDoiDong, TheoDoiPhieu, boPhanPhieu, fetchTheoDoiChiTiet, fetchTheoDoiXuat, fmtDateTime, fmtQty, soCuaPhieu, ttTenPhieu } from "./khoApi";
import { dongChiTietPhieu, tongTheoMa } from "./khoTheoDoiXuatChia";
import { CODE } from "./khoFonts";
import { Bao, PhieuPill, Spin } from "./KhoPhieuXuatView";
import { SoGon, YeuCauDrawer } from "./KhoYeuCauXuat";
import { BTN_LINE, BoPhanLoc, CARD, CardHead, SearchBox, TD, TH, Tile } from "./KhoWebUi";

// Theo dõi xuất (5/11/2026) — link /duyet-xuat và web kho (người có quyền Duyệt yêu cầu xuất / nhóm quản trị): mọi yêu cầu xuất
// đã duyệt, kho đã xuất bao nhiêu từng mã. Xem theo phiếu (tiến độ, bấm mở từng mã) hoặc bảng phẳng theo mã (lọc "chỉ mã còn
// thiếu"); tải Excel theo bộ lọc đang chọn. Chỉ đọc.

type TinhTrang = "DU" | "THIEU" | "VUOT";
const lechCua = (d: TheoDoiDong) => Math.round((d.daXuat - d.dinhMuc) * 1000) / 1000;
const tinhTrang = (d: TheoDoiDong): TinhTrang => {
  const x = lechCua(d);
  return x < -0.0005 ? "THIEU" : x > 0.0005 ? "VUOT" : "DU";
};
function tomTat(p: TheoDoiPhieu) {
  const tt = p.dong.map(tinhTrang);
  return { soMa: tt.length, soDu: tt.filter((t) => t !== "THIEU").length, soThieu: tt.filter((t) => t === "THIEU").length, soVuot: tt.filter((t) => t === "VUOT").length };
}
// Chênh lệch 1 mã: "Thiếu 1,5" đỏ, "Dư 0,3" cam, "Đủ" xanh; chưa xuất gì thì ghi rõ.
function ChenhLech({ d }: { d: TheoDoiDong }) {
  const t = tinhTrang(d);
  const x = Math.abs(lechCua(d));
  if (t === "DU") return <span className="font-semibold text-[#0E7A43]">Đủ</span>;
  if (t === "VUOT") return <span className="font-semibold text-[#B45309]">Dư {fmtQty(x)}</span>;
  return <span className="font-semibold text-[#B42318]">{d.daXuat > 0 ? `Thiếu ${fmtQty(x)}` : "Chưa xuất"}</span>;
}
const LanCuoi = ({ d }: { d: TheoDoiDong }) =>
  d.lanCuoi ? (
    <>
      {d.lanCuoi.by}
      <span className="block text-[12.5px] text-[#5B6660]">
        {fmtDateTime(d.lanCuoi.at)}
        {d.lanCuoi.soLan > 1 ? `, ${d.lanCuoi.soLan} lượt` : ""}
      </span>
    </>
  ) : (
    <span className="text-[#8A948F]">Chưa xuất</span>
  );

const LOC: { id: "" | PhieuTrangThai; label: string }[] = [
  { id: "", label: "Tất cả" },
  { id: "DA_DUYET", label: "Đã duyệt, chưa xuất" },
  { id: "DANG_XUAT", label: "Đang xuất" },
  { id: "DA_XUAT_DU", label: "Đã xuất đủ" },
  { id: "DA_DONG", label: "Đã đóng" },
];
const GIOI_HAN_DONG = 800;

export default function KhoTheoDoiXuat() {
  const [list, setList] = useState<TheoDoiPhieu[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tt, setTt] = useState<"" | PhieuTrangThai>("");
  // 19/11/2026: lọc theo bộ phận (theo mã SO).
  const [bp, setBp] = useState<BoPhan | "">("");
  const [xem, setXem] = useState<"phieu" | "ma">("phieu");
  const [chiThieu, setChiThieu] = useState(false);
  const [mo, setMo] = useState<Set<string>>(() => new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [excel, setExcel] = useState(false);
  const [dangTai, setDangTai] = useState(false);
  // Menu Tải Excel: vị trí cố định theo nút, không lẹm mép trái / phải màn hình (điện thoại).
  const [menuExcel, setMenuExcel] = useState<{ top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const MENU_W = 300;
  const moMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = Math.min(MENU_W, window.innerWidth - 16);
    setMenuExcel((m) => (m ? null : { top: r.bottom + 4, left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) }));
  };
  useEffect(() => {
    if (!menuExcel) return;
    const dong = (e: PointerEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenuExcel(null);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenuExcel(null);
    const an = () => setMenuExcel(null);
    document.addEventListener("pointerdown", dong);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", an, true);
    window.addEventListener("resize", an);
    return () => {
      document.removeEventListener("pointerdown", dong);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", an, true);
      window.removeEventListener("resize", an);
    };
  }, [menuExcel]);

  const load = useCallback(() => {
    setDangTai(true);
    fetchTheoDoiXuat()
      .then((r) => {
        setList(r);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách theo dõi"))
      .finally(() => setDangTai(false));
  }, []);
  useEffect(load, [load]);

  // Lọc theo trạng thái + ô tìm (SO, Project, mã phiếu, đơn vị nhận, Số XK SAP, lý do, mã SAP).
  const tim = q.trim().toUpperCase();
  const khop = useCallback(
    (p: TheoDoiPhieu) =>
      !tim ||
      [p.maPhieu, p.so, p.project, p.donViNhan, p.soXkSap, p.lyDo].some((v) => String(v || "").toUpperCase().includes(tim)) ||
      p.dong.some((d) => d.ma.includes(tim)),
    [tim]
  );
  const theoTt = useMemo(() => (list || []).filter((p) => khop(p) && (!bp || boPhanPhieu(p).includes(bp))), [list, khop, bp]);
  const shown = useMemo(() => theoTt.filter((p) => !tt || p.trangThai === tt), [theoTt, tt]);
  const dem = (k: "" | PhieuTrangThai) => (list ? (k ? theoTt.filter((p) => p.trangThai === k).length : theoTt.length) : undefined);
  // Bảng phẳng theo mã (mỗi dòng = 1 mã của 1 phiếu); khi tìm bằng mã SAP thì chỉ giữ đúng mã đó.
  const dongPhang = useMemo(
    () =>
      shown.flatMap((p) =>
        p.dong
          .filter((d) => (!chiThieu || tinhTrang(d) === "THIEU") && (!tim || !/^[A-Z0-9]{10}$/.test(tim) || d.ma === tim || !p.dong.some((x) => x.ma === tim)))
          .map((d) => ({ p, d }))
      ),
    [shown, chiThieu, tim]
  );
  const tong = useMemo(() => {
    const ds = list || [];
    const chuaXong = ds.filter((p) => p.trangThai === "DA_DUYET" || p.trangThai === "DANG_XUAT");
    return {
      dangTheoDoi: chuaXong.length,
      chuaXuat: ds.filter((p) => p.trangThai === "DA_DUYET").length,
      xuatDu: ds.filter((p) => p.trangThai === "DA_XUAT_DU").length,
      maThieu: chuaXong.reduce((n, p) => n + p.dong.filter((d) => tinhTrang(d) === "THIEU").length, 0),
    };
  }, [list]);

  const doiMo = (id: string) =>
    setMo((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  // 01/12/2026: Excel cho kế toán — chi tiết theo mẫu TEMPLATE (từng dòng file gốc, Removed chia theo thứ tự dòng) hoặc tổng
  // theo mã SAP. Theo đúng các phiếu đang hiện (bộ lọc trạng thái / ô tìm / bộ phận); đang xem "Theo mã" thì giữ đúng các mã
  // của bảng (tìm 1 mã SAP, chỉ mã còn thiếu) như file cũ. Số đã xuất tải lại ngay lúc bấm cho khớp dòng file mới nhất.
  async function taiExcelKeToan(kieu: "chi-tiet" | "tong") {
    setMenuExcel(null);
    setExcel(true);
    try {
      const ids = shown.map((p) => p.id);
      const [moi, ct] = await Promise.all([fetchTheoDoiXuat(), fetchTheoDoiChiTiet(ids)]);
      setList(moi);
      const theoId = new Map(moi.map((p) => [p.id, p]));
      const giuMa = xem === "ma" ? new Set(dongPhang.map(({ p, d }) => `${p.id}|${d.ma}`)) : null;
      const ds = ids
        .map((id) => theoId.get(id))
        .filter((p): p is TheoDoiPhieu => !!p)
        .flatMap((p) => dongChiTietPhieu(p, ct[p.id] || [], ttTenPhieu(p)))
        .filter((d) => !giuMa || giuMa.has(`${d.phieuId}|${d.ma}`));
      if (!ds.length) throw new Error("Không có dòng nào để xuất theo bộ lọc đang chọn");
      const m = await import("./khoTheoDoiXuatExcel");
      if (kieu === "chi-tiet") await m.taiExcelChiTietXuat(ds);
      else await m.taiExcelTongTheoMa(tongTheoMa(ds));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xuất được file Excel");
    } finally {
      setExcel(false);
    }
  }

  async function taiExcel() {
    setMenuExcel(null);
    setExcel(true);
    try {
      const XLSX = await import("xlsx");
      const dau = (p: TheoDoiPhieu) => ({
        "Mã phiếu": p.maPhieu,
        "Số SO": p.so,
        "Bộ phận (theo SO)": boPhanPhieu(p).map((b) => BO_PHAN_TEN[b]).join(", "),
        Project: p.project,
        "Đơn vị nhận": p.donViNhan,
        "Lý do xuất": p.lyDo,
        "Số XK SAP": p.soXkSap,
        "Trạng thái": ttTenPhieu(p),
        "Người duyệt": p.duyetByName,
        "Lúc duyệt": fmtDateTime(p.duyetAt),
      });
      const phieu = shown.map((p) => {
        const s = tomTat(p);
        return { ...dau(p), "Số mã": s.soMa, "Mã đủ": s.soDu, "Mã thiếu": s.soThieu, "Mã dư": s.soVuot };
      });
      const ma = (xem === "ma" ? dongPhang : shown.flatMap((p) => p.dong.map((d) => ({ p, d })))).map(({ p, d }) => {
        const x = lechCua(d);
        return {
          ...dau(p),
          "Mã SAP": d.ma,
          "Tên vật tư": d.ten,
          ĐVT: d.dvt,
          "Yêu cầu": d.dinhMuc,
          "Đã xuất": d.daXuat,
          Thiếu: x < -0.0005 ? -x : null,
          Dư: x > 0.0005 ? x : null,
          "Xuất gần nhất": d.lanCuoi ? fmtDateTime(d.lanCuoi.at) : "",
          "Người xuất gần nhất": d.lanCuoi ? d.lanCuoi.by : "",
        };
      });
      const wb = XLSX.utils.book_new();
      const s1 = XLSX.utils.json_to_sheet(ma);
      s1["!cols"] = [16, 30, 16, 22, 20, 12, 14, 18, 17, 12, 36, 6, 10, 10, 9, 9, 17, 18].map((wch) => ({ wch }));
      const s2 = XLSX.utils.json_to_sheet(phieu);
      s2["!cols"] = [16, 30, 16, 22, 20, 12, 14, 18, 17, 8, 8, 9, 8].map((wch) => ({ wch }));
      XLSX.utils.book_append_sheet(wb, s1, "Theo mã");
      XLSX.utils.book_append_sheet(wb, s2, "Theo phiếu");
      const d = new Date(Date.now() + 7 * 3600 * 1000);
      XLSX.writeFile(wb, `Theo doi xuat kho ${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xuất được file Excel");
    } finally {
      setExcel(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className={CARD}>
        <CardHead title="Theo dõi xuất" sub="Yêu cầu xuất đã duyệt: kho đã xuất bao nhiêu từng mã, mã nào còn thiếu, ai xuất lúc nào.">
          <button type="button" onClick={load} disabled={dangTai} className={BTN_LINE}>
            <IconRefresh size={18} className={dangTai ? "animate-spin" : ""} /> Làm mới
          </button>
          <div ref={menuRef} className="relative">
            <button type="button" onClick={moMenu} disabled={excel || !shown.length} aria-haspopup="menu" aria-expanded={!!menuExcel} className={BTN_LINE}>
              {excel ? <IconLoader2 size={18} className="animate-spin" /> : <IconFileSpreadsheet size={18} />} Tải Excel <IconChevronDown size={16} />
            </button>
            {menuExcel && (
              <div
                role="menu"
                style={{ top: menuExcel.top, left: menuExcel.left, width: MENU_W }}
                className="fixed z-50 max-w-[calc(100vw-16px)] overflow-hidden rounded-xl border border-[#E3E8E5] bg-white py-1 text-left shadow-[0_12px_28px_-8px_rgba(16,24,20,0.25)]"
              >
                {[
                  { k: "chi-tiet", t: "Chi tiết xuất (mẫu TEMPLATE)", s: "Mỗi dòng file yêu cầu 1 dòng, thêm Requirement / Removed / Difference" },
                  { k: "tong", t: "Tổng theo mã SAP", s: "Mỗi mã 1 dòng, cộng tổng các phiếu đang hiện" },
                  { k: "cu", t: "Bảng theo dõi (như cũ)", s: "2 sheet Theo mã / Theo phiếu" },
                ].map((it) => (
                  <button
                    key={it.k}
                    type="button"
                    role="menuitem"
                    onClick={() => (it.k === "cu" ? taiExcel() : taiExcelKeToan(it.k as "chi-tiet" | "tong"))}
                    className="block w-full px-4 py-2.5 text-left hover:bg-[#F2F7F4]"
                  >
                    <span className="block text-[14px] font-semibold text-[#26302B]">{it.t}</span>
                    <span className="block text-[12.5px] text-[#5B6660]">{it.s}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </CardHead>
        <div className="space-y-4 p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Phiếu đang theo dõi" value={list ? tong.dangTheoDoi : undefined} tone="blue" />
            <Tile label="Đã duyệt, chưa xuất" value={list ? tong.chuaXuat : undefined} tone="amber" />
            <Tile label="Mã còn thiếu" value={list ? tong.maThieu : undefined} tone="red" />
            <Tile label="Phiếu đã xuất đủ" value={list ? tong.xuatDu : undefined} tone="green" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {LOC.map((l) => {
              const on = tt === l.id;
              return (
                <button
                  key={l.id || "all"}
                  type="button"
                  onClick={() => setTt(l.id)}
                  aria-pressed={on}
                  className={`min-h-10 rounded-xl border px-3.5 text-[14px] font-semibold ${on ? "border-[#14233A] bg-[#F4F6F8] ring-2 ring-[#14233A]/15" : "border-[#D5DDD8] bg-white"}`}
                >
                  {l.label}
                  {dem(l.id) != null && <span className="ml-1.5 tabular-nums opacity-70">{dem(l.id)}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <SearchBox value={q} onChange={setQ} placeholder="Tìm SO, Project, mã phiếu, mã SAP, đơn vị nhận, Số XK SAP" className="w-full max-w-[520px]" />
            <BoPhanLoc value={bp} onChange={setBp} />
            <div role="tablist" aria-label="Cách xem" className="inline-flex rounded-xl border border-[#D5DDD8] bg-white p-1">
              {(
                [
                  ["phieu", "Theo phiếu"],
                  ["ma", "Theo mã"],
                ] as const
              ).map(([k, ten]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={xem === k}
                  onClick={() => setXem(k)}
                  className={`min-h-9 rounded-lg px-4 text-[14px] font-semibold ${xem === k ? "bg-[#0B6B3A] text-white" : "text-[#3F4A44] hover:bg-[#F4F6F4]"}`}
                >
                  {ten}
                </button>
              ))}
            </div>
            {xem === "ma" && (
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-[14px] font-semibold text-[#3F4A44]">
                <input type="checkbox" checked={chiThieu} onChange={(e) => setChiThieu(e.target.checked)} className="h-5 w-5 accent-[#B42318]" />
                Chỉ mã còn thiếu
              </label>
            )}
          </div>
          {error && <Bao loi>{error}</Bao>}

          {xem === "phieu" ? (
            <div className="max-h-[680px] overflow-auto rounded-xl border border-[#E3E8E5]">
              <table className="w-full">
                <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                  <tr>
                    {["Mã phiếu", "SO", "Đơn vị nhận", "Số XK SAP", "Duyệt", "Trạng thái", "Tiến độ", "Thiếu", "Dư"].map((h, i) => (
                      <th key={h} className={`${TH} ${i === 0 ? "pl-4" : ""} ${i === 1 ? "w-px" : ""} ${i >= 7 ? "text-right" : ""}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((p) => {
                    const s = tomTat(p);
                    const pct = s.soMa ? Math.round((s.soDu / s.soMa) * 100) : 0;
                    const dangMo = mo.has(p.id);
                    return (
                      <Fragment key={p.id}>
                        <tr onClick={() => doiMo(p.id)} className={`cursor-pointer border-t border-[#EEF1EF] ${dangMo ? "bg-[#F7FAF8]" : "hover:bg-[#F8FAF9]"}`}>
                          <td className={`${TD} whitespace-nowrap pl-4`}>
                            <span className="flex items-center gap-1.5">
                              <button type="button" aria-expanded={dangMo} aria-label={`${dangMo ? "Ẩn" : "Xem"} từng mã của ${p.maPhieu}`} className="text-[#5B6660]">
                                {dangMo ? <IconChevronDown size={17} /> : <IconChevronRight size={17} />}
                              </button>
                              <span className={`${CODE} text-[16px] font-bold text-black`}>{p.maPhieu}</span>
                            </span>
                          </td>
                          <td className={`${TD} w-px whitespace-nowrap`}>
                            <SoGon p={p} />
                          </td>
                          <td className={`${TD} max-w-[190px] truncate`}>{p.donViNhan}</td>
                          <td className={`${TD} whitespace-nowrap font-semibold`}>{p.soXkSap || <span className="font-normal text-[#8A948F]">Chưa có</span>}</td>
                          <td className={`${TD} whitespace-nowrap`}>
                            {p.duyetByName}
                            <span className="block text-[12.5px] text-[#5B6660]">{fmtDateTime(p.duyetAt)}</span>
                          </td>
                          <td className={`${TD} whitespace-nowrap`}>
                            <PhieuPill tt={p.trangThai} loai={p.loai} />
                          </td>
                          <td className={`${TD} min-w-[150px]`}>
                            <span className="text-[13.5px] font-semibold tabular-nums">
                              {s.soDu}/{s.soMa} mã đủ
                            </span>
                            <span className="mt-1 block h-2 overflow-hidden rounded-full bg-[#E6ECE8]" role="img" aria-label={`${pct}% mã đã xuất đủ`}>
                              <span className="block h-full rounded-full bg-[#0E7A43]" style={{ width: `${pct}%` }} />
                            </span>
                          </td>
                          <td className={`${TD} text-right font-semibold tabular-nums ${s.soThieu ? "text-[#B42318]" : "text-[#8A948F]"}`}>{s.soThieu || "–"}</td>
                          <td className={`${TD} pr-4 text-right font-semibold tabular-nums ${s.soVuot ? "text-[#B45309]" : "text-[#8A948F]"}`}>{s.soVuot || "–"}</td>
                        </tr>
                        {dangMo && (
                          <tr className="bg-[#F7FAF8]">
                            <td colSpan={9} className="px-4 pb-4 pt-1">
                              <div className="overflow-hidden rounded-xl border border-[#E1EAE4] bg-white">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#EEF1EF] px-3 py-2 text-[13.5px] text-[#3F4A44]">
                                  <span>
                                    SO <b className={CODE}>{soCuaPhieu(p).join(", ") || "chưa có"}</b>
                                    {p.project ? `, Project ${p.project}` : ""}, {p.lyDo}
                                  </span>
                                  <button type="button" onClick={() => setOpenId(p.id)} className="ml-auto rounded-lg px-2 py-1 font-semibold text-[#0B6B3A] hover:bg-[#EAF5EE]">
                                    Mở chi tiết phiếu
                                  </button>
                                </div>
                                <table className="w-full">
                                  <thead className="bg-[#FAFBFA]">
                                    <tr>
                                      {["TT", "Mã SAP", "Tên vật tư", "ĐVT", "Yêu cầu", "Đã xuất", "Chênh lệch", "Xuất gần nhất"].map((h, i) => (
                                        <th key={h} className={`${TH} py-2 ${i === 0 ? "text-right" : ""} ${i >= 4 && i <= 5 ? "text-right" : ""}`}>
                                          {h}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {p.dong.map((d, i) => (
                                      <tr key={d.ma} className="border-t border-[#EEF1EF] text-[13.5px]">
                                        <td className={`${TD} py-2 text-right tabular-nums text-[#5B6660]`}>{i + 1}</td>
                                        <td className={`${TD} whitespace-nowrap py-2`}>
                                          <span className={`${CODE} text-[15px] font-bold`}>{d.ma}</span>
                                        </td>
                                        <td className={`${TD} min-w-[180px] py-2`}>{d.ten || <span className="text-[#8A948F]">Chưa có trong danh mục</span>}</td>
                                        <td className={`${TD} py-2`}>{d.dvt}</td>
                                        <td className={`${TD} whitespace-nowrap py-2 text-right font-bold tabular-nums`}>{fmtQty(d.dinhMuc)}</td>
                                        <td className={`${TD} whitespace-nowrap py-2 text-right tabular-nums`}>{d.daXuat ? fmtQty(d.daXuat) : "0"}</td>
                                        <td className={`${TD} whitespace-nowrap py-2`}>
                                          <ChenhLech d={d} />
                                        </td>
                                        <td className={`${TD} whitespace-nowrap py-2`}>
                                          <LanCuoi d={d} />
                                        </td>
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
              {list && !shown.length && <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">{q || tt ? "Không có phiếu nào khớp." : "Chưa có yêu cầu xuất nào đã duyệt."}</p>}
              {!list && !error && <Spin />}
            </div>
          ) : (
            <div className="max-h-[680px] overflow-auto rounded-xl border border-[#E3E8E5]">
              <table className="w-full">
                <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                  <tr>
                    {["Mã phiếu", "SO", "Mã SAP", "Tên vật tư", "ĐVT", "Yêu cầu", "Đã xuất", "Chênh lệch", "Trạng thái phiếu", "Xuất gần nhất"].map((h, i) => (
                      <th key={h} className={`${TH} ${i === 0 ? "pl-4" : ""} ${i === 5 || i === 6 ? "text-right" : ""}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dongPhang.slice(0, GIOI_HAN_DONG).map(({ p, d }) => (
                    <tr key={`${p.id}|${d.ma}`} onClick={() => setOpenId(p.id)} className="cursor-pointer border-t border-[#EEF1EF] text-[13.5px] hover:bg-[#F8FAF9]">
                      <td className={`${TD} whitespace-nowrap pl-4`}>
                        <span className={`${CODE} text-[15px] font-bold text-black`}>{p.maPhieu}</span>
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>
                        <SoGon p={p} />
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>
                        <span className={`${CODE} text-[15px] font-bold`}>{d.ma}</span>
                      </td>
                      <td className={`${TD} min-w-[180px]`}>{d.ten || <span className="text-[#8A948F]">Chưa có trong danh mục</span>}</td>
                      <td className={TD}>{d.dvt}</td>
                      <td className={`${TD} whitespace-nowrap text-right font-bold tabular-nums`}>{fmtQty(d.dinhMuc)}</td>
                      <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{d.daXuat ? fmtQty(d.daXuat) : "0"}</td>
                      <td className={`${TD} whitespace-nowrap`}>
                        <ChenhLech d={d} />
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>
                        <PhieuPill tt={p.trangThai} loai={p.loai} />
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>
                        <LanCuoi d={d} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {dongPhang.length > GIOI_HAN_DONG && (
                <p className="border-t border-[#EEF1EF] px-4 py-3 text-[13.5px] text-[#5B6660]">
                  Đang hiện {GIOI_HAN_DONG.toLocaleString("vi-VN")}/{dongPhang.length.toLocaleString("vi-VN")} dòng. Lọc thêm để xem phần còn lại, file Excel có đủ.
                </p>
              )}
              {list && !dongPhang.length && <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">{chiThieu ? "Không có mã nào còn thiếu." : "Không có dòng nào khớp."}</p>}
              {!list && !error && <Spin />}
            </div>
          )}
        </div>
      </section>
      {openId && <YeuCauDrawer key={openId} id={openId} coQuyenDuyet toi="" onClose={() => setOpenId(null)} onChanged={load} onMo={setOpenId} />}
    </div>
  );
}
