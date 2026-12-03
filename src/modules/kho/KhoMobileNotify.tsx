"use client";

import { useCallback, useEffect, useState } from "react";
import {
  IconArrowsTransferDown,
  IconBell,
  IconBellOff,
  IconBellRinging,
  IconChecklist,
  IconChevronRight,
  IconDownload,
  IconFileText,
  IconLoader2,
  IconShieldCheck,
  IconTag,
  IconTruckDelivery,
  IconUpload,
  IconX,
} from "@tabler/icons-react";
import { ThongBao, docThongBao, fetchPushKey, fetchThongBao, fmtDateTime, pushSubscribe, pushUnsubscribe } from "./khoApi";
import { AppBar, CARD, EmptyCard, ErrorBox, FOCUS, Spinner, readLocal, writeLocal } from "./KhoMobileUi";

// Thông báo app kho trên điện thoại (26/10/2026): thông báo đẩy (service worker riêng /sw-kho.js, phạm vi /kho — khoá VAPID
// dùng chung với Kaizen) + chuông trong app (danh sách 30 ngày). Máy chủ gửi khi: web in tem mới, 7h sáng có vật tư về theo
// VTM, quyền / PIN thay đổi; 30/10/2026 thêm nhập / xuất kho, phiếu xuất (lập, duyệt, xuất đủ, đóng), chuyển vị trí, kiểm kê
// xong — theo vai trò, xem khoBaoViec trong _worker.js. Bật bằng nút (không tự hỏi quyền). Web máy tính bật ở chuông
// (useKhoPush(base) — cùng service worker, máy chủ gửi link mục trên web).

const SW_URL = "/sw-kho.js";
const SCOPE = "/kho";
type PushState = "unsupported" | "need-install" | "no-key" | "default" | "denied" | "on" | "busy";

function b64uToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && new Uint8Array(a).length === b.length && new Uint8Array(a).every((v, i) => v === b[i]);
function isIOS() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}
const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

async function khoSw(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration(SCOPE);
  const reg = existing && new URL(existing.scope).pathname.startsWith(SCOPE) ? existing : await navigator.serviceWorker.register(SW_URL, { scope: SCOPE });
  if (reg.active) return reg;
  const sw = reg.installing || reg.waiting;
  if (sw) {
    await new Promise<void>((resolve) => {
      sw.addEventListener("statechange", () => sw.state === "activated" && resolve());
      setTimeout(resolve, 8000);
    });
  }
  return reg;
}

// Đăng ký thông báo đẩy của máy: dùng lại đăng ký đang có nếu cùng khoá máy chủ, không thì đăng ký mới.
async function layDangKy(key: string): Promise<PushSubscription> {
  const reg = await khoSw();
  const appKey = b64uToBytes(key);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, appKey)) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  return sub || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey as unknown as BufferSource }));
}

// Trạng thái thông báo đẩy trên máy này + bật / tắt.
// web: đường dẫn web kho (/kho-vat-tu hoặc /work/kho-vat-tu) khi bật trên web máy tính.
// 4/11/2026 (bật 1 lần dùng mãi): đã cho phép thông báo mà đăng ký bị mất (service worker bị gỡ, đổi khoá…) thì lúc mở app tự
// đăng ký lại, không hiện lại thẻ "Bật thông báo"; máy nào bắt bấm tay (iPhone) thì mới hiện.
export function useKhoPush(web?: string) {
  const [state, setState] = useState<PushState | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (!web && isIOS() && !standalone()) return setState("need-install");
    if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return setState("unsupported");
    const k = await fetchPushKey().catch(() => null);
    setKey(k);
    if (!k) return setState("no-key");
    if (Notification.permission === "denied") return setState("denied");
    if (Notification.permission === "granted") {
      try {
        const sub = await layDangKy(k);
        await pushSubscribe(sub.toJSON(), web); // máy đổi người đăng nhập → gắn lại đúng người
        return setState("on");
      } catch {}
    }
    setState("default");
  }, [web]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc trạng thái quyền thông báo của trình duyệt (hệ ngoài)
    refresh();
  }, [refresh]);

  const enable = async () => {
    if (!key) return;
    setState("busy");
    let thu: number | undefined;
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "default");
      const sub = await layDangKy(key);
      thu = (await pushSubscribe(sub.toJSON(), web, true)).thu;
      setState("on");
    } catch {
      setState("default");
      throw new Error("Chưa bật được thông báo. Thử lại sau.");
    }
    // Máy chủ gửi ngay 1 thông báo "Đã bật" tới máy vừa bật — không gửi được thì báo mã lỗi của dịch vụ thông báo.
    if (thu !== undefined && (thu < 200 || thu >= 300)) throw new Error(`Đã bật trên máy này nhưng máy chủ chưa gửi được thông báo (mã ${thu}). Báo nhóm quản trị kiểm tra.`);
  };
  const disable = async () => {
    setState("busy");
    try {
      const reg = await navigator.serviceWorker.getRegistration(SCOPE);
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await pushUnsubscribe(sub.endpoint).catch(() => {});
        await sub.unsubscribe().catch(() => {});
      }
    } finally {
      setState("default");
    }
  };
  return { state, enable, disable };
}

