"use client";

import { useState } from "react";
import { IconFileSpreadsheet, IconLoader2 } from "@tabler/icons-react";
import { BcKy, fetchBcNhap, fetchBcXuat } from "./khoApi";
import { taiExcelNhap, taiExcelXuat } from "./khoBcExcel";
import KhoKy, { kyText, kyThangNay } from "./KhoKy";
import { Bao, Modal } from "./KhoPhieuXuatView";
import { BTN_LINE, BTN_MAIN, SOFT } from "./KhoWebUi";

// Mục Phiếu nhập → "Xuất Excel theo kỳ" (26/11/2026): chọn tuần / tháng (mặc định từ đầu tháng đến nay), tải 2 file riêng:
// Nhập kho (sheet Đã nhập kho + Chờ nhập kho, đủ thông tin chứng từ, người tải) và Xuất kho (từng tem + tổng theo mã).
export default function KhoXuatKyModal({ onClose }: { onClose: () => void }) {
  const [ky, setKy] = useState<BcKy>(kyThangNay);
  const [busy, setBusy] = useState<"nhap" | "xuat" | null>(null);
  const [bao, setBao] = useState<{ loi?: boolean; text: string } | null>(null);
  async function tai(loai: "nhap" | "xuat") {
    setBusy(loai);
    setBao(null);
    try {
      if (loai === "nhap") {
        const d = await fetchBcNhap(ky);
        await taiExcelNhap(d, d.daNhap, d.choNhap);
        setBao({ text: `Đã tải file Nhập kho ${kyText(d)}: ${d.daNhap.length} tem đã nhập, ${d.choNhap.length} dòng chứng từ chờ nhập.` });
      } else {
        const d = await fetchBcXuat(ky);
        await taiExcelXuat(d, d.xuat);
        setBao({ text: `Đã tải file Xuất kho ${kyText(d)}: ${d.xuat.length} lượt xuất.` });
      }
    } catch (e) {
      setBao({ loi: true, text: e instanceof Error ? e.message : "Không tải được file" });
    } finally {
      setBusy(null);
    }
  }
  return (
    <Modal label="Xuất Excel theo kỳ" onClose={onClose} wide>
      <div className="space-y-4 overflow-y-auto p-5">
        <div>
          <p className="mb-2 text-[14px] font-semibold text-[#26302B]">
            Kỳ: <span className="text-[#0B6B3A]">{kyText(ky)}</span>
          </p>
          <KhoKy ky={ky} onChange={setKy} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className={`${SOFT} p-4`}>
            <p className="text-[16px] font-bold text-[#14233A]">File Nhập kho</p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[13.5px] text-[#5B6660]">
              <li>
                Sheet <b>Đã nhập kho</b>: từng tem quét nhập trong kỳ — ngày nhập, người nhập, mã, SL, vị trí, mã phiếu, số chứng từ, ngày
                chứng từ, NCU, người tải, lúc tải.
              </li>
              <li>
                Sheet <b>Chờ nhập kho</b>: dòng chứng từ đã tải chưa nhập đủ — chưa in tem / chờ quét / đang nhập, SL còn chờ.
              </li>
            </ul>
            <button type="button" className={`${BTN_MAIN} mt-3 w-full`} disabled={!!busy} onClick={() => tai("nhap")}>
              {busy === "nhap" ? <IconLoader2 size={18} className="animate-spin" /> : <IconFileSpreadsheet size={18} />}
              Tải file Nhập kho
            </button>
          </div>
          <div className={`${SOFT} p-4`}>
            <p className="text-[16px] font-bold text-[#14233A]">File Xuất kho</p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[13.5px] text-[#5B6660]">
              <li>
                Sheet <b>Xuất kho (từng tem)</b>: ngày xuất, người xuất, mã, SL, nơi nhận, yêu cầu xuất, SO, số XK SAP, người tạo / duyệt.
              </li>
              <li>
                Sheet <b>Tổng theo mã</b>: tổng SL xuất từng mã SAP trong kỳ.
              </li>
            </ul>
            <button type="button" className={`${BTN_LINE} mt-3 w-full`} disabled={!!busy} onClick={() => tai("xuat")}>
              {busy === "xuat" ? <IconLoader2 size={18} className="animate-spin" /> : <IconFileSpreadsheet size={18} />}
              Tải file Xuất kho
            </button>
          </div>
        </div>
        {bao && <Bao loi={bao.loi}>{bao.text}</Bao>}
      </div>
    </Modal>
  );
}
