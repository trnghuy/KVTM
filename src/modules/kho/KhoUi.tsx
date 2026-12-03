"use client";

import { useMemo } from "react";
import { TEM_STATUS_LABEL, TemStatus, fmtQty } from "./khoApi";
import { barlow, CODE } from "./khoFonts";
import { CODE_BASE, CODE_BOX_H, KeLabelData, LabelData, codeGlyphs, keLabelSvg, temLabelSvg } from "./temLabel";

// Thành phần dùng chung cho các trang kho (web /work/kho-vat-tu + điện thoại /kho). Hướng giao diện "tem là giao diện"
// (chốt 24/10/2026): con tem giấy là điểm nhấn duy nhất — mọi thứ khác giữ yên, gọn.
//   Nền kho #EDF0EC · Giấy tem #FFFFFF · Mực tem #000000 · Xanh TBS #006838 (nhập, nút chính)
//   Xuất kho #C2410C · Cảnh báo #B45309 · Chữ #1B2620 / phụ #5F6B64 · Kẻ #D5DBD6

export const STATUS_COLOR: Record<TemStatus, string> = {
  CHUA_NHAP: "#B45309",
  TRONG_KHO: "#006838",
  HET: "#5F6B64",
};

export function StatusTag({ status, className = "" }: { status: TemStatus; className?: string }) {
  const color = STATUS_COLOR[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold whitespace-nowrap ${className}`} style={{ color }}>
      <span className="h-2 w-2 rounded-[2px]" style={{ background: color }} />
      {TEM_STATUS_LABEL[status]}
    </span>
  );
}

// Bản sao con tem giấy (cùng SVG với lúc in, có QR thật) — phông chữ hẹp đã nạp cho đúng dáng tem.
export function TemReplica({ tem, className = "" }: { tem: LabelData; className?: string }) {
  const svg = useMemo(
    () => temLabelSvg(tem, typeof window === "undefined" ? "" : window.location.origin, barlow.style.fontFamily),
    [tem]
  );
  return (
    <div
      className={`overflow-hidden rounded-[6px] bg-white ring-1 ring-black/15 shadow-[0_10px_24px_-14px_rgba(0,0,0,0.45)] [&>svg]:block [&>svg]:h-auto [&>svg]:w-full ${className}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

// Bản sao tem QR dán kệ (cùng SVG với lúc in).
export function KeReplica({ ke, className = "" }: { ke: KeLabelData; className?: string }) {
  const svg = useMemo(
    () => keLabelSvg(ke, typeof window === "undefined" ? "" : window.location.origin, barlow.style.fontFamily),
    [ke]
  );
  return (
    <div
      className={`overflow-hidden rounded-[6px] bg-white ring-1 ring-black/15 shadow-[0_10px_24px_-14px_rgba(0,0,0,0.45)] [&>svg]:block [&>svg]:h-auto [&>svg]:w-full ${className}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

// Mã SAP trên màn hình: chữ hẹp đậm như trên tem, số 0 có gạch chéo và số 1 có chân (cùng công thức với tem in) — phông
// này số 0 gần như giống hệt chữ O. Cao bằng cỡ chữ của khung bao (đặt bằng text-[..px]).
export function SapCode({ code, className = "" }: { code: string; className?: string }) {
  const g = useMemo(() => codeGlyphs(code), [code]);
  if (!g) return <span className={`${CODE} font-bold ${className}`}>{code}</span>;
  return (
    <span className={`inline-block align-[-0.12em] ${className}`}>
      <svg role="img" aria-label={code} viewBox={`0 0 ${g.w} ${CODE_BOX_H}`} style={{ height: "1em", width: `${g.w / CODE_BOX_H}em` }} className="block">
        <text x="0" y={CODE_BASE} fontFamily={barlow.style.fontFamily} fontWeight={700} fontSize="1000" style={{ fontKerning: "none" }} fill="currentColor">
          {code}
        </text>
        {g.d && <path d={g.d} fill="currentColor" />}
      </svg>
    </span>
  );
}

export function Qty({ value, unit, className = "", unitClass = "" }: { value: number | null | undefined; unit?: string; className?: string; unitClass?: string }) {
  return (
    <span className={`${CODE} font-bold ${className}`}>
      {fmtQty(value)}
      {unit ? <span className={`ml-1 font-semibold text-[0.55em] text-[#5F6B64] ${unitClass}`}>{unit}</span> : null}
    </span>
  );
}
