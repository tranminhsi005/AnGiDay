import { useEffect, useState } from 'react';
import { MagnifyingGlassPlusIcon } from '@phosphor-icons/react';
import type { DishKind } from '../types.ts';
import { DefaultDishArt } from './DefaultDishArt.tsx';
import { ImageLightbox } from './ImageLightbox.tsx';

interface DishImageProps {
  src: string | null;
  alt: string;
  kind: DishKind;
  zoomLabel?: string;
  showZoomHint?: boolean;
}

export function DishImage({
  src,
  alt,
  kind,
  zoomLabel,
  showZoomHint = true,
}: DishImageProps) {
  const [failed, setFailed] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setFailed(false);
    setIsOpen(false);
  }, [src]);

  if (!src || failed) {
    return <DefaultDishArt kind={kind} />;
  }

  const label = (zoomLabel || alt || (kind === 'drink' ? 'đồ uống' : 'món ăn')).trim();

  return (
    <>
      <button
        type="button"
        className="dish-image-trigger"
        aria-label={`Phóng to ảnh ${label}`}
        onClick={() => setIsOpen(true)}
      >
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onError={() => {
            setFailed(true);
            setIsOpen(false);
          }}
        />
        {showZoomHint && (
          <span className="dish-image-trigger__hint" aria-hidden="true">
            <MagnifyingGlassPlusIcon size={16} weight="bold" />
          </span>
        )}
      </button>

      {isOpen && (
        <ImageLightbox
          src={src}
          alt={label}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
