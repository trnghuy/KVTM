"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconBell, IconLoader2, IconX } from "@tabler/icons-react";
import { ChuongData, GiaoDich, LOAI_LABEL, ThongBao, docThongBao, fetchChuong, fetchThongBao, fmtDateTime, fmtQty } from "./khoApi";
import { CODE } from "./khoFonts";
import type { KhoNav } from "./KhoModule";
import { useKhoPush } from "./KhoMobileNotify";

// Chuông trên thanh trên web kho (27/10/2026), 3 nhóm:
// (1) Việc cần xử lý — máy chủ tính trực tiếp: tem chờ nhập quá 1 ngày, phiên kiểm kê đang mở, phiên 7 ngày qua còn tem thiếu;
// xử lý xong tự mất. (2) Thông báo app — cùng danh sách chuông của app điện thoại (theo MSNV), bấm là đã đọc.
// (3) Hoạt động mới từ điện thoại — lượt nhập / xuất / chuyển / kiểm kê kể từ lần mở chuông trước (máy tính nhớ mốc);
// kèm thay đổi kệ, tầng, ô (28/10/2026 — ai thêm / sửa / xoá, lúc nào) từ web lẫn điện thoại, cùng mốc đó.
// Số đỏ = số việc + thông báo chưa đọc + lượt mới + thay đổi kệ. Tự cập nhật mỗi phút khi trang đang mở.
// 30/10/2026: thông báo theo vai trò cho mọi việc kho (in tem, nhập, xuất, phiếu xuất, chuyển, kiểm kê); nút bật thông báo
// đẩy trên máy tính ở đầu khung — hiện ra góc màn hình cả khi đang mở trang khác.
const SEEN_KEY = "kho.chuongXem";
const REFRESH_MS = 60_000;

const readSeen = () => {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
};
const writeSeen = (v: string) => {
  try {
    localStorage.setItem(SEEN_KEY, v);
  } catch {}
};

// Đường dẫn app điện thoại trong thông báo → mục tương ứng trên web (cùng cách khoLinkWeb ở máy chủ).
function navOfThongBao(t: ThongBao): KhoNav | null {
  const p = t.link.match(/[?&]p=([^&]+)/);
  if (p) return { tab: "kiem-ke", phien: decodeURIComponent(p[1]) };
  // 4/11/2026: bỏ mục Phiếu xuất — phiếu (yêu cầu xuất) mở ở Duyệt yêu cầu xuất (link /chung-tu: Tạo yêu cầu xuất, xem KhoModule).
  const px = t.link.match(/[?&]px=([^&]+)/);
  if (px) return { tab: "duyet-xuat", px: decodeURIComponent(px[1]) };
  const inv = t.link.match(/[?&]inv=([^&]+)/);
  if (inv) return { tab: "phieu-nhap", inv: decodeURIComponent(inv[1]) };
  const pn = t.link.match(/[?&]pn=([^&]+)/);
  if (pn) return { tab: "phieu-nhap", pn: decodeURIComponent(pn[1]) };
  if (t.loai === "tem-moi") return { tab: "ton-kho", status: "CHUA_NHAP" };
  if (t.loai === "vtm-ngay") return { tab: "in-tem" };
  if (t.loai === "ke") return { tab: "vi-tri" };
  if (t.loai === "phieu") return { tab: "duyet-xuat" };
  // Xuất ngay không theo phiếu → lịch sử Nhập – xuất.
  if (t.loai === "xuat") return { tab: "giao-dich" };
  if (t.loai === "phieu-nhap") return { tab: "phieu-nhap" };
  if (t.loai === "file-nhap") return { tab: "file-chuan" };
  if (t.loai === "nhap" || t.loai === "chuyen") return { tab: "giao-dich" };
  if (t.loai === "kiem-ke") return { tab: "kiem-ke" };
  return null;
}

