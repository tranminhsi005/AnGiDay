import { useEffect, useState } from 'react';
import { ListBulletsIcon, ShuffleIcon } from '@phosphor-icons/react';
import { ManageDishesPage } from './pages/ManageDishesPage.tsx';
import { SpinPage } from './pages/SpinPage.tsx';

type AppRoute = 'spin' | 'manage';

function readRouteFromPath(): AppRoute {
  return window.location.pathname === '/quan-ly' ? 'manage' : 'spin';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(readRouteFromPath);

  useEffect(() => {
    const onPopState = () => setRoute(readRouteFromPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title = route === 'manage' ? 'Quản lý món | Ăn Gì Giờ?' : 'Ăn Gì Giờ?';
  }, [route]);

  const navigate = (next: AppRoute) => {
    const path = next === 'manage' ? '/quan-ly' : '/';
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
    setRoute(next);
  };

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Chuyển tới nội dung chính
      </a>

      <header className="site-header">
        <div className="container header-row">
          <div>
            <h1 className="site-title">Ăn Gì Giờ?</h1>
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
          </nav>
        </div>
      </header>

      <main id="main-content" className="container main-content" tabIndex={-1}>
        {route === 'spin' ? <SpinPage /> : <ManageDishesPage />}
      </main>

      <footer className="site-footer">
        <div className="container">
          <p>Dữ liệu thời tiết: Open-Meteo</p>
        </div>
      </footer>
    </div>
  );
}
