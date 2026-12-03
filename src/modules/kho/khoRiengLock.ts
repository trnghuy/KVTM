// Link kho riêng (/kho-vat-tu, /chung-tu, /duyet-xuat): máy đã đăng nhập qua link đó thì trang khác tự quay về đúng link, tới khi
// bấm Đăng xuất. File nhỏ, không import gì nặng: layout gốc dùng chung.
export const KHO_RIENG_URL = "/kho-vat-tu";
export const CHUNG_TU_URL = "/chung-tu";
export const DUYET_XUAT_URL = "/duyet-xuat";
const dat = (key: string, on: boolean) => {
  try {
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {}
};
const co = (key: string) => {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};
export const setKhoRieng = (on: boolean) => dat("kho.rieng", on);
export const isKhoRieng = () => co("kho.rieng");
export const setChungTuRieng = (on: boolean) => dat("kho.chungTu", on);
export const isChungTuRieng = () => co("kho.chungTu");
export const setDuyetXuatRieng = (on: boolean) => dat("kho.duyetXuat", on);
export const isDuyetXuatRieng = () => co("kho.duyetXuat");
// Trang được ở lại: chính link đó, app kho điện thoại, link QR trên tem / kệ.
export const khoRiengChoPhep = (path: string) => /^\/(kho-vat-tu|kho|t|k)(\/|$)/.test(path);
export const chungTuChoPhep = (path: string) => /^\/chung-tu(\/|$)/.test(path);
export const duyetXuatChoPhep = (path: string) => /^\/duyet-xuat(\/|$)/.test(path);
