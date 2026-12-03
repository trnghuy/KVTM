"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconArrowBackUp, IconCheck, IconFileInvoice, IconLoader2, IconPencil } from "@tabler/icons-react";
import { NHAP_NGUON_TEN, NhapInfo, Tem, TongMa, X_NHAN_TU_TEM_CU, fetchNhapInfo, fetchTongMa, fmtDateTime, fmtQty, nhapTemApp, quayVeDauTem, tenNgan } from "./khoApi";
import { CODE } from "./khoFonts";
import { SapCode } from "./KhoUi";
import { CARD, ErrorBox, FOCUS, LOAI, Notify, ScanMode, Sheet, Spinner } from "./KhoMobileUi";
import { BackButton, ManualAdd, ModeSwitch, MultiScanFrame, splitScanned, temIdOf } from "./KhoMobileMulti";
import NhapTheoInvoice from "./KhoMobileNhapInvoice";
import { dvSo, laFt2, mSangYd, soTrenFile, thieuTheoFile, ydSangM } from "./khoDonVi";
import type { QrMark } from "./QrCameraView";
import { TongMaBox, nhomCuaTem, r3 } from "./KhoMobileTongMa";

// Nhập kho trên app (31/10/2026): quét tem nào bật khung nhập số lớn cho tem đó (camera đọc nhiều tem 1 lúc thì lần lượt
// "Tem 1/3"); bấm Nhập là lưu ngay tem đó rồi quét tiếp. Khung ghi số có sẵn từ đâu (sửa ở File nhập / lúc dán / trên chứng
// từ / lúc in tem — ai, lúc nào) và số trên file của dòng phiếu (đã nhập bao nhiêu, còn thiếu bao nhiêu); nhập số khác số
// có sẵn thì hỏi lại. Tem đã nhập kho: báo ai đã nhập bao nhiêu, cho sửa số đã nhập (ghi đè, hỏi lại, tồn kho đổi theo).
// Bên kia (web File nhập / máy khác) vừa đổi số kể từ lúc mở khung → máy chủ không lưu, khung hiện số mới, bấm lại nếu vẫn
// muốn đổi. Dùng chung cho trang 1 tem (Tra cứu → Nhập kho).
// 2/11/2026: 2 ô chồng nhau Mét / Yard (gõ ô nào ô kia tự đổi, lưu bằng mét); "Trên file" đúng như file (100 YD), còn thiếu /
// dư theo đơn vị file. 4/11/2026: dòng file ghi FT2 (tem không có dòng file: tem đơn vị FT2) chỉ 1 ô FT2, lưu ft2, tem giữ FT2.
// 26/11/2026: tem đã nhập (chưa xuất) có nút "Quay về đầu" — nhập lộn số thì bấm, tem về chưa nhập (tồn 0, giữ vị trí), khung này
// hiện lại như tem mới để gõ số đúng rồi bấm Nhập.
// 27/11/2026 (nạp tồn SAP làm tồn đầu kỳ 28/11): khung hiện "Mã này đang có tổng …" để người quét xem trước — gõ số là cộng dồn vào
// tổng (dòng "Sau khi nhập"), "Tem mới thay tem cũ" thì tổng không đổi; tổng sai thì bấm "Sửa số tổng" (KhoMobileTongMa).

const so = (raw: string) => {
  const t = raw.trim().replace(/\s/g, "").replace(",", ".");
  return t && /^\d+(\.\d+)?$/.test(t) ? Math.round(Number(t) * 1000) / 1000 : null;
};
const soText = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
const macDinh = (info: NhapInfo) => soText(info.daNhap ? info.daNhap.soLuong : info.tem.soLuong);
const ydCua = (metText: string) => {
  const v = so(metText);
  return v == null ? "" : soText(mSangYd(v));
};
const ai = (ten: string, luc: string | null) => [ten, luc ? fmtDateTime(luc) : ""].filter(Boolean).join(", ");
// Tem mới thay tem tồn đầu kỳ (21/11/2026): mã chỉ còn 1 tem mới chưa nhập (tem này) → điền sẵn cả tồn tem cũ; nhiều tem mới →
// để trống, kho gõ số đo của cây đang cầm (trừ vào tem cũ).
const macDinhThay = (info: NhapInfo) => {
  const tc = info.thayTemCu;
  return tc && tc.cu.length && tc.moi.length <= 1 ? soText(tc.cu[0].ton) : "";
};
const tenDv = (dv: string) => (/^M$/i.test(dv.trim()) ? "Mét" : dv || "M");

