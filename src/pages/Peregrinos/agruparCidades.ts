import { MapPoint } from "./api";

export interface GrupoDeEstado {
  uf: string;
  nome: string;
  total: number;
  pontos: MapPoint[];
}

const ESTADOS: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará",
  DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso",
  MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná",
  PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo",
  SE: "Sergipe", TO: "Tocantins",
};

const semAcento = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/**
 * Cidades por estado, tudo em ordem alfabética; "outras cidades" fica no fim.
 * A busca acha pelo nome da cidade ou do estado, com ou sem acento.
 */
export function agruparPorEstado(pontos: readonly MapPoint[], busca = ""): GrupoDeEstado[] {
  const termo = semAcento(busca);
  const ufs = Array.from(new Set(pontos.map(p => p.state)));
  return ufs
    .map(uf => {
      const nome = ESTADOS[uf] ?? uf;
      const estadoBate = semAcento(nome).includes(termo) || uf.toLowerCase() === termo;
      const doEstado = pontos
        .filter(p => p.state === uf)
        .filter(p => estadoBate || (!p.approximate && semAcento(p.city).includes(termo)))
        .sort(
          (a, b) =>
            Number(a.approximate) - Number(b.approximate) || a.city.localeCompare(b.city, "pt-BR")
        );
      return { uf, nome, total: doEstado.reduce((n, p) => n + p.count, 0), pontos: doEstado };
    })
    .filter(grupo => grupo.pontos.length > 0)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
