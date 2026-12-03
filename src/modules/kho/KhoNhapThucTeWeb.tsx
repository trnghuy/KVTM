"use client";

import { useEffect, useState } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import { PhieuNhap, fetchPhieuNhap, fmtQty, mauHien, nccText, tenNgan } from "./khoApi";
import { CODE } from "./khoFonts";
import { ngayTrenTem } from "./temLabel";
import { Bao, Modal, Spin } from "./KhoPhieuXuatView";
import { BTN_LINE, BTN_MAIN, SearchBox, TH } from "./KhoWebUi";
import { DonViChon, KhongDuBox, OMetYard, ThieuThua, oCua, soText, useNhapThucTe } from "./khoNhapThucTe";
import { laYard, mSangYd, soTrenFile, ydSangM } from "./khoDonVi";

// Nhập số thực tế trên web kho (31/10/2026): cùng quy tắc với app (khoNhapThucTe) — trong chi tiết phiếu nhập (nút "Nhập số
// thực tế") và khung riêng "Nhập theo invoice" ở mục Phiếu nhập. Dòng chưa in tem: mỗi cây 1 ô, lưu là tạo tem "chưa in" +
// nhập kho luôn. Ai vào web kho cũng nhập được.
// 2/11/2026: SL trên file đúng như file (100 YD); mỗi tem 2 ô Mét / Yard chồng nhau; thiếu / thừa theo đơn vị file.
// 4/11/2026: dòng file ghi FT2 chỉ 1 ô FT2 (lưu ft2, tem giữ FT2).
// Không cho nhập thiếu: dòng thiếu / còn ô trống tô đỏ, liệt kê ở khung đỏ trên nút Nhập, chưa lưu; dòng đủ / dư vẫn lưu.

const ngayVN = (iso: string | null | undefined) => (iso ? ngayTrenTem(iso) : "");
// Vạch dọc giữa các cột bảng nhập số thực tế.
const VACH = "border-l border-[#EEF1EF]";

