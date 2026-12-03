"use client";

import { useEffect, useState } from "react";
import { IconAlertTriangle, IconCopy, IconDotsVertical, IconExternalLink, IconSquarePlus, IconUpload, IconX } from "@tabler/icons-react";
import { CARD, FOCUS, readLocal, writeLocal } from "./KhoMobileUi";

// "Thêm Kho vật tư ra màn hình chính" (26/10/2026 — kho báo không thêm được). Trang /kho cài được (Chrome: không lỗi cài
// đặt, manifest-kho.json + service worker), nhưng:
// - Mở link / quét QR bằng Zalo, Facebook, Messenger… → trình duyệt bên trong app KHÔNG có mục "Thêm vào màn hình chính"
//   → hướng dẫn mở bằng Chrome / Safari (Android có nút mở thẳng Chrome).
// - iPhone: Apple không cho trang web tự hiện nút cài → hướng dẫn bấm Chia sẻ → "Thêm vào MH chính".
// - Android Chrome: Chrome cho phép hỏi cài → 1 nút; không có thì chỉ menu ⋮.
// Cùng cách thẻ "Kaizen của tôi" (KaizenTrackApp.tsx).

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Env = { isIOS: boolean; isAndroid: boolean; inApp: string | null; standalone: boolean };

function detectEnv(): Env {
  const ua = navigator.userAgent;
  return {
    isIOS: /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1),
    isAndroid: /Android/i.test(ua),
    inApp: /Zalo/i.test(ua) ? "Zalo" : /FBAN|FBAV|FB_IAB|FBIOS/i.test(ua) ? "Facebook" : /Messenger/i.test(ua) ? "Messenger" : /Instagram/i.test(ua) ? "Instagram" : /\bLine\//i.test(ua) ? "Line" : null,
    standalone: window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
  };
}

// Chrome chỉ bắn beforeinstallprompt 1 lần mỗi lần tải trang — giữ lại ở cấp module để màn nào mở sau cũng dùng được.
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    listeners.forEach((f) => f());
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    listeners.forEach((f) => f());
  });
}

function useInstall() {
  const [env, setEnv] = useState<Env | null>(null);
  const [, bump] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc trình duyệt / chế độ mở sau khi hydrate (trang xuất tĩnh)
    setEnv(detectEnv());
    const f = () => {
      bump((n) => n + 1);
      setEnv(detectEnv());
    };
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return { env, prompt: deferredPrompt };
}

const HIDE_KEY = "kho.installCard.hidden";

