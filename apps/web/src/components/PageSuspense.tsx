import { Component, Suspense } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PageChunkLoadError } from './page-chunk';

// TD-8: every page is a lazy-loaded chunk (routes/authenticated-routes.tsx,
// App.tsx for /login). PageSuspense shows a loading message while a page's
// chunk downloads, and an error with a reload button if it fails to load: a
// network error, or a stale tab asking for a chunk a redeploy removed.
// Without the error boundary such a failure would unmount the whole app.
// EN-51: a page that crashes while rendering gets its own message instead,
// since reloading rarely fixes a bug. React 19 reports every error a
// boundary catches to console.error (createRoot's default onCaughtError), so
// the boundary does not log it again.
export function PageSuspense({ resetKey, children }: { resetKey?: string; children: ReactNode }) {
  return (
    <PageLoadBoundary resetKey={resetKey}>
      <Suspense fallback={<PageLoading />}>{children}</Suspense>
    </PageLoadBoundary>
  );
}

type BoundaryProps = { resetKey?: string; children: ReactNode };
type BoundaryState = { error: { cause: unknown } | null };

// A class component: React offers error boundaries only through
// getDerivedStateFromError. The error clears when `resetKey` (the current
// path) changes, so navigating away recovers without a reload.
class PageLoadBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { error: { cause: error } };
  }

  componentDidUpdate(previous: BoundaryProps) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }
    return error.cause instanceof PageChunkLoadError ? <PageLoadError /> : <PageCrashError />;
  }
}

function PageLoading() {
  const { t } = useTranslation();
  return (
    <main>
      <p data-testid="page-loading">{t('common.pageLoading')}</p>
    </main>
  );
}

function PageLoadError() {
  const { t } = useTranslation();
  return (
    <main>
      <p role="alert" data-testid="page-load-error">
        {t('common.pageLoadError')}
      </p>
      <button type="button" data-testid="page-load-reload" onClick={() => window.location.reload()}>
        {t('common.reload')}
      </button>
    </main>
  );
}

// EN-51: a page that threw while rendering. Also the data router's
// errorElement (EN-134, App.tsx), for an error that escapes every page
// boundary, so the visitor never sees React Router's built-in screen. Reload
// stays as the only way out when no nav is on screen.
export function PageCrashError() {
  const { t } = useTranslation();
  return (
    <main>
      <p role="alert" data-testid="page-crash-error">
        {t('common.pageCrashError')}
      </p>
      <button
        type="button"
        data-testid="page-crash-reload"
        onClick={() => window.location.reload()}
      >
        {t('common.reload')}
      </button>
    </main>
  );
}
