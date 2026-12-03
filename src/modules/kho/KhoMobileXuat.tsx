"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconCheck, IconChevronRight, IconLoader2 } from "@tabler/icons-react";
import { PhieuXuat, Tem, TongMa, fetchPhieuXuat, fetchTem, fetchTongMa, fmtQty, moveTemsNhieu, soCuaPhieu, tenNgan } from "./khoApi";
import { CODE } from "./khoFonts";
import { SapCode } from "./KhoUi";
import { AppBar, CARD, EmptyCard, ErrorBox, FOCUS, LOAI, Notify, ScanMode, Sheet, Spinner } from "./KhoMobileUi";
import { BackButton, ManualAdd, ModeSwitch, MultiScanFrame, splitScanned, temIdOf } from "./KhoMobileMulti";
import { kieuOXuat, mSangYd, ydSangM } from "./khoDonVi";
import type { QrMark } from "./QrCameraView";
import { TongMaBox, nhomCuaTem, phanBoTem } from "./KhoMobileTongMa";

// Xuất kho trên điện thoại. 4/11/2026 (bỏ phiếu theo SO): bấm Xuất kho → màn chọn 2 cách:
// - Quét tem xuất ngay: quét tem nào bật khung số cho tem đó (như Nhập kho), bấm Xuất là lưu, camera quét tiếp. Không theo
//   phiếu nào (kể cả khi mã đang có trong 1 yêu cầu xuất), ghi chú không bắt buộc; máy chủ báo nhóm quản trị. Chọn nơi nhận tạm
//   ẩn (4/11/2026, làm sau — máy chủ vẫn nhận nơi nhận nếu gửi). Khung số dùng chung cho trang 1 tem (nút Xuất kho).
// - Xuất theo yêu cầu: danh sách yêu cầu xuất đã duyệt → màn gõ số từng mã (KhoMobileXuatYc). QR trên phiếu in mở thẳng.
// Ô số theo đơn vị tem (kieuOXuat): tem M 2 ô Mét / Yard, gõ ô nào ô kia tự đổi (lưu mét); FT2, PAA, Z5… 1 ô theo đơn vị tem.
// 27/11/2026 (bạn chốt khi nạp tồn SAP làm tồn đầu kỳ): xuất trừ trên TỔNG CỦA MÃ — quét 1 tem bất kỳ của mã, khung hiện tồn cả mã,
// gõ số (không quá tồn cả mã), máy tự trừ các tem nhập trước (hiện trước tem nào bị trừ bao nhiêu), lưu 1 lượt nhiều tem.

const XUAT = LOAI.XUAT;
const so = (raw: string) => {
  const t = raw.trim().replace(/\s/g, "").replace(",", ".");
  return t && /^\d+(\.\d+)?$/.test(t) ? Math.round(Number(t) * 1000) / 1000 : null;
};
const soText = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
// Chữ ô Yard theo chữ ô Mét (ô Mét chưa phải số → để trống).
export const ydTheoMet = (met: string) => {
  const v = so(met);
  return v == null ? "" : soText(mSangYd(v));
};

