import QRCode from "qrcode";
import { mauHien, tenNgan, type Tem } from "./khoApi";

// Tem SAP 5 × 4 cm (mẫu A, chốt 28/10/2026 — thêm tên vật tư + PANTONE; 29/10/2026 thêm lại ngày nhập dưới QR):
//   ┌──────────────────────────┐  dòng trên: mã SAP 10 ký tự = P12 + 2 chữ nhóm hàng + 5 ký tự (VD P12ST1CK30)
//   │        P12ST1CK30        │
//   ├────────┬─────────────────┤
//   │   QR   │ ZY-SH2906 WP    │  QR: 2 cm từ mép trái, nhích sát vạch ngang — chứa link <origin>/t/<mã tem>, quét bằng
//   │  2 cm  │                 │      camera thường mở thẳng trang thông tin tem. Dưới QR: ngày nhập d.m.yyyy (10.2.2024),
//   │        │ PANTONE         │      không chữ nhỏ (ngayTrenTem). Bên phải: tên vật tư trên tem (tenTrenTem — tên ngắn 1
//   │10.2.2024│ 19-0912 TPX    │      dòng cùng cỡ chữ màu, hạ nhẹ dưới vạch) và mã PANTONE (mauHien) — không có mã thì
//   └────────┴─────────────────┘      "COLOR" + tên màu, đen / trắng giữ chữ; file không ghi màu thì chữ PANTONE + dòng
//                                     trống ghi tay.
// Vẽ bằng SVG theo đơn vị mm (viewBox 50 × 40) — in ra đúng kích thước, nét QR sắc trên máy in nhiệt. Chữ dùng
// textLength nên luôn vừa khít bề ngang dù máy không có đúng phông chữ hẹp; tên / màu dài thì xuống dòng theo độ rộng ký
// tự đo sẵn (textW), dòng vẫn dài quá mới ép.
// Phông Barlow Condensed (cùng phông mã tem trên màn hình — lúc in nạp phông vào trang in, xem printSvgs). Phông này số 0
// gần như giống hệt chữ O, mà mã SAP có cặp chỉ khác nhau ở O/0 (P12ST2AO64 và P12ST2A064) — nên vẽ thêm gạch chéo lên số 0
// và chân cho số 1 (phân biệt chữ I), vị trí tính theo độ rộng từng ký tự của phông (codeMarks).

export const LABEL_W = 50;
export const LABEL_H = 40;
const TEM_TOP = 12.4; // vạch ngang dưới mã SAP (tem SAP — mã nhỏ lại để chừa chỗ tên + PANTONE)
const QR_COL_W = 20;
const QR_SIZE = 17;
// QR tem SAP nhích lên cách vạch ngang 2 mm (trước đây giữa cột) — chừa chỗ ngày nhập ngay dưới QR, giữ nguyên cỡ 17 mm.
const QR_TOP = TEM_TOP + 2;
// Ngày nhập dưới QR: chữ đậm 4,4 mm giữa cột QR, chân chữ thẳng hàng dòng màu bên phải (37,7 — cùng lề đáy với chữ màu);
// ngày dài ép vừa 17 mm.
const NGAY_SIZE = 4.4;
const NGAY_Y = 37.7;
const NGAY_W = 17;
const LINE = 0.4;
const FONT = "'Arial Narrow','Roboto Condensed','Helvetica Neue',Arial,sans-serif";
export const LABEL_FONT = "'Barlow Condensed','Arial Narrow',sans-serif";
const LABEL_FAMILY = "Barlow Condensed";

