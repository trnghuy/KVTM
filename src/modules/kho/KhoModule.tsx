"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import NavLink from "@/components/NavLink";
import UserAvatar from "@/components/UserAvatar";
import { getCurrentUser, logoutUserProfile } from "@/lib/userProfiles";
import {
  IconArrowLeft,
  IconArrowsExchange,
  IconChevronDown,
  IconChevronsLeft,
  IconChevronsRight,
  IconClipboardCheck,
  IconClipboardList,
  IconListNumbers,
  IconCube,
  IconChartBar,
  IconChartPie,
  IconReportAnalytics,
  IconTimeline,
  IconListSearch,
  IconTruckDelivery,
  IconAward,
  IconDeviceMobile,
  IconFileImport,
  IconHistory,
  IconFilePlus,
  IconFileSpreadsheet,
  IconFileUpload,
  IconListDetails,
  IconMapPin,
  IconMenu2,
  IconPackages,
  IconPrinter,
  IconRefresh,
  IconSettings,
  IconX,
} from "@tabler/icons-react";
import dynamic from "next/dynamic";
import KhoInTemTrang from "./KhoInTemTrang";
import KhoLichSuView from "./KhoLichSuView";
import KhoTonKhoView from "./KhoTonKhoView";
import KhoGiaoDichView from "./KhoGiaoDichView";
import KhoTheoDoiXuat from "./KhoTheoDoiXuat";
import { KhoBaoCaoSo, KhoBaoCaoTongQuan, KhoBaoCaoXnt } from "./KhoBaoCao";
import KhoPhieuNhapView from "./KhoPhieuNhapView";
import KhoKiemKeView from "./KhoKiemKeView";
import KhoViTriView from "./KhoViTriView";
import KhoFileChuanView from "./KhoFileNhap";
import KhoChungTuView from "./KhoChungTuView";
import KhoDanhMucView from "./KhoDanhMucView";
import KhoPhoneQrModal from "./KhoPhoneQrModal";
import KhoQuyenPanel from "./KhoQuyenPanel";
import KhoChuong from "./KhoChuong";
import KhoYeuCauXuatView from "./KhoYeuCauXuat";
import KhoUuTienXuat from "./KhoUuTienXuat";
import KhoTienDoVtm from "./KhoTienDoVtm";
import KhoDanhGiaNcc from "./KhoDanhGiaNcc";
import KhoTheoDoiMa from "./KhoTheoDoiMa";
import { TemStatus, fetchManHinh, fetchQuyenMe } from "./khoApi";
import { KHO_ROOT } from "./khoFonts";

// three.js nặng: chỉ nạp khi mở mục Phòng 3D, không dựng phía máy chủ.
const KhoPhong3D = dynamic(() => import("./KhoPhong3D"), { ssr: false, loading: () => <div className="p-6 text-[15px] text-[#5B6660]">Đang mở phòng 3D…</div> });

// Trang web Kho vật tư (TTPP) — /work/kho-vat-tu, mở từ khung "TTPP / Kho vật tư" ở /work/?module=logistics.
// Khung trang từ 27/10/2026: sidebar navy bên trái (6 mục + Cài đặt, Mở trên điện thoại, về TTPP; thu gọn còn cột icon, máy
// nhớ lựa chọn; màn hình hẹp mở bằng nút ☰), thanh trên có tên mục + mô tả, chuông thông báo, người đăng nhập.
// 31/10/2026: "File chuẩn" — bảng nhập kho theo từng tem (chỉ xem, tải Excel); nút Làm mới cạnh chuông.
// "Tải chứng từ" (31/10/2026): mục riêng cho bên chuyên tải file invoice của NCU.
// 4/11/2026: "Tạo yêu cầu xuất" (chỉ ở link /chung-tu) và "Duyệt yêu cầu xuất" (web kho: người có quyền Duyệt yêu cầu xuất /
// nhóm quản trị; link /duyet-xuat chỉ có mục này). Cùng ngày bỏ hẳn mục Phiếu xuất (phiếu theo SO): kho xuất ngay không theo
// phiếu hoặc theo yêu cầu xuất trên app.
export type KhoTab =
  | "in-tem"
  | "danh-muc"
  | "ton-kho"
  | "chung-tu"
  | "phieu-nhap"
  | "giao-dich"
  | "lich-su"
  | "kiem-ke"
  | "vi-tri"
  | "phong-3d"
  | "file-chuan"
  | "yeu-cau-xuat"
  | "duyet-xuat"
  | "uu-tien-xuat"
  | "theo-doi-xuat"
  | "tong-quan"
  | "xnt"
  | "so-vat-tu"
  | "tien-do-vtm"
  | "theo-doi-ma"
  | "danh-gia-ncc";
// Điều hướng kèm bộ lọc ban đầu: Tồn kho theo trạng thái, Kiểm kê mở sẵn 1 phiên, Duyệt yêu cầu xuất / Phiếu nhập mở sẵn 1
// phiếu (bấm từ chuông / thông báo đẩy).
// inv: mở sẵn khung in tem theo invoice của 1 chứng từ.
export type KhoNav = { tab: KhoTab; status?: TemStatus; phien?: string; px?: string; pn?: string; inv?: string };

