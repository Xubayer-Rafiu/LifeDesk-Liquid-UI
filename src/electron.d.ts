export type FloatingWindowAction = 'toggle' | 'reset' | 'return' | 'close';

export interface FloatingWindowThemePayload {
  effective: 'light' | 'dark';
  uiMaterial?: 'default' | 'liquid-glass' | 'frosted-glass';
  tokens: Record<string, string>;
  shadow: string;
}

export interface FloatingWindowStatePayload {
  id: string;
  kind: 'timer' | 'stopwatch';
  label: string;
  displayText: string;
  millisSuffix?: string;
  subText?: string;
  running: boolean;
  completed?: boolean;
  progress?: number;
  durationMs?: number;
  remainingMs?: number;
  baseMs?: number;
  startedAtMs?: number | null;
  soundUrl?: string;
  soundEnabled?: boolean;
  soundVolume?: number;
  theme?: FloatingWindowThemePayload;
}

export interface ElectronFloatingWindowPayload {
  id: string;
  kind: 'timer' | 'stopwatch';
  label: string;
  width?: number;
  height?: number;
  alwaysOnTop?: boolean;
  frame?: boolean;
  transparent?: boolean;
  resizable?: boolean;
  initialState?: FloatingWindowStatePayload;
}

export interface ElectronAPI {
  isElectron?: boolean;
  openFloatingWindow?: (payload: ElectronFloatingWindowPayload) => Promise<boolean>;
  closeFloatingWindow?: (id: string) => Promise<void>;
  isFloatingWindowOpen?: (id: string) => Promise<boolean>;
  syncFloatingWindowState?: (payload: FloatingWindowStatePayload) => void;
  syncFloatingWindowTheme?: (theme: FloatingWindowThemePayload) => void;
  onFloatingWindowAction?: (
    listener: (payload: { id: string; action: FloatingWindowAction }) => void
  ) => (() => void) | void;
  onFloatingWindowClosed?: (listener: (payload: { id: string }) => void) => (() => void) | void;
  focusMainWindow?: () => Promise<void>;
  setZoomFactor?: (factor: number) => void;
  getZoomFactor?: () => number;
  setFullScreen?: (enabled: boolean) => Promise<void>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
    documentPictureInPicture?: {
      window: Window | null;
      requestWindow: (options?: {
        width?: number;
        height?: number;
        disallowReturnToOpener?: boolean;
      }) => Promise<Window>;
      addEventListener: (type: string, listener: EventListener) => void;
      removeEventListener: (type: string, listener: EventListener) => void;
    };
  }
}

export {};
