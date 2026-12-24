import { createRoot, type Root } from "react-dom/client";

/** A React root without a DOM, for components that render nothing. */
export function openTestRoot(): Root {
  const document = {
    nodeType: 9,
    addEventListener() {},
    defaultView: { HTMLIFrameElement: class {} },
  };
  return createRoot({
    nodeType: 1,
    nodeName: "DIV",
    tagName: "DIV",
    ownerDocument: document,
    addEventListener() {},
  } as unknown as Element);
}
