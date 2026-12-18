export interface GalleryPhoto {
  url: string;
  alt?: string;
}

export interface Album {
  year: number;
  photos: GalleryPhoto[];
  status?: string;
  thumbnailText?: string;
  coverUrl?: string;
  /** Quantas fotos o álbum tem no R2 (2025 em diante). 0/ausente = sem álbum lá. */
  total?: number;
}

export interface GalleryContent {
  heroTitle: string;
  heroDescription: string;
  albums: Album[];
}
