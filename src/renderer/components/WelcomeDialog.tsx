import React from 'react';

import { i18nService } from '@/services/i18n';

// Ripple rings radiating from the logo: diameter and opacity per ring.
const LOGO_RINGS: Array<{ size: number; opacity: number }> = [
  { size: 150, opacity: 0.55 },
  { size: 255, opacity: 0.4 },
  { size: 380, opacity: 0.28 },
  { size: 560, opacity: 0.16 },
];

interface WelcomeDialogProps {
  onLogin: () => void;
  loginPending: boolean;
  onCancelLogin: () => void;
  onCustomModel: () => void;
}

// First-launch gate for enterprise sign-in or a user-configured model.
const WelcomeDialog: React.FC<WelcomeDialogProps> = ({
  onLogin,
  loginPending,
  onCancelLogin,
  onCustomModel,
}) => (
    <div className="fixed inset-0 z-[60] bg-surface flex flex-col items-center overflow-hidden">
      {/* ambient brand glows: warm top-left echoing the logo, cool bottom-right echoing primary */}
      <div
        className="absolute inset-0 pointer-events-none"
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(640px 420px at 12% -6%, rgba(255, 77, 46, 0.07), transparent 70%), '
            + 'radial-gradient(720px 480px at 88% 106%, var(--lobster-gradient-1), transparent 70%)',
        }}
      />

      {/* main content */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center w-[320px]">
        {/* logo with ripple rings radiating from it, fading out before the text below */}
        <div className="relative mb-6">
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
            style={{
              width: 560,
              height: 560,
              maskImage: 'linear-gradient(to bottom, black 50%, transparent 76%)',
              WebkitMaskImage: 'linear-gradient(to bottom, black 50%, transparent 76%)',
            }}
          >
            {LOGO_RINGS.map(({ size, opacity }) => (
              <div
                key={size}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-border"
                style={{ width: size, height: size, opacity }}
              />
            ))}
          </div>
          <img
            src="logo.png"
            alt="Cogwork"
            width={72}
            height={72}
            className="relative rounded-2xl select-none"
            draggable={false}
          />
        </div>

        <h1 className="text-2xl font-semibold text-foreground mb-8 text-center">
          {i18nService.t('welcomeTitle')}
        </h1>

        {/* actions area keeps a stable height across the idle and login-pending states */}
        <div className="flex min-h-[140px] w-full flex-col items-center">
          {loginPending ? (
            <>
              {/* waiting for the browser login to complete — the gate stays until auth lands */}
              <div className="flex h-11 items-center gap-2.5 text-sm text-secondary">
                <div
                  className="h-4 w-4 rounded-full border-2 border-border border-t-foreground animate-spin"
                  aria-hidden="true"
                />
                {i18nService.t('welcomeLoginWaiting')}
              </div>
              <button
                onClick={onCancelLogin}
                className="mt-3 text-sm text-secondary hover:text-foreground underline underline-offset-2 outline-none"
              >
                {i18nService.t('back')}
              </button>
            </>
          ) : (
            <>
              {/* primary: login */}
              <button
                onClick={onLogin}
                className="w-full h-11 rounded-xl text-sm font-medium bg-action text-action-foreground transition-colors hover:bg-action-hover active:opacity-90 outline-none"
              >
                {i18nService.t('welcomeLogin')}
              </button>

              {/* secondary: custom model — quiet ghost style */}
              <button
                onClick={onCustomModel}
                className="mt-3 w-full h-11 rounded-xl text-sm font-medium text-secondary border border-border bg-transparent hover:text-foreground hover:bg-surface-raised transition-colors outline-none"
              >
                {i18nService.t('welcomeCustomModel')}
              </button>
            </>
          )}
        </div>
      </div>

    </div>
);

export default WelcomeDialog;
