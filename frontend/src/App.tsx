import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ListBulletsIcon,
  MoonIcon,
  ShuffleIcon,
  SignInIcon,
  SignOutIcon,
  SunIcon,
} from '@phosphor-icons/react';
import { fetchCurrentUser, fetchDishes, logoutUser } from './api/client.ts';
import { AudioControls } from './components/AudioControls.tsx';
import { DishMarquee } from './components/DishMarquee.tsx';
import { EffectsCanvas } from './components/EffectsCanvas.tsx';
import { GmailOtpDialog } from './components/GmailOtpDialog.tsx';
import { HeroSection } from './components/HeroSection.tsx';
import { useAudioManager } from './hooks/useAudioManager.ts';
import { ManageDishesPage } from './pages/ManageDishesPage.tsx';
import { SpinPage } from './pages/SpinPage.tsx';
import type { AuthUser } from './types.ts';
import { buildMarqueeItems, DEFAULT_MARQUEE_DISHES } from './utils/landing.ts';
import {
  loadThemePreference,
  saveThemePreference,
  type ThemePreference,
} from './utils/storage.ts';

type AppRoute = 'spin' | 'manage';

function readRouteFromPath(): AppRoute {
  return window.location.pathname === '/quan-ly' ? 'manage' : 'spin';
}

