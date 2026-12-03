/**
 * Service Worker RIÊNG của app "Kho vật tư" trên điện thoại — phạm vi /kho (đăng ký trong KhoMobileNotify.tsx).
 *
 * Tách khỏi /sw.js chung (phạm vi "/") để Android gắn thông báo đẩy cho app đã cài "Kho vật tư" (tên + icon kho) — service
 * worker nhận thông báo phải nằm TRONG phạm vi app (manifest-kho.json scope /kho), cùng cách sw-kaizen.js.
 *
 * Chỉ nhận + mở thông báo — không cache, không chặn tải trang.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Chrome chỉ cho "Cài đặt ứng dụng" khi trang có service worker xử lý fetch. Không gọi respondWith → không can thiệp,
// trình duyệt tự tải như bình thường (thân hàm không được để trống: Chrome bỏ qua hàm rỗng).
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
});

// Payload JSON { title, body, url, tag } — xem khoNotify trong _worker.js.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Kho vật tư", {
      body: data.body || "",
      icon: "/icon-kho-192.png",
      tag: data.tag || undefined,
      renotify: !!data.tag,
      data: { url: typeof data.url === "string" ? data.url : "/kho" },
    })
  );
});

// Bấm thông báo: trang đích (app kho /kho, hoặc web kho /kho-vat-tu, /work/kho-vat-tu khi bật trên máy tính — 30/10/2026)
// đang mở → chuyển tới đúng mục; chưa mở → mở mới. Chỉ mở link của kho.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || "/kho";
  const ok = raw.startsWith("/kho") || raw.startsWith("/work/kho-vat-tu") || raw.startsWith("/chung-tu");
  const target = new URL(ok ? raw : "/kho", self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (new URL(client.url).pathname.replace(/\/$/, "") === target.pathname.replace(/\/$/, "") && "navigate" in client) {
          // Trang không do service worker này điều khiển (VD /work/kho-vat-tu) thì không chuyển được → mở tab mới.
          return client
            .navigate(target.href)
            .then((c) => (c || client).focus())
            .catch(() => self.clients.openWindow(target.href));
        }
      }
      return self.clients.openWindow(target.href);
    })
  );
});
