"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  CHUNG_TU_URL, DUYET_XUAT_URL, KHO_RIENG_URL, chungTuChoPhep, duyetXuatChoPhep, isChungTuRieng, isDuyetXuatRieng, isKhoRieng, khoRiengChoPhep,
} from "@/modules/kho/khoRiengLock";

// Máy đăng nhập qua link riêng (/kho-vat-tu, /chung-tu, /duyet-xuat) mở trang khác thì quay về link đó, tới khi bấm Đăng xuất.
export default function KhoRiengLock() {
  const path = usePathname();
  useEffect(() => {
    const kho = isKhoRieng(), ct = isChungTuRieng(), dx = isDuyetXuatRieng();
    const p = window.location.pathname;
    if (!kho && !ct && !dx) return;
    if ((kho && khoRiengChoPhep(p)) || (ct && chungTuChoPhep(p)) || (dx && duyetXuatChoPhep(p))) return;
    window.location.replace(kho ? KHO_RIENG_URL : ct ? CHUNG_TU_URL : DUYET_XUAT_URL);
  }, [path]);
  return null;
}
