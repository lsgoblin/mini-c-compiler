import { createRoot } from "react-dom/client";
import { createElement } from "react";
import type { Service, Slots } from "../../../shared/contract.ts";
import { freshFiles } from "./defaults.ts";
import { createHost } from "./host.ts";
import { Workbench } from "./workbench.tsx";

export const start = (
  root: HTMLElement,
  service: Service,
  slots: Slots,
  integrated = false,
) => {
  if (!(root instanceof HTMLElement)) {
    throw new TypeError("start(root, service, slots): root must be an HTMLElement");
  }
  const host = createHost(service, freshFiles());
  const reactRoot = createRoot(root);
  reactRoot.render(createElement(Workbench, { host, slots, integrated }));
  return () => reactRoot.unmount();
};
