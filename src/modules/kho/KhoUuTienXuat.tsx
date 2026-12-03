"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconAlertTriangle, IconArrowDown, IconArrowUp, IconClock, IconDeviceFloppy, IconGripVertical, IconLoader2, IconPrinter } from "@tabler/icons-react";
import { PhieuXuat, boPhanPhieu, fetchPhieuXuat, fetchQuyenMe, fmtDateTime, luuUuTien, soCuaPhieu } from "./khoApi";
import { CODE } from "./khoFonts";
import { Bao, PhieuPill, Spin } from "./KhoPhieuXuatView";
import { BTN_LINE, BTN_MAIN, BoPhanPill, CARD, CardHead, NgayInput } from "./KhoWebUi";

// Thứ tự ưu tiên (03/12/2026, phương án 2A): danh sách phẳng các yêu cầu CHỜ DUYỆT, số to = thứ tự duyệt. Người được giao
// (2 MSNV người dùng chốt + nhóm quản trị kho) kéo thả / bấm ↑↓, chọn ngày xuất dự kiến rồi Lưu thứ tự. Người khác chỉ xem.
// Bấm Duyệt → mở yêu cầu ở mục Duyệt yêu cầu xuất (hộp Duyệt, Số XK SAP bắt buộc, duyệt xong tự mở hộp in); duyệt phiếu chưa tới
// lượt thì hộp chi tiết hỏi xác nhận.

export const homNayVn = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
// Số ngày từ hôm nay tới ngày xuất (âm = trễ). null khi chưa chọn ngày.
export const conNgay = (ngayXuat: string | null | undefined, homNay = homNayVn()) =>
  ngayXuat && /^\d{4}-\d{2}-\d{2}$/.test(ngayXuat) ? Math.round((Date.parse(ngayXuat) - Date.parse(homNay)) / 86400000) : null;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function NhanNgayXuat({ ngayXuat, gon }: { ngayXuat: string | null | undefined; gon?: boolean }) {
  const n = conNgay(ngayXuat);
  const co = "inline-flex min-h-7 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[13px] font-semibold";
  if (n == null) return gon ? null : <span className={`${co} border border-dashed border-[#B9C3BD] text-[#5B6660]`}>Chưa chọn ngày</span>;
  if (n < 0)
    return (
      <span className={`${co} bg-[#FDECEC] text-[#B42318]`}>
        <IconAlertTriangle size={14} /> Trễ {-n} ngày{gon && ngayXuat ? ` (${ddmm(ngayXuat)})` : ""}
      </span>
    );
  if (n === 0)
    return (
      <span className={`${co} bg-[#FFF4D6] text-[#8A5A00]`}>
        <IconClock size={14} /> Xuất hôm nay
      </span>
    );
  return <span className={`${co} ${n === 1 ? "bg-[#E8F0FC] text-[#1D4ED8]" : "bg-[#EEF1EF] text-[#3F4A44]"}`}>{n === 1 ? "Ngày mai" : `Còn ${n} ngày`}{gon && ngayXuat ? ` (${ddmm(ngayXuat)})` : ""}</span>;
}

type Dong = { p: PhieuXuat; ngayXuat: string };
// Ô thống kê đầu trang bấm được (03/12/2026 chiều): lọc danh sách chờ duyệt, hoặc xem phiếu đã duyệt chờ kho xuất.
type Xem = "cho" | "homNay" | "tre" | "chuaNgay" | "daDuyet";
const TEN_XEM: Record<Xem, string> = { cho: "Chờ duyệt", homNay: "Xuất hôm nay", tre: "Trễ ngày xuất", chuaNgay: "Chưa chọn ngày", daDuyet: "Đã duyệt, chờ xuất" };

