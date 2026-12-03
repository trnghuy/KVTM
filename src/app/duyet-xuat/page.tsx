import type { Metadata } from "next";
import DuyetXuatRieng from "@/modules/kho/DuyetXuatRieng";

// Link riêng cho người duyệt yêu cầu xuất (4/11/2026) — đăng nhập qua đây chỉ vào được mục Duyệt yêu cầu xuất, xem DuyetXuatRieng.tsx.
export const metadata: Metadata = { title: "Duyệt yêu cầu xuất – TBS Kiên Giang" };

export default function DuyetXuatPage() {
  return <DuyetXuatRieng />;
}
