// Chạy thử Kho vật tư trên máy này: tự chuẩn bị mọi thứ, tạo dữ liệu mẫu lần đầu rồi mở trình duyệt.
//   npm run chay-thu          (thêm -- --khong-mo để không tự mở trình duyệt)
// Dữ liệu nằm ở thư mục .wrangler trên máy, không gửi đi đâu. Chỉ máy này mở được (127.0.0.1).
import { spawn, spawnSync } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { taoDuLieuMau } from "./du-lieu-mau.mjs";

const GOC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(GOC);
const CONG = Number(process.env.CONG || 8787);
const WEB = `http://127.0.0.1:${CONG}`;
const dung = (chu) => {
  console.error(`\nLỖI: ${chu}\n`);
  process.exit(1);
};

if (Number(process.versions.node.split(".")[0]) < 22) dung(`Máy đang có Node.js ${process.versions.node}. Cần bản 22 trở lên, tải ở https://nodejs.org`);
if (!fs.existsSync("node_modules/wrangler")) dung("Chưa cài thư viện. Chạy: npm install");
if (await fetch(WEB).then(() => true, () => false)) dung(`Cổng ${CONG} đang có chương trình khác dùng (có thể bạn đã mở cửa sổ chạy thử rồi). Đóng cửa sổ đó rồi chạy lại.`);

if (!fs.existsSync(".dev.vars")) {
  fs.writeFileSync(".dev.vars", `JWT_SECRET=${randomBytes(32).toString("hex")}\nKHO_PIN_MAC_DINH=${randomInt(100000, 999999)}\n`);
}
if (!fs.existsSync("out/index.html") && !fs.existsSync("out/login.html")) {
  console.log("Lần đầu chạy: đang dựng giao diện, mất vài phút…");
  if (spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], { stdio: "inherit" }).status !== 0) dung("Dựng giao diện không thành công, xem dòng lỗi ở trên.");
}

console.log("Đang mở máy chủ…");
const log = fs.openSync("chay-thu.log", "w");
const may = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", String(CONG), "--ip", "127.0.0.1"], {
  stdio: ["ignore", log, log],
  env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
});
may.on("exit", (ma) => dung(`Máy chủ đã dừng (mã ${ma}). Xem file chay-thu.log.`));
const thoat = () => {
  may.removeAllListeners("exit");
  may.kill();
  process.exit(0);
};
process.on("SIGINT", thoat);
process.on("SIGTERM", thoat);

let tt = null;
for (let i = 0; i < 90 && !tt; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  tt = await fetch(`${WEB}/api/kho/vi-tri`).then((r) => r.status === 401, () => false);
}
if (!tt) {
  may.removeAllListeners("exit");
  may.kill();
  dung("Máy chủ không lên sau 90 giây. Xem file chay-thu.log.");
}
// Lần đầu (chưa có dữ liệu): tạo dữ liệu mẫu. Đánh dấu bằng 1 file trong .wrangler (xoá dữ liệu thử là xoá luôn).
const DAU = ".wrangler/da-co-du-lieu-mau";
if (!fs.existsSync(DAU)) {
  console.log("Lần đầu: đang tạo dữ liệu mẫu…");
  await taoDuLieuMau(WEB).then(
    () => fs.writeFileSync(DAU, new Date().toISOString()),
    (e) => console.warn(`Dữ liệu mẫu chưa tạo đủ: ${e.message}`)
  );
}

const pin = fs.readFileSync(".dev.vars", "utf8").match(/^KHO_PIN_MAC_DINH=(.*)$/m)?.[1].trim();
console.log(`
============================================================
  KHO VẬT TƯ ĐANG CHẠY

  Web kho (máy tính):     ${WEB}
      Lần đầu: mã  admin   mật khẩu  123456   (máy bắt đặt mật khẩu mới)

  App kho (điện thoại):   ${WEB}/kho
      Mã  admin   mã PIN  ${pin}

  Người dùng mẫu: NV0001 (thủ kho), NV0002 (người duyệt), mật khẩu đầu 123456.
  Đã đổi mật khẩu / PIN thì dùng cái mới.

  Để nguyên cửa sổ này trong lúc dùng.
  Muốn tắt: đóng cửa sổ, hoặc bấm Ctrl + C.
============================================================
`);
if (!process.argv.includes("--khong-mo")) {
  const [lenh, ...ts] = process.platform === "win32" ? ["cmd", "/c", "start", "", WEB] : [process.platform === "darwin" ? "open" : "xdg-open", WEB];
  spawn(lenh, ts, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}
