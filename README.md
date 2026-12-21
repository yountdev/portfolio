<div align="center">

<a href="https://yount.dev">
  <img src="public/og-image.png" alt="Matt Yount — IT support & web development, alongside a topographic wireframe terrain" width="720">
</a>

# yount.dev

Personal portfolio and case studies for **Matt Yount**: web design, front-end builds, and IT support.

**[Visit the live site &rarr;](https://yount.dev)**

[![Website](https://img.shields.io/website?url=https%3A%2F%2Fyount.dev&up_message=online&down_message=offline&label=yount.dev&style=flat)](https://yount.dev)
[![Astro](https://img.shields.io/badge/Astro-7-BC52EE?logo=astro&logoColor=white)](https://astro.build)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Cloudflare Pages](https://img.shields.io/badge/Hosted_on-Cloudflare_Pages-F38020?logo=cloudflarepages&logoColor=white)](https://pages.cloudflare.com)
[![CI](https://github.com/yountdev/portfolio/actions/workflows/ci.yml/badge.svg)](https://github.com/yountdev/portfolio/actions/workflows/ci.yml)

</div>

## About

A fast, fully static site: one homepage and a case study page for each project I've shipped. An interactive terrain maps the five highest-ranked projects using WebGL2 with a row-by-row Canvas 2D fallback. The project list, case studies, and contact details work without JavaScript.

## Lighthouse

Scores for [yount.dev](https://yount.dev), measured by a GitHub Action after every deploy and on the 1st of each month (one run per page, median of 3 when a score is out of line with recent runs, averaged across the homepage and every visible project page, mobile defaults):

[![Performance](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fyountdev%2Fportfolio%2Flighthouse%2Fperformance.json)](https://github.com/yountdev/portfolio/actions/workflows/lighthouse.yml)
[![Accessibility](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fyountdev%2Fportfolio%2Flighthouse%2Faccessibility.json)](https://github.com/yountdev/portfolio/actions/workflows/lighthouse.yml)
[![Best Practices](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fyountdev%2Fportfolio%2Flighthouse%2Fbest-practices.json)](https://github.com/yountdev/portfolio/actions/workflows/lighthouse.yml)
[![SEO](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fyountdev%2Fportfolio%2Flighthouse%2Fseo.json)](https://github.com/yountdev/portfolio/actions/workflows/lighthouse.yml)

The same Action tests each project's live site, and each case study shows those scores in its "How fast is it?" section.

## Tech stack

| Layer       | Used                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------- |
| Framework   | [Astro](https://astro.build) 7, static output                                                     |
| Styling     | [Tailwind CSS](https://tailwindcss.com) 4 with the Typography plugin                              |
| Content     | [MDX](https://mdxjs.com) case studies in an Astro content collection, validated with a Zod schema |
| Images      | `astro:assets` for responsive, optimized images                                                   |
| Code blocks | Shiki (One Dark Pro)                                                                              |
| Hosting     | [Cloudflare Pages](https://pages.cloudflare.com), deployed from `main`                            |

## Projects featured

Each case study lives in `src/content/projects/` and covers what the site needed to do, what was hard, how it was built, and how fast it is.

| Project                                                                  | Year | What it is                                                                                                                                        |
| ------------------------------------------------------------------------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Lot Legends](https://lotlegends.us)                                     | 2025 | Single-page site for a local lawn and land maintenance business, built around a spam-checked quote form and easy-to-edit service lists            |
| [Alyson Nicole Photography](https://alysonnicole.photography)            | 2023 | Logo and photo portfolio for a local photographer, with a responsive mosaic gallery and build-time image compression that loads in under a second |
| [Hernando Votes Newsletter](https://hcsoe-newsletter-project.vercel.app) | 2022 | Bilingual newsletter site replacing a county PDF with calculated voter stats, interactive charts, and a no-JavaScript fallback                    |
| [King of Hearts Studios](https://king-of-hearts.vercel.app)              | 2024 | One-page home for a college podcast with an auto-updating YouTube playlist, zero custom JavaScript, and a fast mobile load                        |
| [Pools By Trinity](https://pools-by-trinity.vercel.app)                  | 2019 | Multi-page site for a family-owned pool builder, my first paid client project, along with notes on what I'd change today                          |

## Getting started

You need Node.js 22 or newer (Cloudflare Pages builds with Node 24).

```sh
npm install
npm run dev       # dev server at http://localhost:4321
npm run build     # static build to ./dist
npm run preview   # serve the production build locally
npm run lint      # Biome: lint, format and import order
npm run format    # Biome: apply formatting
npm run check     # astro check (types)
```

## Project structure

```text
src/
  content/projects/   MDX case studies (one file per project)
  content.config.ts   Zod schema for project front matter
  components/         Header, Footer, Head, Terrain, ProjectCard, and Lighthouse
  layouts/            Page shell
  lib/                Project ordering, WebGL2/Canvas 2D terrain renderer (terrain.ts), and Lighthouse/status helpers shared with scripts/
  pages/              Homepage, /performance, /status, 404, and /projects/[slug]
  styles/             Global CSS and @font-face files
  assets/             Project cover images and performance screenshots
public/               Favicons, web manifest, social image, fonts
```

To add a project, drop a new `.mdx` file in `src/content/projects/` with the front matter the schema asks for (`title`, `year`, `description`, `url`, `cover`, `tags`). Set `rank` to control its order on the homepage, or `hidden: true` to keep it off the site. Set `archived: true` for a site that is no longer online: `url` then points to a preserved copy, the card and case study say so, and it is left out of uptime and Lighthouse tracking.

## Fonts

- **Funnel Display** (headlines) and **Funnel Sans** (body) are under the SIL Open Font License and are included in `public/fonts/` as Latin-subset variable WOFF2 files.
