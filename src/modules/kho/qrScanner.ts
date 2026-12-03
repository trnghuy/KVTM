// Quét QR tem kho bằng camera điện thoại (trang /kho).
// - Có BarcodeDetector gốc hỗ trợ qr_code (Chrome Android): dùng luôn, nhanh và nhẹ.
// - Không có (iPhone/Safari, Firefox): zxing-wasm (zxing-cpp biên dịch WebAssembly) — cùng bộ đã dùng ổn trên iPhone
//   ở trang quét MMTB (tbsMayMoc, 23/10/2026). File .wasm TỰ HOST ở public/kho/zxing_reader.wasm (chép từ
//   node_modules/zxing-wasm/dist/reader/), gói ghim đúng phiên bản trong package.json: nâng phiên bản thì chép lại file.
// 28/10/2026 (kho báo mở camera chậm, hỏi quyền mỗi lần vào màn quét, bắt mã chưa nhạy):
// - 1 camera dùng chung cả phiên mở app (acquireCamera / releaseCamera) — máy chỉ hỏi quyền ở lần quét đầu, vào màn quét
//   sau có hình ngay.
// - Android mở camera ngay, không chờ dò định dạng BarcodeDetector; iPhone đã từng cho phép thì mở thẳng camera nhiều ống
//   kính (1 lần mở thay vì 2); bộ đọc mã chuẩn bị sẵn khi vừa mở app (warmUpScanner).
// - Tra cứu 1 tem: đọc vùng khung ngắm ở độ phân giải đầy đủ, xen kẽ với cả khung hình (giống MMTB) — trước đây thu nhỏ cả
//   khung còn 1280 điểm, QR 17 mm cầm cách 15–20 cm chỉ còn 2,6–3,5 điểm ảnh mỗi ô.
// - Đèn pin, phóng to, lấy nét liên tục khi máy hỗ trợ (cameraControls).
// 26/11/2026 (vài máy Android mở camera hình mờ, Zalo vẫn quét được):
// - Android nhiều camera sau: Chrome có máy mở nhầm ống góc rộng / macro / đo chiều sâu (không lấy nét được) → tự chọn
//   camera chính ("camera2 0", hoặc ống có lấy nét liên tục + đèn flash), nhớ lựa chọn trên máy.
// - Độ nét: xin 1920×1080, máy trả thấp hơn 1280 thì xin lại mức cao nhất máy có.
// - Máy không lấy nét liên tục được thì cứ 2,5 giây bấm lấy nét 1 lần (giữa khung) khi đang quét.
// - Bộ đọc mã có sẵn của Chrome không bắt được mã quá 1,5 giây thì xen kẽ đọc bằng zxing (như iPhone).

const ZXING_WASM_URL = "/kho/zxing_reader.wasm";
const HI_RES = { width: { ideal: 1920 }, height: { ideal: 1080 } };
const ANDROID = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

type NativeDetector = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
type NativeDetectorCtor = {
  new (opts: { formats: string[] }): NativeDetector;
  getSupportedFormats?: () => Promise<string[]>;
};

function nativeCtor(): NativeDetectorCtor | undefined {
  return (window as unknown as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector;
}

let nativeQrPromise: Promise<boolean> | null = null;
function hasNativeQr(): Promise<boolean> {
  if (!nativeQrPromise) {
    const BD = nativeCtor();
    nativeQrPromise = !BD
      ? Promise.resolve(false)
      : (BD.getSupportedFormats ? BD.getSupportedFormats() : Promise.resolve(["qr_code"]))
          .then((f) => f.includes("qr_code"))
          .catch(() => false);
  }
  return nativeQrPromise;
}

type WasmReader = typeof import("zxing-wasm/reader");
let wasmPromise: Promise<WasmReader | null> | null = null;
function loadWasm(): Promise<WasmReader | null> {
  if (!wasmPromise) {
    wasmPromise = import("zxing-wasm/reader")
      .then(async (m) => {
        await m.prepareZXingModule({
          overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? ZXING_WASM_URL : prefix + path) },
          fireImmediately: true,
        });
        return m;
      })
      .catch(() => null);
  }
  return wasmPromise;
}

