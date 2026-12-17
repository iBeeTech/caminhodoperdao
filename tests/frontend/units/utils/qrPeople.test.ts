/**
 * Quem aparece na página /meu-qr: titular e dependentes, cada um com o seu QR.
 */

import { OWNER_PERSON, SavedQr } from "../../../../src/utils/checkin/myQrCache";
import { dependentQrs, peopleFrom } from "../../../../src/utils/checkin/qrPeople";
import type { Dependent, MyDependents } from "../../../../src/pages/Peregrino/dependentesApi";

const EMAIL = "maria@exemplo.com";

function owner(extra: Partial<SavedQr> = {}): SavedQr {
  return {
    email: EMAIL,
    personId: OWNER_PERSON,
    token: "0123456789abcdef0123456789abcdef",
    name: "Maria de Souza",
    registrationNumber: "001-2027-Q",
    walk: "quaresma",
    walkLabel: "Caminhada Quaresmal",
    eventYear: 2027,
    savedAt: 1,
    imageDataUrl: null,
    ...extra,
  };
}

function dep(id: string, name: string, status: "PAID" | "PENDING" | "CANCELED" | null, token: string | null): Dependent {
  return {
    id,
    name,
    registration:
      status === null
        ? null
        : {
            id: `reg-${id}`,
            status,
            registrationNumber: status === "PAID" ? `00${id.length}-2027-Q` : null,
            sleepAtMonastery: false,
            createdAt: "",
            paidAt: null,
            payment: null,
            checkinToken: token,
            transfer: null,
          },
  } as unknown as Dependent;
}

function deps(list: Dependent[]): MyDependents {
  return {
    eventYear: 2027,
    walk: "quaresma",
    walkLabel: "Caminhada Quaresmal",
    dependents: list,
  } as unknown as MyDependents;
}

describe("pessoas da página /meu-qr", () => {
  it("só dependentes pagos e com token têm QR", () => {
    const list = dependentQrs(
      EMAIL,
      deps([
        dep("a", "Ana", "PAID", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
        dep("b", "Bia", "PENDING", null),
        dep("c", "Caio", "PAID", null),
        dep("d", "Duda", "CANCELED", null),
        dep("e", "Edu", null, null),
      ]),
      7
    );
    expect(list).toEqual([
      expect.objectContaining({
        email: EMAIL,
        personId: "a",
        name: "Ana",
        token: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        walkLabel: "Caminhada Quaresmal",
        eventYear: 2027,
        savedAt: 7,
        imageDataUrl: null,
      }),
    ]);
  });

  it("titular primeiro, depois os dependentes", () => {
    const people = peopleFrom({
      ownerQr: owner(),
      keepSavedOwner: false,
      ownerEmail: EMAIL,
      deps: deps([dep("a", "Ana", "PAID", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")]),
      saved: [],
    });
    expect(people.map((p) => p.personId)).toEqual([OWNER_PERSON, "a"]);
  });

  it("titular sem inscrição paga: só os dependentes", () => {
    const people = peopleFrom({
      ownerQr: null,
      keepSavedOwner: false,
      ownerEmail: EMAIL,
      deps: deps([dep("a", "Ana", "PAID", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")]),
      saved: [owner({ imageDataUrl: "x" })],
    });
    expect(people.map((p) => p.personId)).toEqual(["a"]);
  });

  it("titular pago sem token agora: mantém a cópia guardada dele", () => {
    const saved = owner({ imageDataUrl: "x" });
    const people = peopleFrom({ ownerQr: null, keepSavedOwner: true, ownerEmail: EMAIL, deps: deps([]), saved: [saved] });
    expect(people).toEqual([saved]);
  });

  it("lista de dependentes não veio: usa os dependentes guardados", () => {
    const savedDep = owner({ personId: "a", name: "Ana", imageDataUrl: "x" });
    const people = peopleFrom({
      ownerQr: owner(),
      keepSavedOwner: false,
      ownerEmail: EMAIL,
      deps: null,
      saved: [owner({ imageDataUrl: "velho" }), savedDep],
    });
    expect(people.map((p) => [p.personId, p.imageDataUrl])).toEqual([
      [OWNER_PERSON, null],
      ["a", "x"],
    ]);
  });

  it("lista de dependentes veio vazia: dependentes guardados não aparecem", () => {
    const people = peopleFrom({
      ownerQr: null,
      keepSavedOwner: false,
      ownerEmail: EMAIL,
      deps: deps([]),
      saved: [owner({ personId: "a", name: "Ana" })],
    });
    expect(people).toEqual([]);
  });
});
