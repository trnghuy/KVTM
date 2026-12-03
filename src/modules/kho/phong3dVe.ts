// Phòng 3D kho vật tư — vẽ người + đồ vật tự thêm (20/11/2026).
// - taoNguoi(): người ~1,6 m (mặc định ông chú tóc bạc, đeo kính, áo sơ mi, quần tây, hơi khom); có kiểu nam / nữ cho đồ vật tự thêm.
// - DS_DO + taoDoVat(): danh mục đồ người dùng tự đặt vào phòng (bàn, ghế, người ngồi / đứng, cửa, vách tường, vách kính, kệ, tủ, thùng,
//   rổ, pallet, quạt, cây, bình chữa cháy, bảng chữ). Mỗi món: gốc ở giữa đáy, mặt trước quay về +z cục bộ; dai = chiều dài (trục x).
import * as THREE from "three";
import type { DoVat3D } from "./khoApi";

const vatLieu = (c: string, r = 0.8, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const bam = (x: string) => [...x].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// ---------- Người ----------
export type Nguoi = {
  root: THREE.Group;
  dung: (phase: number, amt: number, t: number) => void;
  ngoi: (t: number) => void;
};
export type KieuNguoi = { nu?: boolean; toc?: string; ao?: string; quan?: string; kinh?: boolean; khom?: number; da?: string; ghiChep?: string }; // ghiChep = màu bìa vở (tay trái cầm vở, tay phải cầm bút)
export function taoNguoi(o: KieuNguoi = {}): Nguoi {
  const khom = o.khom ?? 0.17;
  const mDa = vatLieu(o.da || "#d6a47e", 0.7), mAo = vatLieu(o.ao || "#d7e5f3", 0.75), mAoVien = vatLieu("#f8fafc", 0.7), mQuan = vatLieu(o.quan || "#4d525a", 0.85);
  const mGiay = vatLieu("#16181b", 0.35), mToc = vatLieu(o.toc || "#c4c4c0", 0.95), mDen = vatLieu("#111316", 0.4);
  const khoi = (g: THREE.BufferGeometry, m: THREE.Material, cha: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const k = new THREE.Mesh(g, m);
    k.position.set(x, y, z);
    k.castShadow = true;
    cha.add(k);
    return k;
  };
  const nhom = (cha: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    cha.add(g);
    return g;
  };
  const root = new THREE.Group();
  // 20/11/2026 làm lại: tay chân liền mạch — mỗi khúc là ống thon nối nhau bằng khớp cầu cùng màu (vai, khuỷu, hông, gối), không còn lộ từng khúc.
  const cau = (r: number, m: THREE.Material, cha: THREE.Object3D, x = 0, y = 0, z = 0) => khoi(new THREE.SphereGeometry(r, 22, 16), m, cha, x, y, z);
  const ong = (r1: number, r2: number, h: number, m: THREE.Material, cha: THREE.Object3D, x = 0, y = 0, z = 0) => khoi(new THREE.CylinderGeometry(r1, r2, h, 22), m, cha, x, y, z);
  const mKhoa = vatLieu("#c9ccd1", 0.25, 0.85), mMat = vatLieu("#f8fafc", 0.4), mLong = vatLieu(o.nu ? "#2b1d14" : "#8d8f92", 0.9);
  const hong = nhom(root, 0, 0.86, 0);
  cau(o.nu ? 0.152 : 0.158, mQuan, hong, 0, -0.04, 0).scale.set(1, 0.62, 0.68); // mông + hông tròn
  if (!o.nu) {
    ong(0.153, 0.153, 0.042, mDen, hong, 0, 0.052, 0).scale.z = 0.67; // thắt lưng
    khoi(new THREE.BoxGeometry(0.055, 0.034, 0.012), mKhoa, hong, 0, 0.052, 0.104); // khoá thắt lưng
  }
  // Thân (gập ở eo): ống thon dần xuống eo, vai tròn
  const than = nhom(hong, 0, 0.07, 0);
  ong(o.nu ? 0.152 : 0.167, o.nu ? 0.136 : 0.15, 0.42, mAo, than, 0, 0.19, 0).scale.z = 0.64;
  cau(o.nu ? 0.152 : 0.167, mAo, than, 0, 0.4, 0).scale.set(1, 0.32, 0.64);
  if (!o.nu) {
    khoi(new THREE.BoxGeometry(0.014, 0.37, 0.008), mAo, than, 0, 0.2, 0.104); // nẹp nút áo
    for (let i = 0; i < 4; i++) khoi(new THREE.SphereGeometry(0.006, 8, 6), mAoVien, than, 0, 0.33 - i * 0.085, 0.108); // nút áo
    khoi(new THREE.BoxGeometry(0.072, 0.075, 0.008), mAo, than, 0.078, 0.29, 0.1); // túi áo
    khoi(new THREE.BoxGeometry(0.074, 0.006, 0.01), mAoVien, than, 0.078, 0.326, 0.102); // miệng túi
  }
  for (const s of [-1, 1]) {
    const cv = khoi(new THREE.BoxGeometry(0.08, 0.045, 0.014), mAo, than, s * 0.037, 0.39, 0.074); // cổ áo
    cv.rotation.z = s * 0.5;
    cv.rotation.x = -0.4;
  }
  // Cổ + đầu
  const co = nhom(than, 0, 0.41, 0.0);
  ong(0.044, 0.05, 0.09, mDa, co, 0, 0.03, 0);
  const dau = nhom(co, 0, 0.06, 0.01);
  khoi(new THREE.SphereGeometry(0.1, 32, 24), mDa, dau, 0, 0.1, 0).scale.set(0.94, 1.12, 1);
  // Tóc: chỏm trên + phần sau gáy, hai bên mai (bạc với ông chú)
  const toc = khoi(new THREE.SphereGeometry(o.nu ? 0.112 : 0.107, 26, 14, 0, Math.PI * 2, 0, Math.PI * (o.nu ? 0.62 : 0.5)), mToc, dau, 0, 0.12, -0.006);
  toc.rotation.x = o.nu ? -0.15 : -0.3;
  khoi(new THREE.SphereGeometry(0.103, 22, 14), mToc, dau, 0, 0.1, -0.03).scale.set(1.0, 0.98, 0.82);
  if (!o.nu) khoi(new THREE.SphereGeometry(0.05, 14, 10), mToc, dau, 0.025, 0.205, 0.04).scale.set(1.4, 0.45, 1); // mái chải lệch
  if (o.nu) khoi(new THREE.SphereGeometry(0.11, 18, 12), mToc, dau, 0, 0.03, -0.055).scale.set(1.02, 1.35, 0.62); // tóc dài sau gáy
  for (const s of [-1, 1]) {
    khoi(new THREE.SphereGeometry(0.022, 10, 8), mDa, dau, s * 0.093, 0.1, 0).scale.set(0.6, 1, 0.8); // tai
    khoi(new THREE.SphereGeometry(0.015, 12, 10), mMat, dau, s * 0.035, 0.118, 0.084); // lòng trắng mắt
    khoi(new THREE.SphereGeometry(0.0095, 10, 8), mDen, dau, s * 0.035, 0.118, 0.096); // con ngươi
    const may = khoi(new THREE.BoxGeometry(0.036, 0.007, 0.008), mLong, dau, s * 0.036, 0.143, 0.094); // lông mày
    may.rotation.z = s * -0.12;
    if (o.kinh ?? false) {
      const kinh = khoi(new THREE.TorusGeometry(0.027, 0.004, 6, 16), mDen, dau, s * 0.036, 0.118, 0.103);
      kinh.scale.y = 0.8;
      khoi(new THREE.BoxGeometry(0.004, 0.004, 0.09), mDen, dau, s * 0.07, 0.122, 0.058);
    }
  }
  if (o.kinh ?? false) khoi(new THREE.BoxGeometry(0.02, 0.004, 0.004), mDen, dau, 0, 0.12, 0.106);
  khoi(new THREE.SphereGeometry(0.016, 10, 8), mDa, dau, 0, 0.092, 0.104).scale.set(0.9, 1.1, 1); // mũi
  const mieng = khoi(new THREE.TorusGeometry(0.02, 0.0035, 6, 14, Math.PI), vatLieu(o.nu ? "#c2414b" : "#9b5b4b"), dau, 0, 0.066, 0.094); // miệng cười
  mieng.rotation.z = Math.PI;
  // Tay: vai → khuỷu → bàn tay (ống thon liền, khớp cầu); nam áo dài tay có măng sét, nữ áo ngắn tay
  const vai: THREE.Group[] = [], khuyu: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const rv = o.nu ? 0.043 : 0.05, rk = rv * 0.86, rc = rv * 0.66;
    const v = nhom(than, s * (o.nu ? 0.158 : 0.17), 0.35, 0);
    cau(rv + 0.004, mAo, v); // vai tròn nối vào thân (thụt vào trong thân, không lồi)
    if (o.nu) {
      ong(rv, rk, 0.28, mDa, v, 0, -0.14, 0);
      ong(rv + 0.008, rv + 0.004, 0.13, mAo, v, 0, -0.06, 0); // tay áo ngắn
    } else ong(rv + 0.002, rk, 0.28, mAo, v, 0, -0.14, 0);
    const k = nhom(v, 0, -0.28, 0);
    cau(rk, o.nu ? mDa : mAo, k);
    ong(rk, rc, 0.21, o.nu ? mDa : mAo, k, 0, -0.105, 0);
    if (!o.nu) ong(rc + 0.006, rc + 0.007, 0.035, mAo, k, 0, -0.205, 0); // măng sét
    ong(rc * 0.9, rc * 0.9, 0.04, mDa, k, 0, -0.235, 0); // cổ tay
    khoi(new THREE.SphereGeometry(0.034, 16, 12), mDa, k, 0, -0.27, 0.004).scale.set(0.82, 1.4, 0.6); // bàn tay
    khoi(new THREE.SphereGeometry(0.014, 10, 8), mDa, k, -s * 0.022, -0.255, 0.014).scale.set(1, 1.7, 1); // ngón cái
    vai.push(v);
    khuyu.push(k);
  }
  // Vở (tay trái, trước ngực, nghiêng lên cho dễ nhìn) + bút (tay phải)
  if (o.ghiChep) {
    const vo = nhom(than, -0.035, 0.085, 0.3);
    vo.rotation.set(-0.62, 0.12, 0);
    khoi(new THREE.BoxGeometry(0.21, 0.012, 0.16), vatLieu(o.ghiChep, 0.6), vo, 0, 0, 0);
    khoi(new THREE.BoxGeometry(0.2, 0.008, 0.15), vatLieu("#fbfbf7", 0.9), vo, 0, 0.009, 0);
    khoi(new THREE.BoxGeometry(0.004, 0.0085, 0.15), vatLieu("#9ca3af", 0.8), vo, 0, 0.01, 0); // gáy giữa 2 trang
    for (let i = 0; i < 4; i++) khoi(new THREE.BoxGeometry(0.075, 0.0012, 0.003), vatLieu("#93a4c3", 0.9), vo, 0.05, 0.0135, -0.045 + i * 0.03); // dòng chữ
    const but = khoi(new THREE.CylinderGeometry(0.0055, 0.0035, 0.14, 8), vatLieu("#1d4ed8", 0.4), khuyu[1], 0.0, -0.27, 0.035);
    but.rotation.x = 1.05;
  }
  // Chân: hông → gối → bàn chân (ống quần thon liền, khớp cầu ở hông + gối; giày da mũi tròn)
  const dui: THREE.Group[] = [], goi: THREE.Group[] = [];
  const mDe = vatLieu("#2a2c30", 0.6);
  for (const s of [-1, 1]) {
    const d = nhom(hong, s * 0.083, -0.06, 0);
    cau(0.072, mQuan, d);
    ong(0.072, 0.058, 0.37, mQuan, d, 0, -0.185, 0);
    const g = nhom(d, 0, -0.37, 0);
    cau(0.058, mQuan, g);
    ong(0.057, 0.05, 0.33, mQuan, g, 0, -0.165, 0);
    khoi(new THREE.SphereGeometry(0.06, 20, 14), mGiay, g, 0, -0.352, 0.05).scale.set(0.86, 0.62, 2.05); // thân giày bo tròn
    khoi(new THREE.BoxGeometry(0.105, 0.022, 0.25), mDe, g, 0, -0.385, 0.05); // đế giày
    dui.push(d);
    goi.push(g);
  }
  const dung = (phase: number, amt: number, t: number) => {
    const s = Math.sin(phase);
    hong.position.y = 0.86 + Math.abs(Math.cos(phase)) * 0.018 * amt + Math.sin(t * 1.6) * 0.003 * (1 - amt);
    than.rotation.x = khom + 0.03 * amt;
    co.rotation.x = khom * 0.6;
    dau.rotation.x = 0.06 - 0.05 * amt;
    dau.rotation.y = amt ? 0 : Math.sin(t * 0.3) * 0.12;
    dui[0].rotation.x = -s * 0.42 * amt;
    dui[1].rotation.x = s * 0.42 * amt;
    goi[0].rotation.x = amt * (0.08 + 0.55 * Math.max(0, Math.sin(phase + 1.3)));
    goi[1].rotation.x = amt * (0.08 + 0.55 * Math.max(0, Math.sin(phase + 1.3 + Math.PI)));
    vai[0].rotation.x = s * 0.32 * amt + 0.04;
    vai[1].rotation.x = -s * 0.32 * amt + 0.04;
    vai[0].rotation.z = -0.07;
    vai[1].rotation.z = 0.07;
    khuyu[0].rotation.x = -0.18 - 0.15 * amt;
    khuyu[1].rotation.x = -0.18 - 0.15 * amt;
    if (o.ghiChep) {
      // Tay trái luôn ôm vở trước ngực; đứng lại thì cúi đầu nhìn vở, tay phải viết (đi thì tay phải vung nhẹ).
      const w = 1 - amt;
      vai[0].rotation.x = -0.18;
      vai[0].rotation.z = 0.3;
      khuyu[0].rotation.x = -1.3;
      vai[1].rotation.x = -s * 0.32 * amt * amt + w * -0.28;
      vai[1].rotation.z = 0.07 * amt + w * (-0.34 + Math.sin(t * 7.3) * 0.035);
      khuyu[1].rotation.x = (-0.18 - 0.15 * amt) * amt + w * (-1.2 + Math.sin(t * 10.7) * 0.07 + Math.sin(t * 2.1) * 0.05);
      dau.rotation.x = (0.06 - 0.05 * amt) * amt + w * 0.42;
      dau.rotation.y = w * (-0.08 + Math.sin(t * 0.9) * 0.05);
    }
  };
  const ngoi = (t: number) => {
    hong.position.y = 0.5;
    than.rotation.x = khom + 0.09 + Math.sin(t * 0.7) * 0.015;
    co.rotation.x = 0.08;
    dau.rotation.x = -0.02 + Math.sin(t * 0.5) * 0.03;
    dau.rotation.y = Math.sin(t * 0.23) * 0.08;
    for (let i = 0; i < 2; i++) {
      dui[i].rotation.x = -Math.PI / 2 + 0.05;
      goi[i].rotation.x = Math.PI / 2 - 0.2;
      vai[i].rotation.x = -0.62;
      vai[i].rotation.z = i ? 0.12 : -0.12;
      khuyu[i].rotation.x = -0.95 + Math.sin(t * 13 + i * 1.7) * 0.05; // gõ phím
    }
  };
  dung(0, 0, 0);
  return { root, dung, ngoi };
}

