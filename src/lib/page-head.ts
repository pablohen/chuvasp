import { SITE_URL } from "./site";

/**
 * A page's own title and description, over the root's. With its `path`, also
 * the address that search engines should keep.
 */
export const pageHead = (name: string, description: string, path?: string) => {
  const title = `${name} · ChuvaSP`;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
    ...(path && { links: [{ rel: "canonical", href: SITE_URL + path }] }),
  };
};
