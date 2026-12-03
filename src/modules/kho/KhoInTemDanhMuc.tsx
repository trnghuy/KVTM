"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconLoader2, IconX } from "@tabler/icons-react";
import {
  ImportRow,
  tenNhomVt,
  Ncc,
  Tem,
  VatTu,
  VatTuFilter,
  VatTuLoc,
  VatTuPage,
  VatTuSort,
  ViTri,
  fetchNcc,
  fetchVatTuLoc,
  fmtDate,
  ghepViTri,
  importBatch,
  nccText,
  searchVatTu,
  tachViTri,
  thangText,
  viTriKey,
} from "./khoApi";
import { SapCode } from "./KhoUi";
import { TangOPicker } from "./KhoTangO";
import { BTN_LINE, BTN_MAIN, CARD, CardHead, FilterOption, FilterSelect, Labeled, MauDot, RowMenu, SearchBox, SelectBox, TD, TH, NgayInput } from "./KhoWebUi";

const todayVN = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const INPUT = "min-h-10 w-full rounded-xl border border-[#D5DDD8] bg-white px-3 text-[14px] text-[#26302B] placeholder:text-[#8A948F] focus:border-[#0B6B3A] focus:outline-none disabled:bg-[#F3F5F4]";
const key = (s: string) => s.trim().toUpperCase();
const PAGE = 100;
const num = (n: number) => n.toLocaleString("vi-VN");
// Tối đa dòng mỗi lần "Chọn cả" (máy chủ tạo tối đa 3.000 tem mỗi lần).
export const MAX_CHON = 3000;

// Dòng danh mục → 1 dòng tạo tem (số lượng, NCU, màu, ngày nhập, vị trí theo file tồn kho; thiếu ngày nhập thì lấy ngày in).
export function temRowOf(
  v: VatTu,
  rowNo: number,
  o: Partial<{ copies: number; soLuong: number | null; viTri: string; ghiChu: string; nccTen: string; nccMa: string; mau: string; ngay: string }> = {}
): ImportRow {
  return {
    rowNo,
    sapCode: v.ma.slice(0, 3),
    maHang: v.ma.slice(3, 5),
    code: v.ma.slice(5),
    labelDate: o.ngay || v.ngayNhap || todayVN(),
    copies: o.copies ?? 1,
    tenVatTu: v.ten,
    soLuong: o.soLuong !== undefined ? o.soLuong : v.soLuong,
    dvt: v.dvt,
    viTri: (o.viTri ?? v.viTri ?? "").trim(),
    nhaCungCap: (o.nccTen ?? v.nccTen ?? "").trim(),
    soPo: "",
    ghiChu: (o.ghiChu ?? "").trim(),
    extra: {},
    nccMa: (o.nccMa ?? v.nccMa ?? "").trim(),
    mau: (o.mau ?? v.mau ?? "").trim(),
    nguonKey: v.khoa,
    // Ghi chú vị trí của dòng (cuối kệ, nóc kệ…) chỉ theo tem khi tem để đúng vị trí của dòng.
    ghiChuVt: (o.viTri ?? v.viTri ?? "").trim() === (v.viTri || "") ? v.ghiChuVt || "" : "",
  };
}

