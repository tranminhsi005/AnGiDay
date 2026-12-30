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

type DialogPhase = 'entering' | 'open' | 'closing';

const CLOSE_ANIMATION_MS = 200;

export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pointersRef = useRef<Map<number, Point>>(new Map());
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const dragLastRef = useRef<Point | null>(null);
  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);

  const [phase, setPhase] = useState<DialogPhase>('entering');
  const [scale, setScale] = useState(MIN_ZOOM);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);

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

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;

    const dialog = dialogRef.current;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || !dialog) {
      if (dialog?.open) dialog.close();
      onClose();
      return;
    }

    setPhase('closing');
    setScale(MIN_ZOOM);
    setOffset({ x: 0, y: 0 });
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      if (dialog.open) {
        dialog.close();
      } else {
        onClose();
      }
    }, CLOSE_ANIMATION_MS);
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf1 = 0;
    let raf2 = 0;
    if (reduceMotion) {
      setPhase('open');
    } else {
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setPhase('open');
        });
      });
    }

    // Fallback light-dismiss cho trình duyệt chưa hỗ trợ <dialog closedby="any"> (Safari).
    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        requestClose();
      }
    };

    const hasClosedBy = 'closedBy' in HTMLDialogElement.prototype;
    if (!hasClosedBy) {
      dialog.addEventListener('click', handleBackdropClick);
    }

    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (!hasClosedBy) {
        dialog.removeEventListener('click', handleBackdropClick);
      }
    };
  }, [requestClose]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setIsInteracting(false);
        applyZoom(scale + ZOOM_STEP);
      } else if (event.key === '-') {
        event.preventDefault();
        setIsInteracting(false);
        applyZoom(scale - ZOOM_STEP);
      } else if (event.key === '0') {
        event.preventDefault();
        setIsInteracting(false);
        resetZoom();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [applyZoom, resetZoom, scale]);

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsInteracting(false);
    const delta = event.deltaY < 0 ? 0.25 : -0.25;
    applyZoom(stepZoom(scale, delta));
  };

  const handleDoubleClick = () => {
    setIsInteracting(false);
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
      setIsInteracting(true);
    } else if (pointersRef.current.size === 1 && scale > MIN_ZOOM) {
      dragLastRef.current = { x: event.clientX, y: event.clientY };
      setIsDragging(true);
      setIsInteracting(true);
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
      setIsInteracting(false);
    }
  };

  const zoomPercent = Math.round(scale * 100);
  const phaseClass =
    phase === 'open' ? 'is-open' : phase === 'closing' ? 'is-closing' : 'is-entering';

  return (
    <dialog
      ref={dialogRef}
      className={`lightbox ${phaseClass}`}
      aria-labelledby="lightbox-title"
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onClose={() => {
        if (closeTimerRef.current !== null) {
          window.clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
        onClose();
      }}
      {...({ closedby: 'none' } as Record<string, unknown>)}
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
            onClick={() => {
              setIsInteracting(false);
              applyZoom(stepZoom(scale, -ZOOM_STEP));
            }}
          >
            <MagnifyingGlassMinusIcon size={20} weight="bold" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="lightbox__btn lightbox__btn--zoom"
            aria-label={`Đặt lại mức phóng to (${zoomPercent}%)`}
            onClick={() => {
              setIsInteracting(false);
              resetZoom();
            }}
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            className="lightbox__btn"
            aria-label="Phóng to ảnh"
            disabled={scale >= MAX_ZOOM}
            onClick={() => {
              setIsInteracting(false);
              applyZoom(stepZoom(scale, ZOOM_STEP));
            }}
          >
            <MagnifyingGlassPlusIcon size={20} weight="bold" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="lightbox__btn lightbox__btn--close"
            aria-label="Đóng xem ảnh"
            onClick={requestClose}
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
            requestClose();
          }
        }}
      >
        <div className={`lightbox__stage-inner ${phaseClass}`}>
          <img
            src={src}
            alt={alt}
            className={`lightbox__img ${!isInteracting ? 'is-animating' : ''}`}
            draggable={false}
            onDoubleClick={handleDoubleClick}
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            }}
          />
        </div>
      </div>

      <p className="lightbox__hint">
        Nhấn đúp, cuộn chuột, chụm/mở 2 ngón hoặc dùng nút +/− để phóng to; kéo để xem chi tiết.
      </p>
    </dialog>
  );
}