// Mã trên tem SAP: chữ đậm cỡ 9,4 mm, ép đúng 41 mm bề ngang (textLength), giữa tem (cách mép 4,5 mm) — vị trí ký tự =
// tổng độ rộng các ký tự trước × tỉ lệ ép. 27/10/2026: bản 11,5 mm / 47,6 mm chỉ cách mép phải 1,2 mm, in cả kệ thì máy in
// lệch phải ~2,4 mm là mất số cuối. 28/10/2026 (mẫu A): nhỏ lại từ 10,6 mm / 44 mm để chừa chỗ tên vật tư + PANTONE.
const CODE_X = 4.5;
const CODE_Y = 10;
const CODE_W = 41;
const CODE_SIZE = 9.4;
// Tem kệ (3/11/2026, người dùng chọn): chỉ tên kệ + QR — tên kệ chữ đậm 10,6 mm căn giữa phía trên vạch ngang, tên dài ép
// vừa 44 mm; QR 22 mm căn giữa phần dưới. Bỏ chữ "Vị trí kho" + mã nội bộ của kệ (QR đã chứa).
const KE_W = 44;
const KE_SIZE = 10.6;
const KE_QR = 22;
const KE_LINE = 15.2;
// Khối chữ bên phải QR (tem SAP): x 22,6 → 47 — cách mép phải 3 mm như mã, máy in lệch vẫn đủ chữ.
const INFO_X = 22.6;
const INFO_W = 24.4;
// Barlow Condensed: độ rộng ký tự (1/1000 cỡ chữ, không kerning — tem tắt kerning), đo trên Chrome 25/10 + 28/10/2026.
// 700 = mã SAP, PANTONE; 600 = tên vật tư, chữ nhỏ. Chữ có dấu rộng bằng chữ gốc; ký tự khác tính 480.
const W_CHARS = ` -+/.,#%()"'&:*_0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz`;
const W600 = [
  200, 325, 439, 386, 211, 199, 606, 772, 279, 279, 306, 152, 581, 252, 361, 405, 450, 274, 425, 426, 459, 428, 429, 392, 434, 423, 456, 462, 457, 472,
  435, 415, 462, 477, 224, 443, 477, 415, 538, 507, 467, 457, 455, 461, 434, 452, 478, 471, 665, 460, 456, 406, 434, 437, 422, 437, 426, 291, 431, 439,
  215, 211, 433, 199, 665, 439, 432, 441, 441, 313, 398, 282, 438, 415, 592, 417, 403, 368,
];
const W700 = [
  200, 331, 438, 415, 223, 211, 616, 766, 311, 311, 346, 170, 603, 275, 361, 421, 453, 284, 438, 436, 484, 439, 440, 407, 440, 435, 482, 470, 464, 476,
  438, 421, 467, 480, 230, 452, 491, 426, 548, 514, 473, 465, 461, 471, 444, 468, 479, 488, 689, 475, 474, 412, 446, 445, 434, 445, 436, 298, 441, 447,
  219, 217, 449, 209, 675, 447, 442, 448, 448, 324, 412, 291, 447, 436, 613, 439, 423, 373,
];
const W_IDX = new Map([...W_CHARS].map((c, i) => [c, i]));
// Bề ngang (mm) của chuỗi s ở cỡ chữ size (mm).
function textW(s: string, size: number, bold: boolean): number {
  const w = bold ? W700 : W600;
  let n = 0;
  for (const ch of s) {
    const i = W_IDX.get(ch) ?? W_IDX.get(ch.normalize("NFD")[0]);
    n += i === undefined ? 480 : w[i];
  }
  return (n * size) / 1000;
}
// Ký tự mã SAP (vẽ gạch chéo số 0 / chân số 1 theo đúng vị trí chữ).
const ADV: Record<string, number> = Object.fromEntries([..."0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-"].map((c) => [c, W700[W_IDX.get(c) as number]]));
// Gạch chéo trong lòng số 0 (khung chữ 31–422 ngang, 0–719 dọc) và chân số 1 (thân 93–250) — toạ độ cùng đơn vị trên.
const ZERO_SLASH = [
  [140, 118],
  [218, 118],
  [310, 602],
  [232, 602],
];
const ONE_FOOT = [14, 0, 302, 82]; // x1, y1, x2, y2 — ký tự kế tiếp bắt đầu từ ~315 (284 + lề trái ~31)

const known = (chars: string[]) => chars.length > 0 && chars.every((ch) => ADV[ch] !== undefined);
// Nét vẽ thêm cho cả mã: X / Y đổi toạ độ phông (1/1000 cỡ chữ, gốc ở đường chân chữ) sang toạ độ SVG đích.
function marksPath(chars: string[], X: (u: number) => string, Y: (u: number) => string): string {
  let d = "";
  let x0 = 0;
  for (const ch of chars) {
    if (ch === "0") d += `M${ZERO_SLASH.map(([ux, uy]) => `${X(x0 + ux)} ${Y(uy)}`).join("L")}Z`;
    if (ch === "1") {
      const [a, b, c, e] = ONE_FOOT;
      d += `M${X(x0 + a)} ${Y(b)}L${X(x0 + c)} ${Y(b)}L${X(x0 + c)} ${Y(e)}L${X(x0 + a)} ${Y(e)}Z`;
    }
    x0 += ADV[ch];
  }
  return d;
}

function codeMarks(code: string): string {
  const chars = [...code];
  if (!known(chars)) return "";
  const k = CODE_W / chars.reduce((n, ch) => n + ADV[ch], 0);
  const s = CODE_SIZE / 1000;
  const d = marksPath(chars, (u) => (CODE_X + u * k).toFixed(3), (u) => (CODE_Y - u * s).toFixed(3));
  return d ? `<path d="${d}" fill="#000"/>` : "";
}

