#!/usr/bin/env node
// Test hàm chia số đã xuất (Theo dõi xuất → Excel chi tiết / tổng theo mã, 01.12.2026). Không cần staging:
//   node tests/kho/chia-xuat.test.mjs
import assert from "node:assert/strict";
import { chiaDaXuat, dongChiTietPhieu, tongTheoMa } from "../src/modules/kho/khoTheoDoiXuatChia.ts";

let n = 0;
const t = (ten, f) => {
  f();
  n++;
  console.log("ĐẠT", ten);
};

t("rót theo thứ tự dòng (2/2/3, xuất 5 → 2/2/1)", () => assert.deepEqual(chiaDaXuat([{ ma: "X", sl: 2 }, { ma: "X", sl: 2 }, { ma: "X", sl: 3 }], { X: 5 }), [2, 2, 1]));
t("xuất dư cộng vào dòng cuối của mã", () => assert.deepEqual(chiaDaXuat([{ ma: "X", sl: 2 }, { ma: "Y", sl: 1 }, { ma: "X", sl: 3 }], { X: 9, Y: 1 }), [2, 1, 7]));
t("chưa xuất → 0", () => assert.deepEqual(chiaDaXuat([{ ma: "X", sl: 2 }, { ma: "Y", sl: 1 }], {}), [0, 0]));
t("số lẻ 3 chữ số", () => assert.deepEqual(chiaDaXuat([{ ma: "X", sl: 0.1 }, { ma: "X", sl: 0.2 }], { X: 0.25 }), [0.1, 0.15]));

const p = {
  id: "p1", maPhieu: "YCX-1", soXkSap: "", trangThai: "DANG_XUAT", workCenter: "MAUVP2",
  dong: [
    { ma: "P12ST1BG52", ten: "Vải A", dvt: "PAA", dinhMuc: 6, daXuat: 5 },
    { ma: "P12SS3F559", ten: "Da B", dvt: "M", dinhMuc: 8, daXuat: 2 },
    { ma: "P12XN20005", ten: "Chỉ C", dvt: "ROL", dinhMuc: 1, daXuat: 0 },
  ],
};
const ct0 = { dvt: "", grid: "", text: "SO1", sn: "", mua: "", mauSo: "", project: "", color: "", nguoiDeNghi: "", baseDate: "", plant: "8101", gl: "62182001", costCenter: "80110100", workCenter: "MAUVP2", pvsx: "PVSX" };
const ct = [
  { ...ct0, ma: "P12SS3F559", maGoc: "", sl: 8, dvt: "M" },
  { ...ct0, ma: "P12ST1BG52", maGoc: "", sl: 3, dvt: "PAA", grid: "6" },
  { ...ct0, ma: "P12ST1BG52", maGoc: "P12ST1OLD1", sl: 3, dvt: "PAA", grid: "7" },
];
const ds = dongChiTietPhieu(p, ct, "Đang xuất");
t("chi tiết: thêm dòng cho mã không có dòng file", () => assert.equal(ds.length, 4));
t("chi tiết: 8 − 2 = 6 như mẫu", () => assert.deepEqual([ds[0].requirement, ds[0].removed, ds[0].difference], [8, 2, 6]));
t("chi tiết: mã nhiều dòng 3/3 xuất 5 → 3/2", () => assert.deepEqual([ds[1].removed, ds[2].removed, ds[2].difference], [3, 2, 1]));
t("chi tiết: mã thay thế — Material = mã gốc, MÃ THAY THẾ = mã xuất", () => assert.deepEqual([ds[2].material, ds[2].maThayThe], ["P12ST1OLD1", "P12ST1BG52"]));
t("chi tiết: tổng Removed = Đã xuất của phiếu", () => assert.equal(ds.reduce((s, d) => s + d.removed, 0), 7));
const tg = tongTheoMa([...ds, ...dongChiTietPhieu({ ...p, id: "p2", maPhieu: "YCX-2" }, ct, "Đang xuất")]);
const bg = tg.find((g) => g.ma === "P12ST1BG52");
t("tổng theo mã: 1 dòng / mã, cộng 2 phiếu", () => assert.deepEqual([tg.length, bg.requirement, bg.removed, bg.difference, bg.soPhieu], [3, 12, 10, 2, 2]));
const khac = tongTheoMa([...ds, ...dongChiTietPhieu({ ...p, id: "p3", maPhieu: "YCX-3" }, ct.map((c) => ({ ...c, costCenter: "80120100" })), "Đang xuất")]);
t("tổng theo mã: khác Cost Center thì tách dòng", () => assert.equal(khac.filter((g) => g.ma === "P12ST1BG52").length, 2));
console.log(`\n${n}/${n} đạt`);
