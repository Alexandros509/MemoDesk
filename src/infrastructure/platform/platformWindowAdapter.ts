import { Capacitor } from '@capacitor/core';
import type { PcRuntimePrefs, PlatformWindowPort, WindowStateSnapshot } from '@/domain/ports';

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function isCapacitorNativeRuntime(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export class TauriOrWebWindowAdapter implements PlatformWindowPort {
  readonly isDesktopNative: boolean = isTauriRuntime();
  readonly isMobileNative: boolean = isCapacitorNativeRuntime();
  readonly desktopOS: PlatformWindowPort['desktopOS'] = !this.isDesktopNative ? undefined
    : /mac/i.test(navigator.platform) ? 'macos' : /win/i.test(navigator.platform) ? 'windows' : 'linux';

  async startDrag(): Promise<void> {
    if (!this.isDesktopNative) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().startDragging();
  }

  async minimize(): Promise<void> {
    if (!this.isDesktopNative) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().minimize();
  }

  async isMaximized(): Promise<boolean> {
    if (this.isDesktopNative) {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      return getCurrentWindow().isMaximized();
    }
    return typeof document !== 'undefined' && Boolean(document.fullscreenElement);
  }

  async toggleMaximize(): Promise<boolean> {
    if (this.isDesktopNative) {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      // If currently in borderless F11 fullscreen, exit fullscreen first so taskbar returns cleanly
      if (await win.isFullscreen()) {
        await win.setFullscreen(false);
        return win.isMaximized();
      }
      await win.toggleMaximize();
      return win.isMaximized();
    }
    // Web browser fallback: toggle document fullscreen
    return this.toggleFullscreen();
  }

  async toggleFullscreen(): Promise<boolean> {
    if (this.isDesktopNative) {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      const next = !(await win.isFullscreen());
      await win.setFullscreen(next);
      return next;
    }
    if (typeof document !== 'undefined') {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.().catch(() => undefined);
        return Boolean(document.fullscreenElement);
      } else {
        await document.exitFullscreen?.().catch(() => undefined);
        return false;
      }
    }
    return false;
  }

  onWindowStateChange(listener: (state: WindowStateSnapshot) => void): () => void {
    if (this.isDesktopNative) {
      let disposed = false;
      let unlistenResize: (() => void) | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;

      void import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
        if (disposed) return;
        const win = getCurrentWindow();
        const emitCurrent = async () => {
          if (disposed) return;
          try {
            const [maximized, fullscreen] = await Promise.all([
              win.isMaximized(),
              win.isFullscreen(),
            ]);
            if (!disposed) {
              listener({ maximized, fullscreen });
            }
          } catch {
            // Ignore transient window state query errors
          }
        };

        await emitCurrent();
        const unlisten = await win.onResized(() => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            void emitCurrent();
          }, 60);
        });
        if (disposed) {
          unlisten();
        } else {
          unlistenResize = unlisten;
        }
      });

      return () => {
        disposed = true;
        if (timer) clearTimeout(timer);
        if (unlistenResize) unlistenResize();
      };
    }

    if (typeof document !== 'undefined') {
      const onFsChange = () => {
        const fs = Boolean(document.fullscreenElement);
        listener({ maximized: fs, fullscreen: fs });
      };
      document.addEventListener('fullscreenchange', onFsChange);
      return () => document.removeEventListener('fullscreenchange', onFsChange);
    }

    return () => undefined;
  }

  onHardwareBackButton(handler: () => boolean): () => void {
    if (!this.isMobileNative) {
      return () => undefined;
    }

    let disposed = false;
    let removeHandle: (() => Promise<void>) | null = null;

    void import('@capacitor/app').then(async ({ App: CapApp }) => {
      if (disposed) return;
      const listener = await CapApp.addListener('backButton', ({ canGoBack }) => {
        const handled = handler();
        if (!handled && !canGoBack) {
          void CapApp.minimizeApp();
        }
      });
      if (disposed) {
        await listener.remove();
      } else {
        removeHandle = () => listener.remove();
      }
    });

    return () => {
      disposed = true;
      if (removeHandle) void removeHandle();
    };
  }

  async hideToTray(): Promise<void> {
    if (!this.isDesktopNative) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().hide();
  }

  async setAlwaysOnTop(pinned: boolean): Promise<void> {
    if (!this.isDesktopNative) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().setAlwaysOnTop(pinned);
  }

  async getPcRuntimePrefs(): Promise<PcRuntimePrefs> {
    if (!this.isDesktopNative) {
      return { lowMemoryMode: false, activeLowMemoryMode: false };
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<PcRuntimePrefs>('get_pc_runtime_prefs');
  }

  async setLowMemoryMode(enabled: boolean): Promise<PcRuntimePrefs> {
    if (!this.isDesktopNative) {
      return { lowMemoryMode: false, activeLowMemoryMode: false };
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<PcRuntimePrefs>('set_low_memory_mode', { enabled });
  }

  async relaunchApp(): Promise<void> {
    if (!this.isDesktopNative) return;
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('relaunch_app');
  }
}
