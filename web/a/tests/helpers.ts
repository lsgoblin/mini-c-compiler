import { act } from "@testing-library/react";
import type { Host, Mount } from "../../../docs/projects/contract.ts";

export async function mountPanel(mount: Mount, host: Host) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let unmount: (() => void) | undefined;

  await act(async () => {
    unmount = mount(container, host);
  });

  return {
    container,
    unmount: async () => {
      await act(async () => {
        unmount?.();
      });
      container.remove();
    },
  };
}
