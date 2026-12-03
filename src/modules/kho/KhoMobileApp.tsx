"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconAlertTriangle,
  IconArrowBarToDown,
  IconArrowBarUp,
  IconArrowLeft,
  IconArrowsTransferDown,
  IconBuildingWarehouse,
  IconCamera,
  IconCameraCheck,
  IconCameraOff,
  IconCheck,
  IconChevronRight,
  IconClipboardCheck,
  IconDownload,
  IconEye,
  IconEyeOff,
  IconListDetails,
  IconLoader2,
  IconLock,
  IconLogout,
  IconPackages,
  IconQrcode,
  IconUpload,
  IconUser,
} from "@tabler/icons-react";
import { GiaoDich, KHO_QUYEN_TEN, KhoApiError, KhoQuyen, MobileUser, fetchGiaoDich, fetchMobileMe, fmtDateTime, mobileLogin, mobileLogout, setKhoMobileClient } from "./khoApi";
import { KHO_ROOT } from "./khoFonts";
import {
  AppBar,
  CARD,
  CanContext,
  Chips,
  EmptyCard,
  ErrorBox,
  FOCUS,
  Go,
  IconTile,
  LOAI,
  MoveCard,
  NoPermission,
  Notify,
  SearchField,
  Spinner,
  TABBAR_SPACE,
  TabBar,
  TabId,
  View,
  WarehouseMark,
  dayVN,
  readLocal,
  urlOfView,
  viewFromUrl,
  writeLocal,
} from "./KhoMobileUi";
import { ScanScreen, TemPage } from "./KhoMobileTem";
import { ChonYeuCauScreen, XuatMenuScreen } from "./KhoMobileXuat";
import XuatYeuCauScreen from "./KhoMobileXuatYc";
import { InstallCard } from "./KhoMobileInstall";
import { BellButton, NotifyCard, ThongBaoScreen, useChuaDoc } from "./KhoMobileNotify";
import { CatKeScreen, KeScreen, KiemKeHome, MaScreen, PhienScreen, TonKhoScreen } from "./KhoMobileViTri";
import { acquireCamera, releaseCamera, warmUpScanner } from "./qrScanner";

// Trang KHO VẬT TƯ trên điện thoại (/kho) — mở bằng QR chung ở trang web /work/kho-vat-tu, hoặc quét QR trên tem bằng
// camera thường / Zalo (/t/<mã> → /kho?t=<mã>) hoặc QR dán ở kệ (/k/<mã> → /kho?k=<mã>): 29/10/2026 cả 2 trang xem đủ
// thông tin KHÔNG cần đăng nhập; nhập / xuất / chuyển / cất kệ / kiểm kê vẫn phải đăng nhập.
// Đăng nhập 1 lần bằng MSNV + mã PIN kho (máy nhớ tới khi bấm Đăng xuất, cookie kho_token 1 năm). Phân quyền theo từng
// chức năng (26/10/2026, cấp ở ⚙ Cài đặt trên web kho): nút không được cấp quyền thì ẩn, máy chủ cũng chặn.
// Thông báo: chuông ở trang chủ + thông báo đẩy (KhoMobileNotify.tsx).
// Giao diện theo ảnh mẫu 24/10/2026: 2 thẻ lớn Nhập (xanh đặc) / Xuất (cam nhạt) là điểm nhấn; thanh điều hướng dưới
// đáy ở 4 trang chính (Trang chủ, Tồn kho, Lịch sử, Tài khoản) với nút Quét tròn ở giữa. Các trang việc (quét, tem, kệ,
// kiểm kê) ẩn thanh điều hướng và có nút quay lại. Thành phần dùng chung ở KhoMobileUi.tsx; trang tem + màn quét ở
// KhoMobileTem.tsx; tồn kho, kệ, cất vào kệ, kiểm kê ở KhoMobileViTri.tsx.

const LAST_EMP_KEY = "kho.mobile.lastEmp";
// Mọi lời gọi API từ app điện thoại kèm header X-Kho-App: mobile → máy chủ kiểm tra phiên PIN + quyền.
setKhoMobileClient();
const TAB_OF: Partial<Record<View["name"], TabId>> = { home: "home", tonkho: "tonkho", lichsu: "lichsu", taikhoan: "taikhoan" };

