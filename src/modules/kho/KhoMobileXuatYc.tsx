"use client";

import { useCallback, useEffect, useState } from "react";
import { IconChevronDown, IconLoader2 } from "@tabler/icons-react";
import { PhieuChiTiet, TemTon, fetchPhieuChiTiet, fetchTemTheoMa, fmtQty, moveTemsNhieu, tenNgan } from "./khoApi";
import { CODE } from "./khoFonts";
import { AppBar, CARD, ErrorBox, FOCUS, LOAI, Notify, Spinner } from "./KhoMobileUi";
import { OXuat, ydTheoMet } from "./KhoMobileXuat";
import { kieuOXuat } from "./khoDonVi";

// Xuất theo yêu cầu xuất trên app (4/11/2026): mở từ QR trên phiếu in (/kho?v=xuat&px=<id>) hoặc chọn phiếu ở màn Xuất kho. Mỗi
// mã 1 ô số thực xuất — không phải quét / tìm từng tem: máy tự trừ vào các tem còn tồn của mã đó, tem nhập cũ trước; bấm "Tem bị
// trừ" để xem / đổi số từng tem. Nơi nhận = đơn vị nhận trên phiếu. Ít hơn yêu cầu vẫn lưu (phiếu còn thiếu, xuất bù lần sau);
// nhiều hơn yêu cầu thì cảnh báo, vẫn lưu; vượt tồn của mã thì chặn.
// Ô số theo đơn vị tem như xuất ngay (OXuat): tem M 2 ô Mét / Yard tự đổi (số lưu là mét), FT2 / PAA… 1 ô — cả ô mỗi mã lẫn ô
// từng tem bị trừ.
// 03/12/2026 (người dùng chốt): mã có tồn ở nhiều NGÀY NHẬP thì bắt buộc chọn 1 ngày nhập trước khi gõ số; máy chỉ trừ tem của
// ngày đó (phiếu in đã chia số theo ngày nhập — hiện số còn cần của từng ngày). Mã chỉ 1 ngày nhập: như cũ.

const XUAT = LOAI.XUAT;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const so = (raw: string) => {
  const t = raw.trim().replace(/\s/g, "").replace(",", ".");
  return t && /^\d+(\.\d+)?$/.test(t) ? r3(Number(t)) : null;
};
const soText = (n: number) => String(n).replace(".", ",");
const ngayVn = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");
// Trừ n vào các tem theo thứ tự (nhập cũ trước), mỗi tem tối đa tồn của nó.
function phanBo(tems: TemTon[], n: number): Record<string, number> {
  const out: Record<string, number> = {};
  let con = n;
  for (const t of tems) {
    if (con <= 0.0005) break;
    const lay = r3(Math.min(t.ton, con));
    if (lay > 0) out[t.id] = lay;
    con = r3(con - lay);
  }
  return out;
}
// Ô của 1 mã: tong = chữ ô tổng (mét / đơn vị tem), yd = chữ ô Yard; tay = số từng tem người dùng tự sửa (null = máy tự chia theo
// tổng), tayYd = chữ ô Yard từng tem.
type OMa = { tong: string; yd: string; tay: Record<string, string> | null; tayYd: Record<string, string> | null };
const O_TRONG: OMa = { tong: "", yd: "", tay: null, tayYd: null };

