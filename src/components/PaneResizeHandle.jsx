import React, { useCallback, useEffect, useState } from 'react';
import { clampPaneWidth } from '../utils/vaultFilters';

export function useResizablePane(storageKey, bounds) {
  const [width, setWidthState] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw !== null) {
        return clampPaneWidth(Number(raw), bounds);
      }
    } catch {
      // ignore storage errors
    }
    return bounds.defaultWidth;
  });

  const [isResizing, setIsResizing] = useState(false);

  const setWidth = useCallback(
    (next) => {
      setWidthState((prev) => {
        const val = typeof next === 'function' ? next(prev) : next;
        const clamped = clampPaneWidth(val, bounds);
        try {
          localStorage.setItem(storageKey, String(clamped));
        } catch {
          // ignore storage errors
        }
        return clamped;
      });
    },
    [storageKey, bounds]
  );

  const resetWidth = useCallback(() => {
    setWidth(bounds.defaultWidth);
  }, [setWidth, bounds.defaultWidth]);

  const startResize = useCallback(
    (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = width;
      setIsResizing(true);

      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      function onMouseMove(ev) {
        const delta = ev.clientX - startX;
        setWidth(startWidth + delta);
      }

      function onMouseUp() {
        setIsResizing(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      }

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [width, setWidth]
  );

  useEffect(() => {
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, []);

  return {
    width,
    setWidth,
    resetWidth,
    startResize,
    isResizing,
    bounds
  };
}

export function PaneResizeHandle({ pane, title }) {
  const { width, setWidth, resetWidth, startResize, isResizing, bounds } = pane;

  function handleKeyDown(e) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setWidth((w) => w - 16);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setWidth((w) => w + 16);
    } else if (e.key === 'Enter' || e.key === '0') {
      e.preventDefault();
      resetWidth();
    }
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-valuenow={width}
      aria-valuemin={bounds.minWidth}
      aria-valuemax={bounds.maxWidth}
      tabIndex={0}
      title={title}
      onMouseDown={startResize}
      onDoubleClick={resetWidth}
      onKeyDown={handleKeyDown}
      className="group absolute top-0 -right-1.5 z-30 flex h-full w-3 cursor-col-resize items-center justify-center outline-none select-none"
    >
      {/* Full-height subtle accent line */}
      <div
        className={`h-full w-0.5 transition-colors ${
          isResizing
            ? 'bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.65)]'
            : 'bg-transparent group-hover:bg-amber-500/45 group-focus-visible:bg-amber-500/60'
        }`}
      />
      {/* Visible center pill indicator so user discovers draggability */}
      <div
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full transition-all ${
          isResizing
            ? 'h-12 w-1.5 bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.7)]'
            : 'h-9 w-1 bg-zinc-700/65 group-hover:h-11 group-hover:w-1.5 group-hover:bg-amber-400/90'
        }`}
      />
    </div>
  );
}
