"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { IconChevronDown, IconChevronRight, IconFileSpreadsheet, IconFileUpload, IconLoader2, IconRefresh } from "@tabler/icons-react";
import { BO_PHAN_TEN, TdChiTiet, TdLoc, TdMa, TdSo, TdTong, TdTt, boPhanSo, fetchTienDoChiTiet, fetchTienDoVtm, fmtDateTime, fmtQty, guiTienDoVtm } from "./khoApi";
import { CODE } from "./khoFonts";
import { chiaDot, docFileTienDo } from "./khoVtmTdExcel";
import { Bao, Spin } from "./KhoPhieuXuatView";
import { BTN_LINE, BTN_MAIN, BoPhanLoc, BoPhanPill, CARD, CardHead, FilterSelect, SearchBox, TD, TH, NgayInput } from "./KhoWebUi";
import { OBc as Tile } from "./KhoBcUi"; // ô số kiểu báo cáo mới (20/11/2026)

// Tiến độ VTM (6/11/2026): file VTM hằng tuần (THÔNG TIN VTM W45-L1…) tải ở link /chung-tu (taiDuoc), xem ở link đó + web kho.
// Mỗi SO / mã SAP: tình trạng theo cột ETA VT của file (OK / đang về ngày / CTT / CXL), chứng từ NCU đã tải, đã nhập kho + tồn
// (chung của mã), yêu cầu xuất của đúng SO (đã tạo / đã duyệt / đã xuất). 2 tab Theo SO / Theo mã, lọc, mở chi tiết, Excel.

const ngayVn = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? `${Number(s.slice(8, 10))}.${Number(s.slice(5, 7))}.${s.slice(0, 4)}` : s || "");
const ngayNgan = (s: string) => (/^\d{4}-\d{2}-\d{2}/.test(s) ? `${Number(s.slice(8, 10))}.${Number(s.slice(5, 7))}` : s);
const TT: Record<TdTt, { ten: string; mau: string; nen: string; chu: string }> = {
  OK: { ten: "OK", mau: "#0E7A43", nen: "#E5F3EA", chu: "#0B6B3A" },
  DANG_VE: { ten: "Đang về", mau: "#2F6FB7", nen: "#EAF1FB", chu: "#1D4F91" },
  CTT: { ten: "CTT", mau: "#D97706", nen: "#FDF1DC", chu: "#9A5B06" },
  CXL: { ten: "CXL", mau: "#B42318", nen: "#FCEAE6", chu: "#B42318" },
  CHUA: { ten: "Chưa ghi", mau: "#A7B0AB", nen: "#EEF1EF", chu: "#5B6660" },
};
const TT_THU_TU: TdTt[] = ["OK", "DANG_VE", "CTT", "CXL", "CHUA"];
function TtPill({ tt, ngay }: { tt: TdTt; ngay?: string }) {
  const c = TT[tt];
  return (
    <span className="inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-[12.5px] font-semibold" style={{ background: c.nen, color: c.chu }}>
      {tt === "DANG_VE" && ngay ? `Về ${ngayNgan(ngay)}` : c.ten}
    </span>
  );
}
// Thanh tình trạng các dòng của 1 SO / 1 mã.
function TtThanh({ d }: { d: { ok: number; dangVe: number; ctt: number; cxl: number; chua: number } }) {
  const ds: [TdTt, number][] = [
    ["OK", d.ok],
    ["DANG_VE", d.dangVe],
    ["CTT", d.ctt],
    ["CXL", d.cxl],
    ["CHUA", d.chua],
  ];
  const tong = ds.reduce((n, [, v]) => n + v, 0) || 1;
  const chu = ds.filter(([, v]) => v > 0).map(([k, v]) => `${TT[k].ten} ${v}`);
  return (
    <div className="min-w-[150px]">
      <span className="flex h-2 overflow-hidden rounded-full bg-[#E6ECE8]">
        {ds.map(([k, v]) => (v ? <span key={k} style={{ width: `${(v / tong) * 100}%`, background: TT[k].mau }} /> : null))}
      </span>
      <span className="mt-1 block text-[12.5px] text-[#3F4A44]">{chu.join(", ")}</span>
    </div>
  );
}
const phan = (a: number, b: number) => (
  <span className={`tabular-nums ${a ? "font-semibold text-[#1B2620]" : "text-[#8A948F]"}`}>
    {a}/{b}
  </span>
);
// 4 cột bộ phận của 1 dòng (chỉ ô có ghi).
function BoPhan({ d }: { d: TdChiTiet }) {
  const ds = ([["MŨ&TC", d.muTc], ["GC", d.gc], ["PLM", d.plm], ["SOCKBED", d.sockbed]] as [string, string][]).filter(([, v]) => v);
  if (!ds.length) return <span className="text-[#8A948F]">–</span>;
  return (
    <span className="block text-[12.5px] leading-5">
      {ds.map(([k, v]) => (
        <span key={k} className="block whitespace-nowrap">
          <span className="text-[#5B6660]">{k}</span> {ngayVn(v)}
        </span>
      ))}
    </span>
  );
}
const sl = (n: number | null | undefined, dvt?: string) => (n ? `${fmtQty(n)}${dvt ? ` ${dvt}` : ""}` : "");

