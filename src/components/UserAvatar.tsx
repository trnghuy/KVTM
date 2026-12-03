// Ô tròn chữ viết tắt của họ tên.
export default function UserAvatar({ name = "?" }: { src?: string | null; name?: string; size?: string }) {
  const p = name.trim().split(/\s+/).filter(Boolean);
  const chu = p.length > 1 ? p[0][0] + p[p.length - 1][0] : (p[0] || "?").slice(0, 2);
  return (
    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#006838] text-[13px] font-semibold text-white">
      {chu.toUpperCase()}
    </span>
  );
}
