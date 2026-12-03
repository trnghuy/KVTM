# Bot Zalo Kho vật tư ("Bot Kho VT Mẫu")

Tài liệu cho phiên Claude / dev sau. Đọc hết file này trước khi sửa bất cứ gì liên quan tin nhắn Zalo của kho.
Cập nhật lần cuối: 9.11.2026 (deploy 342aafcd).

Code nằm gần hết trong `web/src/modules/kho/server.js`, tìm theo tên hàm `khoZalo*`. Giao diện cài đặt ở
`KhoQuyenPanel.tsx` (`ZaloSection`), API phía web ở `khoApi.ts` (`fetchZalo`, `luuNhomZalo`, `guiThuZalo`, `nhanThieuDong`,
`baoThieuInv`).

---

## 1. Tổng quan

- 1 bot Zalo (Zalo Bot Platform, `https://bot-api.zaloplatforms.com/bot<TOKEN>/<method>`), gửi vào **2 nhóm**:

| Nhóm | Khoá cài đặt (`kho_cai_dat`) | Nhận tin |
|---|---|---|
| **Nhóm kho** | `zalo_nhom`, `zalo_nhom_ten` | xuất thiếu, nhập thiếu, ✅ đã xử lý nhập thiếu, nhắc duyệt, tem cần in lại, tóm tắt cuối ngày, gửi thử |
| **Nhóm kiểm kê** | `zalo_nhom_kk`, `zalo_nhom_kk_ten` | kiểm kê lệch (kèm ảnh), gửi thử |

- Mã nhóm hiện tại (9.11.2026): nhóm kho `zgr-a182187ace15274b7e04`; nhóm kiểm kê "Thông báo KHO VTM" `zgr-be8a76e2b38d5ad3039c`.
- Token: secret Cloudflare `KHO_ZALO_BOT_TOKEN` của worker (đặt bằng `npx wrangler secret put KHO_ZALO_BOT_TOKEN`). **Không bao giờ ghi token ra file / commit / log.**
  Biến `KHO_ZALO_API` chỉ dùng khi thử trên máy (trỏ máy chủ Zalo giả).
- Gửi lỗi chỉ ghi nhật ký, **không bao giờ chặn thao tác kho**. Chưa cài token / chưa chọn nhóm → không gửi, không ghi nhật ký
  (trừ "Gửi thử").
- Mọi tin gửi ghi `kho_zalo_tin` (loai, nhom, noi_dung, ok, loi, anh). Cài đặt web hiện 20 tin gần nhất.

## 2. Các loại tin

