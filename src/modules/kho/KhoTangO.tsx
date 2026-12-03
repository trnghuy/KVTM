"use client";

import { useState } from "react";
import { IconPlus } from "@tabler/icons-react";
import { ViTri, ghepViTri } from "./khoApi";

// Hàng nút chọn số (28/10/2026): tầng / ô khi cất kệ, chuyển vị trí, kiểm kê, tạo tem; số tầng / số ô khi khai kệ.
// Hiện từ 1 tới `max` + nút "+" thêm số kế tiếp (chọn luôn số đó). Không bắt buộc: bấm lại số đang chọn để bỏ chọn.
// size lg = điện thoại (nút 44px), md = web.
export function SoChips({
  label,
  max,
  value,
  onChange,
  color,
  size = "lg",
}: {
  label: string;
  max: number;
  value: number | null;
  onChange: (v: number | null) => void;
  color: string;
  size?: "lg" | "md";
}) {
  // Số đã thêm bằng nút "+" vẫn hiện tiếp dù bỏ chọn.
  const [them, setThem] = useState(0);
  const n = Math.max(max + them, value || 0);
  const box = size === "lg" ? "h-11 min-w-11 rounded-xl text-[17px]" : "h-9 min-w-9 rounded-lg text-[15px]";
  const ring = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-black/15";
  return (
    <div role="group" aria-label={label}>
      <div className={`mb-1.5 font-semibold text-[#3E4943] ${size === "lg" ? "text-[14px]" : "text-[13px]"}`}>{label}</div>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: n }, (_, i) => i + 1).map((s) => {
          const on = value === s;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              aria-label={`${label} ${s}`}
              onClick={() => onChange(on ? null : s)}
              className={`${box} ${ring} px-2 font-bold tabular-nums ${on ? "text-white" : "border border-[#D6DEDA] bg-white text-[#1A2420] active:bg-[#F1F4F2]"}`}
              style={on ? { background: color } : undefined}
            >
              {s}
            </button>
          );
        })}
        <button
          type="button"
          aria-label={`Thêm ${label.toLowerCase()} ${n + 1}`}
          title={`Thêm ${label.toLowerCase()} ${n + 1}`}
          onClick={() => {
            setThem(n + 1 - max);
            onChange(n + 1);
          }}
          className={`${box} ${ring} inline-flex items-center justify-center border border-dashed border-[#AEB9B3] bg-transparent px-2 text-[#58635D] active:bg-[#F1F4F2]`}
        >
          <IconPlus size={size === "lg" ? 19 : 16} stroke={2.4} />
        </button>
      </div>
    </div>
  );
}

// Tầng + ô của 1 kệ (hàng nút theo số tầng / ô của kệ) + dòng "Sẽ ghi: K7 T3 Ô1". Đổi kệ thì nên đặt key = ke.id để
// số đã thêm bằng "+" không dính sang kệ khác.
export function TangOPicker({
  ke,
  tang,
  o,
  onChange,
  color,
  size = "lg",
  ketQua,
}: {
  ke: Pick<ViTri, "viTri" | "tangMax" | "oMax">;
  tang: number | null;
  o: number | null;
  onChange: (tang: number | null, o: number | null) => void;
  color: string;
  size?: "lg" | "md";
  ketQua?: string;
}) {
  return (
    <div className="space-y-3">
      <SoChips label="Tầng" max={ke.tangMax} value={tang} onChange={(t) => onChange(t, o)} color={color} size={size} />
      <SoChips label="Ô" max={ke.oMax} value={o} onChange={(v) => onChange(tang, v)} color={color} size={size} />
      <p className={`${size === "lg" ? "text-[14.5px]" : "text-[13.5px]"} text-[#637069]`}>
        Sẽ ghi: <b className="text-[#1A2420]">{ketQua ?? ghepViTri(ke.viTri, tang, o)}</b>
      </p>
    </div>
  );
}
