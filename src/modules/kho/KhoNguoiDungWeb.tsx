"use client";

// Cài đặt → Người dùng web (nhóm quản trị): thêm người từ file Excel (hoặc gõ tay), xem danh sách, giao chức năng web cho từng người
// hay nhiều người một lần, đặt lại mật khẩu, khoá tài khoản. Máy chủ: worker/taikhoan.js (/api/kho/nguoi-dung/*).
import { useCallback, useEffect, useMemo, useState } from "react";
import { IconAlertTriangle, IconCircleCheck, IconDownload, IconFileSpreadsheet, IconLoader2, IconUserPlus, IconX } from "@tabler/icons-react";
import { BTN_LINE, BTN_MAIN, CARD, RowMenu, SearchBox, TD, TH, plain } from "./KhoWebUi";
import {
  KetQuaNhapNguoi, NguoiDungWeb, NguoiTuFile, datMatKhauNguoiDung, fetchNguoiDung, giaoChucNang, khoaNguoiDung, nhapNguoiDung,
} from "./khoApi";

export type ChucNangWeb = { id: string; label: string; nhom: string };
type Nhom = { id: string; ten: string };
const MA_RE = /^[0-9A-Z][0-9A-Z-]{2,29}$/;
const COT = ["Mã nhân viên", "Họ tên", "Phòng ban", "Chức vụ"];
const INPUT = "min-h-11 w-full rounded-xl border border-[#AEBBB3] bg-white px-3 text-[15px] focus:border-[#0B6B3A] focus:outline-none focus:ring-4 focus:ring-[#0B6B3A]/15";

