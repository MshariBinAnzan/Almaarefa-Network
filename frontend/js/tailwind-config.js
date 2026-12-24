// Tailwind CDN config. Theme colours resolve to OKLCH CSS variables defined in
// css/styles.css, so switching data-theme on <html> re-skins every utility.
const oklchVar = (name) => `oklch(var(${name}) / <alpha-value>)`;
const scale = (prefix, steps) =>
  Object.fromEntries(steps.map((s) => [s, oklchVar(`--c-${prefix}-${s}`)]));

const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

window.tailwind = window.tailwind || {};
window.tailwind.config = {
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          '"IBM Plex Sans Arabic"',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
      },
      colors: {
        // Card surface alias (kept as `white` so existing bg-white classes theme correctly)
        white: oklchVar('--c-white'),
        truewhite: '#FFFFFF',
        slate: scale('slate', STEPS),
        brand: scale('brand', STEPS),
        gold: scale('gold', STEPS),

        // Elevation ladder: page base -> card -> sub-card -> popover / active pill
        surface: {
          0: oklchVar('--surface-0'),
          1: oklchVar('--surface-1'),
          2: oklchVar('--surface-2'),
          3: oklchVar('--surface-3'),
        },

        // Translucent hairlines for cards, inputs, dividers and modals
        line: {
          DEFAULT: 'var(--line)',
          inverse: 'rgb(255 255 255 / 0.12)', // on always-dark panels (hero, trust card)
        },

        // Theme-independent colours for text/fills that sit on brand or dark panels
        inverse: {
          DEFAULT: 'oklch(100% 0 0 / <alpha-value>)',
          muted: 'oklch(93.2% 0.032 255.6 / <alpha-value>)',
          subtle: 'oklch(88.2% 0.057 254.1 / <alpha-value>)',
          accent: 'oklch(80.9% 0.096 251.8 / <alpha-value>)',
        },
        logo: 'oklch(48.4% 0.087 222.5 / <alpha-value>)',

        toast: {
          DEFAULT: oklchVar('--toast-bg'),
          fg: oklchVar('--toast-fg'),
          muted: oklchVar('--toast-muted'),
          hover: oklchVar('--toast-hover'),
        },

        teal: {
          500: 'oklch(60% 0.104 184.7 / <alpha-value>)',
          600: 'oklch(51.1% 0.086 186.4 / <alpha-value>)',
        },
      },
    },
  },
};
