"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import { PhieuNhap, fetchPhieuNhap, fmtDateTime, nccText, tuNhapText, xoaPhieuNhap } from "./khoApi";
import { CODE } from "./khoFonts";
import { ngayTrenTem } from "./temLabel";
import { Bao, Spin } from "./KhoPhieuXuatView";
import { PhieuNhapDrawer, TaiChungTuModal } from "./KhoPhieuNhapView";
import { SuaChungTuModal } from "./KhoChungTuSua";
import { BTN_MAIN, CARD, CardHead, SearchBox, TD, TH } from "./KhoWebUi";

// Mục "Tải chứng từ" ở menu trái (31/10/2026): bên chuyên tải file invoice / bảng kê giao hàng của NCU (.xls / .xlsx). Tải file →
// xem lại (mã invoice máy đọc từ file, sửa được; NCU, ngày, các dòng SAP) → Xác nhận lưu. Chưa in tem: bên phiếu nhập gõ mã
// invoice để chọn dòng in. Lưu xong báo người có quyền Nhập kho + nhóm quản trị. Trùng mã invoice cùng NCU thì chặn. Xoá được
// khi chưa in tem dòng nào. Ai vào web kho cũng tải được.
// Link /chung-tu (31/10/2026): cùng mục này (link = true, thấy giá, không in tem). Lưu rồi vẫn sửa được (SuaChungTuModal) — ai
// vào được mục này cũng sửa; mỗi lần lưu ghi lịch sử, báo bên kho; tem đổi thông tin hiện "cần in lại" (web kho in).

const ngayVN = (iso: string | null | undefined) => (iso ? ngayTrenTem(iso) : "");

