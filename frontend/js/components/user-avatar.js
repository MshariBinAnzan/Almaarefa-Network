(function () {
  const { escapeHtml } = window.Validators;

  const SIZE_CLASSES = {
    xs: 'w-6 h-6',
    sm: 'w-8 h-8',
    md: 'w-9 h-9',
    card: 'w-10 h-10',
    lg: 'w-12 h-12',
    xl: 'w-16 h-16 sm:w-20 sm:h-20',
  };

  const MAJOR_TONES = {
    CS: 'bg-brand-700 text-inverse',
    IS: 'bg-sky-700 text-white',
    MED: 'bg-emerald-700 text-white',
    PHARM: 'bg-indigo-700 text-white',
  };

  function resolveMajorCode({ departmentCode, departmentName, department } = {}) {
    const direct = (departmentCode || department?.code || '').trim().toUpperCase();
    if (direct) return direct.slice(0, 6);

    const name = (departmentName || department?.name || '').trim();
    if (!name || name.toLowerCase() === 'almaarefa university') {
      return 'AU';
    }
    const words = name
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w && !['and', 'of', 'the', 'in', 'for'].includes(w.toLowerCase()));
    if (words.length >= 2) {
      return words
        .map((w) => w[0])
        .join('')
        .slice(0, 5)
        .toUpperCase();
    }
    return words[0].slice(0, 4).toUpperCase();
  }

  function resolveTextSizeClass(size, code) {
    const len = code.length;
    if (size === 'xl') {
      if (len >= 5) return 'text-sm sm:text-base';
      if (len >= 3) return 'text-base sm:text-lg';
      return 'text-lg sm:text-xl';
    }
    if (size === 'lg') {
      return len >= 4 ? 'text-xs' : 'text-sm';
    }
    if (size === 'xs') {
      return len >= 4 ? 'text-[8px]' : 'text-[10px]';
    }
    if (size === 'sm') {
      return len >= 5 ? 'text-[9px]' : len >= 3 ? 'text-[10px]' : 'text-xs';
    }
    // md / card
    if (len >= 5) return 'text-[9px]';
    if (len >= 3) return 'text-[11px]';
    return 'text-xs';
  }

  function render({
    fullName = 'Student',
    avatarUrl = null,
    departmentCode = null,
    departmentName = null,
    department = null,
    size = 'card',
    extraClass = '',
  } = {}) {
    const sizeCls = SIZE_CLASSES[size] || SIZE_CLASSES.card;
    const majorCode = resolveMajorCode({ departmentCode, departmentName, department });
    const textCls = resolveTextSizeClass(size, majorCode);
    const toneCls = MAJOR_TONES[majorCode] || 'bg-brand-700 text-inverse';
    const cleanUrl = typeof avatarUrl === 'string' && avatarUrl.trim() ? avatarUrl.trim() : '';
    const safeCode = escapeHtml(majorCode);
    const safeName = escapeHtml(fullName || majorCode);

    if (!cleanUrl) {
      return `
        <div
          aria-label="${safeName} (${safeCode})"
          title="${safeName} · ${safeCode}"
          class="${sizeCls} rounded-full ${toneCls} font-extrabold tracking-tight flex items-center justify-center ${textCls} border border-line select-none shrink-0 ${extraClass}"
        >
          <span>${safeCode}</span>
        </div>
      `;
    }

    return `
      <div
        title="${safeName} · ${safeCode}"
        class="${sizeCls} rounded-full ${toneCls} font-extrabold tracking-tight flex items-center justify-center ${textCls} border border-line select-none shrink-0 overflow-hidden relative ${extraClass}"
      >
        <img
          src="${escapeHtml(cleanUrl)}"
          alt="${safeName}"
          class="w-full h-full object-cover"
          onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';"
        />
        <span style="display:none" class="w-full h-full items-center justify-center">${safeCode}</span>
      </div>
    `;
  }

  window.UserAvatar = {
    render,
    resolveMajorCode,
  };
})();
