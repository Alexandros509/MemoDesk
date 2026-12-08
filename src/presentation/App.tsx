import { useEffect, useState } from 'react';
import { useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import { DesktopShell } from './components/desktop/DesktopShell';
import { MobileM3Shell } from './components/mobile/MobileM3Shell';
import { AppModals } from './components/modals/AppModals';

export function App() {
  const initialized = useMemoDeskStore((s) => s.initialized);
  const isMobileNative = useMemoDeskStore((s) => s.isMobileNative);
  const activeLowMemoryMode = useMemoDeskStore((s) => s.activeLowMemoryMode);
  const bootstrap = useMemoDeskStore((s) => s.bootstrap);
  const settings = useMemoDeskStore((s) => s.settings);
  const setCommandOpen = useMemoDeskStore((s) => s.setCommandOpen);
  const setFocusedMemoId = useMemoDeskStore((s) => s.setFocusedMemoId);
  const hideToTray = useMemoDeskStore((s) => s.hideToTray);
  const restoreFromTray = useMemoDeskStore((s) => s.restoreFromTray);
  const toggleFullscreen = useMemoDeskStore((s) => s.toggleFullscreen);
  const triggerSync = useMemoDeskStore((s) => s.triggerSync);
  const setSyncModalOpen = useMemoDeskStore((s) => s.setSyncModalOpen);

  const [windowWidth, setWindowWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const isMobileViewport = isMobileNative ? windowWidth < 960 : windowWidth < 768;

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Keep documentElement synced with theme + typography vars so Radix UI Portals inherit tokens cleanly
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('md-app');
    root.setAttribute('data-theme', settings.theme);
    root.style.setProperty('--md-font-size', `${settings.fontSize}px`);
    root.style.setProperty('--md-line-height', `${settings.lineHeight}`);
    root.style.setProperty('--md-gap', `${settings.tileGap}px`);
  }, [settings]);

  useEffect(() => {
    const root = document.documentElement;
    if (activeLowMemoryMode) {
      root.setAttribute('data-low-memory', 'true');
    } else {
      root.removeAttribute('data-low-memory');
    }
  }, [activeLowMemoryMode]);

  // Reveal scrollbars ONLY while an element is actively scrolling, then auto-hide smoothly
  useEffect(() => {
    const timers = new WeakMap<HTMLElement, number>();
    const onScroll = (e: Event) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      target.classList.add('is-scrolling');
      const prev = timers.get(target);
      if (prev !== undefined) window.clearTimeout(prev);
      const next = window.setTimeout(() => {
        target.classList.remove('is-scrolling');
        timers.delete(target);
      }, 850);
      timers.set(target, next);
    };
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, []);

  // Global keyboard shortcuts inside the app (capture phase so Ctrl+Shift+S sync never collides with TipTap Strike)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        setCommandOpen(!useMemoDeskStore.getState().commandOpen);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        const st = useMemoDeskStore.getState();
        if (st.authUser) {
          void triggerSync({ pullRemote: true, showFeedback: true });
        } else {
          setSyncModalOpen(true);
        }
      } else if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        if (useMemoDeskStore.getState().minimizedToTray) {
          restoreFromTray();
        } else {
          void hideToTray();
        }
      } else if (e.key === 'F11') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'Escape') {
        const st = useMemoDeskStore.getState();
        if (st.helpOpen || st.syncModalOpen || st.obsidianModalOpen || st.pendingObsidianConflict) return;
        if (st.commandOpen) setCommandOpen(false);
        else if (st.focusedMemoId) setFocusedMemoId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [setCommandOpen, setFocusedMemoId, hideToTray, restoreFromTray, toggleFullscreen, triggerSync, setSyncModalOpen]);

  if (!initialized) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--fg-muted)]">
        MemoDesk 불러오는 중...
      </div>
    );
  }

  return (
    <div className="h-full w-full overflow-hidden">
      {isMobileViewport ? <MobileM3Shell /> : <DesktopShell />}
      <AppModals isMobile={isMobileViewport} />
    </div>
  );
}
