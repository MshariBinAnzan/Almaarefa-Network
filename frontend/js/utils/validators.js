const ALMAAREFA_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@student\.um\.edu\.sa$/i;
const ALMAAREFA_LOGIN_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@(?:[a-zA-Z0-9-]+\.)*um\.edu\.sa$/i;

window.Validators = {
  validateUniversityEmail(email) {
    const t = window.I18n?.t?.bind(window.I18n);
    const trimmed = (email || '').trim();
    if (!trimmed) return t ? t('validators.emailRequired') : 'University email is required.';
    if (!ALMAAREFA_EMAIL_REGEX.test(trimmed)) {
      return t
        ? t('validators.studentEmailInvalid')
        : 'Email must belong to the official @student.um.edu.sa domain.';
    }
    return null;
  },

  validateLoginEmail(email) {
    const t = window.I18n?.t?.bind(window.I18n);
    const trimmed = (email || '').trim();
    if (!trimmed) return t ? t('validators.emailRequired') : 'University email is required.';
    if (!ALMAAREFA_LOGIN_EMAIL_REGEX.test(trimmed)) {
      return t
        ? t('validators.loginEmailInvalid')
        : 'Email must belong to an official @um.edu.sa or @student.um.edu.sa domain.';
    }
    return null;
  },

  validatePassword(password) {
    const t = window.I18n?.t?.bind(window.I18n);
    if (!password) return t ? t('validators.passwordRequired') : 'Password is required.';
    if (password.length < 8) {
      return t
        ? t('validators.passwordMinLen')
        : 'Password must be at least 8 characters long.';
    }
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return t
        ? t('validators.passwordAlphaNum')
        : 'Password must contain at least one letter and one number.';
    }
    return null;
  },

  validateStudentId(studentId) {
    const t = window.I18n?.t?.bind(window.I18n);
    const trimmed = (studentId || '').trim();
    if (!trimmed) return t ? t('validators.studentIdRequired') : 'Student ID is required.';
    if (!/^\d{4}20\d{3}$/.test(trimmed)) {
      return t ? t('validators.studentIdInvalid') : 'Invalid Student ID.';
    }
    return null;
  },

  getInitials(fullName) {
    return (fullName || '')
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  },

  pluralize(count, singular, plural = `${singular}s`) {
    if (window.I18n?.pluralize) {
      return window.I18n.pluralize(count, singular, plural);
    }
    return `${count} ${count === 1 ? singular : plural}`;
  },

  formatShortDate(iso) {
    if (window.I18n?.formatShortDate) {
      return window.I18n.formatShortDate(iso);
    }
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  },

  formatEventDate(iso) {
    if (window.I18n?.formatEventDate) {
      return window.I18n.formatEventDate(iso);
    }
    return new Date(iso).toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  },

  escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },

  safeUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
      return /[\r\n]/.test(trimmed) ? '' : trimmed;
    }
    try {
      const parsed = new URL(trimmed, window.location.origin);
      if (
        parsed.protocol === 'http:' ||
        parsed.protocol === 'https:' ||
        parsed.protocol === 'blob:'
      ) {
        return trimmed;
      }
      return '';
    } catch {
      return '';
    }
  },
};