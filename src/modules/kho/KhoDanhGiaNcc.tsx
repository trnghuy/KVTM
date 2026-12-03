"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { IconChevronDown, IconChevronRight, IconFileSpreadsheet, IconLoader2, IconRefresh } from "@tabler/icons-react";
import { BO_PHAN_TEN, BoPhan, DanhGiaNcc, DgDuKien, DgNcc, boPhanSo, fetchDanhGiaNcc, fmtDateTime, fmtQty } from "./khoApi";
import { CODE } from "./khoFonts";
import { Bao, Spin } from "./KhoPhieuXuatView";
import { BTN_LINE, BoPhanLoc, BoPhanPill, CARD, CardHead, SearchBox, TD, TH } from "./KhoWebUi";
import { OBc as Tile } from "./KhoBcUi"; // ô số kiểu báo cáo mới (20/11/2026)

// Đánh giá nhà cung ứng (19/11/2026) — web kho (nhóm Báo cáo) + link /chung-tu. 3 tiêu chí mỗi NCU:
// - Đúng hạn: ETA đầu tiên trong file VTM (lịch sử lưu từ lần tải W47) so với ngày kho nhập tem đầu tiên của mã đó; quá ETA chưa về
//   tính như trễ.
// - Đúng số lượng: dòng chứng từ đã nhập đủ tem so với số trên invoice; nhận thiếu / kho báo thiếu = thiếu.
// - Chất lượng: dòng đã nhập kho, mặc định Đạt; Không đạt khi kho bấm ở dòng chứng từ.
// Điểm = trung bình các tỷ lệ có số liệu. Dự kiến về hôm nay / 7 ngày tới / quá ETA từ file VTM (mã chưa nhập kho).

const KY: { n: number; ten: string }[] = [
  { n: 30, ten: "30 ngày" },
  { n: 90, ten: "90 ngày" },
  { n: 180, ten: "6 tháng" },
  { n: 365, ten: "1 năm" },
  { n: 0, ten: "Tất cả" },
];
const ngayVn = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? `${Number(s.slice(8, 10))}.${Number(s.slice(5, 7))}.${s.slice(0, 4)}` : "");
const ngayNgan = (s: string) => (/^\d{4}-\d{2}-\d{2}/.test(s) ? `${Number(s.slice(8, 10))}.${Number(s.slice(5, 7))}` : s);
const mauTyLe = (v: number | null) => (v == null ? "#8A948F" : v >= 95 ? "#0B6B3A" : v >= 80 ? "#9A5B06" : "#B42318");
const nenTyLe = (v: number | null) => (v == null ? "#EEF1EF" : v >= 95 ? "#E5F3EA" : v >= 80 ? "#FDF1DC" : "#FCEAE6");

