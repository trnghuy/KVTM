"use client";

import { useState } from "react";
import { KhungNho, NUT, O } from "@/components/Khung";
import { goiApi, setCurrentUser } from "@/lib/userProfiles";

const TRANG_KHO = "/work/kho-vat-tu";
// Chỉ quay về trang của chính web này (không nhận link sang web khác).
function trangVe() {
  try {
    const u = new URL(new URLSearchParams(window.location.search).get("ve") || TRANG_KHO, window.location.origin);
    return u.origin === window.location.origin ? u.pathname + u.search : TRANG_KHO;
  } catch {
    return TRANG_KHO;
  }
}

// Đăng nhập bằng mã nhân viên + mật khẩu. Tài khoản còn mật khẩu ban đầu (VD admin / 123456 lần đầu cài) phải đặt mật khẩu mới
// ngay ở đây rồi mới vào được.
export default function LoginPage() {
  const [empCode, setMa] = useState("");
  const [password, setMk] = useState("");
  const [ve, setVe] = useState("");
  const [moi, setMoi] = useState({ a: "", b: "" });
  const [loi, setLoi] = useState("");
  const [dang, setDang] = useState(false);
  async function chay(viec: () => Promise<void>) {
    setDang(true);
    setLoi("");
    try {
      await viec();
    } catch (er) {
      setLoi((er as Error).message);
      setDang(false);
    }
  }
  const vao = (user: Parameters<typeof setCurrentUser>[0]) => {
    setCurrentUser(user);
    window.location.replace(trangVe());
  };

  if (ve) {
    return (
      <KhungNho tieuDe="Đặt mật khẩu mới">
        <p className="mb-3 text-[15px] text-[#3F4A44]">Bạn đang dùng mật khẩu ban đầu. Đặt mật khẩu riêng (từ 8 ký tự) để tiếp tục.</p>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (moi.a !== moi.b) return setLoi("Hai lần nhập mật khẩu mới không giống nhau");
            chay(async () => vao((await goiApi("/dat-mat-khau-dau", { ve, moi: moi.a })).user));
          }}
        >
          <O nhan="Mật khẩu mới" type="password" autoComplete="new-password" required autoFocus value={moi.a} onChange={(e) => setMoi({ ...moi, a: e.target.value })} />
          <O nhan="Nhập lại mật khẩu mới" type="password" autoComplete="new-password" required value={moi.b} onChange={(e) => setMoi({ ...moi, b: e.target.value })} />
          {loi && <p role="alert" className="text-[14px] font-medium text-[#B42318]">{loi}</p>}
          <button type="submit" disabled={dang} className={`${NUT} w-full`}>{dang ? "Đang lưu…" : "Lưu và vào kho"}</button>
        </form>
      </KhungNho>
    );
  }
  return (
    <KhungNho tieuDe="Đăng nhập Kho vật tư">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          chay(async () => {
            const r = await goiApi("/login", { empCode, password });
            if (r.mustChangePwd) {
              setVe(r.ve);
              setDang(false);
            } else vao(r.user);
          });
        }}
      >
        <O nhan="Mã nhân viên" value={empCode} onChange={(e) => setMa(e.target.value)} autoComplete="username" autoCapitalize="characters" required autoFocus />
        <O nhan="Mật khẩu" type="password" value={password} onChange={(e) => setMk(e.target.value)} autoComplete="current-password" required />
        {loi && <p role="alert" className="text-[14px] font-medium text-[#B42318]">{loi}</p>}
        <button type="submit" disabled={dang} className={`${NUT} w-full`}>{dang ? "Đang đăng nhập…" : "Đăng nhập"}</button>
      </form>
    </KhungNho>
  );
}
