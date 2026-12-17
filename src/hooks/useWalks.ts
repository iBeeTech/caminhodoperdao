import React from "react";
import { WALKS, WalkInfo } from "../data/walks";
import { ServerWalk, mergeServerWalks } from "../data/walksMerge";

/**
 * As caminhadas da home: o texto do código (`src/data/walks.ts`) na primeira
 * pintura e, quando `/api/walks` responde, as datas e vagas do
 * `/admin/caminhadas` por cima. Falhou a chamada: fica o texto do código.
 */
export function useWalks(): WalkInfo[] {
  const [walks, setWalks] = React.useState<WalkInfo[]>(WALKS);

  React.useEffect(() => {
    let active = true;
    fetch("/api/walks")
      .then(res => (res.ok ? (res.json() as Promise<{ walks?: ServerWalk[] }>) : null))
      .then(data => {
        if (active && data && Array.isArray(data.walks)) {
          setWalks(mergeServerWalks(WALKS, data.walks));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return walks;
}
