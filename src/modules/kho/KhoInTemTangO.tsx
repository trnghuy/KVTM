"use client";

import { useEffect, useMemo, useState } from "react";
import { IconInfoCircle, IconPrinter, IconX } from "@tabler/icons-react";
import { ViTri, ghepViTri } from "./khoApi";
import { KeReplica } from "./KhoUi";
import { BTN_LINE, BTN_MAIN, CARD, SOFT } from "./KhoWebUi";
import { KeLabelData, PrintSettings, printKeLabels } from "./temLabel";

// In tem dán tầng / ô (11/11/2026): chọn 1 hay nhiều kệ ở tab Vị trí kho → chọn loại tem (từng ô "K1 T1 Ô1", từng tầng
// "K1 T1", tem kệ "K1") + tầng, ô cần in. QR của tem tầng / ô mang luôn tầng, ô (<origin>/k/<mã>/<tầng>/<ô>): quét lúc cất
// kệ / kiểm kê thì điện thoại chọn sẵn. Kệ đã khai số tầng / ô thì chỉ in trong số đã khai; chưa khai thì in theo tầng, ô
// đã chọn ở đây.

type Loai = "o" | "tang" | "ke";
const LOAI: { k: Loai; ten: string; vd: string }[] = [
  { k: "o", ten: "Tem từng ô", vd: "T1 Ô1" },
  { k: "tang", ten: "Tem tầng", vd: "T1" },
  { k: "ke", ten: "Tem kệ", vd: "" },
];
const MAU = "#0B6B3A";
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

