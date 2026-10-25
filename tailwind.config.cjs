module.exports = {
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}"],
  theme: {
    extend: {
      colors: {
        accent: "var(--accent)",
        ink: "var(--ink)",
      },
      fontFamily: {
        sans: ['"Clash Grotesk"', "system-ui", "sans-serif"],
        text: ['"Source Serif 4"', "Georgia", "serif"],
        header: ['"Clash Display"', "system-ui", "sans-serif"],
      },
      typography: {
        quoteless: {
          css: {
            "blockquote p:first-of-type::before": { content: "none" },
            "blockquote p:first-of-type::after": { content: "none" },
          },
        },
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