// Đọc file người dùng: tìm hàng tiêu đề trong 10 hàng đầu (có cột mã + cột tên); không có tiêu đề thì cột A–D theo thứ tự.
async function docFile(f: File): Promise<NguoiTuFile[]> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
  const aoa: unknown[][] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: "" });
  const chu = (v: unknown) => plain(String(v ?? "")).trim();
  let dau = -1;
  let cot = { ma: 0, ten: 1, pb: 2, cv: 3 };
  for (let i = 0; i < Math.min(10, aoa.length) && dau < 0; i++) {
    const h = (aoa[i] || []).map(chu);
    const ma = h.findIndex((x) => /^(ma|msnv|ma nv|ma so|ma nhan vien|emp)/.test(x));
    const ten = h.findIndex((x) => /(ho ten|ho va ten|^ten)/.test(x));
    if (ma >= 0 && ten >= 0) {
      dau = i;
      cot = { ma, ten, pb: h.findIndex((x) => /(phong|bo phan)/.test(x)), cv: h.findIndex((x) => /chuc/.test(x)) };
    }
  }
  const o = (r: unknown[], j: number) => (j >= 0 ? String(r[j] ?? "").replace(/\s+/g, " ").trim() : "");
  return aoa
    .map((r, i) => ({ dong: i + 1, empCode: o(r || [], cot.ma).toUpperCase(), name: o(r || [], cot.ten), department: o(r || [], cot.pb), title: o(r || [], cot.cv) }))
    .filter((r, i) => i > dau && (r.empCode || r.name));
}
// File mật khẩu ban đầu (mỗi người 1 mật khẩu ngẫu nhiên) để quản trị gửi riêng từng người.
async function taiFileMatKhau(ds: { empCode: string; name: string; matKhau: string }[]) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.aoa_to_sheet([["Mã nhân viên", "Họ tên", "Mật khẩu ban đầu"], ...ds.map((x) => [x.empCode, x.name, x.matKhau])]);
  ws["!cols"] = [{ wch: 16 }, { wch: 28 }, { wch: 18 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Mật khẩu");
  XLSX.writeFile(wb, `Mat_khau_ban_dau_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
const ngauNhien = () => {
  const A = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return [...crypto.getRandomValues(new Uint8Array(8))].map((x) => A[x % A.length]).join("");
};
async function taiFileMau() {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.aoa_to_sheet([COT, ["NV0001", "NGUYỄN VĂN A", "Kho vật tư", "Thủ kho"], ["NV0002", "TRẦN THỊ B", "Kế hoạch", "Nhân viên"]]);
  ws["!cols"] = [{ wch: 16 }, { wch: 28 }, { wch: 22 }, { wch: 18 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Người dùng");
  XLSX.writeFile(wb, "Mau_nguoi_dung.xlsx");
}

export default function KhoNguoiDungWeb({ chucNang, nhoms }: { chucNang: ChucNangWeb[]; nhoms: Nhom[] }) {
  const [ds, setDs] = useState<NguoiDungWeb[] | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [bao, setBao] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [chon, setChon] = useState<Set<string>>(new Set());
  const [file, setFile] = useState<{ ten: string; dong: NguoiTuFile[] } | null>(null);
  const [tay, setTay] = useState<NguoiTuFile | null>(null);
  // Mật khẩu ban đầu: "rieng" = mỗi người 1 mật khẩu ngẫu nhiên (tải file), "chung" = 1 mật khẩu gõ ở ô.
  const [cachMk, setCachMk] = useState<"rieng" | "chung">("rieng");
  const [matKhau, setMatKhau] = useState("");
  const [mkVuaTao, setMkVuaTao] = useState<{ empCode: string; name: string; matKhau: string }[]>([]);
  const [giao, setGiao] = useState<{ ma: string[]; ds: Set<string>; quanTri?: boolean } | null>(null);
  const [datMk, setDatMk] = useState<{ empCode: string; ten: string; pw: string } | null>(null);

  const tai = useCallback(() => fetchNguoiDung().then(setDs).catch((e) => setLoi(e.message)), []);
  useEffect(() => {
    tai();
  }, [tai]);
  async function lam(viec: () => Promise<string | void>) {
    setBusy(true);
    setLoi(null);
    setBao(null);
    try {
      const m = await viec();
      if (m) setBao(m);
    } catch (e) {
      setLoi(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(false);
    }
  }

  const tenCn = useMemo(() => new Map(chucNang.map((c) => [c.id, c.label])), [chucNang]);
  const daCo = useMemo(() => new Set((ds || []).filter((n) => n.coMatKhau).map((n) => n.empCode)), [ds]);
  // Ghi chú từng dòng của file trước khi tạo (máy chủ kiểm lại lần nữa).
  const kiem = useMemo(() => {
    const thay = new Set<string>();
    return (file?.dong || []).map((r) => {
      let ghi = "";
      if (!MA_RE.test(r.empCode)) ghi = "Mã nhân viên chỉ gồm chữ không dấu, số, dấu -, từ 3 ký tự";
      else if (!r.name) ghi = "Thiếu họ tên";
      else if (thay.has(r.empCode)) ghi = "Trùng mã ở dòng trên";
      else if (daCo.has(r.empCode)) ghi = "Đã có tài khoản, bỏ qua";
      thay.add(r.empCode);
      return { ...r, ghi, tao: !ghi };
    });
  }, [file, daCo]);
  const soTao = kiem.filter((r) => r.tao).length;
  const shown = (ds || []).filter((n) => !q.trim() || plain(`${n.empCode} ${n.name} ${n.department}`).includes(plain(q.trim())));

  const moGiao = (ma: string[]) => {
    const mot = ma.length === 1 ? (ds || []).find((n) => n.empCode === ma[0]) : undefined;
    setGiao({ ma, ds: new Set(mot ? mot.manHinh : []), quanTri: mot ? mot.quanTri : undefined });
  };
  const taoTaiKhoan = () =>
    lam(async () => {
      // Gửi từng đợt 20 người (máy chủ giới hạn thời gian xử lý mỗi lượt).
      const kq: KetQuaNhapNguoi = { tao: [], daCo: [], loi: [] };
      const cho = kiem.filter((r) => r.tao);
      let hong: { dong: number; loi: string } | null = null;
      for (let i = 0; i < cho.length && !hong; i += 20) {
        try {
          const k = await nhapNguoiDung(cho.slice(i, i + 20), cachMk === "chung" ? matKhau : "");
          kq.tao.push(...k.tao);
          kq.daCo.push(...k.daCo);
          kq.loi.push(...k.loi);
        } catch (e) {
          hong = { dong: cho[i].dong, loi: e instanceof Error ? e.message : "lỗi" };
        }
      }
      // Đợt sau lỗi giữa chừng vẫn giữ (và tải file) mật khẩu của các đợt đã tạo xong.
      if (cachMk === "rieng" && kq.tao.length) {
        setMkVuaTao(kq.tao);
        await taiFileMatKhau(kq.tao).catch(() => {});
      }
      await tai().catch(() => {});
      if (hong) {
        throw new Error(
          `Đã tạo ${kq.tao.length} tài khoản, dừng lại từ dòng ${hong.dong} (${hong.loi}). Chọn lại file và tạo tiếp, người đã có tài khoản sẽ được bỏ qua.`
        );
      }
      setFile(null);
      const ma = kq.tao.map((x) => x.empCode);
      setChon(new Set(ma));
      if (ma.length) setGiao({ ma, ds: new Set() });
      return [
        `Đã tạo ${kq.tao.length} tài khoản`,
        kq.daCo.length ? `bỏ qua ${kq.daCo.length} người đã có` : "",
        kq.loi.length ? `${kq.loi.length} dòng lỗi: ${kq.loi.slice(0, 3).map((x) => `dòng ${x.dong} ${x.loi}`).join("; ")}` : "",
      ].filter(Boolean).join(", ") + (kq.tao.length ? ". Bước tiếp: giao chức năng cho người vừa tạo." : ".");
    });

  return (
    <div className="space-y-4">
      {loi && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-[#FFF5EC] px-4 py-3 text-[14px] text-[#9A3412]">
          <IconAlertTriangle size={18} className="mt-px shrink-0" />
          {loi}
        </p>
      )}
      {bao && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-[#EAF5EE] px-4 py-3 text-[14px] text-[#08572F]">
          <IconCircleCheck size={18} className="mt-px shrink-0" />
          {bao}
        </p>
      )}

      <section className={`${CARD} p-5`}>
        <h3 className="text-[17px] font-bold">1. Thêm người dùng</h3>
        <p className="mt-1 text-[14px] text-[#5B6660]">
          File Excel có các cột <b>{COT.join(", ")}</b>, dòng đầu là tiêu đề. Xem lại danh sách rồi bấm Tạo tài khoản.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => taiFileMau()} className={BTN_LINE}>
            <IconDownload size={18} /> Tải file mẫu
          </button>
          <label className={`${BTN_MAIN} cursor-pointer`}>
            <IconFileSpreadsheet size={18} /> Chọn file danh sách
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) lam(async () => {
                  const dong = await docFile(f);
                  if (!dong.length) throw new Error("File không có dòng nào có mã nhân viên / họ tên");
                  setFile({ ten: f.name, dong });
                });
              }}
            />
          </label>
          <button type="button" onClick={() => setTay({ dong: 0, empCode: "", name: "", department: "", title: "" })} className={BTN_LINE}>
            <IconUserPlus size={18} /> Thêm 1 người
          </button>
        </div>

        {tay && (
          <form
            className="mt-4 grid items-end gap-3 rounded-xl border border-[#E1EAE4] bg-[#F7FAF8] p-4 sm:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const r = { ...tay, empCode: tay.empCode.trim().toUpperCase(), dong: (file?.dong.length || 0) + 1 };
              setFile((f) => ({ ten: f?.ten || "Gõ tay", dong: [...(f?.dong || []), r] }));
              setTay(null);
            }}
          >
            {(["empCode", "name", "department", "title"] as const).map((k, i) => (
              <label key={k} className="block text-[14px] font-medium">
                {COT[i]}
                <input required={i < 2} value={tay[k]} onChange={(e) => setTay({ ...tay, [k]: e.target.value })} className={`${INPUT} mt-1`} autoFocus={i === 0} />
              </label>
            ))}
            <div className="flex gap-2 sm:col-span-4">
              <button type="submit" className={BTN_MAIN}>Đưa vào danh sách chờ tạo</button>
              <button type="button" onClick={() => setTay(null)} className={BTN_LINE}>Thôi</button>
            </div>
          </form>
        )}

        {file && (
          <div className="mt-4">
            <p className="text-[14px] font-semibold">
              {file.ten}: {file.dong.length} dòng, tạo được <span className="text-[#0B6B3A]">{soTao}</span>
            </p>
            <div className="mt-2 max-h-[320px] overflow-auto rounded-xl border border-[#E3E8E5]">
              <table className="w-full min-w-[640px]">
                <thead className="sticky top-0 bg-[#F7FAF8]">
                  <tr>
                    <th className={TH}>Dòng</th>
                    {COT.map((c) => <th key={c} className={TH}>{c}</th>)}
                    <th className={TH}>Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {kiem.map((r, i) => (
                    <tr key={i} className="border-t border-[#EEF1EF]">
                      <td className={`${TD} tabular-nums text-[#5B6660]`}>{r.dong}</td>
                      <td className={`${TD} font-semibold tabular-nums`}>{r.empCode}</td>
                      <td className={TD}>{r.name}</td>
                      <td className={TD}>{r.department}</td>
                      <td className={TD}>{r.title}</td>
                      <td className={`${TD} ${r.tao ? "text-[#0B6B3A]" : r.ghi.startsWith("Đã có") ? "text-[#5B6660]" : "font-medium text-[#B42318]"}`}>{r.tao ? "Tạo mới" : r.ghi}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <fieldset className="mt-3 space-y-2">
              <legend className="text-[14px] font-semibold">Mật khẩu ban đầu</legend>
              <label className="flex min-h-10 items-center gap-2.5 text-[14.5px]">
                <input type="radio" name="cach-mk" className="h-5 w-5 accent-[#0B6B3A]" checked={cachMk === "rieng"} onChange={() => setCachMk("rieng")} />
                Mỗi người một mật khẩu ngẫu nhiên (tạo xong máy tải về file danh sách mật khẩu)
              </label>
              <label className="flex min-h-10 flex-wrap items-center gap-2.5 text-[14.5px]">
                <input type="radio" name="cach-mk" className="h-5 w-5 accent-[#0B6B3A]" checked={cachMk === "chung"} onChange={() => setCachMk("chung")} />
                Dùng chung một mật khẩu
                {cachMk === "chung" && (
                  <input value={matKhau} onChange={(e) => setMatKhau(e.target.value)} placeholder="từ 6 ký tự" aria-label="Mật khẩu chung" className={`${INPUT} w-[200px]`} autoComplete="off" autoFocus />
                )}
              </label>
            </fieldset>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <button type="button" disabled={busy || !soTao || (cachMk === "chung" && matKhau.length < 6)} onClick={taoTaiKhoan} className={BTN_MAIN}>
                {busy && <IconLoader2 size={18} className="animate-spin" />} Tạo {soTao} tài khoản
              </button>
              <button type="button" onClick={() => setFile(null)} className={BTN_LINE}>Bỏ danh sách</button>
            </div>
            <p className="mt-2 text-[13.5px] text-[#5B6660]">Người dùng đăng nhập lần đầu bằng mật khẩu này và phải đặt mật khẩu riêng ngay.</p>
          </div>
        )}

        {mkVuaTao.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#F1D9A8] bg-[#FFF8EA] px-4 py-3 text-[14px]">
            <span className="min-w-0 flex-1">
              Đã tải về file mật khẩu ban đầu của {mkVuaTao.length} người. Gửi riêng từng người rồi xoá file. Đóng Cài đặt là không tải lại được nữa.
            </span>
            <button type="button" onClick={() => taiFileMatKhau(mkVuaTao)} className={`${BTN_LINE} min-h-10 px-4`}>
              <IconDownload size={18} /> Tải lại file
            </button>
            <button type="button" onClick={() => setMkVuaTao([])} className="font-semibold underline">Đã gửi xong</button>
          </div>
        )}
      </section>

      <section className={CARD}>
        <div className="flex flex-wrap items-center gap-3 p-5 pb-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-[17px] font-bold">2. Danh sách và chức năng ({ds ? ds.length : "…"})</h3>
            <p className="mt-1 text-[14px] text-[#5B6660]">Người dùng chỉ thấy các chức năng được giao. Tích nhiều người để giao cùng lúc.</p>
          </div>
          <SearchBox value={q} onChange={setQ} placeholder="Tìm mã, họ tên, phòng ban" className="w-full sm:w-[280px]" />
        </div>
        {chon.size > 0 && (
          <div className="mx-5 mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-[#EAF5EE] px-4 py-2.5 text-[14px]">
            <b>Đã chọn {chon.size} người</b>
            <button type="button" onClick={() => moGiao([...chon])} className={`${BTN_MAIN} min-h-10 px-4`}>Giao chức năng</button>
            <button type="button" onClick={() => setChon(new Set())} className="font-semibold text-[#26302B] underline">Bỏ chọn</button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead className="bg-[#F7FAF8]">
              <tr>
                <th className={`${TH} w-10`}>
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả người đang hiện"
                    className="h-5 w-5 accent-[#0B6B3A]"
                    checked={shown.length > 0 && shown.every((n) => chon.has(n.empCode) || n.quanTri)}
                    onChange={(e) => setChon(e.target.checked ? new Set(shown.filter((n) => !n.quanTri).map((n) => n.empCode)) : new Set())}
                  />
                </th>
                <th className={TH}>Mã NV</th>
                <th className={TH}>Họ tên</th>
                <th className={TH}>Phòng ban</th>
                <th className={TH}>Chức năng web</th>
                <th className={TH}>Trạng thái</th>
                <th className={TH}><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((n) => {
                const ten = n.manHinh.map((x) => tenCn.get(x)).filter(Boolean) as string[];
                return (
                  <tr key={n.empCode} className="border-t border-[#EEF1EF]">
                    <td className={TD}>
                      {!n.quanTri && (
                        <input
                          type="checkbox"
                          aria-label={`Chọn ${n.name}`}
                          className="h-5 w-5 accent-[#0B6B3A]"
                          checked={chon.has(n.empCode)}
                          onChange={(e) => {
                            const s = new Set(chon);
                            if (e.target.checked) s.add(n.empCode);
                            else s.delete(n.empCode);
                            setChon(s);
                          }}
                        />
                      )}
                    </td>
                    <td className={`${TD} whitespace-nowrap font-semibold tabular-nums`}>{n.empCode}</td>
                    <td className={TD}>{n.name}</td>
                    <td className={`${TD} text-[#5B6660]`}>{n.department}</td>
                    <td className={`${TD} max-w-[300px]`}>
                      {n.quanTri ? (
                        <span className="rounded-md bg-[#E8EEF8] px-2 py-0.5 text-[13px] font-semibold text-[#1E3A6B]">Quản trị · tất cả</span>
                      ) : ten.length ? (
                        <span title={ten.join(", ")} className="block truncate">
                          <b>{ten.length}</b> · {ten.join(", ")}
                        </span>
                      ) : (
                        <span className="rounded-md bg-[#FFF4E0] px-2 py-0.5 text-[13px] font-semibold text-[#9A5B00]">Chưa giao</span>
                      )}
                    </td>
                    <td className={`${TD} whitespace-nowrap text-[13.5px]`}>
                      {!n.hoatDong ? (
                        <span className="text-[#B42318]">Đã khoá</span>
                      ) : !n.coMatKhau ? (
                        <span className="text-[#9A5B00]">Chưa có mật khẩu web</span>
                      ) : n.doiMk ? (
                        <span className="text-[#9A5B00]">Chờ đổi mật khẩu</span>
                      ) : (
                        <span className="text-[#0B6B3A]">Đang dùng</span>
                      )}
                    </td>
                    <td className={`${TD} whitespace-nowrap text-right`}>
                      <button type="button" onClick={() => moGiao([n.empCode])} className={`${BTN_LINE} min-h-10 px-3 text-[14px]`}>Giao chức năng</button>
                      <span className="ml-1 inline-block align-middle">
                        <RowMenu
                          items={[
                            { label: n.coMatKhau ? "Đặt lại mật khẩu" : "Cấp mật khẩu web", onClick: () => setDatMk({ empCode: n.empCode, ten: n.name, pw: ngauNhien() }) },
                            { label: n.hoatDong ? "Khoá tài khoản" : "Mở lại tài khoản", onClick: () => lam(async () => { await khoaNguoiDung(n.empCode, !n.hoatDong); await tai(); return n.hoatDong ? `Đã khoá ${n.name}` : `Đã mở lại ${n.name}`; }) },
                          ]}
                        />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {ds && !shown.length && <p className="px-5 py-8 text-center text-[14px] text-[#5B6660]">{ds.length ? "Không có ai khớp." : "Chưa có người dùng."}</p>}
          {!ds && !loi && (
            <div className="flex justify-center py-8">
              <IconLoader2 size={22} className="animate-spin text-[#9AA59E]" />
            </div>
          )}
        </div>
      </section>

      {giao && (
        <HopGiao
          giao={giao}
          ten={giao.ma.length === 1 ? (ds || []).find((n) => n.empCode === giao.ma[0])?.name || giao.ma[0] : `${giao.ma.length} người`}
          chucNang={chucNang}
          nhoms={nhoms}
          busy={busy}
          onDong={() => setGiao(null)}
          onLuu={(g) =>
            lam(async () => {
              await giaoChucNang(g.ma, [...g.ds], g.quanTri);
              await tai();
              setGiao(null);
              setChon(new Set());
              return `Đã giao chức năng cho ${g.ma.length === 1 ? (ds || []).find((n) => n.empCode === g.ma[0])?.name || g.ma[0] : `${g.ma.length} người`}`;
            })
          }
        />
      )}
      {datMk && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Đặt mật khẩu">
          <button type="button" aria-label="Đóng" onClick={() => setDatMk(null)} className="absolute inset-0 cursor-default bg-black/40" />
          <form
            className="relative w-full max-w-[400px] rounded-2xl bg-white p-5 shadow-2xl"
            onSubmit={(e) => {
              e.preventDefault();
              const d = datMk;
              lam(async () => {
                await datMatKhauNguoiDung(d.empCode, d.pw);
                await tai();
                setDatMk(null);
                return `Đã đặt mật khẩu cho ${d.ten}. Người này phải đổi mật khẩu khi đăng nhập.`;
              });
            }}
          >
            <h4 className="text-[17px] font-bold">Mật khẩu web cho {datMk.ten}</h4>
            <label className="mt-3 block text-[14px] font-medium">
              Mật khẩu (từ 6 ký tự)
              <input value={datMk.pw} onChange={(e) => setDatMk({ ...datMk, pw: e.target.value })} className={`${INPUT} mt-1`} autoComplete="off" autoFocus />
            </label>
            <p className="mt-2 text-[13.5px] text-[#5B6660]">Máy gợi ý sẵn 1 mật khẩu ngẫu nhiên. Gửi riêng cho người này; họ phải đặt mật khẩu mới ở lần đăng nhập tới.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setDatMk(null)} className={BTN_LINE}>Thôi</button>
              <button type="submit" disabled={busy || datMk.pw.length < 6} className={BTN_MAIN}>Lưu</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function HopGiao({
  giao, ten, chucNang, nhoms, busy, onDong, onLuu,
}: {
  giao: { ma: string[]; ds: Set<string>; quanTri?: boolean };
  ten: string;
  chucNang: ChucNangWeb[];
  nhoms: Nhom[];
  busy: boolean;
  onDong: () => void;
  onLuu: (g: { ma: string[]; ds: Set<string>; quanTri?: boolean }) => void;
}) {
  const [g, setG] = useState(giao);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onDong();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onDong]);
  const doi = (ids: string[], bat: boolean) => {
    const s = new Set(g.ds);
    ids.forEach((x) => (bat ? s.add(x) : s.delete(x)));
    setG({ ...g, ds: s });
  };
  const khoa = !!g.quanTri;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4" role="dialog" aria-modal="true" aria-label={`Giao chức năng cho ${ten}`}>
      <button type="button" aria-label="Đóng" onClick={onDong} className="absolute inset-0 cursor-default bg-black/40" />
      <div className="relative flex max-h-[92vh] w-full max-w-[760px] flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#E3E8E5] px-5 py-4">
          <div>
            <h4 className="text-[18px] font-bold">Giao chức năng web cho {ten}</h4>
            <p className="mt-0.5 text-[14px] text-[#5B6660]">
              {g.ma.length > 1 ? `Thay chức năng hiện có của ${g.ma.length} người bằng các mục tích dưới đây.` : "Tích các mục người này được dùng trên web kho."}
            </p>
          </div>
          <button type="button" onClick={onDong} aria-label="Đóng" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-[#F4F6F4]">
            <IconX size={19} />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {g.quanTri !== undefined && (
            <label className="flex items-start gap-3 rounded-xl border border-[#D5DDD8] p-3 text-[15px]">
              <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[#0B6B3A]" checked={khoa} onChange={(e) => setG({ ...g, quanTri: e.target.checked })} />
              <span>
                <b>Nhóm quản trị</b>
                <span className="block text-[13.5px] text-[#5B6660]">Dùng mọi chức năng, vào được Cài đặt (thêm người, phân quyền).</span>
              </span>
            </label>
          )}
          <div className={`flex flex-wrap gap-2 ${khoa ? "opacity-50" : ""}`}>
            <button type="button" disabled={khoa} onClick={() => doi(chucNang.map((c) => c.id), true)} className={`${BTN_LINE} min-h-10 px-3 text-[14px]`}>Chọn tất cả</button>
            <button type="button" disabled={khoa} onClick={() => setG({ ...g, ds: new Set() })} className={`${BTN_LINE} min-h-10 px-3 text-[14px]`}>Bỏ hết</button>
          </div>
          <div className={`grid gap-3 sm:grid-cols-2 ${khoa ? "pointer-events-none opacity-50" : ""}`}>
            {nhoms.map((nh) => {
              const cns = chucNang.filter((c) => c.nhom === nh.id);
              const so = cns.filter((c) => g.ds.has(c.id)).length;
              return (
                <fieldset key={nh.id} className="rounded-xl border border-[#E3E8E5] p-3">
                  <legend className="sr-only">{nh.ten}</legend>
                  <label className="flex min-h-10 items-center gap-2.5 border-b border-[#EEF1EF] pb-2 text-[15px] font-bold">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-[#0B6B3A]"
                      checked={so === cns.length}
                      ref={(el) => {
                        if (el) el.indeterminate = so > 0 && so < cns.length;
                      }}
                      onChange={(e) => doi(cns.map((c) => c.id), e.target.checked)}
                    />
                    {nh.ten}
                    <span className="ml-auto text-[13px] font-medium text-[#5B6660]">{so}/{cns.length}</span>
                  </label>
                  {cns.map((c) => (
                    <label key={c.id} className="flex min-h-10 items-center gap-2.5 text-[14.5px]">
                      <input type="checkbox" className="h-5 w-5 accent-[#0B6B3A]" checked={g.ds.has(c.id)} onChange={(e) => doi([c.id], e.target.checked)} />
                      {c.label}
                    </label>
                  ))}
                </fieldset>
              );
            })}
          </div>
          <p className="text-[13.5px] text-[#5B6660]">
            Tích <b>Duyệt yêu cầu xuất</b> là cấp luôn quyền duyệt (kèm Thứ tự ưu tiên và Theo dõi xuất).{" "}
            {g.ma.length > 1 ? "Giao nhiều người một lần: bỏ tích không gỡ quyền duyệt người đó đang có. " : ""}
            <b>Thứ tự ưu tiên</b> lưu được khi có cả quyền duyệt. Quyền trên app điện thoại đặt ở trang App điện thoại.
          </p>
        </div>
        <div className="flex justify-end gap-2 border-t border-[#E3E8E5] px-5 py-3">
          <button type="button" onClick={onDong} className={BTN_LINE}>Thôi</button>
          <button type="button" disabled={busy} onClick={() => onLuu(g)} className={BTN_MAIN}>
            {busy && <IconLoader2 size={18} className="animate-spin" />} Lưu
          </button>
        </div>
      </div>
    </div>
  );
}
