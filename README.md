# Kho vật tư

Web quản lý kho vật tư (máy tính) và app quét tem QR (điện thoại): in tem, nhập kho, cất kệ, xuất kho theo yêu cầu có duyệt,
kiểm kê, tồn kho theo từng tem, phòng kho 3D, báo cáo. Chạy trên Cloudflare (Workers, D1, R2).

Tài liệu đầy đủ ở thư mục [docs](docs/):

- [Hướng dẫn cài đặt](docs/Huong-dan-cai-dat.docx): chuẩn bị máy, chạy thử, đưa lên Cloudflare, sao lưu, lỗi thường gặp.
- [Hướng dẫn sử dụng](docs/Huong-dan-su-dung.docx): từng màn hình, có ảnh.
- [Bot Zalo của kho](docs/ZALO_BOT_KHO.md): tính năng đang tắt, đọc khi muốn bật.

## Chạy thử nhanh

Cần Node.js 22 trở lên.

```
npm install
npm run chay-thu
```

Mở http://127.0.0.1:8787, đăng nhập `admin` / `123456`, máy bắt đặt mật khẩu mới. Dữ liệu chạy thử là dữ liệu giả, nằm trong
thư mục `.wrangler` trên máy. Xoá để làm lại từ đầu: `npm run xoa-du-lieu-thu`.

## Thư mục

| Đường dẫn | Nội dung |
|---|---|
| `worker/` | Máy chủ: đăng nhập, người dùng, quyền theo chức năng, link QR, việc chạy tự động |
| `src/modules/kho/server.js` | API kho `/api/kho/*` |
| `src/modules/kho/*.tsx` | Màn hình kho (web và app điện thoại) |
| `src/app/` | Các trang: `/login`, `/tai-khoan`, `/work/kho-vat-tu`, `/kho`, `/kho-vat-tu`, `/chung-tu`, `/duyet-xuat`, `/phong-3d` |
| `scripts/` | Chạy thử, dữ liệu mẫu |
| `tests/` | Kiểm tra tự động (`npm test`) |

## Lưu ý

- Không đưa file `.dev.vars` hay khóa bí mật lên GitHub. Khóa trên Cloudflare đặt bằng `npx wrangler secret put <TÊN>`.
- Sau khi đưa lên mạng, đăng nhập `admin` / `123456` và đổi mật khẩu ngay.
