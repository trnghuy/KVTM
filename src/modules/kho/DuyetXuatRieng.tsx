"use client";

import { useEffect, useMemo, useState } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import KhoModule from "./KhoModule";
import { DangNhap } from "./KhoRieng";
import { KhoWebUser, fetchKhoDxMe, khoDxLogin, khoDxLogout, setKhoDuyetXuatClient } from "./khoApi";
import { setDuyetXuatRieng } from "./khoRiengLock";
import { KHO_ROOT } from "./khoFonts";

// Trang /duyet-xuat — link riêng cho người duyệt yêu cầu xuất (4/11/2026): đăng nhập bằng tài khoản web chung, máy chủ chỉ cấp
// phiên riêng (cookie kho_dx_token, nhớ tới khi Đăng xuất) cho người có quyền Duyệt yêu cầu xuất hoặc nhóm quản trị, rồi mở
// khung web kho chỉ với mục Duyệt yêu cầu xuất (duyệt / trả lại, ghi Số XK SAP, in phiếu xuất kho có QR). Phiên này không dùng
// được ở trang khác của web; trình duyệt cũng tự đưa về đây khi mở trang khác (KhoRiengLock).
setKhoDuyetXuatClient();

export default function DuyetXuatRieng() {
  // undefined = đang kiểm tra phiên · null = chưa đăng nhập
  const [user, setUser] = useState<KhoWebUser | null | undefined>(undefined);
  useEffect(() => {
    fetchKhoDxMe()
      .then((u) => {
        setDuyetXuatRieng(true);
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
              khoDxLogout()
                .catch(() => {})
                .finally(() => {
                  setDuyetXuatRieng(false);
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
        dangNhap={khoDxLogin}
        tieuDe="Duyệt yêu cầu xuất"
        phu="Kho vật tư TTPP Kiên Giang"
        ghiChu="Dùng tài khoản web TBS có quyền Duyệt yêu cầu xuất. Trang này chỉ mở mục duyệt yêu cầu xuất và in phiếu xuất kho."
        onDone={(u) => {
          setDuyetXuatRieng(true);
          setUser(u);
        }}
      />
    );
  }
  return <KhoModule rieng={rieng} cheDo="duyet-xuat" />;
}