export default function KhoMobileApp() {
  const [view, setView] = useState<View>(viewFromUrl);
  // undefined = đang kiểm tra đăng nhập · null = chưa đăng nhập
  const [user, setUser] = useState<MobileUser | null | undefined>(undefined);
  const [wantLogin, setWantLogin] = useState(false);
  // Đã đăng nhập (phiên PIN còn) nhưng bị gỡ quyền → màn báo chưa được cấp quyền.
  const [denied, setDenied] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err"; key: number } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { chuaDoc, reload: reloadChuaDoc } = useChuaDoc(!!user);
  const can = useMemo(() => (q: KhoQuyen) => !!user && user.quyen.includes(q), [user]);

  useEffect(() => {
    fetchMobileMe()
      .then(setUser)
      .catch((e) => {
        if (e instanceof KhoApiError && e.status === 403) setDenied(e.message);
        setUser(null);
      });
  }, []);

  // Đã đăng nhập: chuẩn bị sẵn bộ đọc mã QR lúc máy rảnh — bấm Quét là đọc được ngay.
  useEffect(() => {
    if (!user) return;
    const t = setTimeout(warmUpScanner, 1500);
    return () => clearTimeout(t);
  }, [user]);

  // Số trang đã mở thêm trong app kể từ lúc vào — chưa đăng nhập thì trang tem / kệ chỉ có nút quay lại khi đã bấm sang
  // trang khác (trang đầu mở từ QR không có: quay lại là rời app). Không ghi vào history.state — Next.js tải lại cả trang
  // khi Back gặp state lạ.
  const [soBuoc, setSoBuoc] = useState(0);
  useEffect(() => {
    const onPop = () => {
      setView(viewFromUrl());
      setSoBuoc((n) => Math.max(0, n - 1));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = useCallback<Go>((next, replace = false) => {
    if (replace) window.history.replaceState(null, "", urlOfView(next));
    else {
      window.history.pushState(null, "", urlOfView(next));
      setSoBuoc((n) => n + 1);
    }
    setView(next);
    window.scrollTo(0, 0);
  }, []);
  const back = useCallback(() => {
    if (window.history.length > 1) window.history.back();
    else go({ name: "home" }, true);
  }, [go]);

  const notify = useCallback<Notify>((text, tone = "ok") => {
    setToast({ text, tone, key: Date.now() });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), tone === "ok" ? 2800 : 4200);
  }, []);

  async function logout() {
    await mobileLogout();
    document.cookie = "tbs_token=; path=/; max-age=0";
    setUser(null);
    setDenied(null);
    go({ name: "home" }, true);
  }
  // Link trong thông báo (VD /kho?v=nhap, /kho?p=<phiên>) → mở đúng trang trong app.
  const openLink = useCallback((link: string) => {
    window.history.pushState(null, "", link.startsWith("/kho") ? link : "/kho");
    setSoBuoc((n) => n + 1);
    setView(viewFromUrl());
    window.scrollTo(0, 0);
  }, []);

  const tab = user ? TAB_OF[view.name] : undefined;
  let screen: React.ReactNode;
  if (user === undefined) {
    screen = (
      <div className="min-h-[100dvh] flex items-center justify-center">
        <IconLoader2 size={30} className="animate-spin text-[#1E7B4A]" />
      </div>
    );
  } else if (view.name === "tem" && !wantLogin) {
    // Trang 1 tem (quét bằng camera thường / Zalo) — xem tự do, đủ thông tin; Nhập/Xuất/Chuyển chỉ hiện khi đã đăng nhập.
    screen = (
      <TemPage
        key={view.id}
        id={view.id}
        user={user}
        onBack={user || soBuoc > 0 ? back : undefined}
        onLogin={() => setWantLogin(true)}
        onHome={() => go({ name: "home" })}
        notify={notify}
        onOpenTem={(tid) => go({ name: "tem", id: tid })}
      />
    );
  } else if (view.name === "ke" && !user && !wantLogin) {
    // Trang 1 kệ chưa đăng nhập (quét QR kệ bằng camera thường / Zalo, 29/10/2026) — xem kệ + tem trên kệ; cất kệ / kiểm kê
    // phải đăng nhập (nút cuối trang).
    screen = (
      <KeScreen key={`${view.id}/${view.tang || 0}/${view.o || 0}`} id={view.id} tang={view.tang} o={view.o} go={go} onBack={soBuoc > 0 ? back : undefined} notify={notify} onLogin={() => setWantLogin(true)} />
    );
  } else if (!user && denied && !wantLogin) {
    screen = <NoAccess message={denied} onLogout={logout} />;
  } else if (!user) {
    screen = (
      <MobileLogin
        onLoggedIn={(u) => {
          setUser(u);
          setDenied(null);
          setWantLogin(false);
        }}
        onCancel={wantLogin ? () => setWantLogin(false) : undefined}
      />
    );
  } else {
    switch (view.name) {
      case "scan":
        screen =
          view.mode !== "tra-cuu" && !can(view.mode) ? (
            <NoPermission q={view.mode} onBack={back} />
          ) : (
          <ScanScreen
            mode={view.mode}
            onMode={(m) => go({ name: "scan", mode: m }, true)}
            onBack={back}
            onOpenKe={(id, tang, o) => go({ name: "ke", id, tang, o }, true)}
            onYeuCau={(id) => go({ name: "xuatyc", id })}
            notify={notify}
          />
          );
        break;
      // Xuất kho (4/11/2026): màn chọn Quét tem xuất ngay / Xuất theo yêu cầu → danh sách yêu cầu đã duyệt → 1 yêu cầu.
      case "xuat":
        screen = can("xuat") ? (
          <XuatMenuScreen onBack={back} onQuet={() => go({ name: "scan", mode: "xuat" })} onYeuCau={() => go({ name: "xuatyc", id: null })} />
        ) : (
          <NoPermission q="xuat" onBack={back} />
        );
        break;
      case "xuatyc":
        screen = !can("xuat") ? (
          <NoPermission q="xuat" onBack={back} />
        ) : view.id ? (
          <XuatYeuCauScreen key={view.id} phieuId={view.id} onBack={back} notify={notify} />
        ) : (
          <ChonYeuCauScreen onBack={back} onMo={(id) => go({ name: "xuatyc", id })} />
        );
        break;
      case "tonkho":
        screen = <TonKhoScreen by={view.by} go={go} />;
        break;
      case "ma":
        screen = <MaScreen code={view.code} go={go} onBack={back} />;
        break;
      case "ke":
        screen = <KeScreen key={`${view.id}/${view.tang || 0}/${view.o || 0}`} id={view.id} tang={view.tang} o={view.o} go={go} onBack={back} notify={notify} />;
        break;
      case "catke":
        screen = can("chuyen") ? <CatKeScreen id={view.id} tang={view.tang} o={view.o} onBack={back} notify={notify} /> : <NoPermission q="chuyen" onBack={back} />;
        break;
      case "kiemke":
        screen = can("kiemke") ? <KiemKeHome onBack={back} go={go} notify={notify} /> : <NoPermission q="kiemke" onBack={back} />;
        break;
      case "thongbao":
        screen = <ThongBaoScreen onBack={back} onOpenLink={openLink} onChanged={reloadChuaDoc} />;
        break;
      case "phien":
        screen = <PhienScreen id={view.id} onBack={back} notify={notify} />;
        break;
      case "lichsu":
        screen = <LichSuScreen go={go} />;
        break;
      case "taikhoan":
        screen = <TaiKhoanScreen user={user} onLogout={logout} notify={notify} />;
        break;
      default:
        screen = <Home user={user} go={go} chuaDoc={chuaDoc} notify={notify} />;
    }
  }

  return (
    <CanContext.Provider value={can}>
    <div className={`${KHO_ROOT} min-h-[100dvh] bg-[#F4F6F5] text-[#1A2420] antialiased ${tab ? TABBAR_SPACE : ""}`}>
      {screen}
      {tab && <TabBar active={tab} go={go} />}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)_+_10px)] z-[70] flex justify-center px-4">
          <div
            key={toast.key}
            role="status"
            aria-live="polite"
            className="flex max-w-sm items-start gap-2.5 rounded-2xl bg-[#1A2420] px-4 py-3 text-[14px] font-medium leading-snug text-white shadow-[0_12px_30px_-10px_rgba(0,0,0,0.5)] motion-safe:animate-[khoToast_220ms_ease-out]"
          >
            {toast.tone === "ok" ? (
              <IconCheck size={19} className="mt-px shrink-0 text-[#6EE7A8]" stroke={3} />
            ) : (
              <IconAlertTriangle size={19} className="mt-px shrink-0 text-[#FDBA74]" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}
      <style>{`@keyframes khoToast{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}@keyframes khoSheet{from{transform:translateY(24px);opacity:.6}to{transform:none;opacity:1}}`}</style>
    </div>
    </CanContext.Provider>
  );
}

