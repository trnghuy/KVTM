"use client";

import { useEffect, useState } from "react";
import { IconArrowBackUp, IconLoader2, IconPlus, IconTrash, IconX } from "@tabler/icons-react";
import { Tem, VatTu, fetchTemTheoNguon, fmtQty, importBatch, nhapTemApp, quayVeDauTem } from "./khoApi";
import { laFt2, laMet, laYard, mSangYd, ydSangM } from "./khoDonVi";
import { SapCode } from "./KhoUi";
import { BTN_LINE, BTN_MAIN, CARD, CardHead } from "./KhoWebUi";
import { temRowOf } from "./KhoInTemDanhMuc";

// Nhập số thực tế ngay ở tab In tem (13/11/2026): chọn 1 dòng danh mục → gõ số thực tế từng tem / cây → nhập kho luôn (cộng tồn),
// không cần quét tem trên app. Tem chưa nhập của dòng: gõ số vào tem đó. Thêm cây: tạo tem mới (chưa in, in sau như thường) rồi
// nhập. Mỗi tem 2 ô Mét / Yard (gõ ô nào ô kia tự đổi, lưu mét) như app; dòng FT2 chỉ 1 ô ft2. Tem đã nhập chỉ hiện số đã nhập.
// 26/11/2026: tem đã nhập (chưa xuất) có nút "Quay về đầu" — về chưa nhập (tồn 0, giữ vị trí), hiện lại ô số để gõ lại.
const INPUT =
  "min-h-11 w-full rounded-xl border border-[#D5DDD8] bg-white px-3 text-right text-[15px] tabular-nums text-[#26302B] placeholder:text-[#8A948F] focus:border-[#0B6B3A] focus:outline-none disabled:bg-[#F3F5F4]";
const so = (s: string) => {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return isFinite(n) ? n : NaN;
};
const chu = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
type O = { key: string; tem: Tem | null; m: string; yd: string };

