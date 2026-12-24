(function () {
  const STORAGE_KEY = 'almaarefa-lang';
  const SUPPORTED_LANGS = new Set(['en', 'ar']);

  const dictionaries = {
    en: Object.create(null),
    ar: Object.create(null),
  };

  const exactPhrases = new Map();
  const patternRules = [];

  const DEPARTMENT_AR_BY_CODE = {
    MED: 'الطب والجراحة (MBBS)',
    PHARM: 'دكتور صيدلة (Pharm.D)',
    NURS: 'التمريض',
    ANES: 'تقنية التخدير',
    EMS: 'الخدمات الطبية الطارئة',
    RC: 'الرعاية التنفسية',
    HIS: 'نظم المعلومات الصحية',
    CS: 'علوم الحاسب',
    IS: 'نظم المعلومات',
    IE: 'الهندسة الصناعية',
    ACC: 'المحاسبة',
    FIN: 'المالية',
    BAAI: 'تحليل الأعمال والذكاء الاصطناعي',
    OSCM: 'إدارة العمليات وسلاسل الإمداد',
  };

  const DEPARTMENT_AR_BY_NAME = {
    'medicine & surgery (mbbs)': 'الطب والجراحة (MBBS)',
    'doctor of pharmacy (pharm.d)': 'دكتور صيدلة (Pharm.D)',
    nursing: 'التمريض',
    'anaesthesia technology': 'تقنية التخدير',
    'emergency medical services': 'الخدمات الطبية الطارئة',
    'respiratory care': 'الرعاية التنفسية',
    'health information systems': 'نظم المعلومات الصحية',
    'computer science': 'علوم الحاسب',
    'information systems': 'نظم المعلومات',
    'industrial engineering': 'الهندسة الصناعية',
    accounting: 'المحاسبة',
    finance: 'المالية',
    'business analytics & ai': 'تحليل الأعمال والذكاء الاصطناعي',
    'operations & supply chain management': 'إدارة العمليات وسلاسل الإمداد',
    'almaarefa university': 'جامعة المعرفة',
  };

  const COLLEGE_AR_BY_NAME = {
    'college of medicine': 'كلية الطب',
    'college of pharmacy': 'كلية الصيدلة',
    'college of applied medical sciences': 'كلية العلوم الطبية التطبيقية',
    'college of computing & engineering': 'كلية الحوسبة والهندسة',
    'college of business & management': 'كلية الأعمال والإدارة',
    'other programs': 'برامج أخرى',
  };

  const ROLE_AR_MAP = {
    STUDENT: 'طالب',
    CLUB_LEADER: 'قائد نادٍ',
    ADMIN: 'مشرف النظام',
    FACULTY: 'عضو هيئة تدريس',
    MODERATOR: 'مشرف',
    MEMBER: 'عضو',
    PRESIDENT: 'رئيس النادي',
    VICE_PRESIDENT: 'نائب الرئيس',
    OFFICER: 'مسؤول',
  };

  // [singular, dual, plural(3-10), accusative(11+)]
  const ARABIC_NOUN_FORMS = {
    post: ['منشور', 'منشوران', 'منشورات', 'منشوراً'],
    day: ['يوم', 'يومان', 'أيام', 'يوماً'],
    member: ['عضو', 'عضوان', 'أعضاء', 'عضواً'],
    file: ['ملف', 'ملفان', 'ملفات', 'ملفاً'],
    comment: ['تعليق', 'تعليقان', 'تعليقات', 'تعليقاً'],
    reply: ['رد', 'ردان', 'ردود', 'رداً'],
    warning: ['تحذير', 'تحذيران', 'تحذيرات', 'تحذيراً'],
    club: ['نادٍ', 'ناديان', 'أندية', 'نادياً'],
    event: ['فعالية', 'فعاليتان', 'فعاليات', 'فعاليةً'],
    result: ['نتيجة', 'نتيجتان', 'نتائج', 'نتيجةً'],
    report: ['بلاغ', 'بلاغان', 'بلاغات', 'بلاغاً'],
    user: ['مستخدم', 'مستخدمين', 'مستخدمين', 'مستخدم'],
    message: ['رسالة', 'رسالتان', 'رسائل', 'رسالةً'],
    item: ['عنصر', 'عنصران', 'عناصر', 'عنصراً'],
    request: ['طلب', 'طلبان', 'طلبات', 'طلباً'],
    session: ['جلسة', 'جلسة', 'جلسات', 'جلسةً'],
    course: ['مقرر', 'مقرران', 'مقررات', 'مقرراً'],
    group: ['مجموعة', 'مجموعتان', 'مجموعات', 'مجموعةً'],
    rule: ['قاعدة', 'قاعدتان', 'قواعد', 'قاعدةً'],
    appeal: ['طعن', 'طعنان', 'طعون', 'طعناً'],
    document: ['مستند', 'مستندين', 'مستندات', 'مستندا'],
    chunk: ['مقطع', 'مقطعان', 'مقاطع', 'مقطعاً'],
    hour: ['ساعة', 'ساعتان', 'ساعات', 'ساعةً'],
    minute: ['دقيقة', 'دقيقتان', 'دقائق', 'دقيقةً'],
    like: ['إعجاب', 'إعجابان', 'إعجابات', 'إعجاباً'],
    'saved post': ['منشور محفوظ', 'منشوران محفوظان', 'منشورات محفوظة', 'منشوراً محفوظاً'],
    'active club': ['نادٍ نشط', 'ناديان نشطان', 'أندية نشطة', 'نادياً نشطاً'],
    'course group': ['مجموعة مقرر', 'مجموعتا مقرر', 'مجموعات مقررات', 'مجموعة مقرر'],
    student: ['طالب', 'طالبان', 'طلاب', 'طالباً'],
  };

  function normalizeLang(raw) {
    return raw === 'ar' ? 'ar' : 'en';
  }

  function getLang() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored && SUPPORTED_LANGS.has(stored)) {
        return stored;
      }
    } catch {
      // Ignore storage access errors
    }
    const attr = document.documentElement?.getAttribute('lang');
    return normalizeLang(attr);
  }

  function isRtl() {
    return getLang() === 'ar';
  }

  function getLocale() {
    return getLang() === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US';
  }

  function register(namespace, bundle) {
    if (!namespace || !bundle) return;
    if (bundle.en && typeof bundle.en === 'object') {
      Object.entries(bundle.en).forEach(([k, v]) => {
        dictionaries.en[`${namespace}.${k}`] = v;
      });
    }
    if (bundle.ar && typeof bundle.ar === 'object') {
      Object.entries(bundle.ar).forEach(([k, v]) => {
        dictionaries.ar[`${namespace}.${k}`] = v;
      });
    }
  }

  function registerPhrases(map) {
    if (!map || typeof map !== 'object') return;
    Object.entries(map).forEach(([enText, arText]) => {
      const norm = String(enText).replace(/\s+/g, ' ').trim();
      if (norm && arText) {
        exactPhrases.set(norm, String(arText));
      }
    });
  }

  function registerPatterns(list) {
    if (!Array.isArray(list)) return;
    list.forEach((entry) => {
      if (entry && entry.regex && entry.replace) {
        patternRules.push(entry);
      }
    });
  }

  function interpolate(template, params) {
    if (!params || typeof params !== 'object') return template;
    return String(template).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) =>
      Object.prototype.hasOwnProperty.call(params, key) && params[key] !== undefined && params[key] !== null
        ? String(params[key])
        : match
    );
  }

  function t(key, params, fallback) {
    const lang = getLang();
    const raw =
      (dictionaries[lang] && dictionaries[lang][key]) ??
      (dictionaries.en && dictionaries.en[key]) ??
      fallback ??
      key;
    return interpolate(raw, params);
  }

  function tr(text) {
    if (text === null || text === undefined) return '';
    const str = String(text);
    if (getLang() !== 'ar' || !str.trim()) return str;

    const match = str.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match) return str;
    const [, lead, core, tail] = match;
    if (!core) return str;
    if (/^[\d\s.,:%+\-–—/()[\]#@]+$/.test(core)) return str;
    if (/^https?:\/\//i.test(core)) return str;
    if (/^@[a-zA-Z0-9_.-]+$/.test(core)) return str;
    if (/^[\w.%+-]+@[\w.-]+\.[a-zA-Z]{2,}$/.test(core)) return str;

    const norm = core.replace(/\s+/g, ' ').trim();
    if (exactPhrases.has(norm)) {
      return `${lead}${exactPhrases.get(norm)}${tail}`;
    }

    for (let i = 0; i < patternRules.length; i += 1) {
      const rule = patternRules[i];
      if (rule.regex.test(norm)) {
        const replaced = norm.replace(rule.regex, rule.replace);
        if (replaced !== norm) {
          return `${lead}${replaced}${tail}`;
        }
      }
    }

    return str;
  }

  function translateDepartment(deptOrName, explicitCode) {
    const isObj = deptOrName && typeof deptOrName === 'object';
    const rawName = isObj
      ? deptOrName.name || deptOrName.departmentName || ''
      : String(deptOrName || '');
    const code = (
      explicitCode ||
      (isObj ? deptOrName.code || deptOrName.departmentCode : '') ||
      ''
    )
      .trim()
      .toUpperCase();

    if (getLang() !== 'ar') {
      return rawName || 'Almaarefa University';
    }
    if (code && DEPARTMENT_AR_BY_CODE[code]) {
      return DEPARTMENT_AR_BY_CODE[code];
    }
    const lower = rawName.trim().toLowerCase();
    if (lower && DEPARTMENT_AR_BY_NAME[lower]) {
      return DEPARTMENT_AR_BY_NAME[lower];
    }
    return rawName || 'جامعة المعرفة';
  }

  function translateCollege(label) {
    const str = String(label || '').trim();
    if (getLang() !== 'ar') return str;
    return COLLEGE_AR_BY_NAME[str.toLowerCase()] || str;
  }

  function translateRole(role) {
    const raw = String(role || '').trim();
    if (!raw) return '';
    if (getLang() !== 'ar') return raw;
    return ROLE_AR_MAP[raw.toUpperCase()] || raw;
  }

  function pluralize(count, singular, plural) {
    const n = Number(count || 0);
    if (getLang() !== 'ar') {
      const p = plural || `${singular}s`;
      return `${n} ${n === 1 ? singular : p}`;
    }
    const key = String(singular || '').toLowerCase();
    const forms = ARABIC_NOUN_FORMS[key];
    if (!forms) {
      return `${n} ${singular}`;
    }
    const [s, d, pl, acc] = forms;
    if (n === 0) return `0 ${pl}`;
    if (n === 1) return `${s} واحد`;
    if (n === 2) return d;
    if (n >= 3 && n <= 10) return `${n} ${pl}`;
    return `${n} ${acc}`;
  }

  function formatShortDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString(getLocale(), {
      month: 'short',
      day: 'numeric',
    });
  }

  function formatFullDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString(getLocale(), {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }

  function formatEventDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString(getLocale(), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function formatTimeShort(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleTimeString(getLocale(), {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function applyExplicitAttributes(root) {
    if (!root || !root.querySelectorAll) return;

    const titleKey = document.documentElement?.getAttribute('data-page-title-key');
    if (titleKey && root === document) {
      const translatedTitle = t(titleKey);
      if (translatedTitle && translatedTitle !== titleKey) {
        document.title = translatedTitle;
      }
    }

    root.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key);
    });

    root.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const key = el.getAttribute('data-i18n-html');
      if (key) el.innerHTML = t(key);
    });

    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', t(key));
    });

    root.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.getAttribute('data-i18n-title');
      if (key) el.setAttribute('title', t(key));
    });

    root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      const key = el.getAttribute('data-i18n-aria');
      if (key) el.setAttribute('aria-label', t(key));
    });
  }

  function translateSubtree(root) {
    if (!root || getLang() !== 'ar') return;
    const doc = root.ownerDocument || document;
    if (!doc || typeof doc.createTreeWalker !== 'function' || typeof NodeFilter === 'undefined') {
      return;
    }
    const skipTags = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'SVG']);

    if (root.nodeType === 1) {
      const els = root.querySelectorAll('*');
      const checkAttr = (el, attr, explicitAttr) => {
        if (el.hasAttribute(explicitAttr) || el.closest('[data-i18n-skip]')) return;
        const val = el.getAttribute(attr);
        if (val) {
          const next = tr(val);
          if (next !== val) el.setAttribute(attr, next);
        }
      };
      els.forEach((el) => {
        checkAttr(el, 'placeholder', 'data-i18n-placeholder');
        checkAttr(el, 'title', 'data-i18n-title');
        checkAttr(el, 'aria-label', 'data-i18n-aria');
        if (el.tagName === 'OPTGROUP' && el.hasAttribute('label')) {
          const lbl = el.getAttribute('label');
          const next = translateCollege(lbl);
          if (next !== lbl) el.setAttribute('label', next);
        }
      });
    }

    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (skipTags.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (
          parent.closest(
            '[data-i18n-skip], [dir="auto"], [data-i18n], [data-i18n-html], code, pre'
          )
        ) {
          return NodeFilter.FILTER_REJECT;
        }
        if (!node.nodeValue || !node.nodeValue.trim()) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const nodes = [];
    let current = walker.nextNode();
    while (current) {
      nodes.push(current);
      current = walker.nextNode();
    }

    for (let i = 0; i < nodes.length; i += 1) {
      const textNode = nodes[i];
      const original = textNode.nodeValue;
      const translated = tr(original);
      if (translated !== original) {
        textNode.nodeValue = translated;
      }
    }
  }

  function applyDomTranslations(root = document) {
    applyExplicitAttributes(root);
    if (getLang() === 'ar') {
      translateSubtree(root === document ? document.body || document.documentElement : root);
    }
  }

  function renderLangSwitchers() {
    const lang = getLang();
    const isAr = lang === 'ar';
    const containers = document.querySelectorAll('[data-lang-switcher]');
    containers.forEach((container) => {
      container.innerHTML = `
        <div
          role="group"
          aria-label="${isAr ? 'لغة الواجهة' : 'Interface language'}"
          class="inline-flex items-center p-1 rounded-full bg-surface-2 border border-line shadow-sm"
        >
          <button
            type="button"
            data-set-lang="en"
            aria-pressed="${!isAr}"
            title="English"
            class="px-2.5 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              !isAr
                ? 'bg-surface-3 text-brand-700 shadow-sm ring-1 ring-line'
                : 'text-slate-500 hover:text-slate-900'
            }"
          >EN</button>
          <button
            type="button"
            data-set-lang="ar"
            aria-pressed="${isAr}"
            title="العربية"
            class="px-2.5 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              isAr
                ? 'bg-surface-3 text-brand-700 shadow-sm ring-1 ring-line'
                : 'text-slate-500 hover:text-slate-900'
            }"
          >العربية</button>
        </div>
      `;
    });
  }

  function applyHtmlLangDir(lang) {
    const normalized = normalizeLang(lang);
    const dir = normalized === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('lang', normalized);
    document.documentElement.setAttribute('dir', dir);
    return { lang: normalized, dir };
  }

  function setLang(nextLang) {
    const { lang, dir } = applyHtmlLangDir(nextLang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage access errors
    }
    applyDomTranslations(document);
    renderLangSwitchers();
    try {
      window.dispatchEvent(
        new CustomEvent('almaarefa:lang-change', {
          detail: { lang, dir },
        })
      );
    } catch {
      // Ignore event dispatch errors
    }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-set-lang]');
    if (btn) {
      setLang(btn.getAttribute('data-set-lang'));
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    applyHtmlLangDir(getLang());
    applyDomTranslations(document);
    renderLangSwitchers();
  });

  // Ensure initial <html> attributes match stored preference immediately
  applyHtmlLangDir(getLang());

  window.I18n = {
    STORAGE_KEY,
    getLang,
    setLang,
    isRtl,
    getLocale,
    register,
    registerPhrases,
    registerPatterns,
    t,
    tr,
    translateDepartment,
    translateCollege,
    translateRole,
    pluralize,
    formatShortDate,
    formatFullDate,
    formatEventDate,
    formatTimeShort,
    applyDomTranslations,
    translateSubtree,
    renderLangSwitchers,
  };
})();
