"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { IconAlertTriangle, IconCircleCheck, IconKey, IconLoader2, IconPencil, IconSearch, IconTrash, IconUserPlus, IconX } from "@tabler/icons-react";
import KhoNguoiDungWeb, { ChucNangWeb } from "./KhoNguoiDungWeb";
import {
  KHO_QUYEN,
  KhoApiError,
  KhoQuyen,
  NoiNhan,
  QuyenGoiY,
  QuyenRow,
  TaoTaiKhoan,
  TyGia,
  ZaloCaiDat,
  addQuyen,
  batHoiZalo,
  fetchNoiNhan,
  fetchQuyen,
  fetchTyGia,
  fetchZalo,
  fmtDateTime,
  guiThuZalo,
  lookupNhanVien,
  luuNhomZalo,
  luuTyGia,
  removeQuyen,
  setQuyenPin,
  suaThongTinKho,
  suaNoiNhan,
  taoTaiKhoanKho,
  themNoiNhan,
  timNhomZalo,
  updateQuyen,
  xoaNoiNhan,
} from "./khoApi";
import { BTN_LINE, BTN_MAIN, SearchBox, TD, TH } from "./KhoWebUi";

// Tên ngắn cho cột tích quyền.
const COT: Record<KhoQuyen, string> = { nhap: "Nhập kho", xuat: "Xuất kho", chuyen: "Cất kệ, chuyển", kiemke: "Kiểm kê", ke: "Quản lý kệ", phieu: "Lập / duyệt phiếu xuất", duyet: "Duyệt yêu cầu xuất" };
// 4/11/2026 bỏ phiếu xuất theo SO → ẩn cột "Lập / duyệt phiếu xuất" (quyền đã cấp vẫn giữ trong dữ liệu, không dùng nữa).
const COT_HIEN = KHO_QUYEN.filter((k) => k !== "phieu");
const MAC_DINH: KhoQuyen[] = ["nhap", "xuat", "chuyen", "kiemke"];
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
const O_NHAP = "min-h-10 w-full rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[14px] focus:border-[#0B6B3A] focus:outline-none";
// Họ tên lưu chữ HOA như danh sách nhân sự (máy chủ cũng đổi) — dòng "Lưu thành …" cho người tạo thấy trước.
const hoaTen = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toUpperCase();

