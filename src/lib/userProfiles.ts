// Người đang đăng nhập web (nhớ ở trình duyệt để hiện tên). Quyền thật do máy chủ kiểm ở mỗi lần gọi API.
export type NguoiDung = { empCode: string; name: string; title: string; department: string; quanTri: boolean; avatar?: string };
const KEY = "kho.nguoiDung";

export function getCurrentUser(): NguoiDung | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
}
export function setCurrentUser(u: NguoiDung | null) {
  try {
    if (u) localStorage.setItem(KEY, JSON.stringify(u));
    else localStorage.removeItem(KEY);
  } catch {}
}
export function logoutUserProfile() {
  setCurrentUser(null);
  fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => {});
}
export async function goiApi(duong: string, body?: unknown) {
  const r = await fetch(
    `/api/auth${duong}`,
    body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
  );
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.message || `Lỗi máy chủ (${r.status})`), { status: r.status });
  return j;
}
// Hỏi máy chủ phiên còn hiệu lực không; hết hạn thì sang trang đăng nhập rồi quay lại đúng trang đang mở.
export async function canDangNhap(): Promise<NguoiDung | null> {
  try {
    const { user } = await goiApi("/me");
    setCurrentUser(user);
    return user;
  } catch (e) {
    if ((e as { status?: number }).status !== 401) throw e;
    setCurrentUser(null);
    window.location.replace(`/login?ve=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    return null;
  }
}
