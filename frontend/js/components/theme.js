(function () {
  const STORAGE_KEY = 'almaarefa-theme';
  const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

  function normalizePreference(raw) {
    if (raw === 'dark' || raw === 'night') return 'dark';
    if (raw === 'light' || raw === 'paper' || raw === 'day') return 'light';
    if (raw === 'system') return 'system';
    return 'system';
  }

  function getThemePreference() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return normalizePreference(raw);
    } catch {
      // Ignore storage access errors
    }
    return 'system';
  }

  function resolveTheme(preference) {
    const pref = normalizePreference(preference);
    if (pref === 'dark') return 'dark';
    if (pref === 'light') return 'light';
    return window.matchMedia && window.matchMedia(DARK_MEDIA_QUERY).matches
      ? 'dark'
      : 'light';
  }

  function getSavedTheme() {
    return resolveTheme(getThemePreference());
  }

  function applyTheme(preference) {
    const pref = normalizePreference(preference);
    const resolved = resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', resolved);
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // Ignore storage access errors
    }
    renderThemeSwitchers(resolved);
    try {
      window.dispatchEvent(
        new CustomEvent('almaarefa:theme-change', {
          detail: { preference: pref, resolved },
        })
      );
    } catch {
      // Ignore event dispatch errors
    }
  }

  function renderThemeSwitchers(theme) {
    const containers = document.querySelectorAll('[data-theme-switcher]');
    const isLight = theme === 'light';
    const t = window.I18n?.t?.bind(window.I18n);
    const groupAria = t ? t('common.themeGroupAria') : 'Color theme';
    const lightLabel = t ? t('common.themeLight') : 'Light';
    const darkLabel = t ? t('common.themeDark') : 'Dark';
    const lightTitle = t ? t('common.themeLightTitle') : 'Light — Premium Ivory';
    const darkTitle = t ? t('common.themeDarkTitle') : 'Dark — Obsidian & Luminous Teal';
    containers.forEach((container) => {
      container.innerHTML = `
        <div
          role="radiogroup"
          aria-label="${groupAria}"
          class="relative inline-flex items-center p-1 rounded-full bg-surface-2 border border-line shadow-sm"
        >
          <button
            type="button"
            role="radio"
            data-set-theme="light"
            aria-checked="${isLight}"
            title="${lightTitle}"
            class="relative z-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer ${
              isLight
                ? 'bg-surface-3 text-brand-700 shadow-sm ring-1 ring-line'
                : 'text-slate-500 hover:text-slate-900'
            }"
          >
            <i data-lucide="sun" class="w-3.5 h-3.5 ${isLight ? 'text-gold-600' : ''}"></i>
            <span class="hidden sm:inline">${lightLabel}</span>
          </button>
          <button
            type="button"
            role="radio"
            data-set-theme="dark"
            aria-checked="${!isLight}"
            title="${darkTitle}"
            class="relative z-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer ${
              !isLight
                ? 'bg-surface-3 text-brand-700 shadow-sm ring-1 ring-line'
                : 'text-slate-500 hover:text-slate-900'
            }"
          >
            <i data-lucide="moon" class="w-3.5 h-3.5 ${!isLight ? 'text-brand-600' : ''}"></i>
            <span class="hidden sm:inline">${darkLabel}</span>
          </button>
        </div>
      `;
    });

    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-set-theme]');
    if (btn) {
      applyTheme(btn.getAttribute('data-set-theme'));
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(getThemePreference());
  });

  window.addEventListener('almaarefa:lang-change', () => {
    renderThemeSwitchers(getSavedTheme());
  });

  if (window.matchMedia) {
    const mediaQuery = window.matchMedia(DARK_MEDIA_QUERY);
    const onSystemThemeChange = () => {
      if (getThemePreference() === 'system') {
        const resolved = resolveTheme('system');
        document.documentElement.setAttribute('data-theme', resolved);
        renderThemeSwitchers(resolved);
        try {
          window.dispatchEvent(
            new CustomEvent('almaarefa:theme-change', {
              detail: { preference: 'system', resolved },
            })
          );
        } catch {
          // Ignore event dispatch errors
        }
      }
    };
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', onSystemThemeChange);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(onSystemThemeChange);
    }
  }

  window.ThemeManager = {
    applyTheme,
    getSavedTheme,
    getThemePreference,
    resolveTheme,
  };
})();