function getEffectiveDark(pref: ThemePreference): boolean {
  if (pref === 'dark') return true;
  if (pref === 'light') return false;
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(readRouteFromPath);
  const [theme, setTheme] = useState<ThemePreference>(loadThemePreference);
  const [systemDark, setSystemDark] = useState<boolean>(() => getEffectiveDark(null));
  const [rainActive, setRainActive] = useState(false);
  const [celebrateSeq, setCelebrateSeq] = useState(0);
  const [marqueeItems, setMarqueeItems] = useState<string[]>(DEFAULT_MARQUEE_DISHES);
  const audio = useAudioManager();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const pendingAuthCallbackRef = useRef<((authed: AuthUser) => void) | null>(null);

  const appSectionRef = useRef<HTMLDivElement | null>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    const onPopState = () => setRoute(readRouteFromPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title = route === 'manage' ? 'Quản lý món | Ăn Gì Giờ?' : 'Ăn Gì Giờ?';
  }, [route]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (theme === null) {
      delete document.documentElement.dataset.theme;
    } else {
      document.documentElement.dataset.theme = theme;
    }
    saveThemePreference(theme);
  }, [theme]);

  useEffect(() => {
    const controller = new AbortController();
    fetchCurrentUser(controller.signal)
      .then((res) => setUser(res.user))
      .catch(() => {
        // Bỏ qua lỗi mạng khi kiểm tra phiên lúc mở trang.
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchDishes({ page: 1, limit: 24 }, controller.signal)
      .then((res) => {
        setMarqueeItems(buildMarqueeItems(res.items));
      })
      .catch(() => {
        // Giữ danh sách fallback khi backend chưa phản hồi.
      });
    return () => controller.abort();
  }, [userId]);

  const scrollToApp = useCallback((instant = false) => {
    const target = appSectionRef.current;
    if (!target) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      behavior: instant || reduce ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  const navigate = (next: AppRoute) => {
    const path = next === 'manage' ? '/quan-ly' : '/';
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
    setRoute(next);
    if (next === 'spin') {
      window.requestAnimationFrame(() => scrollToApp(false));
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleCelebrate = useCallback(() => {
    setCelebrateSeq((n) => n + 1);
    audio.playSpinSfx();
  }, [audio.playSpinSfx]);

  const handleRequireAuth = useCallback(
    (reason: string, onSuccess?: (authed: AuthUser) => void) => {
      pendingAuthCallbackRef.current = onSuccess ?? null;
      setAuthReason(reason);
      setAuthDialogOpen(true);
    },
    [],
  );

  const handleAuthExpired = useCallback(() => {
    setUser(null);
  }, []);

  const handleAuthenticated = useCallback((authed: AuthUser) => {
    setUser(authed);
    setAuthDialogOpen(false);
    setAuthReason(null);
    const cb = pendingAuthCallbackRef.current;
    pendingAuthCallbackRef.current = null;
    if (cb) {
      cb(authed);
    }
  }, []);

  const handleCloseAuthDialog = useCallback(() => {
    pendingAuthCallbackRef.current = null;
    setAuthDialogOpen(false);
  }, []);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logoutUser();
    } catch {
      // Vẫn xóa state cục bộ dù mạng chập chờn.
    } finally {
      setUser(null);
      setLoggingOut(false);
    }
  };

  const handleBrandClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (route !== 'spin') {
      if (window.location.pathname !== '/') {
        window.history.pushState(null, '', '/');
      }
      setRoute('spin');
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };

  const isDark = theme === 'dark' || (theme === null && systemDark);
  const toggleTheme = () => setTheme(isDark ? 'light' : 'dark');

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Chuyển tới nội dung chính
      </a>

      <EffectsCanvas rain={route === 'spin' && rainActive} celebrateTrigger={celebrateSeq} />

      {route === 'spin' && (
        <>
          <HeroSection onJumpToApp={() => scrollToApp(false)} />
          <DishMarquee items={marqueeItems} />
        </>
      )}

      <div id="app" ref={appSectionRef} className="app-workspace">
        <header className="site-header">
          <div className="container header-row">
            <div>
              <h2 className="site-title">
                <a href="/" className="site-title__link" onClick={handleBrandClick}>
                  Ăn Gì Giờ?
                </a>
              </h2>
              <p className="site-subtitle">Chọn nhanh vài tiêu chí, bấm quay là có món.</p>
            </div>

            <nav className="top-nav" aria-label="Điều hướng chính">
              <a
                href="/"
                className={`top-nav__link ${route === 'spin' ? 'is-active' : ''}`}
                aria-current={route === 'spin' ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate('spin');
                }}
              >
                <ShuffleIcon size={17} weight="bold" aria-hidden="true" />
                <span>Quay món</span>
              </a>
              <a
                href="/quan-ly"
                className={`top-nav__link ${route === 'manage' ? 'is-active' : ''}`}
                aria-current={route === 'manage' ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate('manage');
                }}
              >
                <ListBulletsIcon size={17} weight="bold" aria-hidden="true" />
                <span>Quản lý món</span>
              </a>

              {user ? (
                <div className="auth-user-pill" title={user.email}>
                  <span className="auth-user-pill__email">{user.email}</span>
                  <button
                    type="button"
                    className="auth-user-pill__logout"
                    onClick={() => void handleLogout()}
                    disabled={loggingOut}
                    aria-label="Đăng xuất"
                    title="Đăng xuất"
                  >
                    <SignOutIcon size={16} weight="bold" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="top-nav__link"
                  onClick={() =>
                    handleRequireAuth(
                      'Đăng nhập bằng Gmail (xác thực OTP) để quản lý Blacklist món ăn riêng của bạn.',
                    )
                  }
                >
                  <SignInIcon size={17} weight="bold" aria-hidden="true" />
                  <span>Đăng nhập</span>
                </button>
              )}

              <button
                type="button"
                className="theme-toggle"
                onClick={toggleTheme}
                aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                title={isDark ? 'Giao diện sáng' : 'Giao diện tối'}
              >
                {isDark ? (
                  <SunIcon size={18} weight="bold" aria-hidden="true" />
                ) : (
                  <MoonIcon size={18} weight="bold" aria-hidden="true" />
                )}
              </button>
            </nav>
          </div>
        </header>

        <main id="main-content" className="container main-content" tabIndex={-1}>
          {route === 'spin' ? (
            <SpinPage
              userId={userId}
              previewNames={marqueeItems}
              onRainChange={setRainActive}
              onSpinStart={audio.unlockAudio}
              onCelebrate={handleCelebrate}
            />
          ) : (
            <ManageDishesPage
              user={user}
              onRequireAuth={handleRequireAuth}
              onAuthExpired={handleAuthExpired}
            />
          )}
        </main>
      </div>

      <footer className="site-footer">
        <div className="container">
          <p>Dữ liệu thời tiết: Open-Meteo</p>
        </div>
      </footer>

      <GmailOtpDialog
        open={authDialogOpen}
        reason={authReason}
        onClose={handleCloseAuthDialog}
        onAuthenticated={handleAuthenticated}
      />

      <AudioControls
        bgmEnabled={audio.bgmEnabled}
        sfxEnabled={audio.sfxEnabled}
        bgmPlaying={audio.bgmPlaying}
        bgmNeedsUnlock={audio.bgmNeedsUnlock}
        onToggleBgm={audio.toggleBgm}
        onToggleSfx={audio.toggleSfx}
      />
    </div>
  );
}
