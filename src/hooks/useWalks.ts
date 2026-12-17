import React from "react";
import { WALKS, WalkInfo } from "../data/walks";
import { NEXT_EDITION, editionNumber } from "../data/editions";
import { ServerWalk, mergeServerWalks } from "../data/walksMerge";

/**
 * As caminhadas como o `/admin/caminhadas` deixou, com o texto do código como
 * primeira pintura e como reserva se `/api/walks` falhar.
 *
 * Uma chamada só por carregamento de página: a home, a estrada das edições e
 * as medalhas leem a mesma resposta.
 */
let pending: Promise<ServerWalk[] | null> | null = null;

function fetchServerWalks(): Promise<ServerWalk[] | null> {
  if (!pending) {
    pending = fetch("/api/walks")
      .then(res => (res.ok ? (res.json() as Promise<{ walks?: ServerWalk[] }>) : null))
      .then(data => (data && Array.isArray(data.walks) ? data.walks : null))
      .catch(() => null)
      .then(result => {
        // Falhou: deixa tentar de novo na próxima tela.
        if (result === null) pending = null;
        return result;
      });
  }
  return pending;
}

function useServerWalks(): ServerWalk[] | null {
  const [walks, setWalks] = React.useState<ServerWalk[] | null>(null);
  React.useEffect(() => {
    let active = true;
    fetchServerWalks().then(result => {
      if (active && result) setWalks(result);
    });
    return () => {
      active = false;
    };
  }, []);
  return walks;
}

export function useWalks(): WalkInfo[] {
  const server = useServerWalks();
  return React.useMemo(() => (server ? mergeServerWalks(WALKS, server) : WALKS), [server]);
}

export interface NextEdition {
  year: number;
  number: number;
  /** "01/08/2027" */
  date: string;
  isoDate: string;
}

/**
 * A próxima caminhada de AGOSTO (a estrada e as medalhas contam edições de
 * agosto). Do `/admin/caminhadas` quando houver; senão, `NEXT_EDITION`.
 */
export function useNextEdition(): NextEdition {
  const walks = useWalks();
  const agosto = walks.find(walk => walk.key === "agosto")?.next;
  if (!agosto?.isoDate) return NEXT_EDITION;
  const [y, m, d] = agosto.isoDate.split("-");
  return {
    year: agosto.year,
    number: editionNumber(agosto.year),
    date: `${d}/${m}/${y}`,
    isoDate: agosto.isoDate,
  };
}