type Icon = React.ComponentType<{ size?: number; stroke?: number; className?: string }>;
// Menu trái gom nhóm (20/11/2026, trước chỉ có nhóm Báo cáo): mỗi nhóm có tiêu đề bấm để mở / gập, nhóm đang mở mục nào thì tự mở.
type NhomMenu = "bao-cao" | "nhap" | "xuat" | "ton";
const NHOM_MENU: { id: NhomMenu; ten: string }[] = [
  { id: "bao-cao", ten: "Báo cáo" },
  { id: "nhap", ten: "Nhập kho & in tem" },
  { id: "xuat", ten: "Xuất kho" },
  { id: "ton", ten: "Tồn kho & vị trí" },
];
// Màu thẻ nhóm trên menu trang đầy đủ: 3 nhóm cùng 1 màu xanh lá mạ (màu nhấn của menu).
const MAU_NHOM: Record<NhomMenu, string> = { "bao-cao": "#8E9BB1", nhap: "#B9DB6E", xuat: "#B9DB6E", ton: "#B9DB6E" };
// Menu phẳng (link riêng): tiêu đề "Báo cáo" chỉ trên 4 mục báo cáo đầu như trước.
const BAO_CAO_DAU: KhoTab[] = ["tong-quan", "xnt", "so-vat-tu", "danh-gia-ncc"];
// Trang báo cáo (dashboard): trên máy tính không có dải tiêu đề trắng, không chuông / tài khoản (21/11/2026). Điện thoại vẫn có dải tiêu đề.
const TAB_BC: KhoTab[] = ["tong-quan", "xnt", "so-vat-tu", "tien-do-vtm", "danh-gia-ncc"];
function useManHinhLon() {
  const [lon, setLon] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const f = () => setLon(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return lon;
}
// Thứ tự trong từng nhóm theo quy trình làm việc (nhập: chứng từ → phiếu nhập → in tem).
const THU_TU_MENU: KhoTab[] = [
  "tong-quan", "xnt", "so-vat-tu", "tien-do-vtm", "danh-gia-ncc", "theo-doi-ma",
  "chung-tu", "phieu-nhap", "in-tem", "danh-muc", "file-chuan",
  "yeu-cau-xuat", "uu-tien-xuat", "duyet-xuat", "theo-doi-xuat",
  "ton-kho", "giao-dich", "lich-su", "kiem-ke", "vi-tri", "phong-3d",
];
const TABS: { id: KhoTab; label: string; icon: Icon; mota: string; nhom: NhomMenu }[] = [
  { id: "tong-quan", label: "Tổng quan", icon: IconChartPie, mota: "Tồn, nhập, xuất, yêu cầu, SO và các biểu đồ tổng quan kho; lọc theo nhóm vật tư.", nhom: "bao-cao" },
  { id: "xnt", label: "Xuất nhập tồn", icon: IconReportAnalytics, mota: "Tồn đầu kỳ, nhập, xuất, tồn cuối kỳ từng mã theo kỳ chọn và nhóm vật tư; lịch sử nhập xuất từng mã.", nhom: "bao-cao" },
  { id: "so-vat-tu", label: "Tình trạng vật tư theo SO", icon: IconTimeline, mota: "Mỗi SO cần mã nào, đã xuất bao nhiêu, tồn kho đủ hay thiếu, chờ mua.", nhom: "bao-cao" },
  // 19/11/2026: đánh giá nhà cung ứng — đúng hạn (ETA file VTM), đúng số lượng (invoice), chất lượng; hàng dự kiến về.
  { id: "danh-gia-ncc", label: "Đánh giá nhà cung ứng", icon: IconAward, mota: "Mỗi nhà cung ứng giao đúng hạn (so với ETA file VTM), đúng số lượng (so với invoice), đạt chất lượng; hàng dự kiến về hôm nay, 7 ngày tới, quá ETA.", nhom: "bao-cao" },
  // 26/11/2026: thêm cách "Phiếu in tem (dán dữ liệu)" — phiếu dán mã SAP tách khỏi mục Phiếu nhập (xem KhoInTemTrang).
  { id: "in-tem", label: "In tem", icon: IconPrinter, mota: "Tìm vật tư trong danh mục, tải file Excel hoặc dán dữ liệu mã SAP thành phiếu in tem, rồi in theo khổ máy in tem.", nhom: "nhap" },
  { id: "danh-muc", label: "Danh mục vật tư", icon: IconListDetails, mota: "Tải file tồn kho TemTonKho để làm danh mục khi in tem.", nhom: "nhap" },
  { id: "ton-kho", label: "Tồn kho", icon: IconPackages, mota: "Tồn theo từng tem (mỗi cây 1 tem): đã nhập còn tồn, chờ quét nhập kho hay đã xuất hết.", nhom: "ton" },
  { id: "chung-tu", label: "Tải chứng từ", icon: IconFileUpload, mota: "Tải invoice / bảng kê giao hàng của NCU, xem lại rồi xác nhận lưu; bên phiếu nhập in tem theo mã invoice.", nhom: "nhap" },
  { id: "phieu-nhap", label: "Phiếu nhập", icon: IconFileImport, mota: "Chứng từ đã tải lên: gõ mã invoice để chọn mã SAP in tem, đối chiếu số thực nhập.", nhom: "nhap" },
  { id: "giao-dich", label: "Nhập – xuất", icon: IconArrowsExchange, mota: "Lịch sử nhập, xuất, chuyển vị trí và kiểm kê; lọc theo mã phiếu, nơi nhận, xuất Excel.", nhom: "ton" },
  // 26/11/2026: lịch sử mọi việc theo kỳ (tuần / tháng) kèm người làm, xuất Excel để đối chiếu.
  { id: "lich-su", label: "Lịch sử", icon: IconHistory, mota: "Ai làm gì, lúc nào trong kỳ — chọn 1 loại việc để xem đúng cột của loại đó, xuất Excel để đối chiếu.", nhom: "ton" },
  { id: "kiem-ke", label: "Kiểm kê", icon: IconClipboardCheck, mota: "Các phiên kiểm kê theo kệ: tem đủ, tem thiếu, tem lạ vị trí.", nhom: "ton" },
  { id: "vi-tri", label: "Vị trí kho", icon: IconMapPin, mota: "Danh mục kệ, tầng, ô và tem QR dán kệ.", nhom: "ton" },
  // 17/11/2026: phòng kho 3D — kệ / tầng / ô, tìm mã SAP thì ô đang chứa nháy đỏ.
  { id: "phong-3d", label: "Phòng 3D", icon: IconCube, mota: "Phòng kho dạng 3D: kệ, tầng (đếm từ dưới lên), ô (đếm từ đầu kệ đi vào). Gõ mã SAP để thấy ô đang chứa nháy đỏ; nút Di chuyển để đi lại trong phòng.", nhom: "ton" },
  { id: "file-chuan", label: "File chuẩn", icon: IconFileSpreadsheet, mota: "Bảng nhập kho theo từng tem của phiếu nhập: chỉ xem, lọc rồi tải Excel.", nhom: "nhap" },
  { id: "yeu-cau-xuat", label: "Tạo yêu cầu xuất", icon: IconFilePlus, mota: "Tải file TEMPLATE hoặc dán dữ liệu để yêu cầu kho xuất vật tư, theo dõi yêu cầu đã gửi.", nhom: "xuat" },
  { id: "duyet-xuat", label: "Duyệt yêu cầu xuất", icon: IconClipboardList, mota: "Duyệt hoặc trả lại yêu cầu xuất, ghi Số XK SAP, in phiếu xuất kho có QR cho kho quét xuất.", nhom: "xuat" },
  // 03/12/2026: thứ tự ưu tiên + ngày xuất của yêu cầu chờ duyệt — người được giao xếp, người duyệt duyệt theo thứ tự này.
  { id: "uu-tien-xuat", label: "Thứ tự ưu tiên", icon: IconListNumbers, mota: "Xếp thứ tự yêu cầu chờ duyệt và chọn ngày xuất; người duyệt duyệt và in theo thứ tự này.", nhom: "xuat" },
  // Theo dõi xuất (5/11/2026): phiếu đã duyệt, kho đã xuất bao nhiêu từng mã — cùng người thấy mục Duyệt yêu cầu xuất.
  { id: "theo-doi-xuat", label: "Theo dõi xuất", icon: IconChartBar, mota: "Yêu cầu xuất đã duyệt: kho đã xuất bao nhiêu từng mã, mã nào còn thiếu, tải Excel.", nhom: "xuat" },
  // 6/11/2026: Tiến độ VTM (tải file ở link /chung-tu, xem ở link đó + web kho); Theo dõi mã SAP (chỉ link /chung-tu).
  { id: "tien-do-vtm", label: "Tiến độ VTM", icon: IconTruckDelivery, mota: "File VTM hằng tuần: từng SO, từng mã SAP đã về chưa, có chứng từ, đã nhập kho, đã yêu cầu và đã xuất.", nhom: "bao-cao" },
  { id: "theo-doi-ma", label: "Theo dõi mã SAP", icon: IconListSearch, mota: "Mã SAP của chứng từ đã tải và yêu cầu xuất đã tạo: đã nhập, tồn, đã xuất bao nhiêu.", nhom: "bao-cao" },
];
const STATUSES: TemStatus[] = ["CHUA_NHAP", "TRONG_KHO", "HET"];

// Link /chung-tu (31/10/2026): chỉ 2 mục này (sau thêm mục khác vào đây).
const TABS_CHUNG_TU: KhoTab[] = ["chung-tu", "file-chuan", "yeu-cau-xuat", "tien-do-vtm", "theo-doi-ma", "danh-gia-ncc"];
// Link /duyet-xuat (4/11/2026): chỉ mục duyệt.
const TABS_DUYET_XUAT: KhoTab[] = ["uu-tien-xuat", "duyet-xuat", "theo-doi-xuat"];

const navFromUrl = (tabs = TABS, macDinh: KhoTab = "in-tem"): KhoNav => {
  if (typeof window === "undefined") return { tab: macDinh };
  const sp = new URLSearchParams(window.location.search);
  const t = sp.get("tab");
  // Mục Phiếu xuất đã bỏ (4/11/2026) — link / thông báo cũ ?tab=phieu-xuat mở mục Duyệt yêu cầu xuất (người không có mục đó: mục
  // mặc định).
  const t2 = t === "phieu-xuat" ? "duyet-xuat" : t;
  const tab = tabs.some((x) => x.id === t2) ? (t2 as KhoTab) : macDinh;
  const st = sp.get("status") as TemStatus | null;
  return { tab, status: st && STATUSES.includes(st) ? st : undefined, phien: sp.get("phien") || undefined, px: sp.get("px") || undefined, pn: sp.get("pn") || undefined, inv: sp.get("inv") || undefined };
};
const navUrl = (n: KhoNav, base: string) =>
  `${base}?tab=${n.tab}${n.status ? `&status=${n.status}` : ""}${n.phien ? `&phien=${encodeURIComponent(n.phien)}` : ""}${n.px ? `&px=${encodeURIComponent(n.px)}` : ""}${n.pn ? `&pn=${encodeURIComponent(n.pn)}` : ""}${n.inv ? `&inv=${encodeURIComponent(n.inv)}` : ""}`;

const GON_KEY = "kho.sidebarGon";

// Link kho riêng /kho-vat-tu (28/10/2026): người đăng nhập qua link đó chỉ ở trong kho — không có nút về trang chủ / Trang
// chính, Đăng xuất là thoát phiên "chỉ kho" (KhoRieng.tsx).
export type KhoRiengProps = { user: { empCode: string; name: string; department: string }; onLogout: () => void };

// cheDo "chung-tu" (31/10/2026): khung của link /chung-tu — chỉ mục Tải chứng từ + File chuẩn, không Cài đặt / Mở trên điện thoại,
// chuông chỉ có thông báo gửi riêng người đó; thấy giá trên chứng từ, không in tem.
// cheDo "duyet-xuat" (4/11/2026): khung của link /duyet-xuat — chỉ mục Duyệt yêu cầu xuất, như link /chung-tu.
type KhoModuleProps = { rieng?: KhoRiengProps; cheDo?: "kho" | "chung-tu" | "duyet-xuat" };
// choPhep: chức năng web người này được giao (null = nhóm quản trị, thấy như cũ). Người được giao chỉ thấy đúng các mục đó.
function KhoModuleNoi({ rieng, cheDo = "kho", choPhep }: KhoModuleProps & { choPhep: string[] | null }) {
  const dx = cheDo === "duyet-xuat";
  // ct: khung của 1 link riêng chỉ vài mục (/chung-tu, /duyet-xuat) — không Cài đặt / Mở trên điện thoại, chuông chỉ thông báo riêng.
  const ct = cheDo === "chung-tu" || dx;
  // Mục Duyệt yêu cầu xuất ở web kho: người có quyền Duyệt yêu cầu xuất / nhóm quản trị (link /duyet-xuat: luôn có).
  const [quyenDuyet, setQuyenDuyet] = useState(dx);
  // Người được giao xếp thứ tự ưu tiên (03/12/2026, có thể không có quyền Duyệt).
  const [quyenUuTien, setQuyenUuTien] = useState(false);
  // ⚙ Cài đặt (phân quyền app điện thoại) — chỉ nhóm quản trị của web thấy.
  const [canManage, setCanManage] = useState(false);
  const tabs = useMemo(
    () =>
      (dx
        ? TABS.filter((t) => TABS_DUYET_XUAT.includes(t.id))
        : ct
          ? TABS.filter((t) => TABS_CHUNG_TU.includes(t.id))
          : // 26/11/2026: nhóm quản trị web thấy cả mục Tạo yêu cầu xuất (trước chỉ ở link /chung-tu).
            TABS.filter(
              (t) =>
                !!choPhep || ((t.id !== "yeu-cau-xuat" || canManage) && (t.id !== "theo-doi-ma" || canManage) && ((t.id !== "duyet-xuat" && t.id !== "theo-doi-xuat" && t.id !== "uu-tien-xuat") || quyenDuyet || (quyenUuTien && t.id !== "theo-doi-xuat")))
            )
      ).filter((t) => !choPhep || choPhep.includes(t.id)),
    [ct, dx, quyenDuyet, quyenUuTien, canManage, choPhep]
  );
  const macDinh0: KhoTab = dx ? "duyet-xuat" : ct ? "chung-tu" : "in-tem";
  const macDinh: KhoTab = tabs.some((t) => t.id === macDinh0) || !tabs.length ? macDinh0 : tabs[0].id;
  const base = dx ? "/duyet-xuat" : ct ? "/chung-tu" : rieng ? "/kho-vat-tu" : "/work/kho-vat-tu";
  // MSNV đang dùng — người tạo yêu cầu xuất thấy nút Sửa / Xoá của mình.
  const [toi, setToi] = useState(rieng?.user.empCode || "");
  const [nav, setNav] = useState<KhoNav>({ tab: macDinh });
  // Đổi khi điều hướng → dựng lại mục đang mở để nhận bộ lọc ban đầu mới.
  const [navKey, setNavKey] = useState(0);
  const [qrOpen, setQrOpen] = useState(false);
  // Quyền Nhập kho / quản trị: đổi ngày in trên tem ở Phiếu nhập + Tồn kho (31/10/2026).
  const [quyenNhap, setQuyenNhap] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [gon, setGon] = useState(false);
  const [drawer, setDrawer] = useState(false);
  // Làm mới: dựng lại mục đang mở (tải lại dữ liệu) + tải lại chuông; icon quay 1 vòng cho biết đã bấm.
  const [lamMoi, setLamMoi] = useState(0);
  const [quay, setQuay] = useState(false);
  const refresh = () => {
    setNavKey((k) => k + 1);
    setLamMoi((k) => k + 1);
    setQuay(true);
    setTimeout(() => setQuay(false), 700);
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- người đăng nhập web chung chỉ đọc được ở trình duyệt
    if (!rieng) setToi(getCurrentUser()?.empCode || "");
  }, [rieng]);
  useEffect(() => {
    // Link /duyet-xuat: chỉ đọc quyền Duyệt (người chỉ được giao xếp ưu tiên vào được link nhưng không duyệt).
    if (ct && !dx) return;
    fetchQuyenMe()
      .then((r) => {
        setQuyenDuyet(!!r.duyet);
        setQuyenUuTien(!!r.uuTien);
        if (dx) return;
        setCanManage(r.canManage);
        setQuyenNhap(!!r.nhap);
      })
      .catch(() => setCanManage(false));
  }, [ct, dx]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc mục từ địa chỉ trang + sidebar thu gọn sau khi hydrate (trang xuất tĩnh)
    setNav(navFromUrl(tabs, macDinh));
    // Dựng lại mục đang mở để nhận bộ lọc trong địa chỉ (VD link /duyet-xuat?px=… mở sẵn yêu cầu — mục mặc định đã hiện trước).
    setNavKey((k) => k + 1);
    try {
      setGon(localStorage.getItem(GON_KEY) === "1");
    } catch {}
    const onPop = () => {
      setNav(navFromUrl(tabs, macDinh));
      setNavKey((k) => k + 1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [tabs, macDinh]);

  const go = useCallback(
    (n0: KhoNav) => {
      // Link /chung-tu: thông báo yêu cầu xuất → mục Tạo yêu cầu xuất (người tạo); trỏ tới mục khác (phiếu nhập…) → mở chứng từ
      // tương ứng trong mục Tải chứng từ.
      const n1: KhoNav = n0.px && !tabs.some((t) => t.id === n0.tab) && tabs.some((t) => t.id === "yeu-cau-xuat") ? { tab: "yeu-cau-xuat", px: n0.px } : n0;
      const n: KhoNav = tabs.some((t) => t.id === n1.tab) ? n1 : { tab: macDinh, pn: n1.pn || n1.inv };
      window.history.pushState(null, "", navUrl(n, base));
      setNav(n);
      setNavKey((k) => k + 1);
      setDrawer(false);
    },
    [base, tabs, macDinh]
  );
  const toggleGon = () => {
    setGon((v) => {
      try {
        localStorage.setItem(GON_KEY, v ? "0" : "1");
      } catch {}
      return !v;
    });
  };

  const manLon = useManHinhLon();
  if (!tabs.length) return <ChuaGiao />;
  const cur = tabs.find((t) => t.id === nav.tab) || tabs[0];
  const anDau = manLon && TAB_BC.includes(cur.id);
  const side = {
    tabs,
    ct,
    tab: nav.tab,
    onTab: (t: KhoTab) => go({ tab: t }),
    canManage,
    onSettings: () => {
      setDrawer(false);
      setSettingsOpen(true);
    },
    onPhone: () => {
      setDrawer(false);
      setQrOpen(true);
    },
    rieng: !!rieng,
  };

  return (
    <div className={`${KHO_ROOT} flex min-h-screen bg-[#F3F5F4] text-[#1B2620] antialiased`}>
      <aside className={`sticky top-0 hidden h-screen shrink-0 lg:block ${gon ? "w-[76px]" : "w-[256px]"}`}>
        <Sidebar {...side} gon={gon} onToggleGon={toggleGon} />
      </aside>
      {drawer && <Drawer onClose={() => setDrawer(false)}>{<Sidebar {...side} gon={false} onClose={() => setDrawer(false)} />}</Drawer>}

      <div className="flex min-w-0 flex-1 flex-col">
        {!anDau && (
        <header className="sticky top-0 z-30 border-b border-[#E1E6E3] bg-white">
          <div className="flex min-h-[72px] items-center gap-3 px-4 py-2.5 lg:px-6">
            <button
              type="button"
              onClick={() => setDrawer(true)}
              aria-label="Mở menu"
              className="-ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#26302B] hover:bg-[#F1F4F2] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/20 lg:hidden"
            >
              <IconMenu2 size={22} />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[22px] font-bold leading-tight tracking-tight">{cur.label}</h1>
              <p className="hidden truncate text-[14px] text-[#5B6660] md:block">{cur.mota}</p>
            </div>
            <button
              type="button"
              onClick={refresh}
              aria-label="Làm mới"
              title="Làm mới dữ liệu trang này"
              className="flex h-11 shrink-0 items-center gap-2 rounded-xl px-2.5 text-[14px] font-semibold text-[#26302B] hover:bg-[#F1F4F2] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/20 sm:px-3"
            >
              <IconRefresh size={20} stroke={1.8} className={quay ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
            <KhoChuong onGo={go} base={base} lamMoi={lamMoi} chiThongBao={ct} />
            <UserMenu rieng={rieng} />
          </div>
        </header>
        )}

        <main key={navKey} className="flex-1 px-3 py-4 lg:px-5">
          {nav.tab === "in-tem" && <KhoInTemTrang onGoDanhMuc={() => go({ tab: "danh-muc" })} doiNgay={quyenNhap} />}
          {nav.tab === "danh-muc" && <KhoDanhMucView onGoInTem={() => go({ tab: "in-tem" })} />}
          {nav.tab === "ton-kho" && <KhoTonKhoView initStatus={nav.status} doiNgay={quyenNhap} />}
          {nav.tab === "chung-tu" && <KhoChungTuView link={ct} xemGia={ct || canManage} initOpenId={nav.pn} />}
          {nav.tab === "phieu-nhap" && <KhoPhieuNhapView nguon="FILE" initOpenId={nav.pn} initInvId={nav.inv} doiNgay={quyenNhap} />}
          {nav.tab === "yeu-cau-xuat" && <KhoYeuCauXuatView cheDo="tao" coQuyenDuyet={false} toi={toi} initOpenId={nav.px} />}
          {nav.tab === "uu-tien-xuat" && <KhoUuTienXuat onMo={(id) => go({ tab: "duyet-xuat", px: id })} />}
          {nav.tab === "duyet-xuat" && <KhoYeuCauXuatView cheDo="duyet" coQuyenDuyet={quyenDuyet} toi={toi} initOpenId={nav.px} />}
          {nav.tab === "theo-doi-xuat" && <KhoTheoDoiXuat />}
          {nav.tab === "tong-quan" && <KhoBaoCaoTongQuan />}
          {nav.tab === "xnt" && <KhoBaoCaoXnt />}
          {nav.tab === "so-vat-tu" && <KhoBaoCaoSo />}
          {nav.tab === "giao-dich" && <KhoGiaoDichView />}
          {nav.tab === "lich-su" && <KhoLichSuView />}
          {nav.tab === "kiem-ke" && <KhoKiemKeView initOpenId={nav.phien} />}
          {nav.tab === "vi-tri" && <KhoViTriView />}
          {nav.tab === "phong-3d" && <KhoPhong3D />}
          {nav.tab === "file-chuan" && <KhoFileChuanView />}
          {nav.tab === "tien-do-vtm" && <KhoTienDoVtm taiDuoc={ct} />}
          {nav.tab === "theo-doi-ma" && <KhoTheoDoiMa />}
          {nav.tab === "danh-gia-ncc" && <KhoDanhGiaNcc />}
        </main>
      </div>

      {qrOpen && <KhoPhoneQrModal onClose={() => setQrOpen(false)} />}
      {settingsOpen && <KhoQuyenPanel onClose={() => setSettingsOpen(false)} chucNang={TABS.map(({ id, label, nhom }) => ({ id, label, nhom }))} nhoms={NHOM_MENU} />}
    </div>
  );
}

const SIDE_ITEM =
  "flex min-h-11 w-full items-center gap-3 rounded-xl text-left text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9BC23C]";

function Sidebar({
  tabs,
  ct,
  tab,
  onTab,
  canManage,
  onSettings,
  onPhone,
  rieng,
  gon,
  onToggleGon,
  onClose,
}: {
  tabs: typeof TABS;
  ct: boolean;
  tab: KhoTab;
  onTab: (t: KhoTab) => void;
  canManage: boolean;
  onSettings: () => void;
  onPhone: () => void;
  rieng: boolean;
  gon: boolean;
  onToggleGon?: () => void;
  onClose?: () => void;
}) {
  const pad = gon ? "justify-center px-0" : "px-3";
  const idle = "font-medium text-[#C3CDDB] hover:bg-white/[0.06] hover:text-white";
  const nhoms = NHOM_MENU.map((n) => ({ ...n, tabs: tabs.filter((t) => t.nhom === n.id).sort((x, y) => THU_TU_MENU.indexOf(x.id) - THU_TU_MENU.indexOf(y.id)) })).filter((n) => n.tabs.length);
  // Chỉ trang đầy đủ /work/kho-vat-tu gom nhóm; link riêng /kho-vat-tu, /chung-tu, /duyet-xuat giữ menu phẳng như cũ.
  const gom = !rieng && !ct && nhoms.length > 1 && tabs.length > 6;
  const nhomDangXem = tabs.find((t) => t.id === tab)?.nhom;
  // Nhóm đang mở: lần đầu chỉ mở nhóm chứa mục đang xem; người dùng mở / gập thì nhớ trên máy này.
  const [moNhom, setMoNhom] = useState<NhomMenu[] | null>(null);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem("kho_menu_mo") || "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- trạng thái menu chỉ đọc được ở trình duyệt
      if (Array.isArray(v)) setMoNhom(v);
    } catch {}
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chuyển sang mục thuộc nhóm đang gập thì mở nhóm đó
    if (nhomDangXem) setMoNhom((m) => (m && !m.includes(nhomDangXem) ? [...m, nhomDangXem] : m));
  }, [nhomDangXem]);
  const dangMo = (id: NhomMenu) => (moNhom ? moNhom.includes(id) : id === nhomDangXem);
  // Nhóm "Cài đặt & khác" ở đáy menu: mặc định gập, máy nhớ lần mở / gập trước.
  const soKhac = (canManage ? 1 : 0) + (!ct ? 1 : 0) + (!rieng ? 1 : 0);
  const [moKhac, setMoKhac] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- trạng thái menu chỉ đọc được ở trình duyệt
      if (localStorage.getItem("kho_menu_khac") === "1") setMoKhac(true);
    } catch {}
  }, []);
  const doiMoKhac = (v: boolean) => {
    setMoKhac(v);
    try {
      localStorage.setItem("kho_menu_khac", v ? "1" : "0");
    } catch {}
  };
  const doiMo = (id: NhomMenu) => {
    const cu = moNhom ?? (nhomDangXem ? [nhomDangXem] : []);
    const moi = cu.includes(id) ? cu.filter((x) => x !== id) : [...cu, id];
    setMoNhom(moi);
    try {
      localStorage.setItem("kho_menu_mo", JSON.stringify(moi));
    } catch {}
  };
  return (
    <div className="flex h-full flex-col bg-[#14233A]">
      <div className={`flex items-center gap-3 pb-5 pt-5 ${gon ? "justify-center px-2" : "px-4"}`}>
        <span className={`flex shrink-0 items-center rounded-lg bg-white ${gon ? "h-10 px-1.5" : "h-11 px-2"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- logo tĩnh, trang xuất tĩnh không tối ưu ảnh */}
          <img src="/images/tbs-logo.png" alt="TBS Group" className={gon ? "h-[18px] w-auto" : "h-7 w-auto"} />
        </span>
        {!gon && (
          <div className="min-w-0 flex-1">
            <div className="text-[17px] font-bold leading-tight text-white">Kho vật tư</div>
            {(ct || tabs.every((t) => TABS_DUYET_XUAT.includes(t.id))) && (
              <div className="text-[12.5px] leading-snug text-[#8E9BB1]">{tabs.every((t) => TABS_DUYET_XUAT.includes(t.id)) ? "Duyệt yêu cầu xuất" : "Chứng từ nhập kho"}</div>
            )}
          </div>
        )}
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Đóng menu" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#C3CDDB] hover:bg-white/[0.08] hover:text-white">
            <IconX size={20} />
          </button>
        )}
      </div>

      <nav aria-label="Kho vật tư" className={`min-h-0 flex-1 space-y-1 overflow-y-auto px-3 ${gon ? "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "[scrollbar-color:rgba(255,255,255,0.18)_transparent] [scrollbar-width:thin]"}`}>
        {!gom &&
          // Menu phẳng (như trước 20/11/2026): tiêu đề "Báo cáo" trên 4 mục báo cáo đầu, đường kẻ sau đó, rồi các mục còn lại theo thứ tự cũ.
          tabs.map((t, i) => {
            const active = tab === t.id;
            const Ico = t.icon;
            const bc = (x?: (typeof tabs)[number]) => !!x && BAO_CAO_DAU.includes(x.id);
            return (
              <Fragment key={t.id}>
                {bc(t) && !bc(tabs[i - 1]) && !gon && <div className="px-3 pb-1 pt-1 text-[12.5px] font-semibold text-[#8E9BB1]">Báo cáo</div>}
                <button
                  type="button"
                  onClick={() => onTab(t.id)}
                  aria-current={active ? "page" : undefined}
                  title={gon ? t.label : undefined}
                  className={`${SIDE_ITEM} ${pad} ${active ? "bg-[#0B6B3A] font-semibold text-white" : idle}`}
                >
                  <Ico size={20} stroke={1.8} className={`shrink-0 ${active ? "text-[#B9DB6E]" : ""}`} />
                  <span className={gon ? "sr-only" : "truncate"}>{t.label}</span>
                </button>
                {bc(t) && tabs[i + 1] && !bc(tabs[i + 1]) && <div className="mx-3 my-2 border-t border-white/10" aria-hidden />}
              </Fragment>
            );
          })}
        {gom &&
          // Trang đầy đủ: Báo cáo (dashboard) đứng riêng ở đầu, không gập; các nhóm nghiệp vụ là thẻ đánh số 01, 02, 03 bấm mở / gập
          // (theo ảnh thiết kế mẫu), nhóm đang chứa mục đang xem viền sáng.
          nhoms.map((nh, gi) => {
            const coDinh = nh.id === "bao-cao";
            const mo = gon || coDinh || dangMo(nh.id);
            const coActive = nh.tabs.some((t) => t.id === tab);
            const so = nhoms.filter((x) => x.id !== "bao-cao").findIndex((x) => x.id === nh.id) + 1;
            return (
              <Fragment key={nh.id}>
                {gi > 0 && gon && <div className="mx-3 my-2 border-t border-white/10" aria-hidden />}
                {!gon && coDinh && <div className="px-3 pb-1 pt-1 text-[12.5px] font-semibold uppercase tracking-wide text-[#8E9BB1]">{nh.ten}</div>}
                {!gon && !coDinh && (
                  <button
                    type="button"
                    onClick={() => doiMo(nh.id)}
                    aria-expanded={mo}
                    className={`!mt-3.5 flex w-full items-center gap-2 rounded-xl border-2 px-2.5 py-2.5 text-left text-[12px] font-extrabold uppercase tracking-normal text-white transition-[filter] hover:brightness-125 ${coActive ? "shadow-lg" : ""}`}
                    style={{ background: `${MAU_NHOM[nh.id]}${coActive ? "40" : "26"}`, borderColor: `${MAU_NHOM[nh.id]}${coActive ? "" : "66"}` }}
                  >
                    <span className="flex h-6 min-w-6 items-center justify-center rounded-md px-1 text-[12px] font-black text-[#0f172a]" style={{ background: MAU_NHOM[nh.id] }}>
                      {String(so).padStart(2, "0")}
                    </span>
                    <span className="flex-1">{nh.ten}</span>
                    {!mo && <span className="rounded-full bg-white/10 px-1.5 text-[11px] font-semibold normal-case text-[#C3CDDB]">{nh.tabs.length}</span>}
                    <IconChevronDown size={15} className={`shrink-0 transition-transform ${mo ? "" : "-rotate-90"}`} />
                  </button>
                )}
                {mo && (
                  <div className={!gon && !coDinh ? "ml-2 space-y-1 border-l-2 pl-2" : "space-y-1"} style={!gon && !coDinh ? { borderColor: `${MAU_NHOM[nh.id]}66` } : undefined}>
                    {nh.tabs.map((t) => {
                      const active = tab === t.id;
                      const Ico = t.icon;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onTab(t.id)}
                          aria-current={active ? "page" : undefined}
                          title={gon ? t.label : undefined}
                          className={`${SIDE_ITEM} ${pad} ${active ? "bg-[#0B6B3A] font-semibold text-white" : idle}`}
                        >
                          <Ico size={20} stroke={1.8} className={`shrink-0 ${active ? "text-[#B9DB6E]" : ""}`} />
                          <span className={gon ? "sr-only" : "truncate"}>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {coDinh && !gon && <div className="mx-3 !mt-3 border-t border-white/10" aria-hidden />}
              </Fragment>
            );
          })}
      </nav>

      {/* Cài đặt / Mở trên điện thoại / Về trang chủ gộp thành nhóm "Cài đặt & khác" (20/11/2026), mặc định gập; menu thu gọn thì hiện icon như cũ. */}
      <div className="space-y-1 border-t border-white/10 px-3 py-2">
        {gom && !gon && (
          <button
            type="button"
            onClick={() => doiMoKhac(!moKhac)}
            aria-expanded={moKhac}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-[12.5px] font-semibold uppercase tracking-wide text-[#8E9BB1] hover:text-white"
          >
            <IconSettings size={15} stroke={1.8} className="shrink-0" />
            <span className="flex-1">Cài đặt &amp; khác</span>
            {!moKhac && <span className="rounded-full bg-white/10 px-1.5 text-[11px] font-semibold normal-case text-[#C3CDDB]">{soKhac}</span>}
            <IconChevronDown size={15} className={`transition-transform ${moKhac ? "" : "-rotate-90"}`} />
          </button>
        )}
        {(gon || moKhac || !gom) && (
        <>
        {canManage && (
          <button type="button" onClick={onSettings} title={gon ? "Cài đặt phân quyền app điện thoại" : undefined} className={`${SIDE_ITEM} ${pad} ${idle}`}>
            <IconSettings size={20} stroke={1.8} className="shrink-0" />
            <span className={gon ? "sr-only" : "truncate"}>Cài đặt</span>
          </button>
        )}
        {!ct && (
          <button type="button" onClick={onPhone} title={gon ? "Mở trên điện thoại" : undefined} className={`${SIDE_ITEM} ${pad} ${idle}`}>
            <IconDeviceMobile size={20} stroke={1.8} className="shrink-0" />
            <span className={gon ? "sr-only" : "truncate"}>Mở trên điện thoại</span>
          </button>
        )}
        {!rieng && (
          <NavLink href="/tai-khoan" title="Tài khoản" className={`${SIDE_ITEM} ${pad} ${idle}`}>
            <IconArrowLeft size={20} stroke={1.8} className="shrink-0" />
            <span className={gon ? "sr-only" : "truncate"}>Tài khoản</span>
          </NavLink>
        )}
        </>
        )}
      </div>

      {onToggleGon && (
        <button
          type="button"
          onClick={onToggleGon}
          aria-label={gon ? "Mở rộng menu" : "Thu gọn menu"}
          title={gon ? "Mở rộng menu" : undefined}
          className={`flex min-h-12 items-center gap-3 border-t border-white/10 text-[14px] font-medium text-[#8E9BB1] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#9BC23C] ${gon ? "justify-center" : "px-6"}`}
        >
          {gon ? <IconChevronsRight size={19} /> : <IconChevronsLeft size={19} />}
          {!gon && "Thu gọn"}
        </button>
      )}
    </div>
  );
}

function Drawer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu kho vật tư">
      <button type="button" aria-label="Đóng menu" onClick={onClose} className="absolute inset-0 cursor-default bg-black/40" />
      <div className="relative h-full w-[280px] max-w-[85vw]">{children}</div>
    </div>
  );
}

// Người đăng nhập (góc phải thanh trên): bấm mở menu Trang chính / Đăng xuất. Link kho riêng: chỉ có Đăng xuất (thoát phiên
// "chỉ kho"), tên lấy từ phiên đó.
function UserMenu({ rieng }: { rieng?: KhoRiengProps }) {
  const [u, setU] = useState<{ name: string; title: string; avatar: string } | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const p = rieng ? null : getCurrentUser();
    const next = rieng
      ? { name: rieng.user.name || rieng.user.empCode, title: rieng.user.department, avatar: "" }
      : p
        ? { name: p.name || p.empCode, title: p.title || p.department || "", avatar: p.avatar || "" }
        : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- thông tin người đăng nhập chỉ đọc được ở trình duyệt
    if (next) setU(next);
  }, [rieng]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const logout = () => {
    if (rieng) {
      setOpen(false);
      rieng.onLogout();
      return;
    }
    logoutUserProfile();
    window.location.assign("/login");
  };
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={u ? `Tài khoản ${u.name}` : "Tài khoản"}
        className="flex min-h-11 items-center gap-2.5 rounded-xl px-1.5 text-left hover:bg-[#F1F4F2] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B6B3A]/20 sm:pr-2.5"
      >
        <UserAvatar src={u?.avatar} name={u?.name || "?"} size="md" />
        <span className="hidden min-w-0 max-w-[180px] sm:block">
          <span className="block truncate text-[14px] font-semibold leading-tight">{u?.name || "…"}</span>
          {u?.title && <span className="block truncate text-[12.5px] leading-tight text-[#5B6660]">{u.title}</span>}
        </span>
        <IconChevronDown size={16} className={`hidden shrink-0 text-[#5B6660] transition-transform sm:block ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-xl border border-[#E1E6E3] bg-white py-1.5 shadow-[0_14px_32px_-12px_rgba(20,35,58,0.35)]">
          {!rieng && (
            <NavLink href="/tai-khoan" role="menuitem" className="block px-4 py-2.5 text-[14px] text-[#26302B] hover:bg-[#F2F7F4]">
              Tài khoản
            </NavLink>
          )}
          <button type="button" role="menuitem" onClick={logout} className="block w-full px-4 py-2.5 text-left text-[14px] font-medium text-[#B42318] hover:bg-[#FDF1EF]">
            Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}

function ChuaGiao() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F3F5F4] p-6">
      <div className="max-w-[440px] rounded-2xl border border-[#E3E8E5] bg-white p-6 text-center">
        <h1 className="text-[20px] font-bold">Chưa được giao chức năng nào</h1>
        <p className="mt-2 text-[15px] text-[#5B6660]">Nhờ quản trị vào Kho vật tư → Cài đặt → Người dùng web để giao chức năng cho bạn, rồi tải lại trang.</p>
        <a href="/tai-khoan" className="mt-4 inline-block font-semibold text-[#0B6B3A] underline">Tài khoản của tôi</a>
      </div>
    </div>
  );
}

// Hỏi máy chủ người này được dùng chức năng nào rồi mới dựng trang kho.
export default function KhoModule(props: KhoModuleProps = {}) {
  const [choPhep, setChoPhep] = useState<string[] | null | undefined>(undefined);
  const [loi, setLoi] = useState("");
  useEffect(() => {
    fetchManHinh().then(setChoPhep).catch((e) => setLoi(e instanceof Error ? e.message : "Không tải được quyền"));
  }, []);
  if (loi) return <p className="p-6 text-[15px]">{loi}. Tải lại trang để thử lại.</p>;
  if (choPhep === undefined) return null;
  if (choPhep && !choPhep.length) return <ChuaGiao />;
  return <KhoModuleNoi {...props} choPhep={choPhep} />;
}
