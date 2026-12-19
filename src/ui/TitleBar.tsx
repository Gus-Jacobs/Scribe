import React, { useEffect, useRef, useState } from 'react';
import appIcon from '../../assets/icon-square.png';

/**
 * The window's title bar on Windows and Linux. The OS title bar is hidden and
 * only its minimize / maximize / close buttons are drawn (the "window controls
 * overlay"), so this strip carries the theme's toolbar color instead of a plain
 * black or white bar. It renders nothing on macOS, which keeps its native bar.
 */

interface WindowControlsOverlay extends EventTarget {
  visible: boolean;
  getTitlebarAreaRect(): DOMRect;
}

const getOverlay = (): WindowControlsOverlay | undefined =>
  (navigator as unknown as { windowControlsOverlay?: WindowControlsOverlay }).windowControlsOverlay;

/** "rgb(31, 41, 55)" → "#1f2937". */
const cssColorToHex = (css: string): string | null => {
  const m = css.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  if (!m) return null;
  return '#' + m.slice(1, 4).map(n => Number(n).toString(16).padStart(2, '0')).join('');
};

interface Area {
  left: number;
  right: number;
  height: number;
}

const readArea = (overlay: WindowControlsOverlay): Area => {
  const rect = overlay.getTitlebarAreaRect();
  return {
    left: rect.x,
    right: Math.max(0, window.innerWidth - (rect.x + rect.width)),
    height: rect.height || 32,
  };
};

const TitleBar = ({ title, themeKey }: { title: string; themeKey: string }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Area | null>(() => {
    const overlay = getOverlay();
    return overlay?.visible ? readArea(overlay) : null;
  });

  // Keep clear of the OS buttons as the window resizes or the overlay changes.
  useEffect(() => {
    const overlay = getOverlay();
    if (!overlay) return;
    const update = () => setArea(overlay.visible ? readArea(overlay) : null);
    update();
    overlay.addEventListener('geometrychange', update);
    window.addEventListener('resize', update);
    return () => {
      overlay.removeEventListener('geometrychange', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  // Tint the OS buttons with the theme's text color whenever the theme changes.
  const visible = !!area;
  useEffect(() => {
    if (!visible || !ref.current) return;
    const hex = cssColorToHex(getComputedStyle(ref.current).color);
    if (hex) window.api?.setTitleBarColors?.({ symbolColor: hex }).catch(() => undefined);
  }, [themeKey, visible]);

  if (!area) return null;

  return (
    <div
      ref={ref}
      // Laid out like a native Windows title bar: icon at the far left, then the title.
      className="flex items-center gap-2 select-none"
      style={{
        height: area.height,
        paddingLeft: area.left + 8,
        paddingRight: area.right + 8,
        fontFamily: "'Segoe UI', system-ui, sans-serif",
        fontSize: 12,
        // Lets the strip move the window; double-click maximizes, like any title bar.
        WebkitAppRegion: 'drag',
      } as React.CSSProperties}
    >
      <img src={appIcon} alt="" width={16} height={16} draggable={false} className="shrink-0" />
      <span className="truncate">{title}</span>
    </div>
  );
};

export default TitleBar;
