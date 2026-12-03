import type { Metadata } from "next";
import KhoRieng from "@/modules/kho/KhoRieng";

// Link kho riêng cho máy tính phòng khác (28/10/2026) — đăng nhập qua đây chỉ vào được Kho vật tư, xem KhoRieng.tsx.
export const metadata: Metadata = { title: "Kho vật tư – TBS Kiên Giang" };

export default function KhoRiengPage() {
  return <KhoRieng />;
}
