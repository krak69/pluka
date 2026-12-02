import {
  avatarCropSquare,
  AvatarImageRejected,
  type AvatarCrop,
  type AvatarImageProcessor,
} from '@pluka/domain';
import sharp, { type Metadata } from 'sharp';

/**
 * Le réencodage d'une photo de profil — 03_PRIVACY_RLS §54.1 ; 0115.
 *
 * Comme les images d'un site (`site-images.ts`) : la photo est décodée puis
 * réécrite en WebP, si bien que ses métadonnées — position GPS, appareil — ne
 * survivent pas. Elle est recadrée au carré autour du point focal que le
 * coureur a choisi ; sans choix (navigateur sans JavaScript), sur ce qui
 * attire l'œil, un visage le plus souvent. 384 px suffisent à un rond de
 * 96 px en densité 3.
 */

const SIZE = 384;

/* Une image plus grande que ceci, décodée, serait une bombe de décompression. */
const MAX_INPUT_PIXELS = 60_000_000;

const OPTIONS = { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' } as const;

/** Le carré en pixels entiers, dans l'image. */
function pixelSquare(width: number, height: number, crop: AvatarCrop) {
  const square = avatarCropSquare(width, height, crop);
  const size = Math.max(1, Math.min(Math.round(square.size), width, height));
  return {
    left: Math.min(Math.round(square.left), width - size),
    top: Math.min(Math.round(square.top), height - size),
    width: size,
    height: size,
  };
}

/*
 * Seuls le décodage et l'encodage disent « ce n'est pas une photo » : une
 * erreur de programmation entre les deux doit remonter telle quelle, pas se
 * faire passer pour un fichier illisible.
 */
export const sharpAvatarImages: AvatarImageProcessor = {
  async process(bytes, crop) {
    let meta: Metadata;
    try {
      meta = await sharp(bytes, OPTIONS).metadata();
    } catch {
      throw new AvatarImageRejected();
    }
    if (meta.width === undefined || meta.height === undefined) throw new AvatarImageRejected();

    // Le coureur a cadré l'image redressée, telle que son navigateur l'affiche : une
    // orientation EXIF de 5 à 8 échange largeur et hauteur.
    const upright = (meta.orientation ?? 1) >= 5;
    const width = upright ? meta.height : meta.width;
    const height = upright ? meta.width : meta.height;

    // `rotate()` avant `extract()` : la découpe porte sur l'image redressée.
    const pipeline = sharp(bytes, OPTIONS).rotate();
    const framed =
      crop === null
        ? pipeline.resize({ width: SIZE, height: SIZE, fit: 'cover', position: 'attention' })
        : pipeline.extract(pixelSquare(width, height, crop)).resize(SIZE, SIZE);

    let output: Buffer;
    try {
      output = await framed.webp({ quality: 82 }).toBuffer();
    } catch {
      // Un en-tête trompeur ou des données tronquées ne se révèlent qu'au décodage complet.
      throw new AvatarImageRejected();
    }
    return { bytes: new Uint8Array(output), contentType: 'image/webp' };
  },
};