// onDaLuu: gọi sau mỗi lần lưu (khung chi tiết phiếu / danh sách tải lại).
export function BangNhapThucTe({ id, onDaLuu }: { id: string; onDaLuu?: () => void }) {
  const n = useNhapThucTe(id, () => onDaLuu?.());
  const { data } = n;
  const hong = Object.keys(n.loiO);
  if (n.error) return <Bao loi>{n.error}</Bao>;
  if (!data) return <Spin />;
  return (
    <div className="space-y-3">
      <p className="text-[14px] text-[#3F4A44]">
        Đã nhập <b>{n.daNhapN}</b>/{n.soTem} tem. Gõ số thực tế từng tem theo đơn vị của dòng (Mét / Yard: gõ ô nào ô kia tự đổi; số xám là số có sẵn). Đơn vị
        khác file thì đổi ở cột ĐVT nhập. Mỗi dòng phải điền đủ các ô và đủ hoặc dư số trên file (dòng đã xác nhận nhận thiếu: đủ số nhận) mới lưu được; dòng thiếu không lưu.
        {n.chuaInN > 0 && <span className="font-semibold text-[#6B46C1]"> {n.chuaInN} dòng chưa in tem: gõ số là tạo tem và nhập kho luôn, in tem sau.</span>}
      </p>
      {n.bao && <Bao loi={n.bao.loi}>{n.bao.text}</Bao>}
      {hong.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-[#F3D9B5] bg-[#FFF8EE] px-4 py-2.5 text-[13.5px] text-[#8A4B08]">
          {hong.map((key) => (
            <li key={key}>
              <b>{n.tenLoi(key)}</b>: {n.loiO[key]}
            </li>
          ))}
        </ul>
      )}
      {/* 7/11/2026: chia cột rõ — Mã SAP + tên | Màu | SL trên file (số + đơn vị file) | ĐVT nhập | Thực tế từng cây | Thiếu / thừa. */}
      <div className="overflow-x-auto rounded-xl border border-[#E3E8E5]">
        <table className="w-full">
          <thead className="bg-[#F6F8F7]">
            <tr>
              <th className={`${TH} w-12 pl-4 text-right`}>STT</th>
              <th className={`${TH} ${VACH}`}>Mã SAP, tên vật tư</th>
              <th className={`${TH} ${VACH}`}>Màu</th>
              <th className={`${TH} ${VACH} text-center`}>SL trên file</th>
              <th className={`${TH} ${VACH}`}>ĐVT nhập</th>
              <th className={`${TH} ${VACH}`}>Số lượng thực tế</th>
              <th className={`${TH} ${VACH} pr-4 text-center`}>Thiếu / thừa</th>
            </tr>
          </thead>
          <tbody>
            {data.dong.map((d, i) => {
              const os = oCua(d);
              const m = mauHien(d.mau, d.ten);
              const f = soTrenFile(d);
              const dv = n.donVi(d);
              return (
                <tr key={d.thuTu} className={`border-t border-[#EEF1EF] align-top ${n.dongThieu(d) ? "bg-[#FFF1F1]" : ""}`}>
                  <td className="py-3 pl-4 pr-3 text-right text-[13.5px] tabular-nums text-[#5B6660]">{i + 1}</td>
                  <td className={`min-w-[200px] px-3 py-3 ${VACH}`}>
                    <div className={`${CODE} text-[17px] font-bold leading-tight text-black`}>{d.ma}</div>
                    <div className="mt-0.5 text-[13px] font-semibold leading-snug text-[#26302B]">{tenNgan(d.ten)}</div>
                    {!d.tems.length && <div className="mt-0.5 text-[12.5px] font-semibold text-[#6B46C1]">Chưa in tem</div>}
                    {n.daBao(d) && <div className="mt-0.5 text-[12.5px] font-semibold text-[#B42318]">{n.daBao(d)}</div>}
                  </td>
                  <td className={`min-w-[90px] max-w-[160px] px-3 py-3 text-[13px] text-[#3F4A44] ${VACH}`}>{m.text || <span className="text-[#8A948F]">–</span>}</td>
                  <td className={`whitespace-nowrap px-3 py-3 text-center tabular-nums ${VACH}`}>
                    {f.sl != null ? (
                      <>
                        <div className="text-[17px] font-bold leading-tight">{fmtQty(f.sl)}</div>
                        <div className="text-[12.5px] font-semibold text-[#5B6660]">{f.dvt || "—"}</div>
                      </>
                    ) : (
                      "—"
                    )}
                    {/* 9/11/2026: đã xác nhận nhận thiếu — thiếu / đủ so với số nhận. */}
                    {d.nhanThieu && (
                      <div className="mt-1 rounded-md bg-[#FFF4E5] px-1.5 py-0.5 text-[12px] font-semibold text-[#9A3412]" title={d.nhanThieu.ghiChu}>
                        Nhận thiếu: {fmtQty(d.nhanThieu.sl)}
                        {f.dvt ? ` ${f.dvt}` : ""}
                      </div>
                    )}
                  </td>
                  <td className={`px-3 py-3 ${VACH}`}>
                    <DonViChon
                      d={d}
                      value={dv}
                      onChange={(u) => n.doiDonVi(d, u)}
                      disabled={n.busy}
                      className="block h-9 w-[140px] rounded-lg border border-[#C9D6CE] bg-[#F4F8F5] px-2 text-[13px] font-semibold text-[#1E5B3A]"
                    />
                  </td>
                  <td className={`px-3 py-2 ${VACH}`}>
                    <div className="flex flex-wrap gap-x-4 gap-y-2">
                      {os.map((o) => {
                        const t = o.tem;
                        const kt = n.k(o);
                        // 19/11/2026: dòng chưa in tem, 1 ô, đã xác nhận nhận thiếu → gợi ý số nhận (đơn vị file).
                        const nt = !t && d.nhanThieu && os.length === 1 ? d.nhanThieu.sl : null;
                        const ntMet = nt == null ? null : laYard(f.dvt) ? ydSangM(nt) : nt;
                        const loi = n.loiCua(o);
                        return (
                          <div key={o.key} className="block w-[150px]">
                            <span className="block text-[12px] font-semibold text-[#5B6660]">{os.length > 1 ? `Cây ${o.cay}` : "Thực tế"}</span>
                            <OMetYard
                              met={n.vals[o.key] ?? ""}
                              yard={n.yd[o.key] ?? ""}
                              onMet={(v) => n.datGiaTri(o, v)}
                              onYard={(v) => n.datYard(o, v)}
                              don={dv !== "M" ? dv : undefined}
                              attr="data-ntt"
                              okey={o.key}
                              disabled={n.busy}
                              phMet={t && !t.daNhap ? soText(t.soLuong) : ntMet != null ? soText(ntMet) : ""}
                              phYard={t && !t.daNhap && t.soLuong != null ? soText(mSangYd(t.soLuong)) : nt != null && laYard(f.dvt) ? soText(nt) : ntMet != null ? soText(mSangYd(ntMet)) : ""}
                              invalid={!!kt.loi}
                              label={`Thực tế ${d.ma}${os.length > 1 ? ` cây ${o.cay}` : ""}`}
                              dvCls="w-[34px] shrink-0 text-[12.5px] font-semibold text-[#5B6660]"
                              inputCls={`h-9 min-w-0 flex-1 rounded-lg border px-2 text-right text-[15px] font-bold tabular-nums text-black placeholder:font-normal placeholder:text-[#B4BDB8] ${
                                kt.loi || loi
                                  ? "border-[#E8A27A] bg-[#FFF5EC]"
                                  : t?.daNhap
                                    ? kt.doi
                                      ? "border-[#E8C27A] bg-[#FFF8E6]"
                                      : "border-[#CFE3D6] bg-[#F1F8F4]"
                                    : "border-[#D5DDD8] bg-white focus:border-[#0B6B3A]"
                              }`}
                            />
                            <span className="mt-0.5 block truncate text-[11.5px] leading-tight">
                              {kt.loi ? (
                                <span className="font-semibold text-[#B42318]">{kt.loi}</span>
                              ) : loi ? (
                                <span className="font-semibold text-[#B45309]">chưa lưu</span>
                              ) : t?.daNhap ? (
                                <span className="font-semibold text-[#1E7B4A]">{kt.doi ? "sửa số đã nhập" : "đã nhập"}</span>
                              ) : (
                                <span className="text-[#8A948F]">{t ? `${t.id}${t.chuaIn ? ", chưa in" : ""}` : "tạo tem mới"}</span>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </td>
                  <td className={`whitespace-nowrap px-3 py-3 pr-4 text-center text-[13.5px] ${VACH}`}>
                    <ThieuThua t={n.thieuCua(d)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <KhongDuBox ds={n.khongDu} onBao={n.baoThieu} busy={n.busy} />
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={n.note}
          onChange={(e) => n.setNote(e.target.value)}
          placeholder="Ghi chú chung, ví dụ: hàng về lô 2"
          aria-label="Ghi chú"
          className="min-h-11 min-w-[240px] flex-1 rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[14px] focus:border-[#0B6B3A] focus:outline-none"
        />
        {n.hint && <span className="text-[13.5px] font-semibold text-[#B45309]">{n.hint}</span>}
        <button type="button" onClick={n.luu} disabled={!n.coTheLuu} className={BTN_MAIN}>
          {n.busy && <IconLoader2 size={18} className="animate-spin" />} {n.nutLuu}
        </button>
      </div>
    </div>
  );
}

// Khung "Nhập theo invoice" ở mục Phiếu nhập: chọn invoice (chờ nhập kho / gõ tìm) → bảng nhập số thực tế.
export function NhapTheoInvoiceModal({ onClose, onDaLuu }: { onClose: () => void; onDaLuu: () => void }) {
  const [chon, setChon] = useState<PhieuNhap | null>(null);
  const [q, setQ] = useState("");
  const [ds, setDs] = useState<PhieuNhap[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(
      () =>
        fetchPhieuNhap(q.trim(), "FILE")
          .then((r) => {
            setDs(r.filter((p) => p.nguon !== "DAN" && p.soChungTu && (q.trim() ? true : p.soTem > p.soTemNhap || p.soDongChuaIn > 0)));
            setError(null);
          })
          .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách invoice")),
      q ? 300 : 0
    );
    return () => clearTimeout(t);
  }, [q]);

  if (chon) {
    return (
      <Modal label={`Nhập số thực tế, invoice ${chon.soChungTu}`} onClose={onClose} full>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-[#3F4A44]">
            <span>
              {nccText(chon.nccTen, chon.nccMa) || "NCU chưa rõ"}, phiếu <b className={`${CODE} text-[16px]`}>{chon.maPhieu}</b>, ngày {ngayVN(chon.ngayChungTu)}
            </span>
            <button type="button" onClick={() => setChon(null)} className="min-h-9 rounded-lg px-2 font-semibold text-[#0B6B3A] hover:underline">
              Chọn invoice khác
            </button>
          </div>
          <BangNhapThucTe id={chon.id} onDaLuu={onDaLuu} />
        </div>
      </Modal>
    );
  }
  const tim = q.trim();
  return (
    <Modal label="Nhập theo invoice" onClose={onClose} wide>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        <SearchBox value={q} onChange={setQ} placeholder="Tìm mã invoice, NCU, mã SAP" className="w-full" />
        {error && <Bao loi>{error}</Bao>}
        {!ds && !error && <Spin />}
        {ds && !ds.length && (
          <p className="py-6 text-center text-[14px] text-[#5B6660]">{tim ? "Không có invoice nào khớp." : "Không có invoice nào đang chờ nhập kho. Gõ mã để mở invoice đã nhập xong."}</p>
        )}
        {ds && ds.length > 0 && (
          <div>
            <h4 className="mb-2 text-[14px] font-semibold text-[#5B6660]">{tim ? `Tìm thấy ${ds.length} invoice` : `Chờ nhập kho (${ds.length})`}</h4>
            <ul className="divide-y divide-[#EEF1EF] overflow-hidden rounded-xl border border-[#E3E8E5]">
              {ds.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setChon(p)} className="flex w-full flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-left hover:bg-[#F8FAF9] focus-visible:bg-[#F8FAF9] focus-visible:outline-none">
                    <span className="min-w-[160px] text-[16px] font-bold">{p.soChungTu}</span>
                    <span className="min-w-0 flex-1 truncate text-[14px] text-[#3F4A44]">
                      {nccText(p.nccTen, p.nccMa) || "NCU chưa rõ"}, ngày {ngayVN(p.ngayChungTu)}
                    </span>
                    <span className={`text-[13.5px] font-semibold ${p.soTem && p.soTemNhap >= p.soTem && !p.soDongChuaIn ? "text-[#0E7A43]" : "text-[#C2410C]"}`}>
                      Đã nhập {p.soTemNhap}/{p.soTem} tem
                      {p.soDongChuaIn ? <span className="font-normal text-[#5B6660]">, {p.soDongChuaIn} dòng chưa in tem</span> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="flex justify-end border-t border-[#E3E8E5] px-5 py-3.5">
        <button type="button" onClick={onClose} className={BTN_LINE}>
          Đóng
        </button>
      </div>
    </Modal>
  );
}
