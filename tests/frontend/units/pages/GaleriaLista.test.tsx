/**
 * Lista da galeria: os anos com fotos no R2 (2025 e 2026) aparecem com o
 * número de fotos, a capa e o botão do álbum ligado — o gallery.json só traz
 * os anos, sem fotos.
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { theme } from "../../../../src/styles/theme";
import GalleryController from "../../../../src/pages/Gallery/Controller";

jest.mock("../../../../src/components", () => ({ Header: () => null }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (chave: string) => chave }),
}));
jest.mock("../../../../src/hooks/useAnalytics", () => ({
  useAnalytics: () => ({ galleryViewed: () => undefined, galleryAlbumClicked: () => undefined }),
}));
jest.mock("../../../../src/components/analytics/TrackSection", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

function resposta(corpo: unknown, ok = true) {
  return Promise.resolve({ ok, json: () => Promise.resolve(corpo) } as Response);
}

describe("lista da galeria", () => {
  afterEach(() => jest.restoreAllMocks());

  it("liga os álbuns que têm fotos no R2", async () => {
    global.fetch = jest.fn((url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes("gallery.json")) return resposta({ albums: [{ year: 2026, photos: [] }, { year: 2025, photos: [] }] });
      if (u.includes("ano=2026")) return resposta({ ano: 2026, total: 2882, venda: false, blocos: [], fotos: [{ n: "_DSC5970.jpg", b: 0, t: "" }] });
      if (u.includes("ano=2025")) return resposta({ ano: 2025, total: 41, venda: false, blocos: [], fotos: [{ n: "1.jpg", b: 0, t: "" }] });
      return resposta({}, false);
    }) as unknown as typeof fetch;

    render(
      <ThemeProvider theme={theme}>
        <MemoryRouter>
          <GalleryController />
        </MemoryRouter>
      </ThemeProvider>
    );

    await waitFor(() => expect(screen.getByText("2.882 fotos")).toBeInTheDocument());
    expect(screen.getByText("41 fotos")).toBeInTheDocument();
    for (const botao of screen.getAllByRole("button", { name: "actions.viewAlbum" })) {
      expect(botao).toBeEnabled();
    }
    expect(screen.getByAltText("Capa do álbum 2026")).toHaveAttribute(
      "src",
      expect.stringContaining("/api/fotos/thumbs/2026/_DSC5970.jpg")
    );
  });

  it("sem álbum no R2, o ano continua em breve e sem botão", async () => {
    global.fetch = jest.fn((url: RequestInfo | URL) =>
      String(url).includes("gallery.json")
        ? resposta({ albums: [{ year: 2026, photos: [] }] })
        : resposta({}, false)
    ) as unknown as typeof fetch;

    render(
      <ThemeProvider theme={theme}>
        <MemoryRouter>
          <GalleryController />
        </MemoryRouter>
      </ThemeProvider>
    );

    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith("/api/fotos/album?ano=2026", expect.anything()));
    expect(screen.getByText("albums.comingSoon")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "actions.viewAlbum" })).toBeDisabled();
  });
});