// Bước 1 của tab In tem — "Tìm trong danh mục" (gọn 27/10/2026): tìm vật tư trong danh mục tồn kho TemTonKho, tích các dòng
// cần in rồi in ở cột phải (dòng đã có tem in đúng tem đó, dòng chưa có tem tự tạo 1 tem khi in — không còn bước "Thêm" /
// "Lưu thành tem" nên không tạo tem trùng). Cần thêm tem cho 1 dòng (chia cuộn) hoặc sửa số lượng / NCU / màu / ngày: ⋮ →
// Tạo tem mới. Bộ lọc: kệ, nhóm hàng, tháng nhập, nhà cung ứng, tình trạng thông tin, tem (đã có / chưa có) — mỗi ô đếm
// theo 5 ô kia; sắp xếp; chấm màu cạnh tên màu; cuộn tới cuối tự tải tiếp; "Chọn cả … dòng" (tối đa 3.000).
// head = tiêu đề bước 1; picked = các dòng đang chọn (giữ cả khi đổi bộ lọc); reloadKey đổi → tải lại (cột Tem vừa đổi).
const SORTS: { id: VatTuSort; label: string }[] = [
  { id: "moi", label: "Mới nhập" },
  { id: "cu", label: "Ngày nhập cũ nhất" },
  { id: "ma", label: "Mã SAP" },
  { id: "ke", label: "Vị trí kệ" },
];
const TT_KEYS = ["ngay", "nccmau", "thieu"] as const;
export const TT_TEN: Record<(typeof TT_KEYS)[number], string> = { ngay: "Có ngày nhập, đủ 5 trường", nccmau: "Có NCU, màu, ngày điền khi in", thieu: "Chưa có NCU hoặc màu" };
const DA_IN_KEYS = ["roi", "chua"] as const;
export const DA_IN_TEN: Record<(typeof DA_IN_KEYS)[number], string> = { roi: "Đã có tem", chua: "Chưa có tem" };
// 6 ô lọc đang chọn (gửi lên máy chủ y như vậy) — tab In tem dùng để đếm ô thống kê "Đã chọn" theo bộ lọc.
export type LocFilter = Omit<VatTuFilter, "q" | "sort">;