// ---------- Danh mục đồ vật tự thêm ----------
// treo = treo trên tường (cửa sổ, bảng sơ đồ kệ): đặt / kéo gần tường thì tự dính vào tường.
export type MonDo = {
  loai: string; ten: string; nhom: string;
  dai?: { mac: number; min: number; max: number; buoc: number };
  sau?: { mac: number; min: number; max: number; buoc: number }; // chiều sâu (phòng)
  chu?: string; khongCan?: boolean; treo?: boolean;
  ve?: boolean; // vẽ bằng cách bấm giữ chuột trên sàn rồi kéo (vạch vàng)
};
export const DS_DO: MonDo[] = [
  { loai: "ban", ten: "Bàn làm việc", nhom: "Bàn ghế", dai: { mac: 1.4, min: 0.8, max: 3, buoc: 0.2 } },
  { loai: "banDai", ten: "Bàn dài gỗ", nhom: "Bàn ghế", dai: { mac: 2, min: 1, max: 8, buoc: 0.5 } },
  { loai: "banInox", ten: "Bàn inox", nhom: "Bàn ghế", dai: { mac: 1.6, min: 0.8, max: 4, buoc: 0.4 } },
  { loai: "banInoxRo", ten: "Bàn inox có rổ", nhom: "Bàn ghế", dai: { mac: 1.6, min: 0.8, max: 4, buoc: 0.4 } },
  { loai: "banGiay", ten: "Bàn gỗ bày giày mẫu", nhom: "Bàn ghế", dai: { mac: 2, min: 1, max: 5, buoc: 0.5 } },
  { loai: "ghe", ten: "Ghế xoay", nhom: "Bàn ghế" },
  { loai: "gheDau", ten: "Ghế đẩu nhựa", nhom: "Bàn ghế" },
  { loai: "namNgoi", ten: "Nam đang ngồi", nhom: "Người" },
  { loai: "namDung", ten: "Nam đang đứng", nhom: "Người" },
  { loai: "nuNgoi", ten: "Nữ đang ngồi", nhom: "Người" },
  { loai: "nuDung", ten: "Nữ đang đứng", nhom: "Người" },
  { loai: "cua", ten: "Cửa gỗ (gắn tường)", nhom: "Tường, cửa", dai: { mac: 0.9, min: 0.6, max: 3, buoc: 0.1 }, khongCan: true, treo: true },
  { loai: "cuaKinh", ten: "Cửa kính (gắn tường)", nhom: "Tường, cửa", dai: { mac: 1.2, min: 0.7, max: 4, buoc: 0.1 }, khongCan: true, treo: true },
  { loai: "phong", ten: "Phòng (sàn + 4 tường, có cửa)", nhom: "Tường, cửa", dai: { mac: 8, min: 2, max: 40, buoc: 0.5 }, sau: { mac: 6, min: 2, max: 30, buoc: 0.5 }, khongCan: true },
  { loai: "phongLong", ten: "Phòng lồng thép (song sắt đen)", nhom: "Tường, cửa", dai: { mac: 6, min: 2, max: 40, buoc: 0.5 }, sau: { mac: 5, min: 2, max: 30, buoc: 0.5 }, khongCan: true },
  { loai: "vach", ten: "Vách tường", nhom: "Tường, cửa", dai: { mac: 3, min: 0.5, max: 40, buoc: 0.5 } },
  { loai: "vachKinh", ten: "Vách kính", nhom: "Tường, cửa", dai: { mac: 3, min: 0.5, max: 40, buoc: 0.5 } },
  { loai: "cuaSo", ten: "Cửa sổ (gắn tường)", nhom: "Tường, cửa", dai: { mac: 1.2, min: 0.4, max: 6, buoc: 0.2 }, khongCan: true, treo: true },
  { loai: "ke", ten: "Kệ thường (sắt kem)", nhom: "Kệ, tủ", dai: { mac: 2, min: 1, max: 12, buoc: 1 } },
  { loai: "keXanh", ten: "Kệ sắt xanh", nhom: "Kệ, tủ", dai: { mac: 3, min: 1, max: 12, buoc: 1 } },
  { loai: "keThung", ten: "Kệ chứa thùng giấy", nhom: "Kệ, tủ", dai: { mac: 2, min: 1, max: 12, buoc: 1 } },
  { loai: "tu", ten: "Tủ gỗ", nhom: "Kệ, tủ", dai: { mac: 1.2, min: 0.6, max: 4, buoc: 0.2 } },
  { loai: "thung", ten: "Thùng giấy", nhom: "Đồ vật" },
  { loai: "ro", ten: "Rổ nhựa xanh", nhom: "Đồ vật" },
  { loai: "pallet", ten: "Pallet cuộn vải", nhom: "Đồ vật" },
  { loai: "cuon", ten: "Cuộn vải / da (đặt lên bàn)", nhom: "Đồ vật", dai: { mac: 1.2, min: 0.4, max: 2, buoc: 0.1 } },
  { loai: "cuonBa", ten: "Chồng 3 cuộn (đặt lên bàn)", nhom: "Đồ vật", dai: { mac: 1.2, min: 0.4, max: 2, buoc: 0.1 } },
  { loai: "thungPallet", ten: "Pallet chồng thùng giấy", nhom: "Đồ vật" },
  { loai: "quat", ten: "Quạt đứng", nhom: "Đồ vật" },
  { loai: "cay", ten: "Chậu cây", nhom: "Đồ vật" },
  { loai: "binhCC", ten: "Bình chữa cháy", nhom: "Đồ vật" },
  { loai: "lineVang", ten: "Vạch vàng đường đi (vẽ)", nhom: "Vạch sàn", dai: { mac: 3, min: 0.3, max: 40, buoc: 0.5 }, khongCan: true, ve: true },
  { loai: "lineVangDut", ten: "Vạch vàng nét đứt (vẽ)", nhom: "Vạch sàn", dai: { mac: 3, min: 0.3, max: 40, buoc: 0.5 }, khongCan: true, ve: true },
  { loai: "bang", ten: "Bảng chữ (đứng)", nhom: "Bảng, biển", dai: { mac: 1.4, min: 0.6, max: 6, buoc: 0.2 }, chu: "Bảng mới" },
  { loai: "bangSoDo", ten: "Bảng sơ đồ kệ (treo tường)", nhom: "Bảng, biển", dai: { mac: 2.6, min: 1.2, max: 6, buoc: 0.2 }, chu: "", khongCan: true, treo: true },
  { loai: "bienTen", ten: "Biển tên phòng (đỉnh tường)", nhom: "Bảng, biển", dai: { mac: 5, min: 1.5, max: 14, buoc: 0.5 }, chu: "PHÒNG LÀM VIỆC", khongCan: true, treo: true },
  { loai: "tenKhuVuc", ten: "Tên khu vực (biển treo)", nhom: "Bảng, biển", dai: { mac: 2.2, min: 0.8, max: 8, buoc: 0.2 }, chu: "KHU VỰC", khongCan: true },
];
// Cuộn vật tư (21/11/2026): kéo / đặt lên bàn thì nằm trên mặt bàn (KhoPhong3D tính độ cao theo bàn bên dưới), ra ngoài thì nằm trên sàn.
export const CUON = ["cuon", "cuonBa"];
// Mặt bàn: cao (m) + sâu (m); dài = d.dai. Dùng để đặt cuộn lên bàn.
export const MAT_BAN: Record<string, { cao: number; sau: number }> = {
  ban: { cao: 0.77, sau: 0.7 },
  banDai: { cao: 0.78, sau: 0.8 },
  banInox: { cao: 0.815, sau: 0.8 },
  banInoxRo: { cao: 0.815, sau: 0.8 },
  banGiay: { cao: 0.8, sau: 0.9 },
};
// Đồ gắn tường khoét lỗ trên tường (tường mở ra, nhìn xuyên vào trong): [mép dưới, mép trên] (m).
export const LO_TUONG: Record<string, [number, number]> = { cuaSo: [1.0, 2.2], cua: [0, 2.12], cuaKinh: [0, 2.22] };
const DINH_TUONG = 3.8; // cao tường phòng (KhoPhong3D TUONG_CAO)
// Nội dung mặc định bảng sơ đồ kệ (trước 20/11/2026 vẽ cố định trên tường sau bàn ông chú). Dòng 1 = tiêu đề; dòng có "|" = "kệ | nhóm"
// (chữ PU / DA / MESH / ĐẾ tự tô màu nhóm); dòng khác = ghi chú nhỏ.
export const CHU_BANG_SO_DO = [
  "SƠ ĐỒ KỆ KHO VẬT TƯ MẪU",
  "K1 – K4 | PU",
  "K5 – K6 | DA",
  "K7 – K14 | MESH",
  "K15 | ĐẾ",
  "Đối diện: kệ đồ lặt vặt",
].join("\n");
const MAU_NHOM: [RegExp, string][] = [
  [/MESH/i, "#0E7490"],
  [/ĐẾ|\bDE\b/i, "#DB2777"],
  [/\bDA\b/i, "#B45309"],
  [/\bPU\b/i, "#7C3AED"],
];
const MAU_KHAC = ["#0E7A43", "#1D4ED8", "#B91C1C", "#64748B", "#CA8A04"];
// Bảng sơ đồ kệ: vẽ theo nội dung người dùng gõ; trả texture + tỉ lệ cao / rộng (bảng cao theo số dòng).
function texBangSoDo(chu: string) {
  const dong = String(chu || CHU_BANG_SO_DO).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const tieuDe = dong[0] || "SƠ ĐỒ KỆ";
  const hang = dong.slice(1).filter((x) => x.includes("|")).map((x) => x.split("|").map((y) => y.trim()) as [string, string]);
  const ghiChu = dong.slice(1).filter((x) => !x.includes("|"));
  const W = 1200, H = 150 + hang.length * 92 + ghiChu.length * 50 + 40;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#1f2937";
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, W - 14, H - 14);
  ctx.fillStyle = "#0E7A43";
  ctx.fillRect(14, 14, W - 28, 110);
  ctx.textBaseline = "middle";
  const vua = (t: string, co: number, dam: number, max: number) => {
    let n = co;
    ctx.font = `${dam} ${n}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
    while (n > 22 && ctx.measureText(t).width > max) {
      n -= 2;
      ctx.font = `${dam} ${n}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
    }
  };
  ctx.fillStyle = "#ffffff";
  vua(tieuDe, 62, 800, W - 100);
  ctx.fillText(tieuDe, 50, 70);
  hang.forEach(([ke, ten], i) => {
    const y = 175 + i * 92;
    const mau = MAU_NHOM.find(([re]) => re.test(ten || ""))?.[1] || MAU_KHAC[i % MAU_KHAC.length];
    ctx.fillStyle = mau;
    ctx.fillRect(50, y - 32, 64, 64);
    ctx.fillStyle = "#111827";
    vua(ke, 58, 800, 340);
    ctx.fillText(ke, 145, y);
    ctx.fillStyle = mau;
    vua(ten || "", 58, 800, W - 580);
    ctx.fillText(ten || "", 520, y);
  });
  ctx.fillStyle = "#475569";
  ghiChu.forEach((t, i) => {
    vua(t, 34, 600, W - 100);
    ctx.fillText(t, 50, 150 + hang.length * 92 + 20 + i * 50);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { tex: t, tiLe: H / W };
}
export const monDo = (loai: string) => DS_DO.find((m) => m.loai === loai);

// Kệ đồ vật (kệ sắt kem / kệ xanh / kệ thùng giấy) ghi chữ được (VD "KỆ PHỤ LIỆU"): biển xanh chữ trắng trên nóc kệ, 2 mặt.
export const KE_CO_CHU = ["ke", "keXanh", "keThung"];
function texNhanKe(chu: string, tiLe = 1024 / 220) {
  // Cao 220 px; biển dài (cả hàng kệ) thì rộng theo tỉ lệ, tối đa 4096 px (dài hơn thì hạ chiều cao canvas).
  const H = Math.round(Math.min(220, 4096 / tiLe)), W = Math.round(H * tiLe), k = H / 220;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#0E7A43";
  ctx.beginPath();
  ctx.roundRect(4 * k, 4 * k, W - 8 * k, H - 8 * k, 40 * k);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 10 * k;
  ctx.beginPath();
  ctx.roundRect(18 * k, 18 * k, W - 36 * k, H - 36 * k, 30 * k);
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let co = 130 * k;
  const t = chu.toUpperCase();
  ctx.font = `900 ${co}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  while (co > 30 * k && ctx.measureText(t).width > W - 84 * k) {
    co -= 6 * k;
    ctx.font = `900 ${co}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  }
  ctx.fillText(t, W / 2, H * 0.527);
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  return tx;
}
// Biển chữ trên nóc kệ (2 mặt) rộng w, cao hh; tâm biển ở gốc nhóm, chân biển chống xuống dưới. Dùng cho từng kệ và biển dài cả hàng
// (21/11/2026: nhiều kệ cùng chữ xếp thẳng hàng sát nhau thì 1 biển dài thay vì mỗi kệ 1 biển — KhoPhong3D gom).
export function bienKe(chu: string, w: number, hh = (w * 220) / 1024): THREE.Group {
  const bien = new THREE.Group();
  const hop = (bw: number, bh: number, bd: number, mat: THREE.Material, x: number, y: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
    m.position.set(x, y, 0);
    m.castShadow = true;
    bien.add(m);
  };
  const matChan = vatLieu("#59606b", 0.5, 0.4);
  const nChan = w > 3 ? Math.round(w / 3) + 1 : 2;
  for (let i = 0; i < nChan; i++) {
    const x = nChan === 2 ? ((i ? 1 : -1) * w) / 3 : -w / 2 + 0.2 + (i * (w - 0.4)) / (nChan - 1);
    hop(0.03, 0.08 + hh / 2, 0.03, matChan, x, -0.04 - hh / 4); // chân biển
  }
  hop(w + 0.03, hh + 0.03, 0.025, vatLieu("#0b5f34", 0.6), 0, 0);
  const tex = texNhanKe(chu, w / hh);
  for (const sz of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: tex }));
    p.position.z = sz * 0.014;
    if (sz < 0) p.rotation.y = Math.PI;
    bien.add(p);
  }
  return bien;
}
function texChu(chu: string) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 384;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 1024, 384);
  ctx.strokeStyle = "#0E7A43";
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 1006, 366);
  ctx.fillStyle = "#0f1f17";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let co = 130;
  ctx.font = `800 ${co}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  while (co > 36 && ctx.measureText(chu).width > 940) {
    co -= 6;
    ctx.font = `800 ${co}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  }
  ctx.fillText(chu, 512, 196);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Biển tên phòng (như bảng "KHO VẬT TƯ MẪU"): dòng 1 chữ to, dòng 2 (nếu có) chữ nhỏ.
