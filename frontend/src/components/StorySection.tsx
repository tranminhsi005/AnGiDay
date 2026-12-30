import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { ArrowDownIcon } from '@phosphor-icons/react';
import { computeStoryProgress } from '../utils/landing.ts';
import { Dice3D } from './Dice3D.tsx';

interface StorySectionProps {
  onJumpToApp: () => void;
}

const ACTS = [
  {
    key: 'hungry',
    bg: '#f59e0b',
    ink: '#1f1612',
    label: '11:30. Bụng bắt đầu réo.',
    sub: 'Chưa biết trưa nay ăn gì mà deadline thì dí sát.',
  },
  {
    key: 'indecisive',
    bg: '#0f766e',
    ink: '#ffffff',
    label: '“Ăn gì cũng được.”',
    sub: 'Câu nói nghe hiền nhất nhưng khó chốt nhất thế giới.',
  },
  {
    key: 'dizzy',
    bg: '#1f1612',
    ink: '#fff8ef',
    label: '30 phút sau, vẫn chưa ai chốt.',
    sub: 'Lướt app cả buổi, bụng réo to hơn tiếng quạt.',
  },
  {
    key: 'spin',
    bg: '#c2410c',
    ink: '#ffffff',
    label: 'Thôi, để vòng quay quyết.',
    sub: 'Chọn nhanh vài tiêu chí, bấm một phát là xong.',
  },
] as const;

function AlarmClockArt() {
  return (
    <svg
      className="story-art story-clock"
      viewBox="0 0 200 200"
      role="img"
      aria-label="Đồng hồ báo thức 11 giờ 30 phút"
    >
      <circle className="story-clock__wave" cx="100" cy="108" r="88" fill="none" stroke="rgba(124,45,18,0.28)" strokeWidth="6" />
      <g className="story-clock__bell" fill="#7c2d12">
        <circle cx="46" cy="40" r="24" />
        <circle cx="154" cy="40" r="24" />
      </g>
      <path
        d="M55 172l-16 22M145 172l16 22"
        stroke="#7c2d12"
        strokeWidth="12"
        strokeLinecap="round"
      />
      <circle cx="100" cy="108" r="78" fill="#fff8ef" stroke="#c2410c" strokeWidth="13" />
      <circle
        cx="100"
        cy="108"
        r="62"
        fill="none"
        stroke="#1f1612"
        strokeWidth="7"
        strokeDasharray="2 30.46"
      />
      <path
        d="M89 67L100 108V158"
        fill="none"
        stroke="#1f1612"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <path className="story-clock__sec" d="M100 118V48" stroke="#dc2626" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="100" cy="108" r="7" fill="#c2410c" />
    </svg>
  );
}

function ChatBubbleArt() {
  return (
    <svg
      className="story-art story-bubble"
      viewBox="0 0 240 200"
      role="img"
      aria-label="Hội thoại hỏi ăn gì đáp gì cũng được"
    >
      <g className="story-bubble__top">
        <rect x="20" y="22" width="136" height="62" rx="22" fill="#fff8ef" />
        <polygon points="48,84 68,84 42,102" fill="#fff8ef" />
        <text
          x="88"
          y="61"
          textAnchor="middle"
          fill="#0f766e"
          fontSize="26"
          fontWeight="800"
          fontFamily="Be Vietnam Pro, sans-serif"
        >
          Ăn gì?
        </text>
      </g>

      <g className="story-bubble__bottom">
        <rect x="78" y="106" width="144" height="62" rx="22" fill="#134e4a" stroke="#99f6e4" strokeWidth="3" />
        <polygon points="184,168 164,168 194,186" fill="#134e4a" />
        <circle className="story-dot story-dot--1" cx="122" cy="137" r="7" fill="#ccfbf1" />
        <circle className="story-dot story-dot--2" cx="150" cy="137" r="7" fill="#ccfbf1" />
        <circle className="story-dot story-dot--3" cx="178" cy="137" r="7" fill="#ccfbf1" />
      </g>

      <text
        className="story-bubble__q"
        x="196"
        y="52"
        fill="#fde68a"
        fontSize="44"
        fontWeight="800"
        fontFamily="Be Vietnam Pro, sans-serif"
      >
        ?
      </text>
    </svg>
  );
}