// mode "inapp-only": chỉ hiện khi đang mở trong Zalo/Facebook… (trang đăng nhập — đăng nhập trong Zalo thì sang Chrome
// vẫn phải đăng nhập lại). "home": hiện ở trang chủ, có nút Để sau. "full": luôn hiện khi chưa thêm (trang Tài khoản).
export function InstallCard({ mode, className = "" }: { mode: "inapp-only" | "home" | "full"; className?: string }) {
  const { env, prompt } = useInstall();
  const [hidden, setHidden] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- nhớ "Để sau" trên máy này
    if (mode === "home" && readLocal(HIDE_KEY) === "1") setHidden(true);
  }, [mode]);

  if (!env || env.standalone || hidden) return null;
  if (mode === "inapp-only" && !env.inApp) return null;

  const dismiss =
    mode === "home"
      ? () => {
          writeLocal(HIDE_KEY, "1");
          setHidden(true);
        }
      : undefined;
  const head = (
    <div className="flex items-start gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- trang xuất tĩnh, icon PNG có sẵn */}
      <img src="/icon-kho-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-xl shadow-[0_2px_6px_rgba(0,0,0,0.18)]" />
      <div className="min-w-0 flex-1">
        <h2 className="text-[16px] font-bold leading-snug">Thêm Kho vật tư ra màn hình chính</h2>
        <p className="mt-0.5 text-[13px] leading-snug text-[#637069]">Lần sau bấm biểu tượng là mở thẳng trang kho, như một ứng dụng.</p>
      </div>
      {dismiss && (
        <button type="button" onClick={dismiss} aria-label="Ẩn hướng dẫn" className={`-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#637069] active:bg-[#EEF1EF] ${FOCUS}`}>
          <IconX size={18} />
        </button>
      )}
    </div>
  );

  // Trình duyệt bên trong Zalo / Facebook… không thêm được → mở bằng trình duyệt thật.
  if (env.inApp) {
    const link = window.location.href;
    const intent = `intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        window.prompt("Sao chép link này rồi dán vào Chrome hoặc Safari:", link);
      }
    };
    return (
      <section className={`${CARD} space-y-3 border-[#F2C98A] p-4 ${className}`}>
        {head}
        <div className="rounded-xl border border-[#F2D7A6] bg-[#FFF8EB] p-3 text-[13.5px] leading-snug text-[#7A4A06]">
          <p className="flex items-center gap-1.5 font-bold">
            <IconAlertTriangle size={17} aria-hidden /> Bạn đang mở trong {env.inApp}
          </p>
          <p className="mt-1">
            {env.inApp} không cho thêm ra màn hình chính. Bấm nút <b>⋯</b> góc trên bên phải, chọn <b>Mở bằng trình duyệt</b>
            {env.isIOS ? " (Safari)" : ""}, hoặc dùng nút bên dưới. Đăng nhập trong trình duyệt đó.
          </p>
        </div>
        <div className="grid gap-2">
          {env.isAndroid && (
            <a href={intent} className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[#1E7B4A] px-3 text-[15px] font-bold text-white active:bg-[#17643C] ${FOCUS}`}>
              <IconExternalLink size={19} /> Mở bằng Chrome
            </a>
          )}
          <button type="button" onClick={copy} className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-[#D6DEDA] bg-white px-3 text-[15px] font-semibold active:bg-[#F1F4F2] ${FOCUS}`}>
            <IconCopy size={18} /> {copied ? "Đã sao chép" : "Sao chép link"}
          </button>
        </div>
      </section>
    );
  }

  // iPhone: thêm bằng tay qua nút Chia sẻ.
  if (env.isIOS) {
    const steps: React.ReactNode[] = [
      <>
        Bấm nút <b>Chia sẻ</b> <IconUpload size={17} className="inline -mt-1 text-[#2F6FE0]" aria-label="Chia sẻ" /> của trình duyệt (thanh dưới hoặc cạnh ô địa chỉ)
      </>,
      <>
        Kéo xuống, chọn <b>Thêm vào MH chính</b> <IconSquarePlus size={17} className="inline -mt-1" aria-hidden />
      </>,
      <>
        Bấm <b>Thêm</b>, rồi mở biểu tượng <b>Kho vật tư</b> và đăng nhập 1 lần
      </>,
    ];
    return (
      <section className={`${CARD} space-y-3 p-4 ${className}`}>
        {head}
        <ol className="space-y-2 text-[14px] leading-snug text-[#26302B]">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1E7B4A] text-[12.5px] font-bold text-white">{i + 1}</span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  // Android / máy khác: Chrome cho hỏi cài thì 1 nút; không thì chỉ chỗ trong menu.
  return (
    <section className={`${CARD} space-y-3 p-4 ${className}`}>
      {head}
      {prompt ? (
        <button
          type="button"
          onClick={async () => {
            await prompt.prompt().catch(() => {});
            await prompt.userChoice.catch(() => null);
            deferredPrompt = null;
            listeners.forEach((f) => f());
          }}
          className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#1E7B4A] text-[15.5px] font-bold text-white active:bg-[#17643C] ${FOCUS}`}
        >
          <IconSquarePlus size={20} /> Thêm vào màn hình chính
        </button>
      ) : (
        <p className="text-[14px] leading-snug text-[#26302B]">
          Bấm nút menu <IconDotsVertical size={17} className="inline -mt-1" aria-label="menu" /> của Chrome, chọn <b>Thêm vào màn hình chính</b> hoặc <b>Cài đặt ứng dụng</b>.
        </p>
      )}
    </section>
  );
}
