module.exports = {
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}"],
  theme: {
    fontFamily: {
      sans: ["Clash Grotesk"],
      header: ["Clash Display"],
      script: ["Sharpie"],
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
