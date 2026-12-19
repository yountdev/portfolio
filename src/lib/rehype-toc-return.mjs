// Adds "↑ Contents" links before each h2 after the first, and at the end,
// so the mobile case study layout never shifts after load.
const returnLink = () => ({
  type: "element",
  tagName: "a",
  properties: {
    href: "#contents",
    className: ["toc-return", "not-prose", "meta"],
  },
  children: [
    {
      type: "element",
      tagName: "span",
      properties: { ariaHidden: "true" },
      children: [{ type: "text", value: "\u2191" }],
    },
    { type: "text", value: " Contents" },
  ],
});

export default function rehypeTocReturn() {
  return (tree) => {
    let seen = 0;
    const walk = (node) => {
      if (!Array.isArray(node.children)) return;
      const out = [];
      for (const child of node.children) {
        if (child.type === "element" && child.tagName === "h2") {
          if (seen > 0) out.push(returnLink());
          seen++;
        }
        walk(child);
        out.push(child);
      }
      node.children = out;
    };
    walk(tree);
    if (seen > 0) tree.children.push(returnLink());
  };
}
