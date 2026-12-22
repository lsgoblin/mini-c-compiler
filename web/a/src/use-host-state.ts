import { useEffect, useState } from "react";
import type { Host, State } from "../../../docs/projects/contract.ts";

export function useHostState(host: Host): Readonly<State> {
  const [state, setState] = useState<Readonly<State>>(() => host.get());

  useEffect(() => {
    setState(host.get());
    return host.subscribe(setState);
  }, [host]);

  return state;
}