export default function KhoInTemDanhMuc({
  head,
  picked,
  onPick,
  onTaoTem,
  onNhapSo,
  reloadKey,
  onLoc,
  onGoDanhMuc,
}: {
  head: React.ReactNode;
  picked: Map<string, VatTu>;
  onPick: (rows: VatTu[], on: boolean) => void;
  onTaoTem: (v: VatTu) => void;
  // Nhập số thực tế ngay trên web (13/11/2026), thiếu = không hiện mục này.
  onNhapSo?: (v: VatTu) => void;
  reloadKey: number;
  onLoc: (loc: VatTuLoc, f: LocFilter) => void;
  onGoDanhMuc: () => void;
}) {
  const [q, setQ] = useState("");
  const [thang, setThang] = useState("");
  const [nhom, setNhom] = useState("");
  const [ke, setKe] = useState("");
  // Tầng / ô trong kệ (11/11/2026): chỉ dùng khi đã chọn 1 kệ; "0" = chưa ghi tầng / ô.
  const [tang, setTang] = useState("");
  const [oLoc, setOLoc] = useState("");
  const [ncc, setNcc] = useState(""); // "m:<mã NCU>" | "t:<tên NCU chưa có mã>"
  const [tt, setTt] = useState<NonNullable<VatTuFilter["tt"]>>("");
  const [daIn, setDaIn] = useState<NonNullable<VatTuFilter["daIn"]>>("");
  const [sort, setSort] = useState<VatTuSort>("moi");
  const [res, setRes] = useState<VatTuPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickingAll, setPickingAll] = useState(false);

  // 6 ô lọc (không gồm ô tìm kiếm, sắp xếp) — dùng cho cả bảng lẫn việc đếm lựa chọn.
  const coKe = !!ke && ke !== "-";
  const locKey = JSON.stringify({ thang, nhom, ke, ...(coKe && tang ? { tang } : {}), ...(coKe && oLoc ? { o: oLoc } : {}), tt, daIn, ...(ncc.startsWith("m:") ? { nccMa: ncc.slice(2) } : ncc.startsWith("t:") ? { nccTen: ncc.slice(2) } : {}) });
  const params = useMemo<VatTuFilter>(() => ({ ...JSON.parse(locKey), q, sort }), [locKey, q, sort]);
  const filtered = !!(thang || nhom || ke || ncc || tt || daIn);
  const resettable = filtered || !!q || sort !== "moi";
  // Lựa chọn của 6 ô lọc: đếm lại mỗi khi đổi 1 ô (ô tìm kiếm không ảnh hưởng) hoặc khi vừa tạo tem.
  const [loc, setLoc] = useState<VatTuLoc | null>(null);
  useEffect(() => {
    let live = true;
    const f: LocFilter = JSON.parse(locKey);
    fetchVatTuLoc(f)
      .then((r) => {
        if (!live) return;
        setLoc(r);
        onLoc(r, f);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [locKey, reloadKey, onLoc]);
  const resetAll = () => {
    setQ("");
    setThang("");
    setNhom("");
    setKe("");
    setTang("");
    setOLoc("");
    setNcc("");
    setTt("");
    setDaIn("");
    setSort("moi");
  };
  // Chọn 1 kệ → xếp theo vị trí trong kệ (tiện in cả kệ theo thứ tự dán).
  const pickKe = (v: string) => {
    setKe(v);
    setTang("");
    setOLoc("");
    if (v && v !== "-") setSort("ke");
  };
  // Đổi bộ lọc thì bỏ kết quả "tải tiếp" của lần tìm cũ còn đang chạy (gen = lượt tìm hiện tại).
  const gen = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const lastParams = useRef(params);
  const shownCount = useRef(0);
  useEffect(() => {
    shownCount.current = res?.data.length || 0;
  }, [res]);
  useEffect(() => {
    gen.current += 1;
    // Chỉ cuộn về đầu khi đổi bộ lọc; tải lại sau khi tạo tem thì giữ chỗ đang xem (tải lại đủ số dòng đang hiện, tối đa 500).
    const doiLoc = lastParams.current !== params;
    lastParams.current = params;
    if (doiLoc) scrollRef.current?.scrollTo({ top: 0 });
    const limit = doiLoc ? PAGE : Math.min(500, Math.max(PAGE, shownCount.current));
    let live = true;
    const t = setTimeout(
      () => {
        setLoading(true);
        searchVatTu({ ...params, limit })
          .then((r) => {
            if (!live) return;
            setRes(r);
            setError(null);
          })
          .catch((e) => live && setError(e instanceof Error ? e.message : "Không tải được danh mục"))
          .finally(() => live && setLoading(false));
      },
      params.q && doiLoc ? 300 : 0
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [params, reloadKey]);

  const loadMore = useCallback(async () => {
    if (!res || !res.more || loadingMore) return;
    const g = gen.current;
    setLoadingMore(true);
    try {
      const r = await searchVatTu({ ...params, limit: PAGE, offset: res.data.length });
      if (g !== gen.current) return;
      setRes((prev) => {
        if (!prev) return r;
        const have = new Set(prev.data.map((p) => p.khoa));
        return { ...r, data: [...prev.data, ...r.data.filter((v) => !have.has(v.khoa))] };
      });
    } catch (e) {
      if (g === gen.current) setError(e instanceof Error ? e.message : "Không tải thêm được");
    } finally {
      setLoadingMore(false);
    }
  }, [res, loadingMore, params]);
  // Cuộn gần cuối bảng → tự tải tiếp 100 dòng.
  useEffect(() => {
    const root = scrollRef.current;
    const end = endRef.current;
    if (!root || !end || !res?.more || loadingMore || loading) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && loadMore(), { root, rootMargin: "0px 0px 320px 0px" });
    io.observe(end);
    return () => io.disconnect();
  }, [res, loadingMore, loading, loadMore]);

  // Lựa chọn từng ô lọc theo /vat-tu/loc (số dòng còn khớp 5 ô kia). Lựa chọn đang chọn luôn còn trong danh sách để bỏ chọn
  // được, kể cả khi không còn dòng nào.
  const giu = (opts: FilterOption[], value: string, ten: (v: string) => string) =>
    !value || opts.some((o) => o.value === value) ? opts : [{ value, label: `${ten(value)} (0 dòng)` }, ...opts];
  const keTen = (v: string) => (v === "-" ? "Chưa có vị trí" : v);
  const nhomTen = (v: string) => tenNhomVt(v);
  const keOpts = giu((loc?.kes || []).map((k) => ({ value: k.ke, label: `${keTen(k.ke)} (${num(k.n)} dòng)` })), ke, keTen);
  // Ô hẹp (nửa ô Kệ): nhãn ngắn "T1 (84)", "Chưa ghi (1)" = dòng chưa ghi tầng / ô.
  const soTen = (chu: string) => (v: string) => (v === "0" ? "Chưa ghi" : `${chu}${v}`);
  const tangTen = soTen("T");
  const oTen = soTen("Ô");
  const giuSo = (ds: { so: number; n: number }[] | undefined, value: string, ten: (v: string) => string) =>
    !value || (ds || []).some((t) => String(t.so) === value)
      ? (ds || []).map((t) => ({ value: String(t.so), label: `${ten(String(t.so))} (${num(t.n)})` }))
      : [{ value, label: `${ten(value)} (0)` }, ...(ds || []).map((t) => ({ value: String(t.so), label: `${ten(String(t.so))} (${num(t.n)})` }))];
  const tangOpts = giuSo(loc?.tangs, tang, tangTen);
  const oOpts = giuSo(loc?.os, oLoc, oTen);
  const nhomOpts = giu((loc?.nhoms || []).map((x) => ({ value: x.nhom, label: `${nhomTen(x.nhom)} (${num(x.n)} dòng)` })), nhom, nhomTen);
  const thangOpts = giu((loc?.thangs || []).map((t) => ({ value: t.thang, label: `${thangText(t.thang)} (${num(t.n)} dòng)` })), thang, thangText);
  const nccOpts = giu((loc?.nccs || []).map((x) => ({ value: x.value, label: `${nccText(x.ten, x.ma)} (${num(x.n)} dòng)` })), ncc, (v) => v.slice(2));
  const ttOpts = giu(
    TT_KEYS.filter((k) => (loc?.tt[k] || 0) > 0).map((k) => ({ value: k, label: `${TT_TEN[k]} (${num(loc!.tt[k])} dòng)` })),
    tt,
    (v) => TT_TEN[v as (typeof TT_KEYS)[number]]
  );
  const daInOpts = giu(
    DA_IN_KEYS.filter((k) => (loc?.daIn[k] || 0) > 0).map((k) => ({ value: k, label: `${DA_IN_TEN[k]} (${num(loc!.daIn[k])} dòng)` })),
    daIn,
    (v) => DA_IN_TEN[v as (typeof DA_IN_KEYS)[number]]
  );

  // Tích chọn: ô đầu bảng chọn / bỏ các dòng đang hiện; "Chọn cả … dòng" chọn mọi dòng đang khớp bộ lọc.
  const shown = res?.data || [];
  const allPicked = shown.length > 0 && shown.every((v) => picked.has(v.khoa));
  const somePicked = shown.some((v) => picked.has(v.khoa));
  const headerBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headerBox.current) headerBox.current.indeterminate = somePicked && !allPicked;
  }, [somePicked, allPicked]);
  async function pickAll() {
    if (!res || pickingAll || res.total > MAX_CHON) return;
    setPickingAll(true);
    setError(null);
    try {
      const all = [...res.data];
      while (all.length < res.total) {
        const r = await searchVatTu({ ...params, limit: 500, offset: all.length });
        if (!r.data.length) break;
        all.push(...r.data);
      }
      onPick(all, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không chọn được các dòng đang lọc");
    } finally {
      setPickingAll(false);
    }
  }

  const empty = res && !res.data.length && !q.trim() && !filtered;
  return (
    <>
      <section className={CARD}>
        {head}
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[16px] font-bold">Bộ lọc tìm kiếm</h3>
            <button type="button" onClick={resetAll} disabled={!resettable} className={`${BTN_LINE} min-h-9 px-3.5 text-[14px]`}>
              Đặt lại
            </button>
          </div>
          <SearchBox value={q} onChange={setQ} placeholder="Tìm mã SAP, tên vật tư, nhà cung ứng, màu" className="mt-3 w-full" />
          <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3.5 sm:gap-x-4 lg:grid-cols-3">
            <Labeled label="Kệ">
              <FilterSelect value={ke} onChange={pickKe} label="Kệ" allLabel="Tất cả" options={keOpts} className="w-full" />
              {coKe && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <FilterSelect value={tang} onChange={setTang} label={`Tầng trong ${ke}`} allLabel="Mọi tầng" options={tangOpts} className="w-full" />
                  <FilterSelect value={oLoc} onChange={setOLoc} label={`Ô trong ${ke}`} allLabel="Mọi ô" options={oOpts} className="w-full" />
                </div>
              )}
            </Labeled>
            <Labeled label="Nhóm vật tư">
              <FilterSelect value={nhom} onChange={setNhom} label="Nhóm vật tư" allLabel="Tất cả" options={nhomOpts} className="w-full" />
            </Labeled>
            <Labeled label="Tháng nhập">
              <FilterSelect value={thang} onChange={setThang} label="Tháng nhập" allLabel="Tất cả" options={thangOpts} className="w-full" />
            </Labeled>
            <Labeled label="Nhà cung ứng">
              <FilterSelect value={ncc} onChange={setNcc} label="Nhà cung ứng" allLabel="Tất cả" options={nccOpts} className="w-full" />
            </Labeled>
            <Labeled label="Tình trạng thông tin">
              <FilterSelect value={tt} onChange={(v) => setTt(v as typeof tt)} label="Tình trạng thông tin" allLabel="Tất cả" options={ttOpts} className="w-full" />
            </Labeled>
            <Labeled label="Tem">
              <FilterSelect value={daIn} onChange={(v) => setDaIn(v as typeof daIn)} label="Tem" allLabel="Tất cả" options={daInOpts} className="w-full" />
            </Labeled>
          </div>
        </div>
      </section>

      <section className={`${CARD} overflow-hidden`}>
        <CardHead
          title={
            <>
              Danh sách vật tư
              {res && !empty && <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[14px] font-semibold tabular-nums text-white">{num(res.total)} dòng</span>}
              {loading && <IconLoader2 size={18} className="animate-spin text-[#C3CDDB]" aria-label="Đang tải" />}
            </>
          }
        >
          {!empty && (
            <>
              <label className="flex items-center gap-2 text-[14px] text-[#C3CDDB]">
                Sắp xếp
                <SelectBox value={sort} onChange={(v) => setSort(v as VatTuSort)} label="Sắp xếp" className="w-[172px]">
                  {SORTS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </SelectBox>
              </label>
              {res &&
                res.total > 0 &&
                (res.total > MAX_CHON ? (
                  <span className="text-[13px] text-[#C3CDDB]">Lọc còn tối đa {num(MAX_CHON)} dòng để chọn cả một lần</span>
                ) : (
                  <button type="button" onClick={pickAll} disabled={pickingAll} className={`${BTN_LINE} min-h-10 px-4 text-[14px]`}>
                    {pickingAll && <IconLoader2 size={16} className="animate-spin" />} Chọn cả {num(res.total)} dòng
                  </button>
                ))}
            </>
          )}
        </CardHead>
        {error && <p className="mx-4 mt-3 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412] sm:mx-5">{error}</p>}
        {empty ? (
          <div className="m-4 rounded-xl border border-dashed border-[#CFD8D2] px-5 py-8 text-center sm:m-5">
            <p className="text-[15px] font-semibold">Danh mục vật tư đang trống</p>
            <p className="mt-1 text-[14px] text-[#5B6660]">Tải file tồn kho TemTonKho ở mục Danh mục vật tư, hoặc in bằng file Excel theo mẫu.</p>
            <button type="button" onClick={onGoDanhMuc} className={`${BTN_LINE} mt-4`}>
              Mở Danh mục vật tư
            </button>
          </div>
        ) : (
          <div ref={scrollRef} className="max-h-[min(640px,72vh)] overflow-auto">
            <table className="w-full">
              <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                <tr>
                  <th className="w-11 py-3 pl-4 pr-1 text-left sm:pl-5">
                    <input
                      ref={headerBox}
                      type="checkbox"
                      checked={allPicked}
                      onChange={() => onPick(shown, !allPicked)}
                      disabled={!shown.length}
                      aria-label="Chọn tất cả dòng đang hiện"
                      className="h-[18px] w-[18px] cursor-pointer accent-[#0B6B3A]"
                    />
                  </th>
                  {["Mã SAP", "Tên vật tư", "Số lượng", "Nhà cung ứng", "Màu", "Ngày nhập", "Vị trí", "Tem"].map((h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ))}
                  <th className="sticky right-0 w-12 bg-[#F6F8F7]" />
                </tr>
              </thead>
              <tbody>
                {shown.map((v) => {
                  const on = picked.has(v.khoa);
                  return (
                    <tr
                      key={v.khoa}
                      onClick={() => onPick([v], !on)}
                      className={`cursor-pointer border-t border-[#EEF1EF] ${on ? "bg-[#EEF7F1]" : "bg-white hover:bg-[#F8FAF9]"}`}
                    >
                      <td className="py-2.5 pl-4 pr-1 sm:pl-5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => onPick([v], !on)}
                          aria-label={`Chọn ${v.ma}`}
                          className="h-[18px] w-[18px] cursor-pointer accent-[#0B6B3A]"
                        />
                      </td>
                      <td className={`${TD} whitespace-nowrap text-[17px] text-black`}>
                        <SapCode code={v.ma} />
                      </td>
                      <td className={`${TD} min-w-[180px] max-w-[280px] [overflow-wrap:anywhere]`}>{v.ten}</td>
                      <td className={`${TD} whitespace-nowrap tabular-nums`}>{v.soLuong == null ? <span className="text-[#8A948F]">—</span> : `${num(v.soLuong)} ${v.dvt}`}</td>
                      <td className={`${TD} min-w-[120px] max-w-[190px]`}>{nccText(v.nccTen, v.nccMa) || <span className="text-[#8A948F]">—</span>}</td>
                      <td className={`${TD} min-w-[120px] max-w-[180px] [overflow-wrap:anywhere]`}>
                        {v.mau ? (
                          <span className="flex items-start">
                            <MauDot mau={v.mau} />
                            <span>{v.mau}</span>
                          </span>
                        ) : (
                          <span className="text-[#8A948F]">—</span>
                        )}
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>{v.ngayNhap ? <b>{fmtDate(v.ngayNhap)}</b> : <span className="text-[#8A948F]">Điền khi in</span>}</td>
                      <td className={`${TD} whitespace-nowrap font-semibold`}>
                        {v.viTri || <span className="font-normal text-[#8A948F]">—</span>}
                        {v.ghiChuVt && (
                          <span title={v.ghiChuVt} className="block max-w-[180px] truncate text-[12.5px] font-normal leading-snug text-[#6B756F]">
                            {v.ghiChuVt}
                          </span>
                        )}
                      </td>
                      <td className={`${TD} whitespace-nowrap tabular-nums`}>{v.daIn ? `${v.daIn} tem` : <span className="text-[#8A948F]">Chưa có tem</span>}</td>
                      <td className="sticky right-0 bg-inherit pr-2" onClick={(e) => e.stopPropagation()}>
                        <RowMenu
                          items={[
                            { label: "Tạo tem mới", onClick: () => onTaoTem(v) },
                            ...(onNhapSo ? [{ label: "Nhập số thực tế", onClick: () => onNhapSo(v) }] : []),
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {res && !res.data.length && <p className="px-5 py-8 text-center text-[14px] text-[#5B6660]">Không có vật tư nào khớp. Thử gõ ít chữ hơn, hoặc bấm Đặt lại.</p>}
            <div ref={endRef} aria-hidden="true" className="h-px" />
            {loading && !res && (
              <div className="flex justify-center py-8">
                <IconLoader2 size={22} className="animate-spin text-[#9AA59E]" />
              </div>
            )}
          </div>
        )}
        {res && res.data.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF1EF] px-4 py-2.5 text-[13px] text-[#5B6660] sm:px-5">
            <span>
              Đang hiện {num(res.data.length)} / {num(res.total)} dòng{res.more ? ", cuộn xuống để xem tiếp" : ""}
            </span>
            {loadingMore && (
              <span className="inline-flex items-center gap-1.5">
                <IconLoader2 size={15} className="animate-spin" /> Đang tải thêm
              </span>
            )}
          </div>
        )}
      </section>
    </>
  );
}

// "Tạo tem mới" cho 1 dòng danh mục (⋮ ở cuối dòng): khi cần thêm tem (chia cuộn) hoặc sửa số lượng / NCU / màu / ngày nhập /
// vị trí trước khi tạo. Lưu xong, tem mới được chọn sẵn để in.
export function TaoTemModal({ v, viTriList, onClose, onSaved }: { v: VatTu; viTriList: ViTri[]; onClose: () => void; onSaved: (tems: Tem[]) => void }) {
  const [copies, setCopies] = useState("1");
  const [soLuong, setSoLuong] = useState(v.soLuong == null ? "" : String(v.soLuong));
  // Vị trí (28/10/2026): chọn kệ trong danh mục + tầng / ô bằng hàng nút (không bắt buộc). Chưa đụng tới thì giữ nguyên
  // vị trí của dòng danh mục (kể cả kiểu 2 kệ "K5, K6").
  const dau = tachViTri(v.viTri);
  const [ke, setKe] = useState(dau.ke);
  const [tang, setTang] = useState(dau.tang);
  const [o, setO] = useState(dau.o);
  const [doiViTri, setDoiViTri] = useState(false);
  const viTri = doiViTri ? (ke ? ghepViTri(ke, tang, o) : "") : v.viTri || "";
  const keRow = viTriList.find((x) => viTriKey(x.viTri) === viTriKey(ke));
  const [ghiChu, setGhiChu] = useState("");
  const [nccTen, setNccTenRaw] = useState(v.nccTen || "");
  const [nccMa, setNccMa] = useState(v.nccMa || "");
  const [mau, setMau] = useState(v.mau || "");
  const [ngay, setNgay] = useState(v.ngayNhap || todayVN());
  const [nccList, setNccList] = useState<Ncc[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => {
    fetchNcc()
      .then(setNccList)
      .catch(() => setNccList([]));
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !saving && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose, saving]);
  const nccByName = useMemo(() => {
    const m = new Map<string, Ncc>();
    nccList.forEach((n) => {
      const k = key(n.ten);
      if (!m.has(k) || (!m.get(k)!.ma && n.ma)) m.set(k, n);
    });
    return m;
  }, [nccList]);
  // Gõ đúng tên NCU đã có → tự điền mã NCU.
  const setNccTen = (ten: string) => {
    const hit = nccByName.get(key(ten));
    setNccMa(hit ? hit.ma : nccMa && nccByName.get(key(nccTen))?.ma === nccMa ? "" : nccMa);
    setNccTenRaw(ten);
  };

  const n = Number(copies);
  const qty = soLuong.trim() === "" ? null : Number(soLuong.replace(",", "."));
  const errors: string[] = [];
  if (!Number.isInteger(n) || n < 1 || n > 200) errors.push("Số tem phải từ 1 đến 200");
  if (qty !== null && !(isFinite(qty) && qty >= 0)) errors.push("Số lượng mỗi tem phải là số");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ngay)) errors.push("Chọn ngày nhập");

  async function save() {
    if (errors.length || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const r = await importBatch("Danh mục vật tư", [temRowOf(v, 1, { copies: n, soLuong: qty, viTri, ghiChu, nccTen, nccMa, mau, ngay })]);
      onSaved(r.tems);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Không tạo được tem");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 pt-[8vh]" role="dialog" aria-modal="true" aria-label={`Tạo tem mới cho ${v.ma}`}>
      <button type="button" aria-label="Đóng" onClick={() => !saving && onClose()} className="fixed inset-0 cursor-default bg-black/40" />
      <div className={`${CARD} relative w-full max-w-[640px]`}>
        <CardHead title="Tạo tem mới" sub={`Dòng này đang có ${v.daIn ? `${v.daIn} tem` : "chưa có tem"}. Tem mới in kèm, không thay tem cũ.`}>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Đóng" className="flex h-10 w-10 items-center justify-center rounded-xl text-[#C3CDDB] hover:bg-white/10 hover:text-white">
            <IconX size={20} />
          </button>
        </CardHead>
        <div className="p-4 sm:p-5">
          <div className="text-[22px] leading-tight text-black">
            <SapCode code={v.ma} />
          </div>
          <div className="text-[14px] text-[#3F4A44]">{v.ten}</div>
          <datalist id="kho-ncc-list">
            {nccList.map((x) => (
              <option key={x.khoa} value={x.ten}>
                {x.ma}
              </option>
            ))}
          </datalist>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Field label="Số tem">
              <input value={copies} onChange={(e) => setCopies(e.target.value)} inputMode="numeric" autoFocus className={INPUT} />
            </Field>
            <Field label={`Số lượng mỗi tem${v.dvt ? ` (${v.dvt})` : ""}`}>
              <input value={soLuong} onChange={(e) => setSoLuong(e.target.value)} inputMode="decimal" placeholder="Gợi ý khi quét nhập" className={INPUT} />
            </Field>
            <Field label="Kệ">
              <select
                value={keRow ? keRow.viTri : ke}
                onChange={(e) => {
                  setKe(e.target.value);
                  setTang(null);
                  setO(null);
                  setDoiViTri(true);
                }}
                className={INPUT}
              >
                <option value="">Chưa có vị trí</option>
                {ke && !keRow && <option value={ke}>{ke}</option>}
                {viTriList.map((x) => (
                  <option key={x.id} value={x.viTri}>
                    {x.viTri}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Ngày nhập">
              <NgayInput value={ngay} onChange={setNgay} className={`${INPUT} w-full`} aria-label="Ngày nhập" />
            </Field>
            <Field label="Nhà cung ứng">
              <input list="kho-ncc-list" value={nccTen} onChange={(e) => setNccTen(e.target.value)} placeholder="Tên NCU" className={INPUT} />
            </Field>
            <Field label="Mã NCU">
              <input value={nccMa} onChange={(e) => setNccMa(e.target.value)} placeholder="VD 41000012" inputMode="numeric" className={INPUT} />
            </Field>
            <Field label="Màu">
              <input value={mau} onChange={(e) => setMau(e.target.value)} placeholder="VD 14-3803 TPG" className={INPUT} />
            </Field>
            <Field label="Ghi chú">
              <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="VD mẫu 568-28A" className={INPUT} />
            </Field>
          </div>
          {ke && (
            <div className="mt-4 rounded-xl border border-[#E3E8E5] p-3.5">
              <TangOPicker
                key={ke}
                ke={keRow || { viTri: ke, tangMax: 0, oMax: 0 }}
                tang={tang}
                o={o}
                onChange={(t, x) => {
                  setTang(t);
                  setO(x);
                  setDoiViTri(true);
                }}
                color="#0B6B3A"
                size="md"
                ketQua={viTri}
              />
            </div>
          )}
          {errors.length > 0 && <p className="mt-3 text-[13px] font-semibold text-[#C2410C]">{errors.join(". ")}.</p>}
          {saveError && <p className="mt-3 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">{saveError}</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button type="button" onClick={onClose} disabled={saving} className={BTN_LINE}>
              Huỷ
            </button>
            <button type="button" onClick={save} disabled={!!errors.length || saving} className={BTN_MAIN}>
              {saving && <IconLoader2 size={18} className="animate-spin" />} Tạo {Number.isInteger(n) && n > 0 ? n : ""} tem
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[12.5px] font-medium text-[#5B6660]">{label}</span>
      {children}
    </label>
  );
}
