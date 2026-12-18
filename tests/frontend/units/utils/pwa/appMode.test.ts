import { isAppMode } from "../../../../../src/utils/pwa/appMode";
import { semAbas } from "../../../../../src/components/app/AppChrome";
import { tituloDaTela } from "../../../../../src/components/app/AppTopBar";
import { destinoDepoisDoLogin } from "../../../../../src/utils/auth/voltar";

/** Modo aplicativo: quando liga, onde as abas aparecem e o título de cada tela. */

function simularInstalado(valor: boolean | undefined): void {
  Object.defineProperty(window.navigator, "standalone", { value: valor, configurable: true });
}

describe("isAppMode", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    simularInstalado(undefined);
    window.matchMedia = jest.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  });

  it("no navegador comum fica desligado", () => {
    expect(isAppMode()).toBe(false);
  });

  it("liga no iPhone instalado (navigator.standalone)", () => {
    simularInstalado(true);
    expect(isAppMode()).toBe(true);
  });

  it("liga no Android/Play Store (display-mode: standalone)", () => {
    window.matchMedia = jest
      .fn()
      .mockImplementation((q: string) => ({ matches: q === "(display-mode: standalone)" })) as unknown as typeof window.matchMedia;
    expect(isAppMode()).toBe(true);
  });

  it("liga na prévia guardada na aba", () => {
    window.sessionStorage.setItem("cpd_modo_app_previa", "1");
    expect(isAppMode()).toBe(true);
  });
});

describe("semAbas", () => {
  it.each(["/admin", "/admin/inscritos", "/staff", "/upload-fotos"])("%s não tem abas", path => {
    expect(semAbas(path)).toBe(true);
  });

  it.each(["/", "/dashboard", "/meu-qr", "/gallery/2025", "/mais", "/administracao-falsa"])(
    "%s tem abas",
    path => {
      expect(semAbas(path)).toBe(false);
    }
  );
});

describe("tituloDaTela", () => {
  it.each([
    ["/", "Caminho do Perdão"],
    ["/dashboard", "Meu Caminho"],
    ["/gallery/pedido", "Pedido de fotos"],
    ["/gallery/2025", "Fotos"],
    ["/responsabilityTerms", "Termo de responsabilidade"],
    ["/rota-sem-titulo", "Caminho do Perdão"],
  ])("%s → %s", (path, titulo) => {
    expect(tituloDaTela(path)).toBe(titulo);
  });
});

describe("voltar depois do login", () => {
  it.each([
    ["?voltar=/informacoes", "/informacoes"],
    ["?voltar=/gallery/2025", "/gallery/2025"],
    ["?voltar=/gallery/pedido", "/gallery/pedido"],
    ["?voltar=https://golpe.example", "/dashboard"],
    ["?voltar=//golpe.example", "/dashboard"],
    ["", "/dashboard"],
  ])("%s → %s", (search, destino) => {
    expect(destinoDepoisDoLogin(search)).toBe(destino);
  });
});
