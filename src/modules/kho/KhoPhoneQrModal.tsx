"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { IconCheck, IconCopy, IconDeviceMobile, IconDownload, IconExternalLink, IconX } from "@tabler/icons-react";

// QR/link CỐ ĐỊNH vào trang Kho vật tư trên điện thoại (/kho) — cùng kiểu nút "QR điện thoại" của Audit 5S.
export default function KhoPhoneQrModal({ onClose }: { onClose: () => void }) {
  const [url] = useState(() => (typeof window === "undefined" ? "/kho" : `${window.location.origin}/kho`));
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(url, { width: 720, margin: 2, errorCorrectionLevel: "M", color: { dark: "#003d20", light: "#ffffff" } })
      .then((d) => alive && setDataUrl(d))
      .catch(() => alive && setDataUrl(null));
    return () => {
      alive = false;
    };
  }, [url]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt("Sao chép link:", url);
    }
  }

  const BTN =
    "inline-flex items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:border-[#006838] hover:text-[#006838] transition-colors cursor-pointer";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 bg-slate-900/45 backdrop-blur-[2px] cursor-default" />
      <div className="relative w-full max-w-md max-h-[calc(100vh-32px)] overflow-y-auto rounded-3xl bg-white shadow-[0_24px_60px_rgba(15,23,42,0.25)]">
        <div className="rounded-t-3xl bg-[#006838] px-6 pt-5 pb-6 text-white">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <IconDeviceMobile size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-extrabold leading-tight">Kho vật tư trên điện thoại</h2>
              <p className="mt-0.5 text-[13px] text-emerald-50/85">Tra cứu, nhập kho, xuất kho và kiểm kê bằng camera</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Đóng" className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer">
              <IconX size={18} />
            </button>
          </div>
        </div>

        <div className="px-6 pb-6 -mt-3">
          <div className="mx-auto w-60 h-60 rounded-3xl border-4 border-[#006838] bg-white p-2 shadow-[0_12px_30px_rgba(0,104,56,0.18)] flex items-center justify-center">
            {dataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- ảnh QR tạo tại chỗ (data URL)
              <img src={dataUrl} alt="QR vào trang Kho vật tư" className="w-full h-full rounded-2xl" />
            ) : (
              <span className="text-sm text-slate-400">Đang tạo mã QR...</span>
            )}
          </div>

          <ol className="mt-5 space-y-2 text-sm text-slate-600">
            {[
              "Mở camera điện thoại, quét mã QR",
              "Đăng nhập lần đầu bằng tài khoản web — máy sẽ nhớ",
              "Chọn Tra cứu / Nhập kho / Xuất kho / Kiểm kê rồi quét QR trên tem",
            ].map((t, i) => (
              <li key={t} className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-emerald-50 text-[#006838] text-xs font-black flex items-center justify-center shrink-0">{i + 1}</span>
                <span className="pt-0.5">{t}</span>
              </li>
            ))}
          </ol>

          <div className="mt-5 flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-1.5 pl-4">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#006838]">{url}</span>
            <button
              type="button"
              onClick={copy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#006838] px-3.5 py-2 text-sm font-bold text-white hover:bg-[#00522c] cursor-pointer shrink-0"
            >
              {copied ? <IconCheck size={16} stroke={3} /> : <IconCopy size={16} />} {copied ? "Đã chép" : "Sao chép"}
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <a href={dataUrl || undefined} download="QR-Kho-Vat-Tu.png" aria-disabled={!dataUrl} className={`${BTN} ${dataUrl ? "" : "pointer-events-none opacity-50"}`}>
              <IconDownload size={16} /> Tải ảnh QR
            </a>
            <a href={url} target="_blank" rel="noreferrer" className={BTN}>
              <IconExternalLink size={16} /> Mở link
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
