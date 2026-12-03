"use client";

import KhoMobileApp from "@/modules/kho/KhoMobileApp";

// Trang Kho vật tư trên điện thoại — link/QR cố định /kho (QR ở trang web /work/kho-vat-tu); QR trên từng tem
// (/t/<mã>) cũng mở trang này (?t=<mã>).
export default function KhoMobilePage() {
  return <KhoMobileApp />;
}