const HIDE_KEY = "kho.notifyCard.hidden";

// Thẻ "Bật thông báo". mode home: ở trang chủ, ẩn được, chỉ hiện khi chưa bật; full: ở Tài khoản, luôn hiện (bật / tắt).
export function NotifyCard({ mode, onError }: { mode: "home" | "full"; onError: (m: string) => void }) {
  const { state, enable, disable } = useKhoPush();
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- nhớ "ẩn" trên máy này
    if (mode === "home" && readLocal(HIDE_KEY) === "1") setHidden(true);
  }, [mode]);
  if (!state || hidden) return null;
  if (mode === "home" && (state === "on" || state === "unsupported" || state === "no-key")) return null;

  const head = (title: string, sub: string, icon: React.ReactNode) => (
    <div className="flex items-start gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E5F3EB] text-[#1E7B4A]">{icon}</span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[16px] font-bold leading-snug">{title}</h2>
        <p className="mt-0.5 text-[13px] leading-snug text-[#637069]">{sub}</p>
      </div>
      {mode === "home" && (
        <button
          type="button"
          onClick={() => {
            writeLocal(HIDE_KEY, "1");
            setHidden(true);
          }}
          aria-label="Ẩn thẻ bật thông báo"
          className={`-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#637069] active:bg-[#EEF1EF] ${FOCUS}`}
        >
          <IconX size={18} />
        </button>
      )}
    </div>
  );
  const sub = "Báo khi có tem mới chờ nhập, nhập hay xuất kho, phiếu xuất cần làm, kiểm kê, chuyển vị trí, hoặc quyền của bạn thay đổi.";
  const btn = `inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15.5px] font-bold ${FOCUS}`;

  return (
    <section className={`${CARD} space-y-3 p-4`}>
      {state === "on" ? (
        <>
          {head("Đã bật thông báo", "Điện thoại sẽ báo ngay khi có việc liên quan tới bạn.", <IconBellRinging size={22} />)}
          <button type="button" onClick={() => disable().catch(() => {})} className={`${btn} border border-[#D6DEDA] bg-white text-[#3E4943] active:bg-[#F1F4F2]`}>
            <IconBellOff size={19} /> Tắt thông báo trên máy này
          </button>
        </>
      ) : state === "need-install" ? (
        head("Bật thông báo", "iPhone chỉ nhận thông báo khi mở app từ biểu tượng ngoài màn hình chính. Thêm app ra màn hình chính (thẻ hướng dẫn ở trên), mở từ biểu tượng rồi bấm Bật thông báo.", <IconBell size={22} />)
      ) : state === "denied" ? (
        head("Thông báo đang bị chặn", "Vào Cài đặt của điện thoại → Thông báo (hoặc cài đặt trang web của trình duyệt) → cho phép trang này, rồi mở lại app.", <IconBellOff size={22} />)
      ) : state === "unsupported" || state === "no-key" ? (
        head("Máy này chưa nhận được thông báo đẩy", "Trình duyệt chưa hỗ trợ. Thông báo vẫn xem được ở biểu tượng chuông trong app.", <IconBellOff size={22} />)
      ) : (
        <>
          {head("Bật thông báo", sub, <IconBell size={22} />)}
          <button
            type="button"
            disabled={state === "busy"}
            onClick={() => enable().catch((e) => onError(e instanceof Error ? e.message : "Chưa bật được thông báo"))}
            className={`${btn} bg-[#1E7B4A] text-white active:bg-[#17643C] disabled:opacity-60`}
          >
            {state === "busy" ? <IconLoader2 size={19} className="animate-spin" /> : <IconBellRinging size={19} />} Bật thông báo
          </button>
        </>
      )}
    </section>
  );
}

