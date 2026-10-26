import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const projectCollection = defineCollection({
  loader: glob({ pattern: "**/*.mdx", base: "./src/content/projects" }),
  schema: ({ image }) =>
    z.object({
      year: z.number(),
      title: z.string(),
      description: z.string(),
      // Lower ranks are shown first and larger on the homepage
      rank: z.number().optional(),
      // Short labels shown on the homepage cards
      tags: z.array(z.string()).default([]),
      nick: z.string(),
      url: z.string().url(),
      cover: image(),
      // Extra screenshots shown under the cover: a wide detail view, then a phone view
      gallery: z
        .array(z.object({ image: image(), alt: z.string() }))
        .default([]),
      // True when `url` points to an archive instead of the live site
      archived: z.boolean().default(false),
      hidden: z.boolean().optional(),
    }),
});

export const collections = {
  projects: projectCollection,
};
