import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  XIcon,
} from '@phosphor-icons/react';
import {
  clampPan,
  clampZoom,
  MAX_ZOOM,
  MIN_ZOOM,
  pointerDistance,
  stepZoom,
  ZOOM_STEP,
  type Point,
} from '../utils/imageZoom.ts';

interface ImageLightboxProps {
  src: string;
  alt: string;
  onClose: () => void;
}

export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pointersRef = useRef<Map<number, Point>>(new Map());
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const dragLastRef = useRef<Point | null>(null);

  const [scale, setScale] = useState(MIN_ZOOM);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const getStageSize = () => {
    const rect = stageRef.current?.getBoundingClientRect();
    return rect ? { width: rect.width, height: rect.height } : { width: 0, height: 0 };
  };

  const applyZoom = useCallback((nextScale: number) => {
    const clamped = clampZoom(nextScale);
    setScale(clamped);
    setOffset((prev) => clampPan(prev, clamped, getStageSize()));
  }, []);

  const resetZoom = useCallback(() => {
    setScale(MIN_ZOOM);
    setOffset({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }

    // Fallback light-dismiss cho trình duyệt chưa hỗ trợ <dialog closedby="any"> (Safari).
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const handleBackdropClick = (event: MouseEvent) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const inside =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (!inside) {
          dialog.close();
        }
      };
      dialog.addEventListener('click', handleBackdropClick);
      return () => dialog.removeEventListener('click', handleBackdropClick);
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        applyZoom(scale + ZOOM_STEP);
      } else if (event.key === '-') {
        event.preventDefault();
        applyZoom(scale - ZOOM_STEP);
      } else if (event.key === '0') {
        event.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [applyZoom, resetZoom, scale]);

  const handleCloseButton = () => {
    dialogRef.current?.close();
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const delta = event.deltaY < 0 ? 0.25 : -0.25;
    applyZoom(stepZoom(scale, delta));
  };

  const handleDoubleClick = () => {
    if (scale > MIN_ZOOM) {
      resetZoom();
    } else {
      applyZoom(2);
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size === 2) {
      const [a, b] = Array.from(pointersRef.current.values());
      pinchStartRef.current = { dist: pointerDistance(a, b), scale };
      dragLastRef.current = null;
      setIsDragging(false);
    } else if (pointersRef.current.size === 1 && scale > MIN_ZOOM) {
      dragLastRef.current = { x: event.clientX, y: event.clientY };
      setIsDragging(true);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const [a, b] = Array.from(pointersRef.current.values());
      const dist = pointerDistance(a, b);
      if (pinchStartRef.current.dist > 0) {
        const nextScale = pinchStartRef.current.scale * (dist / pinchStartRef.current.dist);
        applyZoom(nextScale);
      }
      return;
    }

    if (pointersRef.current.size === 1 && dragLastRef.current && scale > MIN_ZOOM) {
      const dx = event.clientX - dragLastRef.current.x;
      const dy = event.clientY - dragLastRef.current.y;
      dragLastRef.current = { x: event.clientX, y: event.clientY };
      setOffset((prev) => clampPan({ x: prev.x + dx, y: prev.y + dy }, scale, getStageSize()));
    }
  };

  const releasePointer = (event: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      dragLastRef.current = null;
      setIsDragging(false);
    }
  };

  const zoomPercent = Math.round(scale * 100);

  return (
    <dialog
      ref={dialogRef}
      className="lightbox"
      aria-labelledby="lightbox-title"
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, unknown>)}
    >
      <div className="lightbox__toolbar">
        <h2 id="lightbox-title" className="lightbox__title">
          {alt}
        </h2>
        <div className="lightbox__controls">
          <button
            type="button"
            className="lightbox__btn"
            aria-label="Thu nhỏ ảnh"
            disabled={scale <= MIN_ZOOM}
            onClick={() => applyZoom(stepZoom(scale, -ZOOM_STEP))}
          >
            <MagnifyingGlassMinusIcon size={20} weight="bold" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="lightbox__btn lightbox__btn--zoom"
            aria-label={`Đặt lại mức phóng to (${zoomPercent}%)`}
            onClick={resetZoom}
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            className="lightbox__btn"
            aria-label="Phóng to ảnh"
            disabled={scale >= MAX_ZOOM}
            onClick={() => applyZoom(stepZoom(scale, ZOOM_STEP))}
          >
            <MagnifyingGlassPlusIcon size={20} weight="bold" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="lightbox__btn lightbox__btn--close"
            aria-label="Đóng xem ảnh"
            onClick={handleCloseButton}
          >
            <XIcon size={20} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        className={`lightbox__stage ${scale > MIN_ZOOM ? 'is-zoomed' : ''} ${
          isDragging ? 'is-dragging' : ''
        }`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={releasePointer}
        onPointerCancel={releasePointer}
        onClick={(event) => {
          if (event.target === event.currentTarget && scale === MIN_ZOOM) {
            handleCloseButton();
          }
        }}
      >
        <img
          src={src}
          alt={alt}
          className="lightbox__img"
          draggable={false}
          onDoubleClick={handleDoubleClick}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
          }}
        />
      </div>

      <p className="lightbox__hint">
        Nhấn đúp, cuộn chuột, chụm/mở 2 ngón hoặc dùng nút +/− để phóng to; kéo để xem chi tiết.
      </p>
    </dialog>
  );
}
