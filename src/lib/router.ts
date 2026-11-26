/** Roteamento por hash: funciona em qualquer hospedagem estática e respeita o botão voltar. */
import { useEffect, useState } from 'react';

const read = () => window.location.hash.replace(/^#\/?/, '');

export function useHashRoute(): string {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => setRoute(read());
    window.addEventListener('hashchange', update);
    update();
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return route;
}

export function navigate(path: string, replace = false): void {
  const url = `#/${path}`;
  try {
    if (replace) window.history.replaceState(window.history.state, '', url);
    else window.history.pushState({ from: read() }, '', url);
  } catch {
    // páginas isoladas (pré-visualizações) podem bloquear o histórico
    window.location.hash = url;
  }
  window.dispatchEvent(new Event('hashchange'));
}

/** Volta para `path`: usa o histórico quando foi de lá que se veio, senão substitui a entrada atual. */
export function goBack(path: string): void {
  if ((window.history.state as { from?: string } | null)?.from === path) window.history.back();
  else navigate(path, true);
}
