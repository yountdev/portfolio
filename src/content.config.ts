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
      // Short labels shown on project cards and case studies
      tags: z.array(z.string()).default([]),
      url: z.url(),
      // Extra pages audited by Lighthouse besides url
      lighthouseUrls: z.array(z.url()).default([]),
      // Names for lighthouseUrls, in order, shown on /performance
      lighthouseLabels: z.array(z.string()).default([]),
      cover: image(),
      hidden: z.boolean().optional(),
      // No longer online: url is a preserved copy and is not monitored
      archived: z.boolean().optional(),
    }),
});

export const collections = {
  projects: projectCollection,
};
