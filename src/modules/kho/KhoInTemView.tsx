"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconAlertTriangle, IconChevronDown, IconChevronRight, IconCircleCheck, IconLoader2 } from "@tabler/icons-react";
import { ImportRow, Tem, TemStats, VatTu, VatTuLoc, ViTri, fetchTemTheoNguon, fetchTems, fetchViTri, importBatch, nhomVatTu, tachViTri, tenNhomVt, thangText, thuocKe, viTriKey } from "./khoApi";
import { ParsedRow, downloadTemplate, parseTemExcel } from "./khoExcel";
import { layDoanNcu } from "./khoDoanNcu";
import KhoInTemDanhMuc, { DA_IN_TEN, LocFilter, MAX_CHON, TT_TEN, TaoTemModal, temRowOf } from "./KhoInTemDanhMuc";
import { NhapThucTeModal } from "./KhoInTemNhapSo";
import { BTN_LINE, BTN_MAIN, CARD, CardHead, SOFT, SelectBox, TD, TH, TONE, Tile } from "./KhoWebUi";
import {
  KHO_TEM,
  KhoTem,
  LabelData,
  PrintSettings,
  PrintSetup,
  arrangeForPrint,
  labelDateText,
  doiKhoTem,
  loadPrintSetup,
  pageSizeMm,
  printLabels,
  savePrintSetup,
  settingsOf,
  svgTheoKho,
  temLabelSvg,
} from "./temLabel";

const todayVN = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const origin = () => (typeof window === "undefined" ? "" : window.location.origin);
const PREVIEW_PAGES = 4;
const num = (n: number) => n.toLocaleString("vi-VN");

// Thứ tự in mặc định: đợt in cũ trước, trong 1 đợt theo dòng Excel — rồi arrangeForPrint xếp xen kẽ để 2 tem cùng hàng khác mã.
const printOrder = (a: Tem, b: Tem) =>
  a.createdAt.localeCompare(b.createdAt) || a.batchId.localeCompare(b.batchId) || a.rowNo - b.rowNo || a.copyNo - b.copyNo;

// Tab "In tem" — gọn còn 2 bước (27/10/2026): (1) chọn vật tư cần in — tích dòng trong danh mục tồn kho, hoặc tải file Excel
// theo mẫu; (2) In tem ở cột phải: dòng đã có tem in đúng mọi tem của dòng đó (không tạo trùng), dòng chưa có tem tự tạo
// 1 tem theo danh mục khi bấm In (hỏi lại trước). Tem vừa tạo bằng file Excel / "Tạo tem mới" được chọn sẵn để in. In lại
// 1 tem lẻ: tab Tồn kho. Cột phải còn khổ in (công tắc Theo máy in ⇄ Gốc), thống kê, ghi chú.
type Source = "danh-muc" | "excel";
const SOURCE_KEY = "kho.inTemSource";

