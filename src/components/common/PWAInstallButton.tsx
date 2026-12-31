import React, { useState } from 'react';
import { Download, MonitorSmartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install LifeDesk"
        className={
          className ||
          `inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-strong)] hover:bg-[var(--surface-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? 'h-10 w-10' : 'px-3 py-2 text-xs font-medium min-h-[38px]'
          }`
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        {!compact && <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>}
      </button>

      {showGuide && (
        <div
          className="ld-modal-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="ld-modal-surface w-full sm:max-w-md rounded-t-2xl sm:rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-muted)] sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <MonitorSmartphone className="h-5 w-5 text-[var(--accent-secondary)] shrink-0" />
                <h3
                  id="pwa-guide-title"
                  className="text-base font-semibold text-[var(--text-primary)]"
                >
                  Install LifeDesk as an app
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-[var(--text-strong)] list-decimal list-inside">
                <li>
                  Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and select <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Confirm by tapping <strong>Add</strong> in the top-right corner.
                </li>
              </ol>
            ) : isAndroid ? (
              <div className="mt-4 space-y-3 text-sm text-[var(--text-strong)]">
                <p>Install LifeDesk on your Android phone or tablet for full-screen offline use:</p>
                <ol className="space-y-2 list-decimal list-inside">
                  <li>
                    Open the browser menu (<code>⋮</code>) in Chrome or Edge.
                  </li>
                  <li>
                    Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </li>
                  <li>
                    Confirm installation to launch LifeDesk from your app drawer or home screen.
                  </li>
                </ol>
                <p className="text-xs text-[var(--text-secondary)]">
                  Tip: Open LifeDesk once while online so every module and sound works offline.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-[var(--text-strong)]">
                <p>You can install LifeDesk directly from your browser on Windows, Android, macOS, or Linux:</p>
                <ul className="space-y-2 list-disc list-inside">
                  <li>
                    <strong>Microsoft Edge:</strong> Click the menu (<code>…</code>) →{' '}
                    <strong>Apps</strong> → <strong>Install this site as an app</strong>.
                  </li>
                  <li>
                    <strong>Google Chrome (Desktop):</strong> Click the install icon in the address
                    bar, or menu (<code>⋮</code>) → <strong>Cast, save, and share</strong> →{' '}
                    <strong>Install page as app</strong>.
                  </li>
                  <li>
                    <strong>Android Chrome / Tablet:</strong> Open menu (<code>⋮</code>) →{' '}
                    <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </li>
                </ul>
                <p className="text-xs text-[var(--text-secondary)]">
                  Once installed, LifeDesk launches in standalone mode and works offline with all
                  data stored locally in IndexedDB.
                </p>
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-0 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
