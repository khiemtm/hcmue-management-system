import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';

interface RippleInstance {
  id: number;
  rect: { left: number; top: number; width: number; height: number };
  borderRadius: string;
  x: number;
  y: number;
  diameter: number;
  color: string;
}

const INTERACTIVE_SELECTOR = [
  'button:not(:disabled)',
  'a[href]',
  '[role="button"]',
  '[role="tab"]',
  'summary',
  'label:has(input[type="checkbox"]:not(:disabled))',
  'label:has(input[type="radio"]:not(:disabled))',
  '.hcmue-card-interactive',
].join(', ');

function parseRgb(bg: string): [number, number, number, number] | null {
  const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
}

function pickRippleColor(el: HTMLElement): string {
  const style = window.getComputedStyle(el);
  const bg = parseRgb(style.backgroundColor || '');
  const hasGradientBg = Boolean(style.backgroundImage && style.backgroundImage !== 'none');
  if (hasGradientBg) {
    return 'rgba(255, 255, 255, 0.36)';
  }
  if (bg && bg[3] > 0.25) {
    const lum = (0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]) / 255;
    if (lum < 0.58) {
      return 'rgba(255, 255, 255, 0.34)';
    }
  }
  const isDark = document.documentElement.classList.contains('dark');
  return isDark ? 'rgba(56, 189, 248, 0.24)' : 'rgba(30, 58, 95, 0.16)';
}

/**
 * Global Motion Engine:
 * 1) Portal-clipped pointer click ripple on EVERY interactive control across all 31 pages
 *    (never mutates `overflow` or `position` on buttons, so dropdowns/tooltips never break).
 * 2) Razor-thin GPU top route-transition progress beam whenever switching features/routes.
 */
export default function GlobalMotionEngine() {
  const location = useLocation();
  const [ripples, setRipples] = useState<RippleInstance[]>([]);
  const [routeKey, setRouteKey] = useState(0);
  const [showBar, setShowBar] = useState(false);

  // Trigger smooth top progress beam on every feature/route transition
  useEffect(() => {
    setRouteKey((k) => k + 1);
    setShowBar(true);
    const t = window.setTimeout(() => setShowBar(false), 520);
    return () => window.clearTimeout(t);
  }, [location.pathname]);

  // Global delegated pointerdown ripple
  useEffect(() => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reducedMotion) return;

    let seq = 1;
    const onPointerDown = (e: PointerEvent) => {
      // Only primary mouse click / touch tap
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;
      if (target.closest('[data-no-ripple]')) return;

      const host = target.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!host) return;
      if ((host as HTMLButtonElement).disabled || host.getAttribute('aria-disabled') === 'true') return;

      const rect = host.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12 || rect.width > window.innerWidth * 0.96 || rect.height > 320) {
        return;
      }

      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const maxDistX = Math.max(x, rect.width - x);
      const maxDistY = Math.max(y, rect.height - y);
      const diameter = Math.ceil(Math.hypot(maxDistX, maxDistY) * 2.15);
      const style = window.getComputedStyle(host);
      const borderRadius = style.borderRadius || '8px';
      const color = pickRippleColor(host);
      const id = seq++;

      setRipples((prev) => [
        ...prev.slice(-8),
        {
          id,
          rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
          borderRadius,
          x,
          y,
          diameter,
          color,
        },
      ]);

      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 490);
    };

    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {/* Razor-thin GPU Route Transition Beam */}
      {showBar && (
        <div
          key={routeKey}
          aria-hidden="true"
          className="pointer-events-none fixed top-0 left-0 right-0 z-[10001] h-[2.5px] bg-gradient-to-r from-[#1e3a5f] via-sky-400 to-emerald-400 shadow-[0_0_10px_rgba(56,189,248,0.55)] hcmue-route-progress print:hidden"
        />
      )}

      {/* Portal-clipped tactile click ripples */}
      {ripples.map((r) => (
        <div
          key={r.id}
          aria-hidden="true"
          className="pointer-events-none fixed z-[9998] overflow-hidden print:hidden"
          style={{
            left: `${r.rect.left}px`,
            top: `${r.rect.top}px`,
            width: `${r.rect.width}px`,
            height: `${r.rect.height}px`,
            borderRadius: r.borderRadius,
          }}
        >
          <span
            className="hcmue-ripple-wave"
            style={{
              left: `${r.x}px`,
              top: `${r.y}px`,
              width: `${r.diameter}px`,
              height: `${r.diameter}px`,
              background: `radial-gradient(circle, ${r.color} 0%, transparent 72%)`,
            }}
          />
        </div>
      ))}
    </>,
    document.body
  );
}