// Ô "Đã chọn" theo bộ lọc đang xem (27/10/2026) — cùng cách máy chủ đếm 3 ô kia: kệ theo vị trí hiện tại của tem; nhóm hàng,
// tháng nhập, NCU theo thông tin trên tem; tình trạng thông tin theo dòng tồn kho tạo ra tem. Dòng sẽ tạo tem mới xét theo
// chính dòng đó (tem mới mang vị trí, ngày nhập, NCU của dòng).
const keyU = (s: string) => s.trim().toUpperCase();
const ttOf = (v: VatTu) => (v.ngayNhap ? "ngay" : v.nccTen.trim() && v.mau.trim() ? "nccmau" : "thieu");
const trongKe = (viTri: string, ke: string) => (ke === "-" ? !viTri.trim() : thuocKe(viTri, ke));
// Tầng / ô đang lọc ("0" = chưa ghi) — cùng cách máy chủ tách vị trí.
const khopTangO = (viTri: string, f: LocFilter) => {
  if (!f.ke || f.ke === "-" || (!f.tang && !f.o)) return true;
  const c = tachViTri(viTri);
  return (!f.tang || (c.tang || 0) === Number(f.tang)) && (!f.o || (c.o || 0) === Number(f.o));
};
const nccKhop = (ma: string, ten: string, f: LocFilter) => (f.nccMa ? ma === f.nccMa : f.nccTen ? keyU(ten) === keyU(f.nccTen) : true);
function temKhop(t: Tem, f: LocFilter, dongCua: Map<string, VatTu>) {
  if (f.daIn === "chua") return false;
  if (f.ke && !trongKe(t.viTri, f.ke)) return false;
  if (!khopTangO(t.viTri, f)) return false;
  if (f.nhom && nhomVatTu(t.labelCode) !== f.nhom) return false;
  if (f.thang && !t.labelDate.startsWith(f.thang)) return false;
  if (!nccKhop(t.nccMa, t.nhaCungCap, f)) return false;
  if (f.tt) {
    const v = dongCua.get(t.nguonKey);
    if (!v || ttOf(v) !== f.tt) return false;
  }
  return true;
}
function dongKhop(v: VatTu, f: LocFilter) {
  if (f.daIn === "roi") return false;
  if (f.ke && !trongKe(v.viTri || "", f.ke)) return false;
  if (!khopTangO(v.viTri || "", f)) return false;
  if (f.nhom && nhomVatTu(v.ma) !== f.nhom) return false;
  if (f.thang && !(v.ngayNhap || todayVN()).startsWith(f.thang)) return false;
  if (!nccKhop(v.nccMa, v.nccTen, f)) return false;
  if (f.tt && ttOf(v) !== f.tt) return false;
  return true;
}
// Nghĩa 4 ô thống kê (ghi ở thẻ Ghi chú, màu chữ theo màu ô).
const O_THONG_KE: [string, keyof typeof TONE, string][] = [
  ["Mã có tem", "blue", "số mã SAP có tem ở kệ / bộ lọc đang chọn (1 mã tính 1, dù nhiều cây / nhiều tem; theo vị trí hiện tại của tem), kể cả mã đã về 0. Không lọc thì là cả kho."],
  ["Tem đã chọn", "green", "số tem đã tích để in nằm trong bộ lọc đang xem. Tổng số sẽ in (kể cả kệ khác) ghi trên nút In."],
  ["Mã trong kho", "amber", "mã có ít nhất 1 tem đã nhập kho và còn hàng. Tem tồn đầu được ghi sẵn là đã nhập."],
  ["Mã chưa nhập", "red", "mã chỉ có tem đã tạo, chưa quét nhập kho trên điện thoại, việc thủ kho còn phải làm."],
];
// Dòng chữ trên 4 ô thống kê: "Theo bộ lọc: K1, nhóm SL, …".
function locNhan(f: LocFilter, loc: VatTuLoc) {
  const p: string[] = [];
  if (f.ke) p.push(f.ke === "-" ? "chưa có vị trí" : [f.ke, f.tang && (f.tang === "0" ? "chưa ghi tầng" : `T${f.tang}`), f.o && (f.o === "0" ? "chưa ghi ô" : `Ô${f.o}`)].filter(Boolean).join(" "));
  if (f.nhom) p.push(`nhóm ${tenNhomVt(f.nhom)}`);
  if (f.thang) p.push(thangText(f.thang).toLowerCase());
  if (f.nccMa || f.nccTen) {
    const v = f.nccMa ? `m:${f.nccMa}` : `t:${f.nccTen}`;
    p.push(loc.nccs.find((x) => x.value === v)?.ten || f.nccMa || f.nccTen || "");
  }
  if (f.tt) p.push(TT_TEN[f.tt].toLowerCase());
  if (f.daIn) p.push(DA_IN_TEN[f.daIn].toLowerCase());
  return p;
}

