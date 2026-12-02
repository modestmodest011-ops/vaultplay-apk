import React, {useState} from 'react';
import {Download, Share, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
  variant?: 'pill' | 'full' | 'menu-row';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  variant = 'pill',
}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const baseClass =
    variant === 'full'
      ? 'flex w-full min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#00FF66]/45 bg-[#00FF66]/12 px-4 py-2.5 text-sm font-semibold text-[#00FF66] transition-colors hover:bg-[#00FF66] hover:text-[#040604]'
      : variant === 'menu-row'
        ? 'flex w-full min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-sm font-semibold text-[#00FF66] bg-[#00FF66]/10 border border-[#00FF66]/35 hover:bg-[#00FF66]/18'
        : 'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full border border-[#00FF66]/45 bg-[#00FF66]/12 px-4 text-xs sm:text-sm font-semibold text-[#00FF66] transition-colors hover:bg-[#00FF66] hover:text-[#040604] whitespace-nowrap';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`${baseClass} ${className}`}
      >
        {variant === 'menu-row' ? (
          <>
            <span className="flex items-center gap-3">
              <Download className="h-4 w-4 shrink-0 text-[#00FF66]" aria-hidden="true" />
              <span>Install App</span>
            </span>
            <span className="text-xs text-[#9CA8A0]">Offline PWA</span>
          </>
        ) : (
          <>
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Install App</span>
          </>
        )}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`${baseClass} ${className}`}
        >
          {variant === 'menu-row' ? (
            <>
              <span className="flex items-center gap-3">
                <Share className="h-4 w-4 shrink-0 text-[#00FF66]" aria-hidden="true" />
                <span>Install on iOS</span>
              </span>
              <span className="text-xs text-[#9CA8A0]">Add to Home</span>
            </>
          ) : (
            <>
              <Share className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Install on iOS</span>
            </>
          )}
        </button>

        {showIOSGuide && (
          <div
            className="vp-backdrop-in fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#040604]/85 backdrop-blur-md p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-guide-title"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="vp-sheet-in w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#00FF66]/35 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#00FF66]">VaultPlay PWA</p>
                  <h3 id="ios-install-guide-title" className="text-lg font-bold text-[#F4F7F5]">
                    Install on iPhone &amp; iPad
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close iOS install instructions"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm leading-relaxed text-[#9CA8A0]">
                <li>
                  1. Tap the <strong className="text-[#F4F7F5]">Share</strong> button in your
                  Safari toolbar.
                </li>
                <li>
                  2. Scroll down and tap{' '}
                  <strong className="text-[#F4F7F5]">Add to Home Screen</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 flex w-full min-h-[44px] items-center justify-center rounded-full bg-[#00FF66] px-4 text-sm font-semibold text-[#040604] hover:opacity-90"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
