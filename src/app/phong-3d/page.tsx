import type { Metadata } from "next";
import Phong3DXem from "@/modules/kho/Phong3DXem";

// Link xem Phòng 3D kho vật tư không cần đăng nhập (18/11/2026): /phong-3d?k=<mã>. Chỉ xem sơ đồ kệ, tìm mã SAP, xem hàng trong ô.
export const metadata: Metadata = { title: "Phòng 3D kho vật tư – TBS Kiên Giang" };

export default function Phong3DPage() {
  return <Phong3DXem />;
}