export default function KhoInTemView({ onGoDanhMuc }: { onGoDanhMuc: () => void }) {
  const [source, setSource] = useState<Source>("danh-muc");
  const [file, setFile] = useState<{ name: string; rows: ParsedRow[]; unknownHeaders: string[] } | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [viTriList, setViTriList] = useState<ViTri[]>([]);
  const [stats, setStats] = useState<TemStats | null>(null);
  // Bộ lọc + số đếm của bảng danh mục (ô thống kê theo bộ lọc).
  const [locTk, setLocTk] = useState<{ loc: VatTuLoc; f: LocFilter } | null>(null);
  const onLoc = useCallback((loc: VatTuLoc, f: LocFilter) => setLocTk({ loc, f }), []);
  // Chọn để in: các dòng danh mục đã tích + tem vừa tạo (file Excel / Tạo tem mới); temCache = tem đã có của từng dòng.
  const [picked, setPicked] = useState<Map<string, VatTu>>(new Map());
  const [extra, setExtra] = useState<Map<string, Tem>>(new Map());
  const [temCache, setTemCache] = useState<Map<string, Tem[]>>(new Map());
  const [temErr, setTemErr] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [taoTem, setTaoTem] = useState<VatTu | null>(null);
  // Nhập số thực tế 1 dòng ngay trên web (13/11/2026): menu ⋮ của dòng hoặc nút ở cột phải khi chọn đúng 1 dòng.
  const [nhapSo, setNhapSo] = useState<VatTu | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printErr, setPrintErr] = useState<string | null>(null);
  const [setup, setSetup] = useState<PrintSetup>(() => loadPrintSetup());
  const settings = settingsOf(setup);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  const loadMeta = useCallback(() => {
    fetchViTri()
      .then(setViTriList)
      .catch(() => setViTriList([]));
    fetchTems({ limit: 1 })
      .then((r) => setStats(r.stats))
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadMeta();
  }, [loadMeta]);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- nhớ cách chọn vật tư dùng lần trước trên máy này
      if (localStorage.getItem(SOURCE_KEY) === "excel") setSource("excel");
    } catch {}
  }, []);
  const changeSource = (v: Source) => {
    setSource(v);
    setSavedMsg(null);
    try {
      localStorage.setItem(SOURCE_KEY, v);
    } catch {}
  };

  // Sửa số "Theo máy in" (số tem mỗi hàng dùng chung 2 setup) và công tắc Theo máy in ⇄ Gốc — máy nhớ cả hai.
  const saveSetup = (next: PrintSetup) => {
    setSetup(next);
    savePrintSetup(next);
  };
  const updateSettings = (patch: Partial<PrintSettings>) => saveSetup({ ...setup, may: { ...setup.may, ...patch } });
  const setGoc = (goc: boolean) => saveSetup({ ...setup, goc });
  const setKho = (kho: KhoTem) => saveSetup(doiKhoTem(setup, kho));

  async function onPick(f: File | undefined) {
    if (!f) return;
    setParsing(true);
    setParseError(null);
    setSaveError(null);
    setSavedMsg(null);
    try {
      const r = await parseTemExcel(f);
      if (!r.rows.length) throw new Error("File không có dòng dữ liệu nào bên dưới dòng tiêu đề");
      setFile({ name: f.name, ...r });
    } catch (e) {
      setFile(null);
      setParseError(e instanceof Error ? e.message : "Không đọc được file");
    } finally {
      setParsing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  // Vị trí trong file chưa có trong danh mục → lưu xong sẽ tự thêm vào tab Vị trí kho (chỉ đánh dấu, không chặn).
  const knownViTri = useMemo(() => new Set(viTriList.map((v) => viTriKey(v.viTri))), [viTriList]);
  const fileStats = useMemo(() => {
    const rows = file?.rows || [];
    return {
      rows: rows.length,
      labels: rows.reduce((n, r) => n + (r.errors.length ? 0 : r.copies), 0),
      errors: rows.filter((r) => r.errors.length).length,
      warnings: rows.filter((r) => !r.errors.length && r.warnings.length).length,
    };
  }, [file]);

  // Tem vừa tạo (file Excel / Tạo tem mới) được chọn sẵn để in.
  const chonTem = (tems: Tem[]) =>
    setExtra((prev) => {
      const next = new Map(prev);
      tems.forEach((t) => next.set(t.id, t));
      return next;
    });

  async function save() {
    if (!file || fileStats.errors || !fileStats.labels || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      // Dòng trống NCU: điền NCU của mã đó (danh mục / tem đang có) hoặc đoán theo tên — tem nào cũng phải có NCU.
      const doan = file.rows.some((r) => !r.nhaCungCap.trim() && !(r.nccMa || "").trim()) ? await layDoanNcu() : null;
      let soDoan = 0;
      const rows = file.rows.map((r) => {
        const row: Partial<ParsedRow> = { ...r };
        delete row.errors;
        delete row.warnings;
        const d = doan && !r.nhaCungCap.trim() && !(r.nccMa || "").trim() ? doan(`${r.sapCode}${r.maHang}${r.code}`.toUpperCase(), r.tenVatTu, r.extra["Nhóm hàng"] || "") : null;
        if (d) {
          soDoan++;
          row.nhaCungCap = d.ten;
          row.nccMa = d.ma;
        }
        return row as ImportRow;
      });
      const r = await importBatch(file.name, rows);
      chonTem(r.tems);
      setConfirm(false);
      setSavedMsg(
        `Đã lưu ${r.tems.length} tem từ ${file.name}. Cả ${r.tems.length} tem đã được chọn sẵn để in.` +
          (soDoan ? ` ${soDoan} dòng trống nhà cung ứng đã được điền theo mã đã biết hoặc đoán theo tên.` : "")
      );
      setFile(null);
      loadMeta();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setSaving(false);
    }
  }

  // ---- Chọn dòng danh mục ----
  const onPickRows = useCallback((rows: VatTu[], on: boolean) => {
    setConfirm(false);
    setPicked((prev) => {
      const next = new Map(prev);
      rows.forEach((v) => (on ? next.set(v.khoa, v) : next.delete(v.khoa)));
      return next;
    });
  }, []);
  const boChon = () => {
    setPicked(new Map());
    setExtra(new Map());
    setConfirm(false);
    setPrintErr(null);
  };

  // Lấy tem đã có của các dòng vừa tích (dòng có tem mà chưa lấy).
  const pickedRows = useMemo(() => [...picked.values()], [picked]);
  const canLay = pickedRows.filter((v) => v.daIn > 0 && !temCache.has(v.khoa)).map((v) => v.khoa);
  const layKey = canLay.join("|");
  useEffect(() => {
    if (!layKey) return;
    let live = true;
    const keys = layKey.split("|");
    (async () => {
      try {
        const got: Tem[] = [];
        for (let i = 0; i < keys.length; i += MAX_CHON) got.push(...(await fetchTemTheoNguon(keys.slice(i, i + MAX_CHON))));
        if (!live) return;
        setTemCache((prev) => {
          const next = new Map(prev);
          keys.forEach((k) => next.set(k, got.filter((t) => t.nguonKey === k)));
          return next;
        });
        setTemErr(null);
      } catch (e) {
        if (live) setTemErr(e instanceof Error ? e.message : "Không lấy được tem của các dòng đã chọn");
      }
    })();
    return () => {
      live = false;
    };
  }, [layKey]);

  // ---- Trang in ----
  const choLay = canLay.length > 0;
  const dongMoi = pickedRows.filter((v) => (temCache.get(v.khoa)?.length ?? v.daIn) === 0);
  const temCo = useMemo(() => {
    const m = new Map<string, Tem>();
    pickedRows.forEach((v) => temCache.get(v.khoa)?.forEach((t) => m.set(t.id, t)));
    extra.forEach((t, id) => m.set(id, t));
    return [...m.values()];
  }, [pickedRows, temCache, extra]);
  const tongTem = temCo.length + dongMoi.length;
  // 4 ô thống kê: theo bộ lọc của bảng danh mục; không lọc gì (hoặc đang ở cách tải file Excel) thì cả kho.
  const locDang = source === "danh-muc" ? locTk : null;
  const coLoc = !!locDang && Object.values(locDang.f).some(Boolean);
  // 28/11/2026: 3 ô Tổng / Trong kho / Chưa nhập đếm theo mã SAP (1 mã tính 1) trong các tem khớp bộ lọc; "Đã chọn" vẫn là số tem sẽ in.
  const tk = locDang
    ? { total: locDang.loc.tem.maTong, trongKho: locDang.loc.tem.maTrongKho, chuaNhap: locDang.loc.tem.maChuaNhap }
    : stats && { total: stats.maBanGhi, trongKho: stats.maTrongKho, chuaNhap: stats.maChuaNhap };
  const daChon = useMemo(() => {
    if (!coLoc || !locDang) return tongTem;
    const dongCua = new Map(pickedRows.map((v) => [v.khoa, v]));
    return temCo.filter((t) => temKhop(t, locDang.f, dongCua)).length + dongMoi.filter((v) => dongKhop(v, locDang.f)).length;
  }, [coLoc, locDang, pickedRows, temCo, dongMoi, tongTem]);
  const ordered = useMemo(() => arrangeForPrint([...temCo].sort(printOrder), settings.perRow), [temCo, settings.perRow]);
  const pages = useMemo(() => {
    const out: LabelData[][] = [];
    for (let i = 0; i < ordered.length; i += settings.perRow) out.push(ordered.slice(i, i + settings.perRow));
    return out;
  }, [ordered, settings.perRow]);
  const page = pageSizeMm(settings);
  const sizeText = `Tem ${KHO_TEM[settings.kho].ten}, trang ${page.w} × ${page.h} mm${settings.perRow === 2 ? `, khe ${settings.gapMm} mm` : ""}, ${setup.goc ? "gốc" : "theo máy in"}`;
  const testPage: LabelData[] = (
    ordered.length >= settings.perRow
      ? ordered
      : [
          { id: "INTHU001", labelCode: "P12SN3AK35", labelDate: todayVN(), tenVatTu: 'DLL585+2MM FOAM+WP TRICOT_19-0912_56"', mau: "CHOCOLATE BROWN, 19-0912 TPX" },
          { id: "INTHU002", labelCode: "P12SN3BV76", labelDate: todayVN(), tenVatTu: 'NYLEX_BLACK_54"', mau: "BLACK" },
        ]
  ).slice(0, settings.perRow);
  const openSettings = () => {
    setSettingsOpen(true);
    setTimeout(() => settingsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  };

  // In: dòng chưa có tem → hỏi lại, tạo 1 tem / dòng theo danh mục rồi in cả tem có sẵn lẫn tem vừa tạo.
  async function inTem() {
    if (!tongTem || choLay || printing) return;
    if (dongMoi.length && !confirm) {
      setConfirm(true);
      return;
    }
    setPrinting(true);
    setPrintErr(null);
    let moi: Tem[] = [];
    try {
      for (let i = 0; i < dongMoi.length; i += MAX_CHON) {
        const r = await importBatch(
          "Danh mục vật tư",
          dongMoi.slice(i, i + MAX_CHON).map((v, j) => temRowOf(v, j + 1))
        );
        moi = moi.concat(r.tems);
      }
      printLabels(arrangeForPrint([...temCo, ...moi].sort(printOrder), settings.perRow), settings, origin());
      setConfirm(false);
    } catch (e) {
      setPrintErr(e instanceof Error ? e.message : "Không tạo được tem mới");
    } finally {
      // Tem đã tạo (kể cả khi lỗi giữa chừng) ghi vào tem của dòng — bấm In lại không tạo trùng.
      if (moi.length) {
        setTemCache((prev) => {
          const next = new Map(prev);
          const keys = new Set(moi.map((t) => t.nguonKey));
          keys.forEach((k) => next.set(k, moi.filter((t) => t.nguonKey === k)));
          return next;
        });
        setReloadKey((k) => k + 1);
        loadMeta();
      }
      setPrinting(false);
    }
  }

  // Tạo tem mới cho 1 dòng (⋮): tem mới được chọn sẵn để in; dòng đó lấy lại danh sách tem.
  function afterTaoTem(v: VatTu, tems: Tem[]) {
    setTaoTem(null);
    chonTem(tems);
    setConfirm(false);
    setTemCache((prev) => {
      const next = new Map(prev);
      next.delete(v.khoa);
      return next;
    });
    setSavedMsg(`Đã tạo ${tems.length} tem mới cho ${v.ma}. Tem mới đã được chọn sẵn để in.`);
    setReloadKey((k) => k + 1);
    loadMeta();
  }

  function afterNhapSo(v: VatTu, moi: Tem[], tong: number, soTem: number, dv: string) {
    setNhapSo(null);
    if (moi.length) chonTem(moi);
    setConfirm(false);
    setTemCache((prev) => {
      const next = new Map(prev);
      next.delete(v.khoa);
      return next;
    });
    setSavedMsg(
      `Đã nhập kho ${soTem} tem ${v.ma}, tổng ${tong.toLocaleString("vi-VN", { maximumFractionDigits: 3 })} ${dv}.` +
        (moi.length ? ` ${moi.length} tem mới đã được chọn sẵn để in.` : "")
    );
    setReloadKey((k) => k + 1);
    loadMeta();
  }

  // Tiêu đề bước 1 + chọn cách chọn vật tư; cách "Tìm trong danh mục" đặt tiêu đề này đầu thẻ bộ lọc.
  const head = (
    <>
      <CardHead
        n={1}
        title="Chọn vật tư cần in"
        sub={
          source === "danh-muc"
            ? "Tích các dòng cần in. Dòng đã có tem in đúng tem đó, dòng chưa có tem tự tạo khi bấm In."
            : "Tải file Excel theo mẫu, mỗi dòng là một mã tem. Lưu xong, tem mới được chọn sẵn để in."
        }
      >
        <div role="tablist" aria-label="Cách chọn vật tư" className="grid grid-cols-2 gap-1 rounded-xl bg-white/10 p-1">
          {(
            [
              ["danh-muc", "Tìm trong danh mục"],
              ["excel", "Tải file Excel"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={source === id}
              onClick={() => changeSource(id)}
              className={`min-h-9 whitespace-nowrap rounded-lg px-3.5 text-[14px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9BC23C] ${
                source === id ? "bg-white text-[#14233A]" : "text-[#C3CDDB] hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </CardHead>
      {savedMsg && (
        <div className="px-4 sm:px-5">
          <Alert tone="ok" text={savedMsg} />
        </div>
      )}
    </>
  );

  const chonGi = picked.size + extra.size > 0;
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px] 2xl:grid-cols-[minmax(0,1fr)_440px]">
      <div className="min-w-0 space-y-4">
        {/* 1. Chọn vật tư: tích dòng trong danh mục, hoặc tải file Excel */}
        {source === "danh-muc" ? (
          <KhoInTemDanhMuc head={head} picked={picked} onPick={onPickRows} onTaoTem={setTaoTem} onNhapSo={setNhapSo} reloadKey={reloadKey} onLoc={onLoc} onGoDanhMuc={onGoDanhMuc} />
        ) : (
          <section className={`${CARD} overflow-hidden`}>
            {head}
            <div className="p-4 sm:p-5">
              <div className={`${SOFT} p-5`}>
                <h3 className="text-[17px] font-bold">Tải file Excel</h3>
                <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-[#5B6660]">
                  Mỗi dòng là một mã tem; cột &ldquo;Số tem cần in&rdquo; cho biết in mấy tem của mã đó.
                  <br />
                  Mã SAP ghi đủ 10 ký tự (VD P12ST1CO75), hoặc tách 3 cột Mã SAP, Mã hàng, Code.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button type="button" onClick={downloadTemplate} className={BTN_LINE}>
                    Tải file mẫu
                  </button>
                  <button type="button" onClick={() => inputRef.current?.click()} disabled={parsing} className={BTN_MAIN}>
                    {parsing && <IconLoader2 size={18} className="animate-spin" />} Chọn file Excel
                  </button>
                  <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => onPick(e.target.files?.[0])} />
                </div>
              </div>

              {parseError && <Alert tone="err" text={parseError} />}

              {file && (
                <div className="mt-4 overflow-hidden rounded-xl border border-[#E3E8E5]">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[#E3E8E5] bg-[#F7F9F8] px-4 py-2.5 text-[14px]">
                    <span className="font-semibold">{file.name}</span>
                    <span className="text-[#5B6660]">{fileStats.rows} dòng</span>
                    <span className="font-semibold text-[#0B6B3A]">{fileStats.labels} tem</span>
                    {fileStats.errors > 0 && <span className="font-semibold text-[#C2410C]">{fileStats.errors} dòng lỗi</span>}
                    {fileStats.warnings > 0 && <span className="font-semibold text-[#B45309]">{fileStats.warnings} dòng cần xem lại</span>}
                  </div>
                  {file.unknownHeaders.length > 0 && (
                    <p className="border-b border-[#E3E8E5] px-4 py-2 text-[13px] text-[#5B6660]">Cột khác trong file sẽ lưu kèm tem: {file.unknownHeaders.join(", ")}</p>
                  )}
                  <div className="max-h-[320px] overflow-auto">
                    <table className="w-full">
                      <thead className="sticky top-0 bg-white">
                        <tr>
                          {["Dòng", "Mã trên tem", "Ngày tem", "Số tem", "Vật tư", "Vị trí", "Kiểm tra"].map((h) => (
                            <th key={h} className={TH}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {file.rows.map((r) => (
                          <tr key={r.rowNo} className={`border-t border-[#EEF1EF] ${r.errors.length ? "bg-[#FFF5EC]" : r.warnings.length ? "bg-[#FFFAF0]" : ""}`}>
                            <td className={`${TD} text-[#5B6660]`}>{r.rowNo}</td>
                            <td className={`${TD} whitespace-nowrap font-semibold`}>{`${r.sapCode}${r.maHang}${r.code}`}</td>
                            <td className={`${TD} whitespace-nowrap`}>{labelDateText(r.labelDate || todayVN())}</td>
                            <td className={`${TD} font-semibold`}>{r.copies}</td>
                            <td className={`${TD} max-w-[220px] truncate`}>{r.tenVatTu}</td>
                            <td className={`${TD} whitespace-nowrap`}>
                              {r.viTri}
                              {r.viTri && !knownViTri.has(viTriKey(r.viTri)) && (
                                <span className="ml-2 rounded-md bg-[#E8EEF7] px-1.5 py-0.5 text-[12px] font-medium text-[#1F4E8C]">Vị trí mới</span>
                              )}
                            </td>
                            <td className={`${TD} text-[13px]`}>
                              {r.errors.map((m) => (
                                <div key={m} className="font-semibold text-[#C2410C]">
                                  {m}
                                </div>
                              ))}
                              {r.warnings.map((m) => (
                                <div key={m} className="text-[#B45309]">
                                  {m}
                                </div>
                              ))}
                              {!r.errors.length && !r.warnings.length && <IconCircleCheck size={18} className="text-[#0B6B3A]" aria-label="Hợp lệ" />}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E8E5] px-4 py-3">
                    <p className="text-[13px] text-[#5B6660]">
                      {fileStats.errors ? `Sửa ${fileStats.errors} dòng lỗi trong file rồi chọn lại.` : "Mỗi tem được lưu với mã riêng 8 ký tự in trong QR."}
                    </p>
                    <button type="button" onClick={save} disabled={!!fileStats.errors || !fileStats.labels || saving} className={BTN_MAIN}>
                      {saving && <IconLoader2 size={18} className="animate-spin" />} Lưu {fileStats.labels} tem
                    </button>
                  </div>
                  {saveError && (
                    <div className="px-4 pb-4">
                      <Alert tone="err" text={saveError} />
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* 2. In tem */}
      <aside className={`${CARD} overflow-hidden xl:sticky xl:top-[88px]`}>
        <CardHead
          n={2}
          nhat
          title="In tem"
          sub={
            choLay ? (
              "Đang lấy tem của các dòng đã chọn…"
            ) : tongTem ? (
              <>
                <b className="text-white">{num(tongTem)} tem</b>
                {dongMoi.length > 0 && `: ${num(temCo.length)} tem có sẵn, ${num(dongMoi.length)} tem tạo mới khi in`}. Hai tem cùng hàng luôn khác mã khi còn mã khác.
              </>
            ) : (
              "Chưa chọn gì. Tích các dòng vật tư ở bên trái, hoặc tải file Excel."
            )
          }
        />
        <div className="space-y-4 p-4">
          <div className="rounded-xl border border-[#CFE3D6] bg-[#EEF6F1] p-4">
            {chonGi && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[14px] text-[#3F4A44]">
                <span>
                  Đã chọn <b className="text-[#1B2620]">{num(picked.size)} dòng</b>
                  {extra.size > 0 && (
                    <>
                      {" "}
                      và <b className="text-[#1B2620]">{num(extra.size)} tem vừa tạo</b>
                    </>
                  )}
                </span>
                <button type="button" onClick={boChon} disabled={printing} className="min-h-8 rounded-lg px-2 font-medium text-[#5B6660] hover:text-[#C2410C]">
                  Bỏ chọn tất cả
                </button>
              </div>
            )}

            {pages.length > 0 && (
              <div className="mb-3 max-h-[360px] space-y-2 overflow-auto rounded-xl bg-[#DCE8E0] p-2.5">
                {pages.slice(0, PREVIEW_PAGES).map((pg, i) => (
                  <div key={i} className="flex bg-white shadow-[0_1px_2px_rgba(0,0,0,0.12)]" style={{ aspectRatio: `${page.w} / ${page.h}`, gap: `${(settings.gapMm / page.w) * 100}%` }}>
                    {pg.map((t) => (
                      <div
                        key={t.id}
                        className="h-full [&>svg]:h-full [&>svg]:w-full"
                        style={{ width: `${(KHO_TEM[settings.kho].w / page.w) * 100}%` }}
                        dangerouslySetInnerHTML={{ __html: svgTheoKho(temLabelSvg(t, origin()), settings.kho) }}
                      />
                    ))}
                  </div>
                ))}
                {pages.length > PREVIEW_PAGES && <p className="text-center text-[13px] text-[#5B6660]">và {pages.length - PREVIEW_PAGES} trang nữa</p>}
              </div>
            )}
            {dongMoi.length > 0 && !confirm && (
              <p className="mb-3 text-[13.5px] leading-relaxed text-[#3F4A44]">
                Thêm <b>{num(dongMoi.length)} tem mới</b> cho {num(dongMoi.length)} dòng chưa có tem, tạo khi bấm In (không có trong bản xem trước).
              </p>
            )}
            {temErr && <Alert tone="err" text={temErr} />}
            {printErr && <Alert tone="err" text={printErr} />}

            {confirm ? (
              <div className="rounded-xl border border-[#E7C98C] bg-[#FFF8E8] p-3.5">
                <p className="text-[14px] leading-relaxed text-[#5C3D06]">
                  Sẽ tạo <b>{num(dongMoi.length)} tem mới</b> cho {num(dongMoi.length)} dòng chưa có tem (số lượng, NCU, màu, ngày nhập, vị trí theo danh mục;
                  thiếu ngày nhập thì lấy ngày in), rồi in cả {num(tongTem)} tem.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={inTem} disabled={printing} className={`${BTN_MAIN} min-h-11 flex-1`}>
                    {printing && <IconLoader2 size={18} className="animate-spin" />} Tạo {num(dongMoi.length)} tem và in
                  </button>
                  <button type="button" onClick={() => setConfirm(false)} disabled={printing} className={`${BTN_LINE} min-h-11`}>
                    Huỷ
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={inTem} disabled={!tongTem || choLay || printing} className={`${BTN_MAIN} w-full min-h-12 text-[16px]`}>
                {(choLay || printing) && <IconLoader2 size={18} className="animate-spin" />} {tongTem ? `In ${num(tongTem)} tem` : "In tem"}
              </button>
            )}
            {/* Chọn đúng 1 dòng → nhập số thực tế ngay trên web (13/11/2026). */}
            {picked.size === 1 && !confirm && (
              <button
                type="button"
                onClick={() => setNhapSo(pickedRows[0])}
                disabled={printing}
                className={`${BTN_LINE} mt-2 w-full min-h-11 text-[15px]`}
              >
                Nhập số thực tế {pickedRows[0].ma}
              </button>
            )}

            <div ref={settingsRef} className="mt-3 overflow-hidden rounded-xl border border-[#D5DDD8] bg-white">
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-expanded={settingsOpen}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left"
              >
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold">Khổ in theo máy in tem</span>
                  <span className="block text-[13.5px] text-[#5B6660]">{sizeText}</span>
                </span>
                <IconChevronDown size={18} className={`shrink-0 text-[#5B6660] transition-transform ${settingsOpen ? "rotate-180" : ""}`} />
              </button>
              {settingsOpen && (
                <div className="space-y-3 border-t border-[#E3E8E5] px-4 py-3.5">
                  {/* Khổ tem theo cuộn đang lắp (3/11/2026): 50 × 40 cuộn cũ, 70 × 52 cuộn lớn (in xoay trong ô 52 × 70, trang 104 × 70) — tem SAP và tem kệ, máy nhớ. */}
                  <div>
                    <span className="mb-1 block text-[13px] font-semibold text-[#5B6660]">Khổ tem (cuộn đang lắp)</span>
                    <div role="radiogroup" aria-label="Khổ tem" className="grid grid-cols-2 gap-1 rounded-xl bg-[#EEF1EF] p-1">
                      {(Object.keys(KHO_TEM) as KhoTem[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          role="radio"
                          aria-checked={settings.kho === k}
                          onClick={() => setKho(k)}
                          className={`min-h-10 rounded-lg text-[14px] font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/20 ${
                            settings.kho === k ? "bg-[#0B6B3A] text-white" : "text-[#3F4A44] hover:text-[#0B6B3A]"
                          }`}
                        >
                          {KHO_TEM[k].ten} mm
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* Công tắc 2 setup: Theo máy in (sửa được, máy nhớ) ⇄ Gốc (khe 3, không lệch) — máy nhớ vị trí công tắc */}
                  <div role="radiogroup" aria-label="Setup khổ in" className="grid grid-cols-2 gap-1 rounded-xl bg-[#EEF1EF] p-1">
                    {(
                      [
                        [false, "Theo máy in"],
                        [true, "Gốc"],
                      ] as const
                    ).map(([goc, label]) => (
                      <button
                        key={label}
                        type="button"
                        role="radio"
                        aria-checked={setup.goc === goc}
                        onClick={() => setGoc(goc)}
                        className={`min-h-10 rounded-lg text-[14px] font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/20 ${
                          setup.goc === goc ? "bg-[#0B6B3A] text-white" : "text-[#3F4A44] hover:text-[#0B6B3A]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {setup.goc && (
                    <p className="text-[13px] leading-relaxed text-[#5B6660]">
                      Gốc: khe {KHO_TEM[settings.kho].goc} mm, không lệch ngang, không lệch dọc. Chuyển về Theo máy in để sửa số.
                    </p>
                  )}
                  <label className="flex items-center justify-between gap-3 text-[14px]">
                    <span>Số tem mỗi hàng</span>
                    <SelectBox value={String(settings.perRow)} onChange={(v) => updateSettings({ perRow: v === "1" ? 1 : 2 })} label="Số tem mỗi hàng" className="w-28">
                      <option value="2">2 tem</option>
                      <option value="1">1 tem</option>
                    </SelectBox>
                  </label>
                  {(
                    [
                      ["gapMm", "Khe giữa 2 tem (mm)", 0, 20],
                      ["offsetXMm", "Lệch ngang (mm)", -10, 10],
                      ["offsetYMm", "Lệch dọc (mm)", -10, 10],
                    ] as const
                  ).map(([k, label, min, max]) =>
                    k === "gapMm" && settings.perRow === 1 ? null : (
                      <label key={k} className="flex items-center justify-between gap-3 text-[14px]">
                        <span>{label}</span>
                        <input
                          type="number"
                          step={0.5}
                          min={min}
                          max={max}
                          value={settings[k]}
                          disabled={setup.goc}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (isFinite(v)) updateSettings({ [k]: Math.max(min, Math.min(max, v)) } as Partial<PrintSettings>);
                          }}
                          className="min-h-10 w-28 rounded-xl border border-[#D5DDD8] px-3 text-right text-[15px] font-semibold focus:border-[#0B6B3A] focus:outline-none disabled:bg-[#F3F5F4] disabled:text-[#8A948F]"
                        />
                      </label>
                    )
                  )}
                  <p className="text-[13px] leading-relaxed text-[#5B6660]">
                    Đặt khổ giấy {page.w} × {page.h} mm trong cài đặt máy in tem. Ở hộp thoại in chọn Lề: Không và Tỉ lệ: 100%.
                  </p>
                  <button type="button" onClick={() => printLabels(testPage, settings, origin())} className={`${BTN_LINE} w-full min-h-10 text-[14px]`}>
                    In thử 1 trang để căn khổ
                  </button>
                </div>
              )}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[13px] leading-snug text-[#5B6660]">
              {coLoc && locDang ? (
                <>
                  Theo bộ lọc: <b className="font-semibold text-[#1B2620]">{locNhan(locDang.f, locDang.loc).join(", ")}</b>
                </>
              ) : (
                "Toàn kho"
              )}
            </p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-2">
              <Tile label="Mã có tem" value={tk?.total} tone="blue" />
              <Tile label="Tem đã chọn" value={daChon} tone="green" />
              <Tile label="Mã trong kho" value={tk?.trongKho} tone="amber" />
              <Tile label="Mã chưa nhập" value={tk?.chuaNhap} tone="red" />
            </div>
          </div>

          <button type="button" onClick={openSettings} className="flex w-full items-center gap-4 rounded-xl border border-[#E3E8E5] bg-white px-4 py-3.5 text-left hover:bg-[#F8FAF9]">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">Khổ in theo máy in tem</span>
              <span className="block text-[14px] text-[#5B6660]">{sizeText}</span>
            </span>
            <IconChevronRight size={19} className="text-[#5B6660]" />
          </button>

          <div className="rounded-xl border border-[#E3E8E5] bg-white px-4 py-4">
            <h3 className="text-[16px] font-bold">Ghi chú</h3>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[#5B6660] marker:text-[#9AA59E]">
              <li>Tích dòng vật tư rồi bấm In: dòng đã có tem in đúng tem đó, không tạo trùng; dòng chưa có tem tự tạo 1 tem theo danh mục.</li>
              <li>Cần thêm tem cho một dòng (chia cuộn) hoặc sửa số lượng, NCU, màu, ngày nhập: bấm ⋮ cuối dòng, chọn Tạo tem mới.</li>
              <li>In lại một tem lẻ: mục Tồn kho, bấm ⋮ ở tem đó, chọn In lại tem này.</li>
              <li>Số 0 trên tem in có gạch chéo để không nhầm với chữ O; hai tem cùng hàng luôn khác mã.</li>
            </ul>
            <h3 className="mt-4 border-t border-[#EEF1EF] pt-3.5 text-[16px] font-bold">Các ô thống kê</h3>
            <dl className="mt-2 space-y-1.5 text-[14px] leading-relaxed text-[#5B6660]">
              {O_THONG_KE.map(([ten, tone, nghia]) => (
                <div key={ten}>
                  <dt className="inline font-semibold" style={{ color: TONE[tone].fg }}>
                    {ten}:{" "}
                  </dt>
                  <dd className="inline">{nghia}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2.5 text-[13.5px] leading-relaxed text-[#5B6660]">
              Tổng tem = Trong kho + Chưa nhập + tem đã xuất hết. Tổng tem nhiều hơn số dòng trong danh sách là kệ có tem ngoài danh mục (tem từ file Excel,
              tem chuyển từ kệ khác sang) hoặc một dòng có nhiều tem.
            </p>
          </div>
        </div>
      </aside>

      {nhapSo && (
        <NhapThucTeModal
          v={nhapSo}
          onClose={() => setNhapSo(null)}
          onSaved={(moi, tong, soTem, dv) => afterNhapSo(nhapSo, moi, tong, soTem, dv)}
          onDoi={() => {
            // Quay về đầu 1 tem (26/11/2026): tem của dòng + tồn đổi → tải lại, khung vẫn mở.
            setTemCache((prev) => {
              const next = new Map(prev);
              next.delete(nhapSo.khoa);
              return next;
            });
            setReloadKey((k) => k + 1);
            loadMeta();
          }}
        />
      )}
      {taoTem && <TaoTemModal v={taoTem} viTriList={viTriList} onClose={() => setTaoTem(null)} onSaved={(tems) => afterTaoTem(taoTem, tems)} />}
    </div>
  );
}

function Alert({ tone, text }: { tone: "ok" | "err"; text: string }) {
  const ok = tone === "ok";
  return (
    <div className={`mt-4 flex items-start gap-2.5 rounded-xl px-4 py-3 text-[14px] ${ok ? "bg-[#EAF5EE] text-[#08572F]" : "bg-[#FFF5EC] text-[#9A3412]"}`}>
      {ok ? <IconCircleCheck size={18} className="mt-px shrink-0" /> : <IconAlertTriangle size={18} className="mt-px shrink-0" />}
      <span>{text}</span>
    </div>
  );
}
