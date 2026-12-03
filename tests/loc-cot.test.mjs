#!/usr/bin/env node
// Test lọc cột kiểu Excel của danh sách yêu cầu xuất (03.12.2026). Không cần staging:
//   node tests/kho/loc-cot.test.mjs
import assert from "node:assert/strict";
import { LOC_TRONG, TRONG, apDungLoc, datLocCot, docLoc, giaTriCot, locDong, soCotDangLoc } from "../src/modules/kho/khoLocCot.ts";

let n = 0;
const t = (ten, f) => {
  f();
  n++;
  console.log("ĐẠT", ten);
};

const rows = [
  { id: 1, tt: "Chờ duyệt", project: "P565, P568", nguoi: "Huy", soMa: 12, sap: "" },
  { id: 2, tt: "Trả lại", project: "P648", nguoi: "Hạnh", soMa: 3, sap: "XK2" },
  { id: 3, tt: "Đã duyệt", project: "P565", nguoi: "Huy", soMa: 30, sap: "XK1" },
  { id: 4, tt: "Chờ duyệt", project: "", nguoi: "Ánh", soMa: 7, sap: "" },
];
const cots = [
  { key: "tt", ten: "Trạng thái", giaTri: (r) => [r.tt] },
  { key: "project", ten: "Project", giaTri: (r) => r.project.split(",") },
  { key: "nguoi", ten: "Người tạo", giaTri: (r) => [r.nguoi] },
  { key: "soMa", ten: "Mã", giaTri: (r) => [String(r.soMa)], sapXep: (r) => r.soMa },
  { key: "sap", ten: "Số XK SAP", giaTri: (r) => [r.sap] },
];
const ids = (a) => a.map((r) => r.id);

t("không lọc → đủ dòng, giữ thứ tự", () => assert.deepEqual(ids(apDungLoc(rows, cots, LOC_TRONG)), [1, 2, 3, 4]));
t("lọc 2 giá trị 1 cột", () => assert.deepEqual(ids(apDungLoc(rows, cots, { chon: { tt: ["Chờ duyệt", "Trả lại"] }, sapXep: null })), [1, 2, 4]));
t("nhiều giá trị / dòng: P568 khớp dòng 1", () => assert.deepEqual(ids(apDungLoc(rows, cots, { chon: { project: ["P568"] }, sapXep: null })), [1]));
t("2 cột cộng dồn (AND)", () => assert.deepEqual(ids(apDungLoc(rows, cots, { chon: { tt: ["Chờ duyệt"], nguoi: ["Huy"] }, sapXep: null })), [1]));
t("giá trị trống lọc được qua (Trống)", () => assert.deepEqual(ids(apDungLoc(rows, cots, { chon: { sap: [TRONG] }, sapXep: null })), [1, 4]));
t("danh sách giá trị: A→Z, đếm dòng, (Trống) cuối", () =>
  assert.deepEqual(giaTriCot(rows, cots, LOC_TRONG, "project"), [
    { v: "P565", n: 2 },
    { v: "P568", n: 1 },
    { v: "P648", n: 1 },
    { v: TRONG, n: 1 },
  ]));
t("danh sách giá trị theo lọc cột KHÁC (như Excel), giữ giá trị đang tick", () => {
  const loc = { chon: { tt: ["Trả lại"], nguoi: ["Ánh"] }, sapXep: null };
  assert.deepEqual(giaTriCot(rows, cots, loc, "nguoi"), [
    { v: "Ánh", n: 0 },
    { v: "Hạnh", n: 1 },
  ]);
});
t("locDong bỏ qua cột đang xét", () => assert.deepEqual(ids(locDong(rows, cots, { chon: { tt: ["Trả lại"] }, sapXep: null }, "tt")), [1, 2, 3, 4]));
t("sắp xếp số A→Z / Z→A", () => {
  assert.deepEqual(ids(apDungLoc(rows, cots, { chon: {}, sapXep: { key: "soMa", tang: true } })), [2, 4, 1, 3]);
  assert.deepEqual(ids(apDungLoc(rows, cots, { chon: {}, sapXep: { key: "soMa", tang: false } })), [3, 1, 4, 2]);
});
t("sắp xếp chữ tiếng Việt, trống luôn cuối", () => {
  assert.deepEqual(ids(apDungLoc(rows, cots, { chon: {}, sapXep: { key: "nguoi", tang: true } })), [4, 2, 1, 3]);
  assert.deepEqual(ids(apDungLoc(rows, cots, { chon: {}, sapXep: { key: "sap", tang: false } })), [2, 3, 1, 4]);
});
t("tick đủ = bỏ lọc cột; không tick gì = bỏ lọc", () => {
  const tat = ["Chờ duyệt", "Trả lại", "Đã duyệt"];
  assert.deepEqual(datLocCot({ chon: { tt: ["Trả lại"] }, sapXep: null }, "tt", tat, tat).chon, {});
  assert.deepEqual(datLocCot(LOC_TRONG, "tt", [], tat).chon, {});
  assert.deepEqual(datLocCot(LOC_TRONG, "tt", ["Trả lại"], tat).chon, { tt: ["Trả lại"] });
  assert.equal(soCotDangLoc({ chon: { tt: ["a"], nguoi: ["b"] }, sapXep: null }), 2);
});
t("đọc bộ lọc nhớ: hỏng / rỗng → trống, giữ đúng dữ liệu hợp lệ", () => {
  assert.deepEqual(docLoc(null), LOC_TRONG);
  assert.deepEqual(docLoc("{không phải json"), LOC_TRONG);
  assert.deepEqual(docLoc('{"chon":{"tt":["Trả lại"],"x":"lạ","y":[]},"sapXep":{"key":"soMa","tang":0}}'), { chon: { tt: ["Trả lại"] }, sapXep: { key: "soMa", tang: false } });
});

console.log(`\n${n}/${n} ĐẠT`);