// Hàng nút chọn NHIỀU số (tầng / ô cần in); "Tất cả" bật / tắt cả hàng.
function NhieuSo({ label, max, value, onChange }: { label: string; max: number; value: Set<number>; onChange: (v: Set<number>) => void }) {
  const all = range(max).every((s) => value.has(s));
  const box = "h-9 min-w-9 rounded-lg px-2 text-[15px] font-bold tabular-nums focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-black/15";
  return (
    <div role="group" aria-label={label}>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className="text-[13px] font-semibold text-[#3E4943]">{label}</span>
        <button type="button" onClick={() => onChange(all ? new Set() : new Set(range(max)))} className="text-[13px] font-semibold text-[#0B6B3A] hover:underline">
          {all ? "Bỏ chọn hết" : "Chọn tất cả"}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {range(max).map((s) => {
          const on = value.has(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              aria-label={`${label} ${s}`}
              onClick={() => {
                const next = new Set(value);
                if (on) next.delete(s);
                else next.add(s);
                onChange(next);
              }}
              className={`${box} ${on ? "text-white" : "border border-[#D6DEDA] bg-white text-[#1A2420] hover:bg-[#F1F4F2]"}`}
              style={on ? { background: MAU } : undefined}
            >
              {s}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Danh sách tem sẽ in, theo thứ tự kệ → (tem kệ) → tầng → (tem tầng) → ô. Kệ đã khai số tầng / ô: bỏ số vượt quá.
export function temTangO(kes: ViTri[], loai: Set<Loai>, tangs: Set<number>, os: Set<number>): KeLabelData[] {
  const out: KeLabelData[] = [];
  const tSort = [...tangs].sort((a, b) => a - b);
  const oSort = [...os].sort((a, b) => a - b);
  for (const k of kes) {
    if (loai.has("ke")) out.push({ id: k.id, viTri: k.viTri });
    for (const t of tSort) {
      if (k.soTang && t > k.soTang) continue;
      if (loai.has("tang")) out.push({ id: k.id, viTri: ghepViTri(k.viTri, t, null), tang: t });
      if (loai.has("o")) for (const o of oSort) if (!(k.soO && o > k.soO)) out.push({ id: k.id, viTri: ghepViTri(k.viTri, t, o), tang: t, o });
    }
  }
  return out;
}

export default function InTemTangOModal({ kes, settings, onClose }: { kes: ViTri[]; settings: PrintSettings; onClose: () => void }) {
  // Số nút: kệ đã khai → đúng số đã khai (lớn nhất trong các kệ); chưa khai → tới số tem đang ghi, ít nhất 6 tầng / 8 ô.
  const maxT = Math.max(...kes.map((k) => k.soTang || Math.max(6, k.tangMax)));
  const maxO = Math.max(...kes.map((k) => k.soO || Math.max(8, k.oMax)));
  // Chọn sẵn: kệ đã khai → tất cả; chưa khai → tới tầng / ô lớn nhất đang ghi trên tem.
  const [tangs, setTangs] = useState<Set<number>>(() => new Set(range(Math.max(...kes.map((k) => k.soTang || k.tangMax)))));
  const [os, setOs] = useState<Set<number>>(() => new Set(range(Math.max(...kes.map((k) => k.soO || k.oMax)))));
  const [loai, setLoai] = useState<Set<Loai>>(() => new Set<Loai>(["o"]));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tems = useMemo(() => temTangO(kes, loai, tangs, os), [kes, loai, tangs, os]);
  const chuaKhai = kes.filter((k) => !k.soTang || !k.soO);
  const canO = loai.has("o") && !os.size;
  const canTang = (loai.has("o") || loai.has("tang")) && !tangs.size;
  const ten = kes.length === 1 ? kes[0].viTri : `${kes.length} kệ`;
  const mau = tems[0];
  const daiQua = tems.length > 400;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={`In tem tầng, ô ${ten}`}>
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-black/35" />
      <div className={`${CARD} relative grid max-h-[92vh] w-full max-w-[860px] gap-5 overflow-y-auto p-5 shadow-2xl md:grid-cols-[minmax(0,1fr)_280px]`}>
        <div className="min-w-0 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[18px] font-bold">In tem tầng, ô {kes.length === 1 ? kes[0].viTri : ""}</h2>
              <p className="mt-0.5 text-[13.5px] text-[#5B6660]">
                {kes.length === 1 ? "Dán ở từng tầng / ô của kệ." : `Cùng lựa chọn cho ${kes.map((k) => k.viTri).join(", ")}.`} Quét tem này khi cất kệ hoặc kiểm kê thì
                điện thoại tự chọn tầng, ô.
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-[#F1F4F2] md:hidden">
              <IconX size={18} />
            </button>
          </div>

          <div role="group" aria-label="Loại tem">
            <div className="mb-1.5 text-[13px] font-semibold text-[#3E4943]">Loại tem</div>
            <div className="flex flex-wrap gap-2">
              {LOAI.map((l) => {
                const on = loai.has(l.k);
                const vd = kes[0] ? [kes[0].viTri, l.vd].filter(Boolean).join(" ") : "";
                return (
                  <label
                    key={l.k}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[14px] ${on ? "border-[#0B6B3A] bg-[#EAF5EE]" : "border-[#D6DEDA] bg-white hover:bg-[#F8FAF9]"}`}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => {
                        const next = new Set(loai);
                        if (on) next.delete(l.k);
                        else next.add(l.k);
                        setLoai(next);
                      }}
                      className="h-4 w-4 accent-[#0B6B3A]"
                    />
                    <span className="font-semibold">{l.ten}</span>
                    <span className="text-[#5B6660]">{vd}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {(loai.has("o") || loai.has("tang")) && (
            <div className={`${SOFT} space-y-4 p-4`}>
              <NhieuSo label="Tầng" max={maxT} value={tangs} onChange={setTangs} />
              {loai.has("o") && <NhieuSo label="Ô mỗi tầng" max={maxO} value={os} onChange={setOs} />}
            </div>
          )}

          {chuaKhai.length > 0 && (loai.has("o") || loai.has("tang")) && (
            <p className="flex items-start gap-2 rounded-xl bg-[#F1F6FD] px-3.5 py-2.5 text-[13.5px] text-[#2F4F7F]">
              <IconInfoCircle size={17} className="mt-px shrink-0" />
              <span>
                {chuaKhai.map((k) => k.viTri).join(", ")} chưa khai đủ số tầng, ô nên in đúng các tầng, ô bạn chọn ở trên. Khai ở &quot;Sửa kệ&quot; thì lần sau chọn sẵn
                và không in thừa.
              </span>
            </p>
          )}
        </div>

        <aside className="flex flex-col gap-3 md:border-l md:border-[#E3E8E5] md:pl-5">
          <div className="hidden justify-end md:flex">
            <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#F1F4F2]">
              <IconX size={18} />
            </button>
          </div>
          {mau ? (
            <KeReplica ke={mau} className="mx-auto w-full max-w-[260px]" />
          ) : (
            <p className="rounded-xl border border-dashed border-[#CFD8D2] px-4 py-8 text-center text-[14px] text-[#5B6660]">Chọn loại tem, tầng, ô để xem mẫu.</p>
          )}
          <p className="text-center text-[13.5px] text-[#5B6660]">
            {tems.length ? (
              <>
                <b className="text-[#1A2420]">{tems.length} tem</b>: {tems[0].viTri}
                {tems.length > 1 ? ` … ${tems[tems.length - 1].viTri}` : ""}
              </>
            ) : canO ? (
              "Chọn ít nhất 1 ô."
            ) : canTang ? (
              "Chọn ít nhất 1 tầng."
            ) : (
              "Chưa có tem nào để in."
            )}
          </p>
          {daiQua && <p className="rounded-xl bg-[#FFF5EC] px-3 py-2 text-[13px] text-[#9A3412]">Nhiều tem quá ({tems.length}). Nên in từng kệ hoặc bớt tầng, ô.</p>}
          <button type="button" disabled={!tems.length} onClick={() => printKeLabels(tems, settings, window.location.origin)} className={`${BTN_MAIN} mt-auto w-full`}>
            <IconPrinter size={18} /> {tems.length ? `In ${tems.length} tem` : "Chưa chọn tem"}
          </button>
          <button type="button" onClick={onClose} className={`${BTN_LINE} w-full`}>
            Đóng
          </button>
        </aside>
      </div>
    </div>
  );
}