| `loai` | Tiêu đề tin | Khi nào gửi | Hàm |
|---|---|---|---|
| `XUAT_THIEU` | ⚠️ THIẾU VẬT TƯ KHI XUẤT | Yêu cầu xuất (YC) lúc **được duyệt**, lúc kho **mở phiếu trên app**, lúc kho **lưu xuất**: mã có tồn < số còn cần. Kèm ảnh file TEMPLATE (dòng mã thiếu tô đỏ) | `khoZaloXuatThieu` |
| `NHAP_THIEU` | ⚠️ NHẬP THIẾU SO VỚI CHỨNG TỪ | (a) Kho bấm nút **"Báo thiếu lên nhóm"** ở màn Nhập theo invoice (app + web) → gửi ngay, nhãn "Kho đếm / Người báo / Ghi chú". (b) Popup nhập 1 tem: tem cuối của dòng bị máy chủ chặn vì thiếu → chờ 10 phút, vẫn thiếu thì gửi. Kèm ảnh chứng từ (dòng thiếu tô đỏ, đã bỏ cột giá) | `khoZaloGuiNhapThieu`; (a) route `/bao-thieu`; (b) `khoZaloChoNhap` + `khoZaloQuetNhap` |
| `NHAP_XONG` | ✅ ĐÃ XỬ LÝ NHẬP THIẾU | Dòng **đã từng báo thiếu** nay xong hẳn: nhận thiếu đã xác nhận (và kho đã nhập), chứng từ đã sửa (sau lúc báo), kho nhập đủ, hoặc dòng bị xoá. 1 tin / chứng từ | `khoZaloQuetXong` (cron) |
| `NHAC_DUYET` | ⏰ YÊU CẦU XUẤT CHỜ DUYỆT QUÁ 2 GIỜ | YC `trang_thai='NHAP'` tạo quá 2 giờ, nhắc **1 lần**, chỉ 7h–17h thứ 2 – thứ 7 (đủ 2 giờ ngoài giờ làm → 7h ngày làm việc kế tiếp). Nhiều YC gộp 1 tin | `khoZaloNhacDuyet` (cron) |
| `TOM_TAT` | 📋 TÓM TẮT KHO NGÀY d.m.yyyy | 16h30 thứ 2 – thứ 7 (lượt cron đầu tiên trong 16:30–18:00), 1 lần / ngày | `khoZaloTomTat` (cron) |
| `IN_LAI` | 🖨️ CHỨNG TỪ VỪA SỬA, TEM CẦN IN LẠI | Lưu **Sửa chứng từ** mà tem phải in lại (đổi mã / tên / màu / ngày trên tem). Không bao giờ ghi đổi giá | `khoZaloInLai` (gọi trong PUT `/phieu-nhap/:id`) |
| `KIEM_KE` | ⚠️ KIỂM KÊ BỊ LỆCH | Phiên kiểm kê `/finish` có tem không thấy / lạ vị trí → **nhóm kiểm kê**, kèm ảnh bảng tem lệch | `khoZaloKiemKe` |
| `THU` | ✅ ĐÃ KẾT NỐI NHÓM… | Nút Gửi thử (mỗi nhóm 1 nút) | route `/zalo/gui-thu` |

Tin dựng bằng `khoZaloTin(tieuDe, dau, muc, donVi, cuoi, ghiChu)`: tiêu đề, dòng "Nhãn: giá trị" (bỏ trống), mỗi mục 1 khối
`1) mã – tên ngắn` + dòng thụt, tối đa 12 mục ("… và N … nữa"), ghi chú, cuối tin. Zalo tối đa 2000 ký tự (`khoZaloGui` cắt 1900).

## 3. Chống gửi lặp (`kho_zalo_da_bao`: khoa → gia_tri)

| Khoá | Ý nghĩa | Gửi lại khi |
|---|---|---|
| `XT:<phiếu xuất>:<mã>` | đã báo xuất thiếu | số thiếu đổi; hết thiếu thì xoá dấu |
| `NT:<phiếu nhập>:<thứ tự dòng>` | đã báo nhập thiếu | số thiếu đổi. Dòng xong → `khoZaloQuetXong` gửi ✅ rồi xoá dấu (và xoá bản `kho_pn_bao_thieu`) |
| `CD:<phiếu xuất>` | đã nhắc duyệt | không nhắc lại |
| `KK:<phiên kiểm kê>` | đã báo kiểm kê lệch | số tem thiếu / lạ đổi |

`khoZaloLocMoi` lọc dòng mới / đổi số, `khoZaloDanhDau` ghi dấu **chỉ khi gửi được**. Dấu `CD:` / `KK:` quá 60 ngày xoá ở job 7h.
Tóm tắt: `kho_cron` job `zalo-tom-tat` (last_date = ngày VN).

## 4. Lịch chạy (cron)

- `*/10 * * * *` trong `web/public/_worker.js` (`scheduled`) gọi `khoZaloQuet(env)` → lần lượt `khoZaloQuetNhap` (nhập thiếu chờ
  10 phút) → `khoZaloQuetXong` (✅) → `khoZaloNhacDuyet` → `khoZaloTomTat`. Phần nào lỗi không chặn phần khác.
- Giờ VN tính bằng `khoVnNay(env)`. Biến `KHO_ZALO_GIO_THU` (VD `2026-11-09T16:35:00+07:00`) thay giờ thật — **chỉ dùng khi thử trên
  máy** để ép giờ làm / giờ tóm tắt.
