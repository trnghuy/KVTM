#!/usr/bin/env node
// Test tách yêu cầu xuất theo Project (02.12.2026). Không cần staging:
//   node tests/kho/tach-project.test.mjs [đường dẫn file Template_ZMB21 — có thì thử thêm với file thật]
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dienProject, projectTheoSo, soGoc, tachNhom } from "../src/modules/kho/khoYcTach.ts";

let n = 0;
const t = (ten, f) => {
  f();
  n++;
  console.log("ĐẠT", ten);
};
const d = (key, text, project = "", color = "") => ({ key, text, project, color });

t("SO gốc bỏ chữ màu ở cuối", () => {
  assert.equal(soGoc("S036138617BBK"), "S036138617");
  assert.equal(soGoc("s036138617 choc"), "S036138617");
  assert.equal(soGoc("SKCW2752144507WBF"), "SKCW2752144507");
  assert.equal(soGoc("SKDS28BOBS33001"), "SKDS28BOBS33001");
  assert.equal(soGoc("ABCDE"), "ABCDE");
  assert.equal(soGoc("12AB"), "12AB");
  assert.equal(soGoc("S036138617-BBK"), "S036138617");
});

t("(a) cột Project của file thắng tra cứu; (b) tra được; (c) SO gốc", () => {
  const ds = [d("1", "SO1AAA", "P-FILE"), d("2", "SO2", ""), d("3", "S0361386BBK"), d("4", "S0361386TPE")];
  const tra = { SO1AAA: { project: "P-TRA", color: "" }, SO2: { project: "P-2", color: "NVY" } };
  const pr = projectTheoSo(ds, tra);
  assert.equal(pr.get("SO1AAA"), "P-FILE");
  assert.equal(pr.get("SO2"), "P-2");
  const g = tachNhom(ds, tra);
  assert.deepEqual(g.map((x) => [x.ten, x.coProject, x.keys]), [["P-FILE", true, ["1"]], ["P-2", true, ["2"]], ["S0361386", false, ["3", "4"]]]);
  assert.deepEqual(g[2].mau, ["BBK", "TPE"]);
});

t("mọi dòng của 1 SO cùng 1 nhóm dù dòng sau ghi Project khác", () => {
  const g = tachNhom([d("1", "X1", "PA"), d("2", "X1", "PB"), d("3", "X2", "PB")]);
  assert.deepEqual(g.map((x) => x.keys), [["1", "2"], ["3"]]);
});

t("Project không phân biệt hoa thường, nhiều màu 1 nhóm", () => {
  const g = tachNhom([d("1", "A1", "p1", "BBK"), d("2", "A2", "P1", "TPE")]);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].mau, ["BBK", "TPE"]);
});

t("dòng không SO: theo Project của dòng, không có thì 1 nhóm chung", () => {
  const g = tachNhom([d("1", "", "PX"), d("2", ""), d("3", "")]);
  assert.deepEqual(g.map((x) => [x.khoa, x.keys]), [["P:PX", ["1"]], ["K:", ["2", "3"]]]);
});

t("điền Project / Color tra được vào dòng trống, không đè dòng đã có", () => {
  const ds = [d("1", "SO2"), d("2", "SO2", "", "RED"), d("3", "SO9", "GIU")];
  const out = dienProject(ds, { SO2: { project: "P-2", color: "NVY" }, SO9: { project: "KHAC", color: "" } });
  assert.deepEqual(out.map((x) => [x.project, x.color]), [["P-2", "NVY"], ["P-2", "RED"], ["GIU", ""]]);
  assert.equal(out[2], ds[2]);
});

t("không đè Project khác của dòng cùng SO (file ghi 2 Project cho 1 SO)", () => {
  const ds = [d("1", "SO5", "PA"), d("2", "SO5", "PB"), d("3", "SO5", "")];
  const out = dienProject(ds, { SO5: { project: "PT", color: "RED" } });
  assert.deepEqual(out.map((x) => [x.project, x.color]), [["PA", ""], ["PB", ""], ["PA", ""]]);
});

// File thật của người dùng (tab "nhu cầu (2)", 29 SO) — 5 SO SKDSS28214600xx tra được P656-13FK-A-SIL → 16 yêu cầu.
const f = process.env.FILE_NHU_CAU || "";
if (existsSync(f)) {
  const X = createRequire(new URL("../package.json", import.meta.url))("xlsx");
  const aoa = X.utils.sheet_to_json(X.readFile(f).Sheets["nhu cầu (2)"], { header: 1, raw: true, defval: "" });
  const ds = aoa.filter((r) => r[0] === "I").map((r, i) => d(`r${i}`, String(r[11])));
  const tra = Object.fromEntries([30, 31, 32, 33, 34].map((x) => [`SKDSS28214600${x}`, { project: "P656-13FK-A-SIL", color: "" }]));
  t("file thật: 150 dòng / 29 SO → 16 yêu cầu, mỗi SO đúng 1 yêu cầu", () => {
    assert.equal(ds.length, 150);
    const g = tachNhom(ds, tra);
    assert.equal(g.length, 16);
    assert.equal(g.reduce((s, x) => s + x.keys.length, 0), 150);
    const so = g.flatMap((x) => x.so);
    assert.equal(so.length, 29);
    assert.equal(new Set(so).size, 29);
    const ten = Object.fromEntries(g.map((x) => [x.ten, x.so.length]));
    assert.equal(ten["P656-13FK-A-SIL"], 5);
    assert.equal(ten.S036138617, 3);
    assert.equal(ten.S036144504, 4);
    assert.equal(ten.S036206274, 4);
    assert.equal(ten.SKCW2752144507, 2);
  });
} else console.log("(bỏ qua test file thật — không thấy", f, ")");

console.log(`\n${n}/${n} đạt`);
