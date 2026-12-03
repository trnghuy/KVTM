"use client";

import { useEffect, useState } from "react";
import { IconChevronRight, IconLoader2, IconSearch } from "@tabler/icons-react";
import { PhieuNhap, fetchPhieuNhap, fmtQty, mauHien, nccText, tenNgan } from "./khoApi";
import { CODE } from "./khoFonts";
import { ngayTrenTem } from "./temLabel";
import { AppBar, CARD, ErrorBox, FOCUS, LOAI, Notify, Spinner } from "./KhoMobileUi";
import { DonViChon, KhongDuBox, OMetYard, ThieuThua, oCua, soText, useNhapThucTe } from "./khoNhapThucTe";
import { laYard, mSangYd, soTrenFile, ydSangM } from "./khoDonVi";

// Nhập theo invoice trên app (31/10/2026): mở từ màn Nhập kho (camera vẫn là mặc định). Chọn invoice (danh sách còn tem chưa
// nhập + ô tìm; chỉ chứng từ tải ở mục Tải chứng từ) → bảng gọn mỗi mã 1 hàng: STT, mã SÁP / tên / màu, SL trên file, ô thực tế
// (mỗi tem 1 ô "Cây 1, Cây 2"), thiếu / thừa của cả dòng tính ngay khi gõ (Thiếu đỏ, Đủ xanh, Thừa cam). Quy tắc lưu ở
// khoNhapThucTe (dùng chung với web). Dòng chưa in tem (31/10/2026 sau): vẫn gõ được, mỗi cây 1 ô theo số tem dự kiến — lưu là
// tạo tem "chưa in" + nhập kho luôn, bên kho in sau.
// 2/11/2026: SL trên file đúng như file (100 YD); mỗi cây 2 ô Mét / Yard chồng nhau; thiếu / thừa theo đơn vị file.
// 4/11/2026: dòng file ghi FT2 chỉ 1 ô FT2 (lưu ft2, tem giữ FT2).
// Không cho nhập thiếu: dòng thiếu / còn ô trống tô đỏ, liệt kê ở khung đỏ trên nút Nhập, chưa lưu; dòng đủ / dư vẫn lưu.

const ngayVN = (iso: string | null | undefined) => (iso ? ngayTrenTem(iso) : "");

export default function NhapTheoInvoice({ onBack, notify }: { onBack: () => void; notify: Notify }) {
  const [id, setId] = useState<string | null>(null);
  return id ? <InvoiceBang id={id} onBack={() => setId(null)} notify={notify} /> : <ChonInvoice onBack={onBack} onPick={setId} />;
}

