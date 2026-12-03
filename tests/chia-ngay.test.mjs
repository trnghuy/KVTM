#!/usr/bin/env node
// Test chia số yêu cầu theo ngày nhập (03.12.2026). Không cần staging:
//   node tests/kho/chia-ngay.test.mjs
import assert from "node:assert/strict";
import { chiaCoXuat, chiaTheoNgay, chonChiaNgay, kiemChiaNgay } from "../src/modules/kho/khoChiaNgay.ts";

let n = 0;
const t = (ten, f) => {
  f();
  n++;
  console.log("ĐẠT", ten);
};

const ton = [
  { ngay: "2026-11-13", ton: 50 },
  { ngay: "2026-11-11", ton: 30 },
];
t("1 ngày đủ → 1 dòng ngày cũ nhất", () => assert.deepEqual(chiaTheoNgay(20, ton), [{ ngay: "2026-11-11", sl: 20 }]));
t("ngày cũ không đủ → tách 2 dòng, cũ trước", () => assert.deepEqual(chiaTheoNgay(45, ton), [{ ngay: "2026-11-11", sl: 30 }, { ngay: "2026-11-13", sl: 15 }]));
t("tồn không đủ → dòng thiếu cuối", () => assert.deepEqual(chiaTheoNgay(100, ton), [{ ngay: "2026-11-11", sl: 30 }, { ngay: "2026-11-13", sl: 50 }, { ngay: "", sl: 20 }]));
t("mã chưa có tem → chỉ dòng thiếu", () => assert.deepEqual(chiaTheoNgay(5, []), [{ ngay: "", sl: 5 }]));
t("ngày trùng cộng lại, tồn 0 / ngày lạ bỏ qua", () =>
  assert.deepEqual(chiaTheoNgay(7, [{ ngay: "2026-11-11", ton: 2 }, { ngay: "2026-11-11", ton: 3 }, { ngay: "2026-11-10", ton: 0 }, { ngay: "lạ", ton: 9 }, { ngay: "2026-11-12", ton: 5 }]), [
    { ngay: "2026-11-11", sl: 5 },
    { ngay: "2026-11-12", sl: 2 },
  ]));
t("số lẻ 3 chữ số", () => assert.deepEqual(chiaTheoNgay(0.3, [{ ngay: "2026-11-11", ton: 0.1 }, { ngay: "2026-11-12", ton: 0.15 }]), [{ ngay: "2026-11-11", sl: 0.1 }, { ngay: "2026-11-12", sl: 0.15 }, { ngay: "", sl: 0.05 }]));
t("yêu cầu 0 → không dòng nào", () => assert.deepEqual(chiaTheoNgay(0, ton), []));

t("kiểm sửa tay: đúng tổng → sắp theo ngày, thiếu cuối", () =>
  assert.deepEqual(kiemChiaNgay(10, [{ ngay: "", sl: 2 }, { ngay: "2026-11-13", sl: 5 }, { ngay: "2026-11-11", sl: 3 }]), {
    ds: [{ ngay: "2026-11-11", sl: 3 }, { ngay: "2026-11-13", sl: 5 }, { ngay: "", sl: 2 }],
  }));
t("kiểm sửa tay: lệch tổng / trùng ngày / số 0 / ngày sai → lỗi", () => {
  assert.ok("loi" in kiemChiaNgay(10, [{ ngay: "2026-11-11", sl: 3 }]));
  assert.ok("loi" in kiemChiaNgay(6, [{ ngay: "2026-11-11", sl: 3 }, { ngay: "2026-11-11", sl: 3 }]));
  assert.ok("loi" in kiemChiaNgay(3, [{ ngay: "2026-11-11", sl: 3 }, { ngay: "2026-11-12", sl: 0 }]));
  assert.ok("loi" in kiemChiaNgay(3, [{ ngay: "11/11/2026", sl: 3 }]));
  assert.ok("loi" in kiemChiaNgay(3, []));
});
t("dùng cách chia đã lưu khi còn khớp; lệch số yêu cầu → chia lại", () => {
  const luu = [{ ngay: "2026-11-13", sl: 20 }];
  assert.deepEqual(chonChiaNgay(20, luu, ton), { ds: luu, daLuu: true });
  assert.deepEqual(chonChiaNgay(25, luu, ton), { ds: [{ ngay: "2026-11-11", sl: 25 }], daLuu: false });
  assert.deepEqual(chonChiaNgay(20, undefined, ton), { ds: [{ ngay: "2026-11-11", sl: 20 }], daLuu: false });
});
t("có xuất: đúng ngày đã chia → gắn daXuat", () =>
  assert.deepEqual(chiaCoXuat(20, [{ ngay: "2026-11-11", sl: 20 }], ton, [{ ngay: "2026-11-11", sl: 5 }]).ds, [{ ngay: "2026-11-11", sl: 20, daXuat: 5 }]));
t("xuất từ ngày ngoài cách chia → lấy bớt dòng thiếu", () =>
  assert.deepEqual(chiaCoXuat(4, [{ ngay: "", sl: 4 }], [], [{ ngay: "2026-11-20", sl: 4 }]).ds, [{ ngay: "2026-11-20", sl: 4, daXuat: 4 }]));
t("xuất ngày lạ mà không có dòng thiếu → thêm dòng sl 0", () =>
  assert.deepEqual(chiaCoXuat(10, [{ ngay: "2026-11-11", sl: 10 }], ton, [{ ngay: "2026-11-11", sl: 6 }, { ngay: "2026-11-13", sl: 4 }]).ds, [
    { ngay: "2026-11-11", sl: 10, daXuat: 6 },
    { ngay: "2026-11-13", sl: 0, daXuat: 4 },
  ]));
t("sửa số sau khi xuất → giữ ngày đã xuất, chia phần còn lại", () => {
  const luu = [{ ngay: "2026-11-11", sl: 60 }, { ngay: "2026-11-12", sl: 40 }];
  const r = chiaCoXuat(120, luu, [{ ngay: "2026-11-12", ton: 200 }], [{ ngay: "2026-11-11", sl: 60 }, { ngay: "2026-11-12", sl: 40 }]);
  assert.equal(r.daLuu, false);
  assert.deepEqual(r.ds, [{ ngay: "2026-11-11", sl: 60, daXuat: 60 }, { ngay: "2026-11-12", sl: 60, daXuat: 40 }]);
});
t("chưa xuất → như chonChiaNgay, daXuat 0", () =>
  assert.deepEqual(chiaCoXuat(100, undefined, ton, []).ds, [
    { ngay: "2026-11-11", sl: 30, daXuat: 0 },
    { ngay: "2026-11-13", sl: 50, daXuat: 0 },
    { ngay: "", sl: 20, daXuat: 0 },
  ]));

console.log(`\n${n}/${n} ĐẠT`);