// Mã SAP hiện trên màn hình (trang tem, danh sách quét): vẽ SVG cùng công thức với tem in — viewBox rộng w, cao
// CODE_BOX_H, chân chữ ở y = CODE_BASE, cỡ chữ 1000. null = mã có ký tự ngoài bảng độ rộng (hiện chữ thường).
export const CODE_BOX_H = 760;
export const CODE_BASE = 730;
export function codeGlyphs(code: string): { w: number; d: string } | null {
  const chars = [...code];
  if (!known(chars)) return null;
  return { w: chars.reduce((n, ch) => n + ADV[ch], 0), d: marksPath(chars, (u) => String(u), (u) => String(CODE_BASE - u)) };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function labelDateText(iso: string): string {
  const [y, m, d] = String(iso || "").slice(0, 10).split("-");
  const mi = Number(m) - 1;
  if (!y || !d || !(mi >= 0 && mi < 12)) return iso || "";
  return `${d}-${MONTHS[mi]}-${y.slice(2)}`;
}

// Ngày nhập in dưới QR (29/10/2026): d.m.yyyy như ghi tay ("10.2.2024"), không tên tháng tiếng Anh, không chữ nhỏ. Tem nào
// cũng in ngày — label_date luôn có (ngày theo file; thiếu thì ngày tạo tem), không có nữa thì ngày hôm nay (giờ VN).
export function ngayTrenTem(iso: string | null | undefined): string {
  const re = /^(\d{4})-(\d{2})-(\d{2})/;
  const m = re.exec(String(iso || "")) || re.exec(new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString())!;
  return `${Number(m[3])}.${Number(m[2])}.${m[1]}`;
}

export function temQrUrl(origin: string, temId: string): string {
  return `${origin}/t/${temId}`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function qrPath(text: string): { size: number; d: string } {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const { size, data } = qr.modules;
  let d = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Gộp các ô đen liền nhau trên 1 hàng thành 1 hình chữ nhật — SVG gọn, in nhanh.
      if (!data[r * size + c]) continue;
      let run = 1;
      while (c + run < size && data[r * size + c + run]) run++;
      d += `M${c} ${r}h${run}v1h-${run}z`;
      c += run - 1;
    }
  }
  return { size, d };
}

export type LabelData = Pick<Tem, "id" | "labelCode"> & Partial<Pick<Tem, "labelDate" | "tenVatTu" | "mau">>;

// Tên vật tư trên tem in (chốt 28/10/2026 — chỉ tem in, thẻ thông tin trên điện thoại vẫn dùng tenNgan): tên ngắn bỏ thêm
// khổ vải (58", 58"YD, 54'') và độ dày (1.5MM, 1.4-1.6MM) ở mọi vị trí, chữ White / Black dính liền ("meshWhite"), tên màu
// đã in ở dòng màu (FAWN); viết hoa — "SH1308A 1.5MM WITH AEGIS 58"YD 18-1422" → "SH1308A WITH AEGIS".
const gonTen = (s: string) =>
  s
    .replace(/\s*\+\s*/g, "+")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s\-–/,+]+|[\s\-–/,+]+$/g, "")
    .trim();
