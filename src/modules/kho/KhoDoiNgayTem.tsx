"use client";

import { useState } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import { Tem, daInLai, doiNgayTem } from "./khoApi";
import { loadPrintSettings, ngayTrenTem, printLabels } from "./temLabel";
import { Bao, Modal } from "./KhoPhieuXuatView";
import { BTN_LINE, BTN_MAIN, NgayInput } from "./KhoWebUi";

// Đổi ngày in trên tem — ngày nhập kho dưới mã QR (31/10/2026; quyền Nhập kho + nhóm quản trị). DoiNgayModal: khung chọn ngày
// dùng cho cả phiếu nhập; InLaiMotTem: in lại 1 tem (Phiếu nhập, Tồn kho) — đổi ngày thì chỉ tem đó đổi rồi in ngay, không
// đổi thì chỉ in.

const homNay = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

export function DoiNgayModal({
  tieuDe,
  ngay,
  ghiChu,
  nutLuu,
  onClose,
  onLuu,
}: {
  tieuDe: string;
  ngay: string;
  ghiChu?: React.ReactNode;
  nutLuu: string;
  onClose: () => void;
  onLuu: (ngay: string) => Promise<void>;
}) {
  const [v, setV] = useState(ngay || homNay());
  const [busy, setBusy] = useState(false);
  const [loi, setLoi] = useState<string | null>(null);
  const hopLe = /^\d{4}-\d{2}-\d{2}$/.test(v);
  async function luu() {
    if (!hopLe || busy) return;
    setBusy(true);
    setLoi(null);
    try {
      await onLuu(v);
    } catch (e) {
      setLoi(e instanceof Error ? e.message : "Chưa lưu được");
      setBusy(false);
    }
  }
  return (
    <Modal label={tieuDe} onClose={onClose}>
      <div className="space-y-3 px-5 py-4">
        <label className="block">
          <span className="text-[13px] font-semibold text-[#3F4A44]">Ngày in trên tem (dưới mã QR)</span>
          <NgayInput
            value={v}
            onChange={setV}
            autoFocus
            className="mt-1 min-h-11 w-full rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[15px] focus:border-[#0B6B3A] focus:outline-none"
          />
          <span className="mt-1 block text-[13px] text-[#5B6660]">
            {hopLe ? `Tem in: ${ngayTrenTem(v)}` : "Chọn ngày"}
            {ngay && hopLe && v !== ngay ? `, đang là ${ngayTrenTem(ngay)}` : ""}
          </span>
        </label>
        {ghiChu && <p className="text-[13.5px] leading-snug text-[#3F4A44]">{ghiChu}</p>}
        {loi && <Bao loi>{loi}</Bao>}
      </div>
      <div className="flex justify-end gap-2 border-t border-[#E3E8E5] px-5 py-3.5">
        <button type="button" onClick={onClose} className={BTN_LINE}>
          Huỷ
        </button>
        <button type="button" onClick={luu} disabled={busy || !hopLe} className={BTN_MAIN}>
          {busy && <IconLoader2 size={18} className="animate-spin" />} {nutLuu}
        </button>
      </div>
    </Modal>
  );
}

// In lại 1 tem, sửa được ngày in trước khi in. Xong gọi onDone với tem sau khi đổi.
export function InLaiMotTem({ tem, onClose, onDone }: { tem: Tem; onClose: () => void; onDone: (t: Tem) => void }) {
  return (
    <DoiNgayModal
      tieuDe={`In lại tem ${tem.id}`}
      ngay={tem.labelDate}
      nutLuu="Lưu và in"
      ghiChu={`Mã ${tem.labelCode}. Đổi ngày thì chỉ tem này mang ngày mới, các tem khác giữ nguyên.`}
      onClose={onClose}
      onLuu={async (ngay) => {
        let t = tem;
        if (ngay !== tem.labelDate) t = await doiNgayTem(tem.id, ngay);
        else if (tem.canInLai || tem.chuaIn) await daInLai([tem.id]);
        printLabels([t], loadPrintSettings(), window.location.origin);
        onDone(t);
      }}
    />
  );
}
