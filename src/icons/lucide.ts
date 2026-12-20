import { icons } from "@iconify-json/lucide";

export default async function lucide(name: string) {
  const icon = icons.icons[name as keyof typeof icons.icons];
  if (!icon) {
    throw new Error(`[astro-icon] Unknown Lucide icon "${name}"`);
  }
  const width = icon.width ?? icons.width ?? 24;
  const height = icon.height ?? icons.height ?? 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${icon.body}</svg>`;
}
