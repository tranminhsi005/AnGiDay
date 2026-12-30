import { useEffect, useRef } from 'react';
import { ArrowDownIcon, SparkleIcon } from '@phosphor-icons/react';
import { SteamPlumes } from './SteamPlumes.tsx';

interface HeroSectionProps {
  onJumpToApp: () => void;
}

const EMBER_SPECS: ReadonlyArray<{
  left: string;
  size: string;
  delay: string;
  duration: string;
  drift: string;
}> = [
  { left: '8%', size: '5px', delay: '0s', duration: '6.2s', drift: '18px' },
  { left: '19%', size: '4px', delay: '1.4s', duration: '7.5s', drift: '-14px' },
  { left: '31%', size: '6px', delay: '2.8s', duration: '5.8s', drift: '22px' },
  { left: '44%', size: '3px', delay: '0.7s', duration: '6.9s', drift: '-18px' },
  { left: '57%', size: '5px', delay: '3.6s', duration: '7.1s', drift: '16px' },
  { left: '68%', size: '4px', delay: '1.9s', duration: '6.4s', drift: '-22px' },
  { left: '79%', size: '6px', delay: '4.1s', duration: '7.8s', drift: '12px' },
  { left: '89%', size: '4px', delay: '2.3s', duration: '6.0s', drift: '-16px' },
  { left: '24%', size: '3px', delay: '4.9s', duration: '8.2s', drift: '14px' },
  { left: '74%', size: '5px', delay: '0.3s', duration: '7.3s', drift: '-10px' },
];

export function HeroSection({ onJumpToApp }: HeroSectionProps) {
  const heroRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    let rafId = 0;
    const updateScroll = () => {
      rafId = 0;
      el.style.setProperty('--hero-y', `${Math.min(window.scrollY, 1200)}px`);
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateScroll);
      }
    };
    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    const finePointer = window.matchMedia('(pointer: fine)').matches;
    let pointerRaf = 0;
    let targetMx = 0;
    let targetMy = 0;

    const applyPointer = () => {
      pointerRaf = 0;
      el.style.setProperty('--mx', targetMx.toFixed(3));
      el.style.setProperty('--my', targetMy.toFixed(3));
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.height === 0 || rect.width === 0) return;
      targetMx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      targetMy = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      if (!pointerRaf) {
        pointerRaf = window.requestAnimationFrame(applyPointer);
      }
    };

    const onPointerLeave = () => {
      targetMx = 0;
      targetMy = 0;
      if (!pointerRaf) {
        pointerRaf = window.requestAnimationFrame(applyPointer);
      }
    };

    if (finePointer) {
      el.addEventListener('pointermove', onPointerMove, { passive: true });
      el.addEventListener('pointerleave', onPointerLeave, { passive: true });
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (pointerRaf) window.cancelAnimationFrame(pointerRaf);
      if (finePointer) {
        el.removeEventListener('pointermove', onPointerMove);
        el.removeEventListener('pointerleave', onPointerLeave);
      }
    };
  }, []);

  return (
    <section ref={heroRef} className="hero" aria-label="Giới thiệu Ăn Gì Giờ?">
      <div className="hero-glow" aria-hidden="true" />

      <div className="hero-embers" aria-hidden="true">
        {EMBER_SPECS.map((ember, i) => (
          <span
            key={i}
            className="hero-ember"
            style={{
              left: ember.left,
              width: ember.size,
              height: ember.size,
              animationDelay: ember.delay,
              animationDuration: ember.duration,
              ['--drift' as string]: ember.drift,
            }}
          />
        ))}
      </div>

      <figure className="hero-dish hero-dish--chan-ga hero-dish--warm-bright">
        <img
          src="/hero/chan-ga.png"
          alt="Chân gà trứng non sốt Thái"
          decoding="async"
          fetchPriority="high"
        />
      </figure>

      <figure className="hero-dish hero-dish--tra-sua hero-dish--cold">
        <img
          src="/hero/tra-sua.png"
          alt="Trà sữa khoai môn"
          decoding="async"
          fetchPriority="high"
        />
        <SteamPlumes variant="cool" />
      </figure>

      <figure className="hero-dish hero-dish--ga-ran hero-dish--hot">
        <img
          src="/hero/ga-ran.png"
          alt="Gà rán giòn"
          decoding="async"
          fetchPriority="high"
        />
        <SteamPlumes variant="hot" />
      </figure>

      <figure className="hero-dish hero-dish--bo hero-dish--hot">
        <img
          src="/hero/bo-bit-tet.png"
          alt="Bò bít tết bơ tỏi"
          decoding="async"
          fetchPriority="high"
        />
        <SteamPlumes variant="hot" />
      </figure>

      <div className="hero-content">
        <p className="hero-eyebrow">
          <SparkleIcon size={15} weight="fill" aria-hidden="true" />
          <span>ĂN GÌ GIỜ? · VÒNG QUAY CHỐT MÓN</span>
        </p>

        <h1 className="hero-title">
          Hôm nay
          <br />
          <span>ăn gì?</span>
        </h1>

        <p className="hero-subtitle">Cuộn xuống. Chuyện này chắc bạn quen.</p>

        <div className="hero-actions">
          <button type="button" className="hero-cta" onClick={onJumpToApp}>
            <span>Quay món ngay</span>
            <ArrowDownIcon size={18} weight="bold" aria-hidden="true" />
          </button>
          <a className="hero-scroll-hint" href="#cau-chuyen">
            <span>Cuộn để xem câu chuyện</span>
            <ArrowDownIcon size={15} weight="bold" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
