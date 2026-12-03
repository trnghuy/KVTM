"use client";

import { useCallback, useEffect, useState } from "react";
import { IconArrowsTransferDown, IconChevronRight, IconDownload, IconLoader2, IconMapPin, IconMapPinPlus, IconUpload } from "@tabler/icons-react";
import QrCameraView from "./QrCameraView";
import {
  GiaoDich,
  MobileUser,
  Tem,
  TemDetail,
  ViTri,
  choMoi,
  chuyenTem,
  createViTri,
  fetchTem,
  fetchViTri,
  fmtDateTime,
  fmtQty,
  soLuot,
  mauHien,
  nccText,
  parseScannedKeChi,
  parseScannedTem,
  tenNgan,
  thuocKe,
  viTriKey,
} from "./khoApi";
import { CODE } from "./khoFonts";
import { ChiTietDong, conLai, dongTheoDoi, dongVatTu } from "./khoTemChiTiet";
import { Qty, SapCode, TemReplica } from "./KhoUi";
import { AppBar, CARD, ErrorBox, FOCUS, IconTile, LOAI, ManualInput, Notify, Pill, ScanMode, SearchField, Sheet, Spinner, StatusPill, useCan } from "./KhoMobileUi";
import { BackButton, ChooseTemSheet, ModeSwitch, resolveTems } from "./KhoMobileMulti";
import { TangOPicker } from "./KhoTangO";
import { XuatMotTem, XuatNgayScreen } from "./KhoMobileXuat";
import { NhapMotTem, NhapScanScreen } from "./KhoMobileNhap";

// Phần "1 tem" của trang kho trên điện thoại: bản sao tem + 4 trường thông tin (mã SAP, NCU, tên vật tư ngắn, PANTONE /
// màu), tồn, kệ, các mục Vật tư / Theo dõi / Cùng mã SAP (28/10/2026), lịch sử — 29/10/2026: ai quét QR cũng thấy đủ
// (camera thường / Zalo, chưa đăng nhập); Nhập / Xuất / Chuyển vị trí (chọn kệ rồi tầng / ô) chỉ thủ kho đã đăng nhập.
// Màn quét (Tra cứu từng tem; Nhập kho — KhoMobileNhap; Xuất ngay — KhoMobileXuat) và trang 1 tem mở từ QR (/kho?t=<mã>).

type TemAction = "nhap" | "xuat" | "chuyen";
const ACTION_TITLE: Record<TemAction, string> = { nhap: "Nhập kho", xuat: "Xuất kho", chuyen: "Chuyển vị trí" };

