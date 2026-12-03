"use client";

import { useEffect, useMemo, useState } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import KhoModule from "./KhoModule";
import { DangNhap } from "./KhoRieng";
import { KhoWebUser, fetchKhoCtMe, khoCtLogin, khoCtLogout, setKhoChungTuClient } from "./khoApi";
import { setChungTuRieng } from "./khoRiengLock";
import { KHO_ROOT } from "./khoFonts";

// Trang /chung-tu — link riêng cho bên tải chứng từ NCU (31/10/2026): đăng nhập bằng tài khoản web chung (ai có tài khoản cũng
// vào), máy chủ đổi sang phiên riêng của link này (cookie kho_ct_token, nhớ tới khi Đăng xuất) rồi mở khung web kho chỉ với
// mục Tải chứng từ + File chuẩn (sau thêm mục khác vào đây). Thấy và sửa được giá trên chứng từ; không in tem. Phiên này không
// dùng được ở trang khác của web; trình duyệt cũng tự đưa về đây khi mở trang khác (KhoRiengLock).
setKhoChungTuClient();

export default function ChungTuRieng() {
  // undefined = đang kiểm tra phiên · null = chưa đăng nhập
  const [user, setUser] = useState<KhoWebUser | null | undefined>(undefined);
  useEffect(() => {
    fetchKhoCtMe()
      .then((u) => {
        setChungTuRieng(true);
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
              khoCtLogout()
                .catch(() => {})
                .finally(() => {
                  setChungTuRieng(false);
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
        dangNhap={khoCtLogin}
        tieuDe="Chứng từ nhập kho"
        phu="Kho vật tư TTPP Kiên Giang"
        ghiChu="Dùng tài khoản web TBS. Trang này chỉ mở mục chứng từ nhập kho (tải chứng từ NCU, File chuẩn)."
        onDone={(u) => {
          setChungTuRieng(true);
          setUser(u);
        }}
      />
    );
  }
  return <KhoModule rieng={rieng} cheDo="chung-tu" />;
}
