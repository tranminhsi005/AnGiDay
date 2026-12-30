import { useCallback, useEffect, useRef, useState } from 'react';
import { BGM_TRACK_URL, nextShuffledIndex, SPIN_SFX_URLS } from '../utils/audio.ts';
import { loadAudioPrefs, saveAudioPrefs } from '../utils/storage.ts';

const BGM_VOLUME = 0.32;
const BGM_DUCK_VOLUME = 0.14;
const SFX_VOLUME = 0.85;

export interface AudioManager {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  bgmPlaying: boolean;
  bgmNeedsUnlock: boolean;
  toggleBgm: () => void;
  toggleSfx: () => void;
  unlockAudio: () => void;
  playSpinSfx: () => void;
}

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: AudioContextCtor };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

export function useAudioManager(): AudioManager {
  const [prefs, setPrefs] = useState(loadAudioPrefs);
  const [bgmPlaying, setBgmPlaying] = useState(false);
  const [bgmNeedsUnlock, setBgmNeedsUnlock] = useState(false);

  const bgmRef = useRef<HTMLAudioElement | null>(null);
  const bgmEnabledRef = useRef(prefs.bgmEnabled);
  const sfxEnabledRef = useRef(prefs.sfxEnabled);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sfxBuffersRef = useRef<(AudioBuffer | null)[]>(SPIN_SFX_URLS.map(() => null));
  const loadingBuffersRef = useRef(false);
  const activeBufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const activeHtmlSfxRef = useRef<HTMLAudioElement | null>(null);
  const duckTimerRef = useRef<number | null>(null);

  const sfxQueueRef = useRef<number[]>([]);
  const lastSfxIndexRef = useRef<number | null>(null);

  bgmEnabledRef.current = prefs.bgmEnabled;
  sfxEnabledRef.current = prefs.sfxEnabled;

  useEffect(() => {
    saveAudioPrefs(prefs);
  }, [prefs]);

  const restoreBgmVolume = useCallback(() => {
    if (duckTimerRef.current !== null) {
      window.clearTimeout(duckTimerRef.current);
      duckTimerRef.current = null;
    }
    if (bgmRef.current) {
      bgmRef.current.volume = BGM_VOLUME;
    }
  }, []);

  const duckBgmBriefly = useCallback(
    (durationMs: number) => {
      const bgm = bgmRef.current;
      if (!bgm || bgm.paused) return;
      bgm.volume = BGM_DUCK_VOLUME;
      if (duckTimerRef.current !== null) {
        window.clearTimeout(duckTimerRef.current);
      }
      duckTimerRef.current = window.setTimeout(() => {
        duckTimerRef.current = null;
        if (bgmRef.current) {
          bgmRef.current.volume = BGM_VOLUME;
        }
      }, Math.max(250, durationMs));
    },
    [],
  );

  const preloadSfxBuffers = useCallback((ctx: AudioContext) => {
    if (loadingBuffersRef.current) return;
    loadingBuffersRef.current = true;

    SPIN_SFX_URLS.forEach((url, idx) => {
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
        .then((buffer) => {
          if (buffer) {
            sfxBuffersRef.current[idx] = buffer;
          }
        })
        .catch(() => {
          // Giữ fallback HTMLAudioElement nếu không decode được buffer.
        });
    });
  }, []);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (audioCtxRef.current) return audioCtxRef.current;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      audioCtxRef.current = ctx;
      preloadSfxBuffers(ctx);
      return ctx;
    } catch {
      return null;
    }
  }, [preloadSfxBuffers]);

  const tryPlayBgm = useCallback(async () => {
    const bgm = bgmRef.current;
    if (!bgm || !bgmEnabledRef.current || document.hidden) return;
    try {
      await bgm.play();
      setBgmPlaying(true);
      setBgmNeedsUnlock(false);
    } catch {
      // Trình duyệt chặn autoplay cho tới khi có thao tác người dùng đầu tiên.
      setBgmPlaying(false);
      setBgmNeedsUnlock(true);
    }
  }, []);

  const stopSfx = useCallback(() => {
    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.stop();
        activeBufferSourceRef.current.disconnect();
      } catch {
        // Bỏ qua lỗi khi source đã kết thúc.
      }
      activeBufferSourceRef.current = null;
    }
    if (activeHtmlSfxRef.current) {
      activeHtmlSfxRef.current.pause();
      activeHtmlSfxRef.current.currentTime = 0;
      activeHtmlSfxRef.current = null;
    }
  }, []);

  const unlockAudio = useCallback(() => {
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (bgmEnabledRef.current && bgmRef.current?.paused) {
      void tryPlayBgm();
    }
  }, [ensureAudioContext, tryPlayBgm]);

  const playSpinSfx = useCallback(() => {
    if (!sfxEnabledRef.current) return;

    const { index, nextQueue } = nextShuffledIndex(
      sfxQueueRef.current,
      SPIN_SFX_URLS.length,
      lastSfxIndexRef.current,
    );
    if (index < 0) return;

    sfxQueueRef.current = nextQueue;
    lastSfxIndexRef.current = index;
    stopSfx();

    const ctx = ensureAudioContext();
    const buffer = sfxBuffersRef.current[index];
    if (ctx && buffer) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      try {
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        gain.gain.value = SFX_VOLUME;
        source.buffer = buffer;
        source.connect(gain);
        gain.connect(ctx.destination);
        activeBufferSourceRef.current = source;
        duckBgmBriefly(Math.ceil(buffer.duration * 1000) + 120);
        source.onended = () => {
          if (activeBufferSourceRef.current === source) {
            activeBufferSourceRef.current = null;
          }
          restoreBgmVolume();
        };
        source.start(0);
        return;
      } catch {
        activeBufferSourceRef.current = null;
      }
    }

    const audio = new Audio(SPIN_SFX_URLS[index]);
    audio.volume = SFX_VOLUME;
    activeHtmlSfxRef.current = audio;
    duckBgmBriefly(2200);
    audio.onended = () => {
      if (activeHtmlSfxRef.current === audio) {
        activeHtmlSfxRef.current = null;
      }
      restoreBgmVolume();
    };
    void audio.play().catch(() => {
      if (activeHtmlSfxRef.current === audio) {
        activeHtmlSfxRef.current = null;
      }
      restoreBgmVolume();
    });
  }, [duckBgmBriefly, ensureAudioContext, restoreBgmVolume, stopSfx]);

  // Initialize BGM element & global autoplay unlock listeners
  useEffect(() => {
    const bgm = new Audio(BGM_TRACK_URL);
    bgm.loop = true;
    bgm.preload = 'metadata';
    bgm.volume = BGM_VOLUME;
    bgmRef.current = bgm;

    const onPlay = () => setBgmPlaying(true);
    const onPause = () => setBgmPlaying(false);
    bgm.addEventListener('play', onPlay);
    bgm.addEventListener('pause', onPause);

    if (bgmEnabledRef.current) {
      void tryPlayBgm();
    }

    const handleFirstGesture = () => {
      if (sfxEnabledRef.current) {
        const ctx = ensureAudioContext();
        if (ctx && ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
      }
      if (bgmEnabledRef.current && bgm.paused) {
        void tryPlayBgm();
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        bgm.pause();
      } else if (bgmEnabledRef.current) {
        void tryPlayBgm();
      }
    };

    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
      document.removeEventListener('visibilitychange', handleVisibility);
      bgm.removeEventListener('play', onPlay);
      bgm.removeEventListener('pause', onPause);
      bgm.pause();
      bgmRef.current = null;
      stopSfx();
      restoreBgmVolume();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [ensureAudioContext, restoreBgmVolume, stopSfx, tryPlayBgm]);

  const toggleBgm = useCallback(() => {
    setPrefs((prev) => {
      const nextEnabled = !prev.bgmEnabled;
      bgmEnabledRef.current = nextEnabled;
      const bgm = bgmRef.current;
      if (bgm) {
        if (nextEnabled) {
          void tryPlayBgm();
        } else {
          bgm.pause();
          setBgmNeedsUnlock(false);
        }
      }
      return { ...prev, bgmEnabled: nextEnabled };
    });
  }, [tryPlayBgm]);

  const toggleSfx = useCallback(() => {
    setPrefs((prev) => {
      const nextEnabled = !prev.sfxEnabled;
      sfxEnabledRef.current = nextEnabled;
      if (nextEnabled) {
        const ctx = ensureAudioContext();
        if (ctx && ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
      } else {
        stopSfx();
        restoreBgmVolume();
      }
      return { ...prev, sfxEnabled: nextEnabled };
    });
  }, [ensureAudioContext, restoreBgmVolume, stopSfx]);

  return {
    bgmEnabled: prefs.bgmEnabled,
    sfxEnabled: prefs.sfxEnabled,
    bgmPlaying,
    bgmNeedsUnlock,
    toggleBgm,
    toggleSfx,
    unlockAudio,
    playSpinSfx,
  };
}