export default function XuatYeuCauScreen({ phieuId, onBack, notify }: { phieuId: string; onBack: () => void; notify: Notify }) {
  const [p, setP] = useState<PhieuChiTiet | null>(null);
  const [tems, setTems] = useState<Record<string, TemTon[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [o, setO] = useState<Record<string, OMa>>({});
  const [mo, setMo] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [loiLuu, setLoiLuu] = useState<string[]>([]);
  // Ngày nhập đã chọn của mã có tồn ở nhiều ngày nhập.
  const [chonNgay, setChonNgay] = useState<Record<string, string>>({});
  const tai = useCallback(() => {
    Promise.all([fetchPhieuChiTiet(phieuId), fetchTemTheoMa(phieuId)])
      .then(([ct, t]) => {
        setP(ct);
        setTems(t);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được phiếu"));
  }, [phieuId]);
  useEffect(() => tai(), [tai]);

  // Các ngày nhập còn tồn của mã (cũ trước); tem dùng để trừ = tem của ngày đã chọn (mã 1 ngày: mọi tem).
  const ngayCua = (ma: string) => [...new Set((tems[ma] || []).map((t) => t.ngayNhap || ""))].sort();
  const canChon = (ma: string) => ngayCua(ma).length > 1;
  const temDung = (ma: string) => {
    const ds = tems[ma] || [];
    if (!canChon(ma)) return ds;
    const n = chonNgay[ma];
    return n == null ? [] : ds.filter((t) => (t.ngayNhap || "") === n);
  };
  const tonCua = (ma: string) => r3(temDung(ma).reduce((n, t) => n + t.ton, 0));
  // Số còn cần của 1 ngày nhập theo phiếu (đã chia lúc duyệt) — null khi phiếu không chia ngày đó.
  const canNgay = (ma: string, ngay: string) => {
    const x = (p?.dong.find((d) => d.ma === ma)?.ngay || []).find((n) => n.ngay === ngay);
    return x ? r3(Math.max(0, x.sl - x.daXuat)) : null;
  };
  // Số từng tem sẽ xuất của 1 mã (tự chia hoặc người dùng sửa).
  const chia = (ma: string): Record<string, number> => {
    const x = o[ma];
    if (!x) return {};
    if (x.tay) return Object.fromEntries(Object.entries(x.tay).map(([id, v]) => [id, so(v) ?? 0]).filter(([, v]) => (v as number) > 0));
    const n = so(x.tong);
    return n && n > 0 ? phanBo(temDung(ma), n) : {};
  };
  const tongCua = (ma: string) => {
    const x = o[ma];
    if (!x) return null;
    if (x.tay) return r3(Object.values(chia(ma)).reduce((a, b) => a + b, 0));
    return so(x.tong);
  };
  const ktra = (ma: string, conLai: number) => {
    const x = o[ma];
    if (!x || (!x.tay && !x.tong.trim())) return { tone: "" as const, text: "" };
    const n = tongCua(ma);
    if (n == null) return { tone: "loi" as const, text: "Số không hợp lệ" };
    const ton = tonCua(ma);
    if (n > ton + 0.0005) return { tone: "loi" as const, text: canChon(ma) ? `Vượt tồn, ngày nhập ${ngayVn(chonNgay[ma] || "")} chỉ còn ${fmtQty(ton)}` : `Vượt tồn, cả mã chỉ còn ${fmtQty(ton)}` };
    if (x.tay && temDung(ma).some((t) => (so(x.tay![t.id] || "") ?? 0) > t.ton + 0.0005)) return { tone: "loi" as const, text: "Có tem nhập quá tồn của tem" };
    if (n > conLai + 0.0005) return { tone: "vang" as const, text: `Nhiều hơn yêu cầu ${fmtQty(r3(n - conLai))}, vẫn xuất được` };
    if (n < conLai - 0.0005) return { tone: "" as const, text: `Còn thiếu ${fmtQty(r3(conLai - n))} so với yêu cầu` };
    return { tone: "du" as const, text: "Đủ yêu cầu" };
  };

  const dong = p?.dong || [];
  const dangGo = dong.filter((d) => (tongCua(d.ma) ?? 0) > 0);
  const coLoi = dong.some((d) => ktra(d.ma, d.conLai).tone === "loi");
  // Mã nhiều ngày nhập chưa chọn ngày thì bỏ qua (phải chọn ngày trước); đã chọn ngày: điền số còn cần của ngày đó.
  const canDien = (ma: string, conLai: number) => {
    const n = canChon(ma) ? canNgay(ma, chonNgay[ma] || "") : null;
    return r3(Math.min(n ?? conLai, conLai, tonCua(ma)));
  };
  const dienDu = () =>
    setO(
      Object.fromEntries(
        dong
          .filter((d) => d.conLai > 0 && tonCua(d.ma) > 0 && canDien(d.ma, d.conLai) > 0)
          .map((d) => {
            const tong = soText(canDien(d.ma, d.conLai));
            return [d.ma, { ...O_TRONG, tong, yd: ydTheoMet(tong) }];
          })
      )
    );

  async function luu() {
    if (!p || busy || coLoi || !dangGo.length) return;
    const items = dangGo.flatMap((d) => Object.entries(chia(d.ma)).map(([temId, soLuong]) => ({ temId, soLuong })));
    const vang = dangGo.filter((d) => ktra(d.ma, d.conLai).tone === "vang").length;
    if (!confirm(`Xuất ${dangGo.length} mã (${items.length} tem) cho ${p.donViNhan}?${vang ? `\n${vang} mã nhiều hơn yêu cầu, máy ghi cảnh báo.` : ""}`)) return;
    setBusy(true);
    setLoiLuu([]);
    try {
      const r = await moveTemsNhieu("xuat", items, note.trim(), { phieuXuatId: p.id, noiNhan: p.donViNhan });
      const xong = r.phieu?.trangThai === "DA_XUAT_DU";
      notify(`Đã xuất ${r.done.length} tem${r.skipped.length ? `, ${r.skipped.length} tem không lưu được` : ""}.${xong ? ` Phiếu ${p.maPhieu} đã xuất đủ.` : ""}`, r.done.length ? "ok" : "err");
      setLoiLuu(r.skipped.map((s) => `${s.temId}: ${s.reason}`));
      setO({});
      setNote("");
      tai();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không lưu được. Kiểm tra mạng rồi bấm lại.", "err");
    } finally {
      setBusy(false);
    }
  }

  const chuaDuyet = p && (p.trangThai === "NHAP" || p.trangThai === "TRA_LAI");
  const dong2 = p && (p.trangThai === "DA_DONG" || p.trangThai === "DA_XUAT_DU");
  return (
    <div className="fixed inset-0 flex flex-col bg-[#F4F6F5]">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <AppBar title="Xuất theo yêu cầu" sub={p ? `${p.maPhieu}, ${p.donViNhan}` : undefined} onBack={onBack} />
        <main className="space-y-3 px-4 pb-6 pt-1">
          {error && <ErrorBox text={error} />}
          {!p && !error && <Spinner />}
          {p && (
            <>
              <div className={`${CARD} space-y-0.5 px-4 py-3 text-[14px] text-[#3E4943]`}>
                {p.so && (
                  <div>
                    SO <b className={`${CODE} text-[16px] text-[#1A2420]`}>{p.so}</b>
                    {p.project && <span className="block text-[13px]">Project {p.project}</span>}
                  </div>
                )}
                <div>
                  Đơn vị nhận <b className="text-[#1A2420]">{p.donViNhan}</b>
                </div>
                <div>Lý do: {p.lyDo}</div>
                {p.soXkSap && <div>Số XK SAP: {p.soXkSap}</div>}
                <div>
                  {p.soMaDu}/{p.soMa} mã đã đủ yêu cầu
                </div>
              </div>
              {chuaDuyet && <ErrorBox text="Yêu cầu này chưa được duyệt, chưa xuất được." />}
              {dong2 && <ErrorBox text={p.trangThai === "DA_DONG" ? "Phiếu đã đóng, không xuất theo phiếu này nữa." : "Phiếu đã xuất đủ."} />}
              {!chuaDuyet && !dong2 && (
                <button type="button" onClick={dienDu} className={`min-h-11 w-full rounded-2xl border-2 bg-white text-[15px] font-bold active:bg-[#F1F4F2] ${FOCUS}`} style={{ borderColor: XUAT.fg, color: XUAT.fg }}>
                  Điền đủ theo yêu cầu (không quá tồn)
                </button>
              )}
              {loiLuu.length > 0 && <ErrorBox text={loiLuu.join("; ")} />}
              <ul className="space-y-2.5">
                {dong.map((d) => {
                  const tatCa = tems[d.ma] || [];
                  const nhieuNgay = canChon(d.ma);
                  const ngayChon = chonNgay[d.ma];
                  const ds = temDung(d.ma);
                  const ton = tonCua(d.ma);
                  const x = o[d.ma] || O_TRONG;
                  const kt = ktra(d.ma, d.conLai);
                  const c = chia(d.ma);
                  const khoa = !!chuaDuyet || !!dong2 || !ds.length;
                  const tonTat = r3(tatCa.reduce((n, t) => n + t.ton, 0));
                  // Ô theo đơn vị trên tem của mã (tem cùng mã cùng đơn vị); tem sửa tay thì ô tổng hiện tổng các tem.
                  const dvTem = ds[0]?.dvt || d.dvt;
                  const tongHien = x.tay ? soText(tongCua(d.ma) ?? 0) : x.tong;
                  const doiTem = (id: string, met: string, yd: string) =>
                    setO((m) => {
                      const cu = m[d.ma] || O_TRONG;
                      const tay = cu.tay || Object.fromEntries(Object.entries(chia(d.ma)).map(([tid, v]) => [tid, soText(v)]));
                      const tayYd = cu.tayYd || Object.fromEntries(Object.entries(tay).map(([tid, v]) => [tid, ydTheoMet(v)]));
                      return { ...m, [d.ma]: { ...cu, tay: { ...tay, [id]: met }, tayYd: { ...tayYd, [id]: yd } } };
                    });
                  return (
                    <li key={d.ma} className={`${CARD} overflow-hidden ${kt.tone === "loi" ? "ring-2 ring-[#E5484D]" : ""}`}>
                      <div className="px-4 pt-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className={`${CODE} text-[20px] font-bold text-black`}>{d.ma}</span>
                          <span className="shrink-0 text-[13px] text-[#637069]">{d.dvt}</span>
                        </div>
                        <div className="truncate text-[13px] text-[#637069]">{tenNgan(d.ten) || d.ten || "Chưa có trong danh mục"}</div>
                        <div className="mt-1 text-[13.5px] text-[#3E4943]">
                          Yêu cầu <b>{fmtQty(d.dinhMuc)}</b>
                          {d.daXuat > 0 && `, đã xuất ${fmtQty(d.daXuat)}`},{" "}
                          {d.conLai > 0 ? (
                            <b style={{ color: XUAT.fg }}>còn {fmtQty(d.conLai)}</b>
                          ) : (
                            <b className="text-[#1E7B4A]">đủ</b>
                          )}
                          <span className="block text-[12.5px] text-[#637069]">
                            {!tatCa.length
                              ? "Không có tồn trong kho"
                              : nhieuNgay
                                ? `Tồn ${fmtQty(tonTat)} (${tatCa.length} tem) ở ${ngayCua(d.ma).length} ngày nhập`
                                : `Tồn ${fmtQty(ton)} (${ds.length} tem), nhập ${ngayVn(tatCa[0].ngayNhap || "") || "?"}`}
                          </span>
                        </div>
                      </div>
                      {nhieuNgay && !chuaDuyet && !dong2 && (
                        <div className="px-4 pt-2">
                          <p className={`mb-1.5 text-[13.5px] font-semibold ${ngayChon == null ? "text-[#B45309]" : "text-[#3E4943]"}`}>
                            {ngayChon == null ? "Mã có nhiều ngày nhập — chọn ngày nhập để xuất" : "Xuất từ ngày nhập"}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {ngayCua(d.ma).map((n) => {
                              const on = ngayChon === n;
                              const tonN = r3(tatCa.filter((t) => (t.ngayNhap || "") === n).reduce((a, t) => a + t.ton, 0));
                              const can = canNgay(d.ma, n);
                              return (
                                <button
                                  key={n || "khong"}
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() => {
                                    setChonNgay((m) => ({ ...m, [d.ma]: n }));
                                    setO((m) => ({ ...m, [d.ma]: O_TRONG }));
                                    setMo(null);
                                  }}
                                  className={`min-h-11 rounded-xl border-2 px-3 text-left text-[14px] leading-tight ${FOCUS} ${on ? "text-white" : "bg-white text-[#1A2420]"}`}
                                  style={on ? { background: XUAT.fg, borderColor: XUAT.fg } : { borderColor: "#D6DEDA" }}
                                >
                                  <b className="block">{ngayVn(n) || "Không rõ ngày"}</b>
                                  <span className="text-[12.5px] opacity-90">
                                    tồn {fmtQty(tonN)}
                                    {can != null && can > 0 ? `, phiếu cần ${fmtQty(can)}` : ""}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <div className="px-4 py-2.5">
                        <OXuat
                          co="vua"
                          dvt={dvTem}
                          met={tongHien}
                          yd={x.tay ? ydTheoMet(tongHien) : x.yd}
                          onDoi={(met, yd) => setO((m) => ({ ...m, [d.ma]: { ...O_TRONG, tong: met, yd } }))}
                          label={`Thực xuất ${d.ma}`}
                          loi={kt.tone === "loi"}
                          disabled={khoa}
                          placeholder={khoa ? (nhieuNgay && ngayChon == null ? "Chọn ngày nhập" : "") : d.conLai > 0 ? soText(canDien(d.ma, d.conLai)) : "0"}
                        />
                      </div>
                      {kt.text && (
                        <p className={`px-4 pb-2 text-[13.5px] font-semibold ${kt.tone === "loi" ? "text-[#B42318]" : kt.tone === "vang" ? "text-[#B45309]" : kt.tone === "du" ? "text-[#1E7B4A]" : "text-[#637069]"}`}>
                          {kt.text}
                        </p>
                      )}
                      {ds.length > 0 && !khoa && (
                        <div className="border-t border-[#EEF1EF]">
                          <button type="button" onClick={() => setMo(mo === d.ma ? null : d.ma)} aria-expanded={mo === d.ma} className={`flex min-h-10 w-full items-center justify-between px-4 text-[13.5px] font-semibold text-[#3E4943] ${FOCUS}`}>
                            <span>Tem bị trừ{Object.keys(c).length ? ` (${Object.keys(c).length} tem${x.tay ? ", sửa tay" : ", tem nhập cũ trước"})` : ""}</span>
                            <IconChevronDown size={18} className={mo === d.ma ? "rotate-180" : ""} />
                          </button>
                          {mo === d.ma && (
                            <ul className="divide-y divide-[#EEF1EF] bg-[#FAFBFA]">
                              {ds.map((t) => {
                                const met = x.tay ? x.tay[t.id] ?? "" : c[t.id] ? soText(c[t.id]) : "";
                                const ydTay = x.tay ? x.tayYd?.[t.id] : undefined;
                                const yd = ydTay ?? (kieuOXuat(t.dvt) === "my" ? ydTheoMet(met) : "");
                                return (
                                  <li key={t.id} className="flex items-center gap-2 px-4 py-2">
                                    <span className="min-w-0 flex-1">
                                      <span className={`${CODE} block text-[15px] font-bold`}>{t.id}</span>
                                      <span className="block truncate text-[12.5px] text-[#637069]">
                                        {t.viTri || "Chưa có vị trí"}, tồn {fmtQty(t.ton)} {t.dvt}
                                        {t.ngayNhap ? `, nhập ${ngayVn(t.ngayNhap)}` : ""}
                                      </span>
                                    </span>
                                    <OXuat co="nho" dvt={t.dvt} met={met} yd={yd} onDoi={(m, y) => doiTem(t.id, m, y)} label={`Xuất từ tem ${t.id}`} placeholder="0" />
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {!chuaDuyet && !dong2 && (
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ghi chú (không bắt buộc)"
                  aria-label="Ghi chú"
                  className="min-h-12 w-full rounded-2xl border border-[#D6DEDA] bg-white px-4 text-[15px] focus:border-[#C2410C] focus:outline-none"
                />
              )}
            </>
          )}
        </main>
      </div>
      {p && !chuaDuyet && !dong2 && (
        <div className="border-t border-[#E4E9E6] bg-white px-4 pb-[calc(env(safe-area-inset-bottom)_+_12px)] pt-3">
          {coLoi && <p className="mb-2 text-center text-[13px] font-semibold text-[#B42318]">Có mã vượt tồn, sửa lại số</p>}
          <button
            type="button"
            disabled={busy || coLoi || !dangGo.length}
            onClick={luu}
            className={`inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-bold text-white disabled:opacity-40 ${FOCUS}`}
            style={{ background: XUAT.fg }}
          >
            {busy && <IconLoader2 size={20} className="animate-spin" />}
            {dangGo.length ? `Xuất ${dangGo.length} mã` : "Gõ số thực xuất từng mã"}
          </button>
        </div>
      )}
    </div>
  );
}