// Các trường như trên thẻ vật tư viết tay của kho — ai quét QR cũng thấy (chưa đăng nhập cũng vậy). 28/10/2026: tên vật tư
// ngắn (phần trước dấu "_"), màu có mã thì hiện mã PANTONE (đen / trắng giữ chữ), bỏ ngày nhập.
// 28/10/2026: dòng Nhà cung ứng không bao giờ trống (khách yêu cầu; mọi tem đã được điền NCU) — phòng khi trống thì ghi
// "Đang cập nhật".
function TemInfo({ tem }: { tem: Tem }) {
  const mau = mauHien(tem.mau, tem.tenVatTu);
  const ncu = nccText(tem.nhaCungCap, tem.nccMa);
  const rows: [string, React.ReactNode][] = [
    ["Nhà cung ứng", ncu || <span className="font-normal text-[#9AA59F]">Đang cập nhật</span>],
    ["Tên vật tư", tenNgan(tem.tenVatTu)],
    // file không ghi màu → "PANTONE: Chưa ghi", khớp tem in (chữ PANTONE + dòng trống để ghi tay)
    [mau.pantone || !mau.text ? "PANTONE" : "Màu", mau.text],
  ];
  return (
    <dl className={`${CARD} overflow-hidden`}>
      <div className="px-4 pb-3 pt-3.5">
        <dt className="text-[12.5px] text-[#637069]">Mã SAP</dt>
        <dd className="mt-1 text-[30px] leading-none text-black">
          <SapCode code={tem.labelCode} />
        </dd>
      </div>
      {rows.map(([k, v]) => (
        <div key={k} className="border-t border-[#EEF1EF] px-4 py-2.5">
          <dt className="text-[12.5px] text-[#637069]">{k}</dt>
          <dd className="mt-0.5 break-words text-[16px] font-semibold leading-snug">{v || <span className="font-normal text-[#9AA59F]">Chưa ghi</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

// Tồn + trạng thái + kệ. withName: kèm mã + tên vật tư — dùng khi đang mở ô Nhập / Xuất / Chuyển.
function TemFacts({ tem, withName = false }: { tem: Tem; withName?: boolean }) {
  return (
    <div className={`${CARD} p-4`}>
      {withName && (
        <div className="mb-3 border-b border-[#EEF1EF] pb-3">
          <div className="text-[24px] leading-none text-black">
            <SapCode code={tem.labelCode} />
          </div>
          {tem.tenVatTu && <div className="mt-1.5 text-[15px] font-semibold leading-snug">{tenNgan(tem.tenVatTu)}</div>}
        </div>
      )}
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[13px] text-[#637069]">Tồn kho</div>
          <Qty value={tem.ton} unit={tem.dvt} className="text-[40px] leading-none text-[#1A2420]" />
        </div>
        <StatusPill status={tem.status} />
      </div>
      <div className="mt-1 flex items-center gap-1.5 text-[14px] text-[#637069]">
        <IconMapPin size={16} className="shrink-0" aria-hidden />
        {tem.viTri ? <span className="font-semibold text-[#1A2420]">{tem.viTri}</span> : "Chưa ghi vị trí"}
        {tem.ghiChuVt && <span>– {tem.ghiChuVt}</span>}
      </div>
    </div>
  );
}

const TONE_DD = { warn: "font-semibold text-[#B45309]", muted: "font-normal text-[#8A958F]" };

function DongList({ rows, top }: { rows: ChiTietDong[]; top?: React.ReactNode }) {
  return (
    <dl className={`${CARD} overflow-hidden`}>
      {top}
      {rows.map((r, i) => (
        <div key={r.k} className={`flex items-start justify-between gap-4 px-4 py-2.5 text-[14px] ${i || top ? "border-t border-[#EEF1EF]" : ""}`}>
          <dt className="shrink-0 text-[#637069]">{r.k}</dt>
          <dd className={`min-w-0 break-words text-right ${r.tone ? TONE_DD[r.tone] : "font-semibold"}`}>{r.v}</dd>
        </div>
      ))}
    </dl>
  );
}

const SectionTitle = ({ children }: { children: React.ReactNode }) => <h3 className="px-1 pt-1 text-[17px] font-bold">{children}</h3>;

// Mục Vật tư + Theo dõi + Cùng mã SAP (28/10/2026) — nằm dưới các nút, phần trên trang giữ nguyên.
function TemSections({ tem, onOpenTem }: { tem: TemDetail; onOpenTem?: (id: string) => void }) {
  const bar = conLai(tem);
  const cung = tem.them?.cungMa;
  const tong = (cung?.tems || []).reduce((s, t) => s + t.ton, 0);
  const khac = cung ? cung.tems.length + cung.het + cung.choNhap : 0;
  return (
    <>
      <SectionTitle>Vật tư</SectionTitle>
      <DongList rows={dongVatTu(tem)} />
      <SectionTitle>Theo dõi</SectionTitle>
      <DongList
        rows={dongTheoDoi(tem)}
        top={
          bar && (
            <div className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3 text-[14px]">
                <span className="text-[#637069]">Còn lại</span>
                <b className={`${CODE} text-[18px]`}>{bar.pct}%</b>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#E8EDEA]" role="progressbar" aria-valuenow={bar.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Còn lại so với đã nhập">
                <div className="h-full rounded-full bg-[#1E7B4A]" style={{ width: `${bar.pct}%` }} />
              </div>
              <div className="mt-1 text-[12.5px] text-[#637069]">{bar.text}</div>
            </div>
          )
        }
      />
      {cung && khac > 0 && (
        <>
          <SectionTitle>
            Cùng mã SAP{" "}
            <span className="text-[14px] font-semibold text-[#637069]">
              {cung.tems.length ? `${cung.tems.length} tem khác còn hàng, ${fmtQty(tong)} ${tem.dvt}` : "không còn tem khác còn hàng"}
            </span>
          </SectionTitle>
          <ul className={`${CARD} overflow-hidden`}>
            {cung.tems.map((t, i) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => onOpenTem?.(t.id)}
                  disabled={!onOpenTem}
                  className={`flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-[#F7F9F8] ${i ? "border-t border-[#EEF1EF]" : ""} ${FOCUS}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold">{t.viTri || "Chưa có vị trí"}</span>
                    <span className="block text-[12.5px] text-[#637069]">Mã tem {t.id}</span>
                  </span>
                  <Qty value={t.ton} unit={t.dvt} className="text-[17px]" />
                  {onOpenTem && <IconChevronRight size={17} className="shrink-0 text-[#B4BDB8]" aria-hidden />}
                </button>
              </li>
            ))}
            {(cung.het > 0 || cung.choNhap > 0) && (
              <li className={`px-4 py-2.5 text-[13px] text-[#637069] ${cung.tems.length ? "border-t border-[#EEF1EF]" : ""}`}>
                {[cung.het && `+${cung.het} tem đã hết`, cung.choNhap && `${cung.choNhap} tem chờ nhập`].filter(Boolean).join(", ")}
              </li>
            )}
          </ul>
        </>
      )}
    </>
  );
}

function History({ items }: { items: GiaoDich[] }) {
  if (!items.length) return <p className={`${CARD} px-4 py-4 text-[14px] text-[#637069]`}>Chưa có lần nhập, xuất hay kiểm kê nào.</p>;
  return (
    <ol className={`${CARD} overflow-hidden`}>
      {items.map((g, i) => {
        const t = LOAI[g.loai];
        return (
          <li key={g.id} className={`relative flex items-start gap-3 py-3 pl-4 pr-4 ${i ? "border-t border-[#EEF1EF]" : ""}`}>
            <span aria-hidden className="absolute bottom-2.5 left-0 top-2.5 w-1 rounded-r-full" style={{ background: t.bar }} />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <Pill fg={t.fg} bg={t.bg}>
                  {t.label}
                </Pill>
                {(g.loai === "NHAP" || g.loai === "XUAT") && (
                  <span className="text-[16px] font-bold tabular-nums" style={{ color: t.fg }}>
                    {soLuot(g)}
                  </span>
                )}
                {g.loai === "CHUYEN" && (
                  <span className="truncate text-[15px] font-bold" style={{ color: t.fg }}>
                    → {g.viTri}
                  </span>
                )}
              </div>
              <div className="mt-1 text-[12.5px] text-[#637069]">
                {g.empName}, {fmtDateTime(g.createdAt)}
              </div>
              {g.noiNhan && (
                <div className="text-[13px]">
                  Nơi nhận <b>{g.noiNhan}</b>
                  {g.maPhieu ? `, phiếu ${g.maPhieu}` : ""}
                </div>
              )}
              {g.canhBao && <div className="text-[13px] font-semibold text-[#B45309]">{g.canhBao}</div>}
              {g.ghiChu && <div className="text-[13px]">{g.ghiChu}</div>}
            </div>
            <div className="shrink-0 text-right text-[12px] text-[#637069]">
              Tồn
              <div className={`${CODE} text-[17px] font-bold text-[#1A2420]`}>{fmtQty(g.tonSau)}</div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// Danh sách vị trí để chọn (chuyển tem / chọn kệ cất hàng): tìm theo tên; gõ tên chưa có thì thêm mới luôn.
// allowCurrent: vẫn cho chọn kệ tem đang ở (để đổi tầng / ô trong cùng kệ).
export function ViTriPicker({ current, onPick, busyId, allowCurrent }: { current?: string; onPick: (v: ViTri) => void; busyId?: string | null; allowCurrent?: boolean }) {
  const can = useCan();
  const [list, setList] = useState<ViTri[] | null>(null);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchViTri()
      .then(setList)
      .catch((e) => {
        setList([]);
        setError(e instanceof Error ? e.message : "Không tải được danh sách vị trí");
      });
  }, []);
  const k = viTriKey(q);
  const shown = (list || []).filter((v) => !k || viTriKey(v.viTri).includes(k));
  const exact = (list || []).some((v) => viTriKey(v.viTri) === k);

  async function addNew() {
    if (adding) return;
    setAdding(true);
    setError(null);
    try {
      onPick(await createViTri(q));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thêm được vị trí");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-3">
      <SearchField value={q} onChange={setQ} placeholder={can("ke") ? "Tìm hoặc gõ tên vị trí mới" : "Tìm vị trí"} />
      {error && <ErrorBox text={error} />}
      {q.trim() && !exact && list && can("ke") && (
        <button
          type="button"
          onClick={addNew}
          disabled={adding}
          className={`flex w-full items-center gap-3 rounded-2xl border border-dashed border-[#9BC7AE] bg-[#F3FAF6] p-3 text-left active:bg-[#E8F4ED] disabled:opacity-60 ${FOCUS}`}
        >
          <IconTile icon={IconMapPinPlus} fg="#1E7B4A" bg="#E5F3EB" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-bold text-[#1E7B4A]">Thêm vị trí {q.trim()}</span>
            <span className="block text-[12.5px] text-[#637069]">Chưa có trong danh mục, bấm để thêm và chọn luôn</span>
          </span>
          {adding && <IconLoader2 size={19} className="animate-spin text-[#637069]" />}
        </button>
      )}
      {!list ? (
        <Spinner />
      ) : shown.length ? (
        <ul className={`${CARD} overflow-hidden`}>
          {shown.map((v, i) => {
            const here = thuocKe(current, v.viTri);
            return (
              <li key={v.id}>
                <button
                  type="button"
                  onClick={() => onPick(v)}
                  disabled={(here && !allowCurrent) || !!busyId}
                  className={`flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-[#F7F9F8] disabled:active:bg-transparent ${i ? "border-t border-[#EEF1EF]" : ""} ${FOCUS}`}
                >
                  <IconTile icon={IconMapPin} fg={LOAI.KIEMKE.fg} bg={LOAI.KIEMKE.bg} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold">{v.viTri}</span>
                    <span className="block text-[12.5px] text-[#637069]">{v.trongKho ? `${v.trongKho} tem còn hàng` : "Chưa có tem"}</span>
                  </span>
                  {busyId === v.id ? (
                    <IconLoader2 size={19} className="animate-spin text-[#637069]" />
                  ) : here ? (
                    <Pill fg="#58635D" bg="#ECEFED">
                      Đang ở đây
                    </Pill>
                  ) : (
                    <IconChevronRight size={17} className="text-[#B4BDB8]" aria-hidden />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        !q.trim() && <p className={`${CARD} px-4 py-5 text-[14px] text-[#637069]`}>Chưa có vị trí nào. Gõ tên kệ ở ô phía trên để thêm.</p>
      )}
    </div>
  );
}

// Chuyển vị trí 1 tem: chọn kệ (kể cả kệ đang ở, để đổi tầng / ô) → chọn tầng / ô (không bắt buộc) → bấm xác nhận.
function ChuyenForm({ tem, notify, onDone, onCancel }: { tem: Tem; notify: Notify; onDone: (t: Tem) => void; onCancel: () => void }) {
  const [ke, setKe] = useState<ViTri | null>(null);
  const [tang, setTang] = useState<number | null>(null);
  const [o, setO] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tenKe = ke?.viTri || "";
  const cho = ke ? choMoi(tem.viTri, tenKe, tang, o) : null;
  async function submit() {
    if (!ke || !cho || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await chuyenTem(tem.id, { viTriId: ke.id, tang, o });
      notify(`Đã chuyển ${tem.labelCode} sang ${r.to}.`);
      onDone(r.tem);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không chuyển được tem");
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] text-[#637069]">
          Đang ở <b className="text-[#1A2420]">{tem.viTri || "chưa có vị trí"}</b>. {ke ? "Chọn tầng, ô:" : "Chọn kệ mới:"}
        </p>
        <button type="button" onClick={onCancel} className={`min-h-10 shrink-0 rounded-full border border-[#D6DEDA] bg-white px-4 text-[14px] font-semibold ${FOCUS}`}>
          Huỷ
        </button>
      </div>
      {error && <ErrorBox text={error} />}
      {!ke ? (
        <ViTriPicker
          current={tem.viTri}
          allowCurrent
          onPick={(v) => {
            setKe(v);
            setTang(null);
            setO(null);
          }}
        />
      ) : (
        <>
          <div className={`${CARD} space-y-3 p-4`}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[12.5px] text-[#637069]">Kệ</div>
                <div className="truncate text-[22px] font-bold leading-tight">{tenKe}</div>
              </div>
              <button type="button" onClick={() => setKe(null)} disabled={busy} className={`min-h-10 shrink-0 rounded-full border border-[#D6DEDA] bg-white px-4 text-[14px] font-semibold ${FOCUS}`}>
                Đổi kệ
              </button>
            </div>
            <TangOPicker
              key={ke.id}
              ke={ke}
              tang={tang}
              o={o}
              onChange={(t, v) => {
                setTang(t);
                setO(v);
              }}
              color="#6B46C1"
              ketQua={cho || tem.viTri}
            />
          </div>
          <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-[#F4F6F5] via-[#F4F6F5] to-transparent px-4 pb-[calc(env(safe-area-inset-bottom)_+_12px)] pt-4">
            <button
              type="button"
              onClick={submit}
              disabled={!cho || busy}
              className={`inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6B46C1] text-[17px] font-bold text-white active:bg-[#5A3AA6] disabled:opacity-40 ${FOCUS}`}
            >
              {busy && <IconLoader2 size={19} className="animate-spin" />}
              {cho ? `Chuyển sang ${cho}` : `Tem đã ở ${tem.viTri}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// Nút thao tác ở trang tem — Nhập / Xuất cùng màu 2 thẻ lớn ở trang chủ; Chuyển vị trí màu tím. Chỉ hiện nút được cấp quyền.
function ActionPair({ onPick }: { onPick: (k: TemAction) => void }) {
  const can = useCan();
  if (!can("nhap") && !can("xuat") && !can("chuyen")) return null;
  return (
    <div className="space-y-3">
      {(can("nhap") || can("xuat")) && (
      <div className={`grid gap-3 ${can("nhap") && can("xuat") ? "grid-cols-2" : "grid-cols-1"}`}>
        {can("nhap") && (
        <button
          type="button"
          onClick={() => onPick("nhap")}
          className={`inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-[#1E7B4A] text-[16px] font-bold text-white active:bg-[#17643C] ${FOCUS}`}
        >
          <IconDownload size={20} /> Nhập kho
        </button>
        )}
        {can("xuat") && (
        <button
          type="button"
          onClick={() => onPick("xuat")}
          className={`inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-[#FAD3BD] bg-[#FFEDE2] text-[16px] font-bold text-[#C2410C] active:bg-[#FFE0CC] ${FOCUS}`}
        >
          <IconUpload size={20} /> Xuất kho
        </button>
        )}
      </div>
      )}
      {can("chuyen") && (
      <button
        type="button"
        onClick={() => onPick("chuyen")}
        className={`inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border border-[#DCD0F5] bg-[#F5F1FD] text-[15.5px] font-bold text-[#6B46C1] active:bg-[#EDE6FB] ${FOCUS}`}
      >
        <IconArrowsTransferDown size={20} /> Chuyển vị trí
      </button>
      )}
    </div>
  );
}

// Thân trang 1 tem — dùng chung cho bảng trượt sau khi quét và trang /kho?t=<mã>. khach = chưa đăng nhập (quét QR bằng
// camera thường / Zalo): đủ các mục như thủ kho, actions (nút đăng nhập) nằm cuối trang thay cho chỗ nút Nhập / Xuất.
function TemBody({
  tem,
  action,
  onAction,
  notify,
  onDone,
  canCancel,
  actions,
  onOpenTem,
  khach = false,
}: {
  tem: TemDetail;
  action: TemAction | null;
  onAction: (a: TemAction | null) => void;
  notify: Notify;
  onDone: (t: Tem) => void;
  canCancel: boolean;
  actions: React.ReactNode;
  onOpenTem?: (id: string) => void;
  khach?: boolean;
}) {
  if (action) {
    return (
      <>
        {/* Khung nhập / xuất số đã có mã + tên vật tư ở đầu — không ghi lặp. */}
        <TemFacts tem={tem} withName={action === "chuyen"} />
        {action === "chuyen" ? (
          <ChuyenForm tem={tem} notify={notify} onDone={onDone} onCancel={() => onAction(null)} />
        ) : action === "nhap" ? (
          // 31/10/2026: khung nhập số chung với màn quét (số có sẵn từ đâu, chống ghi đè, tem đã nhập thì sửa số đã nhập).
          <NhapMotTem temId={tem.id} notify={notify} onCancel={() => onAction(null)} onDone={onDone} />
        ) : (
          // 4/11/2026: xuất ngay không theo phiếu — khung chung với màn quét xuất (2 ô Mét / Yard, nơi nhận không bắt buộc).
          <XuatMotTem tem={tem} notify={notify} onCancel={canCancel ? () => onAction(null) : undefined} onDone={onDone} />
        )}
      </>
    );
  }
  return (
    <>
      <TemReplica tem={tem} />
      <TemInfo tem={tem} />
      <TemFacts tem={tem} />
      {!khach && actions}
      <TemSections tem={tem} onOpenTem={onOpenTem} />
      <SectionTitle>Lịch sử</SectionTitle>
      <History items={tem.history || []} />
      {khach && <div className="pt-2">{actions}</div>}
    </>
  );
}

// ─────────────────────────────── Quét: Tra cứu / Nhập / Xuất ───────────────────────────────
type ScanProps = {
  mode: ScanMode;
  onMode: (m: ScanMode) => void;
  onBack: () => void;
  onOpenKe: (id: string, tang: number | null, o: number | null) => void;
  // Xuất ngay: mở danh sách yêu cầu xuất (id null) hoặc đúng 1 yêu cầu (quét QR trên phiếu in).
  onYeuCau: (id: string | null) => void;
  notify: Notify;
};

// Tra cứu: từng tem (quét → bảng thông tin tem). Nhập kho (31/10/2026) và Xuất ngay (4/11/2026): quét tem nào bật khung số
// cho tem đó, lưu ngay (KhoMobileNhap, KhoMobileXuat).
export function ScanScreen(props: ScanProps) {
  return props.mode === "tra-cuu" ? (
    <TraCuuScreen {...props} />
  ) : props.mode === "nhap" ? (
    <NhapScanScreen onBack={props.onBack} onMode={props.onMode} notify={props.notify} />
  ) : (
    <XuatNgayScreen onBack={props.onBack} onMode={props.onMode} onYeuCau={props.onYeuCau} notify={props.notify} />
  );
}

function TraCuuScreen({ onMode, onBack, onOpenKe, notify }: ScanProps) {
  const [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<Tem[] | null>(null);
  const [current, setCurrent] = useState<TemDetail | null>(null);
  const [action, setAction] = useState<TemAction | null>(null);

  const openTem = async (id: string) => {
    const t = await fetchTem(id);
    setCurrent(t);
    setAction(null);
  };

  async function pick(tem: Pick<Tem, "id">) {
    setChoices(null);
    setBusy(true);
    try {
      await openTem(tem.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không tải được tem", "err");
    } finally {
      setBusy(false);
    }
  }

  async function onScan(raw: string) {
    if (busy || current || choices) return;
    const ke = parseScannedKeChi(raw);
    if (ke) {
      onOpenKe(ke.id, ke.tang, ke.o);
      return;
    }
    setBusy(true);
    try {
      const list = await resolveTems(raw);
      if (!list.length) notify(`Không tìm thấy tem ${parseScannedTem(raw).text}. Kiểm tra lại mã hoặc quét QR trên tem.`, "err");
      else if (list.length === 1) await openTem(list[0].id);
      else setChoices(list);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Lỗi khi tìm tem", "err");
    } finally {
      setBusy(false);
    }
  }

  const close = () => {
    setCurrent(null);
    setChoices(null);
    setAction(null);
  };

  return (
    <div className="fixed inset-0 flex flex-col bg-black">
      <div className="relative flex-1">
        <QrCameraView onResult={onScan} paused={!!current || !!choices || busy} className="absolute inset-0" />
        <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/75 to-transparent px-3 pb-10 pt-[calc(env(safe-area-inset-top)_+_8px)] text-white">
          <BackButton onBack={onBack} />
          <ModeSwitch mode="tra-cuu" onPick={onMode} />
        </div>
        {busy && (
          <div className="absolute inset-x-0 bottom-6 flex justify-center">
            <span className="inline-flex items-center gap-2 rounded-full bg-black/60 px-4 py-2 text-[14px] text-white">
              <IconLoader2 size={17} className="animate-spin" /> Đang tìm tem
            </span>
          </div>
        )}
      </div>
      <div className="flex flex-col items-center gap-3 bg-[#111a15] px-4 pb-[calc(env(safe-area-inset-bottom)_+_16px)] pt-4 text-center text-white">
        <p className="text-[15px] text-white/85">Quét QR trên tem, hoặc QR dán ở kệ</p>
        <ManualInput onSubmit={onScan} dark />
      </div>

      {choices && <ChooseTemSheet choices={choices} onPick={pick} onClose={close} />}

      {current && (
        <Sheet title={action ? ACTION_TITLE[action] : "Thông tin tem"} onClose={close}>
          <TemBody
            tem={current}
            action={action}
            onAction={setAction}
            notify={notify}
            onDone={close}
            canCancel
            actions={<ActionPair onPick={setAction} />}
            onOpenTem={(tid) => pick({ id: tid })}
          />
        </Sheet>
      )}
    </div>
  );
}

// ─────────────────────────────── Trang 1 tem (?t=) ───────────────────────────────
export function TemPage({
  id,
  user,
  onBack,
  onLogin,
  onHome,
  notify,
  onOpenTem,
}: {
  id: string;
  user: MobileUser | null;
  onBack?: () => void;
  onLogin: () => void;
  onHome: () => void;
  notify: Notify;
  onOpenTem?: (id: string) => void;
}) {
  const [tem, setTem] = useState<TemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<TemAction | null>(null);

  const load = useCallback(() => {
    fetchTem(id)
      .then((t) => {
        setTem(t);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được tem"));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <AppBar
        title={action ? ACTION_TITLE[action] : "Thông tin tem"}
        sub={`Mã tem ${id}`}
        onBack={onBack}
        right={
          user ? (
            <button type="button" onClick={onHome} className={`min-h-11 rounded-full px-3 text-[14px] font-semibold text-[#1E7B4A] active:bg-[#E6EBE8] ${FOCUS}`}>
              Trang kho
            </button>
          ) : undefined
        }
      />
      <main className="space-y-4 px-4 pb-[calc(env(safe-area-inset-bottom)_+_24px)] pt-2">
        {!tem && !error && <Spinner />}
        {error && <ErrorBox text={`${error}. Tem có thể đã bị xoá hoặc mã QR bị mờ.`} />}
        {tem && (
          <TemBody
            tem={tem}
            khach={!user}
            action={user ? action : null}
            onAction={setAction}
            notify={notify}
            canCancel
            onDone={() => {
              setAction(null);
              load();
            }}
            onOpenTem={onOpenTem}
            actions={
              user ? (
                <ActionPair onPick={setAction} />
              ) : (
                <button
                  type="button"
                  onClick={onLogin}
                  className={`min-h-[54px] w-full rounded-2xl border-2 border-[#1E7B4A] bg-white text-[16px] font-bold text-[#1E7B4A] active:bg-[#F1F4F2] ${FOCUS}`}
                >
                  Đăng nhập để nhập hoặc xuất kho
                </button>
              )
            }
          />
        )}
      </main>
    </>
  );
}