function TyLe({ v, a, b, phu }: { v: number | null; a: number; b: number; phu?: React.ReactNode }) {
  return (
    <div className="min-w-[130px]">
      <div className="flex items-baseline gap-2">
        <span className={`${CODE} text-[17px] font-bold`} style={{ color: mauTyLe(v) }}>
          {v == null ? "—" : `${v.toLocaleString("vi-VN")}%`}
        </span>
        <span className="text-[12.5px] tabular-nums text-[#5B6660]">{b ? `${a}/${b}` : "chưa có"}</span>
      </div>
      {v != null && (
        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[#E6ECE8]">
          <span className="block h-full rounded-full" style={{ width: `${v}%`, background: mauTyLe(v) }} />
        </span>
      )}
      {phu && <div className="mt-1 text-[12px] leading-snug text-[#5B6660]">{phu}</div>}
    </div>
  );
}

const bpTen = (so: string) => {
  const b = boPhanSo(so);
  return b ? BO_PHAN_TEN[b] : "";
};
const NHOM_DK: { id: DgDuKien["nhom"]; ten: string }[] = [
  { id: "homNay", ten: "Hôm nay" },
  { id: "tuan", ten: "7 ngày tới" },
  { id: "quaHan", ten: "Quá ETA chưa về" },
];

export default function KhoDanhGiaNcc() {
  const [ky, setKy] = useState(90);
  const [d, setD] = useState<DanhGiaNcc | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dangTai, setDangTai] = useState(false);
  const [excel, setExcel] = useState(false);
  const [q, setQ] = useState("");
  const [mo, setMo] = useState<string | null>(null);
  const [nhomDk, setNhomDk] = useState<DgDuKien["nhom"]>("homNay");
  const [xep, setXep] = useState<"thap" | "cao" | "ten">("thap");
  // 19/11/2026: lọc theo bộ phận (theo mã SO) — chỉ phần đúng hạn + dự kiến về.
  const [bp, setBp] = useState<BoPhan | "">("");

  const load = useCallback(() => {
    setDangTai(true);
    setError(null);
    fetchDanhGiaNcc(ky, bp)
      .then(setD)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được đánh giá nhà cung ứng"))
      .finally(() => setDangTai(false));
  }, [ky, bp]);
  useEffect(() => {
    load();
  }, [load]);

  const dk = useMemo(() => {
    const m: Record<DgDuKien["nhom"], DgDuKien[]> = { homNay: [], tuan: [], quaHan: [] };
    for (const x of d?.duKien || []) m[x.nhom].push(x);
    return m;
  }, [d]);
  const dsNcc = useMemo(() => {
    const t = q.trim().toUpperCase();
    const ds = (d?.ncc || []).filter((x) => !t || x.ten.toUpperCase().includes(t) || x.ma.includes(t));
    const s = [...ds];
    if (xep === "ten") s.sort((a, b) => a.ten.localeCompare(b.ten));
    else s.sort((a, b) => (a.diem == null ? 1 : 0) - (b.diem == null ? 1 : 0) || (xep === "thap" ? 1 : -1) * ((a.diem ?? 0) - (b.diem ?? 0)) || a.ten.localeCompare(b.ten));
    return s;
  }, [d, q, xep]);
  const coDiem = (d?.ncc || []).filter((x) => x.diem != null).length;

  async function taiExcel() {
    if (!d) return;
    setExcel(true);
    try {
      const XLSX = await import("xlsx");
      const ten = new Map(d.ncc.map((x) => [x.khoa, x.ten]));
      const wb = XLSX.utils.book_new();
      const s1 = XLSX.utils.json_to_sheet(
        dsNcc.map((x) => ({
          "Mã NCU": x.ma,
          "Nhà cung ứng": x.ten,
          "Số chứng từ": x.soChungTu,
          "Đúng hạn %": x.han.tyLe,
          "Đúng hạn": x.han.dung,
          "Về trễ": x.han.tre,
          "Quá ETA chưa về": x.han.quaHan,
          "Trễ TB (ngày)": x.han.treTb || null,
          "Số lần dời ETA": x.han.doiEta,
          "Đúng số lượng %": x.soLuong.tyLe,
          "Dòng đủ": x.soLuong.du,
          "Dòng thiếu": x.soLuong.thieu,
          "Chất lượng đạt %": x.chatLuong.tyLe,
          "Dòng đạt": x.chatLuong.dat,
          "Dòng không đạt": x.chatLuong.khongDat,
          Điểm: x.diem,
        }))
      );
      const s2 = XLSX.utils.json_to_sheet(
        d.tre.map((x) => ({ NCU: ten.get(x.khoa) || x.nccTen, SO: x.so, "Bộ phận": bpTen(x.so), "Mã SAP": x.ma, "Mô tả": x.moTa, "ETA cam kết": ngayVn(x.etaDau), "ETA mới nhất": ngayVn(x.etaCuoi), "Số lần dời": x.soLanDoi, "Ngày về (kho nhập)": ngayVn(x.ve), "Trễ (ngày)": x.treNgay, "Tình trạng": x.loai === "tre" ? "Về trễ" : "Quá ETA chưa về" }))
      );
      const s3 = XLSX.utils.json_to_sheet(
        d.thieu.map((x) => ({ NCU: ten.get(x.khoa) || "", "Chứng từ": x.soChungTu || x.maPhieu, "Ngày tải": ngayVn(x.ngay), "Mã SAP": x.ma, "Tên": x.ten, "SL file": x.sl, "Thực nhập": x.thuc, ĐVT: x.dvt, "Nhận thiếu": x.nhanThieu ? `${x.nhanThieu.sl} (${x.nhanThieu.ghiChu})` : "", "Kho báo thiếu": x.baoThieu ? `${x.baoThieu.thieu} ${x.baoThieu.dv}` : "" }))
      );
      const s4 = XLSX.utils.json_to_sheet(
        d.chatLuong.map((x) => ({ NCU: ten.get(x.khoa) || "", "Chứng từ": x.soChungTu || x.maPhieu, "Mã SAP": x.ma, Tên: x.ten, "Lý do không đạt": x.ghiChu, "Người đánh giá": x.nguoi, Lúc: fmtDateTime(x.luc) }))
      );
      const s5 = XLSX.utils.json_to_sheet(
        (d.duKien || []).map((x) => ({ Nhóm: NHOM_DK.find((n) => n.id === x.nhom)?.ten, NCU: x.nccTen, SO: x.so, "Bộ phận": bpTen(x.so), "Mã SAP": x.ma, "Mô tả": x.moTa, Màu: x.mau, SL: x.sl, ĐVT: x.dvt, ETA: ngayVn(x.etaCuoi), "ETA cam kết": ngayVn(x.etaDau), "Số lần dời": x.soLanDoi }))
      );
      XLSX.utils.book_append_sheet(wb, s1, "Đánh giá NCU");
      XLSX.utils.book_append_sheet(wb, s2, "Trễ hạn");
      XLSX.utils.book_append_sheet(wb, s3, "Thiếu số lượng");
      XLSX.utils.book_append_sheet(wb, s4, "Không đạt CL");
      XLSX.utils.book_append_sheet(wb, s5, "Dự kiến về");
      const n = new Date(Date.now() + 7 * 3600 * 1000);
      XLSX.writeFile(wb, `Danh gia NCU ${n.getUTCDate()}.${n.getUTCMonth() + 1}.${n.getUTCFullYear()}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xuất được file Excel");
    } finally {
      setExcel(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className={CARD}>
        <CardHead
          title="Đánh giá nhà cung ứng"
          sub="Đúng hạn (ETA trong file VTM so với ngày kho nhập), đúng số lượng (so với invoice), chất lượng (kho đánh giá khi nhận hàng)."
        >
          <div role="tablist" aria-label="Kỳ đánh giá" className="inline-flex rounded-xl bg-white/10 p-1">
            {KY.map((k) => (
              <button
                key={k.n}
                type="button"
                onClick={() => setKy(k.n)}
                aria-pressed={ky === k.n}
                className={`min-h-9 rounded-lg px-3 text-[13.5px] font-semibold ${ky === k.n ? "bg-white text-[#14233A]" : "text-white hover:bg-white/10"}`}
              >
                {k.ten}
              </button>
            ))}
          </div>
          <button type="button" onClick={load} disabled={dangTai} className={BTN_LINE}>
            <IconRefresh size={18} className={dangTai ? "animate-spin" : ""} /> Làm mới
          </button>
          <button type="button" onClick={taiExcel} disabled={excel || !d} className={BTN_LINE}>
            {excel ? <IconLoader2 size={18} className="animate-spin" /> : <IconFileSpreadsheet size={18} />} Tải Excel
          </button>
        </CardHead>
        <div className="space-y-4 p-4 sm:p-5">
          {error && <Bao loi>{error}</Bao>}
          <div className="flex flex-wrap items-center gap-3 text-[13.5px] text-[#5B6660]">
            <BoPhanLoc value={bp} onChange={setBp} />
            <span>Lọc theo mã SO (SKD… = Kinh doanh, SKC… = Công nghệ): áp dụng cho đúng hạn và hàng dự kiến về; số lượng, chất lượng tính theo chứng từ.</span>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Dự kiến về hôm nay" value={d ? dk.homNay.length : undefined} tone="blue" phu="mã (SO × mã SAP) theo ETA file VTM" />
            <Tile label="Dự kiến về 7 ngày tới" value={d ? dk.tuan.length : undefined} tone="green" />
            <Tile label="Quá ETA, chưa về kho" value={d ? dk.quaHan.length : undefined} tone="red" />
            <Tile label="NCU có điểm" value={d ? coDiem : undefined} tone="amber" phu={d ? `${d.ncc.length} NCU có dữ liệu${d.tu ? `, từ ${ngayVn(d.tu)}` : ""}` : undefined} />
          </div>
          {!d && !error && <Spin />}
        </div>
      </section>

      {d && (
        <section className={CARD}>
          <div className="flex flex-wrap items-center gap-3 border-b border-[#EEF1EF] px-4 py-3 sm:px-5">
            <h3 className="mr-auto text-[17px] font-bold">Hàng dự kiến về</h3>
            <div role="tablist" aria-label="Nhóm dự kiến về" className="inline-flex rounded-xl border border-[#D5DDD8] bg-white p-1">
              {NHOM_DK.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setNhomDk(n.id)}
                  aria-pressed={nhomDk === n.id}
                  className={`min-h-9 rounded-lg px-3 text-[13.5px] font-semibold ${nhomDk === n.id ? (n.id === "quaHan" ? "bg-[#B42318] text-white" : "bg-[#14233A] text-white") : "text-[#3F4A44]"}`}
                >
                  {n.ten} <span className="tabular-nums opacity-80">{dk[n.id].length}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-[420px] overflow-auto">
            {dk[nhomDk].length ? (
              <table className="w-full">
                <thead className="sticky top-0 bg-[#F6F8F7]">
                  <tr>
                    {["ETA", "Nhà cung ứng", "SO", "Mã SAP", "Mô tả, màu", "SL", "ETA cam kết / dời"].map((h, i) => (
                      <th key={h} className={`${TH} ${i === 5 ? "text-right" : ""}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dk[nhomDk].slice(0, 400).map((x) => (
                    <tr key={`${x.so}|${x.ma}|${x.khoa}`} className="border-t border-[#EEF1EF]">
                      <td className={`${TD} whitespace-nowrap font-semibold ${x.nhom === "quaHan" ? "text-[#B42318]" : ""}`}>
                        {ngayNgan(x.etaCuoi)}
                        {x.nhom === "quaHan" && <span className="block text-[12px] font-normal">trễ {x.treNgay} ngày</span>}
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>{x.nccTen}</td>
                      <td className={`${TD} whitespace-nowrap text-[13px]`}>
                        {x.so}
                        <BoPhanPill bp={boPhanSo(x.so)} />
                      </td>
                      <td className={`${TD} ${CODE} whitespace-nowrap font-bold`}>{x.ma}</td>
                      <td className={`${TD} min-w-[200px] max-w-[320px] text-[13px]`}>
                        <div className="truncate">{x.moTa}</div>
                        <div className="truncate text-[#5B6660]">{x.mau}</div>
                      </td>
                      <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                        {x.sl != null ? fmtQty(x.sl) : ""} <span className="text-[12px] text-[#5B6660]">{x.dvt}</span>
                      </td>
                      <td className={`${TD} whitespace-nowrap text-[13px] text-[#5B6660]`}>
                        {ngayVn(x.etaDau)}
                        {x.soLanDoi > 0 && <span className="ml-1 font-semibold text-[#9A5B06]">· dời {x.soLanDoi} lần</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="px-5 py-6 text-[14px] text-[#5B6660]">Không có mã nào.</p>
            )}
          </div>
        </section>
      )}

      {d && (
        <section className={CARD}>
          <div className="flex flex-wrap items-center gap-3 border-b border-[#EEF1EF] px-4 py-3 sm:px-5">
            <h3 className="mr-auto text-[17px] font-bold">Bảng đánh giá ({dsNcc.length} NCU)</h3>
            <SearchBox value={q} onChange={setQ} placeholder="Tìm tên / mã NCU" className="w-full max-w-[280px]" />
            <select
              value={xep}
              onChange={(e) => setXep(e.target.value as typeof xep)}
              aria-label="Sắp xếp"
              className="min-h-10 rounded-xl border border-[#D5DDD8] bg-white px-3 text-[14px]"
            >
              <option value="thap">Điểm thấp trước</option>
              <option value="cao">Điểm cao trước</option>
              <option value="ten">Theo tên</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#F6F8F7]">
                <tr>
                  <th className="w-10" />
                  {["Nhà cung ứng", "Đúng hạn", "Đúng số lượng", "Chất lượng", "Điểm"].map((h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dsNcc.map((x) => (
                  <Fragment key={x.khoa}>
                    <tr className={`cursor-pointer border-t border-[#EEF1EF] align-top hover:bg-[#F8FAF9] ${mo === x.khoa ? "bg-[#F4F8F6]" : ""}`} onClick={() => setMo(mo === x.khoa ? null : x.khoa)}>
                      <td className="pl-4 pt-3 text-[#5B6660]">{mo === x.khoa ? <IconChevronDown size={18} /> : <IconChevronRight size={18} />}</td>
                      <td className={`${TD} min-w-[180px]`}>
                        <div className="font-bold">{x.ten || "(chưa rõ tên)"}</div>
                        <div className="text-[12.5px] text-[#5B6660]">
                          {x.ma || ""}
                          {x.soChungTu ? `${x.ma ? " · " : ""}${x.soChungTu} chứng từ` : ""}
                        </div>
                      </td>
                      <td className={TD}>
                        <TyLe
                          v={x.han.tyLe}
                          a={x.han.dung}
                          b={x.han.dung + x.han.tre + x.han.quaHan}
                          phu={[
                            x.han.tre ? `${x.han.tre} về trễ (TB ${x.han.treTb} ngày)` : "",
                            x.han.quaHan ? `${x.han.quaHan} quá ETA chưa về` : "",
                            x.han.doiEta ? `dời ETA ${x.han.doiEta} lần` : "",
                            x.han.cho ? `${x.han.cho} chưa tới ETA` : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        />
                      </td>
                      <td className={TD}>
                        <TyLe v={x.soLuong.tyLe} a={x.soLuong.du} b={x.soLuong.du + x.soLuong.thieu} phu={x.soLuong.thieu ? `${x.soLuong.thieu} dòng thiếu` : x.soLuong.cho ? `${x.soLuong.cho} dòng chưa nhập xong` : undefined} />
                      </td>
                      <td className={TD}>
                        <TyLe v={x.chatLuong.tyLe} a={x.chatLuong.dat} b={x.chatLuong.dat + x.chatLuong.khongDat} phu={x.chatLuong.khongDat ? `${x.chatLuong.khongDat} dòng không đạt` : undefined} />
                      </td>
                      <td className={TD}>
                        <span className={`${CODE} inline-block min-w-[64px] rounded-lg px-2 py-1 text-center text-[18px] font-bold`} style={{ background: nenTyLe(x.diem), color: mauTyLe(x.diem) }}>
                          {x.diem == null ? "—" : x.diem.toLocaleString("vi-VN")}
                        </span>
                      </td>
                    </tr>
                    {mo === x.khoa && (
                      <tr className="border-t border-[#EEF1EF] bg-[#FAFBFA]">
                        <td />
                        <td colSpan={5} className="px-3 py-3">
                          <ChiTietNcc d={d} x={x} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
            {!dsNcc.length && <p className="px-5 py-6 text-[14px] text-[#5B6660]">Chưa có nhà cung ứng nào có dữ liệu trong kỳ này.</p>}
          </div>
          <p className="border-t border-[#EEF1EF] px-4 py-3 text-[13px] leading-relaxed text-[#5B6660] sm:px-5">
            Lịch sử ETA lưu từ file VTM W47 (19.11.2026); mỗi lần tải file VTM mới, hệ thống ghi thêm ETA và đếm số lần dời. Ngày về = ngày kho nhập tem đầu tiên
            của mã đó (cùng NCU). Chất lượng: bấm "Không đạt" ở dòng chứng từ trong mục Phiếu nhập; không bấm thì coi là đạt. Điểm = trung bình các tỷ lệ có số liệu.
          </p>
        </section>
      )}
    </div>
  );
}

function ChiTietNcc({ d, x }: { d: DanhGiaNcc; x: DgNcc }) {
  const tre = d.tre.filter((r) => r.khoa === x.khoa);
  const thieu = d.thieu.filter((r) => r.khoa === x.khoa);
  const cl = d.chatLuong.filter((r) => r.khoa === x.khoa);
  if (!tre.length && !thieu.length && !cl.length) return <p className="text-[14px] text-[#0B6B3A]">Không có mã trễ hạn, thiếu số lượng hay không đạt chất lượng trong kỳ này.</p>;
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div>
        <h4 className="mb-1.5 text-[13px] font-bold uppercase tracking-wide text-[#B42318]">Trễ hạn ({tre.length})</h4>
        {tre.slice(0, 60).map((r) => (
          <div key={`${r.so}|${r.ma}`} className="border-b border-[#EEF1EF] py-1.5 text-[13.5px]">
            <span className={`${CODE} font-bold`}>{r.ma}</span> <span className="text-[#5B6660]">{r.so}</span>
            <BoPhanPill bp={boPhanSo(r.so)} />
            <div className="text-[12.5px] text-[#3F4A44]">
              ETA {ngayVn(r.etaDau)} → {r.ve ? `về ${ngayVn(r.ve)}` : "chưa về"}, <b className="text-[#B42318]">trễ {r.treNgay} ngày</b>
              {r.soLanDoi ? `, dời ETA ${r.soLanDoi} lần` : ""}
            </div>
          </div>
        ))}
        {!tre.length && <p className="text-[13px] text-[#5B6660]">Không có.</p>}
      </div>
      <div>
        <h4 className="mb-1.5 text-[13px] font-bold uppercase tracking-wide text-[#9A5B06]">Thiếu số lượng ({thieu.length})</h4>
        {thieu.slice(0, 60).map((r) => (
          <div key={`${r.pid}|${r.thuTu}`} className="border-b border-[#EEF1EF] py-1.5 text-[13.5px]">
            <span className={`${CODE} font-bold`}>{r.ma}</span> <span className="text-[#5B6660]">{r.soChungTu || r.maPhieu}</span>
            <div className="text-[12.5px] text-[#3F4A44]">
              {r.sl != null ? `File ${fmtQty(r.sl)} ${r.dvt}, nhập ${fmtQty(r.thuc)}` : `Nhập ${fmtQty(r.thuc)} ${r.dvt}`}
              {r.nhanThieu ? ` · nhận thiếu ${fmtQty(r.nhanThieu.sl)} (${r.nhanThieu.ghiChu})` : ""}
              {r.baoThieu ? ` · kho báo thiếu ${fmtQty(r.baoThieu.thieu)} ${r.baoThieu.dv}` : ""}
            </div>
          </div>
        ))}
        {!thieu.length && <p className="text-[13px] text-[#5B6660]">Không có.</p>}
      </div>
      <div>
        <h4 className="mb-1.5 text-[13px] font-bold uppercase tracking-wide text-[#6B46C1]">Không đạt chất lượng ({cl.length})</h4>
        {cl.slice(0, 60).map((r) => (
          <div key={`${r.pid}|${r.thuTu}`} className="border-b border-[#EEF1EF] py-1.5 text-[13.5px]">
            <span className={`${CODE} font-bold`}>{r.ma}</span> <span className="text-[#5B6660]">{r.soChungTu || r.maPhieu}</span>
            <div className="text-[12.5px] text-[#3F4A44]">
              {r.ghiChu}
              {r.nguoi ? ` · ${r.nguoi}` : ""}
            </div>
          </div>
        ))}
        {!cl.length && <p className="text-[13px] text-[#5B6660]">Không có.</p>}
      </div>
    </div>
  );
}