// lamMoi: đổi số khi bấm nút Làm mới cạnh chuông → tải lại chuông ngay. chiThongBao (link /chung-tu, 31/10/2026): chỉ nhóm
// "Thông báo gửi bạn" — không việc tồn đọng / hoạt động của kho.
export default function KhoChuong({ onGo, base, lamMoi, chiThongBao }: { onGo: (n: KhoNav) => void; base: string; lamMoi?: number; chiThongBao?: boolean }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<ChuongData | null>(null);
  const [tb, setTb] = useState<{ data: ThongBao[]; chuaDoc: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);

  const load = useCallback(async () => {
    const [c, t] = await Promise.allSettled([chiThongBao ? Promise.reject(new Error("bỏ")) : fetchChuong(readSeen()), fetchThongBao()]);
    if (c.status === "fulfilled") setData(c.value);
    if (t.status === "fulfilled") setTb(t.value);
    setFailed(t.status === "rejected" && (chiThongBao || c.status === "rejected"));
  }, [chiThongBao]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tải chuông lần đầu; setState chỉ chạy sau khi API trả về
    load();
    const id = setInterval(() => !document.hidden && !openRef.current && load(), REFRESH_MS);
    const onVis = () => !document.hidden && !openRef.current && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- bấm Làm mới; setState chỉ chạy sau khi API trả về
    if (lamMoi) load();
  }, [lamMoi, load]);

  // Đóng chuông: lượt hoạt động đang hiện coi như đã xem (mốc = giờ máy chủ lúc tải), tải lại số mới.
  const close = useCallback(() => {
    if (!openRef.current) return;
    openRef.current = false;
    setOpen(false);
    if (data?.now) writeSeen(data.now);
    load();
  }, [data, load]);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [open, close]);
  const toggle = () => {
    if (openRef.current) return close();
    openRef.current = true;
    setOpen(true);
  };
  const goTo = (n: KhoNav) => {
    close();
    onGo(n);
  };

  const viec = data ? (data.choNhap.n > 0 ? 1 : 0) + data.kiemKeMo.length + data.kiemKeThieu.length : 0;
  const keMoi = data?.keThayDoi || [];
  const total = viec + (tb?.chuaDoc || 0) + (data?.hoatDong.moi || 0) + keMoi.length;

  async function openThongBao(t: ThongBao) {
    if (!t.daDoc) {
      setTb((p) => (p ? { data: p.data.map((x) => (x.id === t.id ? { ...x, daDoc: true } : x)), chuaDoc: Math.max(0, p.chuaDoc - 1) } : p));
      docThongBao([t.id]).catch(() => {});
    }
    const n = navOfThongBao(t);
    if (n) goTo(n);
  }
  function docHet() {
    setTb((p) => (p ? { data: p.data.map((x) => ({ ...x, daDoc: true })), chuaDoc: 0 } : p));
    docThongBao().catch(() => {});
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={total ? `Thông báo, ${total} mục mới` : "Thông báo"}
        className="relative flex h-11 w-11 items-center justify-center rounded-xl text-[#26302B] hover:bg-[#F1F4F2] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/20"
      >
        <IconBell size={22} stroke={1.8} />
        {total > 0 && (
          <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#D92D20] px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Thông báo kho"
          className="fixed inset-x-3 top-[76px] z-40 flex max-h-[calc(100vh-96px)] flex-col overflow-hidden rounded-2xl border border-[#E1E6E3] bg-white shadow-[0_18px_40px_-14px_rgba(20,35,58,0.4)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[420px] sm:max-h-[min(680px,calc(100vh-110px))]"
        >
          <div className="flex items-center justify-between border-b border-[#EEF1EF] px-5 py-3.5">
            <h2 className="text-[17px] font-bold">Thông báo</h2>
            <button type="button" onClick={close} aria-label="Đóng thông báo" className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5B6660] hover:bg-[#F1F4F2]">
              <IconX size={18} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-2">
            <BatThongBao base={base} />
            {!data && !tb && !failed && (
              <div className="flex justify-center py-10">
                <IconLoader2 size={22} className="animate-spin text-[#9AA59E]" />
              </div>
            )}
            {failed && <p className="px-5 py-6 text-[14px] text-[#9A3412]">Chưa tải được thông báo. Kiểm tra mạng, chuông sẽ tự thử lại sau 1 phút.</p>}

            {data && (
              <Group title="Việc cần xử lý">
                {viec === 0 && <Empty text="Không có việc tồn đọng." />}
                {data.choNhap.n > 0 && (
                  <Row onClick={() => goTo({ tab: "ton-kho", status: "CHUA_NHAP" })} tone="#C2410C">
                    <b>{data.choNhap.n.toLocaleString("vi-VN")} tem</b> in hơn 1 ngày mà chưa nhập kho
                    <Sub>Tem cũ nhất in lúc {fmtDateTime(data.choNhap.cuNhat)}</Sub>
                  </Row>
                )}
                {data.kiemKeMo.map((p) => (
                  <Row key={p.id} onClick={() => goTo({ tab: "kiem-ke", phien: p.id })} tone="#B45309">
                    Kiểm kê <b>{p.viTri}</b> đang mở, đã quét {p.foundCount}/{p.expectedCount} tem
                    <Sub>
                      {p.empName} bắt đầu lúc {fmtDateTime(p.createdAt)}
                    </Sub>
                  </Row>
                ))}
                {data.kiemKeThieu.map((p) => (
                  <Row key={p.id} onClick={() => goTo({ tab: "kiem-ke", phien: p.id })} tone="#B42318">
                    Kiểm kê <b>{p.viTri}</b> còn thiếu {p.missingCount} tem
                    <Sub>
                      {p.empName} kiểm xong lúc {fmtDateTime(p.finishedAt)}
                    </Sub>
                  </Row>
                ))}
              </Group>
            )}

            {tb && (
              <Group
                title="Thông báo gửi bạn"
                action={
                  tb.chuaDoc > 0 ? (
                    <button type="button" onClick={docHet} className="min-h-8 rounded-lg px-2 text-[13px] font-semibold text-[#0B6B3A] hover:bg-[#EEF7F1]">
                      Đánh dấu đã đọc
                    </button>
                  ) : null
                }
              >
                {!tb.data.length && <Empty text="Chưa có thông báo nào trong 30 ngày qua." />}
                {tb.data.slice(0, 8).map((t) => (
                  <Row key={t.id} onClick={() => openThongBao(t)} tone={t.daDoc ? null : "#0B6B3A"}>
                    <span className={t.daDoc ? "text-[#3F4A44]" : "font-semibold"}>{t.tieuDe}</span>
                    {t.noiDung && <Sub>{t.noiDung}</Sub>}
                    <Sub>{fmtDateTime(t.createdAt)}</Sub>
                  </Row>
                ))}
              </Group>
            )}

            {data && keMoi.length > 0 && (
              <Group title="Thay đổi kệ, tầng, ô">
                {keMoi.map((k) => (
                  <Row key={k.id} onClick={() => goTo({ tab: "vi-tri" })} tone="#4A5E7D">
                    <span className="font-semibold">{k.tieuDe}</span>
                    <Sub>
                      {k.empName}, {fmtDateTime(k.createdAt)}
                    </Sub>
                  </Row>
                ))}
              </Group>
            )}

            {data && (
              <Group title="Hoạt động mới từ điện thoại">
                {data.hoatDong.moi === 0 ? (
                  <Empty text="Chưa có lượt nhập, xuất, chuyển hay kiểm kê mới." />
                ) : (
                  <>
                    <p className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-1 text-[13.5px] text-[#3F4A44]">
                      {(Object.keys(data.hoatDong.theoLoai) as GiaoDich["loai"][])
                        .filter((k) => data.hoatDong.theoLoai[k] > 0)
                        .map((k) => (
                          <span key={k}>
                            {LOAI_LABEL[k]} <b className={`${CODE} text-[16px]`}>{data.hoatDong.theoLoai[k].toLocaleString("vi-VN")}</b>
                          </span>
                        ))}
                    </p>
                    {data.hoatDong.data.map((g) => (
                      <Row key={g.id} onClick={() => goTo({ tab: "giao-dich" })} tone={null}>
                        <span className="flex items-baseline justify-between gap-3">
                          <span>
                            {LOAI_LABEL[g.loai]} <b className={`${CODE} text-[16px]`}>{g.labelCode || g.temId}</b>
                            {g.soLuong != null && g.loai !== "CHUYEN" && (
                              <span className="text-[#3F4A44]">
                                , {fmtQty(g.soLuong)} {g.dvt || ""}
                              </span>
                            )}
                            {g.loai === "CHUYEN" && g.viTri && <span className="text-[#3F4A44]"> vào {g.viTri}</span>}
                          </span>
                        </span>
                        <Sub>
                          {g.empName}, {fmtDateTime(g.createdAt)}
                        </Sub>
                      </Row>
                    ))}
                    {data.hoatDong.moi > data.hoatDong.data.length && (
                      <button type="button" onClick={() => goTo({ tab: "giao-dich" })} className="mx-5 mt-1 min-h-9 text-[13.5px] font-semibold text-[#0B6B3A] hover:underline">
                        Xem cả {data.hoatDong.moi.toLocaleString("vi-VN")} lượt ở Nhập – xuất
                      </button>
                    )}
                  </>
                )}
              </Group>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Group({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="pt-3">
      <div className="flex min-h-8 items-center justify-between px-5">
        <h3 className="text-[13.5px] font-semibold text-[#5B6660]">{title}</h3>
        {action}
      </div>
      <div className="mt-1">{children}</div>
    </section>
  );
}

// Một dòng trong chuông; vạch màu bên trái = mức cần chú ý (null = không vạch).
function Row({ onClick, tone, children }: { onClick: () => void; tone: string | null; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="relative block w-full px-5 py-2.5 text-left text-[14px] leading-snug hover:bg-[#F5F8F6] focus-visible:bg-[#F5F8F6] focus-visible:outline-none">
      {tone && <span className="absolute bottom-2.5 left-2 top-2.5 w-[3px] rounded-full" style={{ background: tone }} aria-hidden="true" />}
      {children}
    </button>
  );
}

function Sub({ children }: { children: React.ReactNode }) {
  return <span className="mt-0.5 block text-[12.5px] text-[#6B756F]">{children}</span>;
}

function Empty({ text }: { text: string }) {
  return <p className="px-5 py-2 text-[13.5px] text-[#7A857F]">{text}</p>;
}

// Bật / tắt thông báo đẩy trên máy tính này (cùng thông báo với chuông, theo MSNV đang đăng nhập).
function BatThongBao({ base }: { base: string }) {
  const { state, enable, disable } = useKhoPush(base);
  const [loi, setLoi] = useState<string | null>(null);
  if (!state || state === "unsupported" || state === "no-key") return null;
  const on = state === "on";
  return (
    <div className="mx-4 mt-3 rounded-xl border border-[#E1E6E3] bg-[#F7FAF8] px-3.5 py-2.5">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 text-[13.5px] leading-snug text-[#3F4A44]">
          {on
            ? "Máy tính này đang nhận thông báo đẩy."
            : state === "denied"
              ? "Trình duyệt đang chặn thông báo của trang này. Bấm biểu tượng ổ khoá cạnh địa chỉ trang để cho phép."
              : "Bật để máy tính hiện thông báo ở góc màn hình khi có việc kho liên quan tới bạn."}
        </p>
        {state !== "denied" && (
          <button
            type="button"
            disabled={state === "busy"}
            onClick={() => {
              setLoi(null);
              (on ? disable() : enable()).catch((e) => setLoi(e instanceof Error ? e.message : "Chưa bật được thông báo"));
            }}
            className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13.5px] font-semibold disabled:opacity-60 ${
              on ? "border border-[#CFD8D2] bg-white text-[#3F4A44] hover:bg-[#F1F4F2]" : "bg-[#0B6B3A] text-white hover:bg-[#08572F]"
            }`}
          >
            {state === "busy" && <IconLoader2 size={15} className="animate-spin" />}
            {on ? "Tắt" : "Bật thông báo"}
          </button>
        )}
      </div>
      {loi && <p className="mt-1 text-[12.5px] font-semibold text-[#B42318]">{loi}</p>}
    </div>
  );
}
