import type { Metadata, Viewport } from "next";

// Manifest RIÊNG cho trang Kho vật tư trên điện thoại (cùng cách /5s): "Thêm vào Màn hình chính" tại /kho tạo icon
// "Kho vật tư" mở THẲNG /kho (scope /kho), không bị đưa về /work rồi đá sang trang đăng nhập chung.
// 4/11/2026: iPhone hiện icon chữ "K" thay cho icon KHO VẬT TƯ — icon manifest khai "any maskable" (iPhone bỏ qua) + layout gốc
// gắn cứng thêm apple-touch-icon /icon.png. Nay manifest tách "any" / "maskable", trang chỉ còn 1 apple-touch-icon (?v=2: máy
// tải lại icon mới).
export const metadata: Metadata = {
  title: "Kho vật tư",
  description: "Quét tem SAP: tra cứu, nhập kho, xuất kho, kiểm kê — TBS GROUP",
  manifest: "/manifest-kho.json",
  icons: {
    icon: [{ url: "/icon-kho-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/apple-touch-icon-kho.png?v=2", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Kho vật tư",
  },
};

// viewportFit "cover" + thanh trạng thái trong suốt: các thanh tiêu đề trong KhoMobileApp tự chừa safe-area-inset-top.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#006838",
};

export default function KhoMobileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