export default function KhoUuTienXuat({ onMo }: { onMo: (id: string) => void }) {
  const [ds, setDs] = useState<Dong[] | null>(null);
  const [goc, setGoc] = useState("");
  const [quyen, setQuyen] = useState(false);
  // Người chỉ được giao xếp ưu tiên (không có quyền Duyệt): nút "Xem" thay cho "Duyệt".
  const [coDuyet, setCoDuyet] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bao, setBao] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [xem, setXem] = useState<Xem>("cho");
  const [daDuyet, setDaDuyet] = useState<PhieuXuat[] | null>(null);
  const [loiDaDuyet, setLoiDaDuyet] = useState<string | null>(null);
  const [keo, setKeo] = useState<number | null>(null);
  // Phiếu vừa đổi số bằng ô gõ: nháy viền + cuộn tới để người xếp thấy nó đi đâu.
  const [vuaChuyen, setVuaChuyen] = useState<string | null>(null);
  useEffect(() => {
    if (!vuaChuyen) return;
    document.querySelector(`[data-px="${vuaChuyen}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const t = setTimeout(() => setVuaChuyen(null), 1800);
    return () => clearTimeout(t);
  }, [vuaChuyen]);
  const [tha, setTha] = useState<number | null>(null);
  // Chỉ bật kéo khi đang giữ tay cầm; nhả chuột ở đâu cũng tắt (không thì bôi chữ / bấm ô ngày thành kéo cả dòng).
  const [tayCam, setTayCam] = useState(false);
  useEffect(() => {
    if (!tayCam) return;
    const tat = () => setTayCam(false);
    document.addEventListener("mouseup", tat);
    return () => document.removeEventListener("mouseup", tat);
  }, [tayCam]);

  const khoa = (d: Dong[]) => JSON.stringify(d.map((x) => [x.p.id, x.ngayXuat]));
  const tai = useCallback(() => {
    fetchPhieuXuat({ loai: "YC", trangThai: "NHAP" })
      .then((r) => {
        const d = r.map((p) => ({ p, ngayXuat: p.ngayXuat || "" }));
        setDs(d);
        setGoc(khoa(d));
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách"));
    // Đã duyệt, kho chưa xuất xong: ngày xuất sớm trước (chưa chọn ngày cuối), cùng ngày thì duyệt trước lên trên.
    // "Đang xuất" không lưu riêng (máy chủ suy ra từ DA_DUYET đã có lượt xuất) → lấy DA_DUYET 1 lần là đủ cả 2.
    fetchPhieuXuat({ loai: "YC", trangThai: "DA_DUYET" })
      .then((a) => {
        setLoiDaDuyet(null);
        setDaDuyet(
          a
            .filter((p) => p.trangThai === "DA_DUYET" || p.trangThai === "DANG_XUAT")
            .sort((x, y) => (x.ngayXuat || "9999").localeCompare(y.ngayXuat || "9999") || String(x.duyetAt || "").localeCompare(String(y.duyetAt || "")))
        );
      })
      .catch((e) => {
        setDaDuyet([]);
        setLoiDaDuyet(e instanceof Error ? e.message : "Không tải được phiếu đã duyệt");
      });
  }, []);
  useEffect(() => {
    tai();
    fetchQuyenMe()
      .then((q) => {
        setQuyen(!!q.uuTien);
        setCoDuyet(!!q.duyet);
      })
      .catch(() => setQuyen(false));
  }, [tai]);

  const doi = !!ds && khoa(ds) !== goc;
  // Cảnh báo rời trang khi chưa lưu.
  useEffect(() => {
    if (!doi) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [doi]);

  const chuyen = (tu: number, toi: number) =>
    setDs((d) => {
      if (!d || toi < 0 || toi >= d.length || tu === toi) return d;
      const n = [...d];
      const [x] = n.splice(tu, 1);
      n.splice(toi, 0, x);
      return n;
    });
  const datNgay = (i: number, v: string) => setDs((d) => (d ? d.map((x, k) => (k === i ? { ...x, ngayXuat: v } : x)) : d));

  async function luu(): Promise<boolean> {
    if (!ds) return false;
    setBusy(true);
    setError(null);
    setBao(null);
    try {
      const r = await luuUuTien(ds.map((x) => ({ id: x.p.id, ngayXuat: x.ngayXuat })));
      setBao(`Đã lưu thứ tự ${r.daLuu} yêu cầu.${r.boQua ? ` ${r.boQua} yêu cầu vừa được duyệt / đổi trạng thái nên bỏ qua.` : ""}`);
      tai();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function duyet(id: string, chiXem = false) {
    if (doi) {
      if (!confirm(`Thứ tự / ngày xuất chưa lưu. Lưu rồi mở yêu cầu${coDuyet && !chiXem ? " để duyệt" : ""}?`)) return;
      if (!(await luu())) return;
    }
    onMo(id);
  }

  const homNay = homNayVn();
  // Nhóm theo ngày xuất ĐÃ LƯU (chọn ngày chưa lưu thì phiếu không nhảy khỏi danh sách đang lọc).
  const thuoc = useCallback(
    (x: Dong, k: Xem) => {
      const n = conNgay(x.p.ngayXuat, homNay);
      return k === "cho" || (k === "homNay" && n === 0) || (k === "tre" && n != null && n < 0) || (k === "chuaNgay" && n == null);
    },
    [homNay]
  );
  const dem = useMemo(() => {
    const d = ds || [];
    const c = (k: Xem) => d.filter((x) => thuoc(x, k)).length;
    const dd = daDuyet || [];
    return { cho: d.length, homNay: c("homNay"), tre: c("tre"), chuaNgay: c("chuaNgay"), daDuyet: dd.length, daDuyetTre: dd.filter((p) => (conNgay(p.ngayXuat, homNay) ?? 0) < 0).length };
  }, [ds, daDuyet, thuoc, homNay]);
  const hien = (ds || []).map((x, i) => ({ x, i })).filter(({ x }) => thuoc(x, xem));
  // Đổi thứ tự (kéo / ↑↓) chỉ khi xem cả danh sách chờ duyệt; đang lọc thì chỉ chọn ngày.
  const keoDuoc = quyen && xem === "cho";
  const lanLuu = (ds || []).map((x) => x.p).filter((p) => p.uuTienAt).sort((a, b) => String(b.uuTienAt).localeCompare(String(a.uuTienAt)))[0];

  return (
    <section className={CARD}>
      <CardHead title="Thứ tự ưu tiên duyệt xuất" sub="Xếp thứ tự các yêu cầu chờ duyệt và chọn ngày xuất. Người duyệt duyệt và in từ số 1 trở xuống.">
        {quyen && (
          <button type="button" disabled={!doi || busy} onClick={luu} className={BTN_MAIN}>
            {busy ? <IconLoader2 size={18} className="animate-spin" /> : <IconDeviceFloppy size={18} />} Lưu thứ tự
          </button>
        )}
      </CardHead>
      <div className="space-y-4 p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <O ten={TEN_XEM.cho} so={dem.cho} phu="xếp từ trên xuống" mau="#EAF1FB" chu="#1E3A8A" chon={xem === "cho"} onClick={() => setXem("cho")} />
          <O ten={TEN_XEM.homNay} so={dem.homNay} phu={`chờ duyệt, ngày ${ddmm(homNay)}`} mau="#FFF4D6" chu="#8A5A00" chon={xem === "homNay"} onClick={() => setXem("homNay")} />
          <O ten={TEN_XEM.tre} so={dem.tre} phu={dem.tre ? "chờ duyệt, duyệt ngay" : "không có"} mau="#FDECEC" chu="#B42318" chon={xem === "tre"} onClick={() => setXem("tre")} />
          <O ten={TEN_XEM.chuaNgay} so={dem.chuaNgay} phu="chờ duyệt, phiếu mới gửi" mau="#EEF1EF" chu="#3F4A44" chon={xem === "chuaNgay"} onClick={() => setXem("chuaNgay")} />
          <O
            ten={TEN_XEM.daDuyet}
            so={dem.daDuyet}
            phu={loiDaDuyet ? "không tải được" : dem.daDuyetTre ? `${dem.daDuyetTre} phiếu quá ngày xuất` : "kho chưa xuất xong"}
            mau="#E9F5EE"
            chu="#0B6B3A"
            chon={xem === "daDuyet"}
            onClick={() => setXem("daDuyet")}
          />
        </div>
        <p className="text-[14px] text-[#3F4A44]">
          {quyen ? (
            <>
              <b>Gõ số mới vào ô thứ tự</b> (Enter), hoặc kéo <IconGripVertical size={15} className="inline" /> / bấm ↑ ↓ để đổi thứ tự, chọn <b>ngày xuất</b> cho từng phiếu rồi bấm <b>Lưu thứ tự</b>.
            </>
          ) : (
            "Chỉ người được giao xếp thứ tự mới đổi được. Bạn xem thứ tự để duyệt từ số 1 trở xuống."
          )}
          {lanLuu && (
            <span className="text-[#5B6660]">
              {" "}
              Lưu lần cuối: {lanLuu.uuTienBy}, {fmtDateTime(lanLuu.uuTienAt || "")}.
            </span>
          )}
        </p>
        {doi && <Bao>Đã đổi thứ tự / ngày xuất, chưa lưu.</Bao>}
        {bao && !doi && <Bao>{bao}</Bao>}
        {error && <Bao loi>{error}</Bao>}
        {!ds && !error && <Spin />}
        {xem !== "cho" && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-[#F2F5F3] px-4 py-2.5 text-[14px] text-[#3F4A44]">
            <span>
              Đang xem <b>{TEN_XEM[xem]}</b> ({xem === "daDuyet" ? dem.daDuyet : hien.length} phiếu).
              {xem !== "daDuyet" && " Số to là thứ tự trong cả danh sách chờ duyệt; muốn đổi thứ tự thì về Chờ duyệt."}
            </span>
            <button type="button" onClick={() => setXem("cho")} className="inline-flex min-h-11 items-center font-semibold text-[#0B6B3A] hover:underline">
              Xem tất cả chờ duyệt
            </button>
          </div>
        )}
        {xem === "daDuyet" ? (
          loiDaDuyet ? (
            <Bao loi>{loiDaDuyet}</Bao>
          ) : (
            // Qua duyet(): còn thứ tự chưa lưu thì hỏi lưu trước khi rời tab.
            <DanhSachDaDuyet ds={daDuyet} busy={busy} onMo={(id) => duyet(id, true)} />
          )
        ) : (
          <>
        {ds && !hien.length && (
          <p className="rounded-xl border border-dashed border-[#CFD8D2] px-5 py-10 text-center text-[14px] text-[#5B6660]">
            {ds.length ? `Không có yêu cầu chờ duyệt nào ở mục ${TEN_XEM[xem]}.` : "Không có yêu cầu nào đang chờ duyệt."}
          </p>
        )}
        <ol className="space-y-2.5">
          {hien.map(({ x, i }) => {
            const p = x.p;
            const dau = i === 0;
            const sos = soCuaPhieu(p);
            const bps = boPhanPhieu(p);
            return (
              <li
                key={p.id}
                draggable={keoDuoc && tayCam}
                onDragStart={(e) => {
                  if (!tayCam) return e.preventDefault();
                  setKeo(i);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  if (keo == null) return;
                  e.preventDefault();
                  setTha(i);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (keo != null) chuyen(keo, i);
                  setKeo(null);
                  setTha(null);
                }}
                onDragEnd={() => {
                  setKeo(null);
                  setTha(null);
                  setTayCam(false);
                }}
                className={`rounded-2xl border bg-white p-3 sm:p-3.5 ${dau ? "border-[#0B6B3A] ring-2 ring-[#0B6B3A]/15" : "border-[#E1E7E3]"} ${keo === i ? "opacity-50" : ""} ${tha === i && keo !== i ? "outline outline-2 outline-dashed outline-[#0B6B3A]" : ""} ${vuaChuyen === p.id ? "!ring-4 !ring-[#F5B800]/70 transition-shadow" : ""}`}
                data-px={p.id}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
                  {keoDuoc && (
                    <span
                      onMouseDown={() => setTayCam(true)}
                      aria-hidden
                      title="Kéo để đổi thứ tự"
                      className="hidden cursor-grab self-stretch items-center text-[#8A948F] sm:flex"
                    >
                      <IconGripVertical size={20} />
                    </span>
                  )}
                  <OSoThuTu
                    vt={i + 1}
                    tong={ds!.length}
                    dau={dau}
                    maPhieu={p.maPhieu}
                    sua={keoDuoc && !busy}
                    onDoi={(n) => {
                      chuyen(i, n - 1);
                      setVuaChuyen(p.id);
                    }}
                  />
                  <div className="min-w-0 flex-1 basis-[260px]">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className={`${CODE} text-[18px] font-bold text-black`}>{p.maPhieu}</span>
                      {p.uuTien == null && <span className="rounded-md bg-[#FFF1D6] px-1.5 text-[12.5px] font-semibold text-[#8A5A00]">Mới, chưa xếp</span>}
                      {p.project && <span className={`${CODE} text-[14px] font-semibold text-[#3F4A44]`}>{p.project}</span>}
                    </div>
                    <div className="truncate text-[13.5px] text-[#3F4A44]">
                      {sos.length > 0 && (
                        <>
                          SO <b className={CODE}>{sos[0]}</b>
                          {sos.length > 1 && ` +${sos.length - 1}`}{" "}
                        </>
                      )}
                      {bps.map((b) => (
                        <BoPhanPill key={b} bp={b} />
                      ))}{" "}
                      · {p.donViNhan || "chưa có đơn vị nhận"} · <b>{p.soMa}</b> mã · {p.createdByName} {fmtDateTime(p.createdAt)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {quyen ? (
                      <NgayInput value={x.ngayXuat} onChange={(v) => datNgay(i, v)} aria-label={`Ngày xuất ${p.maPhieu}`} className="w-[160px]" />
                    ) : (
                      x.ngayXuat && <span className="text-[14px] font-semibold tabular-nums">{x.ngayXuat.split("-").reverse().join("/")}</span>
                    )}
                    <NhanNgayXuat ngayXuat={x.ngayXuat} />
                  </div>
                  <div className="flex items-center gap-2">
                    {keoDuoc && (
                      <>
                        <button type="button" disabled={i === 0} onClick={() => chuyen(i, i - 1)} aria-label={`Đưa ${p.maPhieu} lên`} className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#CFD8D2] bg-white disabled:opacity-30">
                          <IconArrowUp size={19} />
                        </button>
                        <button type="button" disabled={i === ds!.length - 1} onClick={() => chuyen(i, i + 1)} aria-label={`Đưa ${p.maPhieu} xuống`} className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#CFD8D2] bg-white disabled:opacity-30">
                          <IconArrowDown size={19} />
                        </button>
                      </>
                    )}
                    <button type="button" disabled={busy} onClick={() => duyet(p.id)} className={`${dau && coDuyet ? BTN_MAIN : BTN_LINE} ml-auto`}>
                      {coDuyet ? (
                        <>
                          {dau && <IconPrinter size={18} />} {dau ? "Duyệt & in" : "Duyệt"}
                        </>
                      ) : (
                        "Xem"
                      )}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
          </>
        )}
      </div>
    </section>
  );
}

function O({ ten, so, phu, mau, chu, chon, onClick }: { ten: string; so: number; phu: string; mau: string; chu: string; chon: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={chon}
      className={`rounded-xl px-4 py-3 text-left transition hover:brightness-[0.97] ${chon ? "ring-2 ring-offset-2" : ""}`}
      style={{ background: mau, color: chu, ["--tw-ring-color" as string]: chu }}
    >
      <div className="text-[13.5px] font-semibold">{ten}</div>
      <div className="text-[28px] font-bold leading-tight tabular-nums">{so}</div>
      <div className="text-[13px] opacity-90">{phu}</div>
    </button>
  );
}

// Phiếu đã duyệt, kho chưa xuất xong (Đã duyệt + Đang xuất): chỉ xem, bấm Xem mở chi tiết ở mục Duyệt yêu cầu xuất.
function DanhSachDaDuyet({ ds, busy, onMo }: { ds: PhieuXuat[] | null; busy: boolean; onMo: (id: string) => void }) {
  if (!ds) return <Spin />;
  if (!ds.length) return <p className="rounded-xl border border-dashed border-[#CFD8D2] px-5 py-10 text-center text-[14px] text-[#5B6660]">Không có phiếu đã duyệt nào đang chờ kho xuất.</p>;
  return (
    <ul className="space-y-2.5">
      {ds.map((p) => {
        const sos = soCuaPhieu(p);
        return (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-2xl border border-[#E1E7E3] bg-white p-3 sm:p-3.5">
            <div className="min-w-0 flex-1 basis-[260px]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={`${CODE} text-[18px] font-bold text-black`}>{p.maPhieu}</span>
                <PhieuPill tt={p.trangThai} loai={p.loai} />
                {p.project && <span className={`${CODE} text-[14px] font-semibold text-[#3F4A44]`}>{p.project}</span>}
              </div>
              <div className="truncate text-[13.5px] text-[#3F4A44]">
                {sos.length > 0 && (
                  <>
                    SO <b className={CODE}>{sos[0]}</b>
                    {sos.length > 1 && ` +${sos.length - 1}`} ·{" "}
                  </>
                )}
                {p.donViNhan || "chưa có đơn vị nhận"} · {p.trangThai === "DANG_XUAT" ? `${p.soMaDu}/${p.soMa}` : p.soMa} mã
                {p.soXkSap && (
                  <>
                    {" "}
                    · Số XK SAP <b>{p.soXkSap}</b>
                  </>
                )}{" "}
                · {p.duyetByName} duyệt {fmtDateTime(p.duyetAt || "")}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {p.ngayXuat && <span className="text-[14px] font-semibold tabular-nums">{p.ngayXuat.split("-").reverse().join("/")}</span>}
              <NhanNgayXuat ngayXuat={p.ngayXuat} />
            </div>
            <button type="button" disabled={busy} onClick={() => onMo(p.id)} className={`${BTN_LINE} ml-auto`}>
              Xem
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// Ô số thứ tự (03/12/2026 chiều): người xếp gõ thẳng số mới → phiếu chuyển tới vị trí đó, danh sách sắp lại ngay (Enter / rời ô).
// Esc trả số cũ. Ngoài khoảng 1..tổng thì đưa về đầu / cuối. Người không xếp được: chỉ hiện số.
function OSoThuTu({ vt, tong, dau, maPhieu, sua, onDoi }: { vt: number; tong: number; dau: boolean; maPhieu: string; sua: boolean; onDoi: (n: number) => void }) {
  const [go, setGo] = useState(String(vt));
  // Esc: rời ô mà không chốt số đang gõ (onBlur chạy ngay sau, trước khi setGo kịp cập nhật).
  const huy = useRef(false);
  useEffect(() => setGo(String(vt)), [vt]);
  const mau = dau ? "bg-[#0B6B3A] text-white" : "border-2 border-[#0B6B3A] text-[#0B6B3A]";
  const kieu = `h-14 w-14 shrink-0 rounded-xl text-[30px] font-bold tabular-nums ${mau}`;
  if (!sua)
    return (
      <span className={`flex items-center justify-center ${kieu}`} style={{ fontFamily: "var(--kho-code, inherit)" }} aria-label={`Thứ tự ${vt}`}>
        {vt}
      </span>
    );
  const chot = () => {
    if (huy.current) {
      huy.current = false;
      return setGo(String(vt));
    }
    const n = parseInt(go.replace(/\D/g, ""), 10);
    // Trống / 0 = không đổi (0 thường là gõ nhầm).
    if (!Number.isFinite(n) || n < 1) return setGo(String(vt));
    const moi = Math.min(Math.max(n, 1), tong);
    setGo(String(moi));
    if (moi !== vt) onDoi(moi);
  };
  return (
    <input
      value={go}
      onChange={(e) => setGo(e.target.value.replace(/\D/g, "").slice(0, 4))}
      // iPhone / Safari không bôi đen được lúc chạm → gõ bị nối sau số cũ ("4" + "1" = "41"). Xoá trắng khi vào ô, số cũ hiện mờ.
      onFocus={() => setGo("")}
      placeholder={String(vt)}
      onBlur={chot}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          huy.current = true;
          e.currentTarget.blur();
        }
      }}
      inputMode="numeric"
      title="Gõ số mới rồi Enter để chuyển phiếu tới vị trí đó"
      aria-label={`Thứ tự của ${maPhieu}, gõ số mới để đổi`}
      className={`${kieu} cursor-text text-center outline-none ${dau ? "placeholder:text-white/60" : "placeholder:text-[#0B6B3A]/40"} hover:ring-2 hover:ring-[#0B6B3A]/30 focus:ring-4 focus:ring-[#F5B800]/60`}
      style={{ fontFamily: "var(--kho-code, inherit)" }}
    />
  );
}
