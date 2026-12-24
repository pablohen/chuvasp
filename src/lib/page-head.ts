/** A page's own title and description, over the root's. */
export const pageHead = (name: string, description: string) => {
  const title = `${name} · ChuvaSP`;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
  };
};
