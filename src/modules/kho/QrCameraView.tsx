"use client";

import { useEffect, useRef, useState } from "react";
import { IconBolt, IconBoltFilled, IconCameraOff, IconLoader2 } from "@tabler/icons-react";
import { CameraControls, QrHit, QrPick, ScanRegion, acquireCamera, cameraControls, createQrDetector, focusContinuous, releaseCamera, setTorch, setZoom } from "./qrScanner";

// Màu khung trên từng mã QR khi quét nhiều tem: ok = đã vào danh sách chờ, warn = không dùng được (tem lạ / lỗi),
// done = đã xử lý xong ở lần trước, other = QR khác (VD QR kệ).
export type QrMark = "ok" | "warn" | "done" | "other";
const MARK_COLOR: Record<QrMark, string> = { ok: "#34D399", warn: "#FBBF24", done: "#E5E7EB", other: "#93C5FD" };
const BOX_TTL_MS = 600;
// Tra cứu (28/10/2026, kiểu Zalo): đọc được mã thì 4 góc xanh ôm sát mã + tô xanh mờ, giữ chừng này rồi mới báo kết quả (mở
// thông tin tem).
// Thấy từ 2 mã trong khung thì giữ lâu hơn để kịp xem đang chọn mã nào (mã khác viền trắng mờ).
const KHOANH_MS = 400;
const KHOANH_NHIEU_MS = 1200;
// Nới 4 góc mã ra ngoài tâm mã theo tỉ lệ k (toạ độ video).
function noiRa(pts: { x: number; y: number }[], k: number) {
  const cx = pts.reduce((n, p) => n + p.x, 0) / pts.length;
  const cy = pts.reduce((n, p) => n + p.y, 0) / pts.length;
  return pts.map((p) => ({ x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k }));
}
// 4 góc khoanh quanh mã (toạ độ video): nới 12% ra ngoài tâm mã, mỗi góc 2 nét dài 30% cạnh.
function gocKhoanh(pts: { x: number; y: number }[]): string[] {
  const q = noiRa(pts, 1.12);
  const f = (s: { x: number; y: number }, d: { x: number; y: number }) => `${(s.x + (d.x - s.x) * 0.3).toFixed(1)},${(s.y + (d.y - s.y) * 0.3).toFixed(1)}`;
  return q.map((p, i) => `M${f(p, q[(i + 3) % 4])}L${p.x.toFixed(1)},${p.y.toFixed(1)}L${f(p, q[(i + 1) % 4])}`);
}
// Máy nhớ có đang phóng to 2× không (đèn pin thì tắt mỗi khi rời màn quét).
const ZOOM_KEY = "kho-scan-zoom";
const readZoom = () => {
  try {
    return localStorage.getItem(ZOOM_KEY) === "2";
  } catch {
    return false;
  }
};
const saveZoom = (on: boolean) => {
  try {
    localStorage.setItem(ZOOM_KEY, on ? "2" : "1");
  } catch {}
};
const IOS = typeof navigator !== "undefined" && (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

// Khung ngắm trên màn hình → vùng tương ứng trên khung hình camera (video object-cover: hình tràn ra ngoài khung hiển
// thị), nới thêm 8% mỗi bên cho mã hơi lệch khung.
function regionOf(video: HTMLVideoElement, box: HTMLElement | null): ScanRegion | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!box || !vw || !vh) return null;
  const v = video.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  if (!v.width || !v.height) return null;
  const s = Math.max(v.width / vw, v.height / vh);
  const ox = (v.width - vw * s) / 2;
  const oy = (v.height - vh * s) / 2;
  const m = 0.08 * b.width;
  const x0 = Math.max(0, (b.left - v.left - m - ox) / s);
  const y0 = Math.max(0, (b.top - v.top - m - oy) / s);
  const x1 = Math.min(vw, (b.right - v.left + m - ox) / s);
  const y1 = Math.min(vh, (b.bottom - v.top + m - oy) / s);
  if (x1 - x0 < 32 || y1 - y0 < 32) return null;
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
}

