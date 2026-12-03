"use client";

import { useCallback, useEffect, useState } from "react";
import {
  IconAlertTriangle,
  IconArrowsTransferDown,
  IconCheck,
  IconChecklist,
  IconChevronRight,
  IconClipboardList,
  IconLoader2,
  IconMapPin,
  IconMapPinPlus,
  IconPackage,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react";
import { QrMark } from "./QrCameraView";
import {
  KiemKeDetail,
  KiemKePhien,
  Tem,
  ChuaVaoKeItem,
  ChuaVaoKePage,
  tenNhomVt,
  TonKhoItem,
  ViTri,
  createViTri,
  deleteViTri,
  fetchKiemKe,
  fetchKiemKeList,
  fetchChuaVaoKe,
  fetchKeXem,
  fetchKeTonKho,
  KeTonKho,
  fetchTems,
  fetchTonKho,
  fetchViTri,
  fetchViTriOne,
  finishKiemKe,
  fmtDateTime,
  fmtQty,
  updateViTri,
  scanKiemKeNhieu,
  chuyenTemsNhieu,
  choMoi,
  ghepViTri,
  keCauTruc,
  startKiemKe,
  tachViTri,
  thuocKe,
  viTriKey,
  viTriText,
} from "./khoApi";
import { CODE } from "./khoFonts";
import { Qty } from "./KhoUi";
import { labelDateText } from "./temLabel";
import { AppBar, CARD, Chips, EmptyCard, ErrorBox, FOCUS, Go, IconTile, LOAI, Notify, Pill, SearchField, Sheet, Spinner, StatusPill, urlOfView, useCan } from "./KhoMobileUi";
import { ViTriPicker } from "./KhoMobileTem";
import { SoChips, TangOPicker } from "./KhoTangO";
import { BackButton, ConfirmButton, Entry, ManualAdd, MultiScanFrame, PendingHead, PendingRow, splitScanned, temIdOf, useKeQuetMoi, useTemCollector } from "./KhoMobileMulti";

// Trang kho trên điện thoại — phần theo VỊ TRÍ: Tồn kho (gộp theo mã / theo kệ), 1 mã, 1 kệ (đổi tên, xoá khi trống),
// Cất vào kệ và Kiểm kê: quét nhiều tem 1 lần (danh sách chờ → bấm xác nhận), chuyển tem lạ về ô đang kiểm ngay tại chỗ.

const TAB_SEG = "grid grid-cols-2 gap-1 rounded-2xl bg-[#E6EBE8] p-1";
const segBtn = (on: boolean) =>
  `min-h-10 rounded-xl text-[14.5px] font-semibold ${on ? "bg-white text-[#1A2420] shadow-[0_1px_3px_rgba(16,24,20,0.12)]" : "text-[#637069]"} ${FOCUS}`;

function viTriSub(v: ViTri) {
  if (!v.trongKho && !v.choNhap) return "Chưa có tem";
  return [v.trongKho ? `${v.trongKho} tem còn hàng` : "", v.choNhap ? `${v.choNhap} tem chờ nhập` : ""].filter(Boolean).join(", ");
}

// ─────────────────────────────── Thêm / sửa kệ ───────────────────────────────
// Tên kệ + số tầng / số ô (28/10/2026, không bắt buộc — bỏ trống = chưa khai, hàng nút lúc cất kệ theo số đang ghi trên tem).
type KeForm = { ten: string; soTang: number | null; soO: number | null };
function NameSheet({
  title,
  initial,
  cta,
  onSave,
  onClose,
}: {
  title: string;
  initial: KeForm;
  cta: string;
  onSave: (f: KeForm) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial.ten);
  const [soTang, setSoTang] = useState(initial.soTang);
  const [soO, setSoO] = useState(initial.soO);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSave({ ten: name, soTang, soO });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được");
      setBusy(false);
    }
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[14px] font-semibold">Tên kệ</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ví dụ K24"
            autoFocus={!initial.ten}
            className="w-full rounded-xl border border-[#D6DEDA] bg-white px-4 py-3.5 text-[16px] focus:border-[#1E7B4A] focus:outline-none"
          />
        </label>
        <SoChips label="Số tầng" max={Math.max(6, initial.soTang || 0)} value={soTang} onChange={setSoTang} color="#1E7B4A" />
        <SoChips label="Số ô mỗi tầng" max={Math.max(8, initial.soO || 0)} value={soO} onChange={setSoO} color="#1E7B4A" />
        <p className="text-[13.5px] text-[#637069]">
          {name.trim() || "Kệ"}: {soTang || soO ? [soTang && `${soTang} tầng`, soO && `mỗi tầng ${soO} ô`].filter(Boolean).join(", ") : "chưa khai tầng, ô"}
        </p>
        {error && <ErrorBox text={error} />}
        <button
          type="submit"
          disabled={!name.trim() || busy}
          className={`inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#1E7B4A] text-[16px] font-bold text-white disabled:opacity-45 ${FOCUS}`}
        >
          {busy && <IconLoader2 size={18} className="animate-spin" />} {cta}
        </button>
      </form>
    </Sheet>
  );
}

function ViTriRow({ v, onOpen, right }: { v: ViTri; onOpen: () => void; right?: React.ReactNode }) {
  return (
    <button type="button" onClick={onOpen} className={`${CARD} flex w-full items-center gap-3 p-3 text-left active:bg-[#F7F9F8] disabled:opacity-60 ${FOCUS}`}>
      <IconTile icon={IconMapPin} fg={LOAI.KIEMKE.fg} bg={LOAI.KIEMKE.bg} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-bold">{v.viTri}</span>
        <span className="block text-[12.5px] text-[#637069]">{viTriSub(v)}</span>
      </span>
      {right ?? <IconChevronRight size={17} className="shrink-0 text-[#B4BDB8]" aria-hidden />}
    </button>
  );
}

// ─────────────────────────────── Tồn kho ───────────────────────────────
// Nhớ ô tìm + bộ lọc khi bấm vào 1 mã rồi quay lại (trong lúc trang còn mở).
const tonKhoMemo = { q: "", trangThai: "trong-kho" as "trong-kho" | "cho-nhap" | "tat-ca", keQ: "", chuaQ: "", chuaNhom: "" };

