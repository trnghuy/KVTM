/** @type {import('next').NextConfig} */
export default {
  output: "export", // ra thư mục out/ gồm file tĩnh, máy chủ (worker/index.js) phục vụ
  images: { unoptimized: true },
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
};
