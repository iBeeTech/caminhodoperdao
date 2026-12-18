import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useAnalytics } from "../../../hooks/useAnalytics";
import GalleryView from "../View/GalleryView";
import { Album, GalleryContent, GalleryPhoto } from "../Model";
import { GALLERY_CTAS } from "../../../utils/analytics/catalog/ctas";
import { GALLERY_SECTIONS } from "../../../utils/analytics/catalog/sections";
import { buscarAlbum, urlDaMiniatura } from "../../../services/fotos/fotos.service";

interface GalleryApiAlbum {
  year: number;
  status?: string;
  coverUrl?: string;
  photos?: GalleryPhoto[];
}

interface GalleryApiResponse {
  albums?: GalleryApiAlbum[];
}

const FALLBACK_ALBUMS: Album[] = [2026, 2025].map(year => ({
  year,
  photos: [],
}));

const GalleryController: React.FC = () => {
  const { t } = useTranslation("gallery");
  const { galleryViewed, galleryAlbumClicked } = useAnalytics();
  const navigate = useNavigate();
  const [albums, setAlbums] = React.useState<Album[]>(FALLBACK_ALBUMS);

  React.useEffect(() => {
    const galleryUrl =
      process.env.REACT_APP_GALLERY_API_URL ||
      process.env.REACT_APP_GALLERY_JSON_URL ||
      "/gallery/gallery.json";
    const controller = new AbortController();

    const loadGallery = async (): Promise<number[]> => {
      try {
        const response = await fetch(galleryUrl, { signal: controller.signal });
        if (!response.ok) {
          return FALLBACK_ALBUMS.map(album => album.year);
        }
        const data = (await response.json()) as GalleryApiResponse;
        const normalized = normalizeAlbums(data?.albums);
        if (normalized.length) {
          setAlbums(normalized);
          return normalized.map(album => album.year);
        }
      } catch {
        // keep fallback albums
      }
      return FALLBACK_ALBUMS.map(album => album.year);
    };

    // As fotos de 2025 e 2026 moram no R2 (/api/fotos/album), não no
    // gallery.json, que só lista os anos. Sem isto a lista mostrava "Em breve"
    // e o botão do álbum ficava desligado, embora o álbum abrisse pelo endereço.
    const loadR2 = async (anos: number[]) => {
      const manifestos = await Promise.all(
        anos.map(ano => buscarAlbum(ano, controller.signal).catch(() => null))
      );
      if (controller.signal.aborted) return;
      setAlbums(current => {
        const todos = [...current];
        for (const manifesto of manifestos) {
          if (!manifesto?.fotos?.length) continue;
          const extra = {
            total: manifesto.total || manifesto.fotos.length,
            coverUrl: urlDaMiniatura(manifesto.ano, manifesto.fotos[0].n),
          };
          const i = todos.findIndex(album => album.year === manifesto.ano);
          if (i >= 0) todos[i] = { ...todos[i], ...extra, coverUrl: todos[i].coverUrl || extra.coverUrl };
          else todos.push({ year: manifesto.ano, photos: [], ...extra });
        }
        return todos.sort((a, b) => b.year - a.year);
      });
    };

    // Primeiro a lista de anos, depois as fotos do R2 por cima dela: se as duas
    // corressem juntas, o gallery.json chegando depois apagaria as do R2.
    loadGallery().then(loadR2);

    return () => controller.abort();
  }, []);

  const galleryContent: GalleryContent = useMemo(
    () => ({
      heroTitle: t("hero.title"),
      heroDescription: t("hero.description"),
      albums: albums.map(album => ({
        ...album,
        status:
          album.status ??
          (album.total
            ? `${album.total.toLocaleString("pt-BR")} fotos`
            : album.photos.length
              ? t("albums.defaultStatus")
              : t("albums.comingSoon")),
        thumbnailText:
          album.photos.length || album.total ? undefined : t("albums.placeholderThumb"),
      })),
    }),
    [albums, t]
  );

  React.useEffect(() => {
    galleryViewed("/gallery");
  }, [galleryViewed]);

  return (
    <GalleryView
      content={galleryContent}
      onOpenAlbum={year => {
        galleryAlbumClicked(year, year.toString(), {
          section_id: GALLERY_SECTIONS.ALBUM_LIST.id,
          section_name: GALLERY_SECTIONS.ALBUM_LIST.name,
          position: GALLERY_SECTIONS.ALBUM_LIST.position,
          cta_id: GALLERY_CTAS.VIEW_ALBUM,
        });
        navigate(`/gallery/${year}`);
      }}
    />
  );
};

export default GalleryController;

function normalizeAlbums(albums?: GalleryApiAlbum[]): Album[] {
  if (!Array.isArray(albums)) {
    return [];
  }
  return albums
    .filter(album => Number.isFinite(album.year))
    .map(album => ({
      year: Number(album.year),
      status: album.status,
      coverUrl: album.coverUrl,
      photos: Array.isArray(album.photos)
        ? album.photos.filter(photo => typeof photo.url === "string")
        : [],
    }));
}
