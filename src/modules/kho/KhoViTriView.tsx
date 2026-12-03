"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconAlertTriangle, IconLoader2, IconMapPinPlus, IconPrinter, IconRefresh, IconX } from "@tabler/icons-react";
import { ViTri, createViTri, deleteViTri, fetchViTri, fmtDateTime, keCauTruc, updateViTri, viTriKey } from "./khoApi";
import { KeReplica } from "./KhoUi";
import { SoChips } from "./KhoTangO";
import InTemTangOModal from "./KhoInTemTangO";
import { BTN_LINE, BTN_MAIN, CARD, RowMenu, SOFT, SearchBox, TD, TH } from "./KhoWebUi";
import { loadPrintSettings, pageSizeMm, printKeLabels } from "./temLabel";

const INPUT = "min-h-11 rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[15px] focus:border-[#0B6B3A] focus:outline-none focus:ring-4 focus:ring-[#0B6B3A]/15";

// Sửa kệ (28/10/2026): tên + số tầng / số ô mỗi tầng (bấm lại số đang chọn để bỏ khai). Bớt số mà còn tem ở tầng / ô lớn
// hơn thì máy chủ báo lại (canhBao), tem vẫn giữ chỗ cũ.
function SuaKeModal({ v, onClose, onSaved }: { v: ViTri; onClose: () => void; onSaved: (msg: string) => void }) {
  const [ten, setTen] = useState(v.viTri);
  const [soTang, setSoTang] = useState(v.soTang);
  const [soO, setSoO] = useState(v.soO);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!ten.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await updateViTri(v.id, { ten, soTang, soO });
      const doiTen = r.data.viTri !== v.viTri ? `Đã đổi ${v.viTri} thành ${r.data.viTri}.${v.total ? ` ${v.total} tem ghi vị trí này cũng đổi theo.` : ""}` : `Đã lưu ${r.data.viTri}.`;
      onSaved([doiTen, r.canhBao].filter(Boolean).join(" "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được");
      setBusy(false);
    }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={`Sửa kệ ${v.viTri}`}>
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-black/35" />
      <form onSubmit={save} className={`${CARD} relative w-full max-w-[460px] space-y-4 p-5 shadow-2xl`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[18px] font-bold">Sửa kệ {v.viTri}</h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#F1F4F2]">
            <IconX size={18} />
          </button>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold text-[#3E4943]">Tên kệ</span>
          <input value={ten} onChange={(e) => setTen(e.target.value)} className={`${INPUT} w-full`} />
        </label>
        <SoChips label="Số tầng" max={Math.max(6, v.soTang || 0, v.tangMax)} value={soTang} onChange={setSoTang} color="#0B6B3A" size="md" />
        <SoChips label="Số ô mỗi tầng" max={Math.max(8, v.soO || 0, v.oMax)} value={soO} onChange={setSoO} color="#0B6B3A" size="md" />
        <p className="text-[13.5px] text-[#5B6660]">
          {soTang || soO ? [soTang && `${soTang} tầng`, soO && `mỗi tầng ${soO} ô`].filter(Boolean).join(", ") : "Chưa khai tầng, ô: lúc cất kệ hiện theo số đang ghi trên tem, có nút + để thêm."}
        </p>
        {error && <p className="rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${BTN_LINE} min-h-10 px-4`}>
            Huỷ
          </button>
          <button type="submit" disabled={!ten.trim() || busy} className={`${BTN_MAIN} min-h-10 px-5`}>
            {busy && <IconLoader2 size={16} className="animate-spin" />} Lưu
          </button>
        </div>
      </form>
    </div>
  );
}

// Tab "Vị trí kho": danh mục kệ — thêm (kèm số tầng / số ô, không bắt buộc), sửa, xoá khi trống, in tem QR dán kệ (cùng
// máy in tem 5 × 4 cm). Điện thoại cũng thêm / sửa / xoá được; vị trí lạ trong file Excel in tem tự vào danh mục.
export default function KhoViTriView() {
  const [list, setList] = useState<ViTri[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [soTang, setSoTang] = useState<number | null>(null);
  const [soO, setSoO] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ViTri | null>(null);
  const [inTangO, setInTangO] = useState<ViTri[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const headerBox = useRef<HTMLInputElement>(null);
  const settings = useMemo(() => loadPrintSettings(), []);

  const load = useCallback(() => {
    fetchViTri()
      .then((l) => {
        setList(l);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh mục vị trí"));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const k = viTriKey(q);
    return (list || []).filter((v) => !k || viTriKey(v.viTri).includes(k) || v.id.toLowerCase().includes(k));
  }, [list, q]);
  const picked = (list || []).filter((v) => selected.has(v.id));
  const allShown = shown.length > 0 && shown.every((v) => selected.has(v.id));
  const someShown = shown.some((v) => selected.has(v.id));
  useEffect(() => {
    if (headerBox.current) headerBox.current.indeterminate = someShown && !allShown;
  }, [someShown, allShown]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      shown.forEach((v) => (allShown ? next.delete(v.id) : next.add(v.id)));
      return next;
    });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || adding) return;
    setAdding(true);
    setError(null);
    try {
      const v = await createViTri(name, soTang, soO);
      setName("");
      setSoTang(null);
      setSoO(null);
      setNotice(`Đã thêm ${v.viTri}.`);
      setSelected((prev) => new Set(prev).add(v.id));
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thêm được vị trí");
    } finally {
      setAdding(false);
    }
  }

  async function remove(v: ViTri) {
    if (!confirm(`Xoá vị trí ${v.viTri} khỏi danh mục?`)) return;
    setBusyId(v.id);
    setError(null);
    try {
      await deleteViTri(v.id);
      setNotice(`Đã xoá ${v.viTri}.`);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(v.id);
        return next;
      });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xoá được vị trí");
    } finally {
      setBusyId(null);
    }
  }

  const page = pageSizeMm(settings);
  const preview = picked[0] || shown[0];
  const print = (vs: ViTri[]) => printKeLabels(vs.map((v) => ({ id: v.id, viTri: v.viTri })), settings, window.location.origin);

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
      <section className={`${CARD} min-w-0 p-4 sm:p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[19px] font-bold">Danh mục vị trí kho</h2>
            <p className="mt-0.5 max-w-2xl text-[14px] text-[#5B6660]">
              Kệ, ô để cất tem. Vị trí ghi trong file Excel in tem mà chưa có ở đây sẽ tự được thêm vào. Chỉ xoá được vị trí không còn tem.
            </p>
          </div>
          <button type="button" onClick={load} className={`${BTN_LINE} min-h-10 px-3`} aria-label="Tải lại">
            <IconRefresh size={18} />
          </button>
        </div>

        <form onSubmit={add} className={`${SOFT} mt-4 space-y-3 p-4`}>
          <div className="flex flex-wrap gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên kệ mới, ví dụ K24" aria-label="Tên kệ mới" className={`${INPUT} min-w-[200px] flex-1`} />
            <button type="submit" disabled={!name.trim() || adding} className={BTN_MAIN}>
              {adding ? <IconLoader2 size={18} className="animate-spin" /> : <IconMapPinPlus size={18} />} Thêm kệ
            </button>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <SoChips label="Số tầng" max={6} value={soTang} onChange={setSoTang} color="#0B6B3A" size="md" />
            <SoChips label="Số ô mỗi tầng" max={8} value={soO} onChange={setSoO} color="#0B6B3A" size="md" />
          </div>
        </form>
        <div className="mt-3 flex justify-end">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm vị trí" className="w-full sm:w-[240px]" />
        </div>

        {error && (
          <p className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">
            <IconAlertTriangle size={18} className="mt-px shrink-0" />
            {error}
          </p>
        )}
        {notice && !error && <p className="mt-4 rounded-xl bg-[#EAF5EE] px-4 py-3 text-[14px] text-[#08572F]">{notice}</p>}

        <div className="mt-4 max-h-[640px] overflow-auto rounded-xl border border-[#E3E8E5]">
          <table className="w-full">
            <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
              <tr>
                <th className="w-11 pl-4">
                  <input ref={headerBox} type="checkbox" checked={allShown} onChange={toggleAll} aria-label="Chọn tất cả vị trí đang hiện" className="h-4 w-4 accent-[#0B6B3A]" />
                </th>
                {["Vị trí", "Mã QR", "Tầng, ô", "Tem còn hàng", "Chờ nhập", "Tổng tem", "Người tạo", "Ngày tạo"].map((h, i) => (
                  <th key={h} className={`${TH} ${i >= 3 && i <= 5 ? "text-right" : ""}`}>
                    {h}
                  </th>
                ))}
                <th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {shown.map((v) => {
                return (
                  <tr key={v.id} className={`border-t border-[#EEF1EF] ${selected.has(v.id) ? "bg-[#F1F8F4]" : "hover:bg-[#F8FAF9]"}`}>
                    <td className="pl-4">
                      <input type="checkbox" checked={selected.has(v.id)} onChange={() => toggle(v.id)} aria-label={`Chọn ${v.viTri}`} className="h-4 w-4 accent-[#0B6B3A]" />
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>
                      <span className="font-semibold text-[#111]">{v.viTri}</span>
                    </td>
                    <td className={`${TD} whitespace-nowrap text-[#5B6660]`}>{v.id}</td>
                    <td className={`${TD} whitespace-nowrap text-[14px]`} title={keCauTruc(v)}>
                      {v.soTang || v.soO ? (
                        [v.soTang && `${v.soTang} tầng`, v.soO && `${v.soO} ô`].filter(Boolean).join(", ")
                      ) : (
                        <span className="text-[#5B6660]">
                          Chưa khai{v.tangMax || v.oMax ? `, tem tới ${[v.tangMax && `T${v.tangMax}`, v.oMax && `Ô${v.oMax}`].filter(Boolean).join(" ")}` : ""}
                        </span>
                      )}
                    </td>
                    <td className={`${TD} text-right font-semibold text-[#0B6B3A]`}>{v.trongKho}</td>
                    <td className={`${TD} text-right ${v.choNhap ? "font-semibold text-[#C2410C]" : "text-[#5B6660]"}`}>{v.choNhap}</td>
                    <td className={`${TD} text-right`}>{v.total}</td>
                    <td className={`${TD} whitespace-nowrap`}>{v.createdByName || <span className="text-[#5B6660]">Từ file Excel</span>}</td>
                    <td className={`${TD} whitespace-nowrap text-[#5B6660]`}>{fmtDateTime(v.createdAt)}</td>
                    <td className="pr-2">
                      {busyId === v.id ? (
                        <IconLoader2 size={18} className="mx-auto animate-spin text-[#9AA59E]" />
                      ) : (
                        <RowMenu
                          items={[
                            { label: "Sửa kệ (tên, tầng, ô)", onClick: () => setEditing(v) },
                            { label: "In tem kệ này", onClick: () => print([v]) },
                            { label: "In tem tầng, ô…", onClick: () => setInTangO([v]) },
                            { label: "Xoá vị trí", onClick: () => remove(v) },
                          ]}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {list && !shown.length && (
            <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">
              {list.length ? `Không có vị trí nào khớp "${q}".` : "Chưa có vị trí nào. Gõ tên kệ ở ô phía trên rồi bấm Thêm kệ."}
            </p>
          )}
          {!list && !error && (
            <div className="flex justify-center py-10">
              <IconLoader2 size={24} className="animate-spin text-[#9AA59E]" />
            </div>
          )}
        </div>
      </section>

      <aside className={`${CARD} space-y-4 p-4 xl:sticky xl:top-4`}>
        <div className={`${SOFT} p-4`}>
          <h2 className="text-[17px] font-bold">Tem QR dán kệ</h2>
          <p className="mt-1 text-[14px] leading-relaxed text-[#5B6660]">
            Dán ở đầu kệ. Thủ kho quét QR này trên điện thoại để cất tem vào kệ hoặc kiểm kê kệ. Tem tầng, ô (K1 T1 Ô1) dán ở từng
            ô: quét vào thì điện thoại chọn sẵn tầng, ô.
          </p>
          {preview ? (
            <KeReplica ke={{ id: preview.id, viTri: preview.viTri }} className="mx-auto mt-4 max-w-[300px]" />
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-[#CFD8D2] px-4 py-8 text-center text-[14px] text-[#5B6660]">Thêm vị trí để xem mẫu tem.</p>
          )}
          <button type="button" disabled={!picked.length} onClick={() => print(picked)} className={`${BTN_MAIN} mt-4 w-full`}>
            <IconPrinter size={18} /> {picked.length ? `In ${picked.length} tem kệ` : "Chọn vị trí để in"}
          </button>
          <button type="button" disabled={!picked.length} onClick={() => setInTangO(picked)} className={`${BTN_LINE} mt-2 w-full`}>
            <IconPrinter size={18} /> {picked.length ? `In tem tầng, ô (${picked.length === 1 ? picked[0].viTri : `${picked.length} kệ`})` : "In tem tầng, ô"}
          </button>
          <p className="mt-2 text-center text-[13px] text-[#5B6660]">
            Khổ in {page.w} × {page.h} mm, đổi ở tab In tem.
          </p>
        </div>
      </aside>
      {inTangO && <InTemTangOModal kes={inTangO} settings={settings} onClose={() => setInTangO(null)} />}
      {editing && (
        <SuaKeModal
          v={editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            setNotice(msg);
            load();
          }}
        />
      )}
    </div>
  );
}