// Gọi khi vừa mở app (trước khi bấm quét): Android hỏi sẵn định dạng BarcodeDetector, máy không có thì tải sẵn zxing-wasm —
// vào màn quét là đọc được mã ngay.
export function warmUpScanner() {
  if (typeof window === "undefined") return;
  void hasNativeQr().then((ok) => (ok ? null : loadWasm()));
}

// iPhone có camera "ba ống kính"/"kép" (thiết bị ảo tự chuyển sang ống macro khi đưa gần) — chọn camera đó để quét tem
// nhỏ 2 cm ở gần vẫn nét. Nhớ lựa chọn trên máy; mọi lỗi đều lùi về camera sau mặc định.
const CAMERA_KEY = "kho-scan-camera";
const MULTI_LENS = [/triple|ba ong/, /dual wide|kep goc rong/, /dual|kep/];
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
function pickMultiLens(devices: MediaDeviceInfo[]): MediaDeviceInfo | undefined {
  const back = devices.filter((d) => d.kind === "videoinput" && d.label && !/front|truoc/.test(plain(d.label)));
  return MULTI_LENS.map((re) => back.find((d) => re.test(plain(d.label)))).find(Boolean);
}
function saveCamera(id: string | null) {
  try {
    if (id) localStorage.setItem(CAMERA_KEY, id);
    else localStorage.removeItem(CAMERA_KEY);
  } catch {}
}

const gum = (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ video, audio: false });
const stopAll = (s: MediaStream) => s.getTracks().forEach((t) => t.stop());

// Android: nhãn camera dạng "camera2 0, facing back" — số 0 hầu như luôn là camera chính. Không có nhãn đó thì mở thử từng
// camera sau, chấm điểm theo khả năng (lấy nét liên tục, đèn flash = ống chính, độ phân giải), chọn ống điểm cao nhất.
const isBack = (d: MediaDeviceInfo) => d.kind === "videoinput" && !!d.label && !/front|truoc/.test(plain(d.label));
const MAIN_ANDROID = /camera2? 0\b/;
function score(track: MediaStreamTrack | undefined): number {
  if (!track) return -1;
  try {
    const caps = (track.getCapabilities?.() || {}) as CamCaps & { width?: { max?: number } };
    return (caps.focusMode?.includes("continuous") ? 4 : 0) + (caps.torch ? 2 : 0) + ((caps.width?.max || 0) >= 1920 ? 1 : 0);
  } catch {
    return 0;
  }
}
async function pickAndroid(stream: MediaStream): Promise<MediaStream> {
  const back = (await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[])).filter(isBack);
  const current = stream.getVideoTracks()[0]?.getSettings().deviceId;
  if (back.length <= 1) return stream;
  const main = back.find((d) => MAIN_ANDROID.test(plain(d.label)));
  if (main) {
    if (main.deviceId === current) {
      saveCamera(main.deviceId);
      return stream;
    }
    stopAll(stream);
    try {
      const s = await gum({ deviceId: { exact: main.deviceId }, ...HI_RES });
      saveCamera(main.deviceId);
      return s;
    } catch {
      return gum({ facingMode: "environment", ...HI_RES });
    }
  }
  let best = { id: current || "", diem: score(stream.getVideoTracks()[0]) };
  stopAll(stream);
  for (const d of back) {
    if (d.deviceId === current) continue;
    try {
      const s = await gum({ deviceId: { exact: d.deviceId }, ...HI_RES });
      const diem = score(s.getVideoTracks()[0]);
      stopAll(s);
      if (diem > best.diem) best = { id: d.deviceId, diem };
    } catch {}
  }
  try {
    const s = await gum(best.id ? { deviceId: { exact: best.id }, ...HI_RES } : { facingMode: "environment", ...HI_RES });
    if (best.id) saveCamera(best.id);
    return s;
  } catch {
    return gum({ facingMode: "environment", ...HI_RES });
  }
}

// Máy trả hình thấp hơn 1280 điểm (có máy bỏ qua "ideal") → xin lại mức cao nhất máy có, tối đa 1920.
async function ensureSharp(stream: MediaStream): Promise<MediaStream> {
  const t = stream.getVideoTracks()[0];
  try {
    const set = t?.getSettings() || {};
    if (!t || Math.max(set.width || 0, set.height || 0) >= 1280) return stream;
    const caps = (t.getCapabilities?.() || {}) as { width?: { max?: number }; height?: { max?: number } };
    const w = Math.min(1920, caps.width?.max || 0);
    const h = Math.min(1080, caps.height?.max || 0);
    if (w > (set.width || 0)) await t.applyConstraints({ width: { ideal: w }, ...(h ? { height: { ideal: h } } : {}) }).catch(() => {});
  } catch {}
  return stream;
}

