"use client";

// Trang /phong-3d?k=<mã> (18/11/2026): Phòng 3D chỉ xem, không cần đăng nhập. Mã do nhóm quản trị tạo ở nút "Link xem" trong
// Phòng 3D của web kho; đổi / tắt thì link cũ báo lỗi. Không có menu, không vào được mục nào khác của kho.
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

const KhoPhong3D = dynamic(() => import("./KhoPhong3D"), {
  ssr: false,
  loading: () => <div className="flex h-[60vh] items-center justify-center text-[15px] text-[#5B6660]">Đang mở Phòng 3D…</div>,
});

export default function Phong3DXem() {
  const [ma, setMa] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get("k") || "";
    setMa(/^[A-Za-z0-9]{24}$/.test(k) ? k : null);
  }, []);
  return (
    <main className="min-h-screen bg-[#F4F7F5] px-3 py-3 text-[#1B2620] sm:px-5">
      {ma === null && (
        <div className="mx-auto mt-20 max-w-[480px] rounded-2xl border border-[#FCA5A5] bg-white p-6 text-center text-[15px]">
          Link xem Phòng 3D không đúng. Hỏi quản lý kho link mới.
        </div>
      )}
      {ma && <KhoPhong3D xem={ma} />}
    </main>
  );
}
