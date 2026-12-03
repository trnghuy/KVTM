"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { IconArrowsExchange, IconArrowsTransferUp, IconChecklist, IconLoader2, IconPackageExport, IconPackageImport, IconRefresh } from "@tabler/icons-react";
import { GiaoDich, LOAI_LABEL, NoiNhan, fetchGiaoDich, fetchNoiNhan, fmtDateTime, fmtQty, soLuot } from "./khoApi";
import { TemDetailModal } from "./KhoTonKhoView";
import { BTN_LINE, CARD, RowMenu, SearchBox, SelectBox, StatCard, TD, TH, NgayInput } from "./KhoWebUi";

const DATE = "min-h-10 rounded-xl border border-[#D5DDD8] bg-white px-3 text-[14px] focus:border-[#0B6B3A] focus:outline-none";
const LOAI_PILL: Record<GiaoDich["loai"], { bg: string; fg: string }> = {
  NHAP: { bg: "#E6F4EC", fg: "#0E7A43" },
  XUAT: { bg: "#FFF1E6", fg: "#C2410C" },
  KIEMKE: { bg: "#E8EEF7", fg: "#1F4E8C" },
  CHUYEN: { bg: "#EFE9FB", fg: "#6B46C1" },
  THAY: { bg: "#EEF4FF", fg: "#2F5DB0" },
};
// Màn hình tải tối đa 1.000 lượt mới nhất theo bộ lọc; Xuất Excel lấy tới 5.000.
const GIOI_HAN = 1000;
const GIOI_HAN_EXCEL = 5000;

type TongMa = { ma: string; ten: string; dvt: string; nhap: number; xuat: number; luotNhap: number; luotXuat: number; tem: Set<string> };
function tongTheoMa(list: GiaoDich[]): TongMa[] {
  const m = new Map<string, TongMa>();
  for (const g of list) {
    if (g.loai !== "NHAP" && g.loai !== "XUAT") continue;
    const ma = g.labelCode || g.temId;
    const t = m.get(ma) || { ma, ten: g.tenVatTu || "", dvt: g.dvt || "", nhap: 0, xuat: 0, luotNhap: 0, luotXuat: 0, tem: new Set<string>() };
    const n = Number(g.soLuong || 0);
    if (g.loai === "NHAP") {
      t.nhap = Math.round((t.nhap + n) * 1000) / 1000;
      t.luotNhap++;
    } else {
      t.xuat = Math.round((t.xuat + n) * 1000) / 1000;
      t.luotXuat++;
    }
    t.tem.add(g.temId);
    m.set(ma, t);
  }
  return [...m.values()].sort((a, b) => b.xuat - a.xuat || b.nhap - a.nhap || a.ma.localeCompare(b.ma));
}