async function openCamera(): Promise<MediaStream> {
  return ensureSharp(await openCameraRaw());
}

async function openCameraRaw(): Promise<MediaStream> {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(CAMERA_KEY);
  } catch {}
  if (saved) {
    try {
      return await gum({ deviceId: { exact: saved }, ...HI_RES });
    } catch {
      saveCamera(null);
    }
  }
  // Android: mở ngay, không đợi getSupportedFormats (lần đầu có máy mất 1–2 giây); máy nhiều camera sau thì chọn ống chính.
  if (ANDROID || nativeCtor()) {
    const s = await gum({ facingMode: "environment", ...HI_RES });
    if (!ANDROID) return s;
    try {
      return await pickAndroid(s);
    } catch {
      return liveTrack(s) ? s : gum({ facingMode: "environment", ...HI_RES });
    }
  }
  // Đã từng cho phép camera thì đọc được tên thiết bị ngay — mở thẳng camera nhiều ống kính.
  const direct = pickMultiLens(await navigator.mediaDevices.enumerateDevices().catch(() => []));
  if (direct) {
    try {
      const s = await gum({ deviceId: { exact: direct.deviceId }, ...HI_RES });
      saveCamera(direct.deviceId);
      return s;
    } catch {}
  }
  // Lần đầu: phải mở camera mặc định 1 lần (máy hỏi quyền) mới đọc được tên thiết bị, rồi mới đổi sang camera nhiều ống kính.
  const stream = await gum({ facingMode: "environment", ...HI_RES });
  try {
    const pick = pickMultiLens(await navigator.mediaDevices.enumerateDevices());
    const current = stream.getVideoTracks()[0]?.getSettings().deviceId;
    if (!pick || pick.deviceId === current) return stream;
    stream.getTracks().forEach((t) => t.stop());
    try {
      const multi = await gum({ deviceId: { exact: pick.deviceId }, ...HI_RES });
      saveCamera(pick.deviceId);
      return multi;
    } catch {
      return gum({ facingMode: "environment", ...HI_RES });
    }
  } catch {
    return stream;
  }
}

// Camera dùng chung cả phiên mở app: getUserMedia chỉ ở lần quét đầu (hoặc khi hệ điều hành đã ngắt camera — track
// "ended"). Rời màn quét chỉ tắt track (enabled = false, tắt đèn pin), không đóng; đóng app thì trình duyệt tự tắt.
let shared: MediaStream | null = null;
let opening: Promise<MediaStream> | null = null;
const liveTrack = (s: MediaStream | null) => s?.getVideoTracks().find((t) => t.readyState === "live") || null;

export async function acquireCamera(): Promise<MediaStream> {
  let s = liveTrack(shared) ? shared : null;
  if (!s) {
    if (!opening) {
      opening = openCamera()
        .then((st) => (shared = st))
        .finally(() => {
          opening = null;
        });
    }
    s = await opening;
  }
  s.getVideoTracks().forEach((t) => (t.enabled = true));
  return s;
}

export function releaseCamera() {
  const t = liveTrack(shared);
  if (!t) return;
  if (t.getSettings && (t.getSettings() as CamSettings).torch) void setTorch(t, false);
  t.enabled = false;
}

// Đèn pin / phóng to / lấy nét: chỉ có khi máy + trình duyệt hỗ trợ (Chrome Android đa số máy, iPhone iOS 17–18 trở lên).
type CamCaps = MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number }; focusMode?: string[] };
type CamSettings = MediaTrackSettings & { torch?: boolean; zoom?: number };
export type CameraControls = { torch: boolean; zoom: { base: number; max: number } | null };
const zoomBase = new WeakMap<MediaStreamTrack, number>();

