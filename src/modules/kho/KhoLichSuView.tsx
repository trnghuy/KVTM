"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { IconAlertTriangle, IconChevronDown, IconFileSpreadsheet, IconLoader2 } from "@tabler/icons-react";
import { BcKy, COT_LICH_SU, LICH_SU_TEN, LichSuCot, LichSuDong, LichSuLoai, TemNhieuViTri, fetchLichSu, fetchTemNhieuViTri, fmtQty } from "./khoApi";
import { taiExcelLichSu, taiExcelNhieuViTri } from "./khoBcExcel";
import { KhoKyGon, kyText, kyThangNay } from "./KhoKy";
import { Bao, Spin } from "./KhoPhieuXuatView";
import { BTN_MAIN, CARD, SearchBox, TD, TH } from "./KhoWebUi";

// Mục Tồn kho & vị trí → Lịch sử (26/11/2026): mọi việc trong kỳ (tải chứng từ, phiếu in tem, sửa phiếu, tạo / sửa tem, nhập, xuất,
// chuyển, kiểm kê, điều chỉnh thay tem, yêu cầu xuất, nhận thiếu, tải file danh mục / tồn kho / VTM, sửa kệ) kèm người phụ trách.
// Thiết kế lại cùng ngày (bạn chốt): danh sách chia theo ngày; "Tất cả" = 5 cột gọn (giờ · loại · phụ trách · mã phiếu / tem · nội
// dung 1 câu); chọn 1 loại = đúng các cột của loại đó (COT_LICH_SU) — bảng và Excel giống nhau. Màn hình hiện 300 dòng đầu.
// 26/11/2026: loại "Quay về đầu" (bỏ số nhập sai); khung cảnh báo "Tem ghi nhiều vị trí" (không theo kỳ — tem hiện đang ghi 2 vị trí
// trở lên) + Xuất Excel để chốt 1 vị trí, kho quét cất kệ trên app là tem rời danh sách.
const MAU: Partial<Record<LichSuLoai, { bg: string; fg: string }>> = {
  CHUNG_TU: { bg: "#E8EEF7", fg: "#1F4E8C" },
  PHIEU_IN_TEM: { bg: "#EFE9FB", fg: "#6B46C1" },
  SUA_PHIEU: { bg: "#FFF4E0", fg: "#9A5B00" },
  TAO_TEM: { bg: "#EEF3EF", fg: "#3C5A47" },
  SUA_TEM: { bg: "#FFF4E0", fg: "#9A5B00" },
  NHAP: { bg: "#E6F4EC", fg: "#0E7A43" },
  XUAT: { bg: "#FFF1E6", fg: "#C2410C" },
  CHUYEN: { bg: "#F1F4F8", fg: "#46566B" },
  KIEMKE: { bg: "#E8EEF7", fg: "#1F4E8C" },
  THAY_TEM: { bg: "#F4F4F5", fg: "#52525B" },
  PHIEN_KK: { bg: "#E8EEF7", fg: "#1F4E8C" },
  YEU_CAU: { bg: "#FFF1E6", fg: "#C2410C" },
  NHAN_THIEU: { bg: "#FCEAE6", fg: "#B42318" },
  CHAT_LUONG: { bg: "#FCEAE6", fg: "#B42318" },
  QUAY_VE: { bg: "#FDECEA", fg: "#B42318" },
  DIEU_CHINH: { bg: "#F4F4F5", fg: "#52525B" },
};
const MAU_KHAC = { bg: "#F1F4F8", fg: "#46566B" };
const TRANG = 300;
const O_LOC = "min-h-10 rounded-xl border border-[#D5DDD8] bg-white px-3 text-[14px] text-[#26302B] focus:border-[#0B6B3A] focus:outline-none";
const THU = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

// Giờ UTC trong D1 → ngày / giờ VN.
function vn(luc: string) {
  const d = new Date(Date.parse(luc.includes("T") ? luc : `${luc.replace(" ", "T")}Z`) + 7 * 3600e3);
  if (isNaN(d.getTime())) return { ngay: luc.slice(0, 10), gio: "", thu: "" };
  const iso = d.toISOString();
  return { ngay: iso.slice(0, 10), gio: iso.slice(11, 16), thu: THU[d.getUTCDay()] };
}
const ngayVn = (iso: string) => iso.split("-").reverse().join("/");
const sl = (v: unknown, dvt?: unknown) => (typeof v === "number" ? `${fmtQty(v)}${dvt ? ` ${dvt}` : ""}` : "");