// Tab "Nhập – xuất": lịch sử mọi lần quét Nhập kho / Xuất kho / Chuyển vị trí / Kiểm kê. 30/10/2026: lần xuất theo phiếu có
// phiếu / nơi nhận / cảnh báo (vượt yêu cầu…) — lọc theo nơi nhận, chỉ lượt có cảnh báo; xem tổng theo mã; xuất Excel đúng bộ
// lọc đang chọn. 4/11/2026 (bỏ phiếu theo SO): ô lọc SO thành lọc mã phiếu; lượt xuất ngay ghi "Không theo phiếu", lọc riêng được.
export default function KhoGiaoDichView() {
  const [loai, setLoai] = useState<"" | GiaoDich["loai"]>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [q, setQ] = useState("");
  const [maPhieu, setMaPhieu] = useState("");
  const [khongPhieu, setKhongPhieu] = useState(false);
  const [noiNhan, setNoiNhan] = useState("");
  const [canhBao, setCanhBao] = useState(false);
  const [xem, setXem] = useState<"luot" | "ma">("luot");
  const [dsNoiNhan, setDsNoiNhan] = useState<NoiNhan[]>([]);
  const [all, setAll] = useState<GiaoDich[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [excel, setExcel] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const loc = useMemo(
    () => ({ from, to, q, maPhieu: maPhieu.trim(), khongPhieu: khongPhieu ? "1" : "", noiNhan, canhBao: canhBao ? "1" : "" }),
    [from, to, q, maPhieu, khongPhieu, noiNhan, canhBao]
  );
  // Ô thống kê đếm theo bộ lọc (không theo loại) — bấm ô nào thì lọc loại đó.
  const load = useCallback(async (p: typeof loc) => {
    setLoading(true);
    try {
      setAll(await fetchGiaoDich({ ...p, limit: String(GIOI_HAN) }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được lịch sử");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load(loc), loc.q || loc.maPhieu ? 300 : 0);
    return () => clearTimeout(t);
  }, [loc, load]);
  useEffect(() => {
    fetchNoiNhan()
      .then(setDsNoiNhan)
      .catch(() => setDsNoiNhan([]));
  }, []);
  const list = useMemo(() => (all ? all.filter((g) => !loai || g.loai === loai) : null), [all, loai]);
  const tong = useMemo(() => (list ? tongTheoMa(list) : null), [list]);

  const n = (k: GiaoDich["loai"]) => (all ? all.filter((g) => g.loai === k).length : undefined);
  const pick = (k: GiaoDich["loai"]) => setLoai(loai === k ? "" : k);

  async function xuatExcel() {
    setExcel(true);
    setError(null);
    try {
      const [XLSX, rows] = await Promise.all([import("xlsx"), fetchGiaoDich({ ...loc, limit: String(GIOI_HAN_EXCEL) })]);
      const ds = rows.filter((g) => !loai || g.loai === loai);
      const luot = ds.map((g) => ({
        "Thời gian": fmtDateTime(g.createdAt),
        Loại: LOAI_LABEL[g.loai],
        "Mã SAP": g.labelCode || "",
        "Mã tem": g.temId,
        "Vật tư": g.tenVatTu || "",
        "Số lượng": g.loai === "NHAP" ? g.soLuong : g.loai === "XUAT" ? -(g.soLuong || 0) : null,
        ĐVT: g.dvt || "",
        "Tồn sau": g.tonSau,
        "Vị trí": g.viTri || "",
        "Phiếu xuất": g.maPhieu || (g.loai === "XUAT" ? "Không theo phiếu" : ""),
        "Nơi nhận": g.noiNhan || "",
        "Người thực hiện": g.empName,
        MSNV: g.empCode,
        "Cảnh báo": g.canhBao || "",
        "Ghi chú": g.ghiChu || "",
      }));
      const ma = tongTheoMa(ds).map((t) => ({
        "Mã SAP": t.ma,
        "Vật tư": t.ten,
        ĐVT: t.dvt,
        "Tổng nhập": t.nhap,
        "Tổng xuất": t.xuat,
        "Số lượt nhập": t.luotNhap,
        "Số lượt xuất": t.luotXuat,
        "Số tem": t.tem.size,
      }));
      const wb = XLSX.utils.book_new();
      const s1 = XLSX.utils.json_to_sheet(luot);
      s1["!cols"] = [17, 13, 13, 10, 36, 10, 6, 10, 12, 18, 16, 24, 11, 26, 30].map((wch) => ({ wch }));
      const s2 = XLSX.utils.json_to_sheet(ma);
      s2["!cols"] = [13, 40, 6, 11, 11, 12, 12, 8].map((wch) => ({ wch }));
      XLSX.utils.book_append_sheet(wb, s1, "Từng lượt");
      XLSX.utils.book_append_sheet(wb, s2, "Tổng theo mã");
      const d = new Date(Date.now() + 7 * 3600 * 1000);
      XLSX.writeFile(wb, `Nhap-xuat kho vat tu ${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xuất được file Excel");
    } finally {
      setExcel(false);
    }
  }

  const coLoc = !!(maPhieu.trim() || khongPhieu || noiNhan || canhBao);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard icon={IconArrowsExchange} label="Tất cả lượt" value={all?.length} tint="#E9F3EE" active={loai === ""} onClick={() => setLoai("")} />
        <StatCard icon={IconPackageImport} label="Nhập kho" value={n("NHAP")} color="#0B6B3A" tint="#E2F2E8" active={loai === "NHAP"} onClick={() => pick("NHAP")} />
        <StatCard icon={IconPackageExport} label="Xuất kho" value={n("XUAT")} color="#C2410C" tint="#FDEBDD" active={loai === "XUAT"} onClick={() => pick("XUAT")} />
        <StatCard icon={IconArrowsTransferUp} label="Chuyển vị trí" value={n("CHUYEN")} color="#6B46C1" tint="#EFE9FB" active={loai === "CHUYEN"} onClick={() => pick("CHUYEN")} />
        <StatCard icon={IconChecklist} label="Kiểm kê" value={n("KIEMKE")} color="#1F4E8C" tint="#E4EDF8" active={loai === "KIEMKE"} onClick={() => pick("KIEMKE")} />
      </div>

      <section className={`${CARD} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-center gap-3">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm mã trên tem, mã tem, vật tư, người thực hiện, phiếu" className="min-w-[240px] flex-1" />
          <label className="flex items-center gap-2 text-[14px] text-[#5B6660]">
            Từ ngày <NgayInput value={from} onChange={setFrom} className={`${DATE} w-[150px]`} aria-label="Từ ngày" />
          </label>
          <label className="flex items-center gap-2 text-[14px] text-[#5B6660]">
            đến <NgayInput value={to} onChange={setTo} className={`${DATE} w-[150px]`} aria-label="Đến ngày" />
          </label>
          <button type="button" onClick={() => load(loc)} className={`${BTN_LINE} min-h-10 px-3`} aria-label="Tải lại">
            {loading ? <IconLoader2 size={18} className="animate-spin" /> : <IconRefresh size={18} />}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            value={maPhieu}
            onChange={(e) => setMaPhieu(e.target.value.toUpperCase())}
            placeholder="Mã phiếu"
            aria-label="Lọc theo mã phiếu"
            className={`${DATE} w-[190px] uppercase placeholder:normal-case`}
          />
          <SelectBox value={noiNhan} onChange={setNoiNhan} label="Lọc theo nơi nhận" className="w-[200px]">
            <option value="">Mọi nơi nhận</option>
            {dsNoiNhan.map((x) => (
              <option key={x.id} value={x.ten}>
                {x.ten}
              </option>
            ))}
          </SelectBox>
          <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#D5DDD8] bg-white px-3 text-[14px]">
            <input type="checkbox" checked={canhBao} onChange={(e) => setCanhBao(e.target.checked)} className="h-[17px] w-[17px] accent-[#B45309]" />
            Chỉ lượt có cảnh báo
          </label>
          <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#D5DDD8] bg-white px-3 text-[14px]">
            <input type="checkbox" checked={khongPhieu} onChange={(e) => setKhongPhieu(e.target.checked)} className="h-[17px] w-[17px] accent-[#C2410C]" />
            Chỉ xuất không theo phiếu
          </label>
          {coLoc && (
            <button
              type="button"
              onClick={() => {
                setMaPhieu("");
                setKhongPhieu(false);
                setNoiNhan("");
                setCanhBao(false);
              }}
              className="min-h-10 rounded-xl px-2 text-[14px] font-semibold text-[#0B6B3A] hover:underline"
            >
              Bỏ lọc
            </button>
          )}
          <span className="ml-auto flex flex-wrap items-center gap-2">
            <span role="radiogroup" aria-label="Cách xem" className="inline-flex rounded-xl border border-[#D5DDD8] bg-[#F3F5F4] p-0.5">
              {(
                [
                  ["luot", "Từng lượt"],
                  ["ma", "Tổng theo mã"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={xem === k}
                  onClick={() => setXem(k)}
                  className={`min-h-9 rounded-[10px] px-3.5 text-[14px] font-semibold ${xem === k ? "bg-white text-[#1B2620] shadow-sm" : "text-[#5B6660]"}`}
                >
                  {label}
                </button>
              ))}
            </span>
            <button type="button" onClick={xuatExcel} disabled={excel || !all} className={`${BTN_LINE} min-h-10 px-4`}>
              {excel && <IconLoader2 size={18} className="animate-spin" />} Xuất Excel
            </button>
          </span>
        </div>
        {error && <p className="mt-4 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">{error}</p>}
        {all && all.length >= GIOI_HAN && (
          <p className="mt-3 text-[13px] text-[#9A5B06]">
            Đang hiện {GIOI_HAN.toLocaleString("vi-VN")} lượt mới nhất. Thu hẹp ngày hoặc bộ lọc để xem đủ; Xuất Excel lấy tới {GIOI_HAN_EXCEL.toLocaleString("vi-VN")} lượt.
          </p>
        )}

        {xem === "luot" ? (
          <div className="mt-4 max-h-[660px] overflow-auto rounded-xl border border-[#E3E8E5]">
            <table className="w-full">
              <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                <tr>
                  {["Thời gian", "Loại", "Mã trên tem", "Mã tem", "Vật tư", "Số lượng", "Tồn sau", "Vị trí", "Phiếu", "Nơi nhận", "Người thực hiện", "Ghi chú"].map((h, i) => (
                    <th key={h} className={`${TH} ${i === 5 || i === 6 ? "text-right" : ""} ${i === 0 ? "pl-4" : ""}`}>
                      {h}
                    </th>
                  ))}
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody>
                {list?.map((g) => {
                  const c = LOAI_PILL[g.loai];
                  return (
                    <tr key={g.id} onClick={() => setOpenId(g.temId)} className={`cursor-pointer border-t border-[#EEF1EF] hover:bg-[#F8FAF9] ${g.canhBao ? "bg-[#FFFAF3]" : ""}`}>
                      <td className={`${TD} whitespace-nowrap pl-4 text-[#5B6660]`}>{fmtDateTime(g.createdAt)}</td>
                      <td className={TD}>
                        <span className="inline-flex whitespace-nowrap rounded-md px-2 py-1 text-[12.5px] font-medium" style={{ background: c.bg, color: c.fg }}>
                          {LOAI_LABEL[g.loai]}
                        </span>
                      </td>
                      <td className={`${TD} whitespace-nowrap font-semibold text-[#111]`}>{g.labelCode}</td>
                      <td className={`${TD} whitespace-nowrap text-[#5B6660]`}>{g.temId}</td>
                      {/* Cảnh báo (vượt định mức / mã không thuộc phiếu) ngay dưới tên vật tư — màn hình hẹp vẫn thấy. */}
                      <td className={`${TD} max-w-[220px]`}>
                        <div className="truncate">{g.tenVatTu}</div>
                        {g.canhBao && <div className="truncate text-[12.5px] font-semibold text-[#B45309]">{g.canhBao}</div>}
                      </td>
                      <td className={`${TD} whitespace-nowrap text-right font-semibold`} style={{ color: c.fg }}>
                        {g.loai === "NHAP" || g.loai === "XUAT" ? soLuot(g) : ""}
                        {(g.loai === "NHAP" || g.loai === "XUAT") && <span className="ml-1 text-[12.5px] font-normal text-[#5B6660]">{g.dvt}</span>}
                      </td>
                      <td className={`${TD} whitespace-nowrap text-right`}>{fmtQty(g.tonSau)}</td>
                      <td className={`${TD} whitespace-nowrap ${g.loai === "CHUYEN" ? "font-semibold text-[#6B46C1]" : ""}`}>{g.loai === "CHUYEN" ? `→ ${g.viTri}` : g.viTri}</td>
                      <td className={`${TD} whitespace-nowrap`}>
                        {g.maPhieu ? <span className="font-semibold">{g.maPhieu}</span> : g.loai === "XUAT" ? <span className="text-[#5B6660]">Không theo phiếu</span> : null}
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>{g.noiNhan}</td>
                      <td className={`${TD} whitespace-nowrap`}>{g.empName}</td>
                      <td className={`${TD} min-w-[160px] text-[#5B6660]`}>{g.ghiChu}</td>
                      <td className="pr-2">
                        <RowMenu items={[{ label: "Xem chi tiết tem", onClick: () => setOpenId(g.temId) }]} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {list && !list.length && (
              <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">
                {coLoc || q || from || to ? "Không có lượt nào khớp bộ lọc." : "Chưa có lượt nào. Nhập, xuất, chuyển vị trí và kiểm kê làm trên điện thoại sẽ hiện ở đây."}
              </p>
            )}
            {!list && !error && (
              <div className="flex justify-center py-10">
                <IconLoader2 size={24} className="animate-spin text-[#9AA59E]" />
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 max-h-[660px] overflow-auto rounded-xl border border-[#E3E8E5]">
            <table className="w-full">
              <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                <tr>
                  {["Mã SAP", "Vật tư", "Tổng nhập", "Tổng xuất", "Lượt nhập", "Lượt xuất", "Số tem"].map((h, i) => (
                    <th key={h} className={`${TH} ${i >= 2 ? "text-right" : ""} ${i === 0 ? "pl-4" : ""} ${i === 6 ? "pr-4" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tong?.map((t) => (
                  <tr key={t.ma} className="border-t border-[#EEF1EF]">
                    <td className={`${TD} whitespace-nowrap pl-4 font-semibold text-[#111]`}>{t.ma}</td>
                    <td className={`${TD} max-w-[320px] truncate`}>{t.ten}</td>
                    <td className={`${TD} whitespace-nowrap text-right font-semibold text-[#0E7A43]`}>
                      {t.nhap ? (
                        <>
                          +{fmtQty(t.nhap)} <span className="text-[12.5px] font-normal text-[#5B6660]">{t.dvt}</span>
                        </>
                      ) : (
                        ""
                      )}
                    </td>
                    <td className={`${TD} whitespace-nowrap text-right font-semibold text-[#C2410C]`}>
                      {t.xuat ? (
                        <>
                          −{fmtQty(t.xuat)} <span className="text-[12.5px] font-normal text-[#5B6660]">{t.dvt}</span>
                        </>
                      ) : (
                        ""
                      )}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{t.luotNhap || ""}</td>
                    <td className={`${TD} text-right tabular-nums`}>{t.luotXuat || ""}</td>
                    <td className={`${TD} pr-4 text-right tabular-nums`}>{t.tem.size}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {tong && !tong.length && <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">Không có lượt nhập hay xuất nào khớp bộ lọc.</p>}
            {!tong && !error && (
              <div className="flex justify-center py-10">
                <IconLoader2 size={24} className="animate-spin text-[#9AA59E]" />
              </div>
            )}
          </div>
        )}
      </section>
      {openId && <TemDetailModal id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