function texBienTen(chu: string) {
  const W = 1600, H = 300;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#0E7A43";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, W - 36, H - 36);
  const [d1, d2] = String(chu || "").split(/\r?\n/).map((x) => x.trim());
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let co = 150;
  ctx.font = `900 ${co}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  while (co > 40 && ctx.measureText(d1 || "").width > W - 120) {
    co -= 4;
    ctx.font = `900 ${co}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillText(d1 || "", W / 2, d2 ? 128 : H / 2 + 6);
  if (d2) {
    let c2 = 46;
    ctx.font = `600 ${c2}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
    while (c2 > 20 && ctx.measureText(d2).width > W - 140) {
      c2 -= 2;
      ctx.font = `600 ${c2}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
    }
    ctx.fillStyle = "#d1fae5";
    ctx.fillText(d2, W / 2, 238);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// Tên khu vực (biển treo trần): nền xanh dương, chữ trắng đậm, tự thu nhỏ cho vừa.
function texTenKV(chu: string, tiLe: number) {
  const W = 1000, H = Math.max(120, Math.round(W * tiLe));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#1D4ED8";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let co = Math.round(H * 0.55);
  ctx.font = `800 ${co}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  while (co > 20 && ctx.measureText(chu).width > W - 80) {
    co -= 3;
    ctx.font = `800 ${co}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillText(chu, W / 2, H / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Phòng tự thêm (20/11/2026): sàn gạch + 4 tường chỉ vẽ mặt trong (như tường kho), cửa đi rộng 1,4 m giữa tường trước (+z cục bộ).
// lo = lỗ do cửa / cửa sổ gắn trên tường phòng: tuong 0 sau (−z), 1 trước (+z), 2 trái (−x), 3 phải (+x); s = vị trí dọc tường (giữa = 0).
export type LoPhong = { tuong: 0 | 1 | 2 | 3; s1: number; s2: number; y1: number; y2: number };
export const CUA_PHONG = 1.4;
// Cửa phòng tự thêm (20/11/2026 dời được): vách t (0 sau, 1 trước, 2 trái, 3 phải; -1 = không cửa), s = tâm cửa dọc vách (toạ độ theo hướng u của vách).
export type CuaPhong = { t: number; s: number } | null;
export function cuaPhong(d: DoVat3D): CuaPhong {
  const W = d.dai ?? monDo(d.loai)?.dai?.mac ?? 8, D = d.sau ?? monDo(d.loai)?.sau?.mac ?? 6;
  const t = d.cuaT ?? 1;
  if (t < 0 || t > 3) return null;
  const len = t < 2 ? W : D;
  if (len < CUA_PHONG + 0.3) return null;
  const m = len / 2 - CUA_PHONG / 2 - 0.1;
  return { t, s: Math.max(-m, Math.min(m, d.cuaS ?? 0)) };
}
// Tay nắm vô hình phủ khe cửa: bấm giữ kéo cửa dọc vách / sang vách khác (chế độ Thêm đồ vật).
function tayCua(g: THREE.Group, W: number, D: number, cua: CuaPhong, cao: number) {
  if (!cua) return;
  const w = tuongPhong(W, D)[cua.t];
  const c = w.o.clone().addScaledVector(w.u, cua.s);
  const k = new THREE.Mesh(new THREE.BoxGeometry(CUA_PHONG, cao, 0.35), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  k.position.set(c.x, cao / 2, c.z);
  k.rotation.y = w.r;
  k.userData.cuaPhong = true;
  g.add(k);
}
function texSanGach(W: number, D: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f4f5f3";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "#d3d8d4";
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 128, 128);
  const tx = new THREE.CanvasTexture(c);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.repeat.set(W / 0.6, D / 0.6);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}
function sanPhong(g: THREE.Group, W: number, D: number) {
  const san = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: texSanGach(W, D), roughness: 0.45 }));
  san.rotation.x = -Math.PI / 2;
  san.position.y = 0.004;
  san.receiveShadow = true;
  g.add(san);
}
// 4 tường phòng (cục bộ): o = tâm tường, u = hướng dọc tường, r = góc xoay để mặt quay vào trong phòng. 0 sau, 1 trước (cửa), 2 trái, 3 phải.
export const tuongPhong = (W: number, D: number) => [
  { o: new THREE.Vector3(0, 0, -D / 2), u: new THREE.Vector3(1, 0, 0), r: 0, len: W },
  { o: new THREE.Vector3(0, 0, D / 2), u: new THREE.Vector3(-1, 0, 0), r: Math.PI, len: W },
  { o: new THREE.Vector3(-W / 2, 0, 0), u: new THREE.Vector3(0, 0, -1), r: Math.PI / 2, len: D },
  { o: new THREE.Vector3(W / 2, 0, 0), u: new THREE.Vector3(0, 0, 1), r: -Math.PI / 2, len: D },
];
// Phòng lồng thép (20/11/2026, như khu giày mẫu ngoài kho): sàn gạch + song thép dọc màu đen cao 3,2 m, đà ngang, trụ vuông mỗi ~2 m,
// cửa lồng 1,4 m giữa vách trước mở hé ra ngoài. Song thép vẽ bằng InstancedMesh (hàng trăm cây) cho nhẹ.
export const CAO_LONG = 3.2;
function phongLong(g: THREE.Group, W: number, D: number, lo: LoPhong[], cua: CuaPhong) {
  sanPhong(g, W, D);
  const H = CAO_LONG, CAO_CUA = 2.15;
  const mS = new THREE.MeshStandardMaterial({ color: "#1b1d20", roughness: 0.45, metalness: 0.55 });
  const song: THREE.Matrix4[] = [];
  const q0 = new THREE.Quaternion();
  const cay = (x: number, z: number, y1: number, y2: number, t: number) => {
    if (y2 - y1 < 0.02) return;
    song.push(new THREE.Matrix4().compose(new THREE.Vector3(x, (y1 + y2) / 2, z), q0, new THREE.Vector3(t, y2 - y1, t)));
  };
  const da = (a: THREE.Vector3, b: THREE.Vector3, y: number, t = 0.04) => {
    const len = a.distanceTo(b);
    if (len < 0.02) return;
    const k = new THREE.Mesh(new THREE.BoxGeometry(len, t, t), mS);
    k.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
    k.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    k.castShadow = true;
    g.add(k);
  };
  tuongPhong(W, D).forEach((w, i) => {
    const L2 = w.len / 2;
    const P = (s: number) => w.o.clone().addScaledVector(w.u, s);
    // Khe trống: cửa lồng sẵn (vách trước) + cửa gắn lên vách (cửa sổ thì song thép vẫn chạy qua)
    const khe = [...(cua && cua.t === i ? [{ s1: cua.s - CUA_PHONG / 2, s2: cua.s + CUA_PHONG / 2, y2: CAO_CUA }] : []), ...lo.filter((l) => l.tuong === i && l.y1 < 0.3).map((l) => ({ s1: l.s1, s2: l.s2, y2: l.y2 }))]
      .map((l) => ({ ...l, s1: Math.max(-L2, l.s1), s2: Math.min(L2, l.s2) }))
      .filter((l) => l.s2 > l.s1)
      .sort((a, b) => a.s1 - b.s1);
    const trongKhe = (s: number) => khe.find((l) => s > l.s1 - 0.005 && s < l.s2 + 0.005);
    const n = Math.max(2, Math.round(w.len / 0.13));
    for (let k = 1; k < n; k++) {
      const sv = -L2 + (k * w.len) / n, p = P(sv), l = trongKhe(sv);
      cay(p.x, p.z, l ? l.y2 + 0.02 : 0, H, 0.022);
    }
    const m = Math.max(1, Math.ceil(w.len / 2));
    for (let k = 0; k <= m; k++) {
      const sv = -L2 + (k * w.len) / m, p = P(sv);
      if (!trongKhe(sv)) cay(p.x, p.z, 0, H + 0.03, 0.06);
    }
    for (const l of khe) for (const sv of [l.s1, l.s2]) { const p = P(sv); cay(p.x, p.z, 0, H, 0.05); } // trụ 2 bên khe cửa
    // Đà ngang: chân, giữa, trên — đứt ở khe cửa; đà đỉnh và đà trên đầu cửa chạy suốt
    let a = -L2;
    for (const l of [...khe, { s1: L2, s2: L2, y2: 0 }]) {
      for (const y of [0.05, 1.05, CAO_CUA + 0.01]) da(P(a), P(l.s1), y, y < 0.1 ? 0.06 : 0.04);
      a = l.s2;
    }
    for (const l of khe) da(P(l.s1), P(l.s2), l.y2 + 0.01);
    da(P(-L2), P(L2), H, 0.06);
  });
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mS, song.length);
  song.forEach((mt, i) => im.setMatrixAt(i, mt));
  im.castShadow = true;
  im.computeBoundingBox();
  im.computeBoundingSphere();
  g.add(im);
  if (cua) {
    // Cánh cửa lồng: bản lề ở mép khe, mở hé ra ngoài
    const w = tuongPhong(W, D)[cua.t];
    const bl = w.o.clone().addScaledVector(w.u, cua.s - CUA_PHONG / 2);
    const canh = new THREE.Group();
    canh.position.set(bl.x, 0, bl.z);
    canh.rotation.y = w.r - Math.PI + 0.75;
    g.add(canh);
    const R = CUA_PHONG - 0.04, soSong = Math.round(R / 0.13);
    const thanh = (w: number, h: number, x: number, y: number, t = 0.035) => {
      const k = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), mS);
      k.position.set(x, y, 0);
      k.castShadow = true;
      canh.add(k);
    };
    for (const x of [-0.02, -R]) thanh(0.04, CAO_CUA - 0.06, x, CAO_CUA / 2);
    for (const y of [0.06, 1.05, CAO_CUA - 0.05]) thanh(R, 0.04, -R / 2, y);
    for (let k = 1; k < soSong; k++) thanh(0.02, CAO_CUA - 0.1, -(k * R) / soSong, CAO_CUA / 2, 0.02);
    const khoa = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.04), new THREE.MeshStandardMaterial({ color: "#a8a29e", roughness: 0.3, metalness: 0.8 }));
    khoa.position.set(-R + 0.05, 1.05, 0.04);
    canh.add(khoa);
  }
}
function phongTuong(g: THREE.Group, W: number, D: number, lo: LoPhong[], cua: CuaPhong) {
  const H = DINH_TUONG;
  sanPhong(g, W, D);
  const mT = new THREE.MeshStandardMaterial({ color: "#f3f4f1", roughness: 0.92 });
  const mChan = new THREE.MeshStandardMaterial({ color: "#7d8a85", roughness: 0.8 });
  const mVien = new THREE.LineBasicMaterial({ color: "#8f9a95" });
  tuongPhong(W, D).forEach((w, i) => {
    const L2 = w.len / 2;
    const manh = (s1: number, s2: number, y1: number, y2: number) => {
      if (s2 - s1 < 0.005 || y2 - y1 < 0.01) return;
      const c = w.o.clone().addScaledVector(w.u, (s1 + s2) / 2);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(s2 - s1, y2 - y1), mT);
      p.position.set(c.x, (y1 + y2) / 2, c.z);
      p.rotation.y = w.r;
      p.receiveShadow = true;
      g.add(p);
      if (y1 === 0) {
        const ch = new THREE.Mesh(new THREE.PlaneGeometry(s2 - s1, 0.14), mChan);
        ch.position.set(c.x, 0.07, c.z);
        ch.rotation.y = w.r;
        ch.translateZ(0.012);
        g.add(ch);
      }
    };
    const ds = [...(cua && cua.t === i ? [{ tuong: i as 0 | 1 | 2 | 3, s1: cua.s - CUA_PHONG / 2, s2: cua.s + CUA_PHONG / 2, y1: 0, y2: 2.2 }] : []), ...lo.filter((l) => l.tuong === i)]
      .map((l) => ({ ...l, s1: Math.max(-L2, l.s1), s2: Math.min(L2, l.s2) }))
      .filter((l) => l.s2 > l.s1)
      .sort((a, b) => a.s1 - b.s1);
    let k = -L2;
    for (const l of ds) {
      const s1 = Math.max(k, l.s1);
      if (l.s2 <= s1) continue;
      manh(k, s1, 0, H);
      manh(s1, l.s2, 0, Math.max(0, l.y1));
      manh(s1, l.s2, Math.min(H, l.y2), H);
      k = l.s2;
    }
    manh(k, L2, 0, H);
    const a = w.o.clone().addScaledVector(w.u, -L2), b = w.o.clone().addScaledVector(w.u, L2);
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, H, a.z), new THREE.Vector3(b.x, H, b.z)]), mVien);
    ln.raycast = () => {}; // không cho đường viền "bắt" chuột (ngưỡng bắt đường mặc định rất rộng)
    g.add(ln);
  });
}

