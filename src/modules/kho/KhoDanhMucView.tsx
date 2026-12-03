"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconAlertTriangle, IconBuildingWarehouse, IconCircleCheck, IconFileSpreadsheet, IconFileText, IconLayoutGrid, IconLoader2, IconTruckDelivery, IconUpload } from "@tabler/icons-react";
import { DanhMucFile, DanhMucStatus, NcuBiet, TonKhoUploadRow, fetchDanhMuc, fmtDate, fmtDateTime, nccText, uploadTonKho } from "./khoApi";
import { layDoanNcu } from "./khoDoanNcu";
import { TonKhoParsed, parseDanhMucFile } from "./khoDanhMucExcel";
import { SapCode } from "./KhoUi";
import { BTN_LINE, BTN_MAIN, CARD, SOFT, StatCard, TD, TH } from "./KhoWebUi";

const num = (n: number) => n.toLocaleString("vi-VN");
const PREVIEW = 12;
const LOAI: Record<DanhMucFile["loai"], { label: string; cls: string }> = {
  TONKHO: { label: "Tồn kho", cls: "bg-[#E6F4EC] text-[#0E7A43]" },
  MB52: { label: "MB52", cls: "bg-[#E4EDF8] text-[#1F4E8C]" },
  VTM: { label: "VTM", cls: "bg-[#F1ECFA] text-[#5B3FA6]" },
  SO: { label: "SO (phiếu xuất)", cls: "bg-[#FFF1E6] text-[#C2410C]" },
};

