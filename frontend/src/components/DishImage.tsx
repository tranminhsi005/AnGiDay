import { useEffect, useState } from 'react';
import type { DishKind } from '../types.ts';
import { DefaultDishArt } from './DefaultDishArt.tsx';

interface DishImageProps {
  src: string | null;
  alt: string;
  kind: DishKind;
}

export function DishImage({ src, alt, kind }: DishImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return <DefaultDishArt kind={kind} />;
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