// Ô số xuất của 1 tem / 1 mã. kieu "my": 2 ô chồng nhau Mét (trên) / Yard (dưới) — onDoi trả cả 2 chữ, số lưu là ô Mét; "mot": 1 ô
// theo đơn vị tem. co: lon = khung xuất 1 tem, vua = ô mỗi mã của yêu cầu, nho = ô từng tem bị trừ.
export function OXuat({
  dvt,
  met,
  yd,
  onDoi,
  label,
  co = "lon",
  loi,
  disabled,
  placeholder,
  autoFocus,
}: {
  dvt: string;
  met: string;
  yd: string;
  onDoi: (met: string, yd: string) => void;
  label: string;
  co?: "lon" | "vua" | "nho";
  loi?: boolean;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const my = kieuOXuat(dvt) === "my";
  const doiYard = (v: string) => {
    const x = so(v);
    onDoi(!v.trim() ? "" : x == null ? v : soText(ydSangM(x)), v);
  };
  const o = my
    ? [
        { v: met, set: (v: string) => onDoi(v, ydTheoMet(v)), dv: "Mét", label: `${label}, mét`, ph: placeholder },
        { v: yd, set: doiYard, dv: "Yard", label: `${label}, yard`, ph: placeholder ? ydTheoMet(placeholder) : undefined },
      ]
    : [{ v: met, set: (v: string) => onDoi(v, ""), dv: dvt || "", label, ph: placeholder }];
  // Khung lớn luôn viền cam như khung nhập; ô vừa / nhỏ viền xám, đang gõ thì cam; sai (vượt tồn) thì đỏ.
  const vien = loi ? "ring-[#E5484D]" : co === "lon" ? "ring-[#C2410C]" : "ring-[#D6DEDA] focus-within:ring-[#C2410C]";
  return (
    <div className={co === "nho" ? "space-y-1" : "space-y-2"}>
      {o.map((x, i) => (
        <label key={x.dv || i} className={`flex items-center ${co === "nho" ? "gap-1.5" : "gap-3"}`}>
          <span
            className={`flex min-w-0 bg-white ${co === "nho" ? "w-[96px] rounded-lg ring-1" : "flex-1 rounded-2xl ring-2"} ${vien} focus-within:ring-[3px] ${disabled ? "opacity-50" : ""}`}
          >
            <input
              value={x.v}
              onChange={(e) => x.set(e.target.value)}
              inputMode="decimal"
              disabled={disabled}
              placeholder={x.ph}
              autoFocus={autoFocus && i === 0}
              aria-label={x.label}
              // Viền màu đã có ở khung bao ngoài — tắt viền focus chung của site (globals.css *:focus-visible). Cỡ chữ đặt inline:
              // globals.css ép mọi ô nhập trên điện thoại về 16px (chống iOS phóng to), ô số kho cố ý to hơn.
              style={{ outline: "none", fontSize: co === "lon" ? 36 : co === "vua" ? 24 : 16 }}
              className={`${CODE} min-w-0 flex-1 bg-transparent text-right font-bold text-black placeholder:font-normal placeholder:text-[#C1C9C4] ${
                co === "lon" ? "rounded-2xl px-4 py-1.5 leading-none" : co === "vua" ? "h-12 rounded-2xl px-3" : "h-9 rounded-lg px-2"
              }`}
            />
          </span>
          <span className={`shrink-0 font-bold text-[#3E4943] ${co === "lon" ? "w-[64px] text-[19px]" : co === "vua" ? "w-[46px] text-[15px]" : "w-[34px] text-[12.5px]"}`}>{x.dv}</span>
        </label>
      ))}
    </div>
  );
}

// Khung xuất 1 tem (không theo phiếu): số lượng (2 ô Mét / Yard hoặc 1 ô), Xuất hết, ghi chú không bắt buộc. ghiChu: ghi chú
// chung của màn quét (không truyền → khung có ô ghi chú riêng). onBoQua không truyền → không có nút bỏ qua / huỷ.
export function XuatSoForm({
  tem: t,
  ghiChu,
  onDone,
  onBoQua,
  boQuaLabel = "Bỏ qua tem này",
}: {
  tem: Tem;
  ghiChu?: string;
  onDone: (tem: Tem, soLuong: number, conMa: number) => void;
  onBoQua?: () => void;
  boQuaLabel?: string;
}) {
  const [met, setMet] = useState("");
  const [yd, setYd] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tm, setTm] = useState<TongMa | null>(null);
  const [tmLoi, setTmLoi] = useState<string | null>(null);
  const taiTong = useCallback(() => {
    setTmLoi(null);
    fetchTongMa(t.id)
      .then(setTm)
      .catch((e) => setTmLoi(e instanceof Error ? e.message : "lỗi mạng"));
  }, [t.id]);
  useEffect(() => taiTong(), [taiTong]);
  const g = nhomCuaTem(tm, t.dvt);
  const dvt = (g ? g.dvt : t.dvt) || "M";
  const my = kieuOXuat(dvt) === "my";
  const tonMa = g ? g.tong : 0;
  const n = so(met);
  const coTon = !!tm && tonMa > 0.0005;
  const over = n != null && n > tonMa + 0.0005;
  const hopLe = coTon && n != null && n > 0 && !over;
  const chia = hopLe && g ? phanBoTem(g.tems, n!, t.id) : [];
  const chuaNhap = !(t.nhapTotal > 0);
  // Tem đang cầm còn hàng, cùng nhóm đơn vị, mã còn tem khác → thêm nút "Xuất hết tem này" (27/11/2026: "Xuất hết" giờ là cả mã).
  const temNay = g ? g.tems.find((x) => x.id === t.id) : undefined;
  const hetTemNay = temNay && temNay.ton > 0.0005 && tonMa > temNay.ton + 0.0005 ? temNay.ton : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!hopLe || busy || n == null || !chia.length) return;
    // Xuất hết cả mã trải nhiều tem (nhiều kệ / tem tạm) → hỏi lại, tránh bấm quen tay "Xuất hết" khi chỉ cầm 1 cây.
    if (chia.length > 1 && n >= tonMa - 0.0005 && !confirm(`Xuất HẾT cả mã ${t.labelCode}: ${fmtQty(n)} ${dvt}, trừ ${chia.length} tem (mã về 0)?`)) return;
    setBusy(true);
    setError(null);
    try {
      const r = await moveTemsNhieu("xuat", chia, (ghiChu ?? note).trim());
      if (r.skipped.length) {
        // Lưu được 1 phần (máy khác vừa xuất cùng mã): báo rõ đã xuất bao nhiêu, còn bao nhiêu chưa xuất — không gõ lại cả số.
        const xong = new Set(r.done.map((x) => x.id));
        const da = Math.round(chia.filter((c) => xong.has(c.temId)).reduce((a, c) => a + c.soLuong, 0) * 1000) / 1000;
        setError(
          `${da > 0 ? `ĐÃ XUẤT ${fmtQty(da)} ${dvt}. ` : "Chưa xuất được. "}Còn ${fmtQty(Math.round((n - da) * 1000) / 1000)} ${dvt} chưa xuất: ${r.skipped
            .map((x) => `${x.temId} ${x.reason}`)
            .join("; ")}. Xem tồn mới của mã rồi gõ phần còn lại.`
        );
        setMet("");
        setYd("");
        taiTong();
        setBusy(false);
        return;
      }
      const sau = r.done.find((x) => x.id === t.id) || (await fetchTem(t.id).catch(() => t));
      onDone(sau, n, Math.round((tonMa - n) * 1000) / 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được. Kiểm tra mạng rồi bấm lại.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className={`${CARD} p-4`}>
        <div className="text-[26px] leading-none text-black">
          <SapCode code={t.labelCode} />
        </div>
        {t.tenVatTu && <div className="mt-1.5 text-[15px] font-semibold leading-snug">{tenNgan(t.tenVatTu)}</div>}
        <div className="mt-0.5 text-[13px] text-[#637069]">
          Tem <span className={`${CODE} font-bold text-[#1A2420]`}>{t.id}</span>, {t.viTri || "chưa có vị trí"}, tem này còn {fmtQty(t.ton)} {t.dvt || dvt}
        </div>
      </div>
      <TongMaBox temId={t.id} tm={tm} dvt={t.dvt} loi={tmLoi} onTaiLai={taiTong} />
      {chuaNhap && (
        <p className="rounded-xl bg-[#FFF8EE] px-3.5 py-2.5 text-[14px] font-semibold text-[#B45309] ring-1 ring-[#F3D9B5]">
          Tem này chưa quét nhập kho. Máy trừ vào tồn của mã (tem tồn đầu kỳ / tem nhập trước).
        </p>
      )}
      {my && coTon && <p className="-mt-1 px-0.5 text-[13px] text-[#637069]">Tồn cả mã bằng {fmtQty(mSangYd(tonMa))} yard</p>}

      {!tm ? null : !coTon ? (
        <ErrorBox text="Mã này hết tồn trên web, không xuất được." />
      ) : (
        <>
          <div>
            <span className="mb-1.5 block text-[14px] font-semibold" style={{ color: XUAT.fg }}>
              Số lượng xuất
              {my && <span className="font-normal text-[#637069]">, gõ ô Mét hoặc ô Yard</span>}
            </span>
            <OXuat
              dvt={dvt}
              met={met}
              yd={yd}
              onDoi={(m, y) => {
                setMet(m);
                setYd(y);
              }}
              label="Số lượng xuất"
              loi={over}
              autoFocus
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setMet(soText(tonMa));
              setYd(my ? ydTheoMet(soText(tonMa)) : "");
            }}
            className={`rounded-full border border-[#FAD3BD] bg-[#FFF4EC] px-3.5 py-2 text-[14px] font-semibold text-[#C2410C] active:bg-[#FFE6D6] ${FOCUS}`}
          >
            Xuất hết cả mã {fmtQty(tonMa)} {dvt}
          </button>
          {hetTemNay != null && (
            <button
              type="button"
              onClick={() => {
                setMet(soText(hetTemNay));
                setYd(my ? ydTheoMet(soText(hetTemNay)) : "");
              }}
              className={`ml-2 rounded-full border border-[#D6DEDA] bg-white px-3.5 py-2 text-[14px] font-semibold text-[#1A2420] active:bg-[#F1F4F2] ${FOCUS}`}
            >
              Xuất hết tem này {fmtQty(hetTemNay)} {dvt}
            </button>
          )}
          {chia.length > 0 && g && (
            <div className="rounded-xl bg-[#FFF8F2] px-3 py-2 text-[13px] leading-snug text-[#8A4B2A] ring-1 ring-[#FAD3BD]">
              <b>Máy trừ tem nhập trước{chia.length > 1 ? ` (${chia.length} tem)` : ""}:</b>
              {chia.map((c) => {
                const x = g.tems.find((y) => y.id === c.temId);
                return (
                  <span key={c.temId} className="block">
                    <span className={`${CODE} font-bold`}>{c.temId}</span>
                    {x && x.viTri ? ` · ${x.viTri}` : ""} · −{fmtQty(c.soLuong)} {dvt}
                    {x ? `, còn ${fmtQty(Math.round((x.ton - c.soLuong) * 1000) / 1000)}` : ""}
                  </span>
                );
              })}
            </div>
          )}
          {met.trim() !== "" && n == null && <ErrorBox text="Số lượng phải là số, ví dụ 18,5." />}
          {n != null && n <= 0 && <ErrorBox text="Số lượng phải lớn hơn 0." />}
          {over && <ErrorBox text={`Vượt tồn. Cả mã chỉ còn ${fmtQty(tonMa)} ${dvt}.`} />}
          {ghiChu === undefined && (
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú, ví dụ: cấp chuyền 3"
              aria-label="Ghi chú"
              className="w-full rounded-xl border border-[#D6DEDA] bg-white px-4 py-3 text-[15px] focus:border-[#C2410C] focus:outline-none"
            />
          )}
        </>
      )}
      {error && <ErrorBox text={error} />}
      <div className="flex gap-2 pt-1">
        {onBoQua && (
          <button type="button" onClick={onBoQua} className={`min-h-[54px] rounded-2xl border border-[#D6DEDA] bg-white px-4 text-[15px] font-semibold active:bg-[#F1F4F2] ${FOCUS}`}>
            {boQuaLabel}
          </button>
        )}
        {coTon && (
          <button
            type="submit"
            disabled={!hopLe || busy}
            className={`inline-flex min-h-[54px] flex-1 items-center justify-center gap-2 rounded-2xl text-[17px] font-bold text-white disabled:opacity-40 ${FOCUS}`}
            style={{ background: XUAT.fg }}
          >
            {busy && <IconLoader2 size={19} className="animate-spin" />}
            {hopLe ? `Xuất ${fmtQty(n)} ${dvt}` : "Nhập số lượng xuất"}
          </button>
        )}
      </div>
    </form>
  );
}

