import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

interface ProductRailProps {
  children: ReactNode;
  label: string;
  resetKey: string;
}

export function ProductRail({ children, label, resetKey }: ProductRailProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ overflowing: false, left: false, right: false });

  const updateEdges = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges({
      overflowing: max > 4,
      left: el.scrollLeft > 4,
      right: el.scrollLeft < max - 4
    });
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollTo({ left: 0, behavior: 'smooth' });
    updateEdges();
  }, [resetKey, updateEdges]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const observer = new ResizeObserver(updateEdges);
    observer.observe(el);
    updateEdges();
    return () => observer.disconnect();
  }, [updateEdges]);

  const scrollByCard = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>('.product-card, .llh-card');
    const step = card ? card.offsetWidth + 16 : Math.round(el.clientWidth * 0.8);
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    scrollByCard(event.key === 'ArrowRight' ? 1 : -1);
  };

  return (
    <div className="product-rail">
      <button
        type="button"
        className="product-rail__nav product-rail__nav--prev"
        aria-label="Scroll catalogue left"
        onClick={() => scrollByCard(-1)}
        disabled={!edges.left}
        hidden={!edges.overflowing}
      >
        <span aria-hidden="true">‹</span>
      </button>

      <div
        ref={trackRef}
        className="product-rail__track"
        dir="ltr"
        role="region"
        aria-label={label}
        tabIndex={0}
        onScroll={updateEdges}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>

      <button
        type="button"
        className="product-rail__nav product-rail__nav--next"
        aria-label="Scroll catalogue right"
        onClick={() => scrollByCard(1)}
        disabled={!edges.right}
        hidden={!edges.overflowing}
      >
        <span aria-hidden="true">›</span>
      </button>
    </div>
  );
}