// Dựng 1 đồ vật. Trả nhóm 3D + người (để cử động) + có cản đường người đi bộ không.
export function taoDoVat(d: DoVat3D, lo: LoPhong[] = [], tuy: { khongBien?: boolean } = {}): { g: THREE.Group; nguoi?: Nguoi; ngoi?: boolean; can: boolean } {
  const g = new THREE.Group();
  const m = monDo(d.loai);
  const L = d.dai ?? m?.dai?.mac ?? 1;
  const h = bam(d.id || d.loai);
  const hop = (w: number, hh: number, dd: number, mat: THREE.Material, x: number, y: number, z: number, cha: THREE.Object3D = g) => {
    const k = new THREE.Mesh(new THREE.BoxGeometry(w, hh, dd), mat);
    k.position.set(x, y, z);
    k.castShadow = true;
    k.receiveShadow = true;
    cha.add(k);
    return k;
  };
  const tru = (r1: number, r2: number, hh: number, mat: THREE.Material, x: number, y: number, z: number, cha: THREE.Object3D = g) => {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, hh, 18), mat);
    k.position.set(x, y, z);
    k.castShadow = true;
    cha.add(k);
    return k;
  };
  const go = vatLieu("#e3d2b4", 0.7), sat = vatLieu("#9aa1a6", 0.35, 0.7), den = vatLieu("#1c1f23", 0.5), xanhGhe = vatLieu("#2f7d5b", 0.75);
  const giay = vatLieu("#c49a6c", 0.95), ro = vatLieu("#2563eb", 0.6), kem = vatLieu("#ddd3bb", 0.55, 0.25), van = vatLieu("#e4d3b0", 0.9);
  const gheXoay = (cha: THREE.Object3D) => {
    hop(0.46, 0.08, 0.46, xanhGhe, 0, 0.4, 0, cha);
    hop(0.42, 0.5, 0.06, xanhGhe, 0, 0.72, -0.24, cha);
    hop(0.05, 0.36, 0.05, sat, 0, 0.2, 0, cha);
    for (let i = 0; i < 5; i++) {
      const c = hop(0.3, 0.03, 0.04, den, 0, 0.04, 0, cha);
      c.geometry.translate(0.15, 0, 0);
      c.rotation.y = (i * Math.PI * 2) / 5;
    }
  };
  const doTrenKe = (dai: number, tang: number, caoTang: number, de: number, sau: number) => {
    for (let i = 0; i < Math.round(dai); i++) {
      for (let t = 0; t < tang; t++) {
        const hh = bam(`${d.id}-${i}-${t}`);
        for (let j = 0; j < hh % 3; j++) {
          const laRo = (hh >> (j + 2)) % 3 === 0;
          const k = hop(laRo ? 0.4 : 0.42, laRo ? 0.17 : 0.28, Math.min(sau - 0.1, laRo ? 0.36 : 0.4), laRo ? ro : giay, -dai / 2 + i + 0.5 + (j ? 0.24 : -0.24), 0, 0);
          k.position.y = de + t * caoTang + 0.01 + (laRo ? 0.085 : 0.14);
        }
      }
    }
  };
  let nguoi: Nguoi | undefined;
  let ngoi = false;
  let can = !m?.khongCan;
  switch (d.loai) {
    case "ban": {
      hop(L, 0.04, 0.7, go, 0, 0.75, 0);
      for (const s of [-1, 1]) hop(0.02, 0.73, 0.66, go, (s * L) / 2 - s * 0.01, 0.365, 0);
      hop(L - 0.04, 0.4, 0.02, go, 0, 0.5, -0.33);
      hop(0.22, 0.02, 0.16, den, 0, 0.78, -0.17);
      hop(0.04, 0.18, 0.03, den, 0, 0.86, -0.18);
      hop(0.56, 0.34, 0.03, den, 0, 1.07, -0.16);
      const mh = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.3), new THREE.MeshBasicMaterial({ color: "#dbeafe" }));
      mh.position.set(0, 1.07, -0.143);
      g.add(mh);
      hop(0.44, 0.02, 0.16, den, 0, 0.78, 0.13);
      hop(0.05, 0.025, 0.08, den, 0.33, 0.78, 0.14);
      break;
    }
    case "banDai":
    case "banInox":
    case "banInoxRo": {
      const inox = d.loai !== "banDai";
      hop(L, inox ? 0.03 : 0.04, 0.8, inox ? sat : go, 0, inox ? 0.8 : 0.76, 0);
      if (inox) hop(L, 0.02, 0.8, sat, 0, 0.2, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) hop(0.045, 0.78, 0.045, sat, sx * (L / 2 - 0.05), 0.39, sz * 0.35);
      if (d.loai === "banInoxRo") for (let i = 0; i < Math.max(1, Math.floor(L / 0.5)); i++) hop(0.4, 0.17, 0.36, ro, -L / 2 + 0.3 + i * 0.5, 0.9, 0);
      break;
    }
    case "ghe":
      gheXoay(g);
      break;
    case "gheDau":
      tru(0.16, 0.19, 0.42, vatLieu("#dc2626", 0.5), 0, 0.21, 0);
      break;
    case "namNgoi":
    case "nuNgoi":
    case "namDung":
    case "nuDung": {
      const nu = d.loai.startsWith("nu");
      ngoi = d.loai.endsWith("Ngoi");
      const aoNam = ["#ffffff", "#bfdbfe", "#e5e7eb", "#1e3a8a"], aoNu = ["#f9a8d4", "#fde68a", "#c4b5fd", "#ffffff"];
      nguoi = taoNguoi(
        nu
          ? { nu: true, toc: "#1a1410", ao: aoNu[h % 4], quan: h % 2 ? "#334155" : "#1f2937", kinh: false, khom: 0.03, da: "#e8bd98" }
          : { toc: "#232323", ao: aoNam[h % 4], quan: "#1f2937", kinh: h % 3 === 0, khom: 0.04, da: "#d9a77f" }
      );
      g.add(nguoi.root);
      if (ngoi) gheXoay(g);
      break;
    }
    case "cua": {
      const nhom = vatLieu("#c9ced1", 0.35, 0.6);
      for (const s of [-1, 1]) hop(0.06, 2.1, 0.12, nhom, (s * L) / 2, 1.05, 0);
      hop(L + 0.06, 0.06, 0.12, nhom, 0, 2.1, 0);
      // Cánh cửa mở hé 70° (bản lề bên trái) để đi qua được
      const canh = new THREE.Group();
      canh.position.set(-L / 2 + 0.03, 0, 0);
      canh.rotation.y = -1.2;
      g.add(canh);
      hop(L - 0.06, 2.04, 0.04, vatLieu("#b08454", 0.6), (L - 0.06) / 2, 1.02, 0, canh);
      hop(0.12, 0.03, 0.05, sat, L - 0.2, 1.0, 0.04, canh);
      break;
    }
    case "vach": {
      hop(L, 2.6, 0.1, vatLieu("#f3f4f1", 0.92), 0, 1.3, 0);
      hop(L, 0.12, 0.11, vatLieu("#7d8a85", 0.8), 0, 0.06, 0);
      break;
    }
    case "vachKinh": {
      const nhom = vatLieu("#c9ced1", 0.35, 0.6);
      hop(L, 0.1, 0.08, nhom, 0, 0.05, 0);
      hop(L, 0.05, 0.08, nhom, 0, 2.4, 0);
      const so = Math.max(1, Math.round(L / 1.2));
      for (let i = 0; i <= so; i++) hop(0.05, 2.4, 0.08, nhom, -L / 2 + (i * L) / so, 1.2, 0);
      const kinh = new THREE.Mesh(
        new THREE.BoxGeometry(L, 2.3, 0.02),
        new THREE.MeshStandardMaterial({ color: "#bfe3ef", transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0.2 })
      );
      kinh.position.set(0, 1.2, 0);
      g.add(kinh);
      break;
    }
    case "ke": {
      const sau = 0.6, tang = 4, caoTang = 0.46, de = 0.1, cao = de + tang * caoTang + 0.05;
      const n = Math.max(1, Math.round(L));
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) hop(0.04, cao, 0.04, kem, -n / 2 + i, cao / 2, (s * sau) / 2);
      for (let t = 0; t <= tang; t++) hop(n, 0.02, sau, t === tang ? kem : van, 0, de + t * caoTang, 0);
      doTrenKe(n, tang, caoTang, de, sau);
      break;
    }
    case "keXanh": {
      const sau = 1.0, tang = 4, caoTang = 0.55, de = 0.15, cao = de + tang * caoTang + 0.1;
      const xanh = vatLieu("#1d4ed8", 0.45, 0.3), cam = vatLieu("#ea580c", 0.5, 0.2), san = vatLieu("#d9bf93", 0.9);
      const n = Math.max(1, Math.round(L));
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) hop(0.07, cao, 0.07, xanh, -n / 2 + i, cao / 2, (s * sau) / 2);
      const mauCuon = ["#1f2125", "#e5e7eb", "#6b7280", "#1e3a5f", "#0f766e", "#7c4a2d"].map((c) => vatLieu(c, 0.6));
      for (let t = 1; t <= tang; t++) {
        const y = de + (t - 1) * caoTang;
        for (const s of [-1, 1]) hop(n, 0.08, 0.05, cam, 0, y - 0.04, (s * sau) / 2);
        hop(n - 0.02, 0.025, sau - 0.06, san, 0, y + 0.012, 0);
        const soCuon = (bam(`${d.id}-${t}`) % Math.max(2, n * 4)) + 1;
        for (let i = 0; i < soCuon; i++) {
          const c = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, sau * 0.9, 14), mauCuon[(h + i * 5 + t) % mauCuon.length]);
          c.rotation.x = Math.PI / 2;
          c.position.set(-n / 2 + 0.13 + i * 0.23, y + 0.135, 0);
          c.castShadow = true;
          g.add(c);
        }
      }
      break;
    }
    case "tu": {
      const tu = vatLieu("#d8bf96", 0.75);
      hop(L, 1.1, 0.5, tu, 0, 0.55, 0);
      hop(0.01, 1.0, 0.01, den, 0, 0.55, 0.255);
      for (const s of [-1, 1]) hop(0.02, 0.12, 0.02, sat, s * 0.06, 0.6, 0.26);
      break;
    }
    case "thung":
      for (let i = 0; i < 3; i++) hop(0.5, 0.36, 0.4, giay, ((h >> i) % 3) * 0.02 - 0.02, 0.18 + i * 0.36, 0).rotation.y = (((h >> (i + 3)) % 5) - 2) * 0.04;
      break;
    case "ro":
      for (let i = 0; i < 4; i++) hop(0.4, 0.17, 0.36, ro, 0, 0.085 + i * 0.17, 0);
      break;
    case "pallet": {
      const pl = vatLieu("#b9925e", 0.85);
      for (let i = 0; i < 5; i++) hop(1.2, 0.025, 0.12, pl, 0, 0.135, -0.44 + i * 0.22);
      for (const z of [-0.45, 0, 0.45]) hop(1.2, 0.1, 0.1, pl, 0, 0.06, z);
      const mauCuon = ["#1f2937", "#e5e7eb", "#4b5563", "#1e40af", "#0f766e"].map((c) => vatLieu(c, 0.85));
      for (let i = 0; i < 7; i++) {
        const lop = i < 4 ? 0 : 1;
        const j = lop ? i - 4 : i;
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.0, 16), mauCuon[(h + i) % mauCuon.length]);
        c.rotation.x = Math.PI / 2;
        c.position.set(-0.4 + j * 0.27 + lop * 0.135, 0.28 + lop * 0.23, 0);
        c.castShadow = true;
        g.add(c);
      }
      break;
    }
    case "cuon":
    case "cuonBa": {
      // Cuộn nằm ngang dọc theo chiều dài, lõi giấy 2 đầu; chồng 3 = 2 cuộn dưới + 1 cuộn trên khe giữa.
      const mauCuon = ["#1f2937", "#e5e7eb", "#4b5563", "#1e40af", "#0f766e", "#7c2d12", "#9f1239", "#d6d3d1"];
      const loi = vatLieu("#c8a97e", 0.9);
      const R = 0.11;
      const ds = d.loai === "cuon" ? [[0, R]] : [[-R - 0.005, R], [R + 0.005, R], [0, R + R * 1.74]];
      ds.forEach(([z, y], i) => {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 20), vatLieu(mauCuon[(h + i * 3) % mauCuon.length], 0.85));
        c.rotation.z = Math.PI / 2;
        c.position.set(0, y, z);
        c.castShadow = true;
        c.receiveShadow = true;
        g.add(c);
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, L + 0.02, 10), loi);
        l.rotation.z = Math.PI / 2;
        l.position.set(0, y, z);
        g.add(l);
      });
      break;
    }
    case "quat": {
      tru(0.22, 0.24, 0.04, den, 0, 0.02, 0);
      tru(0.025, 0.025, 1.25, den, 0, 0.64, 0);
      const dauQ = new THREE.Group();
      dauQ.position.set(0, 1.32, 0.05);
      g.add(dauQ);
      const canh = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 20), vatLieu("#334155", 0.5));
      canh.rotation.x = Math.PI / 2;
      dauQ.add(canh);
      const long = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 28), den);
      dauQ.add(long);
      hop(0.12, 0.12, 0.16, den, 0, 0, -0.1, dauQ);
      break;
    }
    case "cay": {
      tru(0.2, 0.15, 0.36, vatLieu("#e7e5e4", 0.6), 0, 0.18, 0);
      const la = vatLieu("#15803d", 0.8);
      for (const [x, y, z, r] of [[0, 0.72, 0, 0.26], [0.13, 0.95, 0.05, 0.2], [-0.12, 0.9, -0.05, 0.2], [0, 1.12, 0, 0.16]]) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), la);
        s.position.set(x, y, z);
        s.castShadow = true;
        g.add(s);
      }
      break;
    }
    case "binhCC":
      tru(0.08, 0.08, 0.5, vatLieu("#dc2626", 0.5), 0, 0.25, 0);
      tru(0.03, 0.03, 0.08, den, 0, 0.54, 0);
      break;
    case "bang": {
      for (const s of [-1, 1]) hop(0.04, 1.65, 0.04, sat, s * (L / 2 - 0.05), 0.825, 0);
      const cao = L * 0.375;
      hop(L, cao, 0.03, vatLieu("#e5e7eb", 0.6), 0, 1.65 - cao / 2, 0);
      const tex = texChu(d.chu || m?.chu || "Bảng");
      for (const s of [1, -1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.04, cao - 0.04), new THREE.MeshBasicMaterial({ map: tex }));
        p.position.set(0, 1.65 - cao / 2, s * 0.017);
        if (s < 0) p.rotation.y = Math.PI;
        g.add(p);
      }
      break;
    }
    case "phong":
      phongTuong(g, L, d.sau ?? m?.sau?.mac ?? 6, lo, cuaPhong(d));
      tayCua(g, L, d.sau ?? m?.sau?.mac ?? 6, cuaPhong(d), 2.2);
      break;
    case "phongLong":
      phongLong(g, L, d.sau ?? m?.sau?.mac ?? 5, lo, cuaPhong(d));
      tayCua(g, L, d.sau ?? m?.sau?.mac ?? 5, cuaPhong(d), 2.15);
      break;
    case "lineVang":
    case "lineVangDut": {
      // Vạch sơn vàng trên sàn (rộng 8 cm) dọc trục x cục bộ; nét đứt = đoạn 0,5 m, hở 0,3 m. Thêm 1 dải trong suốt rộng 0,4 m cho dễ bấm chọn.
      const vang = new THREE.MeshBasicMaterial({ color: "#eab308" });
      const doan = (x1: number, x2: number) => {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(0.02, x2 - x1), 0.08), vang);
        p.rotation.x = -Math.PI / 2;
        p.position.set((x1 + x2) / 2, 0.014, 0);
        g.add(p);
      };
      if (d.loai === "lineVang") doan(-L / 2, L / 2);
      else for (let x = -L / 2; x < L / 2 - 0.01; x += 0.8) doan(x, Math.min(L / 2, x + 0.5));
      const bat = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      bat.rotation.x = -Math.PI / 2;
      bat.position.y = 0.015;
      g.add(bat);
      break;
    }
    case "keThung": {
      // Kệ sắt xám 4 tầng, mỗi khoang 1 m, xếp kín thùng giấy (thùng thấp chồng 2, thùng cao 1), có nhãn trắng mặt trước; chừa vài chỗ trống.
      const sau = 0.6, tang = 4, caoTang = 0.52, de = 0.08, cao = de + tang * caoTang + 0.06;
      const xam = vatLieu("#59606b", 0.5, 0.45), ton = vatLieu("#c3c8ce", 0.45, 0.5), nhan = vatLieu("#f8fafc", 0.8);
      const giay2 = vatLieu("#b98d5f", 0.95), bang = vatLieu("#d8b98a", 0.7);
      const n = Math.max(1, Math.round(L));
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) hop(0.045, cao, 0.045, xam, -n / 2 + i, cao / 2, (s * sau) / 2);
      for (let t = 0; t <= tang; t++) {
        hop(n, 0.025, sau, ton, 0, de + t * caoTang, 0);
        for (const s of [-1, 1]) hop(n, 0.05, 0.03, xam, 0, de + t * caoTang - 0.02, (s * sau) / 2);
      }
      for (let i = 0; i < n; i++) {
        for (let t = 0; t < tang; t++) {
          for (let c = 0; c < 2; c++) {
            const hh = bam(`${d.id}-k-${i}-${t}-${c}`);
            if (hh % 9 === 0) continue;
            const thap = hh % 3 !== 0;
            const bh = thap ? 0.22 : 0.4, bw = 0.44 - ((hh >> 3) % 3) * 0.02;
            const x = -n / 2 + i + 0.25 + c * 0.5 + (((hh >> 5) % 3) - 1) * 0.01;
            const y0 = de + t * caoTang + 0.013;
            for (let k = 0; k < (thap ? ((hh >> 7) % 4 === 0 ? 1 : 2) : 1); k++) {
              const y = y0 + bh / 2 + k * (bh + 0.004);
              const mt = (hh >> (9 + k)) % 2 ? giay : giay2;
              const b = hop(bw, bh, sau - 0.08, mt, x, y, 0);
              b.rotation.y = (((hh >> (11 + k)) % 5) - 2) * 0.012;
              hop(0.07, 0.003, sau - 0.079, bang, x, y + bh / 2 + 0.002, 0);
              hop(0.13, Math.min(0.08, bh * 0.4), 0.004, nhan, x - 0.08, y, (sau - 0.08) / 2 + 0.003);
            }
          }
        }
      }
      break;
    }
    case "banGiay": {
      // Bàn gỗ (sâu 0,9 m) bày 2 hàng giày mẫu từng đôi, ngăn dưới để vài hộp giày.
      const sauB = 0.9, caoB = 0.78;
      hop(L, 0.04, sauB, go, 0, caoB, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) hop(0.05, caoB - 0.02, 0.05, go, sx * (L / 2 - 0.05), (caoB - 0.02) / 2, sz * (sauB / 2 - 0.05));
      hop(L - 0.1, 0.025, sauB - 0.1, go, 0, 0.18, 0);
      const mauGiay = ["#111827", "#f3f4f6", "#6b7280", "#1e3a8a", "#9f1239", "#d6d3d1", "#0f766e"].map((c) => vatLieu(c, 0.6));
      const de = vatLieu("#fafaf9", 0.5);
      const doi = Math.max(1, Math.floor((L - 0.1) / 0.34));
      for (const hz of [-0.2, 0.2]) {
        for (let i = 0; i < doi; i++) {
          const hh = bam(`${d.id}-g-${hz}-${i}`);
          if (hh % 7 === 0) continue; // chừa vài chỗ trống cho thật
          const mg = mauGiay[hh % mauGiay.length];
          const x0 = -L / 2 + 0.05 + (i + 0.5) * ((L - 0.1) / doi);
          for (const sx of [-0.055, 0.055]) {
            const ch = new THREE.Group();
            ch.position.set(x0 + sx, caoB + 0.02, hz);
            ch.rotation.y = (((hh >> 3) % 5) - 2) * 0.06;
            g.add(ch);
            hop(0.1, 0.03, 0.28, de, 0, 0.015, 0, ch);
            hop(0.09, 0.07, 0.17, mg, 0, 0.065, 0.04, ch);
            hop(0.085, 0.11, 0.1, mg, 0, 0.085, -0.08, ch);
          }
        }
      }
      for (let i = 0; i < Math.max(1, Math.floor(L / 0.45)); i++) if (bam(`${d.id}-h-${i}`) % 3) hop(0.36, 0.13, 0.24, giay, -L / 2 + 0.28 + i * 0.45, 0.26, 0);
      break;
    }
    case "thungPallet": {
      // Pallet gỗ + 3 lớp × 2 × 2 thùng giấy (lớp trên thiếu vài thùng), băng keo trên nắp.
      const pl = vatLieu("#b9925e", 0.85), bang = vatLieu("#d8b98a", 0.7);
      for (let i = 0; i < 5; i++) hop(1.2, 0.025, 0.12, pl, 0, 0.135, -0.44 + i * 0.22);
      for (const z of [-0.45, 0, 0.45]) hop(1.2, 0.1, 0.1, pl, 0, 0.06, z);
      for (let lop = 0; lop < 3; lop++) {
        for (let i = 0; i < 4; i++) {
          const hh = bam(`${d.id}-${lop}-${i}`);
          if (lop === 2 && hh % 3 === 0) continue;
          const x = (i % 2 ? 0.29 : -0.29) + ((hh % 3) - 1) * 0.01, z = (i < 2 ? -0.24 : 0.24) + (((hh >> 2) % 3) - 1) * 0.01;
          const y = 0.15 + lop * 0.42 + 0.21;
          const k = hop(0.56, 0.42, 0.46, giay, x, y, z);
          k.rotation.y = (((hh >> 4) % 5) - 2) * 0.02;
          hop(0.08, 0.004, 0.465, bang, x, y + 0.212, z);
        }
      }
      break;
    }
    case "cuaKinh": {
      // Cửa kính khung nhôm, cánh mở hé vào phòng (+z); gắn tường thì tường khoét lỗ, nhìn xuyên vào trong.
      const nhom = vatLieu("#c9ced1", 0.35, 0.6);
      for (const s of [-1, 1]) hop(0.06, 2.22, 0.1, nhom, (s * L) / 2, 1.11, 0);
      hop(L + 0.06, 0.06, 0.1, nhom, 0, 2.22, 0);
      const canh = new THREE.Group();
      canh.position.set(-L / 2 + 0.03, 0, 0);
      canh.rotation.y = -0.9;
      g.add(canh);
      const kinh = new THREE.Mesh(
        new THREE.BoxGeometry(L - 0.06, 2.12, 0.02),
        new THREE.MeshStandardMaterial({ color: "#bfe3ef", roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false })
      );
      kinh.position.set((L - 0.06) / 2, 1.08, 0);
      canh.add(kinh);
      hop(0.035, 2.12, 0.04, nhom, 0.017, 1.08, 0, canh);
      hop(0.035, 2.12, 0.04, nhom, L - 0.077, 1.08, 0, canh);
      hop(0.03, 0.5, 0.03, sat, L - 0.22, 1.05, 0.04, canh);
      break;
    }
    case "bienTen": {
      // Gắn trên đỉnh tường (như bảng "KHO VẬT TƯ MẪU"), chữ cả 2 mặt.
      const cao = (L * 300) / 1600, y = DINH_TUONG + cao / 2 + 0.05;
      hop(L + 0.2, cao + 0.2, 0.08, vatLieu("#1f2937", 0.6), 0, y, 0);
      const tex = texBienTen(d.chu ?? m?.chu ?? "");
      for (const s of [1, -1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(L, cao), new THREE.MeshBasicMaterial({ map: tex }));
        p.position.set(0, y, s * 0.045);
        if (s < 0) p.rotation.y = Math.PI;
        g.add(p);
      }
      break;
    }
    case "tenKhuVuc": {
      // Biển treo dưới trần, 2 dây treo, chữ cả 2 mặt.
      const cao = Math.max(0.3, L * 0.22), y = 2.75, tiLe = cao / L;
      for (const s of [-1, 1]) hop(0.012, DINH_TUONG - (y + cao / 2), 0.012, sat, s * (L / 2 - 0.12), (DINH_TUONG + y + cao / 2) / 2, 0);
      hop(L + 0.04, cao + 0.04, 0.03, den, 0, y, 0);
      const tex = texTenKV(d.chu ?? m?.chu ?? "", tiLe);
      for (const s of [1, -1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(L, cao), new THREE.MeshBasicMaterial({ map: tex }));
        p.position.set(0, y, s * 0.017);
        if (s < 0) p.rotation.y = Math.PI;
        g.add(p);
      }
      break;
    }
    case "cuaSo": {
      // Cửa sổ kính khung nhôm, bậu cửa; mép dưới 1 m, mép trên 2,2 m; mặt quay về +z (vào phòng).
      const nhom = vatLieu("#c9ced1", 0.35, 0.6);
      const y1 = 1.0, y2 = 2.2, cao = y2 - y1, ym = (y1 + y2) / 2;
      const kinh = new THREE.Mesh(
        new THREE.PlaneGeometry(L - 0.06, cao - 0.06),
        new THREE.MeshStandardMaterial({ color: "#a5d8f0", roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.28, depthWrite: false })
      );
      kinh.position.set(0, ym, 0.012);
      g.add(kinh);
      for (const y of [y1, y2]) hop(L + 0.06, 0.05, 0.06, nhom, 0, y, 0.02);
      for (const s of [-1, 1]) hop(0.05, cao, 0.06, nhom, (s * L) / 2, ym, 0.02);
      const n = Math.max(1, Math.round(L / 0.8));
      for (let i = 1; i < n; i++) hop(0.035, cao, 0.04, nhom, -L / 2 + (L * i) / n, ym, 0.03);
      hop(L + 0.14, 0.04, 0.16, vatLieu("#e5e7eb", 0.6), 0, y1 - 0.03, 0.07);
      break;
    }
    case "bangSoDo": {
      // Treo tường: mép dưới cao 1,4 m, mặt quay về +z; rộng theo "Dài", cao theo số dòng.
      const { tex, tiLe } = texBangSoDo(d.chu || "");
      const cao = Math.min(2.3, L * tiLe);
      hop(L + 0.06, cao + 0.06, 0.03, den, 0, 1.4 + cao / 2, 0);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(L, cao), new THREE.MeshBasicMaterial({ map: tex }));
      p.position.set(0, 1.4 + cao / 2, 0.017);
      g.add(p);
      break;
    }
    default:
      hop(0.4, 0.4, 0.4, vatLieu("#9ca3af"), 0, 0.2, 0);
      can = true;
  }
  if (KE_CO_CHU.includes(d.loai) && d.chu?.trim() && !tuy.khongBien) {
    g.updateMatrixWorld(true);
    const dinh = new THREE.Box3().setFromObject(g).max.y;
    const w = Math.min(Math.max(1, Math.round(L)) - 0.05, 2.6), hh = (w * 220) / 1024;
    const bien = bienKe(d.chu.trim(), w, hh);
    bien.position.y = dinh + 0.06 + hh / 2;
    g.add(bien);
  }
  return { g, nguoi, ngoi, can };
}
