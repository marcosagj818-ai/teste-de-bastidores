/** Palco 3D persistente atrás da experiência. Sem WebGL, cai para um pórtico em CSS. */
import { useEffect, useRef, useState } from 'react';
import { NARROW, useMedia } from '../lib/useMedia';
import { createScene, type SceneController } from './renderer';
import { shotFor, type Stage as StageSpec } from './shots';

export function Stage({ stage }: { stage: StageSpec }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const controller = useRef<SceneController | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const narrow = useMedia(NARROW);
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const key = stage.kind === 'question' ? `question:${stage.index}` : stage.kind;
  const latest = useRef({ stage, narrow, reduced });
  latest.current = { stage, narrow, reduced };

  useEffect(() => {
    // um quadro de folga: o texto aparece antes de a geometria ser montada
    const frame = requestAnimationFrame(() => {
      const { stage: s, narrow: n, reduced: r } = latest.current;
      const lowPower = n || (navigator.hardwareConcurrency ?? 8) <= 4;
      controller.current = createScene(canvas.current!, {
        initial: shotFor(s, n ? 'narrow' : 'wide'),
        lowPower,
        reducedMotion: r,
        onLost: () => setStatus('fallback'),
      });
      setStatus(controller.current ? 'ready' : 'fallback');
    });
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      controller.current?.setPointer((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onPointer);
      controller.current?.destroy();
      controller.current = null;
    };
  }, []);

  useEffect(() => {
    controller.current?.setReducedMotion(reduced);
    controller.current?.setShot(shotFor(latest.current.stage, narrow ? 'narrow' : 'wide'), reduced);
  }, [key, narrow, reduced]);

  return (
    <div className="stage" data-status={status} data-kind={stage.kind} aria-hidden="true">
      <canvas ref={canvas} />
      {status === 'fallback' && <div className="stage__fallback" />}
      <div className="stage__scrim" />
    </div>
  );
}