- Job 7h sáng (`khoDailyVtm`, cron `0 * * * *` lúc 0h UTC) dọn: ảnh Zalo > 30 ngày, link hết hạn, dấu `CD:`/`KK:` > 60 ngày.

## 5. Ảnh kèm tin

- Zalo tải ảnh qua **URL công khai**: ảnh lưu R2 `IMAGE_BUCKET` (bucket `tbs-img`) `kho/zalo/<32 hex>.png`, phục vụ ở
  `GET /api/kho/zalo-anh/<id>.png` (không đăng nhập), ghi `kho_zalo_anh` để xoá sau 30 ngày (`khoLuuAnhZalo`).
- Vẽ ảnh: HTML (`khoAnhKhoi` + `khoAnhHtml`) → chụp bằng Cloudflare Browser Rendering (binding `BROWSER`, `khoMayChup`, 1 trình duyệt
  / lượt vì gói miễn phí giới hạn số lần mở). Nguồn dữ liệu: `kho/file/<file_id>/bang.json` (sheet đã đọc lúc tải) hoặc
  `trang.png` (PDF). Cột giá / ô ghi tiền luôn bị bỏ khỏi ảnh.
- Gửi ảnh: `sendPhoto { chat_id, photo: url, caption: text }`. Vẽ / gửi ảnh lỗi → tự gửi chữ (`sendMessage`), nhật ký ghi lỗi ảnh.

## 6. Link trong tin (trang nhỏ có nút)

- **Zalo Bot KHÔNG có nút bấm và KHÔNG chèn link sau chữ được.** `parse_mode` markdown/html chỉ định dạng chữ; `[chữ](url)` hiện
  nguyên (đã thử nhóm thật 9.11.2026), thẻ `<a>` bị bỏ. Muốn có nút thật phải dùng Zalo OA (việc lớn, chưa làm).
- Vì vậy mỗi tin có **1 dòng** `📄 Chứng từ + file gốc: <APP>/api/kho/z/<10 ký tự>` (YC: `📄 Yêu cầu + file gốc`; không có file gốc:
  `📄 Mở chứng từ`). Tạo bằng `khoZaloLinkTrang(env, "PN"|"YC", idPhiếu, fileIds)`, bảng `kho_zalo_link`
  (id, loai, dich, files JSON, het_han = +7 ngày).
- `GET /api/kho/z/<mã>` (công khai): trang nhỏ (`khoZaloTrangHtml`) — thông tin phiếu + nút **Mở chứng từ** (`/chung-tu?tab=chung-tu&pn=`,
  phải đăng nhập) hoặc **Mở yêu cầu xuất** (`/duyet-xuat?tab=duyet-xuat&px=`) + nút **Tải file gốc / Tải file TEMPLATE**.
- `GET /api/kho/z/<mã>/tai/<file id>`: tải file gốc **nguyên bản, có giá, không cần đăng nhập** — người dùng đã chọn vậy (biết ai có tin
  là tải được). Chỉ tải được file nằm trong `files` của link. Quá 7 ngày → trang "đã hết hạn" (410).

## 7. Nhập thiếu: luồng đầy đủ

1. Màn **Nhập theo invoice** (app `KhoMobileNhapInvoice.tsx`, web `KhoNhapThucTeWeb.tsx`, logic chung `khoNhapThucTe.tsx`
   `useNhapThucTe`): dòng thiếu **không được gửi lên máy chủ** (máy tự loại khỏi lần lưu). → Nếu không có nút báo, bot sẽ không
   bao giờ biết (lỗi đã gặp 9.11.2026).
2. Khung đỏ `KhongDuBox` có nút **"Báo thiếu lên nhóm (N dòng)"** → `POST /api/kho/phieu-nhap/:id/bao-thieu`
   `{ dong: [{ thuTu, so: { temId | "m:<dòng>:<cây>": số }, dvt }], ghiChu }`. Máy chủ kiểm lại (mọi ô có số, vẫn thiếu theo
   `khoThieuDong`), lưu tạm `kho_pn_bao_thieu` (số từng ô + đơn vị → mở lại điền sẵn, dòng hiện "Đã báo thiếu lúc …"), xoá lượt chờ
   10 phút, gửi tin ngay (nền). Báo lại cùng số → không gửi.