// Số thông báo chưa đọc — hỏi lúc mở app, mỗi phút khi app đang mở, và khi quay lại app.
export function useChuaDoc(enabled: boolean) {
  const [n, setN] = useState(0);
  const load = useCallback(() => {
    if (!enabled) return;
    fetchThongBao()
      .then((r) => setN(r.chuaDoc))
      .catch(() => {});
  }, [enabled]);
  useEffect(() => {
    load();
    if (!enabled) return;
    const t = setInterval(() => document.visibilityState === "visible" && load(), 60000);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [enabled, load]);
  return { chuaDoc: n, reload: load };
}

// Nút chuông ở đầu trang chủ, có số chưa đọc.
export function BellButton({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={count ? `Thông báo, ${count} chưa đọc` : "Thông báo"}
      className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#3E4943] ring-1 ring-[#E4E9E6] active:bg-[#F1F4F2] ${FOCUS}`}
    >
      <IconBell size={22} />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#C2410C] px-1 text-[11.5px] font-bold text-white ring-2 ring-[#F4F6F5]">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}

const LOAI_ICON: Record<string, { icon: typeof IconBell; fg: string; bg: string }> = {
  "tem-moi": { icon: IconTag, fg: "#1E7B4A", bg: "#E5F3EB" },
  "vtm-ngay": { icon: IconTruckDelivery, fg: "#1E7B4A", bg: "#E5F3EB" },
  "kiem-ke": { icon: IconChecklist, fg: "#B45309", bg: "#FDF0DC" },
  quyen: { icon: IconShieldCheck, fg: "#2F5FB3", bg: "#E7EEFA" },
  pin: { icon: IconShieldCheck, fg: "#2F5FB3", bg: "#E7EEFA" },
  ke: { icon: IconArrowsTransferDown, fg: "#6B46C1", bg: "#EFE9FB" },
  nhap: { icon: IconDownload, fg: "#1E7B4A", bg: "#E5F3EB" },
  xuat: { icon: IconUpload, fg: "#C2410C", bg: "#FDEBE2" },
  phieu: { icon: IconFileText, fg: "#C2410C", bg: "#FDEBE2" },
  "phieu-nhap": { icon: IconFileText, fg: "#1E7B4A", bg: "#E5F3EB" },
  "file-nhap": { icon: IconFileText, fg: "#1E7B4A", bg: "#E5F3EB" },
  chuyen: { icon: IconArrowsTransferDown, fg: "#6B46C1", bg: "#EFE9FB" },
};

// Trang Thông báo (chuông): 30 ngày gần nhất, chưa đọc nổi bật; bấm 1 thông báo → đánh dấu đã đọc + mở đúng trang.
export function ThongBaoScreen({ onBack, onOpenLink, onChanged }: { onBack: () => void; onOpenLink: (link: string) => void; onChanged: () => void }) {
  const [list, setList] = useState<ThongBao[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    fetchThongBao()
      .then((r) => {
        setList(r.data);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được thông báo"));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const unread = (list || []).filter((t) => !t.daDoc).length;

  const open = async (t: ThongBao) => {
    if (!t.daDoc) {
      setList((prev) => (prev || []).map((x) => (x.id === t.id ? { ...x, daDoc: true } : x)));
      await docThongBao([t.id]).catch(() => {});
      onChanged();
    }
    onOpenLink(t.link || "/kho");
  };
  const readAll = async () => {
    setList((prev) => (prev || []).map((x) => ({ ...x, daDoc: true })));
    await docThongBao().catch(() => {});
    onChanged();
  };

  return (
    <>
      <AppBar
        title="Thông báo"
        sub={unread ? `${unread} chưa đọc` : "Đã đọc hết"}
        onBack={onBack}
        right={
          unread ? (
            <button type="button" onClick={readAll} className={`min-h-11 rounded-full px-3 text-[14px] font-semibold text-[#1E7B4A] active:bg-[#E6EBE8] ${FOCUS}`}>
              Đọc hết
            </button>
          ) : undefined
        }
      />
      <main className="space-y-2 px-4 pb-10 pt-2">
        {error && <ErrorBox text={error} />}
        {!list && !error && <Spinner />}
        {list && !list.length && <EmptyCard>Chưa có thông báo nào trong 30 ngày qua.</EmptyCard>}
        {list && list.length > 0 && (
          <ul className="space-y-2">
            {list.map((t) => {
              const s = LOAI_ICON[t.loai] || { icon: IconBell, fg: "#3E4943", bg: "#ECEFED" };
              const Icon = s.icon;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => open(t)}
                    className={`${CARD} relative flex w-full items-start gap-3 overflow-hidden py-3 pl-4 pr-3 text-left active:bg-[#F7F9F8] ${FOCUS} ${t.daDoc ? "" : "border-[#B9DCC8]"}`}
                  >
                    {!t.daDoc && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-[#1E7B4A]" />}
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: s.bg, color: s.fg }}>
                      <Icon size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[15px] leading-snug ${t.daDoc ? "font-semibold text-[#3E4943]" : "font-bold text-[#1A2420]"}`}>{t.tieuDe}</span>
                      {t.noiDung && <span className="mt-0.5 block text-[13.5px] leading-snug text-[#637069]">{t.noiDung}</span>}
                      <span className="mt-1 block text-[12px] text-[#8A948F]">{fmtDateTime(t.createdAt)}</span>
                    </span>
                    <IconChevronRight size={17} className="mt-3 shrink-0 text-[#B4BDB8]" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
