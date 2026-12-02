import { AvatarImageRejected } from '@pluka/domain';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { sharpAvatarImages } from '@/lib/avatar-images';

/**
 * Le réencodage d'une photo de profil — 03_PRIVACY_RLS §54.1 ; 0115.
 *
 * Ce qui sort est un WebP carré, sans les métadonnées de l'original (position
 * GPS comprise) : c'est lui que d'autres participants verront.
 */

async function photo(width: number, height: number): Promise<Uint8Array> {
  const buffer = await sharp({
    create: { width, height, channels: 3, background: { r: 20, g: 52, b: 44 } },
  })
    .jpeg()
    .withExifMerge({ IFD0: { Copyright: 'Alice', ImageDescription: 'Chez moi' } })
    .toBuffer();
  return new Uint8Array(buffer);
}

type Rgb = readonly [number, number, number];

const RED: Rgb = [220, 30, 30];
const GREEN: Rgb = [30, 200, 60];
const BLUE: Rgb = [30, 60, 220];

/** Des bandes verticales de couleur, de gauche à droite, chacune `band` × `height`. */
async function bands(colors: readonly Rgb[], band: number, height: number, orientation?: number) {
  const width = colors.length * band;
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      raw.set(colors[Math.floor(x / band)] as Rgb, (y * width + x) * 3);
    }
  }
  const image = sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 });
  return new Uint8Array(
    await (orientation === undefined ? image : image.withMetadata({ orientation })).toBuffer(),
  );
}

/** La couleur dominante de la photo produite. */
async function dominant(bytes: Uint8Array): Promise<'red' | 'green' | 'blue'> {
  const [r, g, b] = (await sharp(bytes).stats()).channels.map((channel) => channel.mean) as [
    number,
    number,
    number,
  ];
  if (r > g && r > b) return 'red';
  return g > b ? 'green' : 'blue';
}

describe('une photo de profil', () => {
  it('sort en WebP carré de 384 px, sans les métadonnées de l’original', async () => {
    const input = await photo(3000, 2000);
    // L'original porte bien des métadonnées : sinon le test ne prouverait rien.
    expect((await sharp(input).metadata()).exif).toBeDefined();

    const result = await sharpAvatarImages.process(input, null);
    const meta = await sharp(result.bytes).metadata();

    expect(result.contentType).toBe('image/webp');
    expect(meta.format).toBe('webp');
    expect([meta.width, meta.height]).toEqual([384, 384]);
    expect(meta.exif).toBeUndefined();
    // Assez léger pour le bucket (un mégaoctet au plus, 0115).
    expect(result.bytes.length).toBeLessThan(1024 * 1024);
  });

  it('une petite photo est agrandie au carré plutôt que laissée de travers', async () => {
    const meta = await sharp(
      (await sharpAvatarImages.process(await photo(120, 90), null)).bytes,
    ).metadata();

    expect([meta.width, meta.height]).toEqual([384, 384]);
  });

  it('ce qui n’est pas une image est refusé', async () => {
    await expect(
      sharpAvatarImages.process(new TextEncoder().encode('<script>alert(1)</script>'), null),
    ).rejects.toBeInstanceOf(AvatarImageRejected);
  });

  it('cadrée sur le point focal choisi : le carré gardé est celui qu’on a désigné', async () => {
    const input = await bands([RED, GREEN, BLUE], 200, 200);

    for (const [x, expected] of [
      [0.1, 'red'],
      [0.5, 'green'],
      [0.9, 'blue'],
    ] as const) {
      const result = await sharpAvatarImages.process(input, { x, y: 0.5, zoom: 1 });
      const meta = await sharp(result.bytes).metadata();
      expect([meta.width, meta.height]).toEqual([384, 384]);
      expect(await dominant(result.bytes)).toBe(expected);
    }
  });

  it('zoomée : le carré rétrécit autour du point', async () => {
    // Trois bandes de 200 px sur 600 de haut : sans zoom, le carré de 600 px prend tout ;
    // zoom 3, un carré de 200 px qui tient dans la bande désignée.
    const input = await bands([RED, GREEN, BLUE], 200, 600);

    expect(
      await dominant((await sharpAvatarImages.process(input, { x: 0.85, y: 0.5, zoom: 3 })).bytes),
    ).toBe('blue');
    expect(
      await dominant((await sharpAvatarImages.process(input, { x: 0.15, y: 0.2, zoom: 3 })).bytes),
    ).toBe('red');
  });

  it('une photo prise de côté se cadre redressée, comme le navigateur l’a montrée', async () => {
    // Stockée 400 × 200, rouge à gauche, bleu à droite ; l'orientation EXIF 6 la fait
    // tourner d'un quart de tour : affichée 200 × 400, rouge en haut, bleu en bas.
    const input = await bands([RED, BLUE], 200, 200, 6);

    expect(
      await dominant((await sharpAvatarImages.process(input, { x: 0.5, y: 0, zoom: 1 })).bytes),
    ).toBe('red');
    expect(
      await dominant((await sharpAvatarImages.process(input, { x: 0.5, y: 1, zoom: 1 })).bytes),
    ).toBe('blue');
  });
});