// Tab "Danh mục vật tư" (26/10/2026): danh mục CHỈ dùng file tồn kho TemTonKho — mỗi dòng 1 lô, đủ số lượng, NCU, màu,
// ngày nhập, vị trí. Tải file mới thì thay toàn bộ (danh mục MB52 / VTM tải trước đó cũng xoá). Thủ kho tìm trong danh mục
// này ở tab In tem để in tem; đọc file ngay trên trình duyệt (khoDanhMucExcel.ts).
export default function KhoDanhMucView({ onGoInTem }: { onGoInTem: () => void }) {
  const [status, setStatus] = useState<DanhMucStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<TonKhoParsed | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    fetchDanhMuc()
      .then((s) => {
        setStatus(s);
        setStatusError(null);
      })
      .catch((e) => setStatusError(e instanceof Error ? e.message : "Không tải được danh mục"));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function onPick(f: File | undefined) {
    if (!f) return;
    setParsing(true);
    setError(null);
    setDone(null);
    setParsed(null);
    try {
      setParsed(await parseDanhMucFile(f));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đọc được file");
    } finally {
      setParsing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function save() {
    if (!parsed || saving) return;
    setSaving(true);
    setError(null);
    try {
      // Dòng file trống NCU: điền NCU của mã đó (danh mục / tem đang có) hoặc đoán theo tên — tem nào cũng phải có NCU.
      const doan = await layDoanNcu(parsed.rows.filter((r) => r[5] || r[6]).map((r) => [r[0], r[1], r[2], r[6], r[5]] as NcuBiet));
      let soDoan = 0;
      const rows = parsed.rows.map((r) => {
        const d = r[5] || r[6] ? null : doan(r[0], r[1], r[2]);
        if (!d) return r;
        soDoan++;
        const out: TonKhoUploadRow = [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], d.ma, d.ten];
        return out;
      });
      const r = await uploadTonKho(parsed.fileName, rows);
      setDone(
        `Đã thay danh mục bằng ${parsed.fileName}: ${num(r.soDong)} dòng (${num(r.soMa)} mã), ${num(r.soMoi)} dòng mới, ${num(r.soKe)} kệ` +
          (r.soKeMoi ? ` (thêm ${num(r.soKeMoi)} kệ mới vào danh mục vị trí)` : "") +
          (soDoan ? `. ${num(soDoan)} dòng trống nhà cung ứng đã được điền theo mã đã biết hoặc đoán theo tên.` : ".") +
          // 1 tem chỉ 1 vị trí (26/11/2026): chỉ cảnh báo.
          (r.nhieuViTri?.length
            ? ` Cảnh báo: ${num(r.nhieuViTri.length)} dòng ghi nhiều vị trí (1 tem chỉ nên ở 1 vị trí): ${r.nhieuViTri.slice(0, 5).join("; ")}${r.nhieuViTri.length > 5 ? "; …" : ""}.`
            : "")
      );
      setParsed(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được danh mục");
    } finally {
      setSaving(false);
    }
  }

  const tk = status?.tonKho;
  const cu = status ? status.mb52 + status.vtm : 0;
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 space-y-4">
        <section className={`${CARD} p-4`}>
          <div className={`${SOFT} flex flex-col gap-5 p-5 sm:flex-row sm:items-start`}>
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-[#DDF0E4] text-[#1E7B45]">
              <IconFileSpreadsheet size={44} stroke={1.6} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[19px] font-bold">Tải file tồn kho</h2>
              <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-[#5B6660]">
                Chọn file <b className="text-[#26302B]">TemTonKho</b> (cột Mã SAP, Tên vật tư, Nhóm hàng, ĐVT, Số lượng / tem, Mã NCU, Nhà cung ứng, Màu, Ngày nhập, Vị trí kho). Xem trước rồi bấm lưu — file mới thay toàn bộ danh mục cũ.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="button" onClick={() => inputRef.current?.click()} disabled={parsing || saving} className={BTN_MAIN}>
                  {parsing ? <IconLoader2 size={18} className="animate-spin" /> : <IconUpload size={18} />} {parsing ? "Đang đọc file" : "Chọn file Excel"}
                </button>
                <input ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden" aria-label="Chọn file tồn kho TemTonKho" onChange={(e) => onPick(e.target.files?.[0])} />
              </div>
            </div>
          </div>

          {error && <Alert text={error} />}
          {done && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#EAF5EE] px-4 py-3 text-[14px] text-[#08572F]">
              <span className="flex items-start gap-2.5">
                <IconCircleCheck size={18} className="mt-px shrink-0" />
                {done}
              </span>
              <button type="button" onClick={onGoInTem} className="min-h-9 rounded-lg px-2 font-semibold underline underline-offset-2 hover:text-[#0B6B3A]">
                Sang tab In tem
              </button>
            </div>
          )}

          {parsed && <TonKhoPreview p={parsed} current={tk?.dong || 0} cu={cu} saving={saving} onSave={save} onCancel={() => setParsed(null)} />}
        </section>

        <section className={`${CARD} p-4 sm:p-5`}>
          <h2 className="text-[19px] font-bold">Lịch sử tải file</h2>
          {statusError && <Alert text={statusError} />}
          <div className="mt-3 overflow-auto rounded-xl border border-[#E3E8E5]">
            <table className="w-full">
              <thead className="bg-[#F6F8F7]">
                <tr>
                  {["Loại", "Tên file", "Số dòng", "Dòng mới", "Người tải", "Lúc"].map((h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(status?.files || []).map((f) => (
                  <tr key={f.id} className="border-t border-[#EEF1EF]">
                    <td className={TD}>
                      <span className={`rounded-md px-2 py-1 text-[12.5px] font-semibold ${(LOAI[f.loai] || LOAI.TONKHO).cls}`}>{(LOAI[f.loai] || { label: f.loai }).label}</span>
                    </td>
                    <td className={`${TD} max-w-[320px] truncate`}>{f.fileName}</td>
                    <td className={`${TD} tabular-nums`}>{num(f.soDong)}</td>
                    <td className={`${TD} tabular-nums`}>{f.loai === "MB52" ? "Thay toàn bộ" : num(f.soMoi)}</td>
                    <td className={TD}>{f.createdByName}</td>
                    <td className={`${TD} whitespace-nowrap text-[#5B6660]`}>{fmtDateTime(f.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {status && !status.files.length && <p className="px-5 py-8 text-center text-[14px] text-[#5B6660]">Chưa tải file nào. Bắt đầu bằng file tồn kho TemTonKho.</p>}
          </div>
        </section>
      </div>

      <aside className={`${CARD} space-y-4 p-4 xl:sticky xl:top-4`}>
        <div className="grid grid-cols-2 gap-3">
          <StatCard icon={IconBuildingWarehouse} label="Dòng tồn kho" value={tk?.dong} color="#0B6B3A" tint="#E2F2E8" />
          <StatCard icon={IconFileText} label="Mã vật tư" value={tk?.ma} color="#1F4E8C" tint="#E4EDF8" />
          <StatCard icon={IconLayoutGrid} label="Kệ" value={tk?.ke} color="#6B46C1" tint="#EFE9FB" />
          <StatCard icon={IconTruckDelivery} label="Nhà cung ứng" value={status?.ncc} color="#1B2620" tint="#EEF3F0" />
        </div>
        {cu > 0 && (
          <p className="rounded-xl bg-[#FFF5EC] px-4 py-3 text-[13.5px] text-[#9A3412]">
            Còn danh mục cũ: {num(status?.mb52 || 0)} mã MB52, {num(status?.vtm || 0)} dòng VTM. Tải file tồn kho sẽ xoá danh mục cũ này.
          </p>
        )}
        <div className="rounded-xl border border-[#E3E8E5] bg-white px-4 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E2F2E8] text-[#0B6B3A]">
              <IconFileText size={21} />
            </span>
            <h3 className="text-[16px] font-bold">Cách hệ thống dùng file tồn kho</h3>
          </div>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[#5B6660] marker:text-[#9AA59E]">
            <li>Mỗi dòng file là 1 dòng danh mục (mã có nhiều lô thì nhiều dòng). Tải file mới thì thay toàn bộ danh mục cũ.</li>
            <li>Tab In tem → Tìm trong danh mục: lọc theo kệ, nhóm hàng, nhà cung ứng…; tem điền sẵn số lượng, NCU, màu, ngày nhập, vị trí và sửa được trước khi lưu. Dòng chưa có ngày nhập thì lấy ngày in.</li>
            <li>Danh mục vị trí chỉ giữ kệ chính (K7); tem ghi đủ tầng, ô (K7 T3 Ô1). Kệ chưa có được thêm khi tải file. Xem, kiểm kê kệ K7 gồm mọi tầng, ô của K7.</li>
            <li>Dòng đã in tem vẫn hiện &quot;Đã in&quot; khi tải lại file, nếu dòng đó không đổi.</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}

function TonKhoPreview({ p, current, cu, saving, onSave, onCancel }: { p: TonKhoParsed; current: number; cu: number; saving: boolean; onSave: () => void; onCancel: () => void }) {
  const s = p.stats;
  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-[#E3E8E5]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[#E3E8E5] bg-[#F7F9F8] px-4 py-2.5 text-[14px]">
        <span className="font-semibold">{p.fileName}</span>
        <span className="rounded-md bg-white px-2 py-0.5 text-[12.5px] font-medium text-[#3F4A44] ring-1 ring-[#E3E8E5]">File tồn kho (TemTonKho)</span>
        <span className="font-semibold text-[#0B6B3A]">
          {num(p.rows.length)} dòng, {num(s.ma)} mã
        </span>
        <span className="text-[#5B6660]">
          {num(s.viTri)} dòng có vị trí ({num(s.ke)} kệ), {num(s.ngay)} có ngày nhập, {num(s.ncc)} có NCU, {num(s.mau)} có màu
        </span>
        {s.sai > 0 && <span className="font-semibold text-[#B45309]">{num(s.sai)} dòng mã không đúng 10 ký tự, bỏ qua</span>}
        {s.cu > 0 && <span className="font-semibold text-[#B45309]">{num(s.cu)} dòng nhập trước năm 2024, bỏ qua</span>}
      </div>
      <div className="overflow-auto">
        <table className="w-full">
          <thead className="bg-white">
            <tr>
              {["Mã SAP", "Tên vật tư", "Số lượng", "Nhà cung ứng", "Màu", "Ngày nhập", "Vị trí"].map((h) => (
                <th key={h} className={TH}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.rows.slice(0, PREVIEW).map(([ma, ten, , dvt, sl, nccMa, nccTen, mau, ngay, viTri], i) => (
              <tr key={i} className="border-t border-[#EEF1EF]">
                <td className={`${TD} whitespace-nowrap text-[17px] text-black`}>
                  <SapCode code={ma} />
                </td>
                <td className={`${TD} min-w-[160px] max-w-[260px] [overflow-wrap:anywhere]`}>{ten}</td>
                <td className={`${TD} whitespace-nowrap tabular-nums`}>{sl == null ? "—" : `${sl.toLocaleString("vi-VN")} ${dvt}`}</td>
                <td className={`${TD} min-w-[120px]`}>{nccText(nccTen, nccMa) || <span className="text-[#8A948F]">—</span>}</td>
                <td className={`${TD} max-w-[180px] [overflow-wrap:anywhere]`}>{mau || <span className="text-[#8A948F]">—</span>}</td>
                <td className={`${TD} whitespace-nowrap`}>{ngay ? fmtDate(ngay) : <span className="text-[#8A948F]">—</span>}</td>
                <td className={`${TD} whitespace-nowrap font-semibold`}>{viTri || <span className="font-normal text-[#8A948F]">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {p.rows.length > PREVIEW && <p className="border-t border-[#EEF1EF] px-4 py-2 text-[13px] text-[#5B6660]">và {num(p.rows.length - PREVIEW)} dòng nữa</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E8E5] px-4 py-3">
        <p className="text-[13px] text-[#5B6660]">
          {current ? `Danh mục tồn kho hiện có ${num(current)} dòng sẽ được thay bằng file này.` : "Danh mục tồn kho đang trống."}
          {cu > 0 && " Danh mục MB52 / VTM tải trước đó cũng được xoá."}
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} disabled={saving} className={BTN_LINE}>
            Huỷ
          </button>
          <button type="button" onClick={onSave} disabled={saving} className={BTN_MAIN}>
            {saving && <IconLoader2 size={18} className="animate-spin" />} Thay danh mục ({num(p.rows.length)} dòng)
          </button>
        </div>
      </div>
    </div>
  );
}

function Alert({ text }: { text: string }) {
  return (
    <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">
      <IconAlertTriangle size={18} className="mt-px shrink-0" />
      <span>{text}</span>
    </div>
  );
}
