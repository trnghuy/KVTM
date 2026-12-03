import type { Metadata } from "next";
import ChungTuRieng from "@/modules/kho/ChungTuRieng";

// Link riêng cho bên tải chứng từ NCU (31/10/2026) — đăng nhập qua đây chỉ vào được mục chứng từ nhập kho, xem ChungTuRieng.tsx.
export const metadata: Metadata = { title: "Chứng từ nhập kho – TBS Kiên Giang" };

export default function ChungTuPage() {
  return <ChungTuRieng />;
}
