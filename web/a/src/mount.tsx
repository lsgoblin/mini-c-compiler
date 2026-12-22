import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Host } from "../../../docs/projects/contract.ts";

/** 把 React 面板挂到 Host 提供的容器中，返回卸载函数。 */
export function mountReact(
  root: HTMLElement,
  host: Host,
  render: (host: Host) => ReactNode,
): () => void {
  root.replaceChildren();
  const reactRoot = createRoot(root);
  reactRoot.render(render(host));
  return () => {
    reactRoot.unmount();
  };
}
