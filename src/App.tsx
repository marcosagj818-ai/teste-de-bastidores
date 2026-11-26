import { Component, lazy, Suspense, type ReactNode } from 'react';
import { Experience } from './experience/Experience';
import { stageForRoute } from './experience/steps';
import { useHashRoute } from './lib/router';
import { Stage } from './scene/Stage';

// a área da equipe é baixada só por quem a acessa
const AdminApp = lazy(() => import('./admin/AdminApp'));

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="crash" role="alert">
        <h1>Esta tela não carregou.</h1>
        <p>O rascunho salvo neste aparelho não foi apagado.</p>
        <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
          Recarregar
        </button>
      </main>
    );
  }
}

export function App() {
  const route = useHashRoute();
  const isAdmin = route === 'admin' || route.startsWith('admin/');

  return (
    <ErrorBoundary>
      {isAdmin ? (
        <Suspense fallback={<p className="loading">Carregando a área da equipe…</p>}>
          <AdminApp route={route} />
        </Suspense>
      ) : (
        <>
          <Stage stage={stageForRoute(route)} />
          <Experience route={route} />
        </>
      )}
    </ErrorBoundary>
  );
}
