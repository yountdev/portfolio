# yount.dev

Personal portfolio for Matt Yount, built with [Astro](https://astro.build) and [Tailwind CSS](https://tailwindcss.com).

```
npm install
npm run dev     # local dev server
npm run build   # static build to ./dist
npm run format  # prettier
```

Projects live in `src/content/projects/` as MDX files.

## Fonts

Clash Display and Clash Grotesk are from [Fontshare](https://www.fontshare.com/) under the ITF Free Font License, which allows self-hosting but not redistributing the files, so they aren't in this repo. `npm run dev` and `npm run build` download the official Variable files from Fontshare into `public/fonts/` when they're missing. If Fontshare is unavailable, the script falls back to a private R2 bucket when `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` are set (`R2_FONTS_BUCKET` defaults to `fonts`).
