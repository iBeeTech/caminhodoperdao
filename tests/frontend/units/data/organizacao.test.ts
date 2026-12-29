import { ORGANIZACAO, cnpjValido, identificacao } from "../../../../src/data/organizacao";

it("confere os dígitos do CNPJ, com números ou com letras", () => {
  expect(cnpjValido("11.222.333/0001-81")).toBe(true);
  expect(cnpjValido("12.ABC.345/01DE-35")).toBe(true);
  expect(cnpjValido("11.222.333/0001-82")).toBe(false);
  expect(cnpjValido("00.000.000/0000-00")).toBe(false);
});

it("o CNPJ publicado, quando preenchido, é válido e vem com o nome", () => {
  const { cnpj, razaoSocial } = ORGANIZACAO;
  expect(cnpj === "" || (cnpjValido(cnpj) && razaoSocial !== "")).toBe(true);
});

it("sem CNPJ, a linha não aparece", () => {
  expect(identificacao({ ...ORGANIZACAO, cnpj: "" })).toBeNull();
  expect(identificacao({ ...ORGANIZACAO, razaoSocial: "Associação X", cnpj: "11.222.333/0001-81" })).toBe(
    "Associação X · CNPJ 11.222.333/0001-81"
  );
});