// "Tất cả": 1 câu nội dung dễ đọc cho từng loại.
function cau(r: LichSuDong): string {
  const c = r.ct || {};
  const s = (k: string) => (c[k] == null ? "" : String(c[k]));
  switch (r.loai) {
    case "NHAP":
      return [`Nhập ${sl(c.sl, c.dvt)}`, s("viTri") && `vào ${s("viTri")}`, s("maPhieu") && `· phiếu ${s("maPhieu")}`, s("soCt") && `(chứng từ ${s("soCt")})`].filter(Boolean).join(" ");
    case "XUAT":
      return [`Xuất ${sl(c.sl, c.dvt)}`, s("yeuCau") && `· yêu cầu ${s("yeuCau")}`, s("noiNhan") && `→ ${s("noiNhan")}`, c.tonSau != null && `· còn ${sl(c.tonSau, c.dvt)}`].filter(Boolean).join(" ");
    case "CHUYEN":
      return `${s("tuViTri") || "?"} → ${s("viTri") || "?"}${s("ghiChu") ? ` · ${s("ghiChu")}` : ""}`;
    case "KIEMKE":
      return [`Quét kiểm kê${s("viTri") && ` tại ${s("viTri")}`}`, s("ghiChu") && `· ${s("ghiChu")}`].filter(Boolean).join(" ");
    case "THAY_TEM":
      return s("ghiChu") || `Tem cũ về 0${typeof c.sl === "number" ? ` (${sl(c.sl, c.dvt)})` : ""}`;
    case "QUAY_VE":
      return s("ghiChu") || `Quay về đầu ${sl(c.sl, c.dvt)}`;
    case "DIEU_CHINH":
      return s("ghiChu") || `Điều chỉnh ${typeof c.sl === "number" && c.sl > 0 ? "+" : ""}${sl(c.sl, c.dvt)}`;
    default:
      return r.noiDung;
  }
}
const coTem = (l: LichSuLoai) => ["NHAP", "XUAT", "CHUYEN", "KIEMKE", "THAY_TEM", "SUA_TEM", "QUAY_VE", "DIEU_CHINH"].includes(l);

