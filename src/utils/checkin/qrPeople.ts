import type { MyDependents } from "../../pages/Peregrino/dependentesApi";
import { OWNER_PERSON, SavedQr } from "./myQrCache";

/**
 * Quem aparece na página /meu-qr: o titular e os dependentes que ele
 * inscreveu (migration 046), cada um com o seu QR.
 */

/** Os dependentes com inscrição paga e QR, no formato da cópia guardada. */
export function dependentQrs(email: string, deps: MyDependents, now = Date.now()): SavedQr[] {
  return deps.dependents.flatMap((dep) => {
    const reg = dep.registration;
    if (reg?.status !== "PAID" || !reg.checkinToken) return [];
    return [
      {
        email,
        personId: dep.id,
        token: reg.checkinToken,
        name: dep.name,
        registrationNumber: reg.registrationNumber,
        walk: deps.walk,
        walkLabel: deps.walkLabel,
        eventYear: deps.eventYear,
        savedAt: now,
        imageDataUrl: null,
      },
    ];
  });
}

/**
 * Junta o titular e os dependentes do que o servidor respondeu, titular primeiro.
 *
 * - `ownerQr`: o QR do titular, quando a inscrição dele está paga.
 * - `keepSavedOwner`: titular pago, mas sem token nesta resposta (falha
 *   passageira): a cópia guardada dele continua aparecendo.
 * - `deps === null`: a lista de dependentes não veio (falha só nela); os QRs
 *   deles guardados no celular continuam valendo.
 */
export function peopleFrom(input: {
  ownerQr: SavedQr | null;
  keepSavedOwner: boolean;
  ownerEmail: string;
  deps: MyDependents | null;
  saved: SavedQr[];
}): SavedQr[] {
  const { ownerQr, keepSavedOwner, ownerEmail, deps, saved } = input;
  const people: SavedQr[] = [];
  if (ownerQr) people.push(ownerQr);
  else if (keepSavedOwner) {
    const savedOwner = saved.find((q) => q.personId === OWNER_PERSON);
    if (savedOwner) people.push(savedOwner);
  }
  if (deps) people.push(...dependentQrs(ownerEmail, deps));
  else people.push(...saved.filter((q) => q.personId !== OWNER_PERSON));
  return people;
}
