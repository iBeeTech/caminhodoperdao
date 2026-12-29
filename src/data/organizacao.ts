/**
 * Quem responde pelo Caminho do Perdão perante a lei (o "controlador" dos
 * dados, na LGPD). Copie nome e CNPJ exatamente como estão no cartão CNPJ.
 * Vazios, a linha do CNPJ não aparece em lugar nenhum.
 */
export interface Organizacao {
  razaoSocial: string;
  cnpj: string;
  email: string;
  telefone: string;
}

export const ORGANIZACAO: Organizacao = {
  razaoSocial: "",
  cnpj: "",
  email: "caminhadadoperdaoassis@gmail.com",
  telefone: "(16) 3017-0571",
};

/** "Associação Tal · CNPJ 00.000.000/0001-00", ou null enquanto faltar o CNPJ. */
export function identificacao(org: Organizacao = ORGANIZACAO): string | null {
  if (!org.cnpj) return null;
  return [org.razaoSocial, `CNPJ ${org.cnpj}`].filter(Boolean).join(" · ");
}

/** Confere os dois dígitos finais. Vale para o CNPJ com letras (desde 07/2026). */
export function cnpjValido(cnpj: string): boolean {
  const limpo = cnpj.toUpperCase().replace(/[.\-/\s]/g, "");
  if (!/^[0-9A-Z]{12}\d{2}$/.test(limpo) || /^(.)\1+$/.test(limpo)) return false;
  const digito = (base: string): number => {
    const soma = Array.from(base)
      .reverse()
      .reduce((total, ch, i) => total + (ch.charCodeAt(0) - 48) * (2 + (i % 8)), 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = digito(limpo.slice(0, 12));
  return limpo.endsWith(`${d1}${digito(limpo.slice(0, 12) + d1)}`);
}
