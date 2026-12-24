(function () {
  const { escapeHtml, safeUrl } = window.Validators;

  document.addEventListener(
    'error',
    (e) => {
      const target = e.target;
      if (
        target &&
        target.tagName === 'IMG' &&
        target.hasAttribute('data-avatar-img')
      ) {
        target.style.display = 'none';
        if (target.nextElementSibling) {
          target.nextElementSibling.style.display = 'flex';
        }
      }
    },
    true
  );

  const SIZE_CLASSES = {
    xs: 'w-6 h-6',
    sm: 'w-8 h-8',
    md: 'w-9 h-9',
    card: 'w-10 h-10',
    lg: 'w-12 h-12',
    xl: 'w-16 h-16 sm:w-20 sm:h-20',
  };

  // Harmonious academic multi-color gradients (Teal, Gold, Emerald, Cyan, Sapphire)
  const GRADIENT_PALETTES = [
    'linear-gradient(135deg, #0b6e7c 0%, #0e8a9c 55%, #22b8cf 100%)', // University Teal -> Luminous Cyan
    'linear-gradient(135deg, #0b6e7c 0%, #10b981 100%)',              // Deep Teal -> Emerald
    'linear-gradient(135deg, #0f766e 0%, #c89428 100%)',              // Academic Teal -> Warm Gold
    'linear-gradient(135deg, #065f46 0%, #0e8a9c 100%)',              // Forest Emerald -> Teal
    'linear-gradient(135deg, #0369a1 0%, #0b6e7c 60%, #14b8a6 100%)', // Sapphire -> Teal -> Aqua
    'linear-gradient(135deg, #b45309 0%, #d97706 55%, #0e8a9c 100%)', // Amber Gold -> Teal
    'linear-gradient(135deg, #115e59 0%, #0284c7 100%)',              // Pine Teal -> Sky
    'linear-gradient(135deg, #1d4ed8 0%, #0e8a9c 100%)',              // Indigo Blue -> Luminous Teal
  ];

  function hashString(input) {
    const str = String(input || 'Almaarefa');
    let hash = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash);
  }

  function resolveInitials(fullName) {
    const raw = String(fullName || '').trim();
    if (!raw) return 'AU';

    const cleaned = raw
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .trim();
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length === 0) return 'AU';

    const firstWord = words[0];
    const lastWord = words.length > 1 ? words[words.length - 1] : '';

    // Arabic detection: join first letter of first & last word cleanly
    const isArabic = /[\u0600-\u06FF]/.test(cleaned);
    if (isArabic) {
      if (lastWord) {
        return `${firstWord[0]} ${lastWord[0]}`;
      }
      return firstWord.slice(0, 2);
    }

    if (lastWord) {
      return `${firstWord[0]}${lastWord[0]}`.toUpperCase();
    }
    return firstWord.slice(0, 2).toUpperCase();
  }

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

  function resolveTextSizeClass(size, initials) {
    const len = initials.replace(/\s+/g, '').length;
    if (size === 'xl') return len >= 2 ? 'text-xl sm:text-2xl' : 'text-2xl';
    if (size === 'lg') return 'text-sm';
    if (size === 'xs') return 'text-[10px]';
    if (size === 'sm') return 'text-[11px]';
    return 'text-xs sm:text-sm';
  }

  // Shared 14-major college grouping helper for Sign-Up & Profile Settings
  const COLLEGE_GROUPS = [
    {
      label: 'College of Medicine',
      codes: ['MED'],
    },
    {
      label: 'College of Pharmacy',
      codes: ['PHARM'],
    },
    {
      label: 'College of Applied Medical Sciences',
      codes: ['NURS', 'ANES', 'EMS', 'RC', 'HIS'],
    },
    {
      label: 'College of Computing & Engineering',
      codes: ['CS', 'IS', 'IE'],
    },
    {
      label: 'College of Business & Management',
      codes: ['ACC', 'FIN', 'BAAI', 'OSCM'],
    },
  ];

  function renderMajorOptions(departments, selectedId = '') {
    const i18n = window.I18n;
    if (!Array.isArray(departments) || departments.length === 0) {
      const emptyLabel = i18n ? i18n.t('common.noMajorsAvailable') : 'No majors available';
      return `<option value="">${escapeHtml(emptyLabel)}</option>`;
    }
    const byCode = new Map();
    const usedIds = new Set();
    departments.forEach((d) => {
      if (d?.code) byCode.set(String(d.code).toUpperCase(), d);
    });

    const formatDeptName = (d) =>
      i18n ? i18n.translateDepartment(d) : d.name;

    const groupsHtml = COLLEGE_GROUPS.map((group) => {
      const items = group.codes
        .map((code) => byCode.get(code))
        .filter(Boolean);
      if (items.length === 0) return '';
      items.forEach((d) => usedIds.add(d.departmentId));
      const groupLabel = i18n ? i18n.translateCollege(group.label) : group.label;
      return `
        <optgroup label="${escapeHtml(groupLabel)}">
          ${items
            .map(
              (d) =>
                `<option value="${escapeHtml(d.departmentId)}" ${
                  String(selectedId) === String(d.departmentId) ? 'selected' : ''
                }>${escapeHtml(formatDeptName(d))}</option>`
            )
            .join('')}
        </optgroup>
      `;
    }).join('');

    const remaining = departments.filter((d) => !usedIds.has(d.departmentId));
    const otherLabel = i18n ? i18n.translateCollege('Other Programs') : 'Other Programs';
    const remainingHtml = remaining.length
      ? `<optgroup label="${escapeHtml(otherLabel)}">
          ${remaining
            .map(
              (d) =>
                `<option value="${escapeHtml(d.departmentId)}" ${
                  String(selectedId) === String(d.departmentId) ? 'selected' : ''
                }>${escapeHtml(formatDeptName(d))}</option>`
            )
            .join('')}
        </optgroup>`
      : '';

    return `${groupsHtml}${remainingHtml}`;
  }

  function render({
    userId = '',
    username = '',
    fullName = 'Student',
    avatarUrl = null,
    departmentCode = null,
    departmentName = null,
    department = null,
    size = 'card',
    extraClass = '',
  } = {}) {
    const sizeCls = SIZE_CLASSES[size] || SIZE_CLASSES.card;
    const initials = resolveInitials(fullName);
    const majorCode = resolveMajorCode({ departmentCode, departmentName, department });
    const textCls = resolveTextSizeClass(size, initials);
    const seed = userId || username || fullName || majorCode;
    const gradientBg = GRADIENT_PALETTES[hashString(seed) % GRADIENT_PALETTES.length];
    const cleanUrl = safeUrl(avatarUrl);
    const safeInitials = escapeHtml(initials);
    const safeName = escapeHtml(fullName || 'Student');
    const titleLabel = majorCode && majorCode !== 'AU' ? `${safeName} · ${escapeHtml(majorCode)}` : safeName;

    if (!cleanUrl) {
      return `
        <div
          aria-label="${safeName}"
          title="${titleLabel}"
          style="background-image: ${gradientBg};"
          class="${sizeCls} rounded-full text-inverse font-bold tracking-tight flex items-center justify-center ${textCls} ring-1 ring-inset ring-white/25 shadow-sm select-none shrink-0 ${extraClass}"
        >
          <span>${safeInitials}</span>
        </div>
      `;
    }

    return `
      <div
        title="${titleLabel}"
        style="background-image: ${gradientBg};"
        class="${sizeCls} rounded-full text-inverse font-bold tracking-tight flex items-center justify-center ${textCls} ring-1 ring-inset ring-white/25 shadow-sm select-none shrink-0 overflow-hidden relative ${extraClass}"
      >
        <img
          data-avatar-img
          src="${escapeHtml(cleanUrl)}"
          alt="${safeName}"
          class="w-full h-full object-cover"
        />
        <span style="display:none" class="w-full h-full items-center justify-center">${safeInitials}</span>
      </div>
    `;
  }

  window.UserAvatar = {
    render,
    resolveInitials,
    resolveMajorCode,
    renderMajorOptions,
  };
})();
