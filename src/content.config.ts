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
      hidden: z.boolean().optional(),
    }),
});

export const collections = {
  projects: projectCollection,
};
