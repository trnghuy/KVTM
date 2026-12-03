"use client";

import { useEffect, useState } from "react";
import KhoModule from "@/modules/kho/KhoModule";
import { canDangNhap } from "@/lib/userProfiles";

export default function KhoVatTuPage() {
  const [tt, setTt] = useState<"cho" | "ok" | "loi">("cho");
  useEffect(() => {
    canDangNhap().then((u) => u && setTt("ok")).catch(() => setTt("loi"));
  }, []);
  if (tt === "loi") return <p className="p-6">Không kết nối được máy chủ. Kiểm tra mạng rồi tải lại trang.</p>;
  return tt === "ok" ? <KhoModule /> : null;
}
