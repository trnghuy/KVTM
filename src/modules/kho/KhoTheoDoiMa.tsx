"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { IconFileSpreadsheet, IconLoader2, IconRefresh } from "@tabler/icons-react";
import { TheoDoiMa, fetchTheoDoiMa, fmtQty } from "./khoApi";
import { CODE } from "./khoFonts";
import { Bao, Spin } from "./KhoPhieuXuatView";
import { BTN_LINE, CARD, CardHead, SearchBox, TD, TH, Tile } from "./KhoWebUi";

// Link /chung-tu (6/11/2026): mỗi mã SAP có trong chứng từ đã tải hoặc yêu cầu xuất đã tạo → SL chứng từ, tem đã in, đã nhập
// kho, tồn, SL yêu cầu, đã duyệt, đã xuất. Lọc Của tôi (chứng từ / yêu cầu mình tạo) / Tất cả.
const TOI_KEY = "kho.theoDoiMaToi";
const sl = (n: number, dvt = "") => (n ? `${fmtQty(n)}${dvt ? ` ${dvt}` : ""}` : "");
const mo = <span className="text-[#8A948F]">–</span>;

export default function KhoTheoDoiMa() {
  const [cuaToi, setCuaToi] = useState(() => {
    try {
      return localStorage.getItem(TOI_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const [ds, setDs] = useState<TheoDoiMa[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dangTai, setDangTai] = useState(false);
  const [q, setQ] = useState("");
  const [loc, setLoc] = useState<"" | "chua-nhap" | "chua-xuat">("");
  const [excel, setExcel] = useState(false);
  const load = useCallback(() => {
    setDangTai(true);
    fetchTheoDoiMa(cuaToi)
      .then((r) => {
        setDs(r);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được"))
      .finally(() => setDangTai(false));
  }, [cuaToi]);
  useEffect(load, [load]);
  const doiToi = (v: boolean) => {
    setCuaToi(v);
    try {
      localStorage.setItem(TOI_KEY, v ? "1" : "0");
    } catch {}
  };
  const tim = q.trim().toUpperCase();
  const chuaNhap = (m: TheoDoiMa) => m.ctSl > 0 && m.nhap < m.ctSl - 0.0005;
  const chuaXuat = (m: TheoDoiMa) => m.duyetSl > 0 && m.daXuat < m.duyetSl - 0.0005;
  const shown = useMemo(
    () =>
      (ds || []).filter(
        (m) =>
          (!tim || m.ma.includes(tim) || m.ten.toUpperCase().includes(tim) || m.ct.some((c) => c.toUpperCase().includes(tim)) || m.phieu.some((p) => p.includes(tim))) &&
          (!loc || (loc === "chua-nhap" ? chuaNhap(m) : chuaXuat(m)))
      ),
    [ds, tim, loc]
  );
  async function taiExcel() {
    setExcel(true);
    try {
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.json_to_sheet(
        shown.map((m) => ({
          "Mã SAP": m.ma,
          "Tên vật tư": m.ten,
          ĐVT: m.dvt,
          "SL chứng từ": m.ctSl || null,
          "Chứng từ": m.ct.join(", "),
          "Tem đã in": m.temIn || null,
          "Tem dự kiến": m.temDuKien || null,
          "Đã nhập": m.nhap || null,
          "Tồn kho": m.ton || null,
          "SL yêu cầu": m.ycSl || null,
          "Đã duyệt": m.duyetSl || null,
          "Đã xuất": m.daXuat || null,
          "Phiếu yêu cầu": m.phieu.join(", "),
        }))
      );
      ws["!cols"] = [13, 40, 6, 11, 22, 9, 10, 10, 10, 10, 10, 10, 24].map((wch) => ({ wch }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Theo dõi mã SAP");
      const n = new Date();
      XLSX.writeFile(wb, `Theo doi ma SAP ${n.getDate()}.${n.getMonth() + 1}.${n.getFullYear()}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xuất được Excel");
    } finally {
      setExcel(false);
    }
  }
  const all = ds || [];
  return (
    <div className="space-y-4">
      <section className={CARD}>
        <CardHead title="Theo dõi mã SAP" sub="Mã có trong chứng từ đã tải hoặc yêu cầu xuất đã tạo: đã in tem, nhập kho, tồn, yêu cầu và đã xuất bao nhiêu.">
          <button type="button" onClick={load} disabled={dangTai} className={BTN_LINE}>
            <IconRefresh size={18} className={dangTai ? "animate-spin" : ""} /> Làm mới
          </button>
          <button type="button" onClick={taiExcel} disabled={excel || !shown.length} className={BTN_LINE}>
            {excel ? <IconLoader2 size={18} className="animate-spin" /> : <IconFileSpreadsheet size={18} />} Tải Excel
          </button>
        </CardHead>
        <div className="space-y-4 p-4 sm:p-5">
          {error && <Bao loi>{error}</Bao>}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Mã SAP" value={ds ? all.length : undefined} tone="blue" />
            <Tile label="Mã chứng từ chưa nhập đủ" value={ds ? all.filter(chuaNhap).length : undefined} tone="amber" />
            <Tile label="Mã có yêu cầu xuất" value={ds ? all.filter((m) => m.ycSl > 0).length : undefined} tone="green" />
            <Tile label="Mã đã duyệt chưa xuất đủ" value={ds ? all.filter(chuaXuat).length : undefined} tone="red" />
          </div>
        </div>
      </section>
      <section className={CARD}>
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E3E8E5] px-4 py-3 sm:px-5">
          <div className="mr-2 flex rounded-xl border border-[#D5DDD8] p-0.5" role="tablist" aria-label="Phạm vi">
            {(
              [
                [true, "Của tôi"],
                [false, "Tất cả"],
              ] as const
            ).map(([v, t]) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={cuaToi === v}
                onClick={() => doiToi(v)}
                className={`min-h-9 rounded-lg px-4 text-[14px] font-semibold ${cuaToi === v ? "bg-[#14233A] text-white" : "text-[#3F4A44]"}`}
              >
                {t}
              </button>
            ))}
          </div>
          <SearchBox value={q} onChange={setQ} placeholder="Gõ mã SAP, tên, mã invoice, mã phiếu YCX" className="w-full max-w-[420px]" />
          {(
            [
              ["", "Tất cả mã"],
              ["chua-nhap", "Chưa nhập đủ"],
              ["chua-xuat", "Chưa xuất đủ"],
            ] as const
          ).map(([k, t]) => (
            <button
              key={k || "all"}
              type="button"
              aria-pressed={loc === k}
              onClick={() => setLoc(k)}
              className={`min-h-9 rounded-xl border px-3 text-[13.5px] font-semibold ${loc === k ? "border-[#14233A] bg-[#F4F6F8] ring-2 ring-[#14233A]/15" : "border-[#D5DDD8] bg-white"}`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="max-h-[760px] overflow-auto">
          <table className="w-full">
            <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
              <tr>
                {["Mã SAP", "Tên vật tư", "SL chứng từ", "Tem đã in", "Đã nhập", "Tồn kho", "SL yêu cầu", "Đã duyệt", "Đã xuất"].map((h, i) => (
                  <th key={h} className={`${TH} ${i === 0 ? "pl-5" : ""} ${i >= 2 ? "text-right" : ""}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => (
                <tr key={m.ma} className="border-t border-[#EEF1EF] align-top">
                  <td className={`${TD} whitespace-nowrap pl-5`}>
                    <span className={`${CODE} text-[15px] font-bold`}>{m.ma}</span>
                  </td>
                  <td className={`${TD} min-w-[220px] text-[13.5px]`}>
                    {m.ten || <span className="text-[#8A948F]">Chưa có trong danh mục</span>}
                    {(m.ct.length > 0 || m.phieu.length > 0) && (
                      <span className="block text-[12px] text-[#5B6660]">{[...m.ct.map((c) => `Invoice ${c}`), ...m.phieu].join(", ")}</span>
                    )}
                  </td>
                  <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{sl(m.ctSl, m.dvt) || mo}</td>
                  <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{m.temDuKien || m.temIn ? `${m.temIn}/${m.temDuKien}` : mo}</td>
                  <td className={`${TD} whitespace-nowrap text-right tabular-nums ${chuaNhap(m) ? "font-semibold text-[#9A5B06]" : ""}`}>{sl(m.nhap) || (m.ctSl ? "0" : mo)}</td>
                  <td className={`${TD} whitespace-nowrap text-right font-semibold tabular-nums`}>{sl(m.ton) || "0"}</td>
                  <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{sl(m.ycSl) || mo}</td>
                  <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{sl(m.duyetSl) || (m.ycSl ? "chờ duyệt" : mo)}</td>
                  <td className={`${TD} whitespace-nowrap pr-5 text-right tabular-nums ${chuaXuat(m) ? "font-semibold text-[#B42318]" : ""}`}>{sl(m.daXuat) || (m.duyetSl ? "0" : mo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {ds && !shown.length && (
            <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">{q || loc ? "Không có mã nào khớp." : cuaToi ? "Bạn chưa tải chứng từ hay tạo yêu cầu xuất nào." : "Chưa có chứng từ hay yêu cầu xuất nào."}</p>
          )}
          {!ds && !error && <Spin />}
        </div>
      </section>
    </div>
  );
}