function ChonInvoice({ onBack, onPick }: { onBack: () => void; onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [ds, setDs] = useState<PhieuNhap[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(
      () =>
        fetchPhieuNhap(q.trim(), "FILE")
          .then((r) => {
            // Không tìm: invoice còn tem chưa nhập kho hoặc còn dòng chưa in tem. Có tìm: mọi invoice khớp (kể cả đã nhập xong, để sửa).
            setDs(r.filter((p) => p.nguon !== "DAN" && p.soChungTu && (q.trim() ? true : p.soTem > p.soTemNhap || p.soDongChuaIn > 0)));
            setError(null);
          })
          .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách invoice")),
      q ? 300 : 0
    );
    return () => clearTimeout(t);
  }, [q]);
  const tim = q.trim();
  return (
    <>
      <AppBar title="Nhập theo invoice" sub="Chọn invoice để nhập cả danh sách" onBack={onBack} />
      <main className="space-y-3 px-4 pb-[calc(env(safe-area-inset-bottom)_+_24px)] pt-1">
        <label className="relative block">
          <IconSearch size={19} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#637069]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm mã invoice, NCU, mã SAP"
            aria-label="Tìm invoice"
            className="w-full rounded-2xl border border-[#D6DEDA] bg-white py-3 pl-11 pr-3 text-[16px] focus:border-[#1E7B4A] focus:outline-none"
          />
        </label>
        {error && <ErrorBox text={error} />}
        {!ds && !error && <Spinner />}
        {ds && !ds.length && (
          <p className={`${CARD} px-4 py-4 text-[14px] text-[#637069]`}>
            {tim ? "Không có invoice nào khớp." : "Không có invoice nào đang chờ nhập kho. Gõ mã ở ô tìm để mở invoice đã nhập xong."}
          </p>
        )}
        {ds && ds.length > 0 && (
          <section>
            <h2 className="mb-2 px-0.5 text-[15px] font-bold">{tim ? `Tìm thấy ${ds.length} invoice` : `Chờ nhập kho (${ds.length})`}</h2>
            <ul className={`${CARD} divide-y divide-[#EEF1EF] overflow-hidden`}>
              {ds.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => onPick(p.id)} className={`flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[#F7F9F8] ${FOCUS}`}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[17px] font-bold tracking-tight">{p.soChungTu}</div>
                      <div className="truncate text-[13px] text-[#637069]">
                        {nccText(p.nccTen, p.nccMa) || "NCU chưa rõ"}, ngày {ngayVN(p.ngayChungTu)}
                      </div>
                      <div className={`text-[13px] font-semibold ${p.soTem && p.soTemNhap >= p.soTem && !p.soDongChuaIn ? "text-[#1E7B4A]" : "text-[#C2410C]"}`}>
                        Đã nhập {p.soTemNhap}/{p.soTem} tem
                        {p.soDongChuaIn ? <span className="font-normal text-[#637069]">, {p.soDongChuaIn} dòng chưa in tem</span> : null}
                      </div>
                    </div>
                    <IconChevronRight size={18} className="shrink-0 text-[#B4BDB8]" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}

function InvoiceBang({ id, onBack, notify }: { id: string; onBack: () => void; notify: Notify }) {
  const n = useNhapThucTe(id, (text, loi) => notify(text, loi ? "err" : "ok"));
  const { data } = n;
  const p = data?.phieu;
  const hong = Object.keys(n.loiO);
  return (
    <>
      <AppBar title={p ? `Invoice ${p.soChungTu}` : "Nhập theo invoice"} sub={p ? `${nccText(p.nccTen, p.nccMa) || "NCU chưa rõ"}, ${p.maPhieu}` : undefined} onBack={onBack} />
      <main className="space-y-3 px-4 pt-1">
        {n.error && <ErrorBox text={n.error} />}
        {!data && !n.error && <Spinner />}
        {data && p && (
          <>
            {/* 7/11/2026: tóm tắt đầu trang (ngày chứng từ; số dòng, tem đã nhập) thay đoạn chữ dài. */}
            <div className={`${CARD} grid grid-cols-2 divide-x divide-[#EEF1EF]`}>
              <div className="px-3.5 py-2.5">
                <div className="text-[12px] text-[#637069]">Ngày chứng từ</div>
                <div className="text-[16px] font-bold tabular-nums">{ngayVN(p.ngayChungTu)}</div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[12px] text-[#637069]">{data.dong.length} dòng hàng</div>
                <div className="text-[16px] font-bold tabular-nums">
                  Đã nhập {n.daNhapN}/{n.soTem} tem
                </div>
                {n.chuaInN > 0 && <div className="text-[12px] font-semibold text-[#6B46C1]">{n.chuaInN} dòng chưa in tem</div>}
              </div>
            </div>
            <p className="px-0.5 text-[13px] leading-snug text-[#3E4943]">
              Gõ số thực tế từng tem, đơn vị khác file thì đổi ở ô ĐVT. Mỗi dòng phải đủ hoặc dư số trên file (dòng đã xác nhận nhận thiếu: đủ số nhận) mới lưu được.
              {n.chuaInN > 0 && " Dòng chưa in tem: gõ số là tạo tem và nhập kho luôn, bên kho in sau."}
            </p>
            {n.bao && (
              <p className={`rounded-xl px-3.5 py-2.5 text-[14px] font-semibold ring-1 ${n.bao.loi ? "bg-[#FFF8EE] text-[#B45309] ring-[#F3D9B5]" : "bg-[#E5F3EB] text-[#1E7B4A] ring-[#BFE0CC]"}`}>
                {n.bao.text}
              </p>
            )}
            {hong.length > 0 && (
              <ul className="space-y-1.5 rounded-xl bg-[#FFF8EE] px-3.5 py-2.5 text-[13px] text-[#8A4B08] ring-1 ring-[#F3D9B5]">
                {hong.map((key) => (
                  <li key={key}>
                    <b>{n.tenLoi(key)}</b>: {n.loiO[key]}
                  </li>
                ))}
              </ul>
            )}
            {/* 7/11/2026: mỗi dòng 1 thẻ 3 cột — mã / tên / màu | SL trên file + đơn vị file + thiếu / đủ | ĐVT + ô thực tế từng
                cây (Cây 1, Cây 2… xếp dọc). */}
            <ul className="space-y-2.5">
              {data.dong.map((d, i) => {
                const chuaIn = !d.tems.length;
                const os = oCua(d);
                const m = mauHien(d.mau, d.ten);
                const f = soTrenFile(d);
                const dv = n.donVi(d);
                return (
                  <li
                    key={d.thuTu}
                    className={`${CARD} grid grid-cols-[minmax(0,1fr)_68px_minmax(0,142px)] ${n.dongThieu(d) ? "!bg-[#FFF1F1] ring-1 ring-[#F2B8B5]" : ""}`}
                  >
                    <div className="min-w-0 px-3 py-3">
                      <div className="flex items-start gap-2">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EEF1EF] text-[12px] font-bold tabular-nums text-[#3E4943]">
                          {i + 1}
                        </span>
                        <div className="min-w-0">
                          <div className={`${CODE} text-[15px] font-bold leading-tight text-black`}>{d.ma}</div>
                          <div className="mt-0.5 text-[12.5px] font-semibold leading-snug text-[#26302B]">{tenNgan(d.ten)}</div>
                        </div>
                      </div>
                      {m.text && <span className="mt-1.5 inline-block rounded-md bg-[#F4F6F5] px-1.5 py-0.5 text-[12px] leading-snug text-[#3E4943]">{m.text}</span>}
                      {chuaIn && <div className="mt-1 text-[12px] font-semibold text-[#6B46C1]">Chưa in tem</div>}
                      {n.daBao(d) && <div className="mt-1 text-[12px] font-semibold leading-snug text-[#B42318]">{n.daBao(d)}</div>}
                    </div>
                    <div className="border-l border-[#EEF1EF] px-1.5 py-3 text-center">
                      <div className="text-[11px] font-semibold text-[#637069]">SL file</div>
                      {f.sl != null ? (
                        <>
                          <div className="mt-0.5 text-[18px] font-bold leading-tight tabular-nums">{fmtQty(f.sl)}</div>
                          <div className="text-[12px] font-semibold text-[#637069]">{f.dvt || "—"}</div>
                        </>
                      ) : (
                        <div className="mt-0.5 text-[18px] font-bold leading-tight">—</div>
                      )}
                      {/* 9/11/2026: đã xác nhận nhận thiếu — thiếu / đủ so với số nhận. */}
                      {d.nhanThieu && (
                        <div className="mt-1 rounded-md bg-[#FFF4E5] px-1 py-0.5 text-[11.5px] font-semibold leading-tight text-[#9A3412]" title={d.nhanThieu.ghiChu}>
                          Nhận {fmtQty(d.nhanThieu.sl)}
                          {f.dvt ? ` ${f.dvt}` : ""}
                        </div>
                      )}
                      <div className="mt-1.5 text-[12px] leading-tight">
                        <ThieuThua t={n.thieuCua(d)} />
                      </div>
                    </div>
                    <div className="min-w-0 border-l border-[#EEF1EF] px-2 py-2.5">
                      <div className="mb-1 text-[11px] font-semibold text-[#637069]">ĐVT</div>
                      <DonViChon
                        d={d}
                        value={dv}
                        onChange={(u) => n.doiDonVi(d, u)}
                        disabled={n.busy}
                        className="mb-2 block h-9 w-full rounded-lg border border-[#C9D6CE] bg-[#F4F8F5] px-1.5 text-[13px] font-semibold text-[#1E5B3A]"
                      />
                      {os.map((o, ci) => {
                        const t = o.tem;
                        const kt = n.k(o);
                        // 19/11/2026: dòng chưa in tem, 1 ô, đã xác nhận nhận thiếu → gợi ý số nhận (đơn vị file).
                        const nt = !t && d.nhanThieu && os.length === 1 ? d.nhanThieu.sl : null;
                        const ntMet = nt == null ? null : laYard(f.dvt) ? ydSangM(nt) : nt;
                        const loi = n.loiCua(o);
                        return (
                          <div key={o.key} className={ci ? "mt-2.5 border-t border-dashed border-[#E3E8E5] pt-2" : ""}>
                            {os.length > 1 && <div className="mb-0.5 text-[11.5px] font-semibold text-[#637069]">Cây {o.cay}</div>}
                            <OMetYard
                              met={n.vals[o.key] ?? ""}
                              yard={n.yd[o.key] ?? ""}
                              onMet={(v) => n.datGiaTri(o, v)}
                              onYard={(v) => n.datYard(o, v)}
                              don={dv !== "M" ? dv : undefined}
                              attr="data-inv"
                              okey={o.key}
                              disabled={n.busy}
                              phMet={t && !t.daNhap ? soText(t.soLuong) : ntMet != null ? soText(ntMet) : ""}
                              phYard={t && !t.daNhap && t.soLuong != null ? soText(mSangYd(t.soLuong)) : nt != null && laYard(f.dvt) ? soText(nt) : ntMet != null ? soText(mSangYd(ntMet)) : ""}
                              invalid={!!kt.loi}
                              label={`Thực tế ${d.ma}${os.length > 1 ? ` cây ${o.cay}` : ""}`}
                              dvCls="w-[34px] shrink-0 text-[12px] font-semibold text-[#637069]"
                              inputCls={`h-10 min-w-0 flex-1 rounded-lg border px-2 text-right text-[16px] font-bold tabular-nums text-black placeholder:font-normal placeholder:text-[#B4BDB8] ${
                                kt.loi || loi
                                  ? "border-[#E8A27A] bg-[#FFF5EC]"
                                  : t?.daNhap
                                    ? kt.doi
                                      ? "border-[#E8C27A] bg-[#FFF8E6]"
                                      : "border-[#CFE3D6] bg-[#F1F8F4]"
                                    : "border-[#D6DEDA] bg-white focus:border-[#1E7B4A]"
                              }`}
                            />
                            {(kt.loi || loi || t?.daNhap) && (
                              <div className="mt-1 truncate text-[11.5px] font-semibold leading-tight">
                                {kt.loi ? (
                                  <span className="text-[#B42318]">{kt.loi}</span>
                                ) : loi ? (
                                  <span className="text-[#B45309]">chưa lưu</span>
                                ) : (
                                  <span className="text-[#1E7B4A]">{kt.doi ? "sửa số đã nhập" : "đã nhập"}</span>
                                )}
                              </div>
                            )}
                            <div className="mt-0.5 truncate text-[11px] leading-tight text-[#8A958F]">{t ? t.id : "tạo tem mới"}</div>
                            {t?.chuaIn && <div className="text-[11px] font-semibold leading-tight text-[#6B46C1]">chưa in tem</div>}
                          </div>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
            <input
              value={n.note}
              onChange={(e) => n.setNote(e.target.value)}
              placeholder="Ghi chú chung, ví dụ: hàng về lô 2"
              aria-label="Ghi chú"
              className="w-full rounded-xl border border-[#D6DEDA] bg-white px-4 py-3 text-[15px] focus:border-[#1E7B4A] focus:outline-none"
            />
          </>
        )}
        <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-[#F4F6F5] via-[#F4F6F5] to-transparent px-4 pb-[calc(env(safe-area-inset-bottom)_+_12px)] pt-4">
          {data && (
            <div className="mb-2">
              <KhongDuBox ds={n.khongDu} onBao={n.baoThieu} busy={n.busy} />
            </div>
          )}
          {n.hint && <p className="mb-2 text-center text-[13px] font-semibold text-[#B45309]">{n.hint}</p>}
          <button
            type="button"
            onClick={n.luu}
            disabled={!n.coTheLuu}
            className={`inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-bold text-white disabled:opacity-40 ${FOCUS}`}
            style={{ background: LOAI.NHAP.fg }}
          >
            {n.busy && <IconLoader2 size={19} className="animate-spin" />}
            {n.nutLuu}
          </button>
        </div>
      </main>
    </>
  );
}
