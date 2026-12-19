/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    fontSize: {
      xs: ['var(--lobster-text-xs)', { lineHeight: 'var(--lobster-leading-xs)' }],
      sm: ['var(--lobster-text-sm)', { lineHeight: 'var(--lobster-leading-sm)' }],
      base: ['var(--lobster-text-base)', { lineHeight: 'var(--lobster-leading-base)' }],
      lg: ['var(--lobster-text-lg)', { lineHeight: 'var(--lobster-leading-lg)' }],
      xl: ['var(--lobster-text-xl)', { lineHeight: 'var(--lobster-leading-xl)' }],
      '2xl': ['var(--lobster-text-2xl)', { lineHeight: 'var(--lobster-leading-2xl)' }],
      '3xl': ['var(--lobster-text-3xl)', { lineHeight: 'var(--lobster-leading-3xl)' }],
      '4xl': ['var(--lobster-text-4xl)', { lineHeight: 'var(--lobster-leading-4xl)' }],
      '5xl': ['calc(var(--lobster-text-4xl) * 1.333)', { lineHeight: '1' }],
      '6xl': ['calc(var(--lobster-text-4xl) * 1.667)', { lineHeight: '1' }],
      '7xl': ['calc(var(--lobster-text-4xl) * 2)', { lineHeight: '1' }],
      '8xl': ['calc(var(--lobster-text-4xl) * 2.667)', { lineHeight: '1' }],
      '9xl': ['calc(var(--lobster-text-4xl) * 3.556)', { lineHeight: '1' }],
    },
    fontWeight: {
      thin: '100',
      extralight: '200',
      light: '300',
      normal: 'var(--lobster-ui-font-weight-normal, 400)',
      medium: 'var(--lobster-ui-font-weight-medium, 500)',
      semibold: '600',
      bold: '700',
      extrabold: '800',
      black: '900',
    },
    extend: {
      fontFamily: {
        sans: ['var(--lobster-font-sans)'],
        mono: ['var(--lobster-font-mono)'],
      },
      boxShadow: {
        sm: 'var(--lobster-shadow-subtle, 0 1px 2px rgba(26,28,31,0.035))',
        DEFAULT: 'var(--lobster-shadow-card, 0 2px 8px rgba(26,28,31,0.035), 0 1px 2px rgba(26,28,31,0.025))',
        md: 'var(--lobster-shadow-card, 0 2px 8px rgba(26,28,31,0.035), 0 1px 2px rgba(26,28,31,0.025))',
        lg: 'var(--lobster-shadow-elevated, 0 12px 36px -24px rgba(26,28,31,0.2), 0 1px 2px rgba(26,28,31,0.04))',
        xl: 'var(--lobster-shadow-elevated, 0 12px 36px -24px rgba(26,28,31,0.2), 0 1px 2px rgba(26,28,31,0.04))',
        '2xl': 'var(--lobster-shadow-modal, 0 28px 70px -38px rgba(26,28,31,0.28), 0 8px 22px -18px rgba(26,28,31,0.1))',
        subtle: 'var(--lobster-shadow-subtle, 0 1px 2px rgba(26,28,31,0.035))',
        card: 'var(--lobster-shadow-card, 0 2px 8px rgba(26,28,31,0.035), 0 1px 2px rgba(26,28,31,0.025))',
        elevated: 'var(--lobster-shadow-elevated, 0 12px 36px -24px rgba(26,28,31,0.2), 0 1px 2px rgba(26,28,31,0.04))',
        modal: 'var(--lobster-shadow-modal, 0 28px 70px -38px rgba(26,28,31,0.28), 0 8px 22px -18px rgba(26,28,31,0.1))',
        popover: 'var(--lobster-shadow-popover, 0 12px 36px -24px rgba(26,28,31,0.2), 0 1px 2px rgba(26,28,31,0.04))',
        // Wide, faint halo for the prompt composer on the white canvas.
        composer: 'var(--lobster-shadow-composer, 0 12px 32px -24px rgba(26,28,31,0.18), 0 1px 2px rgba(26,28,31,0.035))',
        'glow-accent': '0 0 20px var(--lobster-primary-muted)',
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'fade-in-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in-down': {
          '0%': { opacity: '0', transform: 'translateY(-8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        shake: {
          '0%, 100%': { transform: 'translateX(0)' },
          '20%': { transform: 'translateX(-3px)' },
          '40%': { transform: 'translateX(3px)' },
          '60%': { transform: 'translateX(-2px)' },
          '80%': { transform: 'translateX(2px)' },
        },
        'message-in': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.2s ease-out',
        'fade-in-up': 'fade-in-up 0.25s ease-out',
        'fade-in-down': 'fade-in-down 0.2s ease-out',
        'scale-in': 'scale-in 0.2s ease-out',
        shimmer: 'shimmer 1.5s infinite',
        shake: 'shake 0.4s ease-in-out',
        // No fill mode on purpose: a filled opacity/transform animation keeps
        // the element a stacking context forever, which traps in-message
        // popovers (z-50) below later sibling messages. The entry animation
        // has no delay and ends at the natural state, so no fill is needed.
        'message-in': 'message-in 0.25s ease-out',
      },
      transitionTimingFunction: {
        smooth: 'cubic-bezier(0.4, 0, 0.2, 1)',
      },
      typography: {
        DEFAULT: {
          css: {
            color: 'var(--lobster-text-primary)',
            a: {
              color: 'var(--lobster-primary)',
              '&:hover': {
                color: 'var(--lobster-primary-hover)',
              },
            },
            code: {
              color: 'var(--lobster-text-primary)',
              backgroundColor: 'var(--lobster-surface-raised)',
              padding: '0.2em 0.4em',
              borderRadius: '0.25rem',
              fontWeight: '400',
            },
            'code::before': {
              content: '""',
            },
            'code::after': {
              content: '""',
            },
            pre: {
              backgroundColor: 'var(--lobster-surface-raised)',
              color: 'var(--lobster-text-primary)',
              padding: '1em',
              borderRadius: '0.75rem',
              overflowX: 'auto',
            },
            blockquote: {
              borderLeftColor: 'var(--lobster-primary)',
              color: 'var(--lobster-text-secondary)',
            },
            h1: { color: 'var(--lobster-text-primary)' },
            h2: { color: 'var(--lobster-text-primary)' },
            h3: { color: 'var(--lobster-text-primary)' },
            h4: { color: 'var(--lobster-text-primary)' },
            strong: { color: 'var(--lobster-text-primary)' },
            table: { marginTop: '0', marginBottom: '0' },
          },
        },
      },
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
    require('./src/renderer/theme/tailwind/plugin.cjs'),
  ],
}
