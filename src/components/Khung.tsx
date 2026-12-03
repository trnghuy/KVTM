// Khung và ô nhập dùng chung cho trang đăng nhập, khởi tạo, tài khoản.
export const NUT = "min-h-11 rounded-xl bg-[#006838] px-4 text-[15px] font-semibold text-white hover:bg-[#00552e] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#006838]/30 disabled:opacity-60";
export const NUT_PHU = "min-h-10 rounded-lg border border-[#C9D4CD] bg-white px-3 text-[14px] font-medium text-[#26302B] hover:bg-[#F2F7F4]";

export function O({ nhan, ...p }: { nhan: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-[14px] font-medium">
      {nhan}
      <input {...p} className="mt-1 block min-h-11 w-full rounded-xl border border-[#AEBBB3] bg-white px-3 text-[16px] outline-none focus:border-[#006838] focus:ring-4 focus:ring-[#006838]/15" />
    </label>
  );
}
export function KhungNho({ tieuDe, children }: { tieuDe: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#EDF0EC] p-4">
      <div className="w-full max-w-[400px] rounded-2xl border border-[#E1E6E3] bg-white p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/tbs-logo.png" alt="TBS Group" className="h-10 w-auto" />
        <h1 className="mb-4 mt-5 text-[22px] font-bold">{tieuDe}</h1>
        {children}
      </div>
    </main>
  );
}