// Đã đăng nhập nhưng chưa (hoặc không còn) được cấp quyền dùng app.
function NoAccess({ message, onLogout }: { message: string; onLogout: () => Promise<void> }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center">
      <WarehouseMark size={52} />
      <p className="mt-4 text-[18px] font-bold">{message}</p>
      <p className="mt-1 text-[14px] text-[#637069]">Quản lý kho cấp quyền ở nút Cài đặt trên trang web kho.</p>
      <button
        type="button"
        onClick={onLogout}
        className={`mt-6 inline-flex min-h-12 items-center gap-2 rounded-2xl border border-[#D6DEDA] bg-white px-5 text-[15px] font-semibold active:bg-[#F1F4F2] ${FOCUS}`}
      >
        <IconLogout size={19} /> Đăng nhập tài khoản khác
      </button>
    </div>
  );
}

// ─────────────────────────────── Đăng nhập ───────────────────────────────
function MobileLogin({ onLoggedIn, onCancel }: { onLoggedIn: (u: MobileUser) => void; onCancel?: () => void }) {
  const [empCode, setEmpCode] = useState(() => readLocal(LAST_EMP_KEY));
  const [pin, setPin] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!empCode.trim() || !pin || busy) return;
    setBusy(true);
    setError(null);
    try {
      const u = await mobileLogin(empCode.trim(), pin);
      writeLocal(LAST_EMP_KEY, empCode.trim());
      onLoggedIn(u);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng nhập không thành công. Kiểm tra lại mã nhân viên và mã PIN.");
    } finally {
      setBusy(false);
    }
  }

  // Viền xanh khi gõ vẽ ở khung bao ngoài; ô nhập trong suốt và tắt viền focus chung của site (globals.css *:focus-visible
  // ép bo góc 4px + viền 2px) cho khỏi 2 lớp viền lệch góc.
  const box =
    "flex items-center gap-2.5 rounded-xl border border-[#D6DEDA] bg-[#F7F9F8] pl-3.5 focus-within:border-[#1E7B4A] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#1E7B4A]/15";
  const input = "min-w-0 flex-1 bg-transparent py-3.5 pr-3.5 text-[16px] text-[#1A2420]";
  return (
    <div className="relative flex min-h-[100dvh] flex-col px-5 pb-[calc(env(safe-area-inset-bottom)_+_18px)] pt-[calc(env(safe-area-inset-top)_+_12px)]">
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          aria-label="Quay lại"
          className={`absolute left-2 top-[calc(env(safe-area-inset-top)_+_8px)] flex h-11 w-11 items-center justify-center rounded-full active:bg-[#E6EBE8] ${FOCUS}`}
        >
          <IconArrowLeft size={23} />
        </button>
      )}
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col">
        {/* eslint-disable-next-line @next/next/no-img-element -- trang xuất tĩnh (output: export), logo PNG nhỏ có sẵn */}
        <img src="/images/tbs-logo.png" alt="TBS Group" width={1200} height={469} className="mx-auto mt-[7dvh] h-14 w-auto" />

        {/* Mở trong Zalo / Facebook: không thêm ra màn hình chính được — báo trước khi đăng nhập. */}
        <InstallCard mode="inapp-only" className="mt-6" />

        <form onSubmit={submit} className={`${CARD} mt-7 p-5`}>
          <div className="flex items-center gap-3 border-b border-[#EEF1EF] pb-4">
            <WarehouseMark size={48} />
            <div className="min-w-0">
              <h1 className="text-[21px] font-bold leading-tight">Kho vật tư</h1>
              <p className="mt-0.5 text-[13.5px] leading-snug text-[#637069]">Đăng nhập để nhập, xuất và kiểm kê</p>
            </div>
          </div>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-[14px] font-semibold">Mã nhân viên</span>
              <span className={box}>
                <IconUser size={20} className="shrink-0 text-[#637069]" aria-hidden />
                <input
                  value={empCode}
                  onChange={(e) => setEmpCode(e.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  style={{ outline: "none" }}
                  className={input}
                />
              </span>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[14px] font-semibold">Mã PIN kho</span>
              <span className={box}>
                <IconLock size={20} className="shrink-0 text-[#637069]" aria-hidden />
                <input
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\s/g, ""))}
                  type={show ? "text" : "password"}
                  inputMode="numeric"
                  autoComplete="current-password"
                  style={{ outline: "none" }}
                  className={`${input} pr-0`}
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? "Ẩn mã PIN" : "Hiện mã PIN"}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-r-xl text-[#637069]"
                >
                  {show ? <IconEyeOff size={20} /> : <IconEye size={20} />}
                </button>
              </span>
            </label>
            {error && <ErrorBox text={error} />}
            <button
              type="submit"
              disabled={!empCode.trim() || !pin || busy}
              className={`inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#1E7B4A] text-[16px] font-bold text-white active:bg-[#17643C] disabled:opacity-45 ${FOCUS}`}
            >
              {busy && <IconLoader2 size={18} className="animate-spin" />} Đăng nhập
            </button>
          </div>
        </form>
        <p className="mt-4 px-3 text-center text-[13px] leading-relaxed text-[#637069] [text-wrap:balance]">
          Mã PIN do quản lý kho cấp. Điện thoại sẽ nhớ đăng nhập cho tới khi bạn bấm Đăng xuất.
        </p>
        <p className="mt-auto pt-10 text-center text-[12.5px] text-[#637069]">TBS Group, Tổ hợp Kiên Giang</p>
      </div>
    </div>
  );
}

