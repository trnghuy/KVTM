"use client";

import { useEffect, useMemo, useState } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import KhoModule from "./KhoModule";
import { KhoWebUser, fetchKhoWebMe, khoWebLogin, khoWebLogout, setKhoWebClient } from "./khoApi";
import { setKhoRieng } from "./khoRiengLock";
import { KHO_ROOT } from "./khoFonts";

// Trang /kho-vat-tu — link kho riêng cho máy tính phòng khác (28/10/2026): đăng nhập bằng tài khoản web chung, máy chủ đổi
// sang phiên "chỉ kho" (cookie kho_web_token, nhớ tới khi Đăng xuất) rồi mở đủ trang kho như /work/kho-vat-tu. Phiên này
// không dùng được ở trang nào khác của web; trình duyệt cũng tự đưa về đây khi mở trang khác (KhoRiengLock).
setKhoWebClient();

export default function KhoRieng() {
  // undefined = đang kiểm tra phiên · null = chưa đăng nhập
  const [user, setUser] = useState<KhoWebUser | null | undefined>(undefined);
  useEffect(() => {
    fetchKhoWebMe()
      .then((u) => {
        setKhoRieng(true);
        setUser(u);
      })
      .catch(() => setUser(null));
  }, []);
  const rieng = useMemo(
    () =>
      user
        ? {
            user,
            onLogout: () => {
              khoWebLogout()
                .catch(() => {})
                .finally(() => {
                  setKhoRieng(false);
                  setUser(null);
                });
            },
          }
        : undefined,
    [user]
  );

  if (user === undefined) {
    return (
      <div className={`${KHO_ROOT} flex min-h-screen items-center justify-center bg-[#F3F5F4] text-[#5B6660]`}>
        <IconLoader2 size={28} className="animate-spin" aria-label="Đang tải" />
      </div>
    );
  }
  if (!rieng) {
    return (
      <DangNhap
        onDone={(u) => {
          setKhoRieng(true);
          setUser(u);
        }}
      />
    );
  }
  return <KhoModule rieng={rieng} />;
}

// Khung đăng nhập dùng chung cho link kho riêng và link /chung-tu (31/10/2026): đổi tiêu đề + hàm đổi phiên.
export function DangNhap({
  onDone,
  dangNhap = khoWebLogin,
  tieuDe = "Kho vật tư",
  phu = "TTPP Kiên Giang",
  ghiChu = "Dùng tài khoản web TBS. Trang này chỉ mở mục Kho vật tư.",
}: {
  onDone: (u: KhoWebUser) => void;
  dangNhap?: (empCode: string, password: string) => Promise<KhoWebUser>;
  tieuDe?: string;
  phu?: string;
  ghiChu?: string;
}) {
  const [msnv, setMsnv] = useState("");
  const [matKhau, setMatKhau] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!msnv.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await dangNhap(msnv.trim(), matKhau));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không đăng nhập được. Kiểm tra mạng rồi thử lại.");
    } finally {
      setBusy(false);
    }
  }

  const field = "min-h-12 w-full rounded-xl border border-[#D5DDD8] bg-white px-4 text-[16px] focus:border-[#0B6B3A] focus:outline-none focus:ring-4 focus:ring-[#0B6B3A]/15";
  return (
    <div className={`${KHO_ROOT} flex min-h-screen items-center justify-center bg-[#F3F5F4] px-4 py-10 text-[#1B2620]`}>
      <div className="w-full max-w-[400px] overflow-hidden rounded-2xl bg-white shadow-[0_18px_40px_-20px_rgba(20,35,58,0.45)] ring-1 ring-[#E1E6E3]">
        <div className="flex items-center gap-3 bg-[#14233A] px-6 py-5">
          <span className="flex h-11 shrink-0 items-center rounded-lg bg-white px-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo tĩnh, trang xuất tĩnh không tối ưu ảnh */}
            <img src="/images/tbs-logo.png" alt="TBS Group" className="h-7 w-auto" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[19px] font-bold leading-tight text-white">{tieuDe}</h1>
            <p className="text-[13px] text-[#8E9BB1]">{phu}</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-4 px-6 py-6">
          <label className="block">
            <span className="mb-1.5 block text-[14px] font-medium text-[#3F4A44]">Mã nhân viên</span>
            <input value={msnv} onChange={(e) => setMsnv(e.target.value)} autoComplete="username" autoFocus className={field} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[14px] font-medium text-[#3F4A44]">Mật khẩu</span>
            <input type="password" value={matKhau} onChange={(e) => setMatKhau(e.target.value)} autoComplete="current-password" className={field} />
          </label>
          {error && <p className="rounded-xl bg-[#FDF1EF] px-4 py-3 text-[14px] text-[#B42318]">{error}</p>}
          <button
            type="submit"
            disabled={!msnv.trim() || busy}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0B6B3A] text-[16px] font-bold text-white hover:bg-[#095A31] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/25 disabled:opacity-50"
          >
            {busy && <IconLoader2 size={19} className="animate-spin" />} Đăng nhập
          </button>
          <p className="text-[13px] leading-relaxed text-[#5B6660]">{ghiChu}</p>
        </form>
      </div>
    </div>
  );
}