function DizzyTimeArt() {
  return (
    <svg
      className="story-art story-dizzy"
      viewBox="0 0 220 220"
      role="img"
      aria-label="Thời gian trôi qua 30 phút vẫn chưa chọn được món"
    >
      <circle
        cx="110"
        cy="110"
        r="92"
        fill="none"
        stroke="rgba(251,146,60,0.3)"
        strokeWidth="4"
        strokeDasharray="10 12"
        className="story-dizzy__ring"
      />
      <circle
        cx="110"
        cy="110"
        r="68"
        fill="none"
        stroke="rgba(254,215,170,0.35)"
        strokeWidth="3"
        strokeDasharray="18 14"
        className="story-dizzy__ring-rev"
      />
      <circle cx="110" cy="110" r="46" fill="#2c1d15" stroke="#fb923c" strokeWidth="6" />
      <text
        x="110"
        y="120"
        textAnchor="middle"
        fill="#fff8ef"
        fontSize="30"
        fontWeight="800"
        fontFamily="Be Vietnam Pro, sans-serif"
      >
        +30&prime;
      </text>
      <g className="story-dizzy__orbit">
        <circle cx="110" cy="18" r="10" fill="#fb923c" />
        <circle cx="202" cy="110" r="8" fill="#fde047" />
        <circle cx="110" cy="202" r="9" fill="#5eead4" />
        <circle cx="18" cy="110" r="7" fill="#fca5a5" />
      </g>
    </svg>
  );
}

function renderActVisual(index: number) {
  if (index === 0) return <AlarmClockArt />;
  if (index === 1) return <ChatBubbleArt />;
  if (index === 2) return <DizzyTimeArt />;
  return (
    <div className="story-dice-wrap">
      <span className="story-dice-halo" aria-hidden="true" />
      <Dice3D size="clamp(5.2rem, 16vw, 8.2rem)" />
    </div>
  );
}

export function StorySection({ onJumpToApp }: StorySectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const visualRef = useRef<HTMLDivElement | null>(null);
  const [activeAct, setActiveAct] = useState(0);
  const lastActRef = useRef(0);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const visual = visualRef.current;
    if (!section || !stage || !visual) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const rect = section.getBoundingClientRect();
      const { actIndex, actProgress } = computeStoryProgress(
        rect.top,
        rect.height,
        window.innerHeight,
        ACTS.length,
      );

      const scale = 0.88 + actProgress * 0.24;
      const rot = (actProgress - 0.5) * 14;
      visual.style.transform = `scale(${scale.toFixed(3)}) rotate(${rot.toFixed(2)}deg)`;
      stage.style.setProperty('--act-progress', actProgress.toFixed(3));

      if (actIndex !== lastActRef.current) {
        lastActRef.current = actIndex;
        setActiveAct(actIndex);
      }
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const jumpToAct = (index: number) => {
    const section = sectionRef.current;
    if (!section) return;
    const scrollable = Math.max(0, section.offsetHeight - window.innerHeight);
    const targetY =
      section.offsetTop + (scrollable / ACTS.length) * (index + 0.35);
    window.scrollTo({ top: targetY, behavior: 'smooth' });
  };

  const current = ACTS[activeAct] ?? ACTS[0];
  const stageStyle = {
    backgroundColor: current.bg,
    color: current.ink,
  } as CSSProperties;

  return (
    <section
      id="cau-chuyen"
      ref={sectionRef}
      className="story"
      aria-label="Câu chuyện chọn món"
    >
      <div ref={stageRef} className="story-stage" style={stageStyle}>
        <button type="button" className="story-skip" onClick={onJumpToApp}>
          <span>Bỏ qua</span>
          <ArrowDownIcon size={14} weight="bold" aria-hidden="true" />
        </button>

        <div className="story-content" key={current.key}>
          <div ref={visualRef} className="story-visual">
            {renderActVisual(activeAct)}
          </div>
          <h2 className="story-line">{current.label}</h2>
          <p className="story-sub">{current.sub}</p>

          {activeAct === ACTS.length - 1 && (
            <button type="button" className="story-cta" onClick={onJumpToApp}>
              <span>Xuống vòng quay</span>
              <ArrowDownIcon size={17} weight="bold" aria-hidden="true" />
            </button>
          )}
        </div>

        <nav className="story-dots" aria-label="Tiến độ câu chuyện">
          {ACTS.map((act, idx) => (
            <button
              key={act.key}
              type="button"
              className={`story-dot-btn ${idx === activeAct ? 'is-active' : ''}`}
              aria-label={`Hồi ${idx + 1}: ${act.label}`}
              aria-current={idx === activeAct ? 'step' : undefined}
              onClick={() => jumpToAct(idx)}
            />
          ))}
        </nav>
      </div>

      {/* Bản đọc gọn cho người dùng bật giảm chuyển động (hiển thị bằng CSS media query) */}
      <div className="story-static-grid">
        {ACTS.map((act, idx) => (
          <article
            key={act.key}
            className="story-static-card"
            style={{ backgroundColor: act.bg, color: act.ink }}
          >
            <div className="story-static-card__art">{renderActVisual(idx)}</div>
            <h2>{act.label}</h2>
            <p>{act.sub}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