export function tenTrenTem(ten: string | null | undefined, mau: string | null | undefined): string {
  const ngan = tenNgan(ten);
  let t = gonTen(
    ngan
      .replace(/(?<![A-Za-z0-9.])\d{2,3}(\.\d+)?\s*("|''|”)+\s*(YDS|YD)?(?![A-Za-z0-9])/gi, " ")
      .replace(/(?<![A-Za-z0-9.])\d+(\.\d+)?(\s*-\s*\d+(\.\d+)?)?\s*MM(?![A-Za-z])/gi, " ")
      .replace(/(?<=[a-z])(White|Black)(?![a-z])/g, " ")
  );
  // tên màu trong cột màu (phần trước dấu phẩy, từng lớp tách "/"), bỏ mã PANTONE — chỉ bỏ khi tên còn chữ khác
  const tenMau = (mau || "").split(",")[0].replace(/\d{2}-\d{4}\s*(TPX|TPG|TCX|TSX|TN)?/gi, " ").split("/");
  for (const p of tenMau.map((x) => x.trim()).filter((x) => x.length >= 3)) {
    const c = gonTen(t.replace(new RegExp(`(?<![A-Za-z])${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z])`, "i"), " "));
    if (c.length >= 3) t = c;
  }
  return (t || ngan).toUpperCase();
}

// Xếp chữ vào khối bên phải QR: tách theo khoảng trắng, dòng nào vượt INFO_W thì sang dòng mới.
function wrapWords(text: string, size: number, bold: boolean): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const t = cur ? `${cur} ${w}` : w;
    if (!cur || textW(t, size, bold) <= INFO_W) cur = t;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}
// Chia các từ thành đúng n dòng sao cho dòng dài nhất ngắn nhất (các dòng ép đều nhau, không dồn hết vào dòng cuối).
function balanceLines(words: string[], n: number, size: number, bold: boolean): string[] {
  const memo = new Map<string, { w: number; lines: string[] }>();
  const best = (i: number, k: number): { w: number; lines: string[] } => {
    const key = `${i}|${k}`;
    const hit = memo.get(key);
    if (hit) return hit;
    let r = { w: Infinity, lines: [] as string[] };
    if (k === 1) r = { w: textW(words.slice(i).join(" "), size, bold), lines: [words.slice(i).join(" ")] };
    else
      for (let j = i + 1; j <= words.length - k + 1; j++) {
        const head = words.slice(i, j).join(" ");
        const rest = best(j, k - 1);
        const w = Math.max(textW(head, size, bold), rest.w);
        if (w < r.w) r = { w, lines: [head, ...rest.lines] };
      }
    memo.set(key, r);
    return r;
  };
  return best(0, Math.min(n, words.length)).lines;
}
// Cỡ chữ lớn nhất (trong sizes) mà chữ xếp đủ maxLines dòng (số dòng có thể tuỳ cỡ chữ), mỗi dòng ép không quá 18%; không
// được thì cỡ nhỏ nhất, chia đều thành maxLines dòng (dòng dài vẫn bị ép).
function fitLines(text: string, maxLines: number | ((size: number) => number), sizes: number[], bold: boolean): { size: number; lines: string[] } {
  const max = (size: number) => Math.max(1, typeof maxLines === "number" ? maxLines : maxLines(size));
  for (const size of sizes) {
    const lines = wrapWords(text, size, bold);
    if (lines.length <= max(size) && lines.every((l) => textW(l, size, bold) <= INFO_W / 0.82)) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  return { size, lines: balanceLines(text.split(/\s+/).filter(Boolean), max(size), size, bold) };
}
function infoLine(s: string, y: number, size: number, bold: boolean, font: string, spacing = ""): string {
  const fit = textW(s, size, bold) > INFO_W ? ` textLength="${INFO_W}" lengthAdjust="spacingAndGlyphs"` : "";
  return `<text x="${INFO_X}" y="${y.toFixed(2)}" font-family="${esc(font)}" font-weight="${bold ? 700 : 600}" font-size="${size}"${spacing}${fit} fill="#000">${esc(s)}</text>`;
}

// font: phông chữ trên tem (mặc định Barlow Condensed, cùng phông trên màn hình); marks: vẽ gạch chéo số 0 / chân số 1 —
// chỉ đúng chỗ khi chữ hiện bằng Barlow, nên khi trang in không nạp được phông thì in lại bằng phông hệ thống, không vẽ.
export function temLabelSvg(tem: LabelData, origin: string, font: string = LABEL_FONT, marks = true): string {
  const { size, d } = qrPath(temQrUrl(origin, tem.id));
  const qrX = (QR_COL_W - QR_SIZE) / 2;
  const qrY = QR_TOP;
  const scale = QR_SIZE / size;
  const ngay = ngayTrenTem(tem.labelDate);
  const ngayFit = textW(ngay, NGAY_SIZE, true) > NGAY_W ? ` textLength="${NGAY_W}" lengthAdjust="spacingAndGlyphs"` : "";
  const ngaySvg = `<text x="${QR_COL_W / 2}" y="${NGAY_Y}" text-anchor="middle" font-family="${esc(font)}" font-weight="700" font-size="${NGAY_SIZE}" style="font-kerning:none"${ngayFit} fill="#000">${esc(ngay)}</text>`;
  // Màu ở đáy khối phải: 1 dòng chữ to nếu vừa (ép ≤ 18%), không thì 1 dòng chữ vừa, dài hơn nữa mới 2 dòng — màu nhiều
  // lớp tách sau lớp đầu. File không ghi màu (864 tem, không lô nào cùng mã có màu): in chữ PANTONE + dòng kẻ trống để kho
  // ghi tay mã (chốt 28/10/2026).
  const mau = mauHien(tem.mau, tem.tenVatTu);
  // chữ nhỏ trên màu ghi tiếng Anh (28/10/2026): COLOR — màu có mã thì PANTONE
  const caption = (y: number) => infoLine(mau.pantone || !mau.text ? "PANTONE" : "COLOR", y, 2.6, false, font, ' letter-spacing="0.25"');
  let mauSvg: string;
  let mauTop = 29;
  if (!mau.text) {
    mauSvg = caption(31.4) + `<path d="M${INFO_X} 37.9H${INFO_X + INFO_W}" stroke="#000" stroke-width="0.3" fill="none"/>`;
  } else if (textW(mau.text, 6.2, true) <= INFO_W / 0.82) {
    mauSvg = caption(31.4) + infoLine(mau.text, 37.7, 6.2, true, font);
  } else if (textW(mau.text, 4.6, true) <= INFO_W / 0.82) {
    // vừa 1 dòng chữ nhỏ hơn ("BLACK / WHITE") — giữ trên 1 dòng cho khỏi đọc nhầm
    mauSvg = caption(31.4) + infoLine(mau.text, 37.7, 4.6, true, font);
  } else {
    const lop = mau.text.split(" / ");
    const lines = lop.length > 1 ? [lop[0], lop.slice(1).join(" / ")] : fitLines(mau.text, 2, [4.6], true).lines;
    mauSvg = caption(27.8) + lines.map((l, i) => infoLine(l, 33.6 + i * 4.4, 4.6, true, font)).join("");
    mauTop = 25.4;
  }
  // Tên vật tư (chốt 28/10/2026, không có chữ nhỏ MATERIAL): tên ngắn 1 dòng chữ đậm cỡ chữ màu (6,2 mm), hơi dài thì nhỏ
  // dần tới 5 mm cho vẫn 1 dòng ("HF-170652-F M" 5,4 mm), hạ xuống giữa vùng 17–23 mm ngay dưới vạch ngang (người dùng khoanh
  // vùng 28/10/2026 — không xuống sát phần màu); dài hơn nữa thì nhiều dòng từ trên xuống, nhiều dòng nhất mà còn trên
  // phần màu — 3/11/2026 người dùng muốn tên to hơn (2 lần): 1 dòng 6,8 → 5,6 mm (trước 6,2 → 5), nhiều dòng 5,6 → 4 mm
  // (trước 4,4 → 3,6).
  const tenTem = tenTrenTem(tem.tenVatTu, tem.mau);
  const coMotDong = tenTem ? [6.8, 6.4, 6, 5.6].find((size) => textW(tenTem, size, true) <= INFO_W / 0.82) : undefined;
  let tenSvg = "";
  if (coMotDong) {
    tenSvg = infoLine(tenTem, 20.4 + coMotDong * 0.36, coMotDong, true, font);
  } else if (tenTem) {
    const tenY = TEM_TOP + 4.6;
    // dòng cuối cách chữ nhỏ COLOR / PANTONE ≥ 2 mm (cỡ chữ to hơn thì 3 dòng dễ chạm phần màu)
    const soDong = (size: number) => Math.min(3, Math.floor((mauTop - 2 - tenY) / (size * 1.1)) + 1);
    const ten = fitLines(tenTem, soDong, [5.6, 5.2, 4.8, 4.4, 4], false);
    tenSvg = ten.lines.map((l, i) => infoLine(l, tenY + i * ten.size * 1.1, ten.size, false, font)).join("");
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LABEL_W}mm" height="${LABEL_H}mm" viewBox="0 0 ${LABEL_W} ${LABEL_H}">
<rect width="${LABEL_W}" height="${LABEL_H}" fill="#fff"/>
<text x="${CODE_X}" y="${CODE_Y}" font-family="${esc(font)}" font-weight="700" font-size="${CODE_SIZE}" textLength="${CODE_W}" lengthAdjust="spacingAndGlyphs" style="font-kerning:none" fill="#000">${esc(tem.labelCode)}</text>
${marks ? codeMarks(tem.labelCode) : ""}
<path d="M0.6 ${TEM_TOP}H${LABEL_W - 0.6}M${QR_COL_W} ${TEM_TOP}V${LABEL_H - 0.6}" stroke="#000" stroke-width="${LINE}" fill="none"/>
<g transform="translate(${qrX} ${qrY}) scale(${scale})"><path d="${d}" fill="#000" shape-rendering="crispEdges"/></g>
${ngaySvg}
${tenSvg}${mauSvg}
</svg>`;
}

// Tem QR dán kệ — cùng khổ 5 × 4 cm, cùng máy in với tem vật tư:
//   ┌──────────────────────────┐  dòng trên: tên vị trí chữ to (Kệ A-01)
//   ├────────┬─────────────────┤
//   │   QR   │   Vị trí kho    │  QR: <origin>/k/<mã vị trí> — quét bằng trang kho trên điện thoại để cất tem vào kệ
//   │        │    K7M2PQ4X     │      hoặc kiểm kê kệ; mã 8 ký tự in kèm để gõ tay khi QR mờ.
//   └────────┴─────────────────┘
// Tem tầng / ô (11/11/2026): cùng mẫu, dòng trên ghi "K1 T1 Ô1", QR <origin>/k/<mã>/<tầng>[/<ô>] — quét lúc cất kệ / kiểm kê
// thì điện thoại chọn sẵn tầng, ô. viTri = chữ in (đã ghép tầng / ô).
export type KeLabelData = { id: string; viTri: string; tang?: number | null; o?: number | null };
export function keQrUrl(origin: string, id: string, tang?: number | null, o?: number | null): string {
  return `${origin}/k/${id}${tang ? `/${tang}${o ? `/${o}` : ""}` : ""}`;
}
export function keLabelSvg(ke: KeLabelData, origin: string, font: string = LABEL_FONT): string {
  const { size, d } = qrPath(keQrUrl(origin, ke.id, ke.tang, ke.o));
  const qrX = (LABEL_W - KE_QR) / 2;
  const qrY = KE_LINE + (LABEL_H - KE_LINE - KE_QR) / 2;
  const scale = KE_QR / size;
  // Tên ngắn giữ đúng dáng chữ; tên dài mới ép vừa bề ngang tem (ước lượng chữ hẹp đậm ~0,52 cỡ chữ mỗi ký tự). Chân chữ
  // 10,9, vạch ngang 15,2 — chừa chỗ dấu trên (Ô) và dấu chấm dưới (Ộ, DỆT CUỘN) không chạm vạch.
  const fit = [...ke.viTri].length * KE_SIZE * 0.52 > KE_W ? ` textLength="${KE_W}" lengthAdjust="spacingAndGlyphs"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LABEL_W}mm" height="${LABEL_H}mm" viewBox="0 0 ${LABEL_W} ${LABEL_H}">
<rect width="${LABEL_W}" height="${LABEL_H}" fill="#fff"/>
<text x="${LABEL_W / 2}" y="10.9" text-anchor="middle" font-family="${esc(font)}" font-weight="700" font-size="${KE_SIZE}"${fit} fill="#000">${esc(ke.viTri)}</text>
<path d="M0.6 ${KE_LINE}H${LABEL_W - 0.6}" stroke="#000" stroke-width="${LINE}" fill="none"/>
<g transform="translate(${qrX} ${qrY}) scale(${scale})"><path d="${d}" fill="#000" shape-rendering="crispEdges"/></g>
</svg>`;
}

// Khổ tem (3/11/2026): cuộn cũ 50 × 40 và cuộn lớn 70 × 52. Tem 70 × 52 = đúng mẫu 50 × 40 phóng đều theo chiều cao (chữ
// không méo, nội dung nằm giữa tem). Áp dụng cho cả tem SAP và tem kệ. Chọn ở khung Khổ in (tab In tem), máy nhớ; khe / lệch
// nhớ riêng từng khổ. w × h = 1 ô tem trên cuộn theo hướng giấy chạy ra; trang in = 2 ô + khe.
// Cuộn lớn thật (người dùng đo 3/11/2026): giấy khổ 110, máy ZT411 (in tối đa 104 mm, driver 104 × 70), mỗi hàng 2 ô đứng
// ~51,5 × 70, khe 1 → trang 104 × 70. Người dùng chọn tem nằm ngang 70 × 52 in xoay 90° trong ô (xoay: true).
export type KhoTem = "50x40" | "70x52";
export const KHO_TEM: Record<KhoTem, { w: number; h: number; ten: string; goc: number; xoay?: boolean; macDinh: { gapMm: number; offsetXMm: number; offsetYMm: number } }> = {
  "50x40": { w: LABEL_W, h: LABEL_H, ten: "50 × 40", goc: 3, macDinh: { gapMm: 4.5, offsetXMm: 0, offsetYMm: -3 } },
  "70x52": { w: 51.5, h: 70, ten: "70 × 52", goc: 1, xoay: true, macDinh: { gapMm: 1, offsetXMm: 0, offsetYMm: 0 } },
};
const laKhoTem = (v: unknown): v is KhoTem => v === "50x40" || v === "70x52";
// Đổi khung SVG mẫu 50 × 40 sang khổ đang chọn: cùng nội dung, viewBox rộng thêm 2 bên để phóng đều theo chiều cao. Khổ xoay:
// vẽ tem nằm ngang (dài = h ô, cao = w ô) rồi xoay 90° theo chiều kim đồng hồ vào ô đứng — đầu tem quay về mép phải cuộn.
export function svgTheoKho(svg: string, kho: KhoTem): string {
  if (kho === "50x40") return svg;
  const { w, h, xoay } = KHO_TEM[kho];
  const [tw, th] = xoay ? [h, w] : [w, h];
  const vw = Math.round(((tw * LABEL_H) / th) * 1000) / 1000;
  const x = Math.round(((LABEL_W - vw) / 2) * 1000) / 1000;
  const goc = `width="${LABEL_W}mm" height="${LABEL_H}mm" viewBox="0 0 ${LABEL_W} ${LABEL_H}"`;
  if (!xoay) return svg.replace(goc, `width="${w}mm" height="${h}mm" viewBox="${x} 0 ${vw} ${LABEL_H}"`);
  const trong = svg.replace(goc, `width="${tw}" height="${th}" viewBox="${x} 0 ${vw} ${LABEL_H}"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"><g transform="translate(${w} 0) rotate(90)">${trong}</g></svg>`;
}

// Khổ in: cuộn decal 2 tem nằm ngang, giữa có khe hở (ảnh mẫu 24/10/2026). Khe và độ lệch đo theo máy in thật,
// lưu trên máy này để lần sau khỏi chỉnh lại.
// 27/10/2026: 2 setup, chuyển bằng công tắc ở ô Khổ in (máy nhớ vị trí công tắc):
// - "Theo máy in" (may): mặc định theo máy in tem thật của kho — khe 4,5, lệch ngang 0, lệch dọc -3; sửa tay được, máy nhớ.
//   Bản 2 (khe 3, lệch ngang 1,5): in cả kệ thì tem lệch phải ~2,4 mm (1,5 do lệch ngang + ~0,9 do máy), mất số cuối. Bản 3
//   hạ lệch ngang về 0 cho tem bên trái; khe + lệch ngang vẫn 4,5 nên tem bên phải in đúng chỗ cũ.
// - "Gốc" (goc): luôn PRINT_GOC = khe 3, không lệch; không sửa.
// Số tem mỗi hàng dùng chung 2 setup. Số lưu của bản trước (SETTINGS_VER khác) bỏ qua 1 lần để mọi máy về mặc định mới.
export type PrintSettings = { kho: KhoTem; perRow: 1 | 2; gapMm: number; offsetXMm: number; offsetYMm: number };
export const DEFAULT_PRINT_SETTINGS: PrintSettings = { kho: "50x40", perRow: 2, ...KHO_TEM["50x40"].macDinh };
// may = số đang dùng (khổ đang chọn); theoKho = khe / lệch đã chỉnh của từng khổ (đổi khổ thì lấy lại số của khổ đó).
type SoKho = { gapMm: number; offsetXMm: number; offsetYMm: number };
export type PrintSetup = { may: PrintSettings; goc: boolean; theoKho: Record<KhoTem, SoKho> };
const SETTINGS_KEY = "kho.temPrintSettings";
const SETTINGS_VER = 3;

export function loadPrintSetup(): PrintSetup {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (raw && typeof raw === "object" && raw.v === SETTINGS_VER) {
      const n = (v: unknown, def: number) => (typeof v === "number" && isFinite(v) ? v : def);
      const kho: KhoTem = laKhoTem(raw.kho) ? raw.kho : "50x40";
      const so = (o: Record<string, unknown> | undefined, k: KhoTem): SoKho => ({
        gapMm: n(o?.gapMm, KHO_TEM[k].macDinh.gapMm),
        offsetXMm: n(o?.offsetXMm, KHO_TEM[k].macDinh.offsetXMm),
        offsetYMm: n(o?.offsetYMm, KHO_TEM[k].macDinh.offsetYMm),
      });
      const cu = (raw.theoKho && typeof raw.theoKho === "object" ? raw.theoKho : {}) as Record<string, Record<string, unknown>>;
      const dang = so(raw, kho);
      return {
        may: { kho, perRow: raw.perRow === 1 ? 1 : 2, ...dang },
        goc: raw.goc === true,
        theoKho: { "50x40": kho === "50x40" ? dang : so(cu["50x40"], "50x40"), "70x52": kho === "70x52" ? dang : so(cu["70x52"], "70x52") },
      };
    }
  } catch {
    // không đọc được bộ nhớ trình duyệt — dùng mặc định
  }
  return { may: { ...DEFAULT_PRINT_SETTINGS }, goc: false, theoKho: { "50x40": { ...KHO_TEM["50x40"].macDinh }, "70x52": { ...KHO_TEM["70x52"].macDinh } } };
}

