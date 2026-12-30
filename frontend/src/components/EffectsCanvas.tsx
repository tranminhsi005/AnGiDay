import { useEffect, useRef } from 'react';

interface EffectsCanvasProps {
  rain: boolean;
  celebrateTrigger: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vRot: number;
  color: string;
  shape: 'confetti' | 'spark' | 'ring';
  life: number;
  maxLife: number;
}

interface CondensationDrop {
  x: number;
  y: number;
  r: number;
  alpha: number;
  age: number;
  life: number;
}

interface ClingDrop {
  x: number;
  y: number;
  r: number;
  vy: number;
  age: number;
  holdUntil: number;
  life: number;
}

interface RunnerDrop {
  x: number;
  y: number;
  r: number;
  baseSpeed: number;
  speed: number;
  wobblePhase: number;
  wobbleFreq: number;
  pauseTimer: number;
  trailAccum: number;
}

interface TrailBead {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

interface RainState {
  initialized: boolean;
  fade: number;
  spawnAccum: number;
  condensation: CondensationDrop[];
  clings: ClingDrop[];
  runners: RunnerDrop[];
  trails: TrailBead[];
}

const CONFETTI_COLORS = ['#fb923c', '#f59e0b', '#fef08a', '#0f766e', '#5eead4', '#fff8ef', '#ea580c'];

function spawnBurst(
  out: Particle[],
  originX: number,
  originY: number,
  count: number,
  speedScale: number,
) {
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const speed = (5 + Math.random() * 14) * speedScale;
    const maxLife = 55 + Math.floor(Math.random() * 45);
    const roll = i % 10;
    out.push({
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 4.5 * speedScale,
      size: roll === 0 ? 7 + Math.random() * 5 : 5 + Math.random() * 6,
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.28,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      shape: roll === 0 ? 'ring' : roll < 5 ? 'spark' : 'confetti',
      life: maxLife,
      maxLife,
    });
  }
}

function makeCondensation(w: number, h: number): CondensationDrop {
  return {
    x: Math.random() * w,
    y: Math.random() * h,
    r: 1.4 + Math.random() * 1.9,
    alpha: 0.28 + Math.random() * 0.32,
    age: 0,
    life: 6 + Math.random() * 12,
  };
}

function makeCling(w: number, h: number): ClingDrop {
  return {
    x: Math.random() * w,
    y: Math.random() * h * 0.85,
    r: 2.8 + Math.random() * 1.8,
    vy: 2.5 + Math.random() * 4.5,
    age: 0,
    holdUntil: 2 + Math.random() * 5,
    life: 10 + Math.random() * 12,
  };
}

function makeRunner(w: number, h: number, randomY: boolean): RunnerDrop {
  const r = 4.6 + Math.random() * 3.8;
  const baseSpeed = 14 + Math.random() * 24;
  return {
    x: 16 + Math.random() * Math.max(16, w - 32),
    y: randomY ? Math.random() * h * 0.9 : -r * 2 - Math.random() * 60,
    r,
    baseSpeed,
    speed: baseSpeed,
    wobblePhase: Math.random() * Math.PI * 2,
    wobbleFreq: 0.7 + Math.random() * 0.9,
    pauseTimer: Math.random() < 0.25 ? 0.35 + Math.random() * 0.7 : 0,
    trailAccum: 0,
  };
}

function seedRain(rs: RainState, w: number, h: number) {
  const compact = w < 640;
  const condCount = compact ? 38 : 68;
  const clingCount = compact ? 10 : 18;
  const runnerCount = compact ? 7 : 13;

  rs.condensation = Array.from({ length: condCount }, () => {
    const d = makeCondensation(w, h);
    d.age = Math.random() * d.life * 0.6;
    return d;
  });
  rs.clings = Array.from({ length: clingCount }, () => {
    const d = makeCling(w, h);
    d.age = Math.random() * d.life * 0.4;
    return d;
  });
  rs.runners = Array.from({ length: runnerCount }, () => makeRunner(w, h, true));
  rs.trails = [];
  rs.initialized = true;
}

