import React from "react";

/** O que `GET /api/registration/info` diz da caminhada em andamento. */
export interface RegistrationInfo {
  walkLabel: string;
  opensAt: number;
  closesAt: number | null;
  isClosed: boolean;
  priceCents: number | null;
  spots: number | null;
  paymentDeadlineHours: number;
}

/** Regras da inscrição como o `/admin/caminhadas` deixou; `null` sem resposta. */
export function useRegistrationInfo(): RegistrationInfo | null {
  const [info, setInfo] = React.useState<RegistrationInfo | null>(null);
  React.useEffect(() => {
    let active = true;
    fetch("/api/registration/info")
      .then(res => (res.ok ? (res.json() as Promise<RegistrationInfo>) : null))
      .then(data => {
        if (active && data) setInfo(data);
      })
      .catch(() => undefined); // Sem resposta, a tela omite datas e valor.
    return () => {
      active = false;
    };
  }, []);
  return info;
}