// Đổi khổ tem: cất khe / lệch của khổ đang dùng, lấy lại số đã chỉnh của khổ mới.
export function doiKhoTem(s: PrintSetup, kho: KhoTem): PrintSetup {
  if (s.may.kho === kho) return s;
  const { gapMm, offsetXMm, offsetYMm } = s.may;
  const theoKho = { ...s.theoKho, [s.may.kho]: { gapMm, offsetXMm, offsetYMm } };
  return { ...s, theoKho, may: { ...s.may, kho, ...theoKho[kho] } };
}

// Số đang dùng để in theo vị trí công tắc ("Gốc" = khe danh nghĩa của khổ đang chọn, không lệch).
export const settingsOf = (s: PrintSetup): PrintSettings =>
  s.goc ? { ...s.may, gapMm: KHO_TEM[s.may.kho].goc, offsetXMm: 0, offsetYMm: 0 } : s.may;
export const loadPrintSettings = (): PrintSettings => settingsOf(loadPrintSetup());

export function savePrintSetup(s: PrintSetup) {
  try {
    const { gapMm, offsetXMm, offsetYMm } = s.may;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...s.may, goc: s.goc, theoKho: { ...s.theoKho, [s.may.kho]: { gapMm, offsetXMm, offsetYMm } }, v: SETTINGS_VER }));
  } catch {
    // trình duyệt chặn bộ nhớ — chỉ mất phần ghi nhớ
  }
}