export function TonKhoScreen({ by, go }: { by: "ma" | "ke" | "chua"; go: Go }) {
  return (
    <>
      <AppBar
        title="Tồn kho"
        sub={by === "ma" ? "Tìm theo mã, tên vật tư, kệ hoặc số PO" : by === "ke" ? "Các kệ, ô trong kho" : "Mã trong file tồn kho chưa có kệ"}
      />
      <main className="space-y-3 px-4 pt-1">
        <div role="tablist" className={TAB_SEG.replace("grid-cols-2", "grid-cols-3")}>
          {(
            [
              ["ma", "Theo mã"],
              ["ke", "Theo kệ"],
              ["chua", "Chưa vào kệ"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={by === k} onClick={() => by !== k && go({ name: "tonkho", by: k }, true)} className={segBtn(by === k)}>
              {label}
            </button>
          ))}
        </div>
        {by === "ma" ? <TheoMa go={go} /> : by === "ke" ? <TheoKe go={go} /> : <ChuaVaoKe />}
      </main>
    </>
  );
}

function TheoMa({ go }: { go: Go }) {
  const [q, setQ] = useState(tonKhoMemo.q);
  const [trangThai, setTrangThai] = useState(tonKhoMemo.trangThai);
  const [items, setItems] = useState<TonKhoItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    tonKhoMemo.q = q;
    tonKhoMemo.trangThai = trangThai;
    let alive = true;
    const t = setTimeout(
      () =>
        fetchTonKho({ q: q.trim(), trangThai })
          .then((r) => {
            if (!alive) return;
            setItems(r);
            setError(null);
          })
          .catch((e) => alive && setError(e instanceof Error ? e.message : "Không tải được tồn kho")),
      q ? 300 : 0
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, trangThai]);

  return (
    <>
      <SearchField value={q} onChange={setQ} placeholder="Mã, tên vật tư, kệ, số PO" />
      <Chips
        label="Lọc tồn kho"
        value={trangThai}
        onChange={setTrangThai}
        items={[
          { id: "trong-kho", label: "Còn hàng" },
          { id: "cho-nhap", label: "Chờ nhập kho" },
          { id: "tat-ca", label: "Tất cả" },
        ]}
      />
      {error && <ErrorBox text={error} />}
      {!items ? (
        !error && <Spinner />
      ) : !items.length ? (
        <EmptyCard>{q.trim() ? `Không có mã nào khớp "${q.trim()}".` : trangThai === "trong-kho" ? "Kho chưa có hàng. Quét tem ở mục Nhập kho để nhập." : "Chưa có tem nào."}</EmptyCard>
      ) : (
        <>
          <p className="px-0.5 text-[13px] text-[#637069]">{items.length >= 300 ? "Hiện 300 mã đầu tiên. Gõ thêm để tìm đúng mã." : `${items.length} mã`}</p>
          <ul className="space-y-2">
            {items.map((it) => (
              <li key={`${it.labelCode}|${it.dvt}`}>
                <button type="button" onClick={() => go({ name: "ma", code: it.labelCode })} className={`${CARD} flex w-full items-center gap-3 py-3 pl-3 pr-2 text-left active:bg-[#F7F9F8] ${FOCUS}`}>
                  <IconTile icon={IconPackage} fg={it.ton > 0 ? "#1E7B4A" : "#86928C"} bg={it.ton > 0 ? "#E5F3EB" : "#F1F4F2"} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold tracking-tight">{it.labelCode}</span>
                    <span className="block truncate text-[13px] text-[#637069]">{it.tenVatTu || "Chưa ghi tên vật tư"}</span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[12px] text-[#637069]">
                      <IconMapPin size={13} className="shrink-0" aria-hidden />
                      <span className="truncate">{it.viTris.join(", ") || "Chưa ghi vị trí"}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className={`${CODE} text-[22px] font-bold leading-none text-[#1A2420]`}>
                      {fmtQty(it.ton)} <span className="text-[13px] font-semibold text-[#637069]">{it.dvt}</span>
                    </span>
                    <span className="text-[12px] text-[#637069]">{it.temCon} tem còn hàng</span>
                    {it.choNhap > 0 && (
                      <Pill fg="#B45309" bg="#FDF0DC">
                        {it.choNhap} chờ nhập
                      </Pill>
                    )}
                  </span>
                  <IconChevronRight size={17} className="shrink-0 text-[#B4BDB8]" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

// Mã trong danh mục tồn kho chưa có vị trí (chưa có tem nằm trong kệ) — chỉ để xem; gán kệ khi in tem trên web hoặc cất kệ.
function ChuaVaoKe() {
  const [q, setQ] = useState(tonKhoMemo.chuaQ);
  const [nhom, setNhom] = useState(tonKhoMemo.chuaNhom);
  const [page, setPage] = useState<ChuaVaoKePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    tonKhoMemo.chuaQ = q;
    tonKhoMemo.chuaNhom = nhom;
    let alive = true;
    const t = setTimeout(
      () =>
        fetchChuaVaoKe({ q: q.trim(), nhom, limit: 100 })
          .then((r) => {
            if (!alive) return;
            setPage(r);
            setError(null);
          })
          .catch((e) => alive && setError(e instanceof Error ? e.message : "Không tải được danh sách")),
      q ? 300 : 0
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, nhom]);

  async function more() {
    if (!page || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await fetchChuaVaoKe({ q: q.trim(), nhom, limit: 100, offset: page.data.length });
      setPage((p) => (p ? { ...r, data: [...p.data, ...r.data] } : r));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải thêm được");
    } finally {
      setLoadingMore(false);
    }
  }

  const tatCa = (page?.nhoms || []).reduce((n, x) => n + x.n, 0);
  return (
    <>
      <SearchField value={q} onChange={setQ} placeholder="Mã, tên vật tư, NCU, màu" />
      <Chips
        label="Lọc nhóm vật tư"
        value={nhom}
        onChange={setNhom}
        items={[
          { id: "", label: `Tất cả${tatCa ? ` (${tatCa.toLocaleString("vi-VN")})` : ""}` },
          ...(page?.nhoms || []).map((x) => ({ id: x.nhom, label: `${tenNhomVt(x.nhom)} (${x.n.toLocaleString("vi-VN")})` })),
        ]}
      />
      {error && <ErrorBox text={error} />}
      {!page ? (
        !error && <Spinner />
      ) : !page.data.length ? (
        <EmptyCard>{q.trim() ? `Không có mã nào khớp "${q.trim()}".` : "Mọi mã trong file tồn kho đều đã có kệ."}</EmptyCard>
      ) : (
        <>
          <p className="px-0.5 text-[13px] text-[#637069]">
            {page.total.toLocaleString("vi-VN")} mã chưa vào kệ. Gán kệ khi in tem trên web, hoặc quét tem rồi cất vào kệ.
          </p>
          <ul className="space-y-2">
            {page.data.map((it) => (
              <ChuaVaoKeRow key={it.ma} it={it} />
            ))}
          </ul>
          {page.more && (
            <button
              type="button"
              onClick={more}
              disabled={loadingMore}
              className={`${CARD} flex min-h-12 w-full items-center justify-center gap-2 text-[14.5px] font-semibold text-[#1E7B4A] active:bg-[#F7F9F8] ${FOCUS}`}
            >
              {loadingMore ? "Đang tải…" : `Xem thêm (còn ${(page.total - page.data.length).toLocaleString("vi-VN")} mã)`}
            </button>
          )}
        </>
      )}
    </>
  );
}

function ChuaVaoKeRow({ it }: { it: ChuaVaoKeItem }) {
  const phu = [it.nccTen, it.mau].filter(Boolean).join(" · ");
  return (
    <li className={`${CARD} flex items-center gap-3 py-3 pl-3 pr-3`}>
      <IconTile icon={IconPackage} fg="#B45309" bg="#FDF0DC" size={44} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold tracking-tight">{it.ma}</span>
        <span className="block truncate text-[13px] text-[#637069]">{it.ten || "Chưa ghi tên vật tư"}</span>
        {phu && <span className="mt-0.5 block truncate text-[12px] text-[#637069]">{phu}</span>}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {it.soLuong != null && (
          <span className={`${CODE} text-[20px] font-bold leading-none text-[#1A2420]`}>
            {fmtQty(it.soLuong)} <span className="text-[13px] font-semibold text-[#637069]">{it.dvt}</span>
          </span>
        )}
        <span className="text-[12px] text-[#637069]">{it.soLo > 1 ? `${it.soLo} lô` : "1 lô"}</span>
        {it.temChuaCat > 0 && (
          <Pill fg="#B45309" bg="#FDF0DC">
            {it.temChuaCat} tem chưa cất
          </Pill>
        )}
      </span>
    </li>
  );
}

function TheoKe({ go }: { go: Go }) {
  const can = useCan();
  const [list, setList] = useState<ViTri[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState(tonKhoMemo.keQ);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    fetchViTri()
      .then(setList)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách vị trí"));
  }, []);
  const k = viTriKey(q);
  const shown = (list || []).filter((v) => !k || viTriKey(v.viTri).includes(k));
  return (
    <>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <SearchField
            value={q}
            onChange={(v) => {
              tonKhoMemo.keQ = v;
              setQ(v);
            }}
            placeholder="Tìm kệ"
          />
        </div>
        {can("ke") && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-[#1E7B4A] px-4 text-[14.5px] font-bold text-white active:bg-[#17643C] ${FOCUS}`}
        >
          <IconMapPinPlus size={19} /> Thêm
        </button>
        )}
      </div>
      {error && <ErrorBox text={error} />}
      {!list ? (
        !error && <Spinner />
      ) : !shown.length ? (
        <EmptyCard>{q.trim() ? `Không có kệ nào khớp "${q.trim()}".` : can("ke") ? "Chưa có vị trí nào. Bấm Thêm để tạo kệ đầu tiên." : "Chưa có vị trí nào."}</EmptyCard>
      ) : (
        <ul className="space-y-2">
          {shown.map((v) => (
            <li key={v.id}>
              <ViTriRow v={v} onOpen={() => go({ name: "ke", id: v.id })} />
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <NameSheet
          title="Thêm kệ"
          initial={{ ten: "", soTang: null, soO: null }}
          cta="Thêm kệ"
          onClose={() => setAdding(false)}
          onSave={async (f) => {
            const v = await createViTri(f.ten, f.soTang, f.soO);
            setAdding(false);
            go({ name: "ke", id: v.id });
          }}
        />
      )}
    </>
  );
}

// ─────────────────────────────── 1 mã trên tem ───────────────────────────────
export function MaScreen({ code, go, onBack }: { code: string; go: Go; onBack: () => void }) {
  const [tems, setTems] = useState<Tem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    fetchTems({ labelCode: code, limit: 1000 })
      .then((r) => setTems(r.data))
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách tem"));
  }, [code]);
  const active = (tems || []).filter((t) => t.status !== "HET");
  const shown = all ? tems || [] : active;
  const ton = (tems || []).reduce((n, t) => n + t.ton, 0);
  const dvt = tems?.[0]?.dvt || "";
  const viTris = [...new Set(active.map((t) => t.viTri).filter(Boolean))].sort();
  return (
    <>
      <AppBar title={code} sub={tems?.[0]?.tenVatTu || "Tồn kho theo mã"} onBack={onBack} />
      <main className="space-y-3 px-4 pb-10 pt-1">
        {error && <ErrorBox text={error} />}
        {!tems ? (
          !error && <Spinner />
        ) : !tems.length ? (
          <EmptyCard>Không có tem nào mã {code}.</EmptyCard>
        ) : (
          <>
            <div className={`${CARD} p-4`}>
              <div className="text-[13px] text-[#637069]">Tổng tồn</div>
              <Qty value={Math.round(ton * 1000) / 1000} unit={dvt} className="text-[40px] leading-none text-[#1A2420]" />
              <p className="mt-2 text-[14px] text-[#637069]">
                <b className="text-[#1A2420]">{tems.filter((t) => t.ton > 0).length}</b> tem còn hàng trên {tems.length} tem đã in
              </p>
              {viTris.length > 0 && (
                <p className="mt-1 flex items-start gap-1.5 text-[14px] text-[#637069]">
                  <IconMapPin size={16} className="mt-0.5 shrink-0" aria-hidden />
                  <span className="font-semibold text-[#1A2420]">{viTris.join(", ")}</span>
                </p>
              )}
            </div>
            <Chips
              label="Lọc tem"
              value={all ? "all" : "active"}
              onChange={(v) => setAll(v === "all")}
              items={[
                { id: "active", label: `Còn hàng, chờ nhập (${active.length})` },
                { id: "all", label: `Tất cả (${tems.length})` },
              ]}
            />
            {!shown.length ? (
              <EmptyCard>Tất cả tem của mã này đã xuất hết.</EmptyCard>
            ) : (
              <ul className={`${CARD} overflow-hidden`}>
                {shown.map((t, i) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => go({ name: "tem", id: t.id })} className={`flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[#F7F9F8] ${i ? "border-t border-[#EEF1EF]" : ""} ${FOCUS}`}>
                      <span className="min-w-0 flex-1">
                        <span className={`${CODE} block text-[19px] font-bold leading-tight text-black`}>{t.id}</span>
                        <span className="block truncate text-[12.5px] text-[#637069]">
                          Ngày tem {labelDateText(t.labelDate)}, {viTriText(t.viTri, t.ghiChuVt) || "chưa ghi vị trí"}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <Qty value={t.ton} unit={t.dvt} className="text-[19px] leading-none" />
                        <StatusPill status={t.status} />
                      </span>
                      <IconChevronRight size={17} className="shrink-0 text-[#B4BDB8]" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </>
  );
}

// ─────────────────────────────── 1 kệ ───────────────────────────────
// onLogin = chưa đăng nhập (quét QR kệ bằng camera thường / Zalo, 29/10/2026): xem kệ + tem trên kệ qua API công khai,
// không có nút cất kệ / kiểm kê / sửa / xoá (useCan đều false), nút đăng nhập ở cuối trang.
export function KeScreen({
  id,
  tang = null,
  o = null,
  go,
  onBack,
  notify,
  onLogin,
}: {
  id: string;
  // Mở từ tem dán tầng / ô (11/11/2026): chỉ hiện tem ở tầng / ô đó (bấm "Cả kệ" để xem hết); Cất tem vào chọn sẵn tầng, ô.
  tang?: number | null;
  o?: number | null;
  go: Go;
  onBack?: () => void;
  notify: Notify;
  onLogin?: () => void;
}) {
  const can = useCan();
  const khach = !!onLogin;
  const [ke, setKe] = useState<ViTri | null>(null);
  const [tems, setTems] = useState<Tem[] | null>(null);
  // Dòng danh mục tồn kho ghi ở kệ này (12/11/2026) — kệ nạp vị trí theo file kiểm kê mà tem chưa in lại / chưa cất vẫn
  // thấy được kệ có mã nào. Lỗi tải phần này không chặn trang (null = đang tải, [] = không có / lỗi).
  const [tonKho, setTonKho] = useState<KeTonKho[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [busy, setBusy] = useState<"kiemke" | "xoa" | null>(null);

  const load = useCallback(() => {
    const loi = (e: unknown) => setError(e instanceof Error ? e.message : "Không tải được vị trí");
    if (khach) {
      fetchKeXem(id)
        .then((r) => {
          setKe(r.ke);
          setTems(r.tems);
          setTonKho(r.tonKho);
          setError(null);
        })
        .catch(loi);
      return;
    }
    fetchKeTonKho(id)
      .then(setTonKho)
      .catch(() => setTonKho([]));
    fetchViTriOne(id)
      .then(async (v) => {
        setKe(v);
        const r = await fetchTems({ viTri: v.viTri, limit: 1000 });
        setTems(r.data.filter((t) => t.status !== "HET"));
        setError(null);
      })
      .catch(loi);
  }, [id, khach]);
  useEffect(() => {
    load();
  }, [load]);

  async function kiemKe() {
    if (!ke || busy) return;
    setBusy("kiemke");
    try {
      const p = await startKiemKe(ke.viTri);
      go({ name: "phien", id: p.id });
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không bắt đầu được phiên kiểm kê", "err");
      setBusy(null);
    }
  }
  async function xoa() {
    if (!ke || busy || !confirm(`Xoá vị trí ${ke.viTri} khỏi danh mục?`)) return;
    setBusy("xoa");
    try {
      await deleteViTri(ke.id);
      notify(`Đã xoá ${ke.viTri}.`);
      if (onBack) onBack();
      else go({ name: "home" }, true);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không xoá được vị trí", "err");
      setBusy(null);
    }
  }

  const empty = !!ke && !ke.trongKho && !ke.choNhap;
  // Tem đang ở đúng tầng / ô của tem vừa quét (không chọn ô = cả tầng).
  const [caKe, setCaKe] = useState(false);
  const cho = ke && tang ? ghepViTri(ke.viTri, tang, o) : null;
  const temCho = tang
    ? (tems || []).filter((t) => {
        const c = tachViTri(t.viTri);
        return c.tang === tang && (!o || c.o === o);
      })
    : null;
  const temHien = temCho && !caKe ? temCho : tems;
  return (
    <>
      <AppBar title={cho || ke?.viTri || "Vị trí kho"} sub={`Vị trí kho, mã ${id}`} onBack={onBack} />
      <main className="space-y-3 px-4 pb-10 pt-1">
        {error && <ErrorBox text={error} />}
        {!ke ? (
          !error && <Spinner />
        ) : (
          <>
            <div className={`${CARD} flex items-center gap-3 p-4`}>
              <IconTile icon={IconMapPin} fg={LOAI.KIEMKE.fg} bg={LOAI.KIEMKE.bg} size={48} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5">
                  <span className={`${CODE} text-[30px] font-bold leading-none text-[#1A2420]`}>{ke.trongKho}</span>
                  <span className="text-[15px] font-semibold text-[#637069]">tem còn hàng</span>
                </div>
                <div className="mt-1 text-[13px] text-[#637069]">{ke.choNhap ? `${ke.choNhap} tem in rồi, chờ nhập kho` : "Không có tem chờ nhập"}</div>
                {!!tonKho?.length && <div className="text-[13px] font-semibold text-[#1A2420]">{tonKho.length} mã trong danh sách tồn kho</div>}
                <div className="text-[13px] text-[#637069]">{keCauTruc(ke)}</div>
              </div>
            </div>
            <TangOChon
              ke={ke}
              tems={tems || []}
              rows={tonKho || []}
              tang={caKe ? null : tang}
              o={caKe ? null : o}
              onChon={(t, oo) => go({ name: "ke", id: ke.id, tang: t, o: oo })}
            />
            {(can("chuyen") || can("kiemke")) && (
            <div className={`grid gap-3 ${can("chuyen") && can("kiemke") ? "grid-cols-2" : "grid-cols-1"}`}>
              {can("chuyen") && (
              <button
                type="button"
                onClick={() => go({ name: "catke", id: ke.id, tang, o })}
                className={`inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-[#6B46C1] px-2 text-[15.5px] font-bold text-white active:bg-[#5A3AA6] ${FOCUS}`}
              >
                <IconArrowsTransferDown size={20} /> Cất tem vào
              </button>
              )}
              {can("kiemke") && (
              <button
                type="button"
                onClick={kiemKe}
                disabled={!!busy}
                className={`inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-[#C9D8F2] bg-[#E7EEFA] px-2 text-[15.5px] font-bold text-[#2F5FB3] active:bg-[#DCE6F8] disabled:opacity-60 ${FOCUS}`}
              >
                {busy === "kiemke" ? <IconLoader2 size={19} className="animate-spin" /> : <IconChecklist size={20} />} Kiểm kê kệ
              </button>
              )}
            </div>
            )}

            {cho && tems ? (
              <div className={`${TAB_SEG} mt-2`} role="tablist" aria-label="Xem tem">
                <button type="button" role="tab" aria-selected={!caKe} onClick={() => setCaKe(false)} className={segBtn(!caKe)}>
                  {cho.slice(ke.viTri.length).trim()} ({temCho?.length || 0} tem)
                </button>
                <button type="button" role="tab" aria-selected={caKe} onClick={() => setCaKe(true)} className={segBtn(caKe)}>
                  Cả kệ {ke.viTri} ({tems.length} tem)
                </button>
              </div>
            ) : (
              <h2 className="px-0.5 pt-2 text-[17px] font-bold">Tem ở kệ này</h2>
            )}
            {!temHien ? (
              <Spinner />
            ) : !temHien.length ? (
              <EmptyCard>
                {cho && !caKe
                  ? `Chưa có tem nào ghi ở ${cho}.${can("chuyen") ? " Bấm Cất tem vào rồi quét QR trên tem để xếp hàng vào đây." : ""}`
                  : tonKho?.length
                    ? `Chưa có tem nào cất vào kệ.${can("chuyen") ? " Bấm Cất tem vào rồi quét QR trên tem để xếp vào kệ." : ""} Vật tư của kệ theo danh sách tồn kho xem ở dưới.`
                    : can("chuyen")
                      ? "Kệ đang trống. Bấm Cất tem vào rồi quét QR trên tem để xếp hàng vào kệ."
                      : "Kệ đang trống."}
              </EmptyCard>
            ) : (
              <ul className={`${CARD} overflow-hidden`}>
                {temHien.map((t, i) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => go({ name: "tem", id: t.id })} className={`flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[#F7F9F8] ${i ? "border-t border-[#EEF1EF]" : ""} ${FOCUS}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-bold tracking-tight">
                          {t.labelCode} <span className="text-[13px] font-semibold text-[#637069]">{t.id}</span>
                        </span>
                        <span className="block truncate text-[12.5px] text-[#637069]">{t.tenVatTu || `Ngày tem ${labelDateText(t.labelDate)}`}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <Qty value={t.ton} unit={t.dvt} className="text-[18px] leading-none" />
                        {t.status === "CHUA_NHAP" && <StatusPill status={t.status} />}
                      </span>
                      <IconChevronRight size={17} className="shrink-0 text-[#B4BDB8]" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {!!tonKho?.length && (
              <KeTonKhoList
                rows={tonKho}
                tems={tems || []}
                cho={cho && !caKe ? cho : null}
                tang={caKe ? null : tang}
                o={caKe ? null : o}
                onOpen={khach ? undefined : (ma) => go({ name: "ma", code: ma })}
              />
            )}

            {khach && (
              <div className="pt-3">
                <button
                  type="button"
                  onClick={onLogin}
                  className={`min-h-[54px] w-full rounded-2xl border-2 border-[#1E7B4A] bg-white text-[16px] font-bold text-[#1E7B4A] active:bg-[#F1F4F2] ${FOCUS}`}
                >
                  Đăng nhập để cất kệ hoặc kiểm kê
                </button>
              </div>
            )}

            {can("ke") && (
            <>
            <div className="grid grid-cols-2 gap-3 pt-3">
              <button
                type="button"
                onClick={() => setRenaming(true)}
                className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[#D6DEDA] bg-white text-[15px] font-semibold active:bg-[#F1F4F2] ${FOCUS}`}
              >
                <IconPencil size={18} /> Sửa kệ
              </button>
              <button
                type="button"
                onClick={xoa}
                disabled={!empty || !!busy}
                className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[#F3C9A8] bg-white text-[15px] font-semibold text-[#C2410C] active:bg-[#FFF5EC] disabled:border-[#E4E9E6] disabled:text-[#9AA59F] ${FOCUS}`}
              >
                {busy === "xoa" ? <IconLoader2 size={18} className="animate-spin" /> : <IconTrash size={18} />} Xoá vị trí
              </button>
            </div>
            {!empty && <p className="px-1 text-center text-[12.5px] text-[#637069]">Chỉ xoá được khi kệ không còn tem. Chuyển tem sang kệ khác trước.</p>}
            </>
            )}
          </>
        )}
      </main>
      {renaming && ke && (
        <NameSheet
          title={`Sửa kệ ${ke.viTri}`}
          initial={{ ten: ke.viTri, soTang: ke.soTang, soO: ke.soO }}
          cta="Lưu"
          onClose={() => setRenaming(false)}
          onSave={async (f) => {
            const r = await updateViTri(ke.id, { ten: f.ten, soTang: f.soTang, soO: f.soO });
            setRenaming(false);
            notify(r.canhBao || `Đã lưu ${r.data.viTri}.`, r.canhBao ? "err" : "ok");
            load();
          }}
        />
      )}
    </>
  );
}

// Kệ có mấy tầng / tầng có mấy ô (12/11/2026): xem cả kệ → ô to mỗi tầng (số mã theo danh sách tồn kho + số tem), bấm mở
// tầng đó; đang xem 1 tầng → hàng ô (Cả tầng, Ô1, Ô2…) bấm xem riêng từng ô. Số tầng / ô = số đã khai ở "Sửa kệ", chưa khai
// thì lấy số lớn nhất đang ghi trên tem / danh sách tồn kho.
function TangOChon({
  ke,
  tems,
  rows,
  tang,
  o,
  onChon,
}: {
  ke: ViTri;
  tems: Tem[];
  rows: KeTonKho[];
  tang: number | null;
  o: number | null;
  onChon: (tang: number, o: number | null) => void;
}) {
  // Đếm theo khoá "t" (cả tầng) và "t/o" (1 ô).
  const dem = new Map<string, { ma: number; tem: number }>();
  const oMaxTang = new Map<number, number>();
  let tangMax = Math.max(ke.soTang || 0, ke.tangMax || 0);
  const cong = (viTri: string, loai: "ma" | "tem") => {
    const c = tachViTri(viTri);
    if (!c.tang) return;
    tangMax = Math.max(tangMax, c.tang);
    if (c.o) oMaxTang.set(c.tang, Math.max(oMaxTang.get(c.tang) || 0, c.o));
    for (const k of [`${c.tang}`, c.o ? `${c.tang}/${c.o}` : ""]) {
      if (!k) continue;
      const v = dem.get(k) || { ma: 0, tem: 0 };
      v[loai]++;
      dem.set(k, v);
    }
  };
  rows.forEach((r) => cong(r.viTri, "ma"));
  tems.forEach((t) => cong(t.viTri, "tem"));
  if (ke.soTang) tangMax = ke.soTang;
  if (!tangMax) return null;
  const so = (k: string) => dem.get(k) || { ma: 0, tem: 0 };
  const dong = (v: { ma: number; tem: number }) => [rows.length ? `${v.ma} mã` : "", `${v.tem} tem`].filter(Boolean);

  if (!tang) {
    return (
      <section className="space-y-2 pt-1" aria-label="Các tầng của kệ">
        <h2 className="px-0.5 text-[17px] font-bold">Kệ này có {tangMax} tầng</h2>
        <div className="grid grid-cols-2 gap-2.5">
          {Array.from({ length: tangMax }, (_, i) => i + 1).map((t) => {
            const v = so(`${t}`);
            const trong = !v.ma && !v.tem;
            return (
              <button
                key={t}
                type="button"
                onClick={() => onChon(t, null)}
                className={`${CARD} flex min-h-[84px] items-center gap-2 px-4 py-3 text-left active:bg-[#F7F9F8] ${FOCUS}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-bold text-[#1A2420]">Tầng {t}</span>
                  {trong ? (
                    <span className="block text-[13px] text-[#9AA59F]">Trống</span>
                  ) : (
                    dong(v).map((s) => (
                      <span key={s} className="block text-[13px] text-[#637069]">
                        {s}
                      </span>
                    ))
                  )}
                </span>
                <IconChevronRight size={18} className="shrink-0 text-[#B4BDB8]" aria-hidden />
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  const oMax = ke.soO || oMaxTang.get(tang) || 0;
  if (!oMax) return null;
  const chip = (on: boolean) =>
    `flex min-h-[52px] min-w-[68px] flex-col items-center justify-center rounded-xl border px-3 py-1.5 text-center ${
      on ? "border-[#1E7B4A] bg-[#1E7B4A] text-white" : "border-[#D6DEDA] bg-white text-[#1A2420] active:bg-[#F1F4F2]"
    } ${FOCUS}`;
  const nho = (on: boolean) => `text-[12px] ${on ? "text-white/85" : "text-[#637069]"}`;
  const vT = so(`${tang}`);
  return (
    <section className="space-y-2 pt-1" aria-label={`Các ô của tầng ${tang}`}>
      <h2 className="px-0.5 text-[17px] font-bold">
        Tầng {tang} có {oMax} ô
      </h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!o} onClick={() => onChon(tang, null)} className={chip(!o)}>
          <span className="text-[15px] font-bold">Cả tầng</span>
          <span className={nho(!o)}>{dong(vT)[0]}</span>
        </button>
        {Array.from({ length: oMax }, (_, i) => i + 1).map((x) => {
          const v = so(`${tang}/${x}`);
          const on = o === x;
          return (
            <button key={x} type="button" aria-pressed={on} onClick={() => onChon(tang, x)} className={chip(on)}>
              <span className="text-[15px] font-bold">Ô{x}</span>
              <span className={nho(on)}>{dong(v)[0]}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// Vật tư của kệ theo danh sách tồn kho (12/11/2026): mỗi dòng = 1 mã, tầng / ô, số lượng ghi trong danh mục. Mã chưa có tem
// nằm trên kệ thì gắn "Chưa có tem" (tem cũ đã về 0 / tem in lại chưa cất). Mở từ tem tầng / ô thì chỉ hiện tầng / ô đó.
const KE_TK_TRANG = 100;
function KeTonKhoList({
  rows,
  tems,
  cho,
  tang,
  o,
  onOpen,
}: {
  rows: KeTonKho[];
  tems: Tem[];
  cho: string | null;
  tang: number | null;
  o: number | null;
  onOpen?: (ma: string) => void;
}) {
  const [q, setQ] = useState("");
  const [n, setN] = useState(KE_TK_TRANG);
  const coTem = new Set(tems.map((t) => t.labelCode));
  const theoCho = tang
    ? rows.filter((r) => {
        const c = tachViTri(r.viTri);
        return c.tang === tang && (!o || c.o === o);
      })
    : rows;
  const k = q.trim().toUpperCase();
  const shown = k ? theoCho.filter((r) => `${r.ma} ${r.ten} ${r.mau} ${r.viTri}`.toUpperCase().includes(k)) : theoCho;
  const chuaTem = theoCho.filter((r) => !coTem.has(r.ma)).length;
  return (
    <section className="space-y-2 pt-3">
      <div className="px-0.5">
        <h2 className="text-[17px] font-bold">
          Vật tư theo danh sách tồn kho{cho ? ` ở ${cho}` : ""} ({theoCho.length} mã)
        </h2>
        <p className="text-[13px] text-[#637069]">
          Theo file tồn kho / kiểm kê đã nạp lên web.{chuaTem ? ` ${chuaTem} mã chưa có tem trên kệ.` : ""}
        </p>
      </div>
      {theoCho.length > 15 && (
        <SearchField
          value={q}
          onChange={(v) => {
            setQ(v);
            setN(KE_TK_TRANG);
          }}
          placeholder="Tìm mã, tên, màu, tầng ô"
        />
      )}
      {!shown.length ? (
        <EmptyCard>{k ? `Không có mã nào khớp "${q.trim()}".` : `Danh sách tồn kho không có mã nào ở ${cho}.`}</EmptyCard>
      ) : (
        <ul className={`${CARD} overflow-hidden`}>
          {shown.slice(0, n).map((r, i) => {
            const c = tachViTri(r.viTri);
            const cho1 = ghepViTri("", c.tang, c.o) || "Chưa ghi tầng, ô";
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold tracking-tight">
                    {r.ma} <span className="text-[13px] font-semibold text-[#637069]">{cho1}</span>
                  </span>
                  <span className="block truncate text-[12.5px] text-[#637069]">{[r.ten, r.mau].filter(Boolean).join(", ") || "—"}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <Qty value={r.soLuong} unit={r.dvt} className="text-[17px] leading-none" />
                  {!coTem.has(r.ma) && (
                    <Pill fg="#9A5B00" bg="#FFF3DC">
                      Chưa có tem
                    </Pill>
                  )}
                </span>
              </>
            );
            const cls = `flex w-full items-center gap-3 px-4 py-3 text-left ${i ? "border-t border-[#EEF1EF]" : ""}`;
            return (
              <li key={r.id}>
                {onOpen ? (
                  <button type="button" onClick={() => onOpen(r.ma)} className={`${cls} active:bg-[#F7F9F8] ${FOCUS}`}>
                    {body}
                    <IconChevronRight size={17} className="shrink-0 text-[#B4BDB8]" aria-hidden />
                  </button>
                ) : (
                  <div className={cls}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {shown.length > n && (
        <button
          type="button"
          onClick={() => setN((x) => x + KE_TK_TRANG)}
          className={`min-h-12 w-full rounded-2xl border border-[#D6DEDA] bg-white text-[15px] font-semibold active:bg-[#F1F4F2] ${FOCUS}`}
        >
          Hiện thêm ({shown.length - n} mã nữa)
        </button>
      )}
    </section>
  );
}

// ─────────────────────────────── Cất vào kệ ───────────────────────────────
type Moved = { tem: Tem; from: string; to: string };

// Quét QR kệ (hoặc chọn kệ) rồi lia camera qua các tem: tem đọc được vào danh sách chờ, bấm "Cất N tem vào Kệ X" mới lưu.
export function CatKeScreen({
  id,
  tang: tang0 = null,
  o: o0 = null,
  onBack,
  notify,
}: {
  id: string | null;
  tang?: number | null;
  o?: number | null;
  onBack: () => void;
  notify: Notify;
}) {
  const [target, setTarget] = useState<ViTri | null>(null);
  const [loadingTarget, setLoadingTarget] = useState(!!id);
  const [picking, setPicking] = useState(false);
  const [moved, setMoved] = useState<Moved[]>([]);
  const [busy, setBusy] = useState(false);
  const col = useTemCollector();
  // QR kệ / tầng / ô còn nằm trong khung hình suốt lúc quét — chỉ lấy 1 lần mỗi lần tem vào khung.
  const keMoi = useKeQuetMoi();

  useEffect(() => {
    if (!id) return;
    fetchViTriOne(id)
      .then(setTarget)
      .catch((e) => notify(e instanceof Error ? e.message : "Không tìm thấy kệ", "err"))
      .finally(() => setLoadingTarget(false));
  }, [id, notify]);

  // Tầng / ô chọn 1 lần cho cả lượt cất (không bắt buộc); đổi kệ thì bỏ chọn. Mở từ tem tầng / ô thì chọn sẵn.
  const [tang, setTang] = useState<number | null>(tang0);
  const [o, setO] = useState<number | null>(o0);

  // Đổi kệ đích (kèm tầng / ô nếu quét tem tầng, ô): ghi vào địa chỉ trang (tải lại vẫn giữ) mà không dựng lại camera.
  const chooseTarget = (v: ViTri, t: number | null = null, so: number | null = null) => {
    setTarget(v);
    setTang(t);
    setO(so);
    setPicking(false);
    window.history.replaceState(null, "", urlOfView({ name: "catke", id: v.id, tang: t, o: so }));
  };

  function onResults(texts: string[]) {
    const { temIds, keScans } = splitScanned(texts);
    const ke = keMoi(keScans);
    // Tem kệ của đúng kệ đang cất → giữ nguyên; tem tầng / ô của kệ này → đổi tầng, ô; kệ khác → đổi kệ.
    if (ke && target && ke.id === target.id) {
      if (ke.tang && (ke.tang !== tang || ke.o !== o)) {
        chooseTarget(target, ke.tang, ke.o);
        notify(`Cất vào ${ghepViTri(target.viTri, ke.tang, ke.o)}.`);
      }
    } else if (ke && !(id && !target && ke.id === id)) {
      fetchViTriOne(ke.id)
        .then((v) => {
          chooseTarget(v, ke.tang, ke.o);
          notify(`Cất vào ${ghepViTri(v.viTri, ke.tang, ke.o)}. Lia camera qua các tem rồi bấm Cất.`);
        })
        .catch((e) => notify(e instanceof Error ? e.message : "Không tìm thấy kệ", "err"));
    }
    col.add(temIds);
  }

  const lineOf = (e: Entry): { tone: "ok" | "warn" | "wait"; note: string } => {
    if (e.error) return { tone: "warn", note: e.error };
    if (!e.tem) return { tone: "wait", note: "Đang tải thông tin tem" };
    const cho = target ? choMoi(e.tem.viTri, target.viTri, tang, o) : null;
    if (target && !cho) return { tone: "warn", note: `Đã ở ${e.tem.viTri} rồi, bỏ qua` };
    // Tem đã trong kệ này: chỗ mới giữ phần không chọn (tầng / ô cũ) → ghi rõ sẽ thành gì.
    if (target && cho && thuocKe(e.tem.viTri, target.viTri)) return { tone: "ok", note: `${e.tem.viTri} → ${cho}` };
    return { tone: "ok", note: e.tem.viTri ? `Đang ở ${e.tem.viTri}` : "Chưa có vị trí" };
  };
  const lines = col.entries.map((e) => ({ e, l: lineOf(e) }));
  const ready = lines.filter((x) => x.l.tone === "ok");
  const loading = lines.some((x) => x.l.tone === "wait");
  const markOf = (text: string): QrMark => {
    const tid = temIdOf(text);
    if (!tid) return "other";
    const x = lines.find((y) => y.e.id === tid);
    if (x) return x.l.tone === "warn" ? "warn" : "ok";
    return col.isHandled(tid) ? "done" : "ok";
  };

  async function submit() {
    if (!target || !ready.length || busy) return;
    setBusy(true);
    try {
      const r = await chuyenTemsNhieu(
        ready.map((x) => x.e.id),
        { viTriId: target.id, tang, o }
      );
      col.drop(r.moved.map((m) => m.tem.id));
      r.skipped.forEach((s) => col.patch(s.temId, { error: s.reason }));
      setMoved((prev) => [...r.moved.map((m) => ({ ...m, to: m.tem.viTri || r.to })), ...prev].slice(0, 100));
      notify(`Đã cất ${r.moved.length} tem vào ${r.to}${r.skipped.length ? `. ${r.skipped.length} tem không cất được, xem lý do trong danh sách` : ""}.`, r.moved.length ? "ok" : "err");
      // Số tầng / ô của kệ có thể vừa tăng (nút "+") — tải lại để hàng nút đúng số mới.
      if (tang || o) fetchViTriOne(target.id).then(setTarget).catch(() => {});
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không cất được tem. Kiểm tra mạng rồi bấm lại.", "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <MultiScanFrame
        onResults={onResults}
        markOf={markOf}
        paused={busy || picking}
        top={
          <>
            <BackButton onBack={onBack} />
            <span className="rounded-full bg-[#6B46C1] px-3.5 py-1.5 text-[15px] font-bold">Cất vào kệ</span>
          </>
        }
        hint={!target ? "Quét QR dán ở kệ trước" : col.entries.length ? "" : "Lia camera qua các tem, đọc được nhiều tem một lúc"}
        footer={
          <ConfirmButton
            label={
              !target
                ? "Quét QR kệ hoặc chọn kệ"
                : ready.length
                  ? `Cất ${ready.length} tem vào ${ghepViTri(target.viTri, tang, o)}`
                  : `Quét tem để cất vào ${ghepViTri(target.viTri, tang, o)}`
            }
            color="#6B46C1"
            disabled={!target || !ready.length || loading}
            busy={busy}
            onClick={submit}
          />
        }
      >
        {target ? (
          <div className={`${CARD} space-y-3 p-3`}>
            <div className="flex items-center gap-3">
              <IconTile icon={IconMapPin} fg="#6B46C1" bg="#EFE9FB" size={44} />
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] text-[#637069]">Đang cất vào</div>
                <div className="truncate text-[20px] font-bold leading-tight">{target.viTri}</div>
              </div>
              <button type="button" onClick={() => setPicking(true)} className={`min-h-10 shrink-0 rounded-full border border-[#D6DEDA] bg-white px-4 text-[14px] font-semibold ${FOCUS}`}>
                Đổi kệ
              </button>
            </div>
            <TangOPicker
              key={target.id}
              ke={target}
              tang={tang}
              o={o}
              onChange={(t, v) => {
                setTang(t);
                setO(v);
              }}
              color="#6B46C1"
            />
          </div>
        ) : loadingTarget ? (
          <Spinner />
        ) : (
          <div className={`${CARD} p-4 text-center`}>
            <p className="text-[16px] font-bold">Quét QR dán ở kệ</p>
            <p className="mt-1 text-[13.5px] text-[#637069]">Sau đó lia camera qua các tem, xem danh sách rồi bấm Cất.</p>
            <button
              type="button"
              onClick={() => setPicking(true)}
              className={`mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#6B46C1] px-5 text-[15px] font-bold text-white active:bg-[#5A3AA6] ${FOCUS}`}
            >
              <IconMapPin size={18} /> Chọn kệ
            </button>
          </div>
        )}
        <PendingHead count={col.entries.length} onClear={() => col.drop(col.entries.map((e) => e.id))} label="Tem chờ cất" />
        {col.entries.length === 0 ? (
          <p className={`${CARD} px-4 py-4 text-[14px] text-[#637069]`}>Tem đọc được sẽ vào đây. Bỏ tem quét nhầm bằng nút ✕, rồi bấm Cất ở dưới.</p>
        ) : (
          <ul className={`${CARD} divide-y divide-[#EEF1EF] overflow-hidden`}>
            {lines.map(({ e, l }) => (
              <PendingRow key={e.id} e={e} tone={l.tone} note={l.note} onRemove={() => col.drop([e.id])} />
            ))}
          </ul>
        )}
        <ManualAdd onAdd={(tid) => col.add([tid], true)} notify={notify} />
        {moved.length > 0 && (
          <section>
            <h2 className="mb-2 px-0.5 text-[15px] font-bold">Đã cất {moved.length} tem</h2>
            <ul className={`${CARD} divide-y divide-[#EEF1EF] overflow-hidden`}>
              {moved.map((m, i) => (
                <li key={`${m.tem.id}-${i}`} className="flex items-center gap-3 px-4 py-2.5">
                  <IconCheck size={19} stroke={3} className="shrink-0 text-[#6B46C1]" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold tracking-tight">
                      {m.tem.labelCode} <span className="text-[13px] font-semibold text-[#637069]">{m.tem.id}</span>
                    </div>
                    <div className="truncate text-[12.5px] text-[#637069]">
                      {m.from ? `Từ ${m.from}` : "Trước chưa có vị trí"} sang {m.to}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </MultiScanFrame>

      {picking && (
        <Sheet title="Chọn kệ để cất tem" onClose={() => setPicking(false)}>
          <ViTriPicker current={target?.viTri} onPick={chooseTarget} />
        </Sheet>
      )}
    </>
  );
}

// ─────────────────────────────── Kiểm kê ───────────────────────────────
export function KiemKeHome({ onBack, go, notify }: { onBack: () => void; go: Go; notify: Notify }) {
  const can = useCan();
  const [viTri, setViTri] = useState<ViTri[] | null>(null);
  const [open, setOpen] = useState<KiemKePhien[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    Promise.all([fetchViTri(), fetchKiemKeList()])
      .then(([v, list]) => {
        setViTri(v);
        setOpen(list.filter((p) => p.status === "OPEN"));
      })
      .catch((e) => {
        setViTri([]);
        notify(e instanceof Error ? e.message : "Không tải được danh sách vị trí", "err");
      });
  }, [notify]);
  useEffect(() => {
    load();
  }, [load]);

  async function start(v: string) {
    if (busy) return;
    setBusy(v);
    try {
      const p = await startKiemKe(v);
      go({ name: "phien", id: p.id });
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không bắt đầu được phiên kiểm kê", "err");
    } finally {
      setBusy(null);
    }
  }

  const k = viTriKey(q);
  const shown = (viTri || []).filter((v) => !k || viTriKey(v.viTri).includes(k));
  return (
    <>
      <AppBar title="Kiểm kê" sub="Chọn vị trí để bắt đầu quét" onBack={onBack} />
      <main className="space-y-5 px-4 pb-12 pt-2">
        {open.length > 0 && (
          <section>
            <h2 className="mb-2.5 px-0.5 text-[17px] font-bold">Đang kiểm dở</h2>
            <ul className="space-y-2">
              {open.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => go({ name: "phien", id: p.id })}
                    className={`${CARD} relative flex w-full items-center gap-3 overflow-hidden py-3 pl-4 pr-3 text-left active:bg-[#F7F9F8] ${FOCUS}`}
                  >
                    <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-[#E59A2F]" />
                    <IconTile icon={IconClipboardList} fg="#B45309" bg="#FDF0DC" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[16px] font-bold">{p.viTri}</div>
                      <div className="text-[12.5px] text-[#637069]">
                        {p.empName} bắt đầu lúc {fmtDateTime(p.createdAt)}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#FDF0DC] px-3 py-1.5 text-[13px] font-bold text-[#B45309]">Tiếp tục</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="space-y-2.5">
          <div className="flex items-end justify-between gap-3 px-0.5">
            <div>
              <h2 className="text-[17px] font-bold">Vị trí kho</h2>
              <p className="mt-0.5 text-[13px] text-[#637069]">Danh sách tem phải có được chốt lúc bắt đầu; nhập xuất trong lúc đếm không làm lệch kết quả.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <SearchField value={q} onChange={setQ} placeholder="Tìm kệ" />
            </div>
            {can("ke") && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl border border-[#D6DEDA] bg-white px-4 text-[14.5px] font-bold text-[#1E7B4A] active:bg-[#F1F4F2] ${FOCUS}`}
            >
              <IconMapPinPlus size={19} /> Thêm
            </button>
            )}
          </div>
          {!viTri ? (
            <Spinner />
          ) : !shown.length ? (
            <EmptyCard>{q.trim() ? `Không có kệ nào khớp "${q.trim()}".` : can("ke") ? "Chưa có vị trí nào. Bấm Thêm để tạo kệ." : "Chưa có vị trí nào."}</EmptyCard>
          ) : (
            <ul className="space-y-2">
              {shown.map((v) => (
                <li key={v.id}>
                  <ViTriRow
                    v={v}
                    onOpen={() => start(v.viTri)}
                    right={
                      busy === v.viTri ? (
                        <IconLoader2 size={20} className="mr-2 animate-spin text-[#637069]" />
                      ) : (
                        <span className="shrink-0 rounded-full bg-[#E5F3EB] px-3 py-1.5 text-[13px] font-bold text-[#1E7B4A]">Bắt đầu</span>
                      )
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      {adding && (
        <NameSheet
          title="Thêm kệ"
          initial={{ ten: q, soTang: null, soO: null }}
          cta="Thêm kệ"
          onClose={() => setAdding(false)}
          onSave={async (f) => {
            const v = await createViTri(f.ten, f.soTang, f.soO);
            setAdding(false);
            setQ("");
            notify(`Đã thêm ${v.viTri}.`);
            load();
          }}
        />
      )}
    </>
  );
}

export function PhienScreen({ id, onBack, notify }: { id: string; onBack: () => void; notify: Notify }) {
  const canEdit = useCan()("kiemke");
  const [detail, setDetail] = useState<KiemKeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [tab, setTab] = useState<"scanned" | "missing">("scanned");
  const col = useTemCollector();
  // Tầng / ô đang đếm (28/10/2026, không bắt buộc): tem thuộc kệ này quét được sẽ ghi lại chỗ theo đó.
  const [keRow, setKeRow] = useState<ViTri | null>(null);
  const [tang, setTang] = useState<number | null>(null);
  const [o, setO] = useState<number | null>(null);

  const load = useCallback(() => {
    fetchKiemKe(id)
      .then(setDetail)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được phiên kiểm kê"));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  const keTen = detail?.viTri;
  const loadKe = useCallback(() => {
    if (!keTen) return;
    fetchViTri()
      .then((list) => setKeRow(list.find((v) => viTriKey(v.viTri) === viTriKey(keTen)) || null))
      .catch(() => {});
  }, [keTen]);
  useEffect(() => {
    loadKe();
  }, [loadKe]);

  const scannedIds = new Set((detail?.scanned || []).map((s) => s.id));
  const missingIds = new Set((detail?.missing || []).map((m) => m.id));
  const lineOf = (e: Entry): { tone: "ok" | "odd" | "warn" | "wait"; note: string } => {
    if (e.error) return { tone: "warn", note: e.error };
    if (!e.tem) return { tone: "wait", note: "Đang tải thông tin tem" };
    if (scannedIds.has(e.id)) return { tone: "warn", note: "Đã ghi trong lần kiểm kê này rồi, bỏ qua" };
    // Tem thuộc kệ này + đang chọn tầng / ô khác chỗ tem ghi → lúc Ghi sẽ ghi lại chỗ.
    const cho = detail && (tang || o) && thuocKe(e.tem.viTri, detail.viTri) ? choMoi(e.tem.viTri, detail.viTri, tang, o) : null;
    const doiCho = cho ? `${e.tem.viTri} → ${cho}` : "";
    if (missingIds.has(e.id)) return { tone: "ok", note: doiCho || e.tem.tenVatTu || "Thuộc kệ này" };
    // Tem ghi đúng kệ này nhưng không có trong danh sách phải có (chốt lúc bắt đầu, chỉ gồm tem còn tồn).
    if (detail && thuocKe(e.tem.viTri, detail.viTri)) {
      return { tone: "odd", note: [e.tem.ton > 0 ? "Cất vào sau lúc bắt đầu kiểm kê" : "Hết tồn, ngoài danh sách phải có", doiCho].filter(Boolean).join(". ") };
    }
    return { tone: "odd", note: `Lạ vị trí${e.tem.viTri ? `, tem ghi ở ${e.tem.viTri}` : ", tem chưa có vị trí"}` };
  };
  const lines = col.entries.map((e) => ({ e, l: lineOf(e) }));
  const ready = lines.filter((x) => x.l.tone === "ok" || x.l.tone === "odd");
  const loading = lines.some((x) => x.l.tone === "wait");
  const markOf = (text: string): QrMark => {
    const tid = temIdOf(text);
    if (!tid) return "other";
    const x = lines.find((y) => y.e.id === tid);
    if (x) return x.l.tone === "warn" || x.l.tone === "odd" ? "warn" : "ok";
    return col.isHandled(tid) || scannedIds.has(tid) ? "done" : "ok";
  };

  // Quét tem dán tầng / ô của kệ đang kiểm (11/11/2026) → đổi "Tầng, ô đang đếm"; tem kệ / tầng / ô của kệ khác → nhắc.
  const keMoi = useKeQuetMoi();
  function onResults(texts: string[]) {
    const { temIds, keScans } = splitScanned(texts);
    const ke = keMoi(keScans);
    if (ke && detail) {
      if (keRow && ke.id === keRow.id) {
        if (ke.tang && (ke.tang !== tang || ke.o !== o)) {
          setTang(ke.tang);
          setO(ke.o);
          notify(`Đang đếm ${ghepViTri(detail.viTri, ke.tang, ke.o)}.`);
        }
      } else if (keRow) notify(`QR này là của kệ khác, đang kiểm kê ${detail.viTri}.`, "err");
    }
    col.add(temIds);
  }

  async function ghi() {
    if (!detail || !ready.length || busy) return;
    setBusy(true);
    try {
      const ids = ready.map((x) => x.e.id);
      const truoc = new Map(ready.map((x) => [x.e.id, x.e.tem?.viTri || ""]));
      const r = await scanKiemKeNhieu(id, ids, tang, o);
      setDetail(r.detail);
      col.drop(ids);
      const dung = r.results.filter((x) => x.inExpected && !x.duplicate).length;
      const la = r.results.filter((x) => x.tem && !x.inExpected && !x.duplicate).length;
      const doi = r.results.filter((x) => x.tem && x.tem.viTri !== truoc.get(x.temId)).length;
      notify(`Đã ghi ${dung + la} tem: ${dung} đúng kệ${la ? `, ${la} lạ vị trí` : ""}${doi ? `. Ghi chỗ mới cho ${doi} tem` : ""}.`);
      if (doi) loadKe();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không ghi được. Kiểm tra mạng rồi bấm lại.", "err");
    } finally {
      setBusy(false);
    }
  }

  // Tem lạ vị trí đang nằm thật ở kệ này → sửa vị trí của tem về kệ đang kiểm (từng tem, hoặc tất cả 1 lần).
  async function moveHere(ids: string[]) {
    if (!detail || movingId || !ids.length) return;
    setMovingId(ids.length > 1 ? "*" : ids[0]);
    try {
      const r = await chuyenTemsNhieu(ids, keRow ? { viTriId: keRow.id, tang, o, phienId: id } : { viTri: detail.viTri, tang, o, phienId: id });
      notify(`Đã chuyển ${r.moved.length} tem về ${r.to}.`);
      load();
      if (tang || o) loadKe();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không chuyển được tem", "err");
    } finally {
      setMovingId(null);
    }
  }

  async function finish() {
    if (!detail || finishing) return;
    if (detail.missing.length && !confirm(`Còn ${detail.missing.length} tem chưa quét. Vẫn kết thúc kiểm kê?`)) return;
    setFinishing(true);
    try {
      setDetail(await finishKiemKe(id));
      notify("Đã kết thúc kiểm kê.");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không kết thúc được", "err");
    } finally {
      setFinishing(false);
    }
  }

  if (!detail) {
    return (
      <>
        <AppBar title="Kiểm kê" onBack={onBack} />
        <main className="px-4 pt-2">{error ? <ErrorBox text={error} /> : <Spinner />}</main>
      </>
    );
  }

  const isOpen = detail.status === "OPEN" && canEdit;
  const found = detail.scanned.filter((s) => s.inExpected).length;
  const extra = detail.scanned.length - found;
  const pct = detail.expectedCount ? Math.min(100, Math.round((found / detail.expectedCount) * 100)) : 0;
  const rows = tab === "scanned" ? detail.scanned : detail.missing;
  const oddIds = detail.scanned.filter((s) => !s.inExpected && !thuocKe(s.viTri, detail.viTri)).map((s) => s.id);

  const body = (
    <>
      <div className={`${CARD} p-4`}>
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className={`${CODE} text-[46px] font-bold leading-none text-[#1A2420]`}>
              {found}
              <span className="text-[27px] text-[#637069]">/{detail.expectedCount}</span>
            </div>
            <div className="mt-1 text-[13px] text-[#637069]">tem quét đúng vị trí</div>
          </div>
          <div className="space-y-0.5 text-right text-[14px] text-[#637069]">
            <div>
              Còn thiếu <b className={`${CODE} ml-1 text-[21px] text-[#C2410C]`}>{detail.missing.length}</b>
            </div>
            <div>
              Lạ vị trí <b className={`${CODE} ml-1 text-[21px] text-[#B45309]`}>{extra}</b>
            </div>
          </div>
        </div>
        <div className="mt-3.5 h-2 overflow-hidden rounded-full bg-[#E8EDEA]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ kiểm kê">
          <div className="h-full rounded-full bg-[#2E9461]" style={{ width: `${pct}%` }} />
        </div>
      </div>
      {isOpen && (
        <>
          <div className={`${CARD} p-4`}>
            <div className="mb-3 text-[15px] font-bold">Tầng, ô đang đếm</div>
            <TangOPicker
              ke={keRow || { viTri: detail.viTri, tangMax: 0, oMax: 0 }}
              tang={tang}
              o={o}
              onChange={(t, v) => {
                setTang(t);
                setO(v);
              }}
              color="#2F5FB3"
              ketQua={tang || o ? ghepViTri(detail.viTri, tang, o) : `${detail.viTri} (giữ chỗ đang ghi trên tem)`}
            />
          </div>
          <PendingHead count={col.entries.length} onClear={() => col.drop(col.entries.map((e) => e.id))} label="Tem chờ ghi" />
          {col.entries.length === 0 ? (
            <p className={`${CARD} px-4 py-4 text-[14px] text-[#637069]`}>Lia camera dọc kệ. Tem đọc được vào đây; bấm Ghi để lưu vào lần kiểm kê này.</p>
          ) : (
            <ul className={`${CARD} divide-y divide-[#EEF1EF] overflow-hidden`}>
              {lines.map(({ e, l }) => (
                <PendingRow key={e.id} e={e} tone={l.tone} note={l.note} onRemove={() => col.drop([e.id])} />
              ))}
            </ul>
          )}
          <ManualAdd onAdd={(tid) => col.add([tid], true)} notify={notify} />
          {oddIds.length > 1 && (
            <button
              type="button"
              onClick={() => moveHere(oddIds)}
              disabled={!!movingId}
              className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#6B46C1] px-4 text-[15px] font-bold text-white active:bg-[#5A3AA6] disabled:opacity-60 ${FOCUS}`}
            >
              {movingId === "*" ? <IconLoader2 size={18} className="animate-spin" /> : <IconArrowsTransferDown size={18} />} Chuyển {oddIds.length} tem lạ về {ghepViTri(detail.viTri, tang, o)}
            </button>
          )}
        </>
      )}
      <div role="tablist" className={TAB_SEG}>
        {(
          [
            ["scanned", `Đã ghi (${detail.scanned.length})`],
            ["missing", `Chưa quét (${detail.missing.length})`],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={segBtn(tab === key)}>
            {label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="px-1 py-4 text-center text-[14px] text-[#637069]">{tab === "scanned" ? "Chưa ghi tem nào." : "Đã quét đủ tất cả tem."}</p>
      ) : (
        <ul className={`${CARD} overflow-hidden`}>
          {rows.map((t, i) => {
            const s = t as KiemKeDetail["scanned"][number];
            const odd = tab === "scanned" && !s.inExpected;
            const fixed = odd && thuocKe(t.viTri, detail.viTri);
            return (
              <li key={t.id} className={`px-4 py-2.5 ${i ? "border-t border-[#EEF1EF]" : ""} ${odd && !fixed ? "bg-[#FFF8EE]" : ""}`}>
                <div className="flex items-center gap-3">
                  {tab === "scanned" ? (
                    odd && !fixed ? (
                      <IconAlertTriangle size={19} className="shrink-0 text-[#B45309]" />
                    ) : (
                      <IconCheck size={19} stroke={3} className="shrink-0 text-[#1E7B4A]" />
                    )
                  ) : (
                    <span className="h-[18px] w-[18px] shrink-0 rounded-[4px] border-2 border-[#C2410C]/60" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold tracking-tight">
                      {t.labelCode || t.id} <span className="text-[13px] font-semibold text-[#637069]">{t.id}</span>
                    </div>
                    <div className={`truncate text-[12.5px] ${fixed ? "font-semibold text-[#6B46C1]" : "text-[#637069]"}`}>
                      {fixed ? `Lạ vị trí, đã chuyển về ${t.viTri}` : odd ? `Không thuộc vị trí này${t.viTri ? `, tem ghi ở ${t.viTri}` : ""}` : t.tenVatTu || ""}
                    </div>
                  </div>
                  <Qty value={t.ton} unit={t.dvt} className="text-[17px]" />
                </div>
                {odd && !fixed && isOpen && (
                  <button
                    type="button"
                    onClick={() => moveHere([t.id])}
                    disabled={!!movingId}
                    className={`ml-8 mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#6B46C1] px-4 text-[13.5px] font-bold text-white active:bg-[#5A3AA6] disabled:opacity-60 ${FOCUS}`}
                  >
                    {movingId === t.id ? <IconLoader2 size={16} className="animate-spin" /> : <IconArrowsTransferDown size={16} />} Chuyển về {ghepViTri(detail.viTri, tang, o)}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );

  if (!isOpen) {
    return (
      <div className="flex min-h-[100dvh] flex-col">
        <AppBar
          title={`Kiểm kê ${detail.viTri}`}
          sub={detail.status === "OPEN" ? "Đang kiểm kê (bạn chỉ được xem)" : `Đã kết thúc ${fmtDateTime(detail.finishedAt)}`}
          onBack={onBack}
        />
        <main className="flex-1 space-y-4 px-4 pb-8 pt-2">{body}</main>
      </div>
    );
  }
  return (
    <MultiScanFrame
      onResults={onResults}
      markOf={markOf}
      paused={busy || finishing}
      top={
        <>
          <BackButton onBack={onBack} />
          <span className="truncate rounded-full bg-[#2F5FB3] px-3.5 py-1.5 text-[15px] font-bold">Kiểm kê {detail.viTri}</span>
        </>
      }
      hint={col.entries.length ? "" : "Lia camera dọc kệ, đọc được nhiều tem một lúc"}
      footer={
        ready.length || loading ? (
          <ConfirmButton label={`Ghi ${ready.length} tem`} color="#2F5FB3" disabled={!ready.length || loading} busy={busy} onClick={ghi} />
        ) : (
          <button
            type="button"
            onClick={finish}
            disabled={finishing}
            className={`inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#2F5FB3] bg-white text-[16px] font-bold text-[#2F5FB3] active:bg-[#EEF3FB] disabled:opacity-50 ${FOCUS}`}
          >
            {finishing && <IconLoader2 size={18} className="animate-spin" />} Kết thúc kiểm kê
          </button>
        )
      }
    >
      {body}
    </MultiScanFrame>
  );
}
