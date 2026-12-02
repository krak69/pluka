'use client';

import { AVATAR_ZOOM_MAX, avatarCropSquare, type AvatarCrop } from '@pluka/domain';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

/**
 * Le cadreur de la photo de profil, façon point focal de Drupal : l'image
 * entière, un point à poser sur ce qui doit rester au centre, un zoom, et
 * l'avatar tel qu'il sortira. Le serveur découpe le même carré
 * (`avatarCropSquare`) dans l'original ; rien n'est découpé ici.
 */

interface Size {
  readonly width: number;
  readonly height: number;
}

const STEP = 0.02;
const STEP_LARGE = 0.1;

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

/** Quatre décimales suffisent : un dix-millième d'une photo de 10 000 px fait un pixel. */
function rounded(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/** Le rond d'aperçu : l'image agrandie et décalée pour que le carré gardé remplisse la boîte. */
function previewStyle(
  src: string,
  natural: Size,
  square: ReturnType<typeof avatarCropSquare>,
): CSSProperties {
  const spanX = natural.width - square.size;
  const spanY = natural.height - square.size;
  return {
    backgroundImage: `url("${src}")`,
    backgroundSize: `${(natural.width / square.size) * 100}% auto`,
    backgroundPosition: `${spanX > 0 ? (square.left / spanX) * 100 : 50}% ${
      spanY > 0 ? (square.top / spanY) * 100 : 50
    }%`,
  };
}

export function PhotoFramer({
  file,
  pending,
  error,
  onCancel,
  onSave,
}: {
  readonly file: File;
  readonly pending: boolean;
  readonly error: string | null;
  readonly onCancel: () => void;
  readonly onSave: (crop: AvatarCrop) => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [natural, setNatural] = useState<Size | null>(null);
  const [broken, setBroken] = useState(false);
  const [focus, setFocus] = useState({ x: 0.5, y: 0.5 });
  const [zoom, setZoom] = useState(1);
  const stage = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const heading = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Le cadreur s'ouvre là où était le bouton : le focus le suit.
  useEffect(() => heading.current?.focus(), []);

  function pointAt(event: PointerEvent<HTMLDivElement>) {
    const box = stage.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0 || box.height === 0) return;
    setFocus({
      x: clamp01((event.clientX - box.left) / box.width),
      y: clamp01((event.clientY - box.top) / box.height),
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const step = event.shiftKey ? STEP_LARGE : STEP;
    const moves: Readonly<Record<string, readonly [number, number]>> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (move === undefined) return;
    event.preventDefault();
    setFocus((current) => ({ x: clamp01(current.x + move[0]), y: clamp01(current.y + move[1]) }));
  }

  const crop = { x: focus.x, y: focus.y, zoom };
  const square = natural === null ? null : avatarCropSquare(natural.width, natural.height, crop);
  const percent = (value: number) => `${value * 100}%`;

  return (
    <div className="pf-framer" role="group" aria-labelledby="pf-framer-title">
      <p id="pf-framer-title" ref={heading} tabIndex={-1} className="pf-framer-title">
        Cadre ta photo
      </p>
      <p id="pf-framer-hint" className="pf-hint">
        Clique ou fais glisser sur l’image pour placer le point qui restera au centre, puis règle le
        zoom. Au clavier, déplace le point avec les flèches.
      </p>

      {broken ? (
        <p className="pk-field-error" role="alert">
          Ce fichier ne s’affiche pas comme une image. Choisis une photo JPEG, PNG ou WebP.
        </p>
      ) : (
        <div className="pf-framer-body">
          <div
            ref={stage}
            className="pf-framer-stage"
            onPointerDown={(event) => {
              if (event.button !== 0 || natural === null) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              dragging.current = true;
              pointAt(event);
            }}
            onPointerMove={(event) => {
              if (dragging.current) pointAt(event);
            }}
            onPointerUp={() => {
              dragging.current = false;
            }}
            onPointerCancel={() => {
              dragging.current = false;
            }}
          >
            {src === null ? null : (
              // Un aperçu local (blob:) que l'optimiseur d'images ne peut pas servir.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={src}
                alt=""
                draggable={false}
                onLoad={(event) =>
                  setNatural({
                    width: event.currentTarget.naturalWidth,
                    height: event.currentTarget.naturalHeight,
                  })
                }
                onError={() => setBroken(true)}
              />
            )}
            {square === null || natural === null ? null : (
              <>
                <span
                  className="pf-framer-ring"
                  aria-hidden="true"
                  style={{
                    left: percent(square.left / natural.width),
                    top: percent(square.top / natural.height),
                    width: percent(square.size / natural.width),
                    height: percent(square.size / natural.height),
                  }}
                />
                <button
                  type="button"
                  className="pf-framer-point"
                  style={{ left: percent(focus.x), top: percent(focus.y) }}
                  aria-label={`Point focal : ${String(Math.round(focus.x * 100))} % depuis la gauche, ${String(Math.round(focus.y * 100))} % depuis le haut`}
                  aria-describedby="pf-framer-hint"
                  onKeyDown={onKeyDown}
                />
              </>
            )}
          </div>

          <div className="pf-framer-side">
            <div className="pf-framer-previews" aria-hidden="true">
              {square === null || natural === null || src === null ? null : (
                <>
                  <span
                    className="pf-framer-preview pf-framer-preview-large"
                    style={previewStyle(src, natural, square)}
                  />
                  <span
                    className="pf-framer-preview pf-framer-preview-small"
                    style={previewStyle(src, natural, square)}
                  />
                </>
              )}
            </div>

            <div className="pf-framer-zoom">
              <label className="pk-field-label" htmlFor="pf-framer-zoom">
                Zoom
              </label>
              <input
                id="pf-framer-zoom"
                type="range"
                min={1}
                max={AVATAR_ZOOM_MAX}
                step={0.05}
                value={zoom}
                disabled={natural === null}
                aria-valuetext={`× ${zoom.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}`}
                onChange={(event) => setZoom(Number(event.currentTarget.value))}
              />
            </div>
          </div>
        </div>
      )}

      {error === null ? null : (
        <p className="pk-field-error" role="alert">
          {error}
        </p>
      )}

      <div className="pf-framer-actions">
        {broken ? null : (
          <button
            type="button"
            className="pk-btn pk-button-primary"
            disabled={pending || natural === null}
            onClick={() =>
              onSave({ x: rounded(focus.x), y: rounded(focus.y), zoom: rounded(zoom) })
            }
          >
            {pending ? 'Envoi…' : 'Enregistrer la photo'}
          </button>
        )}
        <button
          type="button"
          className="pk-btn pk-button-ghost"
          disabled={pending}
          onClick={onCancel}
        >
          Annuler
        </button>
      </div>
    </div>
  );
}