export default function KhoTienDoVtm({ taiDuoc }: { taiDuoc: boolean }) {
  const [tab, setTab] = useState<"so" | "ma">("so");
  const [loc, setLoc] = useState<TdLoc>({});
  const [q, setQ] = useState("");
  const [data, setData] = useState<TdTong | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dangTai, setDangTai] = useState(false);
  const [mo, setMo] = useState<Record<string, TdChiTiet[] | "dang" | string>>({});
  const [hien, setHien] = useState(200);
  const [gui, setGui] = useState<{ dot: number; tong: number; ten: string } | null>(null);
  const [bao, setBao] = useState<string | null>(null);
  const [excel, setExcel] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Ô tìm: chờ gõ xong 0,4 giây mới lọc.
  useEffect(() => {
    const t = setTimeout(() => setLoc((l) => (l.q === q.trim() ? l : { ...l, q: q.trim() })), 400);
    return () => clearTimeout(t);
  }, [q]);
  const load = useCallback(() => {
    setDangTai(true);
    fetchTienDoVtm(tab, loc)
      .then((r) => {
        setData(r);
        setError(null);
        setMo({});
        setHien(200);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được tiến độ"))
      .finally(() => setDangTai(false));
  }, [tab, loc]);
  useEffect(load, [load]);
  const dat = (k: keyof TdLoc, v: string) => setLoc((l) => ({ ...l, [k]: v }));

  async function moDong(khoa: string) {
    if (mo[khoa]) {
      setMo((m) => {
        const n = { ...m };
        delete n[khoa];
        return n;
      });
      return;
    }
    setMo((m) => ({ ...m, [khoa]: "dang" }));
    try {
      const ds = await fetchTienDoChiTiet(tab, khoa, loc);
      setMo((m) => ({ ...m, [khoa]: ds }));
    } catch (e) {
      setMo((m) => ({ ...m, [khoa]: e instanceof Error ? e.message : "Không tải được" }));
    }
  }

  async function taiFile(f: File) {
    setError(null);
    setBao(null);
    try {
      setGui({ dot: 0, tong: 0, ten: f.name });
      const kq = await docFileTienDo(f);
      const dot = chiaDot(kq.rows);
      if (
        !confirm(
          `Tải ${f.name} (${kq.etaCot}): ${kq.stats.so.toLocaleString("vi-VN")} SO, ${kq.stats.dong.toLocaleString("vi-VN")} dòng vật tư (${kq.stats.ma.toLocaleString("vi-VN")} mã SAP, ${kq.stats.chuaMa.toLocaleString("vi-VN")} dòng chưa có mã)?\n\nSO có trong file sẽ thay hết dòng cũ của SO đó; SO không có trong file giữ nguyên. Danh mục VTM (NCU, màu, ngày về MŨ&TC) cập nhật theo file.`
        )
      ) {
        setGui(null);
        return;
      }
      let danhMuc = 0;
      for (const [i, rows] of dot.entries()) {
        setGui({ dot: i + 1, tong: dot.length, ten: f.name });
        const cuoi = i === dot.length - 1;
        const r = await guiTienDoVtm({ fileName: f.name, rows, cuoi, ...(cuoi ? { etaCot: kq.etaCot, tongSo: kq.stats.so, tongDong: kq.stats.dong } : {}) });
        danhMuc += r.danhMuc;
      }
      setBao(`Đã tải ${f.name}: ${kq.stats.so.toLocaleString("vi-VN")} SO, ${kq.stats.dong.toLocaleString("vi-VN")} dòng. Danh mục VTM cập nhật ${danhMuc.toLocaleString("vi-VN")} dòng có ngày về.`);
      load();
    } catch (e) {
      setError(e instanceof Error ? `Tải file chưa xong: ${e.message}. Các SO đã gửi đã được cập nhật, tải lại file để gửi nốt.` : "Tải file chưa xong");
    } finally {
      setGui(null);
    }
  }

  async function taiExcel() {
    setExcel(true);
    try {
      const [XLSX, ds] = await Promise.all([import("xlsx"), fetchTienDoChiTiet("excel", "", loc)]);
      const rows = ds.map((d) => ({
        SO: d.so,
        "Bộ phận (theo SO)": boPhanSo(d.so) ? BO_PHAN_TEN[boPhanSo(d.so) as "KD" | "CN"] : "",
        Project: d.project,
        Color: d.colorGiay,
        "Mẫu #": d.mauSo,
        SS: d.ss,
        ETD: ngayVn(d.etd),
        Sample: ngayVn(d.sample),
        ClASSIFY: d.classify,
        "Chi tiết": d.chiTiet,
        "Mã SAP": d.ma || `Chưa có mã${d.maGoc ? ` (${d.maGoc})` : ""}`,
        "Tên vật tư": d.moTa,
        NCU: d.nccTen,
        USER: d.user,
        Màu: d.mau,
        Pantone: d.pantone,
        ĐVT: d.dvt,
        "ĐM SX": d.dm,
        "Tình trạng": d.tt === "DANG_VE" ? `Về ${ngayVn(d.etaNgay)}` : TT[d.tt].ten,
        "MŨ&TC": ngayVn(d.muTc),
        GC: ngayVn(d.gc),
        PLM: ngayVn(d.plm),
        SOCKBED: ngayVn(d.sockbed),
        "Ghi chú / bill": d.ghiChu,
        "SL chứng từ": d.buoc?.ctSl || null,
        "Chứng từ": d.buoc?.ct.join(", ") || "",
        "Đã nhập (mã)": d.buoc?.nhap || null,
        "Tồn kho (mã)": d.buoc?.ton || null,
        "Yêu cầu xuất (SO)": d.yc?.tao || null,
        "Đã duyệt": d.yc?.duyet || null,
        "Đã xuất": d.yc?.daXuat || null,
        "Phiếu yêu cầu": d.yc?.phieu.join(", ") || "",
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = [20, 16, 8, 8, 6, 10, 10, 10, 18, 14, 36, 18, 10, 14, 12, 6, 8, 12, 10, 8, 8, 8, 20, 11, 18, 11, 11, 13, 9, 9, 18].map((wch) => ({ wch }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Tiến độ VTM");
      const n = new Date();
      XLSX.writeFile(wb, `Tien do VTM ${n.getDate()}.${n.getMonth() + 1}.${n.getFullYear()}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xuất được Excel");
    } finally {
      setExcel(false);
    }
  }

  const dem = data?.dem;
  const ds = data?.ds || [];
  const coLoc = !!(loc.q || loc.tt || loc.project || loc.ncc || loc.user || loc.classify || loc.etdTu || loc.etdDen || loc.bp);
  const opt = (xs: string[] | undefined) => (xs || []).map((v) => ({ value: v, label: v }));

  return (
    <div className="space-y-4">
      <section className={CARD}>
        <CardHead
          title="Tiến độ vật tư mẫu (VTM)"
          sub={
            data?.file
              ? `File mới nhất ${data.file.fileName} (${data.file.etaCot || "ETA VT"}), ${data.file.soSo.toLocaleString("vi-VN")} SO, ${data.file.by} tải lúc ${fmtDateTime(data.file.at)}. Đang theo dõi ${data.tongDong.toLocaleString("vi-VN")} dòng.`
              : "Chưa có file VTM nào. Tải file THÔNG TIN VTM ở link chứng từ."
          }
        >
          {taiDuoc && (
            <>
              <button type="button" onClick={() => fileRef.current?.click()} disabled={!!gui} className={BTN_MAIN}>
                {gui ? <IconLoader2 size={18} className="animate-spin" /> : <IconFileUpload size={18} />} Tải file VTM
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.xlsm"
                className="hidden"
                aria-label="Chọn file VTM"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) taiFile(f);
                }}
              />
            </>
          )}
          <button type="button" onClick={load} disabled={dangTai} className={BTN_LINE}>
            <IconRefresh size={18} className={dangTai ? "animate-spin" : ""} /> Làm mới
          </button>
          <button type="button" onClick={taiExcel} disabled={excel || !ds.length} className={BTN_LINE}>
            {excel ? <IconLoader2 size={18} className="animate-spin" /> : <IconFileSpreadsheet size={18} />} Tải Excel
          </button>
        </CardHead>
        <div className="space-y-4 p-4 sm:p-5">
          {gui && <Bao>{gui.tong ? `Đang gửi ${gui.ten}: đợt ${gui.dot}/${gui.tong}. Đừng đóng trang.` : `Đang đọc ${gui.ten}…`}</Bao>}
          {bao && <Bao>{bao}</Bao>}
          {error && <Bao loi>{error}</Bao>}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {/* 25/11/2026: bỏ chữ "dòng"; tình trạng đếm theo mã trong từng SO (1 mã trong 1 SO tính 1, dù file ghi nhiều dòng). */}
            <Tile label="Số SO" value={dem?.so} tone="blue" phu="đơn hàng có trong file VTM" />
            <Tile
              label="Mã SAP"
              value={dem?.ma}
              tone="blue"
              phu={dem ? `${(dem.vtChuaMa ?? dem.chuaMa).toLocaleString("vi-VN")} vật tư chưa có mã SAP` : undefined}
              title="Số mã SAP khác nhau trong file (1 mã có ở nhiều SO vẫn tính 1)."
            />
            <Tile
              label="Vật tư đã về (OK)"
              value={dem ? dem.capOk ?? dem.ok : undefined}
              tone="green"
              phu={dem ? `trên ${dem.cap.toLocaleString("vi-VN")} mã cần cho các SO` : undefined}
              title="Mỗi mã SAP trong 1 SO tính 1. Cột ETA VT ghi OK."
            />
            <Tile
              label="Vật tư đang về"
              value={dem ? dem.capDangVe ?? dem.dangVe : undefined}
              tone="blue"
              phu="đã có ngày về (ETA)"
              title="Mỗi mã SAP trong 1 SO tính 1. Cột ETA VT ghi ngày."
            />
            <Tile
              label="Vật tư CTT"
              value={dem ? dem.capCtt ?? dem.ctt : undefined}
              tone="amber"
              phu={dem ? `CXL ${(dem.capCxl ?? dem.cxl).toLocaleString("vi-VN")} mã, chưa ghi ${(dem.capChua ?? dem.chua).toLocaleString("vi-VN")} mã` : undefined}
              title="Mỗi mã SAP trong 1 SO tính 1. Cột ETA VT ghi CTT / CXL / để trống."
            />
            <Tile
              label="Mã có chứng từ NCU"
              value={dem?.maCoCt}
              tone="green"
              phu={dem ? `${dem.maDaNhap.toLocaleString("vi-VN")} mã đã nhập kho / có tồn` : undefined}
              title="Số mã SAP đã có chứng từ nhà cung ứng tải lên web."
            />
            <Tile
              label="Mã đã có yêu cầu xuất"
              value={dem?.capCoYc}
              tone="green"
              phu={dem ? `trên ${dem.cap.toLocaleString("vi-VN")} mã cần cho các SO` : undefined}
              title="Mỗi mã SAP trong 1 SO tính 1."
            />
            <Tile label="Mã đã xuất đủ" value={dem?.capXuatDu} tone="green" phu="đã xuất đủ số yêu cầu cho SO" title="Mỗi mã SAP trong 1 SO tính 1." />
          </div>
        </div>
      </section>

      <section className={CARD}>
        <div className="space-y-3 border-b border-[#E3E8E5] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="mr-2 flex rounded-xl border border-[#D5DDD8] p-0.5" role="tablist" aria-label="Cách xem">
              {(
                [
                  ["so", "Theo SO"],
                  ["ma", "Theo mã SAP"],
                ] as const
              ).map(([k, t]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={tab === k}
                  onClick={() => setTab(k)}
                  className={`min-h-9 rounded-lg px-4 text-[14px] font-semibold ${tab === k ? "bg-[#14233A] text-white" : "text-[#3F4A44]"}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <SearchBox value={q} onChange={setQ} placeholder="Gõ SO, mã SAP, Project, tên vật tư, NCU" className="w-full max-w-[420px]" />
            <BoPhanLoc value={loc.bp || ""} onChange={(v) => dat("bp", v)} />
            {(["", ...TT_THU_TU] as ("" | TdTt)[]).map((k) => (
              <button
                key={k || "all"}
                type="button"
                aria-pressed={(loc.tt || "") === k}
                onClick={() => dat("tt", k)}
                className={`min-h-9 rounded-xl border px-3 text-[13.5px] font-semibold ${(loc.tt || "") === k ? "border-[#14233A] bg-[#F4F6F8] ring-2 ring-[#14233A]/15" : "border-[#D5DDD8] bg-white"}`}
              >
                {k ? TT[k].ten : "Mọi tình trạng"}
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
            <FilterSelect value={loc.project || ""} onChange={(v) => dat("project", v)} label="Project" options={opt(data?.loc.project)} allLabel="Mọi Project" />
            <FilterSelect value={loc.ncc || ""} onChange={(v) => dat("ncc", v)} label="NCU" options={opt(data?.loc.ncc)} allLabel="Mọi NCU" />
            <FilterSelect value={loc.user || ""} onChange={(v) => dat("user", v)} label="Người phụ trách" options={opt(data?.loc.user)} allLabel="Mọi người phụ trách" />
            <FilterSelect value={loc.classify || ""} onChange={(v) => dat("classify", v)} label="Bộ phận" options={opt(data?.loc.classify)} allLabel="Mọi bộ phận" />
            <label className="flex items-center gap-2 text-[13.5px] text-[#3F4A44]">
              ETD từ
              <NgayInput value={loc.etdTu || ""} onChange={(v) => dat("etdTu", v)} className="min-h-10 min-w-0 flex-1 rounded-xl border border-[#D5DDD8] px-2.5" aria-label="ETD từ" />
            </label>
            <label className="flex items-center gap-2 text-[13.5px] text-[#3F4A44]">
              đến
              <NgayInput value={loc.etdDen || ""} onChange={(v) => dat("etdDen", v)} className="min-h-10 min-w-0 flex-1 rounded-xl border border-[#D5DDD8] px-2.5" aria-label="ETD đến" />
            </label>
          </div>
          {coLoc && (
            <button
              type="button"
              onClick={() => {
                setQ("");
                setLoc({});
              }}
              className="text-[13.5px] font-semibold text-[#0B6B3A] hover:underline"
            >
              Bỏ lọc
            </button>
          )}
        </div>
        <div className="max-h-[760px] overflow-auto">
          {tab === "so" ? (
            <BangSo ds={ds.slice(0, hien) as TdSo[]} mo={mo} onMo={moDong} />
          ) : (
            <BangMa ds={ds.slice(0, hien) as TdMa[]} mo={mo} onMo={moDong} />
          )}
          {data && ds.length > hien && (
            <div className="border-t border-[#EEF1EF] px-5 py-3 text-center">
              <button type="button" onClick={() => setHien((n) => n + 300)} className={BTN_LINE}>
                Hiện thêm ({(ds.length - hien).toLocaleString("vi-VN")} {tab === "so" ? "SO" : "mã"} nữa)
              </button>
            </div>
          )}
          {data && !ds.length && (
            <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">{coLoc ? "Không có dòng nào khớp bộ lọc." : "Chưa có dữ liệu. Tải file VTM ở link chứng từ."}</p>
          )}
          {!data && !error && <Spin />}
        </div>
      </section>
    </div>
  );
}

function MoRa({ v, cot, children }: { v: TdChiTiet[] | "dang" | string; cot: number; children: (ds: TdChiTiet[]) => React.ReactNode }) {
  return (
    <tr className="bg-[#F7FAF8]">
      <td colSpan={cot} className="px-4 pb-4 pt-1 sm:px-5">
        {v === "dang" ? (
          <p className="flex items-center gap-2 py-3 text-[14px] text-[#5B6660]">
            <IconLoader2 size={18} className="animate-spin" /> Đang tải
          </p>
        ) : typeof v === "string" ? (
          <Bao loi>{v}</Bao>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E1EAE4] bg-white">{children(v)}</div>
        )}
      </td>
    </tr>
  );
}
const muiTen = (dangMo: boolean) => (dangMo ? <IconChevronDown size={16} className="shrink-0 text-[#5B6660]" /> : <IconChevronRight size={16} className="shrink-0 text-[#5B6660]" />);

function BangSo({ ds, mo, onMo }: { ds: TdSo[]; mo: Record<string, TdChiTiet[] | "dang" | string>; onMo: (k: string) => void }) {
  const cot = ["SO", "Project", "ETD", "Số mã", "Tình trạng các dòng", "Về sớm nhất", "Có chứng từ", "Có tồn kho", "Có YC xuất", "Xuất đủ"];
  return (
    <table className="w-full">
      <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
        <tr>
          {cot.map((h, i) => (
            <th key={h} className={`${TH} ${i === 0 ? "pl-5" : ""} ${i === 3 || i >= 6 ? "text-right" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ds.map((s) => (
          <Fragment key={s.so}>
            <tr onClick={() => onMo(s.so)} className={`cursor-pointer border-t border-[#EEF1EF] ${mo[s.so] ? "bg-[#F7FAF8]" : "hover:bg-[#F8FAF9]"}`}>
              <td className={`${TD} whitespace-nowrap pl-5`}>
                <span className="flex items-center gap-1.5">
                  {muiTen(!!mo[s.so])}
                  <span className={`${CODE} text-[15px] font-bold`}>{s.so}</span>
                  <BoPhanPill bp={boPhanSo(s.so)} />
                </span>
              </td>
              <td className={`${TD} whitespace-nowrap`}>
                {s.project}
                {s.colorGiay && <span className="ml-1.5 text-[13px] text-[#5B6660]">{s.colorGiay}</span>}
                <span className="block text-[12px] text-[#5B6660]">{[s.mauSo, s.ss].filter(Boolean).join(" ")}</span>
              </td>
              <td className={`${TD} whitespace-nowrap`}>{ngayVn(s.etd) || "–"}</td>
              <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                {s.soMa}
                {s.chuaMa > 0 && <span className="block text-[12px] text-[#5B6660]">+{s.chuaMa} chưa mã</span>}
              </td>
              <td className={TD}>
                <TtThanh d={s} />
              </td>
              <td className={`${TD} whitespace-nowrap`}>{s.etaSom ? ngayVn(s.etaSom) : <span className="text-[#8A948F]">–</span>}</td>
              <td className={`${TD} text-right`}>{phan(s.maCoCt, s.soMa)}</td>
              <td className={`${TD} text-right`}>{phan(s.maDaNhap, s.soMa)}</td>
              <td className={`${TD} text-right`}>{phan(s.maCoYc, s.soMa)}</td>
              <td className={`${TD} pr-5 text-right`}>{phan(s.maXuatDu, s.soMa)}</td>
            </tr>
            {mo[s.so] && (
              <MoRa v={mo[s.so]} cot={cot.length}>
                {(rows) => (
                  <table className="w-full">
                    <thead className="bg-[#FAFBFA]">
                      <tr>
                        {["Chi tiết", "Mã SAP", "NCU", "Màu", "ĐM SX", "Tình trạng", "Bộ phận", "Chứng từ", "Đã nhập / tồn của mã", "Yêu cầu xuất SO này", "Ghi chú"].map((h, i) => (
                          <th key={h} className={`${TH} py-2 ${i === 4 ? "text-right" : ""}`}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((d) => (
                        <tr key={d.stt} className="border-t border-[#EEF1EF] align-top text-[13.5px]">
                          <td className={`${TD} py-2`}>
                            {d.chiTiet}
                            {d.classify && <span className="block text-[12px] text-[#5B6660]">{d.classify}</span>}
                          </td>
                          <td className={`${TD} min-w-[220px] py-2`}>
                            {d.ma ? <span className={`${CODE} text-[15px] font-bold`}>{d.ma}</span> : <span className="font-semibold text-[#9A5B06]">Chưa có mã{d.maGoc ? ` (${d.maGoc})` : ""}</span>}
                            <span className="block text-[12.5px] text-[#3F4A44]">{d.moTa}</span>
                          </td>
                          <td className={`${TD} py-2`}>
                            {d.nccTen}
                            {d.user && <span className="block text-[12px] text-[#5B6660]">{d.user}</span>}
                          </td>
                          <td className={`${TD} py-2`}>
                            {d.mau}
                            {d.pantone && <span className="block text-[12px] text-[#5B6660]">{d.pantone}</span>}
                          </td>
                          <td className={`${TD} whitespace-nowrap py-2 text-right tabular-nums`}>{sl(d.dm, d.dvt) || "–"}</td>
                          <td className={`${TD} py-2`}>
                            <TtPill tt={d.tt} ngay={d.etaNgay} />
                          </td>
                          <td className={`${TD} py-2`}>
                            <BoPhan d={d} />
                          </td>
                          <td className={`${TD} py-2`}>
                            {d.buoc?.ctSo ? (
                              <>
                                <span className="whitespace-nowrap font-semibold">{sl(d.buoc.ctSl, d.buoc.ctDvt)}</span>
                                <span className="block max-w-[160px] truncate text-[12px] text-[#5B6660]" title={d.buoc.ct.join(", ")}>
                                  {d.buoc.ct.join(", ")}
                                </span>
                              </>
                            ) : (
                              <span className="text-[#8A948F]">{d.ma ? "Chưa có" : "–"}</span>
                            )}
                          </td>
                          <td className={`${TD} whitespace-nowrap py-2`}>
                            {d.buoc && (d.buoc.nhap || d.buoc.ton) ? (
                              <>
                                <span className="font-semibold">{sl(d.buoc.nhap, d.buoc.dvt) || "0"}</span> / tồn {sl(d.buoc.ton, d.buoc.dvt) || "0"}
                                {d.soSoDung > 1 && <span className="block text-[12px] text-[#5B6660]">dùng chung {d.soSoDung} SO</span>}
                              </>
                            ) : (
                              <span className="text-[#8A948F]">{d.ma ? "Chưa nhập" : "–"}</span>
                            )}
                          </td>
                          <td className={`${TD} min-w-[190px] max-w-[260px] py-2`}>
                            {d.yc ? (
                              <>
                                Yêu cầu <b>{fmtQty(d.yc.tao)}</b>, đã xuất <b>{fmtQty(d.yc.daXuat)}</b>
                                <span className="block text-[12px] text-[#5B6660]">{d.yc.duyet ? `đã duyệt ${fmtQty(d.yc.duyet)}` : "chờ duyệt"}</span>
                                <span className="block truncate text-[12px] text-[#5B6660]" title={d.yc.phieu.join(", ")}>
                                  {d.yc.phieu.join(", ")}
                                </span>
                              </>
                            ) : (
                              <span className="text-[#8A948F]">{d.ma ? "Chưa có" : "–"}</span>
                            )}
                          </td>
                          <td className={`${TD} max-w-[200px] py-2 text-[12.5px] text-[#3F4A44]`}>{[d.ghiChu, d.reservation].filter(Boolean).join("; ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </MoRa>
            )}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

function BangMa({ ds, mo, onMo }: { ds: TdMa[]; mo: Record<string, TdChiTiet[] | "dang" | string>; onMo: (k: string) => void }) {
  const cot = ["Mã SAP", "Tên vật tư", "NCU", "Số SO", "Cần (ĐM SX)", "Tình trạng các dòng", "Về sớm nhất", "Chứng từ", "Tem in", "Đã nhập", "Tồn kho", "Yêu cầu xuất", "Đã xuất"];
  return (
    <table className="w-full">
      <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
        <tr>
          {cot.map((h, i) => (
            <th key={h} className={`${TH} ${i === 0 ? "pl-5" : ""} ${i === 3 || i === 4 || i >= 7 ? "text-right" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ds.map((m) => (
          <Fragment key={m.ma}>
            <tr onClick={() => onMo(m.ma)} className={`cursor-pointer border-t border-[#EEF1EF] ${mo[m.ma] ? "bg-[#F7FAF8]" : "hover:bg-[#F8FAF9]"}`}>
              <td className={`${TD} whitespace-nowrap pl-5`}>
                <span className="flex items-center gap-1.5">
                  {muiTen(!!mo[m.ma])}
                  <span className={`${CODE} text-[15px] font-bold`}>{m.ma}</span>
                </span>
              </td>
              <td className={`${TD} min-w-[220px] text-[13.5px]`}>
                {m.moTa}
                {m.mau && <span className="block text-[12px] text-[#5B6660]">{m.mau}</span>}
              </td>
              <td className={`${TD} text-[13.5px]`}>{m.nccTen}</td>
              <td className={`${TD} text-right tabular-nums`}>{m.soSo}</td>
              <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{sl(m.can, m.dvt) || "–"}</td>
              <td className={TD}>
                <TtThanh d={m} />
              </td>
              <td className={`${TD} whitespace-nowrap`}>{m.etaSom ? ngayVn(m.etaSom) : <span className="text-[#8A948F]">–</span>}</td>
              <td className={`${TD} whitespace-nowrap text-right tabular-nums`} title={m.ctSo ? `${m.ctSo} chứng từ` : undefined}>
                {sl(m.ctSl, m.ctDvt) || <span className="text-[#8A948F]">–</span>}
              </td>
              <td className={`${TD} text-right tabular-nums`}>{m.temIn || <span className="text-[#8A948F]">–</span>}</td>
              <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{sl(m.nhap, m.tonDvt) || <span className="text-[#8A948F]">–</span>}</td>
              <td className={`${TD} whitespace-nowrap text-right font-semibold tabular-nums`}>{sl(m.ton, m.tonDvt) || <span className="font-normal text-[#8A948F]">0</span>}</td>
              <td className={`${TD} whitespace-nowrap text-right tabular-nums`} title={m.soCoYc ? `${m.soCoYc} SO có yêu cầu, đã duyệt ${fmtQty(m.ycDuyet)}` : undefined}>
                {m.ycTao ? fmtQty(m.ycTao) : <span className="text-[#8A948F]">–</span>}
              </td>
              <td className={`${TD} whitespace-nowrap pr-5 text-right tabular-nums`}>{m.daXuat ? fmtQty(m.daXuat) : <span className="text-[#8A948F]">–</span>}</td>
            </tr>
            {mo[m.ma] && (
              <MoRa v={mo[m.ma]} cot={cot.length}>
                {(rows) => (
                  <table className="w-full">
                    <thead className="bg-[#FAFBFA]">
                      <tr>
                        {["SO", "Project", "ETD", "Chi tiết", "ĐM SX", "Tình trạng", "Bộ phận", "Người phụ trách", "Yêu cầu xuất SO", "Ghi chú"].map((h, i) => (
                          <th key={h} className={`${TH} py-2 ${i === 4 ? "text-right" : ""}`}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((d) => (
                        <tr key={`${d.so}-${d.stt}`} className="border-t border-[#EEF1EF] align-top text-[13.5px]">
                          <td className={`${TD} whitespace-nowrap py-2`}>
                            <span className={`${CODE} font-bold`}>{d.so}</span>
                            <BoPhanPill bp={boPhanSo(d.so)} />
                          </td>
                          <td className={`${TD} whitespace-nowrap py-2`}>
                            {d.project} <span className="text-[12px] text-[#5B6660]">{d.colorGiay}</span>
                          </td>
                          <td className={`${TD} whitespace-nowrap py-2`}>{ngayVn(d.etd)}</td>
                          <td className={`${TD} py-2`}>
                            {d.chiTiet}
                            {d.classify && <span className="block text-[12px] text-[#5B6660]">{d.classify}</span>}
                          </td>
                          <td className={`${TD} whitespace-nowrap py-2 text-right tabular-nums`}>{sl(d.dm, d.dvt) || "–"}</td>
                          <td className={`${TD} py-2`}>
                            <TtPill tt={d.tt} ngay={d.etaNgay} />
                          </td>
                          <td className={`${TD} py-2`}>
                            <BoPhan d={d} />
                          </td>
                          <td className={`${TD} py-2`}>{d.user}</td>
                          <td className={`${TD} min-w-[190px] max-w-[260px] py-2`}>
                            {d.yc ? (
                              <>
                                Yêu cầu <b>{fmtQty(d.yc.tao)}</b>, đã xuất <b>{fmtQty(d.yc.daXuat)}</b>
                                <span className="block truncate text-[12px] text-[#5B6660]" title={d.yc.phieu.join(", ")}>
                                  {d.yc.phieu.join(", ")}
                                </span>
                              </>
                            ) : (
                              <span className="text-[#8A948F]">Chưa có</span>
                            )}
                          </td>
                          <td className={`${TD} max-w-[200px] py-2 text-[12.5px] text-[#3F4A44]`}>{[d.ghiChu, d.reservation].filter(Boolean).join("; ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </MoRa>
            )}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
