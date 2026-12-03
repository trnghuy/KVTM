import { Barlow_Condensed } from "next/font/google";

// Chữ hẹp đậm cho MÃ TEM và CON SỐ ở các trang kho — gợi đúng kiểu chữ in trên tem nhiệt (P12SN3AK35, 23-Oct-26).
// Chữ giao diện dùng Be Vietnam Pro (font tiếng Việt, đã nạp chung cho cả site ở globals.css).
export const barlow = Barlow_Condensed({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  display: "swap",
  variable: "--font-kho-code",
});

// Thẻ ngoài cùng của trang kho: khai báo biến phông mã tem + chữ giao diện Be Vietnam Pro.
export const KHO_ROOT = `${barlow.variable} [font-family:'Be_Vietnam_Pro',system-ui,sans-serif]`;
// Mã tem / con số: chữ hẹp, số đều cột.
export const CODE = "[font-family:var(--font-kho-code)] tabular-nums";