3. Người tải chứng từ / quản trị: **Xác nhận nhận thiếu** trên trang chứng từ (`KhoPhieuNhapView.tsx` `NhanThieuO`, `NhanThieuModal`)
   → `POST /phieu-nhap/:id/nhan-thieu { thuTu, sl, ghiChu }` hoặc `{ thuTu, huy: true }`. Cột `kho_phieu_nhap_dong.nhan_thieu_*`.
   Số trên file giữ nguyên; `khoThieuDong` so với `nhan_thieu_sl` → kho nhập từ số nhận trở lên là lưu được. Huỷ chỉ khi chưa tem nào
   của dòng nhập. Ghi `kho_phieu_nhap_sua`, báo app người có quyền Nhập kho.
4. Dòng xong → lượt cron gửi ✅ `NHAP_XONG`.

## 8. Cài đặt nhóm (web kho → Cài đặt → Thông báo Zalo nhóm kho)

- Chỉ nhóm quản trị, chỉ web. API: `GET/PUT /api/kho/zalo` (`PUT { nhomId, nhomTen, loai: "kho" | "kk" }`), `POST /zalo/tim-nhom`,
  `POST /zalo/gui-thu { loai }`.
- Thêm bot vào nhóm Zalo (Zalo gửi thẻ "Xác nhận thêm Bot vào nhóm" → xác nhận), nhắn 1 tin **có tag bot** (`@Bot Kho VT Mẫu …`), rồi
  **Tìm nhóm** → "Chọn làm nhóm kho" / "Chọn làm nhóm kiểm kê", hoặc dán mã `zgr-…` → "Lưu làm nhóm …".
- **`getUpdates` mỗi tin chỉ đọc được 1 lần** (ai đọc trước là mất): Tìm nhóm trên web và script lấy mã nhóm dùng chung hàng đợi.
  Tin tag gửi ngay lúc bot vừa vào nhóm có thể không tới — nhắn thêm 1 tin. Mỗi lần getUpdates trả 1 tin; chờ `timeout: "8"` giây
  (1 giây thì Zalo báo timeout dù có tin).

## 8b. Hỏi bot khi tag (13/11/2026)

- Bật / tắt: web kho → Cài đặt → Thông báo Zalo → **Trả lời khi tag** (`POST /api/kho/zalo/hoi { bat }`, nhóm quản trị).
  Bật = tạo mã bí mật mới (`kho_cai_dat zalo_hoi_bi_mat`) + `setWebhook { url: <NEXT_PUBLIC_APP_URL>/api/kho/zalo-hook, secret_token }`;
  tắt = `deleteWebhook`. Tên bot (`zalo_bot_ten`, từ getMe) dùng để bỏ phần "@<tên bot>" khỏi câu hỏi.
- Webhook `POST /api/kho/zalo-hook` công khai cho Zalo: chỉ nhận khi đang bật và header `X-Bot-Api-Secret-Token` đúng mã (sai → 403).
  Trả 200 ngay, xử lý trong `ctx.waitUntil` (`khoZaloHoiNhan`). Payload Zalo: `{ event_name, message: { message_id, from, chat: { id, chat_type }, text } }`.
- **Bật webhook thì getUpdates không dùng được** → nút Tìm nhóm không gọi Zalo nữa; mỗi tin nhóm tới webhook được ghi vào `kho_zalo_nhom`.
- Chỉ trả lời: tin chữ, trong nhóm kho / nhóm kiểm kê đã chọn, có "@" (tag). Chat riêng với bot → 1 câu nhắc vào nhóm hỏi.
  Mỗi người tối đa 5 câu / phút (câu thứ 6 nhắc chậm lại, sau đó im). Cùng `message_id` chỉ trả lời 1 lần.
