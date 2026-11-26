/** Peças compartilhadas da interface. */
import {
  useLayoutEffect, useRef, useState,
  type ButtonHTMLAttributes, type ReactNode,
} from 'react';

export function Brand({ onClick }: { onClick?: () => void }) {
  const mark = (
    <>
      <span className="brand__name">bastidores</span>
      <span className="brand__light" />
    </>
  );
  return onClick ? (
    <button type="button" className="brand" onClick={onClick} aria-label="Bastidores, ir para o início">
      {mark}
    </button>
  ) : (
    <span className="brand">{mark}</span>
  );
}

export function Button({
  variant = 'primary', busy = false, children, className = '', ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'text'; busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={`btn btn--${variant} ${className}`}
      data-busy={busy || undefined}
      aria-busy={busy || undefined}
    >
      <span className="btn__label">{children}</span>
    </button>
  );
}

/**
 * Troca de etapa: a atual sai na direção da navegação e a próxima entra do lado oposto.
 * Com "reduzir movimento", a troca é imediata.
 */
export function Swap({
  id, direction, children, onShown,
}: { id: string; direction: 1 | -1; children: ReactNode; onShown?: (el: HTMLDivElement) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(id);
  const cache = useRef(children);
  const first = useRef(true);
  const notify = useRef(onShown);
  notify.current = onShown;
  if (id === shown) cache.current = children;
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useLayoutEffect(() => {
    if (id === shown) return;
    const el = box.current;
    if (!el?.animate || reduced()) {
      setShown(id);
      return;
    }
    const out = el.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: `translateX(${-22 * direction}px) scale(0.99)` },
      ],
      { duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
    );
    out.onfinish = () => setShown(id);
    return () => {
      out.onfinish = null;
      out.cancel();
    };
  }, [id, shown, direction]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.getAnimations?.().forEach((a) => a.cancel());
    el.parentElement?.scrollTo({ top: 0 });
    if (first.current) {
      first.current = false;
    } else if (el.animate && !reduced()) {
      el.animate(
        [
          { opacity: 0, transform: `translateX(${30 * direction}px) scale(0.99)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 380, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
    }
    notify.current?.(el);
    // a direção só importa no instante da troca
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  return (
    <div ref={box} className="swap">
      <div key={shown}>{cache.current}</div>
    </div>
  );
}

export function SaveStatus({ state, tick }: { state: 'idle' | 'saved' | 'failed'; tick: number }) {
  if (state === 'idle') return <span className="save" />;
  if (state === 'failed') {
    return (
      <span className="save save--failed" role="alert">
        Este navegador não está guardando o rascunho
      </span>
    );
  }
  return (
    <span className="save">
      <svg key={tick} className="save__check" viewBox="0 0 16 12" width="16" height="12" aria-hidden="true">
        <path d="M1 6.5 5.5 10.5 15 1" fill="none" stroke="currentColor" strokeWidth="1.6" pathLength="1" />
      </svg>
      Salvo neste aparelho
    </span>
  );
}