export function NhapSoForm({
  init,
  ghiChu,
  dem,
  onDone,
  onBoQua,
  boQuaLabel = "Bỏ qua tem này",
}: {
  init: NhapInfo;
  ghiChu: string;
  dem?: string;
  onDone: (tem: Tem, soLuong: number, sua: boolean) => void;
  onBoQua: () => void;
  boQuaLabel?: string;
}) {
  const [info, setInfo] = useState(init);
  const [cach, setCach] = useState<"thay" | "moi">(init.thayTemCu ? "thay" : "moi");
  const [qty, setQty] = useState(() => (init.thayTemCu ? macDinhThay(init) : macDinh(init)));
  const [yd, setYd] = useState(() => ydCua(macDinh(init)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [xung, setXung] = useState<string | null>(null);
  const [veBusy, setVeBusy] = useState(false);
  const [daVe, setDaVe] = useState<string | null>(null);
  const [tm, setTm] = useState<TongMa | null>(null);
  const [tmLoi, setTmLoi] = useState<string | null>(null);
  const t = info.tem;
  const taiTong = useCallback(() => {
    setTmLoi(null);
    fetchTongMa(t.id)
      .then(setTm)
      .catch((e) => setTmLoi(e instanceof Error ? e.message : "lỗi mạng"));
  }, [t.id]);
  useEffect(() => taiTong(), [taiTong, info.daNhap?.soLuong]);
  const d = info.dong;
  // Số lưu là mét — tem nhập xong mang đơn vị M; dòng file ghi FT2 (không có dòng file thì tem FT2) lưu ft2, tem giữ FT2.
  const ft2 = d && (d.dvtGoc || d.dvt) ? laFt2(d.dvtGoc || d.dvt) : laFt2(t.dvt);
  const tc = !info.daNhap && info.thayTemCu && info.thayTemCu.cu.length ? info.thayTemCu : null;
  const cu = tc ? tc.cu[0] : null;
  const thay = !!cu && cach === "thay";
  const dvt = thay ? cu!.dvt || "M" : ft2 ? "FT2" : "M";
  const n = so(qty);
  const daNhap = info.daNhap;
  const coSan = !daNhap && info.nguon && t.soLuong != null ? t.soLuong : null;
  const quaCu = thay && n != null && n > cu!.ton + 0.0005;
  const hopLe = n != null && n > 0 && n <= 1e9 && !(daNhap && n < info.toiThieu - 0.0005) && !quaCu;
  const chonCach = (c: "thay" | "moi") => {
    setCach(c);
    const v = c === "thay" ? macDinhThay(info) : macDinh(info);
    setQty(v);
    setYd(ydCua(v));
    setXung(null);
  };
  const doi = daNhap ? n != null && Math.abs(n - daNhap.soLuong) > 0.0005 : true;
  // Tổng của mã sau lượt này: thay tem cũ → không đổi; tem đã nhập (sửa số) → đổi phần chênh; tem mới → cộng dồn.
  const gTong = nhomCuaTem(tm, dvt);
  const tongNay = gTong ? gTong.tong : 0;
  const dvTong = tenDv(gTong ? gTong.dvt : dvt);
  const sauNhap =
    !tm || n == null || n <= 0
      ? null
      : thay
        ? { tong: tongNay, text: `Tem mới nhận từ tem cũ: tổng của mã không đổi, ${fmtQty(tongNay)} ${dvTong}.` }
        : daNhap
          ? { tong: r3(tongNay - daNhap.soLuong + n), text: `Sau khi sửa: tổng của mã thành ${fmtQty(r3(tongNay - daNhap.soLuong + n))} ${dvTong}.` }
          : { tong: r3(tongNay + n), text: `Sau khi nhập: ${fmtQty(tongNay)} + ${fmtQty(n)} = ${fmtQty(r3(tongNay + n))} ${dvTong} (cộng dồn).` };
  const color = LOAI.NHAP.fg;
  // Dòng file: số đã nhập của cả dòng sau lượt này → còn thiếu / dư, theo đơn vị trên file (PCS, KG… không so được).
  const f = d ? soTrenFile(d) : null;
  const dvFile = f ? dvSo(f.dvt) : null;
  const sau = d && n != null ? thieuTheoFile(d, d.thuc - (daNhap ? daNhap.soLuong : 0) + n) : null;
  const daNhapDong = d ? (dvFile === "YD" ? `${fmtQty(mSangYd(d.thuc))} YD` : `${fmtQty(d.thuc)} ${dvFile ? f!.dvt : dvt}`) : "";
  // Không cho nhập thiếu (2/11/2026): tem cuối của dòng (các tem khác đã nhập) mà cả dòng vẫn thiếu so với file thì không lưu.
  const temCuoi = !!d && d.soTemNhap - (daNhap ? 1 : 0) >= d.soTem - 1;
  const thieuCuoi = temCuoi && !!sau && sau.thieu > 0.005;
  const doiMet = (v: string) => {
    setQty(v);
    setYd(ydCua(v));
    setXung(null);
  };
  const doiYard = (v: string) => {
    const x = so(v);
    setYd(v);
    setQty(!v.trim() ? "" : x == null ? v : soText(ydSangM(x)));
    setXung(null);
  };

  // Tem đã nhập mà chưa xuất / kiểm kê đổi tồn → quay về đầu được (máy chủ kiểm lại).
  const coTheVe = !!daNhap && info.toiThieu <= 0.0005;
  const napLai = (moi: NhapInfo) => {
    setInfo(moi);
    const c = moi.thayTemCu && !moi.daNhap ? "thay" : "moi";
    setCach(c);
    const v = c === "thay" ? macDinhThay(moi) : macDinh(moi);
    setQty(v);
    setYd(ydCua(v));
  };
  async function quayVe() {
    if (!daNhap || veBusy || busy) return;
    if (!confirm(`Quay về đầu tem ${t.id}?\nBỏ số đã nhập ${fmtQty(daNhap.soLuong)} ${dvt}: tem về chưa nhập, tồn về 0, vẫn giữ vị trí.\nXong gõ lại số đúng rồi bấm Nhập.`)) return;
    setVeBusy(true);
    setError(null);
    setXung(null);
    try {
      const r = await quayVeDauTem(t.id, { nhapTotal: t.nhapTotal, ghiChu: ghiChu.trim() });
      if (r.info) napLai(r.info);
      if (r.ok) setDaVe(`Đã quay về đầu, bỏ ${fmtQty(daNhap.soLuong)} ${dvt}${r.traVe ? `, trả tồn về tem cũ ${r.traVe}` : ""}. Gõ lại số đúng rồi bấm Nhập.`);
      else setXung(r.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không quay về đầu được. Kiểm tra mạng rồi bấm lại.");
    } finally {
      setVeBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!hopLe || !doi || busy || n == null || thieuCuoi) return;
    if (daNhap) {
      if (!confirm(`Tem đã nhập ${fmtQty(daNhap.soLuong)} ${dvt} (${ai(daNhap.ten, daNhap.luc) || "đã nhập trước"}). Sửa thành ${fmtQty(n)} ${dvt}? Tồn kho đổi theo.`)) return;
    } else if (!thay && coSan != null && Math.abs(n - coSan) > 0.0005) {
      const ng = info.nguon!;
      if (!confirm(`Số có sẵn ${fmtQty(coSan)} ${dvt} (${NHAP_NGUON_TEN[ng.loai]}${ng.ten ? `: ${ng.ten}` : ""}). Bạn nhập ${fmtQty(n)} ${dvt}?`)) return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await nhapTemApp(t.id, {
        soLuong: n,
        ghiChu: ghiChu.trim(),
        thay: { soLuong: t.soLuong, nhapTotal: t.nhapTotal },
        sua: !!daNhap,
        ...(thay ? { thayTemCu: cu!.id } : tc ? { cayMoi: true } : {}),
      });
      if (r.ok) {
        onDone(r.tem, n, r.sua);
        return;
      }
      setXung(r.error);
      if (r.info) {
        setInfo(r.info);
        const v = r.info.thayTemCu && cach === "thay" ? macDinhThay(r.info) : macDinh(r.info);
        setQty(v);
        setYd(ydCua(v));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được. Kiểm tra mạng rồi bấm lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className={`${CARD} p-4`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[26px] leading-none text-black">
              <SapCode code={t.labelCode} />
            </div>
            {t.tenVatTu && <div className="mt-1.5 text-[15px] font-semibold leading-snug">{tenNgan(t.tenVatTu)}</div>}
            <div className="mt-0.5 text-[13px] text-[#637069]">
              Tem <span className={`${CODE} font-bold text-[#1A2420]`}>{t.id}</span>
              {d ? `, ${d.maPhieu}${d.soChungTu ? `, invoice ${d.soChungTu}` : ""}` : ""}
            </div>
          </div>
          {dem && <span className="shrink-0 rounded-full bg-[#E5F3EB] px-2.5 py-1 text-[13px] font-bold text-[#1E7B4A]">{dem}</span>}
        </div>
        {d && f && f.sl != null && (
          <div className="mt-3 rounded-xl bg-[#F4F6F5] px-3 py-2 text-[14px] leading-snug text-[#3E4943]">
            Trên file <b className="text-[#1A2420]">
              {fmtQty(f.sl)} {f.dvt}
            </b>
            {d.soTem > 1 ? ` (cả dòng ${d.soTem} tem)` : ""}, đã nhập {daNhapDong}
            {sau && (
              <span className={`block font-semibold ${Math.abs(sau.thieu) <= 0.005 ? "text-[#1E7B4A]" : sau.thieu > 0 ? "text-[#B42318]" : "text-[#C2410C]"}`}>
                {Math.abs(sau.thieu) <= 0.005
                  ? "Với số này: đủ số trên file"
                  : sau.thieu > 0
                    ? `Với số này: còn thiếu ${fmtQty(sau.thieu)} ${sau.dv}`
                    : `Với số này: dư ${fmtQty(-sau.thieu)} ${sau.dv}`}
              </span>
            )}
          </div>
        )}
      </div>

      <TongMaBox temId={t.id} tm={tm} dvt={dvt} loi={tmLoi} suaDuoc={!!daNhap || !!(tm && tm.nhom.length)} sauNhap={sauNhap}
        ghiChu={ghiChu}
        onTaiLai={taiTong}
        onDoi={(x) => {
          setTm(x);
          // Sửa tổng có thể đổi tồn tem này → tải lại thông tin tem (sửa số đã nhập / quay về đầu dùng số mới).
          // Số đã nhập của tem này đổi → nạp lại ô số; không đổi → giữ số đang gõ / cách chọn.
          fetchNhapInfo(t.id)
            .then((m) => ((m.daNhap?.soLuong ?? null) !== (info.daNhap?.soLuong ?? null) ? napLai(m) : setInfo(m)))
            .catch(() => {});
        }}
      />

      {cu && tc && (
        <>
          <div className="rounded-2xl border-2 border-[#2F6FD6] bg-[#EEF4FF] px-3.5 py-3">
            <div className="text-[13px] font-bold uppercase tracking-wide text-[#2F5DB0]">Mã này đang có tồn đầu kỳ</div>
            <div className={`${CODE} mt-1 text-[28px] font-extrabold leading-none text-[#163D80]`}>
              {fmtQty(cu.ton)} <span className="text-[16px]">{cu.dvt}</span>
            </div>
            <div className="mt-1.5 text-[13.5px] leading-snug text-[#30476F]">
              Tem cũ <b className={CODE}>{cu.id}</b>
              {cu.viTri ? ` · ${cu.viTri}` : ""} · nạp từ Tồn đầu kỳ
              <br />
              {tc.moi.length <= 1 ? (
                "Mã có 1 tem mới chưa nhập (tem này)."
              ) : (
                <>
                  Mã có <b>{tc.moi.length} tem mới</b> chưa nhập: {tc.moi.map((x) => (x === t.id ? `${x} (tem này)` : x)).join(", ")}.
                </>
              )}
            </div>
          </div>
          {(
            [
              [
                "thay",
                "Tem mới thay tem cũ",
                tc.moi.length <= 1
                  ? `Tem mới nhận tồn của tem cũ. Tem cũ về 0, ghi "Đã thay bằng tem ${t.id}".`
                  : "Số của cây này trừ vào tem cũ. Tem mới cuối cùng nhận hết phần còn lại.",
              ],
              ["moi", "Cây mới, chưa có trên web", "Nhập thêm, tồn của mã tăng lên."],
            ] as const
          ).map(([k, ten, mo]) => (
            <button
              key={k}
              type="button"
              aria-pressed={cach === k}
              onClick={() => chonCach(k)}
              className={`flex w-full items-start gap-2.5 rounded-2xl px-3.5 py-3 text-left ${
                cach === k ? "border-[2.5px] border-[#1E7B4A] bg-[#F1FAF4]" : "border-[1.5px] border-[#D6DEDA] bg-white"
              } ${FOCUS}`}
            >
              <span className={`mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-2 ${cach === k ? "border-[#1E7B4A]" : "border-[#9AA59F]"}`}>
                {cach === k && <span className="h-3 w-3 rounded-full bg-[#1E7B4A]" />}
              </span>
              <span>
                <b className="block text-[15.5px]">{ten}</b>
                <span className="mt-0.5 block text-[13px] leading-snug text-[#3E4943]">{mo}</span>
              </span>
            </button>
          ))}
        </>
      )}
      {xung && (
        <p className="rounded-xl bg-[#FFF8EE] px-3.5 py-2.5 text-[14px] font-semibold text-[#B45309] ring-1 ring-[#F3D9B5]">
          {xung}
        </p>
      )}
      {daVe && !daNhap && (
        <p role="status" className="rounded-xl bg-[#E5F3EB] px-3.5 py-2.5 text-[14px] font-semibold text-[#1E7B4A] ring-1 ring-[#BFE0CC]">
          {daVe}
        </p>
      )}
      {daNhap ? (
        <div className="space-y-2">
          <p className="rounded-xl bg-[#FFF8EE] px-3.5 py-2.5 text-[14px] text-[#8A4B08] ring-1 ring-[#F3D9B5]">
            <b>
              Đã nhập {fmtQty(daNhap.soLuong)} {dvt}
            </b>
            {daNhap.ten || daNhap.luc ? ` (${ai(daNhap.ten, daNhap.luc)})` : ""}. Muốn sửa thì đổi số dưới đây rồi bấm Sửa; tồn kho đổi theo.
            {info.toiThieu > 0 && ` Tem đã xuất ${fmtQty(info.toiThieu)} ${dvt}, không sửa nhỏ hơn số này, không quay về đầu được.`}
          </p>
          {coTheVe && (
            <button
              type="button"
              onClick={quayVe}
              disabled={veBusy || busy}
              className={`flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#E5484D] bg-white px-4 text-[15.5px] font-bold text-[#B42318] active:bg-[#FFF1F1] disabled:opacity-50 ${FOCUS}`}
            >
              {veBusy ? <IconLoader2 size={19} className="animate-spin" /> : <IconArrowBackUp size={20} />}
              Quay về đầu (bỏ số đã nhập)
            </button>
          )}
        </div>
      ) : thay ? null : info.nguon && t.soLuong != null ? (
        <p className="text-[14px] text-[#3E4943]">
          Số có sẵn <b>{fmtQty(t.soLuong)} {dvt}</b>. {NHAP_NGUON_TEN[info.nguon.loai]}
          {info.nguon.ten || info.nguon.luc ? `: ${ai(info.nguon.ten, info.nguon.luc)}` : ""}
        </p>
      ) : (
        <p className="text-[14px] text-[#3E4943]">Chưa có số sẵn, nhập số thực tế của tem này.</p>
      )}

      <div>
        <span className="mb-1.5 block text-[14px] font-semibold" style={{ color }}>
          {daNhap ? "Số đã nhập (sửa)" : thay ? (tc!.moi.length <= 1 ? "Số lượng tem mới nhận" : "Số đo của cây này") : "Số lượng nhập vào kho"}
          {thay ? (
            tc!.moi.length > 1 && <span className="font-normal text-[#637069]"> (không quá {fmtQty(cu!.ton)})</span>
          ) : (
            !ft2 && <span className="font-normal text-[#637069]">, gõ ô Mét hoặc ô Yard</span>
          )}
        </span>
        {/* Nửa trái 2 ô số chồng nhau, nửa phải đơn vị: Mét trên, Yard dưới (dòng FT2: 1 ô FT2). */}
        <div className="space-y-2">
          {(thay
            ? [{ v: qty, set: doiMet, dv: tenDv(dvt), label: `Số lượng nhận từ tem cũ, ${dvt}`, focus: true }]
            : ft2
            ? [{ v: qty, set: doiMet, dv: "FT2", label: "Số lượng nhập, FT2", focus: !daNhap }]
            : [
                { v: qty, set: doiMet, dv: "Mét", label: "Số lượng nhập, mét", focus: !daNhap },
                { v: yd, set: doiYard, dv: "Yard", label: "Số lượng nhập, yard", focus: false },
              ]
          ).map((o) => (
            <label key={o.dv} className="flex items-center gap-3">
              <span className="flex min-w-0 flex-1 rounded-2xl bg-white ring-2 focus-within:ring-[3px]" style={{ ["--tw-ring-color" as string]: color } as React.CSSProperties}>
                <input
                  value={o.v}
                  onChange={(e) => o.set(e.target.value)}
                  inputMode="decimal"
                  autoFocus={o.focus}
                  aria-label={o.label}
                  // Cỡ chữ inline: globals.css (vpchuoi) ép ô nhập trên điện thoại về 16px — ô số nhập cố ý to.
                  style={{ outline: "none", fontSize: 36 }}
                  className={`${CODE} min-w-0 flex-1 rounded-2xl bg-transparent px-4 py-1.5 text-right font-bold leading-none text-black`}
                />
              </span>
              <span className="w-[64px] shrink-0 text-[19px] font-bold text-[#3E4943]">{o.dv}</span>
            </label>
          ))}
        </div>
      </div>
      {thay && n != null && n > 0 && !quaCu && (
        <div className="rounded-xl bg-[#F4F6F5] px-3 py-2 text-[14px] leading-relaxed text-[#3E4943]">
          Sau khi nhập: tem mới{" "}
          <b className="text-[#1A2420]">
            {fmtQty(n)} {dvt}
          </b>{" "}
          · tem cũ{" "}
          {Math.abs(cu!.ton - n) <= 0.0005 ? (
            <b className="text-[#1A2420]">0</b>
          ) : (
            <>
              còn{" "}
              <b className="text-[#1A2420]">
                {fmtQty(cu!.ton - n)} {dvt}
              </b>
            </>
          )}
          {tc!.moi.length > 1 && Math.abs(cu!.ton - n) > 0.0005 && ` (chờ tem ${tc!.moi.filter((x) => x !== t.id).join(", ")})`}
          <span className="block font-bold text-[#1E7B4A]">
            Tổng tồn mã: {fmtQty(cu!.ton)} {dvt} (không đổi)
          </span>
        </div>
      )}
      {quaCu && <ErrorBox text={`Tem cũ chỉ còn ${fmtQty(cu!.ton)} ${dvt}, không nhận quá số này. Nếu thật sự nhiều hơn thì chọn "Cây mới" cho phần dư.`} />}
      {qty.trim() !== "" && n == null && <ErrorBox text="Số lượng phải là số, ví dụ 18,5." />}
      {n != null && n <= 0 && <ErrorBox text="Số lượng phải lớn hơn 0." />}
      {daNhap && n != null && n > 0 && n < info.toiThieu - 0.0005 && <ErrorBox text={`Không nhỏ hơn ${fmtQty(info.toiThieu)} ${dvt} đã xuất khỏi tem.`} />}
      {error && <ErrorBox text={error} />}
      {thieuCuoi && sau && f && (
        <div role="alert" className="rounded-xl border-2 border-[#E5484D] bg-[#FFF1F1] px-3.5 py-2.5 text-[14px] leading-snug text-[#8E1B1B]">
          <b className="block text-[15px]">Không đủ số lượng, chưa lưu được</b>
          Đây là tem cuối của dòng: cả dòng mới có {fmtQty((f.sl ?? 0) - sau.thieu)} {sau.dv}, trên file {fmtQty(f.sl)} {sau.dv}, thiếu {fmtQty(sau.thieu)} {sau.dv}. Nhập
          đủ hoặc dư mới lưu được.
        </div>
      )}
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={onBoQua} className={`min-h-[54px] rounded-2xl border border-[#D6DEDA] bg-white px-4 text-[15px] font-semibold active:bg-[#F1F4F2] ${FOCUS}`}>
          {boQuaLabel}
        </button>
        <button
          type="submit"
          disabled={!hopLe || !doi || busy || thieuCuoi}
          className={`inline-flex min-h-[54px] flex-1 items-center justify-center gap-2 rounded-2xl text-[17px] font-bold text-white disabled:opacity-40 ${FOCUS}`}
          style={{ background: color }}
        >
          {busy && <IconLoader2 size={19} className="animate-spin" />}
          {!hopLe ? "Nhập số lượng" : thieuCuoi ? "Chưa đủ số lượng" : thay ? `Nhận ${fmtQty(n)} ${dvt} từ tem cũ` : daNhap ? (doi ? `Sửa thành ${fmtQty(n)} ${dvt}` : "Đổi số để sửa") : `Nhập ${fmtQty(n)} ${dvt}`}
        </button>
      </div>
    </form>
  );
}

// Trang 1 tem (Tra cứu → Nhập kho): tải thông tin nhập rồi dùng chung khung nhập số.
export function NhapMotTem({ temId, notify, onDone, onCancel }: { temId: string; notify: Notify; onDone: (t: Tem) => void; onCancel: () => void }) {
  const [info, setInfo] = useState<NhapInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchNhapInfo(temId)
      .then(setInfo)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được thông tin tem"));
  }, [temId]);
  if (error) return <ErrorBox text={error} />;
  if (!info) return <Spinner />;
  return (
    <NhapSoForm
      init={info}
      ghiChu=""
      boQuaLabel="Huỷ"
      onBoQua={onCancel}
      onDone={(t, n, sua) => {
        const cuId = t.extra && t.extra[X_NHAN_TU_TEM_CU];
        notify(
          sua
            ? `Đã sửa số đã nhập thành ${fmtQty(n)} ${t.dvt}. Tồn ${fmtQty(t.ton)} ${t.dvt}.`
            : cuId
              ? `Đã nhận ${fmtQty(n)} ${t.dvt} từ tem cũ ${cuId}. Tổng tồn của mã không đổi.`
              : `Đã nhập ${fmtQty(n)} ${t.dvt} vào kho. Tồn ${fmtQty(t.ton)} ${t.dvt}.`
        );
        onDone(t);
      }}
    />
  );
}

// ─────────────────────────────── Màn quét Nhập kho ───────────────────────────────
type Cho = { id: string; info: NhapInfo | null; error?: string };
export function NhapScanScreen({ onBack, onMode, notify }: { onBack: () => void; onMode: (m: ScanMode) => void; notify: Notify }) {
  const [hang, setHang] = useState<string[]>([]);
  const [cur, setCur] = useState<Cho | null>(null);
  // Tem đã xử lý (đã nhập / bỏ qua) trong lượt này — camera còn thấy cũng không bật lại; gõ tay thì vẫn mở lại được.
  const xong = useRef(new Set<string>());
  const [dot, setDot] = useState(0);
  const [note, setNote] = useState("");
  const [done, setDone] = useState<{ tem: Tem; soLuong: number; sua: boolean }[]>([]);
  // 31/10/2026: nút "Nhập theo invoice" — chọn invoice, nhập cả danh sách 1 lần (KhoMobileNhapInvoice); camera vẫn là mặc định.
  const [theoInv, setTheoInv] = useState(false);

  const add = useCallback(
    (ids: string[], force = false) => {
      const moi = [...new Set(ids)].filter((id) => (force || !xong.current.has(id)) && id !== cur?.id && !hang.includes(id));
      if (!moi.length) return;
      moi.forEach((id) => xong.current.delete(id));
      if (navigator.vibrate) navigator.vibrate(60);
      setHang((h) => [...h, ...moi.filter((id) => !h.includes(id))]);
    },
    [cur, hang]
  );

  // Không có khung nào đang mở mà còn tem chờ → mở tem đầu hàng chờ.
  useEffect(() => {
    if (cur || !hang.length) return;
    const id = hang[0];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lấy tem kế tiếp trong hàng chờ; thông tin tải xong mới hiện khung
    setCur({ id, info: null });
    setHang((h) => h.slice(1));
    fetchNhapInfo(id)
      .then((info) => setCur((c) => (c && c.id === id ? { id, info } : c)))
      .catch((e) => setCur((c) => (c && c.id === id ? { id, info: null, error: e instanceof Error ? e.message : "Không tải được tem" } : c)));
  }, [cur, hang]);

  if (theoInv) return <NhapTheoInvoice onBack={() => setTheoInv(false)} notify={notify} />;

  const xongTem = (id: string) => {
    xong.current.add(id);
    setCur(null);
    setDot((n) => (hang.length ? n + 1 : 0));
  };

  const markOf = (text: string): QrMark => {
    const id = temIdOf(text);
    if (!id) return "other";
    if (xong.current.has(id)) return "done";
    return "ok";
  };
  const switchMode = (m: ScanMode) => {
    if ((cur || hang.length) && !confirm("Bỏ các tem đang chờ nhập?")) return;
    onMode(m);
  };
  const tong = dot + (cur ? 1 : 0) + hang.length;

  return (
    <>
      <MultiScanFrame
        onResults={(texts) => add(splitScanned(texts).temIds)}
        markOf={markOf}
        paused={!!cur}
        top={
          <>
            <BackButton onBack={onBack} />
            <ModeSwitch mode="nhap" onPick={switchMode} />
          </>
        }
        hint={done.length ? "" : "Quét tem, máy hỏi số lượng từng tem rồi lưu ngay"}
      >
        <button
          type="button"
          onClick={() => {
            if (cur || hang.length) {
              if (!confirm("Bỏ các tem đang chờ nhập số để chuyển sang nhập theo invoice?")) return;
              setHang([]);
              setCur(null);
            }
            setTheoInv(true);
          }}
          className={`flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#1E7B4A] bg-white text-[16px] font-bold text-[#1E7B4A] active:bg-[#F1F4F2] ${FOCUS}`}
        >
          <IconFileInvoice size={20} /> Nhập theo invoice
        </button>
        {hang.length > 0 && <p className="px-0.5 text-[14px] font-semibold text-[#1E7B4A]">Còn {hang.length} tem chờ nhập số</p>}
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi chú chung, ví dụ: hàng về lô 2"
          aria-label="Ghi chú"
          className="w-full rounded-xl border border-[#D6DEDA] bg-white px-4 py-3 text-[15px] focus:border-[#1E7B4A] focus:outline-none"
        />
        <ManualAdd onAdd={(id) => add([id], true)} notify={notify} />
        {done.length === 0 ? (
          <p className={`${CARD} px-4 py-4 text-[14px] text-[#637069]`}>
            Đưa camera qua tem. Mỗi tem đọc được sẽ hiện khung nhập số: số có sẵn (web đã điền, lúc dán, trên chứng từ) được điền sẵn; bấm Nhập là lưu ngay rồi quét tem tiếp.
          </p>
        ) : (
          <section>
            <h2 className="mb-2 px-0.5 text-[15px] font-bold">Vừa nhập {done.length} tem</h2>
            <ul className={`${CARD} divide-y divide-[#EEF1EF] overflow-hidden`}>
              {done.map((d, i) => (
                <li key={`${d.tem.id}-${i}`} className="flex items-center gap-3 px-4 py-2.5">
                  {d.sua ? <IconPencil size={19} className="shrink-0 text-[#B45309]" aria-label="Đã sửa" /> : <IconCheck size={19} stroke={3} className="shrink-0 text-[#1E7B4A]" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold tracking-tight">
                      {d.tem.labelCode} <span className="text-[12.5px] font-semibold text-[#637069]">{d.tem.id}</span>
                    </div>
                    {d.sua && <div className="text-[12.5px] font-semibold text-[#B45309]">Sửa số đã nhập</div>}
                  </div>
                  <span className="shrink-0 text-[15px] font-bold tabular-nums text-[#1E7B4A]">
                    {d.sua ? "" : "+"}
                    {fmtQty(d.soLuong)} <span className="text-[12px] font-semibold text-[#637069]">{d.tem.dvt}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </MultiScanFrame>
      {cur && (
        <Sheet title={`Nhập kho${tong > 1 ? `, tem ${dot + 1}/${tong}` : ""}`} onClose={() => xongTem(cur.id)}>
          {cur.error ? (
            <>
              <ErrorBox text={`${cur.error}. Tem ${cur.id} có thể đã bị xoá hoặc QR mờ.`} />
              <button type="button" onClick={() => xongTem(cur.id)} className={`min-h-[54px] w-full rounded-2xl border border-[#D6DEDA] bg-white text-[16px] font-semibold ${FOCUS}`}>
                Bỏ qua tem này
              </button>
            </>
          ) : !cur.info ? (
            <Spinner />
          ) : (
            <NhapSoForm
              key={cur.id}
              init={cur.info}
              ghiChu={note}
              onBoQua={() => xongTem(cur.id)}
              onDone={(tem, soLuong, sua) => {
                setDone((p) => [{ tem, soLuong, sua }, ...p].slice(0, 50));
                const cuId = tem.extra && tem.extra[X_NHAN_TU_TEM_CU];
                notify(
                  sua
                    ? `Đã sửa ${tem.labelCode} thành ${fmtQty(soLuong)} ${tem.dvt}.`
                    : cuId
                      ? `Đã nhận ${fmtQty(soLuong)} ${tem.dvt} từ tem cũ ${cuId}, ${tem.labelCode}.`
                      : `Đã nhập ${fmtQty(soLuong)} ${tem.dvt}, ${tem.labelCode}.`
                );
                xongTem(cur.id);
              }}
            />
          )}
        </Sheet>
      )}
    </>
  );
}
