import mdx from "@astrojs/mdx";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import rehypeTocReturn from "./src/lib/rehype-toc-return.mjs";

export default defineConfig({
  site: "https://yount.dev",
  markdown: {
    rehypePlugins: [rehypeTocReturn],
    shikiConfig: {
      theme: "one-dark-pro",
    },
  },
  integrations: [mdx()],
  vite: {
    plugins: [tailwindcss()],
  },
});
