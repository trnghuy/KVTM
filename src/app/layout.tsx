import type { Metadata, Viewport } from "next";
import KhoRiengLock from "@/components/KhoRiengLock";
import "./globals.css";

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#006838", viewportFit: "cover" };
export const metadata: Metadata = { title: "Kho vật tư – TBS Group", icons: { icon: "/icon-kho-192.png" } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-canvas font-sans text-ink">
        <KhoRiengLock />
        {children}
      </body>
    </html>
  );
}
