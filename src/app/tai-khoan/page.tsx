"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { KhungNho, NUT, NUT_PHU, O } from "@/components/Khung";
import { NguoiDung, canDangNhap, goiApi, setCurrentUser } from "@/lib/userProfiles";

// Đổi mật khẩu của mình. Thêm người, giao chức năng, đặt lại mật khẩu: Kho vật tư → Cài đặt → Người dùng web (nhóm quản trị).
export default function TaiKhoanPage() {
  const [toi, setToi] = useState<NguoiDung | null>(null);
  const [mk, setMk] = useState({ cu: "", moi: "", lai: "" });
  const [bao, setBao] = useState<{ ok: boolean; chu: string } | null>(null);
  useEffect(() => {
    canDangNhap().then(setToi).catch((e) => setBao({ ok: false, chu: e.message }));
  }, []);
  if (!toi) return bao ? <p className="p-6">{bao.chu}</p> : null;
  return (
    <KhungNho tieuDe="Tài khoản">
      <p className="text-[15px]">
        <b>{toi.name}</b> · {toi.empCode}
        {toi.department && <span className="block text-[14px] text-[#5B6660]">{toi.department}</span>}
      </p>
      <form
        className="mt-4 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (mk.moi !== mk.lai) return setBao({ ok: false, chu: "Hai lần nhập mật khẩu mới không giống nhau" });
          try {
            await goiApi("/doi-mat-khau", { cu: mk.cu, moi: mk.moi });
            setCurrentUser(null);
            setBao({ ok: true, chu: "Đã đổi mật khẩu. Đăng nhập lại bằng mật khẩu mới…" });
            setTimeout(() => window.location.assign("/login"), 1500);
          } catch (er) {
            setBao({ ok: false, chu: (er as Error).message });
          }
        }}
      >
        <h2 className="text-[17px] font-bold">Đổi mật khẩu</h2>
        <O nhan="Mật khẩu hiện tại" type="password" autoComplete="current-password" required value={mk.cu} onChange={(e) => setMk({ ...mk, cu: e.target.value })} />
        <O nhan="Mật khẩu mới (từ 8 ký tự)" type="password" autoComplete="new-password" required value={mk.moi} onChange={(e) => setMk({ ...mk, moi: e.target.value })} />
        <O nhan="Nhập lại mật khẩu mới" type="password" autoComplete="new-password" required value={mk.lai} onChange={(e) => setMk({ ...mk, lai: e.target.value })} />
        {bao && <p role="status" className={`text-[14px] font-medium ${bao.ok ? "text-[#0B5A31]" : "text-[#B42318]"}`}>{bao.chu}</p>}
        <button type="submit" className={`${NUT} w-full`}>Đổi mật khẩu</button>
      </form>
      <Link href="/work/kho-vat-tu" className={`${NUT_PHU} mt-3 flex w-full items-center justify-center`}>Về Kho vật tư</Link>
    </KhungNho>
  );
}