- Chỉ tra cứu, không nhập / xuất / sửa. Câu lệnh cố định (`khoHoiHieu`, không AI): hướng dẫn, tồn <mã> / <mã> ở đâu, kệ K1 T2,
  tem <8 ký tự>, phiếu PN-… / YC-… / số chứng từ, chờ duyệt, thiếu, chưa nhập, hôm nay, ai chăm nhất (tuần), xuất / nhập nhiều nhất,
  kệ lâu chưa kiểm kê, tìm <tên / màu / NCC> (màu tiếng Việt → tiếng Anh), đổi yard ↔ mét. Lệnh theo chữ khoá chỉ bắt ở câu ≤ 7 chữ.
- Câu khác → Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, binding `AI`) chỉ đổi câu hỏi thành 1 lệnh ở trên (JSON); số liệu
  vẫn lấy từ D1, cuối tin ghi "🤖 Bot hiểu là: …". Ngoài phạm vi kho → AI trả lời ngắn (không được bịa số). AI lỗi → gửi hướng dẫn.
- Nhật ký `kho_zalo_hoi` (câu hỏi, lệnh, có dùng AI, câu trả lời, lỗi); 10 câu gần nhất hiện ở Cài đặt.

## 9. Bảng dữ liệu

| Bảng | Dùng cho |
|---|---|
| `kho_cai_dat` | `zalo_nhom*`, `zalo_nhom_kk*`, `zalo_hoi_bat`, `zalo_hoi_bi_mat`, `zalo_bot_ten` |
| `kho_zalo_tin` | nhật ký mọi tin (20 tin gần nhất ở Cài đặt) |
| `kho_zalo_da_bao` | dấu chống lặp (mục 3) |
| `kho_zalo_cho` | dòng nhập thiếu chờ 10 phút (popup nhập 1 tem) |
| `kho_zalo_nhom` | nhóm bot đã thấy qua Tìm nhóm |
| `kho_zalo_hoi` | câu hỏi tag bot + câu trả lời (mục 8b) |
| `kho_zalo_anh` | ảnh đã gửi (xoá R2 sau 30 ngày) |
| `kho_zalo_link` | link trang nhỏ (7 ngày) |
| `kho_pn_bao_thieu` | số kho đếm khi bấm Báo thiếu (điền sẵn) |
| `kho_phieu_nhap_dong.nhan_thieu_*` | xác nhận nhận thiếu |
| `kho_cron` | `zalo-tom-tat` |

Bảng / cột tạo tự động trong `khoEnsureTables` (CREATE IF NOT EXISTS / ALTER khi thiếu) ở request đầu tiên — không cần migration.

## 10. Thử trên máy (không gửi tin thật)

- **Không dùng `wrangler.jsonc` của repo để thử**: D1 `DB` ở đó bật `remote: true` → ghi thẳng production, và cron thật sẽ gửi tin thật.
- Chạy cục bộ bằng wrangler dev với cấu hình riêng (copy, bỏ `remote`, D1 cục bộ): `KHO_ZALO_BOT_TOKEN` giả (`123:thu-cuc-bo`), `KHO_ZALO_API` =
  `http://127.0.0.1:8799` (máy chủ Zalo giả bằng `http.createServer` ghi lại sendMessage / sendPhoto), D1 + R2 cục bộ, `browser`
  binding (chụp ảnh bằng trình duyệt máy), `--test-scheduled` để gọi cron: `GET /__scheduled?cron=*/10+*+*+*+*`.
- Các kịch bản thử của phiên 9.11.2026 (scratchpad phiên cũ, có thể không còn): `test_zalo4_vp.js`, `test_nhan_thieu_vp.js`,
  `test_trang_zalo_vp.js`, `test_bao_thieu_vp.js`, `test_file_zalo_xt.js`.
- Muốn xem tin trên Zalo thật: gửi **tin mẫu** thẳng qua bot API (đầu tin ghi "🧪 TIN MẪU – không phải thông báo thật"), không tạo phiếu /
  duyệt / kiểm kê giả trên dữ liệu thật. Luôn hỏi người dùng trước khi gửi vào nhóm thật.
