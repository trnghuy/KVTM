/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["Be Vietnam Pro", "Outfit", "system-ui", "sans-serif"], mono: ["Space Grotesk", "monospace"] },
      colors: { canvas: "#f8f7f5", ink: "#1a1a1a" },
    },
  },
  plugins: [],
};
