import { z, defineCollection } from "astro:content";

const projectCollection = defineCollection({
  type: "content",
  schema: ({ image }) =>
    z.object({
      year: z.number(),
      title: z.string(),
      nick: z.string(),
      url: z.string().url(),
      cover: image(),
      hidden: z.boolean().optional(),
    }),
});

export const collections = {
  projects: projectCollection,
};