// Khung camera quét QR tem kho: dùng camera chung của app (acquireCamera — máy chỉ hỏi quyền ở lần quét đầu), quét liên tục.
// - Mặc định (1 mã): đọc vùng khung ngắm ở độ phân giải đầy đủ, xen kẽ cả khung hình; gọi onResult mỗi khi đọc được mã
//   (cùng 1 mã chỉ báo lại sau 2,5 giây — để đưa camera qua tem kế tiếp không bị báo trùng).
// - multi (quét nhiều tem 1 lần — cất kệ, kiểm kê, nhập, xuất): mỗi khung hình đọc MỌI mã QR, gọi onResults với cả danh
//   sách (bên gọi tự bỏ mã đã có); đóng khung màu lên từng mã theo markOf để thủ kho thấy tem nào đã đọc.
// paused = tạm dừng giải mã (camera vẫn mở). Nút đèn pin / phóng to 2× ở cột phải, chỉ hiện khi máy hỗ trợ.
export default function QrCameraView({
  onResult,
  onResults,
  markOf,
  multi = false,
  paused = false,
  className = "",
}: {
  onResult?: (text: string) => void;
  onResults?: (texts: string[]) => void;
  markOf?: (text: string) => QrMark;
  multi?: boolean;
  paused?: boolean;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onResultRef = useRef(onResult);
  const onResultsRef = useRef(onResults);
  const pausedRef = useRef(paused);
  const attachRef = useRef<() => void>(() => {});
  const [state, setState] = useState<"starting" | "running" | "error">("starting");
  const [error, setError] = useState("");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [boxes, setBoxes] = useState<QrHit[]>([]);
  const [controls, setControls] = useState<CameraControls | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomOn, setZoomOn] = useState(false);
  // Tra cứu: mã vừa đọc được đang khoanh (key đổi mỗi lần để chạy lại hiệu ứng).
  const [khoanh, setKhoanh] = useState<{ pts: { x: number; y: number }[]; key: number } | null>(null);
  // Các mã khác đang thấy trong khung lúc khoanh (viền trắng mờ) + có từ 2 mã không (hiện dòng nhắc).
  const [khac, setKhac] = useState<QrHit[]>([]);
  const [nhieuMa, setNhieuMa] = useState(false);

  useEffect(() => {
    onResultRef.current = onResult;
    onResultsRef.current = onResults;
    pausedRef.current = paused;
  });

  useEffect(() => {
    let raf = 0;
    let stopped = false;
    let looping = false;
    const detector = createQrDetector();
    let lastText = "";
    let lastAt = 0;
    let boxAt = 0;
    let khoanhTimer = 0;
    let permStatus: PermissionStatus | null = null;
    // Mã đang khoanh: tu = lúc bắt đầu giữ, soMa = nhiều mã nhất từng thấy cùng lúc; thang/soLan = mã khác đang gần giữa khung
    // ngắm hơn (thắng 2 lượt đọc liền thì khoanh chuyển sang mã đó, tính giờ lại).
    let giu: { text: string; tu: number; soMa: number; thang: string; soLan: number } | null = null;
    const soMaCua = (p: QrPick) => new Set(p.tatCa.map((h) => h.text)).size;
    const maKhac = (p: QrPick, text: string) => (p.caKhung ? p.tatCa.filter((h) => h.text !== text && h.pts.length >= 4) : null);
    const henGio = () => {
      window.clearTimeout(khoanhTimer);
      if (!giu) return;
      const het = giu.tu + (giu.soMa > 1 ? KHOANH_NHIEU_MS : KHOANH_MS);
      khoanhTimer = window.setTimeout(() => {
        if (stopped || !giu) return;
        const text = giu.text;
        giu = null;
        // cùng mã chỉ báo lại sau 2,5 giây tính từ lúc báo (mở thông tin tem), không phải từ lúc bắt đầu khoanh
        lastAt = Date.now();
        setKhoanh(null);
        setKhac([]);
        setNhieuMa(false);
        onResultRef.current?.(text);
      }, Math.max(0, het - Date.now()));
    };
    const batDau = (p: QrPick, now: number) => {
      const h = p.chon;
      lastText = h.text;
      lastAt = now;
      if (navigator.vibrate) navigator.vibrate(60);
      // không có 4 góc để khoanh thì báo ngay
      if (h.pts.length < 4) {
        onResultRef.current?.(h.text);
        return;
      }
      giu = { text: h.text, tu: now, soMa: soMaCua(p), thang: "", soLan: 0 };
      setKhoanh({ pts: h.pts, key: now });
      setKhac(maKhac(p, h.text) || []);
      setNhieuMa(giu.soMa > 1);
      henGio();
    };
    // Đang giữ: khoanh bám theo mã khi camera dịch, đếm số mã, chuyển sang mã khác nếu nó gần giữa khung ngắm hơn RÕ RỆT
    // (dưới 60% khoảng cách của mã đang khoanh) — khung ngắm nằm giữa 2 tem dán liền, tay rung thì không nhảy qua lại.
    const theoDoi = (p: QrPick, now: number) => {
      const g = giu!;
      let tinhLai = false;
      const cu = p.tatCa.find((h) => h.text === g.text);
      if (p.chon.text === g.text || (cu && p.cach(p.chon) >= p.cach(cu) * 0.6)) {
        g.thang = "";
        g.soLan = 0;
      } else {
        g.soLan = g.thang === p.chon.text ? g.soLan + 1 : 1;
        g.thang = p.chon.text;
      }
      if (g.soLan >= 2 && p.chon.pts.length >= 4) {
        g.text = lastText = p.chon.text;
        g.tu = lastAt = now;
        g.thang = "";
        g.soLan = 0;
        tinhLai = true;
        if (navigator.vibrate) navigator.vibrate(40);
        setKhoanh({ pts: p.chon.pts, key: now });
        setKhac((ds) => ds.filter((h) => h.text !== g.text));
      } else if (cu && cu.pts.length >= 4) setKhoanh((k) => k && { pts: cu.pts, key: k.key });
      const n = soMaCua(p);
      if (n > g.soMa) {
        g.soMa = n;
        tinhLai = true;
        setNhieuMa(n > 1);
      }
      const k = maKhac(p, g.text);
      if (k) setKhac(k);
      if (tinhLai) henGio();
    };

    const loop = async () => {
      if (stopped) return;
      const video = videoRef.current;
      if (video && !pausedRef.current) {
        if (multi) {
          const hits = await detector.detectAll(video);
          const now = Date.now();
          if (hits && !stopped) {
            if (hits.length) {
              boxAt = now;
              setBoxes(hits);
              if (!pausedRef.current) onResultsRef.current?.(hits.map((h) => h.text));
            } else if (now - boxAt > BOX_TTL_MS) setBoxes((b) => (b.length ? [] : b));
          }
        } else {
          // khoanh đúng mã vừa đọc, giữ cho người dùng thấy rồi mới báo kết quả; trong lúc giữ vẫn đọc tiếp (theoDoi)
          const pick = await detector.detect(video, regionOf(video, boxRef.current));
          const now = Date.now();
          if (pick && !stopped && !pausedRef.current) {
            if (giu) theoDoi(pick, now);
            else if (pick.chon.text !== lastText || now - lastAt > 2500) batDau(pick, now);
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };

    // Gắn camera chung vào khung; hệ điều hành ngắt camera (track "ended", VD chuyển app lâu) thì gắn lại luồng mới.
    const attach = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no-camera");
        const stream = await acquireCamera();
        if (stopped) return;
        const video = videoRef.current;
        if (!video) return;
        const track = stream.getVideoTracks()[0] || null;
        trackRef.current = track;
        if (video.srcObject !== stream) video.srcObject = stream;
        await video.play().catch(() => {});
        if (stopped) return;
        setSize({ w: video.videoWidth || 1280, h: video.videoHeight || 720 });
        setState("running");
        if (track) {
          track.addEventListener("ended", onEnded, { once: true });
          focusContinuous(track);
          const c = cameraControls(track);
          setControls(c);
          setTorchOn(false);
          const z = c.zoom;
          if (z) {
            const want = readZoom();
            const ok = await setZoom(track, want ? Math.min(z.max, z.base * 2) : z.base);
            if (!stopped) setZoomOn(want && ok);
          }
        }
        if (!looping) {
          looping = true;
          raf = requestAnimationFrame(loop);
        }
      } catch (e) {
        if (stopped) return;
        setState("error");
        const name = e instanceof DOMException ? e.name : "";
        if (name === "NotAllowedError") {
          setError(
            IOS
              ? "Chưa cho phép dùng camera. Vào Cài đặt của iPhone → Safari → Camera → Cho phép (hoặc bấm aA cạnh địa chỉ → Cài đặt trang web → Camera), rồi bấm Thử lại."
              : "Chưa cho phép dùng camera. Bấm biểu tượng cài đặt cạnh địa chỉ trang → Quyền → Camera → Cho phép — trang tự mở lại camera; hoặc bấm Thử lại."
          );
          // Trình duyệt hỗ trợ (Chrome Android...) thì tự mở lại camera ngay khi người dùng bật quyền trong Cài đặt trang,
          // không cần bấm Thử lại hay tải lại trang.
          void (async () => {
            if (!navigator.permissions?.query) return;
            try {
              const s = await navigator.permissions.query({ name: "camera" as PermissionName });
              if (stopped) return;
              permStatus = s;
              s.onchange = () => {
                if (stopped || s.state !== "granted") return;
                s.onchange = null;
                permStatus = null;
                setState("starting");
                void attach();
              };
            } catch {}
          })();
        } else {
          setError(
            e instanceof Error && e.message === "no-camera"
              ? "Trình duyệt không hỗ trợ camera. Hãy mở bằng Chrome (Android) hoặc Safari (iPhone)."
              : "Không mở được camera. Hãy đóng các ứng dụng đang dùng camera rồi thử lại."
          );
        }
      }
    };
    attachRef.current = () => {
      setState("starting");
      void attach();
    };
    const onEnded = () => {
      if (stopped) return;
      setState("starting");
      void attach();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && trackRef.current?.readyState === "ended") onEnded();
    };

    void attach();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(khoanhTimer);
      document.removeEventListener("visibilitychange", onVisible);
      trackRef.current?.removeEventListener("ended", onEnded);
      trackRef.current = null;
      if (permStatus) permStatus.onchange = null;
      // Không đóng camera — chỉ tạm tắt để màn quét sau có hình ngay, không hỏi quyền lại.
      releaseCamera();
    };
  }, [multi]);

  async function toggleTorch() {
    const t = trackRef.current;
    if (!t) return;
    if (await setTorch(t, !torchOn)) setTorchOn(!torchOn);
  }
  async function toggleZoom() {
    const t = trackRef.current;
    const z = controls?.zoom;
    if (!t || !z) return;
    const next = !zoomOn;
    if (await setZoom(t, next ? Math.min(z.max, z.base * 2) : z.base)) {
      setZoomOn(next);
      saveZoom(next);
    }
  }

  // Màn quét truyền "absolute inset-0" để camera phủ kín khung. KHÔNG gắn thêm "relative": trong CSS đã build .relative
  // đứng sau .absolute nên thắng → khung thành relative, cao 0 (con đều absolute) → camera vẫn chạy, vẫn đọc được QR nhưng
  // màn hình đen (điện thoại thật 26/10/2026). Chỉ tự thêm "relative" khi bên gọi không đặt vị trí.
  const position = /\b(absolute|fixed|sticky)\b/.test(className) ? "" : "relative";
  const roundBtn = (on: boolean) =>
    `flex h-12 w-12 items-center justify-center rounded-full ring-1 active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/70 ${
      on ? "bg-white text-[#111a15] ring-white" : "bg-black/45 text-white ring-white/30"
    }`;
  return (
    <div className={`${position} overflow-hidden bg-black ${className}`}>
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        onLoadedMetadata={(e) => setSize({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })}
        className="absolute inset-0 h-full w-full object-cover"
      />
      {state === "running" && multi && size && (
        // Cùng hệ toạ độ với video (viewBox = kích thước video, slice = object-cover) — khung nằm đúng trên từng mã.
        <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="xMidYMid slice">
          {boxes
            .filter((b) => b.pts.length >= 4)
            .map((b, i) => {
              const color = MARK_COLOR[markOf ? markOf(b.text) : "ok"];
              return (
                <polygon
                  key={`${b.text}-${i}`}
                  points={b.pts.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill={color}
                  fillOpacity={0.22}
                  stroke={color}
                  strokeWidth={3.5}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
        </svg>
      )}
      {state === "running" && !multi && khoanh && size && (
        <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="xMidYMid slice">
          {khac.map((h) => {
            const d = `M${noiRa(h.pts, 1.08)
              .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join("L")}Z`;
            return (
              <g key={h.text} className="kho-ma-khac" fill="none" strokeLinejoin="round">
                <path d={d} stroke="rgba(0,0,0,0.3)" strokeWidth={5} vectorEffect="non-scaling-stroke" />
                <path d={d} stroke="rgba(255,255,255,0.7)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
          <g key={khoanh.key} className="kho-khoanh" fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* tô xanh mờ phủ lên mã đang chọn (vẫn thấy mã bên dưới) */}
            <polygon points={noiRa(khoanh.pts, 1.05).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} fill="#34D399" fillOpacity={0.4} />
            {gocKhoanh(khoanh.pts).map((d) => (
              <g key={d}>
                <path d={d} stroke="rgba(0,0,0,0.35)" strokeWidth={9} vectorEffect="non-scaling-stroke" />
                <path d={d} stroke="#34D399" strokeWidth={5} vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </g>
          <style>{`.kho-khoanh{transform-box:fill-box;transform-origin:center;animation:khoKhoanh .18s ease-out}@keyframes khoKhoanh{from{transform:scale(1.35);opacity:.3}to{transform:scale(1);opacity:1}}@media (prefers-reduced-motion:reduce){.kho-khoanh{animation:none}}`}</style>
        </svg>
      )}
      {state === "running" && !multi && khoanh && nhieuMa && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4">
          <span className="rounded-full bg-black/60 px-4 py-2 text-center text-[14px] text-white">Có nhiều mã, đưa mã cần tra vào giữa khung</span>
        </div>
      )}
      {state === "running" && !multi && (
        // Lúc khoanh chỉ ẩn khung ngắm (vẫn đo được vị trí để đọc vùng khung ngắm và chọn mã gần giữa).
        <div className={`pointer-events-none absolute inset-0 flex items-center justify-center ${khoanh ? "opacity-0" : ""}`}>
          <div ref={boxRef} className="relative w-[62%] max-w-[260px] aspect-square rounded-3xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
            {[
              "left-0 top-0 border-l-4 border-t-4 rounded-tl-3xl",
              "right-0 top-0 border-r-4 border-t-4 rounded-tr-3xl",
              "left-0 bottom-0 border-l-4 border-b-4 rounded-bl-3xl",
              "right-0 bottom-0 border-r-4 border-b-4 rounded-br-3xl",
            ].map((c) => (
              <span key={c} className={`absolute h-9 w-9 border-white ${c}`} />
            ))}
            {!paused && <span className="kho-scan-line absolute left-4 right-4 h-0.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />}
          </div>
          <style>{`@keyframes khoScanLine{0%{top:12%}50%{top:86%}100%{top:12%}}.kho-scan-line{animation:khoScanLine 2.2s ease-in-out infinite}@media (prefers-reduced-motion:reduce){.kho-scan-line{animation:none;top:50%}}`}</style>
        </div>
      )}
      {state === "running" && (controls?.torch || controls?.zoom) && (
        <div className="absolute right-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-3">
          {controls.torch && (
            <button type="button" onClick={toggleTorch} aria-pressed={torchOn} aria-label={torchOn ? "Tắt đèn pin" : "Bật đèn pin"} className={roundBtn(torchOn)}>
              {torchOn ? <IconBoltFilled size={22} /> : <IconBolt size={22} />}
            </button>
          )}
          {controls.zoom && (
            <button type="button" onClick={toggleZoom} aria-pressed={zoomOn} aria-label={zoomOn ? "Về cỡ thường" : "Phóng to 2 lần"} className={roundBtn(zoomOn)}>
              <span className="text-[16px] font-bold leading-none">2×</span>
            </button>
          )}
        </div>
      )}
      {state === "starting" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80 text-sm">
          <IconLoader2 size={28} className="animate-spin" />
          Đang mở camera...
        </div>
      )}
      {state === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center text-white">
          <IconCameraOff size={34} className="text-rose-300" />
          <p className="text-sm leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={() => attachRef.current()}
            className="mt-1 min-h-10 rounded-full bg-white/15 px-5 text-sm font-semibold active:bg-white/25 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40"
          >
            Thử lại
          </button>
        </div>
      )}
    </div>
  );
}