export default function KhoChungTuView({ link = false, xemGia = false, initOpenId }: { link?: boolean; xemGia?: boolean; initOpenId?: string }) {
  const [list, setList] = useState<PhieuNhap[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bao, setBao] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [openId, setOpenId] = useState<string | null>(initOpenId || null);
  // Sửa chứng từ: mở từ danh sách hoặc từ khung chi tiết (lưu xong mở lại khung chi tiết để xem lịch sử).
  const [sua, setSua] = useState<{ id: string; tuChiTiet: boolean } | null>(null);
  const [xoaId, setXoaId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback((query: string) => {
    fetchPhieuNhap(query.trim(), "FILE")
      .then((r) => {
        setList(r.filter((p) => p.nguon !== "DAN"));
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được danh sách chứng từ"));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(q), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, load]);
  const reload = useCallback(() => load(q), [load, q]);

  async function xoa(p: PhieuNhap) {
    if (!confirm(`Xoá chứng từ ${p.soChungTu} (${p.soDong} dòng)? Chỉ xoá được khi chưa in tem dòng nào. Sai thì tải lại file đúng sau khi xoá.`)) return;
    setXoaId(p.id);
    setError(null);
    try {
      await xoaPhieuNhap(p.id);
      setBao(`Đã xoá chứng từ ${p.soChungTu}.`);
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xoá được");
    } finally {
      setXoaId(null);
    }
  }

  return (
    <div className="space-y-4">
      <section className={CARD}>
        <CardHead title="Chứng từ nhập của NCU" sub="Tải invoice / bảng kê giao hàng (.xls, .xlsx, PDF xuất từ máy), xem lại rồi xác nhận lưu; lưu rồi vẫn sửa được. Bên kho gõ mã invoice để chọn mã SAP in tem.">
          <button type="button" onClick={() => fileRef.current?.click()} className={BTN_MAIN}>
            Tải chứng từ
          </button>
          {/* Nhận cả ảnh để báo rõ "ảnh chụp chưa đọc được" thay vì không chọn được file (4/11/2026). */}
          <input
            ref={fileRef}
            type="file"
            accept=".xls,.xlsx,.pdf,.jpg,.jpeg,.png"
            className="hidden"
            aria-label="Chọn file chứng từ nhập (.xls, .xlsx, .pdf)"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) {
                setBao(null);
                setFile(f);
              }
            }}
          />
        </CardHead>
        <div className="space-y-4 p-4 sm:p-5">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm mã invoice, NCU, mã SAP, PO" className="w-full max-w-[460px]" />
          {bao && <Bao>{bao}</Bao>}
          {error && <Bao loi>{error}</Bao>}
          <div className="max-h-[640px] overflow-auto rounded-xl border border-[#E3E8E5]">
            <table className="w-full">
              <thead className="sticky top-0 z-10 bg-[#F6F8F7]">
                <tr>
                  {["Mã invoice", "Nhà cung ứng", "Ngày chứng từ", "Dòng", "Đã in tem", "Phiếu nhập", "Tải lên", ""].map((h, i) => (
                    <th key={`${h}${i}`} className={`${TH} ${i === 0 ? "pl-4" : ""} ${i === 3 ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(list || []).map((p) => {
                  const daIn = p.soDong - p.soDongChuaIn;
                  return (
                    <tr key={p.id} onClick={() => setOpenId(p.id)} className="cursor-pointer border-t border-[#EEF1EF] hover:bg-[#F8FAF9]">
                      <td className={`${TD} whitespace-nowrap pl-4`}>
                        <button type="button" onClick={() => setOpenId(p.id)} className="text-[16px] font-bold text-black hover:underline">
                          {p.soChungTu}
                        </button>
                        {p.fileName && <span className="block max-w-[260px] truncate text-[12.5px] text-[#5B6660]">{p.fileName}</span>}
                      </td>
                      <td className={`${TD} max-w-[240px] truncate`}>{nccText(p.nccTen, p.nccMa) || <span className="text-[#8A948F]">Chưa rõ</span>}</td>
                      <td className={`${TD} whitespace-nowrap`}>{ngayVN(p.ngayChungTu)}</td>
                      <td className={`${TD} text-right tabular-nums`}>{p.soDong}</td>
                      <td className={`${TD} whitespace-nowrap`}>
                        {!daIn ? (
                          <span className="font-semibold text-[#6B46C1]">Chưa in</span>
                        ) : p.soDongChuaIn ? (
                          <span className="font-semibold text-[#6B46C1]">
                            {daIn}/{p.soDong} dòng
                          </span>
                        ) : (
                          <span className="font-semibold text-[#0E7A43]">Đã in hết ({p.soTem} tem)</span>
                        )}
                        {p.soTemInLai > 0 && <span className="block text-[12.5px] font-semibold text-[#B45309]">{p.soTemInLai} tem cần in lại</span>}
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>
                        <span className={`${CODE} text-[15px] font-bold`}>{p.maPhieu}</span>
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>
                        {p.createdByName}
                        <span className="block text-[12.5px] text-[#5B6660]">{fmtDateTime(p.createdAt)}</span>
                      </td>
                      <td className="whitespace-nowrap pr-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSua({ id: p.id, tuChiTiet: false });
                          }}
                          className="inline-flex min-h-9 items-center rounded-lg px-2.5 text-[13.5px] font-semibold text-[#0B6B3A] hover:bg-[#EEF7F1]"
                        >
                          Sửa
                        </button>
                        {p.soTem === 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              xoa(p);
                            }}
                            disabled={xoaId === p.id}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13.5px] font-semibold text-[#9A3412] hover:bg-[#FFF5EC]"
                          >
                            {xoaId === p.id && <IconLoader2 size={15} className="animate-spin" />} Xoá
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {list && !list.length && (
              <p className="px-5 py-10 text-center text-[14px] text-[#5B6660]">{q ? "Không có chứng từ nào khớp." : "Chưa có chứng từ nào. Bấm Tải chứng từ để chọn file invoice / bảng kê của NCU."}</p>
            )}
            {!list && !error && <Spin />}
          </div>
        </div>
      </section>

      {file && (
        <TaiChungTuModal
          file={file}
          xemGia={xemGia}
          onClose={() => setFile(null)}
          onOpen={(id) => {
            setFile(null);
            setOpenId(id);
          }}
          onCreated={(p) => {
            setFile(null);
            setBao(`Đã lưu chứng từ ${p.soChungTu} (${p.soDong} dòng, phiếu ${p.maPhieu}). Đã báo bên phiếu nhập để gõ mã invoice in tem.`);
            reload();
          }}
        />
      )}
      {openId && (
        <PhieuNhapDrawer
          id={openId}
          link={link}
          onClose={() => setOpenId(null)}
          onChanged={reload}
          onSua={() => {
            setSua({ id: openId, tuChiTiet: true });
            setOpenId(null);
          }}
        />
      )}
      {sua && (
        <SuaChungTuModal
          id={sua.id}
          onClose={() => {
            if (sua.tuChiTiet) setOpenId(sua.id);
            setSua(null);
          }}
          onSaved={(p, inLai, khongDoi, tuNhap) => {
            setBao(
              khongDoi
                ? `Chứng từ ${p.soChungTu} không có gì thay đổi.`
                : `Đã lưu chứng từ ${p.soChungTu}.${inLai ? ` ${inLai} tem đổi thông tin cần in lại, đã báo bên kho.` : " Đã báo bên kho."}${tuNhapText(tuNhap)}`
            );
            if (sua.tuChiTiet) setOpenId(p.id);
            setSua(null);
            reload();
          }}
        />
      )}
      <style>{`@keyframes khoDrawer{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}`}</style>
    </div>
  );
}
