module.exports = {
  theme: {
    extend: {
      colors: {
        accent: "var(--accent)",
        ink: "var(--ink)",
        surface: "var(--surface)",
        line: "var(--line)",
        "line-strong": "var(--line-strong)",
        fg: "var(--fg)",
        "fg-muted": "var(--fg-muted)",
        "fg-subtle": "var(--fg-subtle)",
      },
      fontFamily: {
        sans: ['"Funnel Sans"', "system-ui", "sans-serif"],
        header: ['"Funnel Display"', "system-ui", "sans-serif"],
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