export function NhapThucTeModal({
  v,
  onClose,
  onSaved,
  onDoi,
}: {
  v: VatTu;
  onClose: () => void;
  onSaved: (moi: Tem[], tong: number, soTem: number, dv: string) => void;
  onDoi?: () => void;
}) {
  const ft2 = laFt2(v.dvt);
  const dv = ft2 ? "FT2" : "M";
  const [tems, setTems] = useState<Tem[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [o, setO] = useState<O[]>([]);
  const [ghiChu, setGhiChu] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [veId, setVeId] = useState<string | null>(null);
  const [veMsg, setVeMsg] = useState<string | null>(null);
  // Số có sẵn điền sẵn (số trên tem; cây mới đầu tiên lấy số của dòng danh mục) theo đơn vị của số đó: yard → ô Yard (tự đổi ra
  // mét), mét / ft2 → ô chính; đơn vị khác (PCS, KG…) không điền sẵn vì số lưu là mét.
  const goiY = (n: number | null, dvt: string) => {
    if (n == null) return { m: "", yd: "" };
    if (ft2) return laFt2(dvt) ? { m: chu(n), yd: "" } : { m: "", yd: "" };
    if (laYard(dvt)) return { m: chu(ydSangM(n)), yd: chu(n) };
    if (laMet(dvt)) return { m: chu(n), yd: chu(mSangYd(n)) };
    return { m: "", yd: "" };
  };
  const oMoi = (i: number): O => ({ key: `moi${i}`, tem: null, ...(i === 0 ? goiY(v.soLuong, v.dvt) : { m: "", yd: "" }) });

  useEffect(() => {
    let live = true;
    fetchTemTheoNguon([v.khoa])
      .then((ds) => {
        if (!live) return;
        const cua = ds.filter((t) => t.nguonKey === v.khoa);
        setTems(cua);
        const chua = cua.filter((t) => !(t.nhapTotal > 0));
        setO(chua.length ? chua.map((t) => ({ key: t.id, tem: t, ...goiY(t.soLuong, t.dvt) })) : cua.length ? [] : [oMoi(0)]);
      })
      .catch((e) => live && setLoadErr(e instanceof Error ? e.message : "Không lấy được tem của dòng này"));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.khoa]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !saving && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose, saving]);

  const sua = (key: string, p: Partial<O>) => setO((ds) => ds.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const goM = (x: O, s: string) => {
    const n = so(s);
    sua(x.key, { m: s, yd: ft2 ? "" : n == null || isNaN(n) ? "" : chu(mSangYd(n)) });
  };
  const goYd = (x: O, s: string) => {
    const n = so(s);
    sua(x.key, { yd: s, m: n == null || isNaN(n) ? "" : chu(ydSangM(n)) });
  };
  const daNhap = (tems || []).filter((t) => t.nhapTotal > 0);
  const nhap = o.map((x) => ({ x, n: so(x.m) })).filter(({ n }) => n !== null);
  const loi =
    nhap.some(({ n }) => !(Number(n) > 0) || Number(n) > 1e9) ? "Số thực tế phải lớn hơn 0" : !nhap.length ? "Gõ số thực tế ít nhất 1 tem" : null;
  const tong = nhap.reduce((s, { n }) => s + Number(n), 0);

  async function luu() {
    if (loi || saving) return;
    setSaving(true);
    setErr(null);
    const ghi = ghiChu.trim();
    const xong: Tem[] = [];
    const moiTao: Tem[] = [];
    const hong: string[] = [];
    try {
      // Cây mới: tạo tem (1 tem / cây, số có sẵn = số thực tế) rồi nhập.
      const cayMoi = nhap.filter(({ x }) => !x.tem);
      let tao: Tem[] = [];
      if (cayMoi.length) {
        tao = (await importBatch("Danh mục vật tư – nhập số thực tế", cayMoi.map(({ n }, i) => temRowOf(v, i + 1, { copies: 1, soLuong: Number(n) })))).tems;
        moiTao.push(...tao);
      }
      const viec = [
        ...nhap.filter(({ x }) => x.tem).map(({ x, n }) => ({ tem: x.tem!, n: Number(n) })),
        ...tao.map((t, i) => ({ tem: t, n: Number(cayMoi[i].n) })),
      ];
      for (const { tem, n } of viec) {
        try {
          // tuDong: mã còn tem tồn đầu kỳ / tem tạm SAP → máy chủ tự "thay tem cũ" (không cộng 2 lần) — 27/11/2026.
          const r = await nhapTemApp(tem.id, { soLuong: n, ghiChu: ghi, thay: { soLuong: tem.soLuong, nhapTotal: tem.nhapTotal }, tuDong: true });
          if (r.ok === true) xong.push(r.tem);
          else hong.push(`Tem ${tem.id}: ${"error" in r ? r.error : "số vừa bị đổi"}`);
        } catch (e) {
          hong.push(`Tem ${tem.id}: ${e instanceof Error ? e.message : "không nhập được"}`);
        }
      }
    } catch (e) {
      hong.push(e instanceof Error ? e.message : "Không tạo được tem mới");
    }
    if (!hong.length) {
      onSaved(moiTao, xong.reduce((s, t) => s + t.nhapTotal, 0), xong.length, dv);
      return;
    }
    // Lỗi một phần: báo tem lỗi, tải lại tem của dòng để thấy số mới (tem đã nhập không nhập lại).
    setErr(`${xong.length ? `Đã nhập ${xong.length} tem. ` : ""}Chưa nhập được: ${hong.join("; ")}`);
    setSaving(false);
    try {
      const ds = (await fetchTemTheoNguon([v.khoa])).filter((t) => t.nguonKey === v.khoa);
      setTems(ds);
      setO((cu) =>
        ds
          .filter((t) => !(t.nhapTotal > 0))
          .map((t) => {
            const c = cu.find((x) => x.tem?.id === t.id);
            return c ? { ...c, tem: t } : { key: t.id, tem: t, ...goiY(t.soLuong, t.dvt) };
          })
      );
    } catch {}
  }

  // Quay về đầu (26/11/2026): tem đã nhập lộn số (chưa xuất) → về chưa nhập (tồn 0, giữ vị trí), hiện lại ô số để gõ lại.
  async function quayVe(t: Tem) {
    if (saving || veId) return;
    if (!confirm(`Quay về đầu tem ${t.id}?\nBỏ số đã nhập ${fmtQty(t.nhapTotal)} ${t.dvt}: tem về chưa nhập, tồn về 0, vẫn giữ vị trí. Xong gõ lại số đúng rồi bấm Nhập kho.`)) return;
    setVeId(t.id);
    setErr(null);
    setVeMsg(null);
    try {
      const r = await quayVeDauTem(t.id, { nhapTotal: t.nhapTotal, ghiChu: ghiChu.trim() });
      if (r.ok) {
        setVeMsg(`Đã quay về đầu tem ${t.id}, bỏ ${fmtQty(t.nhapTotal)} ${t.dvt}${r.traVe ? `, trả tồn về tem cũ ${r.traVe}` : ""}. Gõ lại số đúng ở dòng tem đó rồi bấm Nhập kho.`.replace(/\s+,/g, ","));
        onDoi?.();
      } else setErr(`Tem ${t.id}: ${r.error}`);
      const ds = (await fetchTemTheoNguon([v.khoa])).filter((x) => x.nguonKey === v.khoa);
      setTems(ds);
      setO((cu) => {
        const co = new Set(cu.map((x) => x.tem?.id).filter(Boolean));
        const them = ds.filter((x) => !(x.nhapTotal > 0) && !co.has(x.id)).map((x) => ({ key: x.id, tem: x, ...goiY(x.soLuong, x.dvt) }));
        return [...them, ...cu.map((x) => (x.tem ? { ...x, tem: ds.find((d) => d.id === x.tem!.id) || x.tem } : x))];
      });
    } catch (e) {
      setErr(`Tem ${t.id}: ${e instanceof Error ? e.message : "không quay về đầu được"}`);
    } finally {
      setVeId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 pt-[8vh]" role="dialog" aria-modal="true" aria-label={`Nhập số thực tế ${v.ma}`}>
      <button type="button" aria-label="Đóng" onClick={() => !saving && onClose()} className="fixed inset-0 cursor-default bg-black/40" />
      <div className={`${CARD} relative w-full max-w-[640px]`}>
        <CardHead title="Nhập số thực tế" sub="Gõ số thực tế từng tem / cây rồi bấm Nhập kho: tồn kho cộng ngay, không cần quét trên app.">
          <button type="button" onClick={onClose} disabled={saving} aria-label="Đóng" className="flex h-10 w-10 items-center justify-center rounded-xl text-[#C3CDDB] hover:bg-white/10 hover:text-white">
            <IconX size={20} />
          </button>
        </CardHead>
        <div className="p-4 sm:p-5">
          <div className="text-[22px] leading-tight text-black">
            <SapCode code={v.ma} />
          </div>
          <div className="text-[14px] text-[#3F4A44]">
            {v.ten}
            {v.mau ? ` · ${v.mau}` : ""}
            {v.soLuong != null ? ` · danh mục ${fmtQty(v.soLuong)} ${v.dvt}`.trimEnd() : ""}
          </div>

          {loadErr ? (
            <p className="mt-4 rounded-xl bg-[#FDECEA] px-3 py-2.5 text-[14px] text-[#B42318]">{loadErr}</p>
          ) : !tems ? (
            <p className="mt-4 flex items-center gap-2 text-[14px] text-[#5B6660]">
              <IconLoader2 size={18} className="animate-spin" /> Đang lấy tem của dòng này…
            </p>
          ) : (
            <>
              {daNhap.length > 0 && (
                <div className="mt-4 rounded-xl bg-[#F3F5F4] px-3 py-2.5 text-[13.5px] text-[#3F4A44]">
                  <div>
                    Đã nhập kho {daNhap.length} tem. Nhập lộn số thì bấm <b>Quay về đầu</b> ở tem đó rồi gõ lại; muốn sửa số khác thì quét tem trên app.
                  </div>
                  <ul className="mt-2 max-h-[220px] space-y-1.5 overflow-y-auto">
                    {daNhap.map((t) => {
                      const daXuat = Math.abs(t.ton - t.nhapTotal) >= 0.0005;
                      return (
                        <li key={t.id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-[#E3E8E5]">
                          <span className="min-w-0">
                            <b className="font-mono text-[#26302B]">{t.id}</b> · đã nhập <b className="tabular-nums text-[#26302B]">{fmtQty(t.nhapTotal)} {t.dvt}</b>
                            {daXuat && <span className="block text-[12.5px] text-[#9A5B00]">đã xuất / kiểm kê, còn {fmtQty(t.ton)} {t.dvt}: chỉ sửa số trên app</span>}
                          </span>
                          {!daXuat && (
                            <button
                              type="button"
                              onClick={() => quayVe(t)}
                              disabled={saving || !!veId}
                              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#E5A3A0] bg-white px-2.5 text-[13px] font-semibold text-[#B42318] hover:bg-[#FFF1F1] disabled:opacity-50"
                            >
                              {veId === t.id ? <IconLoader2 size={15} className="animate-spin" /> : <IconArrowBackUp size={16} />}
                              Quay về đầu
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {veMsg && <p className="mt-3 rounded-xl bg-[#EAF5EE] px-3 py-2.5 text-[14px] font-semibold text-[#08572F]">{veMsg}</p>}
              <div className="mt-4 space-y-2">
                <div className={`grid gap-2 px-1 text-[12.5px] font-medium text-[#5B6660] ${ft2 ? "grid-cols-[1fr_9rem_2.75rem]" : "grid-cols-[1fr_7.5rem_7.5rem_2.75rem]"}`}>
                  <span>Tem</span>
                  <span className="text-right">{ft2 ? "FT2" : "Mét (M)"}</span>
                  {!ft2 && <span className="text-right">Yard (YD)</span>}
                  <span />
                </div>
                {o.map((x, i) => (
                  <div key={x.key} className={`grid items-center gap-2 ${ft2 ? "grid-cols-[1fr_9rem_2.75rem]" : "grid-cols-[1fr_7.5rem_7.5rem_2.75rem]"}`}>
                    <div className="min-w-0 text-[14px]">
                      {x.tem ? (
                        <>
                          <b className="font-mono">{x.tem.id}</b>
                          <span className="block text-[12.5px] text-[#5B6660]">
                            {x.tem.soLuong != null ? `có sẵn ${fmtQty(x.tem.soLuong)} ${x.tem.dvt}`.trim() : "chưa có số"}
                            {x.tem.chuaIn ? " · chưa in" : ""}
                          </span>
                        </>
                      ) : (
                        <>
                          <b>Cây mới {o.filter((y) => !y.tem).indexOf(x) + 1}</b>
                          <span className="block text-[12.5px] text-[#5B6660]">tạo tem mới khi nhập</span>
                        </>
                      )}
                    </div>
                    <input
                      value={x.m}
                      onChange={(e) => goM(x, e.target.value)}
                      inputMode="decimal"
                      placeholder="0"
                      aria-label={`${x.tem ? `Tem ${x.tem.id}` : `Cây mới ${i + 1}`}: số ${ft2 ? "FT2" : "mét"}`}
                      autoFocus={i === 0}
                      disabled={saving}
                      className={INPUT}
                    />
                    {!ft2 && (
                      <input
                        value={x.yd}
                        onChange={(e) => goYd(x, e.target.value)}
                        inputMode="decimal"
                        placeholder="0"
                        aria-label={`${x.tem ? `Tem ${x.tem.id}` : `Cây mới ${i + 1}`}: số yard`}
                        disabled={saving}
                        className={INPUT}
                      />
                    )}
                    {x.tem ? (
                      <span />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setO((ds) => ds.filter((y) => y.key !== x.key))}
                        disabled={saving}
                        aria-label="Bỏ cây này"
                        className="flex h-11 w-11 items-center justify-center rounded-xl text-[#8A948F] hover:bg-[#FDECEA] hover:text-[#B42318]"
                      >
                        <IconTrash size={18} />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setO((ds) => [...ds, oMoi(ds.length ? Date.now() : 0)])}
                  disabled={saving}
                  className={`${BTN_LINE} min-h-10 gap-1.5`}
                >
                  <IconPlus size={17} /> Thêm cây (tem mới)
                </button>
              </div>
              <label className="mt-4 block text-[13.5px] font-medium text-[#3F4A44]">
                Ghi chú (không bắt buộc)
                <input
                  value={ghiChu}
                  onChange={(e) => setGhiChu(e.target.value)}
                  disabled={saving}
                  placeholder="VD nhập theo kiểm đếm ngày 13/11"
                  className="mt-1 min-h-10 w-full rounded-xl border border-[#D5DDD8] bg-white px-3 text-[14px] focus:border-[#0B6B3A] focus:outline-none"
                />
              </label>
              <p className="mt-3 text-[13px] text-[#5B6660]">
                Tem để trống ô số thì không nhập. Tem mới tạo ở đây đã nhập kho, bên kho in tem sau như thường (đã chọn sẵn để in).
              </p>
            </>
          )}
          {err && <p className="mt-3 rounded-xl bg-[#FDECEA] px-3 py-2.5 text-[14px] text-[#B42318]">{err}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" onClick={luu} disabled={!!loi || saving || !tems} className={`${BTN_MAIN} min-h-11 flex-1`}>
              {saving && <IconLoader2 size={18} className="animate-spin" />}
              {loi && tems ? loi : `Nhập kho ${nhap.length} tem, ${fmtQty(Math.round(tong * 1000) / 1000)} ${dv}`}
            </button>
            <button type="button" onClick={onClose} disabled={saving} className={`${BTN_LINE} min-h-11`}>
              Huỷ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