export function pageSizeMm(s: PrintSettings): { w: number; h: number } {
  const { w, h } = KHO_TEM[s.kho || "50x40"];
  return { w: Math.round((s.perRow * w + (s.perRow - 1) * s.gapMm) * 100) / 100, h };
}

// Xếp thứ tự in để các tem nằm CHUNG 1 hàng là các mã KHÁC NHAU (khi còn mã khác) — VD 1 mã in 2 tem thì 2 tem đó
// không nằm cạnh nhau. Giữ gần đúng thứ tự gốc: mỗi hàng lấy tem đầu hàng đợi, các ô còn lại lấy tem kế tiếp khác mã.
export function arrangeForPrint<T extends LabelData>(tems: T[], perRow: number): T[] {
  if (perRow < 2) return [...tems];
  const queue = [...tems];
  const out: T[] = [];
  while (queue.length) {
    const row = [queue.shift() as T];
    while (row.length < perRow && queue.length) {
      const idx = queue.findIndex((t) => !row.some((r) => r.labelCode === t.labelCode));
      row.push(queue.splice(idx < 0 ? 0 : idx, 1)[0]);
    }
    out.push(...row);
  }
  return out;
}

// In qua 1 iframe ẩn: trang in riêng chỉ có tem, khổ giấy đúng @page (Chrome dùng khổ này cho máy in tem / Lưu PDF).
export function printLabels(tems: LabelData[], s: PrintSettings, origin: string) {
  const ordered = arrangeForPrint(tems, s.perRow);
  printSvgs((barlow) => ordered.map((t) => svgTheoKho(barlow ? temLabelSvg(t, origin) : temLabelSvg(t, origin, FONT, false), s.kho)), s, "In tem SAP");
}