// Trang 1 tem (Tra cứu → Xuất kho): cùng khung xuất của màn quét.
export function XuatMotTem({ tem, notify, onDone, onCancel }: { tem: Tem; notify: Notify; onDone: (t: Tem) => void; onCancel?: () => void }) {
  return (
    <XuatSoForm
      tem={tem}
      boQuaLabel="Huỷ"
      onBoQua={onCancel}
      onDone={(t, n, conMa) => {
        notify(`Đã xuất ${fmtQty(n)} ${t.dvt}. Mã ${t.labelCode} còn ${fmtQty(conMa)} ${t.dvt}.`);
        onDone(t);
      }}
    />
  );
}

// ─────────────────────────────── Màn quét Xuất ngay ───────────────────────────────
type Cho = { id: string; tem: Tem | null; error?: string };
export function XuatNgayScreen({
  onBack,
  onMode,
  onYeuCau,
  notify,
}: {
  onBack: () => void;
  onMode: (m: ScanMode) => void;
  onYeuCau: (id: string | null) => void;
  notify: Notify;
}) {
  const [hang, setHang] = useState<string[]>([]);
  const [cur, setCur] = useState<Cho | null>(null);
  // Tem đã xử lý (đã xuất / bỏ qua) trong lượt này — camera còn thấy cũng không bật lại; gõ tay thì vẫn mở lại được.
  const xong = useRef(new Set<string>());
  const [dot, setDot] = useState(0);
  const [note, setNote] = useState("");
  const [done, setDone] = useState<{ tem: Tem; soLuong: number; conMa: number }[]>([]);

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
    setCur({ id, tem: null });
    setHang((h) => h.slice(1));
    fetchTem(id)
      .then((tem) => setCur((c) => (c && c.id === id ? { id, tem } : c)))
      .catch((e) => setCur((c) => (c && c.id === id ? { id, tem: null, error: e instanceof Error ? e.message : "Không tải được tem" } : c)));
  }, [cur, hang]);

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
  const coCho = !!cur || hang.length > 0;
  const switchMode = (m: ScanMode) => {
    if (coCho && !confirm("Bỏ các tem đang chờ xuất?")) return;
    onMode(m);
  };
  const tong = dot + (cur ? 1 : 0) + hang.length;

  return (
    <>
      <MultiScanFrame
        onResults={(texts) => {
          // QR trên phiếu xuất in (…/kho?v=xuat&px=<id>) → mở thẳng yêu cầu đó (đang dở tem nào thì làm xong tem đó trước).
          const px = texts.map((x) => x.match(/[?&]px=([0-9a-f-]{36})/)).find(Boolean);
          if (px) {
            if (!coCho) onYeuCau(px[1]);
            return;
          }
          add(splitScanned(texts).temIds);
        }}
        markOf={markOf}
        paused={!!cur}
        top={
          <>
            <BackButton onBack={onBack} />
            <ModeSwitch mode="xuat" onPick={switchMode} />
          </>
        }
        hint={done.length ? "" : "Quét tem, gõ số xuất rồi lưu ngay từng tem"}
      >
        <button
          type="button"
          onClick={() => {
            if (coCho && !confirm("Bỏ các tem đang chờ xuất để chuyển sang xuất theo yêu cầu?")) return;
            onYeuCau(null);
          }}
          className={`flex min-h-[50px] w-full items-center justify-center rounded-2xl border-2 bg-white text-[16px] font-bold active:bg-[#F1F4F2] ${FOCUS}`}
          style={{ borderColor: XUAT.fg, color: XUAT.fg }}
        >
          Xuất theo yêu cầu
        </button>
        {hang.length > 0 && (
          <p className="px-0.5 text-[14px] font-semibold" style={{ color: XUAT.fg }}>
            Còn {hang.length} tem chờ gõ số
          </p>
        )}
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi chú chung, ví dụ: cấp chuyền 3"
          aria-label="Ghi chú"
          className="w-full rounded-xl border border-[#D6DEDA] bg-white px-4 py-3 text-[15px] focus:border-[#C2410C] focus:outline-none"
        />
        <ManualAdd onAdd={(id) => add([id], true)} notify={notify} />
        {done.length === 0 ? (
          <p className={`${CARD} px-4 py-4 text-[14px] text-[#637069]`}>
            Đưa camera qua tem. Mỗi tem đọc được sẽ hiện tồn cả mã và khung số lượng xuất; máy tự trừ các tem nhập trước của mã. Bấm Xuất là lưu ngay rồi quét tem tiếp. Xuất ngay không cần phiếu.
          </p>
        ) : (
          <section>
            <h2 className="mb-2 px-0.5 text-[15px] font-bold">Vừa xuất {done.length} tem</h2>
            <ul className={`${CARD} divide-y divide-[#EEF1EF] overflow-hidden`}>
              {done.map((d, i) => (
                <li key={`${d.tem.id}-${i}`} className="flex items-center gap-3 px-4 py-2.5">
                  <IconCheck size={19} stroke={3} className="shrink-0" style={{ color: XUAT.fg }} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold tracking-tight">
                      {d.tem.labelCode} <span className="text-[12.5px] font-semibold text-[#637069]">{d.tem.id}</span>
                    </div>
                    <div className="truncate text-[12.5px] text-[#637069]">
                      Mã còn {fmtQty(d.conMa)} {d.tem.dvt}
                    </div>
                  </div>
                  <span className="shrink-0 text-[15px] font-bold tabular-nums" style={{ color: XUAT.fg }}>
                    −{fmtQty(d.soLuong)} <span className="text-[12px] font-semibold text-[#637069]">{d.tem.dvt}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </MultiScanFrame>
      {cur && (
        <Sheet title={`Xuất kho${tong > 1 ? `, tem ${dot + 1}/${tong}` : ""}`} onClose={() => xongTem(cur.id)}>
          {cur.error ? (
            <>
              <ErrorBox text={`${cur.error}. Tem ${cur.id} có thể đã bị xoá hoặc QR mờ.`} />
              <button type="button" onClick={() => xongTem(cur.id)} className={`min-h-[54px] w-full rounded-2xl border border-[#D6DEDA] bg-white text-[16px] font-semibold ${FOCUS}`}>
                Bỏ qua tem này
              </button>
            </>
          ) : !cur.tem ? (
            <Spinner />
          ) : (
            <XuatSoForm
              key={cur.id}
              tem={cur.tem}
              ghiChu={note}
              onBoQua={() => xongTem(cur.id)}
              onDone={(tem, soLuong, conMa) => {
                setDone((p) => [{ tem, soLuong, conMa }, ...p].slice(0, 50));
                notify(`Đã xuất ${fmtQty(soLuong)} ${tem.dvt}, ${tem.labelCode}.`);
                xongTem(cur.id);
              }}
            />
          )}
        </Sheet>
      )}
    </>
  );
}

// ─────────────────────────────── Màn chọn cách xuất ───────────────────────────────
export function XuatMenuScreen({ onBack, onQuet, onYeuCau }: { onBack: () => void; onQuet: () => void; onYeuCau: () => void }) {
  const [soYc, setSoYc] = useState<number | null>(null);
  useEffect(() => {
    fetchPhieuXuat({ mo: true, loai: "YC" })
      .then((p) => setSoYc(p.length))
      .catch(() => setSoYc(null));
  }, []);
  return (
    <>
      <AppBar title="Xuất kho" sub="Chọn cách xuất" onBack={onBack} />
      <main className="space-y-3 px-4 pb-6 pt-2">
        <button
          type="button"
          onClick={onQuet}
          className={`relative flex min-h-[148px] w-full flex-col justify-end rounded-[20px] bg-gradient-to-br from-[#E2561B] to-[#B83C0B] p-4 pr-12 text-left text-white shadow-[0_12px_24px_-16px_rgba(184,60,11,0.95)] active:scale-[0.985] motion-safe:transition-transform ${FOCUS}`}
        >
          <span className="block text-[22px] font-bold leading-tight">Quét tem xuất ngay</span>
          <span className="mt-1 block text-[14px] leading-snug text-white/90">Không cần phiếu. Quét tem nào, gõ số xuất tem đó rồi lưu ngay.</span>
          <span className="absolute bottom-4 right-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#B83C0B]" aria-hidden>
            <IconChevronRight size={18} stroke={2.6} />
          </span>
        </button>
        <button
          type="button"
          onClick={onYeuCau}
          className={`relative flex min-h-[148px] w-full flex-col justify-end rounded-[20px] border-2 border-[#FAD3BD] bg-gradient-to-br from-[#FFF4EC] to-[#FFE6D6] p-4 pr-12 text-left active:scale-[0.985] motion-safe:transition-transform ${FOCUS}`}
        >
          {soYc != null && (
            <span className={`absolute left-4 top-4 rounded-full px-2.5 py-1 text-[13px] font-bold ${soYc ? "bg-[#C2410C] text-white" : "bg-white text-[#8A4B2A]"}`}>
              {soYc ? `${soYc} yêu cầu chờ xuất` : "Chưa có yêu cầu chờ xuất"}
            </span>
          )}
          <span className="block text-[22px] font-bold leading-tight text-[#B83C0B]">Xuất theo yêu cầu</span>
          <span className="mt-1 block text-[14px] leading-snug text-[#8A4B2A]">Chọn yêu cầu xuất đã duyệt, gõ số thực xuất từng mã. Quét QR trên phiếu in cũng mở được.</span>
          <span className="absolute bottom-4 right-4 flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#B83C0B]" aria-hidden>
            <IconChevronRight size={18} stroke={2.6} />
          </span>
        </button>
      </main>
    </>
  );
}

// ─────────────────────────────── Danh sách yêu cầu xuất đã duyệt ───────────────────────────────
export function ChonYeuCauScreen({ onBack, onMo }: { onBack: () => void; onMo: (id: string) => void }) {
  const [ds, setDs] = useState<PhieuXuat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchPhieuXuat({ mo: true, loai: "YC" })
      .then(setDs)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách yêu cầu"));
  }, []);
  return (
    <>
      <AppBar title="Xuất theo yêu cầu" sub="Yêu cầu xuất đã duyệt" onBack={onBack} />
      <main className="space-y-2.5 px-4 pb-6 pt-1">
        {error && <ErrorBox text={error} />}
        {!ds && !error && <Spinner />}
        {ds && !ds.length && (
          <EmptyCard>Chưa có yêu cầu xuất nào đã duyệt. Yêu cầu tạo ở link /chung-tu, duyệt ở mục Duyệt yêu cầu xuất trên web kho.</EmptyCard>
        )}
        {ds?.map((p) => (
          <button key={p.id} type="button" onClick={() => onMo(p.id)} className={`${CARD} flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[#F7F9F8] ${FOCUS}`}>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className={`${CODE} text-[20px] font-bold text-black`}>{p.maPhieu}</span>
                <span className="shrink-0 text-[13px] font-semibold text-[#637069]">
                  {p.soMaDu}/{p.soMa} mã đủ
                </span>
              </span>
              {p.so && (
                <span className="block truncate text-[14px] text-[#3E4943]">
                  SO <b className={CODE}>{soCuaPhieu(p)[0]}</b>
                  {soCuaPhieu(p).length > 1 && ` và ${soCuaPhieu(p).length - 1} SO khác`}
                  {p.project && `, ${p.project}`}
                </span>
              )}
              <span className="block text-[15px] font-semibold">{p.donViNhan}</span>
              {p.lyDo && <span className="block truncate text-[13px] text-[#637069]">{p.lyDo}</span>}
            </span>
            <IconChevronRight size={18} className="shrink-0 text-[#A3ADA8]" aria-hidden />
          </button>
        ))}
      </main>
    </>
  );
}