export function cameraControls(track: MediaStreamTrack): CameraControls {
  let caps: CamCaps = {};
  try {
    caps = (track.getCapabilities?.() || {}) as CamCaps;
  } catch {}
  const set = (track.getSettings?.() || {}) as CamSettings;
  if (caps.zoom && !zoomBase.has(track)) zoomBase.set(track, set.zoom || caps.zoom.min || 1);
  const base = zoomBase.get(track) || 1;
  return { torch: caps.torch === true, zoom: caps.zoom && caps.zoom.max > base * 1.2 ? { base, max: caps.zoom.max } : null };
}

const advanced = (track: MediaStreamTrack, c: Record<string, unknown>) =>
  track.applyConstraints({ advanced: [c as MediaTrackConstraintSet] }).then(
    () => true,
    () => false
  );
export const setTorch = (track: MediaStreamTrack, on: boolean) => advanced(track, { torch: on });
export const setZoom = (track: MediaStreamTrack, zoom: number) => advanced(track, { zoom });
// Lấy nét liên tục; máy không có thì lấy nét 1 lần ở giữa khung, lặp mỗi 2,5 giây khi đang quét (track bật, còn sống).
const refocusing = new WeakSet<MediaStreamTrack>();
export function focusContinuous(track: MediaStreamTrack) {
  try {
    const caps = (track.getCapabilities?.() || {}) as CamCaps;
    const center = { pointsOfInterest: [{ x: 0.5, y: 0.5 }] };
    if (caps.focusMode?.includes("continuous")) {
      void advanced(track, { focusMode: "continuous", ...center }).then((ok) => ok || advanced(track, { focusMode: "continuous" }));
      return;
    }
    if (!caps.focusMode?.includes("single-shot") || refocusing.has(track)) return;
    refocusing.add(track);
    const shot = () => {
      if (track.readyState !== "live") return refocusing.delete(track);
      if (track.enabled) void advanced(track, { focusMode: "single-shot" });
      window.setTimeout(shot, 2500);
    };
    shot();
  } catch {}
}

// 1 mã QR đọc được: nội dung + 4 góc theo điểm ảnh của video (để đóng khung lên đúng mã trên màn hình).
export type QrHit = { text: string; pts: { x: number; y: number }[] };
// Vùng khung ngắm trên khung hình camera (điểm ảnh của video).
export type ScanRegion = { x: number; y: number; w: number; h: number };
// Kết quả 1 lượt đọc của Tra cứu: chon = mã gần giữa khung ngắm nhất, tatCa = mọi mã đọc được trong lượt; caKhung = lượt
// này đọc cả khung hình (lượt đọc vùng khung ngắm chỉ thấy mã nằm trong khung ngắm); cach = khoảng cách từ tâm mã tới giữa
// khung ngắm (điểm ảnh video).
export type QrPick = { chon: QrHit; tatCa: QrHit[]; caKhung: boolean; cach: (h: QrHit) => number };
// detect: Tra cứu, mã kèm 4 góc để khoanh — region: đọc vùng khung ngắm ở độ phân giải đầy đủ, xen kẽ cả khung hình;
// nhiều mã trong khung (tem dán liền nhau trên cuộn) thì chọn mã gần giữa khung ngắm nhất. detectAll: mọi mã trong khung hình
// (quét nhiều tem 1 lần) — null = khung này chưa tới lượt giải.
export type QrDetector = {
  detect(video: HTMLVideoElement, region?: ScanRegion | null): Promise<QrPick | null>;
  detectAll(video: HTMLVideoElement): Promise<QrHit[] | null>;
};

type NativeHit = { rawValue: string; cornerPoints?: { x: number; y: number }[] };

