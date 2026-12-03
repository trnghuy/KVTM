// Xoá dữ liệu chạy thử trên máy này (thư mục .wrangler). Lần chạy thử sau sẽ tạo lại dữ liệu mẫu từ đầu.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GOC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
try {
  fs.rmSync(path.join(GOC, ".wrangler"), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  console.log("Đã xoá dữ liệu thử.");
} catch (e) {
  console.error(`Chưa xoá được. Đóng cửa sổ chạy thử rồi làm lại. (${e.code})`);
  process.exitCode = 1;
}
