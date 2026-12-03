"use client";

import { useEffect, useState } from "react";
import { IconClipboardText, IconPrinter } from "@tabler/icons-react";
import KhoInTemView from "./KhoInTemView";
import KhoPhieuNhapView from "./KhoPhieuNhapView";

// Mục In tem (26/11/2026): 2 cách in — chọn vật tư trong danh mục / file Excel (như cũ), hoặc Phiếu in tem: dán các dòng mã SAP từ
// Excel thành phiếu (nguon DAN) rồi in tem dán lên vật tư. Trước nằm chung danh sách Phiếu nhập; Phiếu nhập giờ chỉ còn chứng từ
// tải lên. Nhớ cách đang chọn trên máy (localStorage, lỗi thì bỏ qua).
type Che = "in" | "phieu";
const KEY = "kho.inTemChe";
const CHE: { id: Che; label: string; sub: string; icon: typeof IconPrinter }[] = [
  { id: "in", label: "In tem theo danh mục / file", sub: "Tích vật tư trong danh mục hoặc tải file Excel", icon: IconPrinter },
  { id: "phieu", label: "Phiếu in tem (dán dữ liệu)", sub: "Dán các dòng mã SAP từ Excel thành phiếu để in tem", icon: IconClipboardText },
];

export default function KhoInTemTrang({ onGoDanhMuc, doiNgay }: { onGoDanhMuc: () => void; doiNgay: boolean }) {
  const [che, setChe] = useState<Che>("in");
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc cách in đã nhớ sau khi hydrate (trang xuất tĩnh)
      if (localStorage.getItem(KEY) === "phieu") setChe("phieu");
    } catch {}
  }, []);
  const chon = (c: Che) => {
    setChe(c);
    try {
      localStorage.setItem(KEY, c);
    } catch {}
  };
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Cách in tem" className="grid grid-cols-1 gap-2 sm:inline-grid sm:grid-cols-2">
        {CHE.map((c) => {
          const on = che === c.id;
          const Icon = c.icon;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => chon(c.id)}
              className={`flex min-h-14 items-center gap-3 rounded-xl px-4 py-2.5 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/25 ${
                on ? "bg-[#14233A] text-white shadow-sm" : "bg-white text-[#1B2620] ring-1 ring-black/[0.08] hover:ring-black/20"
              }`}
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${on ? "bg-[#B9DB6E] text-[#14233A]" : "bg-[#EEF3EF] text-[#0B6B3A]"}`}>
                <Icon size={20} stroke={1.8} />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold leading-tight">{c.label}</span>
                <span className={`block text-[12.5px] ${on ? "text-[#C3CDDB]" : "text-[#5B6660]"}`}>{c.sub}</span>
              </span>
            </button>
          );
        })}
      </div>
      {che === "in" ? <KhoInTemView onGoDanhMuc={onGoDanhMuc} /> : <KhoPhieuNhapView nguon="DAN" doiNgay={doiNgay} />}
    </div>
  );
}