// Giải mã 1 khung hình; gọi dày (mỗi requestAnimationFrame) — tự giãn nhịp bên trong.
export function createQrDetector(): QrDetector {
  const nativeReady = hasNativeQr();
  const wasmReady = nativeReady.then((ok) => (ok ? null : loadWasm()));
  let native: NativeDetector | null | undefined;
  let wasm: WasmReader | null | undefined;
  void nativeReady.then((ok) => {
    const BD = nativeCtor();
    native = ok && BD ? new BD({ formats: ["qr_code"] }) : null;
  });
  void wasmReady.then((m) => (wasm = m));

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const MIN_INTERVAL_MS = 90;
  let last = 0;
  let busy = false;
  let turn = 0;

  // Vẽ 1 vùng khung hình vào canvas dùng lại (scale < 1 = thu nhỏ cho nhanh).
  function draw(video: HTMLVideoElement, r: ScanRegion, scale: number) {
    const w = Math.max(1, Math.round(r.w * scale));
    const h = Math.max(1, Math.round(r.h * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx!.drawImage(video, r.x, r.y, r.w, r.h, 0, 0, w, h);
    return { w, h };
  }

  // many: quét nhiều tem — cả khung hình ở độ phân giải camera (tem 2 cm ở xa vẫn đọc được), tối đa 40 mã mỗi khung.
  // region: lượt chẵn đọc vùng khung ngắm đủ phân giải, lượt lẻ cả khung hình.
  let caKhung = false;
  // Bộ đọc có sẵn của Chrome không thấy mã quá 1,5 giây (có máy Android bộ này đọc kém) → cứ 3 lượt có 1 lượt đọc bằng zxing.
  let lastHit = performance.now();
  let backupLoading = false;
  let lan = 0;
  async function run(video: HTMLVideoElement, many: boolean, region: ScanRegion | null): Promise<QrHit[] | null> {
    const now = performance.now();
    if (busy || now - last < MIN_INTERVAL_MS || !video.videoWidth) return null;
    last = now;
    busy = true;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const useRegion = !many && !!region && turn++ % 2 === 0;
    const r = useRegion && region ? region : { x: 0, y: 0, w: vw, h: vh };
    caKhung = !useRegion;
    const stale = !!native && now - lastHit > 1500;
    if (stale && !backupLoading) {
      backupLoading = true;
      void loadWasm().then((m) => (wasm = m));
    }
    const useBackup = stale && !!wasm && lan++ % 3 === 2;
    try {
      const hits = await decode(video, many, useRegion, r, useBackup);
      if (hits && hits.length) lastHit = performance.now();
      return hits;
    } catch {
      return null;
    } finally {
      busy = false;
    }
  }
  async function decode(video: HTMLVideoElement, many: boolean, useRegion: boolean, r: ScanRegion, useBackup: boolean): Promise<QrHit[] | null> {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (native && !useBackup) {
      if (!useRegion) {
        const hits = (await native.detect(video)) as NativeHit[];
        return hits.filter((x) => x.rawValue).map((x) => ({ text: x.rawValue, pts: x.cornerPoints || [] }));
      }
      if (!ctx) return null;
      draw(video, r, 1);
      const hits = (await native.detect(canvas)) as NativeHit[];
      return hits.filter((x) => x.rawValue).map((x) => ({ text: x.rawValue, pts: (x.cornerPoints || []).map((p) => ({ x: p.x + r.x, y: p.y + r.y })) }));
    }
    if (!wasm || !ctx) return null;
    const scale = useRegion ? 1 : Math.min(1, (many ? 1920 : 1280) / Math.max(vw, vh));
    const { w, h } = draw(video, r, scale);
    const results = await wasm.readBarcodes(ctx.getImageData(0, 0, w, h), {
      formats: ["QRCode"],
      tryHarder: true,
      maxNumberOfSymbols: many ? 40 : 4,
    } as unknown as NonNullable<Parameters<WasmReader["readBarcodes"]>[1]>);
    return results
      .filter((x) => x.isValid && x.text)
      .map((x) => {
        const p = x.position;
        return { text: x.text, pts: [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft].map((q) => ({ x: q.x / scale + r.x, y: q.y / scale + r.y })) };
      });
  }

  return {
    async detect(video, region) {
      const hits = await run(video, false, region || null);
      if (!hits || !hits.length) return null;
      const cx = region ? region.x + region.w / 2 : video.videoWidth / 2;
      const cy = region ? region.y + region.h / 2 : video.videoHeight / 2;
      const xa = (h: QrHit) =>
        h.pts.length ? Math.hypot(h.pts.reduce((n, p) => n + p.x, 0) / h.pts.length - cx, h.pts.reduce((n, p) => n + p.y, 0) / h.pts.length - cy) : Infinity;
      return { chon: hits.reduce((a, b) => (xa(b) < xa(a) ? b : a)), tatCa: hits, caKhung, cach: xa };
    },
    detectAll: (video) => run(video, true, null),
  };
}