// 1 ô nhập trong form tạo tài khoản / sửa thông tin: nhãn (dấu * = bắt buộc) + ô + dòng phụ (lỗi hoặc gợi ý).
function Truong({ label, batBuoc, phu, loi, children }: { label: string; batBuoc?: boolean; phu?: string; loi?: string | null; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[13px] font-semibold text-[#3F4A44]">
        {label}
        {batBuoc && <span className="text-[#C2410C]"> *</span>}
      </span>
      <span className="mt-1 block">{children}</span>
      {loi ? (
        <span className="mt-1 block text-[12.5px] font-semibold text-[#C2410C]">{loi}</span>
      ) : (
        phu && <span className="mt-1 block text-[12.5px] text-[#5B6660]">{phu}</span>
      )}
    </label>
  );
}

// ⚙ Cài đặt trên web kho (26/10/2026) — nhóm quản trị cấp quyền dùng APP ĐIỆN THOẠI: thêm MSNV, tích từng chức năng, đặt lại
// PIN, gỡ quyền. Web máy tính không phân quyền. Người được cấp quyền đăng nhập app bằng MSNV + PIN .
// 29/10/2026: MSNV chưa có tài khoản → "Tạo tài khoản mới" (nút ở góc khung, hoặc nút hiện khi Tìm không thấy): tạo tài khoản
// nhân viên + cấp quyền cùng lúc; nút bút chì ở từng dòng sửa họ tên / phòng ban / chức vụ.
export default function KhoQuyenPanel({ onClose, chucNang, nhoms }: { onClose: () => void; chucNang: ChucNangWeb[]; nhoms: { id: string; ten: string }[] }) {
  // 2 trang: Người dùng web (thêm người, giao chức năng) | App điện thoại & cài đặt khác.
  const [trang, setTrang] = useState<"web" | "app">("web");
  const [rows, setRows] = useState<QuyenRow[] | null>(null);
  const [pinMacDinh, setPinMacDinh] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [msnv, setMsnv] = useState("");
  const [found, setFound] = useState<{ empCode: string; ten: string; phongBan: string; daCo: boolean } | null>(null);
  const [newQuyen, setNewQuyen] = useState<KhoQuyen[]>(MAC_DINH);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [pinFor, setPinFor] = useState<QuyenRow | null>(null);
  const [pinVal, setPinVal] = useState("");
  const [goiY, setGoiY] = useState<QuyenGoiY>({ phongBan: [], chucVu: [] });
  // MSNV vừa Tìm mà chưa có tài khoản → hiện nút tạo tài khoản cho MSNV đó.
  const [chuaCo, setChuaCo] = useState<string | null>(null);
  // Form tạo tài khoản đang mở / hộp sửa thông tin 1 người.
  const [tao, setTao] = useState<TaoTaiKhoan | null>(null);
  const [sua, setSua] = useState<{ row: QuyenRow; ten: string; phongBan: string; chucVu: string } | null>(null);

  const load = useCallback(() => {
    fetchQuyen()
      .then((r) => {
        setRows(r.data);
        setPinMacDinh(r.pinMacDinh);
        setGoiY(r.goiY);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách"));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    // Esc: đóng hộp đang mở trước (PIN / sửa thông tin / form tạo), không có gì mới đóng cả bảng.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || pinFor) return;
      if (sua) setSua(null);
      else if (tao) setTao(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pinFor, sua, tao]);

  async function run(key: string, fn: () => Promise<string | void>) {
    setBusy(key);
    setError(null);
    setMsg(null);
    try {
      const m = await fn();
      if (m) setMsg(m);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(null);
    }
  }

  const lookup = () =>
    msnv.trim() &&
    run("tim", async () => {
      setFound(null);
      setChuaCo(null);
      setTao(null);
      try {
        setFound(await lookupNhanVien(msnv.trim()));
        setNewQuyen(MAC_DINH);
      } catch (e) {
        if (e instanceof KhoApiError && e.status === 404) setChuaCo(msnv.trim());
        else throw e;
      }
    });
  const moTao = (empCode: string) => {
    setFound(null);
    setChuaCo(null);
    setError(null);
    setMsg(null);
    setTao({ empCode, ten: "", phongBan: "", chucVu: "", pin: "", quyen: [] });
  };
  const doiTao = (p: Partial<TaoTaiKhoan>) => setTao((t) => (t ? { ...t, ...p } : t));
  const loiMsnv = tao && tao.empCode.trim() && !/^[0-9A-Z][0-9A-Z-]{2,29}$/.test(tao.empCode.trim().toUpperCase()) ? "Mã nhân viên chỉ gồm chữ không dấu, số, dấu -, từ 3 ký tự" : null;
  const loiPin = tao && tao.pin && !/^\d{4,6}$/.test(tao.pin) ? "Mã PIN gồm 4 đến 6 chữ số" : null;
  const taoOk = !!tao && /^\d{9}$/.test(tao.empCode.trim()) && !!tao.ten.trim() && !!tao.phongBan.trim() && !loiPin;
  const taoTaiKhoan = () =>
    tao &&
    taoOk &&
    run("tao", async () => {
      try {
        const r = await taoTaiKhoanKho({ ...tao, empCode: tao.empCode.trim() });
        setTao(null);
        setMsnv("");
        load();
        return `Đã tạo tài khoản và cấp quyền cho ${r.ten} (MSNV ${r.empCode}). Mã PIN ${tao.pin ? "như vừa đặt" : `mặc định ${pinMacDinh}`}.`;
      } catch (e) {
        // MSNV đã có tài khoản → chuyển sang cấp quyền như thường (giữ các ô quyền đã tích).
        if (!(e instanceof KhoApiError && e.status === 409)) throw e;
        const nv = await lookupNhanVien(tao.empCode.trim()).catch(() => null);
        setTao(null);
        setMsnv(tao.empCode.trim());
        if (nv) {
          setFound(nv);
          setNewQuyen(tao.quyen);
        }
        return `${e.message}.${nv && !nv.daCo ? " Chọn quyền rồi bấm Cấp quyền." : ""}`;
      }
    });
  const suaOk = !!sua && !!sua.ten.trim() && !!sua.phongBan.trim();
  const luuSua = () =>
    sua &&
    suaOk &&
    run(`sua:${sua.row.empCode}`, async () => {
      const saved = await suaThongTinKho(sua.row.empCode, { ten: sua.ten, phongBan: sua.phongBan, chucVu: sua.chucVu });
      setRows((prev) => (prev || []).map((x) => (x.empCode === saved.empCode ? saved : x)));
      setSua(null);
      return `Đã lưu thông tin của ${saved.ten} (MSNV ${saved.empCode}).`;
    });
  const add = () =>
    found &&
    run("them", async () => {
      await addQuyen(found.empCode, newQuyen);
      setFound(null);
      setMsnv("");
      load();
      return `Đã cấp quyền cho ${found.ten || found.empCode}. Mã PIN mặc định ${pinMacDinh}.`;
    });
  const toggle = (r: QuyenRow, k: KhoQuyen) =>
    run(`q:${r.empCode}`, async () => {
      const next = r.quyen.includes(k) ? r.quyen.filter((x) => x !== k) : [...r.quyen, k];
      const saved = await updateQuyen(r.empCode, next);
      setRows((prev) => (prev || []).map((x) => (x.empCode === r.empCode ? saved : x)));
      return `Đã lưu quyền của ${r.ten || r.empCode}.`;
    });
  const savePin = () =>
    pinFor &&
    run(`pin:${pinFor.empCode}`, async () => {
      const saved = await setQuyenPin(pinFor.empCode, pinVal.trim());
      setRows((prev) => (prev || []).map((x) => (x.empCode === saved.empCode ? saved : x)));
      setPinFor(null);
      setPinVal("");
      return `Đã đặt lại mã PIN của ${saved.ten || saved.empCode}${pinVal.trim() ? "" : ` về ${pinMacDinh}`}.`;
    });
  const remove = (r: QuyenRow) => {
    if (!confirm(`Gỡ quyền dùng app Kho vật tư của ${r.ten || r.empCode}?`)) return;
    run(`xoa:${r.empCode}`, async () => {
      await removeQuyen(r.empCode);
      setRows((prev) => (prev || []).filter((x) => x.empCode !== r.empCode));
      return `Đã gỡ quyền của ${r.ten || r.empCode}.`;
    });
  };

  const key = plain(q.trim());
  const shown = (rows || []).filter((r) => !key || plain(`${r.empCode} ${r.ten} ${r.phongBan}`).includes(key));
  const pinOk = !pinVal.trim() || /^\d{4,6}$/.test(pinVal.trim());

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Phân quyền app kho trên điện thoại">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-black/35" />
      <div className="relative flex h-full w-full max-w-[1040px] flex-col bg-[#F3F5F4] shadow-2xl motion-safe:animate-[khoDrawer_200ms_ease-out]">
        <div className="flex items-start justify-between gap-3 border-b border-[#D5DBD6] bg-white px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[20px] font-bold leading-tight">Cài đặt</h2>
            <div role="tablist" aria-label="Mục cài đặt" className="mt-2 flex flex-wrap gap-1.5">
              {([["web", "Người dùng web"], ["app", "App điện thoại & khác"]] as const).map(([k, t]) => (
                <button key={k} type="button" role="tab" aria-selected={trang === k} onClick={() => setTrang(k)} className={`min-h-10 rounded-xl px-4 text-[14.5px] font-semibold ${trang === k ? "bg-[#0B6B3A] text-white" : "border border-[#D5DDD8] bg-white text-[#26302B] hover:bg-[#F4F6F4]"}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-[#F4F6F4]">
            <IconX size={19} />
          </button>
        </div>
        {trang === "web" ? (
          <div className="flex-1 overflow-y-auto p-5">
            <KhoNguoiDungWeb chucNang={chucNang} nhoms={nhoms} />
          </div>
        ) : (
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <ul className="list-disc space-y-1 rounded-xl border border-[#E3E8E5] bg-white py-3 pl-9 pr-4 text-[14px] leading-relaxed text-[#3F4A44] marker:text-[#9AA59E]">
            <li>
              Người được cấp quyền đăng nhập app bằng <b>MSNV + mã PIN</b>. PIN mặc định <b>{pinMacDinh}</b>, chỉ quản lý đổi được (nút Đặt PIN).
            </li>
            <li>Ai được cấp quyền cũng tra cứu tem, xem tồn kho và lịch sử được. Chức năng không được tích thì nút đó không hiện trong app.</li>
            <li>Nhóm quản trị của web có đủ quyền trong app, nhưng cũng phải được cấp PIN ở đây trước.</li>
            <li>Nhập sai PIN 5 lần liên tiếp thì tạm khoá 15 phút. Đặt lại PIN sẽ mở khoá ngay.</li>
            <li>
              <b>Xuất kho</b>: trên app quét tem xuất ngay (không cần phiếu), hoặc xuất theo yêu cầu xuất đã duyệt. <b>Duyệt yêu cầu xuất</b>: dùng ở link
              /duyet-xuat và mục Duyệt yêu cầu xuất trên web kho.
            </li>
            <li>
              MSNV chưa có tài khoản: bấm <b>Tạo tài khoản mới</b> để tạo tài khoản nhân viên và cấp quyền cùng lúc. Nút bút chì ở từng dòng sửa họ tên, phòng ban, chức vụ.
            </li>
          </ul>

          {error && (
            <p className="flex items-start gap-2 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">
              <IconAlertTriangle size={18} className="mt-px shrink-0" />
              {error}
            </p>
          )}
          {msg && (
            <p className="flex items-start gap-2 rounded-xl bg-[#EAF5EE] px-4 py-3 text-[14px] text-[#08572F]">
              <IconCircleCheck size={18} className="mt-px shrink-0" />
              {msg}
            </p>
          )}

          <section className="rounded-2xl border border-[#E3E8E5] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16px] font-bold">Cấp quyền cho người mới</h3>
              {!tao && (
                <button
                  type="button"
                  onClick={() => moTao(/^\d{9}$/.test(msnv.trim()) ? msnv.trim() : "")}
                  className={`${BTN_LINE} min-h-10 px-4 text-[14px]`}
                >
                  <IconUserPlus size={17} /> Tạo tài khoản mới
                </button>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                lookup();
              }}
              className="mt-3 flex flex-wrap gap-2"
            >
              <input
                value={msnv}
                onChange={(e) => setMsnv(e.target.value)}
                placeholder="Nhập MSNV, ví dụ NV0001"
                aria-label="MSNV người được cấp quyền"
                className="min-h-10 min-w-[220px] flex-1 rounded-xl border border-[#D5DDD8] px-3.5 text-[14px] focus:border-[#0B6B3A] focus:outline-none"
              />
              <button type="submit" disabled={!msnv.trim() || busy === "tim"} className={`${BTN_LINE} min-h-10`}>
                {busy === "tim" ? <IconLoader2 size={17} className="animate-spin" /> : <IconSearch size={17} />} Tìm
              </button>
            </form>
            {found && (
              <div className="mt-3 rounded-xl border border-[#D8E6DD] bg-[#F5FAF7] p-3.5">
                <div className="text-[16px] font-bold">
                  {found.ten || found.empCode} <span className="text-[13.5px] font-medium text-[#5B6660]">MSNV {found.empCode}</span>
                </div>
                {found.phongBan && <div className="text-[13.5px] text-[#5B6660]">{found.phongBan}</div>}
                {found.daCo ? (
                  <p className="mt-2 text-[14px] font-semibold text-[#B45309]">Người này đã có trong danh sách bên dưới.</p>
                ) : (
                  <>
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                      {COT_HIEN.map((k) => (
                        <label key={k} className="flex cursor-pointer items-center gap-2 text-[14px]">
                          <input
                            type="checkbox"
                            checked={newQuyen.includes(k)}
                            onChange={() => setNewQuyen((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))}
                            className="h-[18px] w-[18px] accent-[#0B6B3A]"
                          />
                          {COT[k]}
                        </label>
                      ))}
                    </div>
                    <button type="button" onClick={add} disabled={busy === "them"} className={`${BTN_MAIN} mt-3`}>
                      {busy === "them" ? <IconLoader2 size={18} className="animate-spin" /> : <IconUserPlus size={18} />} Cấp quyền
                    </button>
                  </>
                )}
              </div>
            )}
            {chuaCo && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F3D9B5] bg-[#FFF8EE] p-3.5">
                <p className="text-[14px] text-[#7A4A12]">
                  <b>MSNV {chuaCo}</b> chưa có tài khoản trong hệ thống.
                </p>
                <button type="button" onClick={() => moTao(chuaCo)} className={`${BTN_MAIN} min-h-10 px-4 text-[14px]`}>
                  <IconUserPlus size={17} /> Tạo tài khoản cho MSNV này
                </button>
              </div>
            )}
            {tao && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  taoTaiKhoan();
                }}
                aria-label="Tạo tài khoản mới"
                className="mt-3 rounded-xl border border-[#D8E6DD] bg-[#F5FAF7] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-[15px] font-bold">Tạo tài khoản mới</h4>
                    <p className="mt-0.5 text-[13px] text-[#5B6660]">
                      Tài khoản nhân viên (đăng nhập được cả web chính như mọi nhân viên) và quyền dùng app kho, tạo cùng lúc.
                    </p>
                  </div>
                  <button type="button" onClick={() => setTao(null)} aria-label="Đóng form tạo tài khoản" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-[#E7EFEA]">
                    <IconX size={17} />
                  </button>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Truong label="MSNV" batBuoc loi={loiMsnv}>
                    <input
                      autoFocus={!tao.empCode}
                      value={tao.empCode}
                      onChange={(e) => doiTao({ empCode: e.target.value.replace(/\D/g, "").slice(0, 9) })}
                      placeholder="Ví dụ NV0001"
                      aria-required
                      className={O_NHAP}
                    />
                  </Truong>
                  <Truong label="Họ tên" batBuoc phu={tao.ten.trim() && hoaTen(tao.ten) !== tao.ten.trim() ? `Lưu thành: ${hoaTen(tao.ten)}` : undefined}>
                    <input
                      autoFocus={!!tao.empCode}
                      value={tao.ten}
                      onChange={(e) => doiTao({ ten: e.target.value.slice(0, 120) })}
                      placeholder="Ví dụ NGUYỄN VĂN A"
                      aria-required
                      className={O_NHAP}
                    />
                  </Truong>
                  <Truong label="Phòng ban" batBuoc phu="Gõ để chọn phòng ban đang có, hoặc gõ tên mới">
                    <input
                      value={tao.phongBan}
                      onChange={(e) => doiTao({ phongBan: e.target.value.slice(0, 120) })}
                      list="kho-goi-y-phong-ban"
                      placeholder="Ví dụ KHO VT MẪU"
                      aria-required
                      className={O_NHAP}
                    />
                  </Truong>
                  <Truong label="Chức vụ" phu="Không bắt buộc">
                    <input
                      value={tao.chucVu}
                      onChange={(e) => doiTao({ chucVu: e.target.value.slice(0, 80) })}
                      list="kho-goi-y-chuc-vu"
                      placeholder="Ví dụ NV"
                      className={O_NHAP}
                    />
                  </Truong>
                  <Truong label="Mã PIN app kho" loi={loiPin} phu={`Để trống là mã mặc định ${pinMacDinh}`}>
                    <input
                      value={tao.pin}
                      onChange={(e) => doiTao({ pin: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                      inputMode="numeric"
                      placeholder="4 đến 6 chữ số"
                      className={`${O_NHAP} ${tao.pin ? "tracking-[0.2em]" : ""}`}
                    />
                  </Truong>
                </div>
                <fieldset className="mt-4">
                  <legend className="text-[13px] font-semibold text-[#3F4A44]">Được làm trong app kho</legend>
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                    {COT_HIEN.map((k) => (
                      <label key={k} className="flex cursor-pointer items-center gap-2 text-[14px]">
                        <input
                          type="checkbox"
                          checked={tao.quyen.includes(k)}
                          onChange={() => doiTao({ quyen: tao.quyen.includes(k) ? tao.quyen.filter((x) => x !== k) : [...tao.quyen, k] })}
                          className="h-[18px] w-[18px] accent-[#0B6B3A]"
                        />
                        {COT[k]}
                      </label>
                    ))}
                  </div>
                  {!tao.quyen.length && <p className="mt-1.5 text-[12.5px] text-[#5B6660]">Không tích ô nào: chỉ tra cứu tem, xem tồn kho và lịch sử.</p>}
                </fieldset>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="submit" disabled={!taoOk || busy === "tao"} className={BTN_MAIN}>
                    {busy === "tao" ? <IconLoader2 size={18} className="animate-spin" /> : <IconUserPlus size={18} />} Tạo tài khoản và cấp quyền
                  </button>
                  <button type="button" onClick={() => setTao(null)} className={BTN_LINE}>
                    Huỷ
                  </button>
                </div>
              </form>
            )}
            <datalist id="kho-goi-y-phong-ban">
              {goiY.phongBan.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <datalist id="kho-goi-y-chuc-vu">
              {goiY.chucVu.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </section>

          <section className="rounded-2xl border border-[#E3E8E5] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[16px] font-bold">Người được dùng app ({rows ? rows.length : "…"})</h3>
              <SearchBox value={q} onChange={setQ} placeholder="Tìm MSNV, họ tên, phòng ban" className="w-full sm:w-[260px]" />
            </div>
            <div className="mt-3 overflow-auto rounded-xl border border-[#E3E8E5]">
              <table className="w-full">
                <thead className="bg-[#F6F8F7]">
                  <tr>
                    <th className={TH}>Người dùng</th>
                    {COT_HIEN.map((k) => (
                      <th key={k} className={`${TH} text-center`}>
                        {COT[k]}
                      </th>
                    ))}
                    <th className={TH}>Mã PIN</th>
                    <th className="w-24" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.empCode} className="border-t border-[#EEF1EF]">
                      <td className={`${TD} min-w-[180px]`}>
                        <div className="font-semibold">{r.ten || r.empCode}</div>
                        <div className="text-[12.5px] text-[#5B6660]">
                          MSNV {r.empCode}
                          {r.phongBan ? `, ${r.phongBan}` : ""}
                        </div>
                      </td>
                      {COT_HIEN.map((k) => (
                        <td key={k} className="px-2 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={r.quyen.includes(k)}
                            disabled={busy === `q:${r.empCode}`}
                            onChange={() => toggle(r, k)}
                            aria-label={`${COT[k]} của ${r.ten || r.empCode}`}
                            className="h-[18px] w-[18px] cursor-pointer accent-[#0B6B3A]"
                          />
                        </td>
                      ))}
                      <td className={`${TD} whitespace-nowrap text-[13px]`}>
                        {r.khoaDen ? (
                          <span className="font-semibold text-[#C2410C]">Đang khoá tới {fmtDateTime(r.khoaDen).split(" ")[0]}</span>
                        ) : r.pinMacDinh ? (
                          <span className="text-[#B45309]">Mặc định</span>
                        ) : (
                          <span className="text-[#0B6B3A]">Đã đổi</span>
                        )}
                      </td>
                      <td className="pr-3">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setSua({ row: r, ten: r.ten, phongBan: r.phongBan, chucVu: r.chucVu })}
                            aria-label={`Sửa thông tin của ${r.ten || r.empCode}`}
                            title="Sửa họ tên, phòng ban, chức vụ"
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#3F4A44] hover:bg-[#EEF3F0]"
                          >
                            <IconPencil size={18} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPinFor(r);
                              setPinVal("");
                            }}
                            aria-label={`Đặt PIN cho ${r.ten || r.empCode}`}
                            title="Đặt lại mã PIN"
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#3F4A44] hover:bg-[#EEF3F0]"
                          >
                            <IconKey size={18} />
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(r)}
                            aria-label={`Gỡ quyền của ${r.ten || r.empCode}`}
                            title="Gỡ quyền"
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9A3412] hover:bg-[#FFF5EC]"
                          >
                            {busy === `xoa:${r.empCode}` ? <IconLoader2 size={18} className="animate-spin" /> : <IconTrash size={18} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows && !shown.length && (
                <p className="px-5 py-8 text-center text-[14px] text-[#5B6660]">{rows.length ? "Không có ai khớp." : "Chưa cấp quyền cho ai. Nhập MSNV ở khung phía trên."}</p>
              )}
              {!rows && !error && (
                <div className="flex justify-center py-8">
                  <IconLoader2 size={22} className="animate-spin text-[#9AA59E]" />
                </div>
              )}
            </div>
          </section>

          <TyGiaSection />
          <ZaloSection />
          <NoiNhanSection />
        </div>
        )}
      </div>

      {pinFor && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Đặt lại mã PIN">
          <button type="button" aria-label="Đóng" onClick={() => setPinFor(null)} className="absolute inset-0 cursor-default bg-black/40" />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pinOk) savePin();
            }}
            className="relative w-full max-w-[400px] rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-[18px] font-bold">Đặt lại mã PIN</h3>
            <p className="mt-1 text-[14px] text-[#5B6660]">
              Cho {pinFor.ten || pinFor.empCode} (MSNV {pinFor.empCode}). Để trống là về mã mặc định {pinMacDinh}.
            </p>
            <input
              autoFocus
              value={pinVal}
              onChange={(e) => setPinVal(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              placeholder={`4 đến 6 chữ số (trống = ${pinMacDinh})`}
              aria-label="Mã PIN mới"
              className="mt-3 min-h-11 w-full rounded-xl border border-[#D5DDD8] px-3.5 text-[18px] tracking-[0.3em] focus:border-[#0B6B3A] focus:outline-none"
            />
            {!pinOk && <p className="mt-2 text-[13px] font-semibold text-[#C2410C]">Mã PIN gồm 4 đến 6 chữ số.</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setPinFor(null)} className={BTN_LINE}>
                Huỷ
              </button>
              <button type="submit" disabled={!pinOk || busy === `pin:${pinFor.empCode}`} className={BTN_MAIN}>
                {busy === `pin:${pinFor.empCode}` && <IconLoader2 size={18} className="animate-spin" />} Lưu mã PIN
              </button>
            </div>
          </form>
        </div>
      )}
      {sua && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Sửa thông tin">
          <button type="button" aria-label="Đóng" onClick={() => setSua(null)} className="absolute inset-0 cursor-default bg-black/40" />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              luuSua();
            }}
            className="relative w-full max-w-[460px] rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-[18px] font-bold">Sửa thông tin</h3>
            <p className="mt-1 text-[14px] text-[#5B6660]">
              MSNV {sua.row.empCode}. Lưu vào hồ sơ tài khoản chung; lần tải danh sách nhân sự sau có thể ghi đè.
            </p>
            <div className="mt-3 space-y-3">
              <Truong label="Họ tên" batBuoc phu={sua.ten.trim() && hoaTen(sua.ten) !== sua.ten.trim() ? `Lưu thành: ${hoaTen(sua.ten)}` : undefined}>
                <input autoFocus value={sua.ten} onChange={(e) => setSua({ ...sua, ten: e.target.value.slice(0, 120) })} aria-required className={O_NHAP} />
              </Truong>
              <Truong label="Phòng ban" batBuoc>
                <input
                  value={sua.phongBan}
                  onChange={(e) => setSua({ ...sua, phongBan: e.target.value.slice(0, 120) })}
                  list="kho-goi-y-phong-ban"
                  aria-required
                  className={O_NHAP}
                />
              </Truong>
              <Truong label="Chức vụ" phu="Không bắt buộc">
                <input value={sua.chucVu} onChange={(e) => setSua({ ...sua, chucVu: e.target.value.slice(0, 80) })} list="kho-goi-y-chuc-vu" className={O_NHAP} />
              </Truong>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setSua(null)} className={BTN_LINE}>
                Huỷ
              </button>
              <button type="submit" disabled={!suaOk || busy === `sua:${sua.row.empCode}`} className={BTN_MAIN}>
                {busy === `sua:${sua.row.empCode}` && <IconLoader2 size={18} className="animate-spin" />} Lưu
              </button>
            </div>
          </form>
        </div>
      )}
      <style>{`@keyframes khoDrawer{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}`}</style>
    </div>
  );
}

// Nơi nhận khi xuất kho (30/10/2026): thủ kho chọn 1 nơi mỗi lần xuất trên app — chỉ ghi lại, không đổi số lượng. Nhóm
// quản trị thêm / đổi tên / xoá ở đây; xoá không đổi tên đã ghi ở các lần xuất cũ. 4/11/2026: app tạm ẩn chọn nơi nhận (làm
// sau); danh mục vẫn gợi ý ô Đơn vị nhận khi tạo yêu cầu xuất.
// Thông báo Zalo nhóm kho (5/11/2026): bot gửi vào 1 nhóm khi duyệt / xuất mà tồn không đủ và khi nhập thiếu so với chứng từ (sau 10
// phút vẫn thiếu). Tìm nhóm: nhắn 1 tin có tag bot trong nhóm rồi bấm Tìm nhóm; hoặc dán mã nhóm. Gửi thử + 20 tin gần nhất.
// 9/11/2026: thêm nhóm kiểm kê riêng (chỉ nhận tin kiểm kê lệch); nhóm kho nhận thêm nhắc duyệt, tem cần in lại, tóm tắt 16h30.
const ZALO_LOAI: Record<string, string> = {
  XUAT_THIEU: "Xuất thiếu",
  NHAP_THIEU: "Nhập thiếu",
  NHAC_DUYET: "Nhắc duyệt",
  TOM_TAT: "Tóm tắt cuối ngày",
  IN_LAI: "Tem cần in lại",
  KIEM_KE: "Kiểm kê lệch",
  THU: "Gửi thử",
};
const ZALO_NHOM_TEN = { kho: "nhóm kho", kk: "nhóm kiểm kê" } as const;
function ZaloSection() {
  const [d, setD] = useState<ZaloCaiDat | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [maTay, setMaTay] = useState("");
  useEffect(() => {
    fetchZalo()
      .then(setD)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được cài đặt Zalo"));
  }, []);
  async function run(k: string, fn: () => Promise<ZaloCaiDat>, xong?: (r: ZaloCaiDat) => string) {
    setBusy(k);
    setError(null);
    setMsg(null);
    try {
      const r = await fn();
      setD((x) => ({ ...r, bot: r.bot === undefined ? x?.bot : r.bot }));
      if (xong) setMsg(xong(r));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thực hiện được");
    } finally {
      setBusy(null);
    }
  }
  const nut = "min-h-10 rounded-xl border border-[#D5DDD8] bg-white px-3.5 text-[14px] font-semibold text-[#26302B] hover:bg-[#F5F8F6] disabled:opacity-50";
  return (
    <section className="rounded-2xl border border-[#E3E8E5] bg-white p-4">
      <h3 className="text-[16px] font-bold">Thông báo Zalo nhóm kho</h3>
      <p className="mt-0.5 text-[13.5px] leading-relaxed text-[#5B6660]">
        Nhóm kho nhận tin khi xuất mà tồn kho không đủ, nhập thiếu so với chứng từ (sau 10 phút vẫn chưa đủ), yêu cầu xuất chờ duyệt quá 2 giờ (trong giờ
        làm), chứng từ vừa sửa làm tem phải in lại, và tin tóm tắt lúc 16h30 thứ 2 – thứ 7. Nhóm kiểm kê chỉ nhận tin khi kiểm kê bị lệch. Cùng phiếu,
        cùng mã chỉ báo lại khi số thiếu thay đổi.
      </p>
      {!d && !error && <p className="mt-3 text-[14px] text-[#5B6660]">Đang tải…</p>}
      {d && (
        <div className="mt-3 space-y-3">
          <dl className="grid gap-x-4 gap-y-1.5 text-[14px] sm:grid-cols-[140px_1fr]">
            <dt className="text-[#5B6660]">Bot</dt>
            <dd className="font-semibold">
              {!d.coToken ? (
                <span className="text-[#9A3412]">Chưa cài token bot (secret KHO_ZALO_BOT_TOKEN trên máy chủ)</span>
              ) : d.bot?.loi ? (
                <span className="text-[#9A3412]">Token lỗi: {d.bot.loi}</span>
              ) : (
                <span className="text-[#08572F]">Đã kết nối{d.bot?.ten ? `: ${d.bot.ten}` : ""}</span>
              )}
            </dd>
            {(["kho", "kk"] as const).map((loai) => {
              const nh = loai === "kk" ? d.nhomKk : d.nhom;
              return (
                <Fragment key={loai}>
                  <dt className="text-[#5B6660]">{loai === "kk" ? "Nhóm kiểm kê" : "Nhóm kho"}</dt>
                  <dd className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    {nh ? (
                      <span className="font-semibold">
                        {nh.ten || "Nhóm Zalo"} <span className="font-normal text-[#5B6660]">({nh.id})</span>
                      </span>
                    ) : (
                      <span className="font-semibold text-[#9A3412]">{loai === "kk" ? "Chưa chọn, tin kiểm kê lệch chưa gửi" : "Chưa chọn, chưa gửi tin nào"}</span>
                    )}
                    {nh && (
                      <span className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => run(`thu:${loai}`, () => guiThuZalo(loai), () => `Đã gửi tin thử vào ${ZALO_NHOM_TEN[loai]}`)}
                          disabled={!!busy || !d.coToken}
                          className={`${nut} min-h-8 px-2.5 text-[13px]`}
                        >
                          {busy === `thu:${loai}` && <IconLoader2 size={16} className="mr-1 inline animate-spin" />}Gửi thử
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            confirm(`Bỏ ${ZALO_NHOM_TEN[loai]}? Bot sẽ không gửi ${loai === "kk" ? "tin kiểm kê lệch" : "các tin của nhóm kho"} nữa.`) &&
                            run(`bo:${loai}`, () => luuNhomZalo(null, "", loai), () => `Đã bỏ ${ZALO_NHOM_TEN[loai]}`)
                          }
                          disabled={!!busy}
                          className={`${nut} min-h-8 px-2.5 text-[13px]`}
                        >
                          Bỏ nhóm
                        </button>
                      </span>
                    )}
                  </dd>
                </Fragment>
              );
            })}
            <dt className="text-[#5B6660]">Trả lời khi tag</dt>
            <dd className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {d.hoi?.bat ? (
                <span className="font-semibold text-[#08572F]">Đang bật{d.hoi.coAi ? ", có AI hiểu câu hỏi tự do" : " (web chưa có Workers AI: chỉ hiểu câu lệnh cố định)"}</span>
              ) : (
                <span className="font-semibold text-[#5B6660]">Đang tắt, bot chỉ gửi thông báo</span>
              )}
              <button
                type="button"
                onClick={() => {
                  const bat = !d.hoi?.bat;
                  if (!bat && !confirm("Tắt trả lời khi tag? Người trong nhóm tag bot sẽ không được trả lời nữa.")) return;
                  run("hoi", () => batHoiZalo(bat), (r) => (bat ? "Đã bật. Vào nhóm kho, gõ \"@<tên bot> hướng dẫn\" để thử." : `Đã tắt trả lời khi tag${r.canhBao ? ` (Zalo báo: ${r.canhBao})` : ""}`));
                }}
                disabled={!!busy || !d.coToken}
                className={`${d.hoi?.bat ? nut : BTN_MAIN} min-h-8 px-2.5 text-[13px]`}
              >
                {busy === "hoi" && <IconLoader2 size={16} className="mr-1 inline animate-spin" />}
                {d.hoi?.bat ? "Tắt" : "Bật trả lời khi tag"}
              </button>
            </dd>
          </dl>
          <p className="text-[13px] leading-relaxed text-[#5B6660]">
            Trả lời khi tag: người trong nhóm kho / nhóm kiểm kê tag bot rồi hỏi, ví dụ &quot;@Bot tồn P12SL38326&quot;, &quot;@Bot kệ K1 T2&quot;, &quot;@Bot chờ duyệt&quot;, &quot;@Bot hôm nay&quot;,
            hoặc hỏi tự nhiên. Bot chỉ tra cứu, không nhập / xuất gì. Mỗi người tối đa 5 câu / phút.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                run("tim", timNhomZalo, (r) =>
                  r.quaHook ? "Đang bật trả lời khi tag: nhóm tự hiện bên dưới khi có người tag bot trong nhóm" : r.thay ? `Thấy ${r.thay} tin trong nhóm` : "Chưa thấy tin mới trong nhóm nào"
                )
              }
              disabled={!!busy || !d.coToken}
              className={nut}
            >
              {busy === "tim" && <IconLoader2 size={18} className="mr-1 inline animate-spin" />}Tìm nhóm
            </button>
          </div>
          <p className="text-[13px] text-[#5B6660]">Tìm nhóm: thêm bot vào nhóm Zalo, nhắn 1 tin có tag bot, rồi bấm Tìm nhóm và chọn nhóm bên dưới.</p>
          {!!d.nhoms.length && (
            <ul className="divide-y divide-[#EEF1EF] rounded-xl border border-[#E3E8E5]">
              {d.nhoms.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center gap-2 px-3.5 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-semibold">{n.ten || `Nhóm ${n.id}`}</span>
                    <span className="block truncate text-[12.5px] text-[#5B6660]">
                      {n.id}
                      {n.tinCuoi ? `, tin cuối: ${n.nguoi ? `${n.nguoi}: ` : ""}${n.tinCuoi}` : ""}
                    </span>
                  </span>
                  {(["kho", "kk"] as const).map((loai) =>
                    (loai === "kk" ? d.nhomKk : d.nhom)?.id === n.id ? (
                      <span key={loai} className="rounded-lg bg-[#EAF5EE] px-2.5 py-1 text-[13px] font-semibold text-[#08572F]">
                        Đang là {ZALO_NHOM_TEN[loai]}
                      </span>
                    ) : (
                      <button
                        key={loai}
                        type="button"
                        onClick={() => run(`chon:${loai}:${n.id}`, () => luuNhomZalo(n.id, n.ten, loai), () => `Đã chọn ${n.ten || n.id} làm ${ZALO_NHOM_TEN[loai]}`)}
                        disabled={!!busy}
                        className={loai === "kho" ? `${BTN_MAIN} min-h-9` : `${nut} min-h-9`}
                      >
                        Chọn làm {ZALO_NHOM_TEN[loai]}
                      </button>
                    )
                  )}
                </li>
              ))}
            </ul>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const loai = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "kk" ? "kk" : "kho";
              if (maTay.trim()) run("tay", () => luuNhomZalo(maTay.trim(), "", loai), () => `Đã lưu mã ${ZALO_NHOM_TEN[loai]}`).then(() => setMaTay(""));
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input value={maTay} onChange={(e) => setMaTay(e.target.value.slice(0, 100))} placeholder="Hoặc dán mã nhóm, ví dụ zgr-…" aria-label="Mã nhóm Zalo" className={`${O_NHAP} max-w-[320px] flex-1`} />
            <button type="submit" value="kho" disabled={!!busy || !maTay.trim()} className={nut}>
              Lưu làm nhóm kho
            </button>
            <button type="submit" value="kk" disabled={!!busy || !maTay.trim()} className={nut}>
              Lưu làm nhóm kiểm kê
            </button>
          </form>
          {error && <p className="text-[13.5px] font-semibold text-[#C2410C]">{error}</p>}
          {msg && <p className="text-[13.5px] font-semibold text-[#08572F]">{msg}</p>}
          <details className="rounded-xl border border-[#E3E8E5]" open={!!d.tin.length}>
            <summary className="cursor-pointer px-3.5 py-2.5 text-[14px] font-semibold">20 tin gần nhất ({d.tin.length})</summary>
            {d.tin.length ? (
              <ul className="divide-y divide-[#EEF1EF] border-t border-[#EEF1EF]">
                {d.tin.map((t) => (
                  <li key={t.id} className="px-3.5 py-2.5 text-[13.5px]">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{ZALO_LOAI[t.loai] || t.loai}</span>
                      <span className={`rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${t.ok ? "bg-[#EAF5EE] text-[#08572F]" : "bg-[#FFF5EC] text-[#9A3412]"}`}>{t.ok ? "Đã gửi" : "Lỗi"}</span>
                      <span className="text-[#5B6660]">{fmtDateTime(t.luc)}</span>
                    </span>
                    <span className="mt-1 block whitespace-pre-line text-[#3F4A44]">{t.noiDung}</span>
                    {t.loi && <span className="mt-1 block text-[#9A3412]">{t.loi}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t border-[#EEF1EF] px-3.5 py-3 text-[13.5px] text-[#5B6660]">Chưa gửi tin nào.</p>
            )}
          </details>
          {!!d.hoi?.bat && (
            <details className="rounded-xl border border-[#E3E8E5]">
              <summary className="cursor-pointer px-3.5 py-2.5 text-[14px] font-semibold">Tin Zalo gửi tới web ({d.hoi.hook?.length || 0})</summary>
              <div className="border-t border-[#EEF1EF] px-3.5 py-2.5 text-[13px] text-[#5B6660]">
                Mỗi lần Zalo chuyển 1 tin trong nhóm về web là 1 dòng. Tag bot mà không có dòng mới nghĩa là Zalo chưa gửi tin về.
                {d.webhook && <span className="mt-1 block break-all font-mono text-[12px] text-[#3F4A44]">Zalo: {d.webhook}</span>}
              </div>
              {d.hoi.hook?.length ? (
                <ul className="divide-y divide-[#EEF1EF] border-t border-[#EEF1EF]">
                  {d.hoi.hook.map((h) => (
                    <li key={h.id} className="px-3.5 py-2 text-[13px]">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${h.hopLe ? "bg-[#E8F5EC] text-[#166534]" : "bg-[#FFF5EC] text-[#9A3412]"}`}>
                          {h.hopLe ? "Hợp lệ" : "Bị chặn"}
                        </span>
                        <span className="text-[#5B6660]">{fmtDateTime(h.luc)}</span>
                        {h.ketQua && <span className="font-semibold text-[#26302B]">{h.ketQua}</span>}
                      </span>
                      <span className="mt-0.5 block break-all text-[#3F4A44]">{h.tomTat}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="border-t border-[#EEF1EF] px-3.5 py-2.5 text-[13.5px] text-[#5B6660]">Chưa có tin nào.</p>
              )}
            </details>
          )}
          {!!d.hoi?.gan.length && (
            <details className="rounded-xl border border-[#E3E8E5]">
              <summary className="cursor-pointer px-3.5 py-2.5 text-[14px] font-semibold">Câu hỏi gần đây ({d.hoi.gan.length})</summary>
              <ul className="divide-y divide-[#EEF1EF] border-t border-[#EEF1EF]">
                {d.hoi.gan.map((h) => (
                  <li key={h.id} className="px-3.5 py-2.5 text-[13.5px]">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{h.nguoi || "Người dùng Zalo"}</span>
                      {h.ai && <span className="rounded-md bg-[#EEF2FF] px-1.5 py-0.5 text-[12px] font-semibold text-[#3730A3]">AI</span>}
                      {h.loi && <span className="rounded-md bg-[#FFF5EC] px-1.5 py-0.5 text-[12px] font-semibold text-[#9A3412]">Lỗi</span>}
                      <span className="text-[#5B6660]">{fmtDateTime(h.luc)}</span>
                    </span>
                    <span className="mt-1 block text-[#26302B]">{h.cauHoi}</span>
                    {h.traLoi && <span className="mt-1 block max-h-40 overflow-auto whitespace-pre-line rounded-lg bg-[#F5F8F6] px-2.5 py-1.5 text-[#3F4A44]">{h.traLoi}</span>}
                    {h.loi && <span className="mt-1 block text-[#9A3412]">{h.loi}</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {!d && error && <p className="mt-2 text-[13.5px] font-semibold text-[#C2410C]">{error}</p>}
    </section>
  );
}
// Giá trị tiền trong báo cáo (5/11/2026): bảng giá MB52 đã nạp + tỷ giá USD → đồng cho mã chưa có trong MB52 (đơn giá chứng từ ghi USD).
function TyGiaSection() {
  const [d, setD] = useState<TyGia | null>(null);
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    fetchTyGia()
      .then((r) => {
        setD(r);
        setV(r.tyGia ? String(r.tyGia) : "");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được tỷ giá"));
  }, []);
  async function luu() {
    const so = Number(v.replace(/[.,\s]/g, ""));
    if (v.trim() && !(so >= 1000)) return setError("Gõ tỷ giá bằng số đồng, ví dụ 26000");
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const r = await luuTyGia(v.trim() ? so : null);
      setD(r);
      setV(r.tyGia ? String(r.tyGia) : "");
      setMsg(r.tyGia ? `Đã lưu tỷ giá ${r.tyGia.toLocaleString("vi-VN")} đồng / USD` : "Đã xoá tỷ giá");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(false);
    }
  }
  const ngay = d?.giaNgay ? `${Number(d.giaNgay.slice(8, 10))}.${Number(d.giaNgay.slice(5, 7))}.${d.giaNgay.slice(0, 4)}` : "";
  return (
    <section className="rounded-2xl border border-[#E3E8E5] bg-white p-4">
      <h3 className="text-[16px] font-bold">Giá trị tiền trong báo cáo</h3>
      <p className="mt-0.5 text-[13.5px] text-[#5B6660]">
        Chỉ nhóm quản trị thấy tiền. Giá lấy theo file MB52
        {d ? (d.soMa ? ` ngày ${ngay}: ${d.soMa.toLocaleString("vi-VN")} mã, ${d.soMaCoGia.toLocaleString("vi-VN")} mã có giá.` : ": chưa nạp bảng giá.") : "…"} Mã chưa có
        trong MB52 lấy đơn giá trên chứng từ NCU; chứng từ ghi USD thì đổi theo tỷ giá dưới đây.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          luu();
        }}
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        <label className="flex items-center gap-2 whitespace-nowrap text-[14px] font-semibold text-[#26302B]">
          Tỷ giá USD
          <input value={v} onChange={(e) => setV(e.target.value.slice(0, 12))} inputMode="numeric" placeholder="ví dụ 26000" aria-label="Tỷ giá USD ra đồng" className={`${O_NHAP} w-[160px]`} />
          <span className="font-normal text-[#5B6660]">đồng</span>
        </label>
        <button type="submit" disabled={busy || !d} className={`${BTN_MAIN} min-h-10`}>
          {busy && <IconLoader2 size={18} className="animate-spin" />} Lưu tỷ giá
        </button>
        {d?.luc && d.nguoiSua && <span className="text-[13px] text-[#5B6660]">Sửa lần cuối: {d.nguoiSua}, {fmtDateTime(d.luc)}</span>}
      </form>
      {error && <p className="mt-2 text-[13.5px] font-semibold text-[#C2410C]">{error}</p>}
      {msg && <p className="mt-2 text-[13.5px] font-semibold text-[#08572F]">{msg}</p>}
    </section>
  );
}
function NoiNhanSection() {
  const [ds, setDs] = useState<NoiNhan[] | null>(null);
  const [ten, setTen] = useState("");
  const [sua, setSua] = useState<{ id: string; ten: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchNoiNhan()
      .then(setDs)
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách nơi nhận"));
  }, []);
  const xep = (a: NoiNhan[]) => [...a].sort((x, y) => x.ten.localeCompare(y.ten, "vi"));
  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(null);
    }
  }
  const them = () =>
    ten.trim() &&
    run("them", async () => {
      const r = await themNoiNhan(ten.trim());
      setDs((x) => xep([...(x || []), r]));
      setTen("");
    });
  const luu = () =>
    sua &&
    sua.ten.trim() &&
    run(`sua:${sua.id}`, async () => {
      const r = await suaNoiNhan(sua.id, sua.ten.trim());
      setDs((x) => xep((x || []).map((y) => (y.id === r.id ? r : y))));
      setSua(null);
    });
  const xoa = (n: NoiNhan) => {
    if (!confirm(`Xoá nơi nhận ${n.ten}? Các lần xuất đã ghi nơi nhận này vẫn giữ tên.`)) return;
    run(`xoa:${n.id}`, async () => {
      await xoaNoiNhan(n.id);
      setDs((x) => (x || []).filter((y) => y.id !== n.id));
    });
  };
  return (
    <section className="rounded-2xl border border-[#E3E8E5] bg-white p-4">
      <h3 className="text-[16px] font-bold">Nơi nhận khi xuất kho ({ds ? ds.length : "…"})</h3>
      <p className="mt-0.5 text-[13.5px] text-[#5B6660]">Gợi ý ô Đơn vị nhận khi tạo yêu cầu xuất. Chọn nơi nhận lúc xuất trên điện thoại đang tạm ẩn, sẽ làm sau.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          them();
        }}
        className="mt-3 flex flex-wrap gap-2"
      >
        <input value={ten} onChange={(e) => setTen(e.target.value.slice(0, 60))} placeholder="Tên nơi nhận, ví dụ Bồi dán" aria-label="Tên nơi nhận mới" className={`${O_NHAP} max-w-[320px] flex-1`} />
        <button type="submit" disabled={!ten.trim() || busy === "them"} className={`${BTN_MAIN} min-h-10`}>
          {busy === "them" && <IconLoader2 size={18} className="animate-spin" />} Thêm nơi nhận
        </button>
      </form>
      {error && <p className="mt-2 text-[13.5px] font-semibold text-[#C2410C]">{error}</p>}
      {ds && !ds.length && <p className="mt-3 text-[14px] text-[#5B6660]">Chưa có nơi nhận nào. Thủ kho cần ít nhất 1 nơi nhận mới xuất kho được.</p>}
      {!!ds?.length && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {ds.map((n) => (
            <li key={n.id} className="flex min-h-12 items-center gap-2 rounded-xl border border-[#E3E8E5] py-1.5 pl-3.5 pr-1.5">
              {sua?.id === n.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    luu();
                  }}
                  className="flex flex-1 items-center gap-1.5"
                >
                  <input autoFocus value={sua.ten} onChange={(e) => setSua({ ...sua, ten: e.target.value.slice(0, 60) })} aria-label={`Tên mới của ${n.ten}`} className={`${O_NHAP} min-h-9`} />
                  <button type="submit" disabled={!sua.ten.trim() || busy === `sua:${n.id}`} className="min-h-9 rounded-lg bg-[#0B6B3A] px-3 text-[13.5px] font-semibold text-white disabled:opacity-50">
                    Lưu
                  </button>
                  <button type="button" onClick={() => setSua(null)} className="min-h-9 rounded-lg px-2.5 text-[13.5px] font-semibold text-[#5B6660] hover:bg-[#F1F4F2]">
                    Huỷ
                  </button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{n.ten}</span>
                  <button
                    type="button"
                    onClick={() => setSua({ id: n.id, ten: n.ten })}
                    aria-label={`Đổi tên ${n.ten}`}
                    title="Đổi tên"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#3F4A44] hover:bg-[#EEF3F0]"
                  >
                    <IconPencil size={17} />
                  </button>
                  <button
                    type="button"
                    onClick={() => xoa(n)}
                    aria-label={`Xoá ${n.ten}`}
                    title="Xoá"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9A3412] hover:bg-[#FFF5EC]"
                  >
                    {busy === `xoa:${n.id}` ? <IconLoader2 size={17} className="animate-spin" /> : <IconTrash size={17} />}
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