function drawDroplet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  alpha: number,
  elongate: number,
) {
  if (alpha <= 0.01 || r <= 0.4) return;
  const ry = r * elongate;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);

  // Soft bottom drop shadow for 3D glass depth (readable on both light & dark themes)
  ctx.fillStyle = 'rgba(15, 28, 46, 0.24)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.32, r * 0.96, ry * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();

  // Droplet body shape (subtle teardrop)
  ctx.beginPath();
  if (elongate > 1.08) {
    ctx.moveTo(0, -ry * 1.15);
    ctx.bezierCurveTo(r * 0.9, -ry * 0.35, r * 1.05, ry * 0.35, 0, ry);
    ctx.bezierCurveTo(-r * 1.05, ry * 0.35, -r * 0.9, -ry * 0.35, 0, -ry * 1.15);
  } else {
    ctx.ellipse(0, 0, r, ry, 0, 0, Math.PI * 2);
  }
  ctx.closePath();

  const body = ctx.createRadialGradient(-r * 0.28, -ry * 0.35, r * 0.1, 0, ry * 0.15, ry * 1.15);
  body.addColorStop(0, 'rgba(240, 249, 255, 0.58)');
  body.addColorStop(0.45, 'rgba(147, 197, 253, 0.26)');
  body.addColorStop(0.85, 'rgba(56, 118, 178, 0.24)');
  body.addColorStop(1, 'rgba(30, 58, 95, 0.32)');
  ctx.fillStyle = body;
  ctx.fill();

  // Subtle glass rim stroke
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = Math.max(0.6, r * 0.1);
  ctx.stroke();

  // Warm caustic crescent glow near the bottom edge of the droplet
  if (r >= 2.2) {
    ctx.fillStyle = 'rgba(224, 242, 254, 0.46)';
    ctx.beginPath();
    ctx.ellipse(r * 0.05, ry * 0.52, r * 0.52, ry * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp top-left specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, -ry * 0.32, Math.max(0.65, r * 0.26), Math.max(0.55, r * 0.19), -0.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function EffectsCanvas({ rain, celebrateTrigger }: EffectsCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const rainStateRef = useRef<RainState>({
    initialized: false,
    fade: 0,
    spawnAccum: 0,
    condensation: [],
    clings: [],
    runners: [],
    trails: [],
  });
  const rainRef = useRef(rain);
  const rafRef = useRef(0);
  const lastTsRef = useRef<number | null>(null);
  const prevTriggerRef = useRef(celebrateTrigger);
  const ensureLoopRef = useRef<() => void>(() => {});

  useEffect(() => {
    rainRef.current = rain;
    if (rain) {
      ensureLoopRef.current();
    }
  }, [rain]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });

    const drawFrame = (ts: number) => {
      rafRef.current = 0;
      if (reduceQuery.matches) {
        particlesRef.current = [];
        rainStateRef.current.fade = 0;
        rainStateRef.current.initialized = false;
        ctx.clearRect(0, 0, width, height);
        lastTsRef.current = null;
        return;
      }

      const prevTs = lastTsRef.current ?? ts;
      const dt = Math.min(0.05, Math.max(0.001, (ts - prevTs) / 1000));
      lastTsRef.current = ts;

      ctx.clearRect(0, 0, width, height);

      // === Rain on glass simulation ===
      const rs = rainStateRef.current;
      if (rainRef.current) {
        if (!rs.initialized) seedRain(rs, width, height);
        rs.fade = Math.min(1, rs.fade + dt / 0.85);
      } else if (rs.fade > 0) {
        rs.fade = Math.max(0, rs.fade - dt / 0.6);
        if (rs.fade === 0) {
          rs.initialized = false;
          rs.condensation = [];
          rs.clings = [];
          rs.runners = [];
          rs.trails = [];
        }
      }

      if (rs.fade > 0.005) {
        const masterAlpha = rs.fade;

        // 1. Subtle glass mist tint at very low opacity
        const mistGrad = ctx.createLinearGradient(0, 0, 0, height);
        mistGrad.addColorStop(0, `rgba(186, 230, 253, ${0.06 * masterAlpha})`);
        mistGrad.addColorStop(1, `rgba(147, 197, 253, ${0.025 * masterAlpha})`);
        ctx.fillStyle = mistGrad;
        ctx.fillRect(0, 0, width, height);

        // 2. Condensation micro-droplets
        const nextCond: CondensationDrop[] = [];
        for (const d of rs.condensation) {
          d.age += dt;
          if (d.age >= d.life) {
            if (rainRef.current) nextCond.push(makeCondensation(width, height));
            continue;
          }
          const lifeRatio = d.age / d.life;
          const env = lifeRatio < 0.15 ? lifeRatio / 0.15 : lifeRatio > 0.82 ? (1 - lifeRatio) / 0.18 : 1;
          drawDroplet(ctx, d.x, d.y, d.r, d.alpha * env * masterAlpha, 1.04);
          nextCond.push(d);
        }
        rs.condensation = nextCond;

        // 3. Evaporating droplet trails left behind by sliding runners
        const nextTrails: TrailBead[] = [];
        for (const t of rs.trails) {
          t.alpha -= dt * 0.075;
          if (t.alpha <= 0.015) continue;
          drawDroplet(ctx, t.x, t.y, t.r, t.alpha * masterAlpha, 1.05);
          nextTrails.push(t);
        }
        rs.trails = nextTrails.slice(-140);

        // 4. Medium clinging drops that linger, swell slightly, then inch downward
        const nextClings: ClingDrop[] = [];
        for (const d of rs.clings) {
          d.age += dt;
          if (d.age > d.holdUntil) {
            d.y += d.vy * dt;
          }
          if (d.age >= d.life || d.y > height + 20) {
            if (rainRef.current) nextClings.push(makeCling(width, height));
            continue;
          }
          const lifeRatio = d.age / d.life;
          const env = lifeRatio < 0.12 ? lifeRatio / 0.12 : lifeRatio > 0.85 ? (1 - lifeRatio) / 0.15 : 1;
          drawDroplet(ctx, d.x, d.y, d.r, 0.78 * env * masterAlpha, 1.12);
          nextClings.push(d);
        }
        rs.clings = nextClings;

        // 5. Slow stick-slip runner drops meandering down the glass
        const maxRunners = width < 640 ? 9 : 16;
        if (rainRef.current && rs.runners.length < maxRunners) {
          rs.spawnAccum += dt;
          if (rs.spawnAccum > 0.9) {
            rs.spawnAccum = 0;
            rs.runners.push(makeRunner(width, height, false));
          }
        }

        const nextRunners: RunnerDrop[] = [];
        for (const r of rs.runners) {
          if (r.pauseTimer > 0) {
            r.pauseTimer -= dt;
            r.speed = r.baseSpeed * 0.12;
          } else {
            // Smooth stick-slip pause chance
            if (Math.random() < dt * 0.35) {
              r.pauseTimer = 0.25 + Math.random() * 0.65;
            }
            // Gentle slow surge
            r.speed += (r.baseSpeed * (0.7 + 0.55 * Math.sin(r.wobblePhase * 1.4)) - r.speed) * Math.min(1, dt * 3);
          }

          r.wobblePhase += dt * r.wobbleFreq;
          const dy = r.speed * dt;
          r.y += dy;
          r.x += Math.sin(r.wobblePhase) * (r.speed > r.baseSpeed * 0.3 ? 6.5 * dt : 0);

          // Leave subtle water trail beads behind runner
          r.trailAccum += dy;
          if (r.trailAccum >= r.r * 2.15 && r.y > 0 && r.y < height) {
            r.trailAccum = 0;
            rs.trails.push({
              x: r.x + (Math.random() - 0.5) * 1.8,
              y: r.y - r.r * 1.1,
              r: Math.max(1.2, r.r * (0.28 + Math.random() * 0.14)),
              alpha: 0.42 + Math.random() * 0.18,
            });
          }

          // Merge tiny condensation drops touched by runner for organic realism
          for (let i = rs.condensation.length - 1; i >= 0; i -= 1) {
            const c = rs.condensation[i];
            const dist = Math.hypot(c.x - r.x, c.y - r.y);
            if (dist < r.r + c.r * 0.6) {
              r.r = Math.min(10.5, r.r + c.r * 0.08);
              rs.condensation.splice(i, 1);
              if (rainRef.current) rs.condensation.push(makeCondensation(width, height));
            }
          }

          if (r.y > height + r.r * 3) {
            if (rainRef.current) nextRunners.push(makeRunner(width, height, false));
            continue;
          }

          const stretch = 1.16 + Math.min(0.28, r.speed / 120);
          drawDroplet(ctx, r.x, r.y, r.r, 0.9 * masterAlpha, stretch);
          nextRunners.push(r);
        }
        rs.runners = nextRunners;
      }

      // === Celebratory fireworks / confetti burst ===
      const stepScale = dt * 60;
      const alive: Particle[] = [];
      for (const p of particlesRef.current) {
        p.life -= stepScale;
        if (p.life <= 0) continue;

        p.x += p.vx * stepScale;
        p.y += p.vy * stepScale;
        p.vx *= Math.pow(0.985, stepScale);
        p.vy += 0.34 * stepScale;
        p.rotation += p.vRot * stepScale;

        const alpha = Math.min(1, p.life / (p.maxLife * 0.4));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);

        if (p.shape === 'confetti') {
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
        } else if (p.shape === 'spark') {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.35, -p.size * 0.35);
          ctx.lineTo(p.size, 0);
          ctx.lineTo(p.size * 0.35, p.size * 0.35);
          ctx.lineTo(0, p.size);
          ctx.lineTo(-p.size * 0.35, p.size * 0.35);
          ctx.lineTo(-p.size, 0);
          ctx.lineTo(-p.size * 0.35, -p.size * 0.35);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.75, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.restore();
        alive.push(p);
      }
      particlesRef.current = alive;

      if (alive.length > 0 || rainRef.current || rs.fade > 0.005) {
        rafRef.current = window.requestAnimationFrame(drawFrame);
      } else {
        lastTsRef.current = null;
      }
    };

    const ensureLoop = () => {
      if (reduceQuery.matches) return;
      if (!rafRef.current) {
        lastTsRef.current = null;
        rafRef.current = window.requestAnimationFrame(drawFrame);
      }
    };

    ensureLoopRef.current = ensureLoop;
    if (rainRef.current) {
      ensureLoop();
    }

    return () => {
      window.removeEventListener('resize', resize);
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      lastTsRef.current = null;
      ensureLoopRef.current = () => {};
    };
  }, []);

  useEffect(() => {
    if (celebrateTrigger <= prevTriggerRef.current) return;
    prevTriggerRef.current = celebrateTrigger;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    spawnBurst(particlesRef.current, w * 0.5, h * 0.45, 76, 1.0);
    spawnBurst(particlesRef.current, w * 0.16, h * 0.85, 28, 1.15);
    spawnBurst(particlesRef.current, w * 0.84, h * 0.85, 28, 1.15);
    ensureLoopRef.current();
  }, [celebrateTrigger]);

  return <canvas ref={canvasRef} className="effects-canvas" aria-hidden="true" />;
}
