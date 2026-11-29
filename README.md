<div align="center">

<a href="https://yount.dev">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.png">
    <img src="docs/hero-light.png" alt="Hi, I'm Matt." width="300">
  </picture>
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

A fast, fully static site: one homepage and a case study page for each project I've shipped. It ships almost no JavaScript, uses CSS for its motion, and optimizes images at build time.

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

| Project                                                                  | Year | What it is                                                                                         |
| ------------------------------------------------------------------------ | ---- | -------------------------------------------------------------------------------------------------- |
| [Lot Legends](https://lotlegends.us)                                     | 2025 | A single-page site for a land maintenance business, built to turn visitors into quote requests     |
| [Alyson Nicole Photography](https://alysonnicole.photography)            | 2023 | A fast, image-heavy portfolio with a mosaic gallery, price list, and email contact form            |
| [Hernando Votes Newsletter](https://hcsoe-newsletter-project.vercel.app) | 2022 | A bilingual newsletter site that turns live election data into charts and stats                    |
| [King of Hearts Studios](https://king-of-hearts.vercel.app)              | 2024 | A one-page home for a student-run podcast, with every platform and the latest episode in one place |
| [Pools By Trinity](https://pools-by-trinity.vercel.app)                  | 2019 | My first paid project: a website for a local pool company                                          |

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
  components/         ProjectCard and shared pieces
  layouts/            Page shell
  pages/              Homepage, 404, and /projects/[slug]
  styles/             Global CSS and @font-face files
  assets/             Project cover images and performance screenshots
public/               Favicons, web manifest, social image, fonts
```

To add a project, drop a new `.mdx` file in `src/content/projects/` with the front matter the schema asks for (`title`, `year`, `description`, `url`, `cover`, `tags`). Set `rank` to control its order on the homepage, or `hidden: true` to keep it off the site.

## Fonts

- **Funnel Display** (headlines) and **Funnel Sans** (body) are under the SIL Open Font License and are included in `public/fonts/` as Latin-subset variable WOFF2 files.
- **Source Serif 4** is under the SIL Open Font License and is included in `public/fonts/`.
