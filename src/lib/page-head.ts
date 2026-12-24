import { SITE_URL } from "./site";

/** The address that search engines should keep, whatever its query. */
export const canonical = (path: string) => ({
  rel: "canonical",
  href: SITE_URL + path,
});

/**
 * A page's own title and description, over the root's. `path` is for
 * its canonical link.
 */
export const pageHead = (name: string, description: string, path: string) => {
  const title = `${name} · ChuvaSP`;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
    links: [canonical(path)],
  };
};