// ─────────────────────────────── Trang chủ ───────────────────────────────
const TODAY_FIRST = 10;

function Home({ user, go, chuaDoc, notify }: { user: MobileUser; go: Go; chuaDoc: number; notify: Notify }) {
  const can = (q: KhoQuyen) => user.quyen.includes(q);
  const [today, setToday] = useState<GiaoDich[] | null>(null);
  useEffect(() => {
    fetchGiaoDich({ from: dayVN(), to: dayVN() })
      .then((l) => setToday(l.filter((g) => g.loai !== "KIEMKE")))
      .catch(() => setToday([]));
  }, []);
  const count = (k: GiaoDich["loai"]) => (today || []).filter((g) => g.loai === k).length;

  return (
    <>
      <header className="sticky top-0 z-30 bg-[#F4F6F5]/95 px-4 pb-3 pt-[calc(env(safe-area-inset-top)_+_14px)] backdrop-blur">
        <div className="flex items-center gap-3">
          <WarehouseMark />
          <div className="min-w-0 flex-1">
            <h1 className="text-[21px] font-bold leading-tight">Kho vật tư</h1>
            <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[13.5px] text-[#637069]">
              <IconUser size={15} className="shrink-0" aria-hidden />
              <span className="truncate">{user.name}</span>
            </p>
          </div>
          <BellButton count={chuaDoc} onOpen={() => go({ name: "thongbao" })} />
        </div>
      </header>

      <main className="space-y-5 px-4 pb-6 pt-2">
        <div className="space-y-3">
          {(can("nhap") || can("xuat")) && (
          <div className={`grid gap-3 ${can("nhap") && can("xuat") ? "grid-cols-2" : "grid-cols-1"}`}>
            {can("nhap") && (
            <button
              type="button"
              onClick={() => go({ name: "scan", mode: "nhap" })}
              className={`relative flex min-h-[152px] flex-col overflow-hidden rounded-[20px] bg-gradient-to-br from-[#258352] to-[#165F3A] p-3.5 text-left text-white shadow-[0_12px_24px_-16px_rgba(22,95,58,0.95)] active:scale-[0.985] motion-safe:transition-transform ${FOCUS}`}
            >
              <IconBuildingWarehouse aria-hidden size={96} stroke={1.1} className="pointer-events-none absolute -right-4 -top-3 text-white/[0.12]" />
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#124F30]/70 ring-1 ring-white/15">
                <IconDownload size={22} stroke={2.2} />
              </span>
              <span className="mt-auto block pr-6 pt-3 text-[19px] font-bold leading-tight">Nhập kho</span>
              <span className="mt-1 block pr-7 text-[12.5px] leading-snug text-white/90">Quét tem, nhập số lượng vào kho</span>
              <span className="absolute bottom-3 right-3 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-[#165F3A]" aria-hidden>
                <IconChevronRight size={16} stroke={2.6} />
              </span>
            </button>
            )}
            {can("xuat") && (
            <button
              type="button"
              onClick={() => go({ name: "xuat" })}
              className={`relative flex min-h-[152px] flex-col overflow-hidden rounded-[20px] border border-[#FAD3BD] bg-gradient-to-br from-[#FFF4EC] to-[#FFE0CC] p-3.5 text-left active:scale-[0.985] motion-safe:transition-transform ${FOCUS}`}
            >
              <IconPackages aria-hidden size={92} stroke={1.1} className="pointer-events-none absolute -right-3 -top-2 text-[#F26A2B]/[0.14]" />
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F26A2B] text-white shadow-[0_6px_12px_-8px_rgba(242,106,43,0.9)]">
                <IconUpload size={22} stroke={2.2} />
              </span>
              <span className="mt-auto block pr-6 pt-3 text-[19px] font-bold leading-tight text-[#CF4B14]">Xuất kho</span>
              <span className="mt-1 block pr-7 text-[12.5px] leading-snug text-[#AF3A0B]">Quét tem xuất ngay, hoặc xuất theo yêu cầu</span>
              <span className="absolute bottom-3 right-3 flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#CF4B14]" aria-hidden>
                <IconChevronRight size={16} stroke={2.6} />
              </span>
            </button>
            )}
          </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            {[
              { q: "chuyen" as const, label: "Cất vào kệ", help: "Quét kệ rồi quét các tem cần xếp vào", icon: IconArrowsTransferDown, fg: LOAI.CHUYEN.fg, bg: LOAI.CHUYEN.bg, onClick: () => go({ name: "catke", id: null }) },
              { q: "kiemke" as const, label: "Kiểm kê", help: "Quét nhiều tem trên một kệ một lúc", icon: IconClipboardCheck, fg: LOAI.KIEMKE.fg, bg: LOAI.KIEMKE.bg, onClick: () => go({ name: "kiemke" }) },
              { q: null, label: "Tra cứu tem", help: "Quét QR xem thông tin, tồn và kệ của tem", icon: IconQrcode, fg: "#3E4943", bg: "#ECEFED", onClick: () => go({ name: "scan", mode: "tra-cuu" }) },
            ].filter((r) => (r.q ? can(r.q) : !can("nhap") && !can("xuat") && !can("chuyen") && !can("kiemke"))).map((r) => (
              <button key={r.label} type="button" onClick={r.onClick} className={`${CARD} relative flex items-start gap-2 py-3 pl-2.5 pr-5 text-left active:bg-[#F7F9F8] ${FOCUS}`}>
                <IconTile icon={r.icon} fg={r.fg} bg={r.bg} size={34} />
                <span className="min-w-0 flex-1">
                  <span className="block whitespace-nowrap text-[14.5px] font-bold leading-tight">{r.label}</span>
                  <span className="mt-1 block text-[12px] leading-snug text-[#637069]">{r.help}</span>
                </span>
                <IconChevronRight size={16} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#A3ADA8]" aria-hidden />
              </button>
            ))}
          </div>
        </div>

        <InstallCard mode="home" />
        <NotifyCard mode="home" onError={(m) => notify(m, "err")} />

        <section>
          <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
            <h2 className="flex items-center gap-2 text-[17px] font-bold">
              <IconListDetails size={20} aria-hidden /> Hôm nay
            </h2>
            {today && (
              <p className="flex items-center gap-3 text-[12.5px] font-semibold">
                <span className="inline-flex items-center gap-1 text-[#1E7B4A]">
                  <IconArrowBarToDown size={15} aria-hidden />
                  {count("NHAP")} lượt nhập
                </span>
                <span className="inline-flex items-center gap-1 text-[#C2410C]">
                  <IconArrowBarUp size={15} aria-hidden />
                  {count("XUAT")} lượt xuất
                </span>
              </p>
            )}
          </div>
          {!today ? (
            <Spinner />
          ) : !today.length ? (
            <EmptyCard>Chưa có lượt nhập hay xuất nào hôm nay. Bấm Nhập kho hoặc Xuất kho để bắt đầu.</EmptyCard>
          ) : (
            <>
              <ul className="space-y-2">
                {today.slice(0, TODAY_FIRST).map((g) => (
                  <li key={g.id}>
                    <MoveCard g={g} onOpen={() => go({ name: "tem", id: g.temId })} />
                  </li>
                ))}
              </ul>
              {today.length > TODAY_FIRST && (
                <button
                  type="button"
                  onClick={() => go({ name: "lichsu" })}
                  className={`mt-2.5 min-h-11 w-full rounded-2xl border border-[#E4E9E6] bg-white text-[14px] font-semibold text-[#1E7B4A] active:bg-[#F1F4F2] ${FOCUS}`}
                >
                  Xem cả {today.length} lượt hôm nay ở Lịch sử
                </button>
              )}
            </>
          )}
        </section>
      </main>
    </>
  );
}

// ─────────────────────────────── Lịch sử ───────────────────────────────
type Range = "0" | "1" | "7" | "30";
const lichSuMemo = { range: "0" as Range, loai: "" as "" | GiaoDich["loai"], mine: false, q: "" };

function LichSuScreen({ go }: { go: Go }) {
  const [range, setRange] = useState<Range>(lichSuMemo.range);
  const [loai, setLoai] = useState<"" | GiaoDich["loai"]>(lichSuMemo.loai);
  const [mine, setMine] = useState(lichSuMemo.mine);
  const [q, setQ] = useState(lichSuMemo.q);
  const [list, setList] = useState<GiaoDich[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Object.assign(lichSuMemo, { range, loai, mine, q });
    const from = range === "1" ? dayVN(1) : dayVN(range === "0" ? 0 : Number(range) - 1);
    const to = range === "1" ? dayVN(1) : dayVN();
    let alive = true;
    const t = setTimeout(
      () =>
        fetchGiaoDich({ from, to, loai, q: q.trim(), mine: mine ? "1" : "" })
          .then((l) => {
            if (!alive) return;
            setList(l);
            setError(null);
          })
          .catch((e) => alive && setError(e instanceof Error ? e.message : "Không tải được lịch sử")),
      q ? 300 : 0
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [range, loai, mine, q]);

  // Gom theo ngày (giờ VN) — tiêu đề "Hôm nay" / "Hôm qua" / ngày.
  const groups = useMemo(() => {
    const out: { day: string; items: GiaoDich[] }[] = [];
    for (const g of list || []) {
      const day = fmtDateTime(g.createdAt).split(" ")[1] || "";
      const last = out[out.length - 1];
      if (last && last.day === day) last.items.push(g);
      else out.push({ day, items: [g] });
    }
    return out;
  }, [list]);
  const dmy = (iso: string) => iso.split("-").reverse().join("/");
  const dayLabel = (d: string) => (d === dmy(dayVN()) ? `Hôm nay, ${d}` : d === dmy(dayVN(1)) ? `Hôm qua, ${d}` : d);

  return (
    <>
      <AppBar title="Lịch sử" sub="Các lượt nhập, xuất, chuyển và kiểm kê" />
      <main className="space-y-3 px-4 pt-1">
        <SearchField value={q} onChange={setQ} placeholder="Mã, tên vật tư, người làm" />
        <Chips
          label="Khoảng ngày"
          value={range}
          onChange={setRange}
          items={[
            { id: "0", label: "Hôm nay" },
            { id: "1", label: "Hôm qua" },
            { id: "7", label: "7 ngày" },
            { id: "30", label: "30 ngày" },
          ]}
        />
        <Chips
          label="Loại"
          value={loai}
          onChange={setLoai}
          items={[
            { id: "", label: "Tất cả" },
            { id: "NHAP", label: "Nhập" },
            { id: "XUAT", label: "Xuất" },
            { id: "CHUYEN", label: "Chuyển" },
            { id: "KIEMKE", label: "Kiểm kê" },
          ]}
        />
        <button
          type="button"
          role="switch"
          aria-checked={mine}
          onClick={() => setMine((v) => !v)}
          className={`flex w-full items-center justify-between rounded-2xl border border-[#E4E9E6] bg-white px-4 py-2.5 text-left text-[14.5px] font-semibold ${FOCUS}`}
        >
          Chỉ lượt của tôi
          <span className={`relative h-7 w-12 rounded-full transition-colors ${mine ? "bg-[#1E7B4A]" : "bg-[#CBD3CE]"}`} aria-hidden>
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-[left] ${mine ? "left-6" : "left-1"}`} />
          </span>
        </button>
        {error && <ErrorBox text={error} />}
        {!list ? (
          !error && <Spinner />
        ) : !list.length ? (
          <EmptyCard>Không có lượt nào trong khoảng này. Đổi khoảng ngày hoặc bỏ bớt bộ lọc.</EmptyCard>
        ) : (
          <>
            {list.length >= 500 && <p className="px-0.5 text-[13px] text-[#637069]">Hiện 500 lượt mới nhất. Thu hẹp khoảng ngày để xem đủ.</p>}
            {groups.map((gr) => (
              <section key={gr.day} className="space-y-2">
                <h2 className="flex items-baseline justify-between px-0.5 pt-1 text-[15px] font-bold">
                  {dayLabel(gr.day)} <span className="text-[13px] font-medium text-[#637069]">{gr.items.length} lượt</span>
                </h2>
                <ul className="space-y-2">
                  {gr.items.map((g) => (
                    <li key={g.id}>
                      <MoveCard g={g} onOpen={() => go({ name: "tem", id: g.temId })} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </main>
    </>
  );
}

// ─────────────────────────────── Tài khoản ───────────────────────────────
// Ô Camera (giống trang Hồ sơ của MMTB, 28/10/2026): trạng thái quyền camera, nút cho phép, cách cho phép luôn để máy không
// hỏi lại. Nút mở camera chung của app (acquireCamera) rồi tạm tắt — vào màn quét sau có hình ngay. Trình duyệt không cho
// web tự mở lại hộp thoại xin quyền khi đã bị chặn, nên lúc đó chỉ còn hướng dẫn vào cài đặt.
type CamPerm = "granted" | "denied" | "prompt" | "unknown" | "unsupported";
function CameraCard({ onError }: { onError: (m: string) => void }) {
  const [cam, setCam] = useState<{ perm: CamPerm; ios: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    let status: PermissionStatus | null = null;
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    (async (): Promise<CamPerm> => {
      if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
      if (!navigator.permissions?.query) return "unknown";
      try {
        const s = await navigator.permissions.query({ name: "camera" as PermissionName });
        status = s;
        s.onchange = () => alive && setCam({ perm: s.state as CamPerm, ios });
        return s.state as CamPerm;
      } catch {
        return "unknown";
      }
    })().then((perm) => alive && setCam({ perm, ios }));
    return () => {
      alive = false;
      if (status) status.onchange = null;
    };
  }, []);
  if (!cam || cam.perm === "unsupported") return null;

  async function allow() {
    setBusy(true);
    try {
      await acquireCamera();
      releaseCamera();
      setCam((c) => c && { ...c, perm: "granted" });
    } catch (e) {
      if (e instanceof DOMException && e.name === "NotAllowedError") setCam((c) => c && { ...c, perm: "denied" });
      else onError("Không mở được camera. Hãy đóng các ứng dụng đang dùng camera rồi thử lại.");
    } finally {
      setBusy(false);
    }
  }
  const giuLuon = cam.ios
    ? "iPhone: để khỏi hỏi lại, mở trang bằng Safari, bấm aA cạnh địa chỉ → Cài đặt trang web → Camera → Cho phép."
    : "Khi máy hỏi, chọn Cho phép (đừng chọn Chỉ lần này) để lần sau không hỏi lại.";
  const [icon, title, sub] =
    cam.perm === "granted"
      ? [<IconCameraCheck key="i" size={22} />, "Camera đã được cho phép", `Vào màn quét là có hình ngay.${cam.ios ? ` ${giuLuon}` : ""}`]
      : cam.perm === "denied"
        ? [
            <IconCameraOff key="i" size={22} />,
            "Camera đang bị chặn",
            cam.ios
              ? "Vào Cài đặt của iPhone → Safari → Camera → Cho phép (hoặc aA → Cài đặt trang web → Camera), rồi mở lại app."
              : "Bấm biểu tượng cài đặt cạnh địa chỉ trang → Quyền → Camera → Cho phép, rồi mở lại app.",
          ]
        : [<IconCamera key="i" size={22} />, "Cho phép camera", `Cho phép 1 lần để quét QR trên tem và kệ. ${giuLuon}`];
  return (
    <section className={`${CARD} space-y-3 p-4`}>
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E5F3EB] text-[#1E7B4A]">{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-bold leading-snug">{title}</h2>
          <p className="mt-0.5 text-[13px] leading-snug text-[#637069]">{sub}</p>
        </div>
      </div>
      {(cam.perm === "prompt" || cam.perm === "unknown") && (
        <button
          type="button"
          disabled={busy}
          onClick={allow}
          className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#1E7B4A] text-[15.5px] font-bold text-white active:bg-[#17643C] disabled:opacity-60 ${FOCUS}`}
        >
          {busy ? <IconLoader2 size={19} className="animate-spin" /> : <IconCamera size={19} />} Cho phép camera
        </button>
      )}
    </section>
  );
}