export function printKeLabels(kes: KeLabelData[], s: PrintSettings, origin: string) {
  printSvgs((barlow) => kes.map((k) => svgTheoKho(keLabelSvg(k, origin, barlow ? LABEL_FONT : FONT), s.kho)), s, "In tem kệ");
}

// @font-face của Barlow Condensed trong trang hiện tại (next/font) — chép vào trang in, đổi link phông thành link đầy đủ
// (trang in là iframe trống, link tương đối sẽ trỏ sai chỗ).
function labelFontCss(): string {
  let css = "";
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const r of Array.from(rules)) {
      if (r instanceof CSSFontFaceRule && r.style.getPropertyValue("font-family").replace(/["']/g, "").trim() === LABEL_FAMILY) {
        const base = sheet.href || document.baseURI;
        css += `${r.cssText.replace(/url\((["']?)([^"')]+)\1\)/g, (_m, _q, u: string) => `url("${new URL(u, base).href}")`)}\n`;
      }
    }
  }
  return css;
}

function printSvgs(make: (barlow: boolean) => string[], s: PrintSettings, title: string) {
  const svgs = make(true);
  if (!svgs.length) return;
  const { w, h } = pageSizeMm(s);
  const pagesHtml = (list: string[]) => {
    const pages: string[] = [];
    for (let i = 0; i < list.length; i += s.perRow) {
      pages.push(`<div class="page"><div class="row">${list.slice(i, i + s.perRow).join("")}</div></div>`);
    }
    return pages.join("");
  };
  const fontCss = labelFontCss();
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
${fontCss}
@page { size: ${w}mm ${h}mm; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
.page { width: ${w}mm; height: ${h}mm; position: relative; overflow: hidden; break-after: page; page-break-after: always; }
.page:last-child { break-after: auto; page-break-after: auto; }
.row { position: absolute; left: ${s.offsetXMm}mm; top: ${s.offsetYMm}mm; display: flex; gap: ${s.gapMm}mm; }
svg { display: block; flex: none; }
</style></head><body>${pagesHtml(svgs)}</body></html>`;

  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
  document.body.appendChild(frame);
  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  if (!win || !doc) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  const cleanup = () => setTimeout(() => frame.remove(), 1000);
  win.addEventListener("afterprint", cleanup, { once: true });
  // Đợi phông Barlow tải xong trong trang in (tối đa 4 giây) — cả 700 (mã, PANTONE) lẫn 600 (tên vật tư); không có phông
  // thì in bằng phông hệ thống, bỏ nét vẽ thêm.
  const specs = [`700 12px "${LABEL_FAMILY}"`, `600 12px "${LABEL_FAMILY}"`];
  const fontReady = fontCss
    ? Promise.race([
        Promise.all(specs.map((spec) => doc.fonts.load(spec, "P12ST1CO75 ZY-SH2906 WP"))).then(() => specs.every((spec) => doc.fonts.check(spec, "P12ST1CO75"))).catch(() => false),
        new Promise<boolean>((r) => setTimeout(() => r(false), 4000)),
      ])
    : Promise.resolve(false);
  fontReady.then((ok) => {
    if (!ok) doc.body.innerHTML = pagesHtml(make(false));
    setTimeout(() => {
      win.focus();
      win.print();
      // Phòng trình duyệt không bắn afterprint — gỡ iframe sau 2 phút.
      setTimeout(() => frame.isConnected && frame.remove(), 120000);
    }, 250);
  });
}