export default function KhoLichSuView() {
  const [ky, setKy] = useState<BcKy>(kyThangNay);
  const [ds, setDs] = useState<LichSuDong[] | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [loai, setLoai] = useState<LichSuLoai | "">("");
  const [nguoi, setNguoi] = useState("");
  const [q, setQ] = useState("");
  const [hien, setHien] = useState(TRANG);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let huy = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- đổi kỳ: xoá bảng cũ trong lúc tải
    setDs(null);
    setLoi(null);
    fetchLichSu(ky)
      .then((r) => !huy && setDs(r.ds))
      .catch((e) => !huy && setLoi(e instanceof Error ? e.message : "Không tải được lịch sử"));
    return () => {
      huy = true;
    };
  }, [ky]);

  const demLoai = useMemo(() => {
    const m = new Map<LichSuLoai, number>();
    for (const r of ds || []) m.set(r.loai, (m.get(r.loai) || 0) + 1);
    return m;
  }, [ds]);
  const nguois = useMemo(() => [...new Set((ds || []).map((r) => r.nguoi).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [ds]);
  const loc = useMemo(() => {
    const t = q.trim().toUpperCase();
    return (ds || []).filter(
      (r) =>
        (!loai || r.loai === loai) &&
        (!nguoi || r.nguoi === nguoi) &&
        (!t || `${r.doiTuong} ${r.ma} ${r.ten} ${r.noiDung} ${r.viTri} ${r.nguoi} ${Object.values(r.ct || {}).join(" ")}`.toUpperCase().includes(t))
    );
  }, [ds, loai, nguoi, q]);
  // Chia theo ngày (VN) phần đang hiện.
  const ngays = useMemo(() => {
    const out: { ngay: string; thu: string; tong: number; rows: (LichSuDong & { gio: string })[] }[] = [];
    const tong = new Map<string, number>();
    for (const r of loc) {
      const k = vn(r.luc).ngay;
      tong.set(k, (tong.get(k) || 0) + 1);
    }
    for (const r of loc.slice(0, hien)) {
      const v = vn(r.luc);
      let g = out[out.length - 1];
      if (!g || g.ngay !== v.ngay) out.push((g = { ngay: v.ngay, thu: v.thu, tong: tong.get(v.ngay) || 0, rows: [] }));
      g.rows.push({ ...r, gio: v.gio });
    }
    return out;
  }, [loc, hien]);
  const cot: LichSuCot[] | null = loai ? COT_LICH_SU[loai] || [] : null;
  const soCot = cot ? cot.length + 2 : 5;
  const dat = (f: () => void) => {
    f();
    setHien(TRANG);
  };

  async function xuat() {
    setBusy(true);
    try {
      const moTa = [nguoi && `phụ trách ${nguoi}`, q.trim() ? `tìm "${q.trim()}"` : ""].filter(Boolean).join(", ");
      await taiExcelLichSu(ky, loc, moTa, loai || undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className={CARD}>
        <div className="space-y-4 p-4 sm:p-5">
          {/* 1 thanh lọc (26/11/2026 bạn chốt): Kỳ · Từ → đến · Loại việc · Phụ trách · Tìm; dòng dưới: kỳ + số việc khớp + Xuất Excel. */}
          <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Bộ lọc lịch sử">
            <KhoKyGon ky={ky} onChange={(k) => dat(() => setKy(k))} oClass={O_LOC} kyClass="w-[138px]" />
            <select
              value={loai}
              onChange={(e) => dat(() => setLoai(e.target.value as LichSuLoai | ""))}
              className={`${O_LOC} w-[215px] font-semibold`}
              style={loai ? { background: (MAU[loai] || MAU_KHAC).bg, color: (MAU[loai] || MAU_KHAC).fg } : undefined}
              aria-label="Lọc theo loại việc"
            >
              <option value="">Tất cả loại việc{ds ? ` (${ds.length.toLocaleString("vi-VN")})` : ""}</option>
              {(Object.keys(LICH_SU_TEN) as LichSuLoai[])
                .filter((l) => demLoai.get(l) || l === loai)
                .map((l) => (
                  <option key={l} value={l}>
                    {LICH_SU_TEN[l]} ({(demLoai.get(l) || 0).toLocaleString("vi-VN")})
                  </option>
                ))}
            </select>
            <select value={nguoi} onChange={(e) => dat(() => setNguoi(e.target.value))} className={`${O_LOC} w-[190px]`} aria-label="Lọc theo người phụ trách">
              <option value="">Mọi phụ trách{ds ? ` (${nguois.length})` : ""}</option>
              {nguois.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <SearchBox value={q} onChange={(v) => dat(() => setQ(v))} placeholder="Tìm mã phiếu, mã tem, mã SAP, số chứng từ, vị trí…" className="min-w-[140px] flex-1" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13.5px] text-[#5B6660]">
              Kỳ <b className="text-[#0B6B3A]">{kyText(ky)}</b>
              {ds && (
                <>
                  {" "}
                  · <b className="text-[#26302B]">{loc.length.toLocaleString("vi-VN")}</b> việc khớp bộ lọc
                </>
              )}
            </p>
            <button type="button" className={`${BTN_MAIN} min-h-10 whitespace-nowrap`} disabled={!ds || !loc.length || busy} onClick={xuat}>
              {busy ? <IconLoader2 size={18} className="animate-spin" /> : <IconFileSpreadsheet size={18} />}
              {loai ? `Xuất Excel ${LICH_SU_TEN[loai]}` : "Xuất Excel"}
              {ds ? ` (${loc.length.toLocaleString("vi-VN")} dòng)` : ""}
            </button>
          </div>
          {loi && <Bao loi>{loi}</Bao>}
          <NhieuViTri />
          {ds && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <O ten="Tổng việc" so={ds.length} />
              <O ten="Chứng từ tải lên" so={demLoai.get("CHUNG_TU") || 0} mau={MAU.CHUNG_TU} />
              <O ten="Tem nhập kho" so={demLoai.get("NHAP") || 0} mau={MAU.NHAP} />
              <O ten="Lượt xuất kho" so={demLoai.get("XUAT") || 0} mau={MAU.XUAT} />
              <O ten="Phiên kiểm kê" so={demLoai.get("PHIEN_KK") || 0} mau={MAU.PHIEN_KK} />
              <O ten="Người phụ trách" so={nguois.length} />
            </div>
          )}
          <div className="max-h-[700px] overflow-auto rounded-xl border border-[#E3E8E5]">
            <table className="w-full border-separate border-spacing-0">
              <thead className="sticky top-0 z-20 bg-[#F6F8F7]">
                <tr>
                  <th className={`${TH} w-[64px] pl-4`}>Giờ</th>
                  {!cot && <th className={`${TH} w-[150px]`}>Loại</th>}
                  <th className={`${TH} w-[170px]`}>Phụ trách</th>
                  {cot ? (
                    cot.map((c) => (
                      <th key={c.k} className={`${TH} ${c.kieu === "so" ? "text-right" : ""}`}>
                        {c.t}
                      </th>
                    ))
                  ) : (
                    <>
                      <th className={`${TH} w-[190px]`}>Mã phiếu / tem</th>
                      <th className={TH}>Nội dung</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {ngays.map((g) => (
                  <Fragment key={g.ngay}>
                    <tr>
                      <td colSpan={soCot} className="sticky top-[44px] z-10 border-y border-[#DCE6E0] bg-[#EEF4F0] px-4 py-2 text-[14px] font-bold text-[#14233A]">
                        {g.thu} {ngayVn(g.ngay)}
                        <span className="ml-2 font-semibold text-[#5B6660]">· {g.tong.toLocaleString("vi-VN")} việc</span>
                      </td>
                    </tr>
                    {g.rows.map((r, i) => (cot ? <DongLoai key={i} r={r} cot={cot} /> : <DongGon key={i} r={r} />))}
                  </Fragment>
                ))}
              </tbody>
            </table>
            {!ds && !loi && <Spin />}
            {ds && !loc.length && <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">Không có việc nào khớp trong kỳ này.</p>}
            {ds && loc.length > hien && (
              <div className="border-t border-[#EEF1EF] p-3 text-center">
                <button type="button" onClick={() => setHien((h) => h + TRANG * 3)} className="min-h-10 rounded-xl px-4 text-[14px] font-semibold text-[#0B6B3A] hover:bg-[#F0F7F3]">
                  Xem thêm ({(loc.length - hien).toLocaleString("vi-VN")} dòng nữa) — Xuất Excel lấy đủ
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

const TDL = `${TD} border-b border-[#EEF1EF] align-top`;

// Cảnh báo "1 tem chỉ 1 vị trí" (26/11/2026): tem đang ghi 2 vị trí trở lên (còn hàng hoặc chưa nhập). Không có tem nào → không hiện.
function NhieuViTri() {
  const [ds, setDs] = useState<TemNhieuViTri[] | null>(null);
  const [mo, setMo] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let huy = false;
    fetchTemNhieuViTri()
      .then((r) => !huy && setDs(r))
      .catch(() => !huy && setDs([]));
    return () => {
      huy = true;
    };
  }, []);
  if (!ds || !ds.length) return null;
  async function xuat() {
    setBusy(true);
    try {
      await taiExcelNhieuViTri(ds!);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-xl border border-[#F3C98B] bg-[#FFF8EC]">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <IconAlertTriangle size={20} className="shrink-0 text-[#B45309]" />
        <p className="min-w-[220px] flex-1 text-[14px] leading-snug text-[#7A3E06]">
          <b>{ds.length} tem đang ghi nhiều vị trí</b> (1 tem chỉ được nằm 1 vị trí). Xuất file để chốt, rồi ra kệ quét cất kệ trên app vào đúng ô — tem tự rời danh sách.
        </p>
        <button type="button" onClick={() => setMo((v) => !v)} className="inline-flex min-h-10 items-center gap-1 rounded-xl px-3 text-[14px] font-semibold text-[#9A5B00] hover:bg-[#FCEBD0]" aria-expanded={mo}>
          {mo ? "Ẩn danh sách" : "Xem danh sách"}
          <IconChevronDown size={17} className={mo ? "rotate-180" : ""} />
        </button>
        <button type="button" className={`${BTN_MAIN} min-h-10 whitespace-nowrap`} disabled={busy} onClick={xuat}>
          {busy ? <IconLoader2 size={18} className="animate-spin" /> : <IconFileSpreadsheet size={18} />}
          Xuất Excel ({ds.length} tem)
        </button>
      </div>
      {mo && (
        <div className="max-h-[360px] overflow-auto border-t border-[#F3D9B5] bg-white">
          <table className="w-full border-separate border-spacing-0">
            <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
              <tr>
                <th className={`${TH} pl-4`}>Mã tem</th>
                <th className={TH}>Mã SAP · vật tư</th>
                <th className={TH}>Vị trí đang ghi</th>
                <th className={`${TH} text-right`}>Tồn</th>
                <th className={TH}>Tình trạng</th>
                <th className={TH}>Nguồn</th>
              </tr>
            </thead>
            <tbody>
              {ds.map((r) => (
                <tr key={r.tem} className="hover:bg-[#FAFCFB]">
                  <td className={`${TDL} whitespace-nowrap pl-4 font-mono font-semibold`}>{r.tem}</td>
                  <td className={`${TDL} min-w-[240px]`}>
                    <b className="text-[#26302B]">{r.ma}</b>
                    {r.ten && <span className="block text-[13px] text-[#5B6660]">{r.ten}</span>}
                  </td>
                  <td className={TDL}>
                    <span className="flex flex-wrap gap-1">
                      {r.cacViTri.map((v) => (
                        <span key={v} className="whitespace-nowrap rounded-md bg-[#FFF1DC] px-2 py-0.5 text-[13px] font-semibold text-[#9A5B00]">
                          {v}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className={`${TDL} whitespace-nowrap text-right tabular-nums`}>
                    {fmtQty(r.ton)} {r.dvt}
                  </td>
                  <td className={`${TDL} whitespace-nowrap`}>{r.daNhap ? "Đã nhập kho" : "Chưa nhập kho"}</td>
                  <td className={`${TDL} text-[13px] text-[#5B6660]`}>{r.nguon || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// "Tất cả": giờ · loại · phụ trách · mã phiếu / tem (+ mã SAP, vật tư) · 1 câu nội dung.
function DongGon({ r }: { r: LichSuDong & { gio: string } }) {
  const m = MAU[r.loai] || MAU_KHAC;
  const tem = coTem(r.loai);
  return (
    <tr className="hover:bg-[#FAFCFB]">
      <td className={`${TDL} pl-4 tabular-nums text-[#5B6660]`}>{r.gio}</td>
      <td className={TDL}>
        <span className="inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-[12.5px] font-semibold leading-snug" style={{ background: m.bg, color: m.fg }}>
          {LICH_SU_TEN[r.loai] || r.loai}
        </span>
      </td>
      <td className={`${TDL} whitespace-nowrap font-medium`}>{r.nguoi || "—"}</td>
      <td className={TDL}>
        <span className="block break-words font-semibold">{r.doiTuong || "—"}</span>
      </td>
      <td className={`${TDL} min-w-[320px]`}>
        {tem && r.ma && (
          <span className="block text-[13px] text-[#5B6660]">
            <b className="text-[#26302B]">{r.ma}</b>
            {r.ten && ` · ${r.ten}`}
          </span>
        )}
        <span className="block leading-snug">{cau(r)}</span>
      </td>
    </tr>
  );
}

// 1 loại: đúng các cột của loại đó.
function DongLoai({ r, cot }: { r: LichSuDong & { gio: string }; cot: LichSuCot[] }) {
  return (
    <tr className="hover:bg-[#FAFCFB]">
      <td className={`${TDL} pl-4 tabular-nums text-[#5B6660]`}>{r.gio}</td>
      <td className={`${TDL} whitespace-nowrap font-medium`}>{r.nguoi || "—"}</td>
      {cot.map((c) => {
        const v = r.ct?.[c.k];
        const chu = v == null || v === "" ? "" : typeof v === "number" ? fmtQty(v) : String(v);
        return (
          <td
            key={c.k}
            className={`${TDL} ${c.kieu === "so" ? "whitespace-nowrap text-right tabular-nums" : ""} ${c.kieu === "ma" ? "whitespace-nowrap font-semibold" : ""} ${!c.kieu ? "whitespace-nowrap" : ""} ${
              c.kieu === "dai" ? "min-w-[200px] max-w-[420px] whitespace-pre-line break-words text-[13.5px]" : ""
            }`}
          >
            {chu}
          </td>
        );
      })}
    </tr>
  );
}

function O({ ten, so, mau }: { ten: string; so: number; mau?: { bg: string; fg: string } }) {
  return (
    <div className="rounded-xl px-3 py-2.5 ring-1 ring-black/[0.06]" style={{ background: mau?.bg || "#F7FAF8" }}>
      <div className="text-[12.5px] font-semibold text-[#5B6660]">{ten}</div>
      <div className="text-[22px] font-extrabold tabular-nums leading-tight" style={{ color: mau?.fg || "#14233A" }}>
        {so.toLocaleString("vi-VN")}
      </div>
    </div>
  );
}