function TaiKhoanScreen({ user, onLogout, notify }: { user: MobileUser; onLogout: () => Promise<void>; notify: Notify }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      <AppBar title="Tài khoản" />
      <main className="space-y-4 px-4 pt-1">
        <div className={`${CARD} flex items-center gap-3.5 p-4`}>
          <IconTile icon={IconUser} fg="#1E7B4A" bg="#E5F3EB" size={52} />
          <div className="min-w-0">
            <div className="truncate text-[18px] font-bold">{user.name}</div>
            <div className="truncate text-[13.5px] text-[#637069]">MSNV {user.empCode}</div>
            {user.department && <div className="truncate text-[13.5px] text-[#637069]">{user.department}</div>}
          </div>
        </div>
        <section className={`${CARD} p-4`}>
          <h2 className="text-[15px] font-bold">Bạn được làm trên app này</h2>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <span className="rounded-full bg-[#ECEFED] px-3 py-1.5 text-[13px] font-semibold text-[#3E4943]">Tra cứu tem, tồn kho, lịch sử</span>
            {user.quyen.map((q) => (
              <span key={q} className="rounded-full bg-[#E5F3EB] px-3 py-1.5 text-[13px] font-semibold text-[#1E7B4A]">
                {KHO_QUYEN_TEN[q]}
              </span>
            ))}
          </div>
          <p className="mt-2.5 text-[12.5px] text-[#637069]">{user.admin ? "Bạn thuộc nhóm quản trị: cấp quyền cho người khác ở nút Cài đặt trên trang web kho." : "Cần thêm quyền thì liên hệ quản lý kho."}</p>
        </section>
        <NotifyCard mode="full" onError={(m) => notify(m, "err")} />
        <CameraCard onError={(m) => notify(m, "err")} />
        <ul className={`${CARD} divide-y divide-[#EEF1EF]`}>
          {[
            { icon: IconQrcode, text: "Quét QR trên tem bằng camera thường cũng xem được thông tin tem, không cần đăng nhập." },
          ].map((r) => (
            <li key={r.text} className="flex items-start gap-3 px-4 py-3 text-[14px] leading-snug text-[#3E4943]">
              <r.icon size={20} className="mt-px shrink-0 text-[#637069]" aria-hidden />
              {r.text}
            </li>
          ))}
        </ul>
        <InstallCard mode="full" />
        <button
          type="button"
          disabled={leaving}
          onClick={async () => {
            if (!confirm("Đăng xuất khỏi Kho vật tư trên điện thoại này?")) return;
            setLeaving(true);
            await onLogout();
          }}
          className={`inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-[#F3C9A8] bg-white text-[16px] font-bold text-[#C2410C] active:bg-[#FFF5EC] disabled:opacity-60 ${FOCUS}`}
        >
          {leaving ? <IconLoader2 size={19} className="animate-spin" /> : <IconLogout size={19} />} Đăng xuất khỏi điện thoại này
        </button>
      </main>
    </>
  );
}
