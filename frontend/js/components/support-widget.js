/**
 * Almaarefa Network — AI Customer Support & Technical Support Widget (RAG + HITL)
 * Self-contained Vanilla JS widget isolated via Shadow DOM.
 * Supports Almaarefa light/dark themes, authenticated student binding,
 * real-time SSE streaming, and Administrator Human-in-the-Loop handoff.
 */
(function () {
  'use strict';

  if (window.__ALMAAREFA_SUPPORT_WIDGET_LOADED__) return;
  window.__ALMAAREFA_SUPPORT_WIDGET_LOADED__ = true;

  function tr(text) {
    if (text === null || text === undefined) return '';
    return window.I18n && typeof window.I18n.tr === 'function'
      ? window.I18n.tr(String(text))
      : String(text);
  }

  const currentScript =
    document.currentScript ||
    Array.from(document.getElementsByTagName('script')).find((s) => {
      const src = s.src || '';
      return src.includes('support-widget.js') || src.includes('/widget.js');
    });

  function deriveApiBase() {
    if (currentScript && currentScript.getAttribute('data-server')) {
      const raw = currentScript.getAttribute('data-server').replace(/\/+$/, '');
      return raw.endsWith('/api/v1') ? raw : `${raw}/api/v1`;
    }
    if (window.AppConfig && window.AppConfig.API_BASE_URL) {
      return String(window.AppConfig.API_BASE_URL).replace(/\/+$/, '');
    }
    if (currentScript && currentScript.src) {
      try {
        const u = new URL(currentScript.src, window.location.href);
        return `${u.origin}/api/v1`;
      } catch {
        // Fallback below
      }
    }
    return `${window.location.origin}/api/v1`;
  }

  function sanitizeCssColor(rawColor, fallback) {
    if (!rawColor) return fallback;
    const trimmed = String(rawColor).trim();
    if (
      /^(#[0-9a-fA-F]{3,8}|(?:rgb|hsl)a?\(\s*[0-9.,%\s/]+\)|[a-zA-Z]{3,25})$/.test(
        trimmed
      )
    ) {
      return trimmed;
    }
    return fallback;
  }

  function getAuthContext() {
    let token = null;
    let user = null;
    try {
      token = window.localStorage.getItem('almaarefa_access_token');
      const rawUser = window.localStorage.getItem('almaarefa_user');
      user = rawUser ? JSON.parse(rawUser) : null;
    } catch {
      token = null;
      user = null;
    }
    const userId = user && user.userId ? String(user.userId) : '';
    const fullName =
      user && user.profile && user.profile.fullName
        ? String(user.profile.fullName)
        : '';
    return { token, userId, fullName };
  }

  const CONFIG = {
    context:
      (currentScript && currentScript.getAttribute('data-context')) || 'app',
    hideLauncher:
      Boolean(
        currentScript &&
          currentScript.getAttribute('data-hide-launcher') === 'true'
      ),
    apiBase: deriveApiBase(),
    title:
      (currentScript && currentScript.getAttribute('data-title')) ||
      'Almaarefa Technical Support',
    subtitle:
      (currentScript && currentScript.getAttribute('data-subtitle')) ||
      'AI Assistant & Live Admin Support',
    primaryColor: sanitizeCssColor(
      currentScript && currentScript.getAttribute('data-color'),
      '#0b6e7c'
    ),
    position:
      (currentScript && currentScript.getAttribute('data-position')) === 'left'
        ? 'left'
        : 'right',
    greeting:
      (currentScript && currentScript.getAttribute('data-greeting')) ||
      "Hi! Ask me anything about Almaarefa Network (OTP, courses, clubs, or restrictions), or click 'Talk to a human' to reach a Campus Administrator.",
    visitorName:
      (currentScript && currentScript.getAttribute('data-visitor-name')) ||
      getAuthContext().fullName ||
      'Visitor',
    suggestions: (function () {
      const raw =
        currentScript && currentScript.getAttribute('data-suggestions');
      if (raw === '') return [];
      if (raw) {
        return raw
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 4);
      }
      return [
        'Email OTP & Verification',
        'Course groups & files',
        'Posting restrictions',
        'Talk to a human',
      ];
    })(),
  };

  const SUPPORT_OPTIONS = [
    {
      id: 'campus_guide',
      title: 'Academic & Campus Help',
      desc: 'Questions about course groups, study files, student clubs, or events',
      escalateToHuman: false,
      subtopics: [
        'Course Groups & Files',
        'Student Clubs & Proposals',
        'Campus Events Calendar',
        'Community Guidelines',
      ],
      placeholder:
        'What would you like help with on Almaarefa Network?',
    },
    {
      id: 'account_help',
      title: 'Account & Access Help',
      desc: 'Email OTP verification, password reset, major changes, or account mutes',
      escalateToHuman: false,
      subtopics: [
        'Email OTP Not Received',
        'Password Reset Problem',
        'Major / Profile Update',
        'Account Muted or Restricted',
      ],
      placeholder:
        'Tell us what issue you are having with your university account...',
    },
    {
      id: 'report_issue',
      title: 'Report a Technical Issue',
      desc: 'Report a bug, display glitch, upload failure, or broken feature',
      escalateToHuman: false,
      subtopics: [
        'Page / Display Bug',
        'Login or Email OTP Error',
        'File Upload / Download Issue',
        'Chat or Notification Problem',
        'Other Technical Issue',
      ],
      placeholder:
        'Describe what went wrong, which page you were on, and any error message shown...',
    },
    {
      id: 'contact_support',
      title: 'Contact Live Support',
      desc: 'Connect directly with a Campus Technical Support administrator',
      escalateToHuman: true,
      subtopics: [
        'Urgent Account Assistance',
        'Moderation / Restriction Appeal',
        'Club or Course Access Help',
        'General Support Request',
      ],
      placeholder:
        'Specify the nature of your problem so our support team can assist you quickly...',
    },
  ];

  const isRegisterMode = CONFIG.context === 'register';
  const isLoginMode = CONFIG.context === 'login';
  const isGuideMode = isRegisterMode || isLoginMode;

  const GUIDE_CONFIGS = {
    register: {
      launcherTitle: 'Registration Help',
      launcherAria: 'Open registration help',
      title: 'Account Registration Guide',
      subtitle:
        'Quick checklist to register and verify your Almaarefa student account:',
      items: [
        {
          title: 'Official University Email',
          text: 'Use your active @student.um.edu.sa email address. Personal email providers (Gmail, Outlook, etc.) are not accepted.',
        },
        {
          title: 'Student ID & Major',
          text: 'Enter your official university Student ID and select your academic department/major from the dropdown.',
        },
        {
          title: 'Password Requirements',
          text: 'Use at least 8 characters containing at least one letter and one number.',
        },
        {
          title: 'Email OTP Verification',
          text: 'After registering, check your university inbox (or spam folder) for the 6-digit OTP code, or click Resend code.',
        },
      ],
      askLabel: 'Still having trouble signing up? Ask for help →',
      backLabel: '← Back to registration guide',
      option: {
        id: 'register_help',
        title: 'Registration Assistance',
        desc: 'Describe the sign-up or verification issue you are facing',
        escalateToHuman: false,
        subtopics: [
          'Email OTP Not Received',
          'University Email Not Accepted',
          'Student ID / Major Issue',
          'Other Registration Issue',
        ],
        placeholder:
          'Briefly describe the problem you encountered while creating your account...',
      },
    },
    login: {
      launcherTitle: 'Sign-In Help',
      launcherAria: 'Open sign-in help',
      title: 'Sign-In Quick Guide',
      subtitle:
        'Helpful information for signing in and recovering your Almaarefa Network account:',
      items: [
        {
          title: 'University Email Format',
          text: 'Sign in using your official @student.um.edu.sa email address (or university domain email) and password.',
        },
        {
          title: 'Forgot Your Password?',
          text: 'Click "Forgot password?" above the password box to receive a password reset link at your university email.',
        },
        {
          title: 'Email OTP Verification Required',
          text: 'If your account is unverified, signing in opens the 6-digit OTP step—check your inbox or click Resend OTP code.',
        },
        {
          title: 'New to Almaarefa Network?',
          text: 'Use "Create verified student account" at the bottom of the form to register with your Student ID.',
        },
      ],
      askLabel: 'Still having trouble signing in? Ask for help →',
      backLabel: '← Back to sign-in guide',
      option: {
        id: 'login_help',
        title: 'Sign-In Assistance',
        desc: 'Describe the login, password reset, or access issue you are experiencing',
        escalateToHuman: false,
        subtopics: [
          'Invalid Email or Password',
          'Password Reset Link Issue',
          'Email OTP Verification Problem',
          'Account Suspended or Restricted',
          'Other Sign-In Issue',
        ],
        placeholder:
          'Briefly describe what happens when you try to sign in...',
      },
    },
  };

  const activeGuide = isLoginMode
    ? GUIDE_CONFIGS.login
    : isRegisterMode
    ? GUIDE_CONFIGS.register
    : null;

  const STORAGE_KEY_SESSION = 'almaarefa_support_session_id';
  const STORAGE_KEY_TOKEN = 'almaarefa_support_visitor_token';
  const STORAGE_KEY_BOUND_USER = 'almaarefa_support_bound_user_id';
  const STORAGE_KEY_OPEN = 'almaarefa_support_open';
  const STORAGE_KEY_ACTIVE = 'almaarefa_support_active';

  function generateUUID() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  // Ensure shared-browser privacy: rotate session if logged-in student changed
  function syncUserSessionBinding() {
    const { userId } = getAuthContext();
    try {
      const prevBound = window.localStorage.getItem(STORAGE_KEY_BOUND_USER) || '';
      if (prevBound && prevBound !== userId) {
        window.localStorage.setItem(STORAGE_KEY_SESSION, generateUUID());
        window.localStorage.setItem(STORAGE_KEY_TOKEN, generateUUID());
        window.localStorage.removeItem(STORAGE_KEY_ACTIVE);
      }
      if (userId) {
        window.localStorage.setItem(STORAGE_KEY_BOUND_USER, userId);
      } else {
        window.localStorage.removeItem(STORAGE_KEY_BOUND_USER);
      }
    } catch {
      // Ignore storage errors
    }
  }

  syncUserSessionBinding();

  function getOrCreateSessionId() {
    try {
      let sid = window.localStorage.getItem(STORAGE_KEY_SESSION);
      if (!sid) {
        sid = generateUUID();
        window.localStorage.setItem(STORAGE_KEY_SESSION, sid);
      }
      return sid;
    } catch {
      return generateUUID();
    }
  }

  function setStoredSessionId(sid) {
    try {
      window.localStorage.setItem(STORAGE_KEY_SESSION, sid);
    } catch {
      // ignore
    }
  }

  function getOrCreateVisitorToken() {
    try {
      let tok = window.localStorage.getItem(STORAGE_KEY_TOKEN);
      if (!tok) {
        tok = generateUUID();
        window.localStorage.setItem(STORAGE_KEY_TOKEN, tok);
      }
      return tok;
    } catch {
      return generateUUID();
    }
  }

  function setStoredVisitorToken(tok) {
    try {
      window.localStorage.setItem(STORAGE_KEY_TOKEN, tok);
    } catch {
      // ignore
    }
  }

  const state = {
    sessionId: getOrCreateSessionId(),
    visitorToken: getOrCreateVisitorToken(),
    visitorEmail: null,
    isOpen: false,
    view: isGuideMode ? 'guide' : 'menu', // 'guide' | 'menu' | 'form' | 'chat'
    selectedOption: null,
    selectedSubtopic: '',
    issueDetails: '',
    connected: false,
    sessionState: 'BOT_ACTIVE',
    assignedAgent: null,
    messages: [],
    messageIds: new Set(),
    streamBubbles: new Map(),
    unreadCount: 0,
    typing: { active: false, label: '' },
    streamAbort: null,
    reconnectTimer: null,
    reconnectAttempts: 0,
    errorTimer: null,
  };

  // ---------------------------------------------------------------------------
  // Shadow DOM Mount & Dual-Theme Styles
  // ---------------------------------------------------------------------------
  const host = document.createElement('div');
  host.id = 'almaarefa-support-widget-root';
  host.style.cssText = `position:fixed;bottom:0;${
    CONFIG.position === 'left' ? 'left:0;' : 'right:0;'
  }width:0;height:0;z-index:45;pointer-events:none;`;
  const shadow = host.attachShadow({ mode: 'open' });

  const styles = document.createElement('style');
  styles.textContent = `
    :host {
      all: initial;
      display: block;
      position: fixed;
      bottom: 0;
      ${CONFIG.position === 'left' ? 'left: 0;' : 'right: 0;'}
      width: 0;
      height: 0;
      z-index: 45;
      pointer-events: none;
      font-family: "Plus Jakarta Sans", "IBM Plex Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 14px;
      line-height: 1.45;
      color: var(--text);
      -webkit-font-smoothing: antialiased;

      --brand: ${CONFIG.primaryColor};
      --bg: #ffffff;
      --surface: #faf8f4;
      --surface-2: #f1efe9;
      --border: rgba(115, 102, 84, 0.18);
      --text: #181d23;
      --text-muted: #52606d;
      --bot-bg: #ffffff;
      --bot-border: rgba(115, 102, 84, 0.2);
      --agent-bg: #ecfdf5;
      --agent-text: #064e3b;
      --agent-border: #a7f3d0;
      --sys-bg: #e5e2da;
      --sys-text: #475569;
      --input-bg: #faf8f4;
      --input-border: rgba(115, 102, 84, 0.28);
    }

    :host([data-theme="dark"]) {
      --brand: #0e8a9c;
      --bg: #12151a;
      --surface: #0a0c0f;
      --surface-2: #1c2128;
      --border: rgba(255, 255, 255, 0.11);
      --text: #f1f5f9;
      --text-muted: #94a3b8;
      --bot-bg: #181d24;
      --bot-border: rgba(255, 255, 255, 0.12);
      --agent-bg: rgba(16, 185, 129, 0.16);
      --agent-text: #a7f3d0;
      --agent-border: rgba(52, 211, 153, 0.35);
      --sys-bg: #222831;
      --sys-text: #cbd5e1;
      --input-bg: #181d24;
      --input-border: rgba(255, 255, 255, 0.14);
    }

    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    .launcher {
      position: fixed;
      bottom: 20px;
      ${CONFIG.position === 'left' ? 'left: 20px;' : 'right: 20px;'}
      width: ${isGuideMode ? '46px' : '54px'};
      height: ${isGuideMode ? '46px' : '54px'};
      border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      background: var(--brand);
      color: #ffffff;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 10px 25px rgba(11, 110, 124, 0.28), 0 2px 6px rgba(15, 23, 42, 0.18);
      transition: transform 0.18s ease, box-shadow 0.18s ease;
      z-index: 35;
      pointer-events: auto;
    }

    .launcher.launcher-hidden {
      display: none !important;
    }

    .launcher:hover {
      transform: translateY(-2px) scale(1.03);
      box-shadow: 0 14px 30px rgba(11, 110, 124, 0.35);
    }

    .launcher:focus-visible {
      outline: 3px solid rgba(11, 110, 124, 0.45);
      outline-offset: 3px;
    }

    .unread-badge {
      position: absolute;
      top: -4px;
      right: -4px;
      min-width: 21px;
      height: 21px;
      padding: 0 6px;
      border-radius: 9999px;
      background: #ef4444;
      color: #ffffff;
      font-size: 11px;
      font-weight: 700;
      display: none;
      align-items: center;
      justify-content: center;
      border: 2px solid var(--bg);
    }

    .unread-badge.visible {
      display: flex;
    }

    .panel {
      position: fixed;
      bottom: ${CONFIG.hideLauncher ? '20px' : '82px'};
      ${CONFIG.position === 'left' ? 'left: 20px;' : 'right: 20px;'}
      width: 392px;
      max-width: calc(100vw - 24px);
      height: min(560px, calc(100dvh - 108px));
      max-height: calc(100dvh - 108px);
      background: var(--bg);
      color: var(--text);
      border-radius: 18px;
      border: 1px solid var(--border);
      box-shadow: 0 22px 50px rgba(15, 23, 42, 0.26);
      display: none;
      flex-direction: column;
      overflow: hidden;
      z-index: 45;
      pointer-events: auto;
      transform-origin: ${CONFIG.position === 'left' ? 'bottom left' : 'bottom right'};
    }

    :host([lang="ar"]) {
      font-family: "IBM Plex Sans Arabic", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    :host([dir="rtl"]) .unread-badge {
      right: auto;
      left: -4px;
    }

    :host([dir="rtl"]) .send-btn svg,
    :host([dir="rtl"]) .option-card-arrow {
      transform: scaleX(-1);
    }

    ${
      CONFIG.position === 'right'
        ? `
    :host([dir="rtl"]) {
      right: auto;
      left: 0;
    }
    :host([dir="rtl"]) .launcher {
      right: auto;
      left: 20px;
    }
    :host([dir="rtl"]) .panel {
      right: auto;
      left: 20px;
      transform-origin: bottom left;
    }`
        : ''
    }

    .panel.open {
      display: flex;
      animation: panelPop 0.18s ease-out;
    }

    @keyframes panelPop {
      from { opacity: 0; transform: translateY(10px) scale(0.97); }
      to   { opacity: 1; transform: translateY(0) scale(1); }
    }

    .header {
      background: linear-gradient(135deg, #063d46 0%, var(--brand) 100%);
      color: #ffffff;
      padding: 14px 16px;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      flex-shrink: 0;
    }

    .header-info { min-width: 0; flex: 1; }
    .header-title {
      font-size: 14.5px;
      font-weight: 700;
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .header-subtitle {
      font-size: 11.5px;
      opacity: 0.9;
      margin-top: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .icon-btn {
      width: 30px;
      height: 30px;
      border-radius: 8px;
      border: none;
      background: rgba(255, 255, 255, 0.16);
      color: #ffffff;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: background 0.15s ease;
    }
    .icon-btn:hover { background: rgba(255, 255, 255, 0.28); }

    .status-bar {
      background: var(--surface-2);
      border-bottom: 1px solid var(--border);
      padding: 8px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-shrink: 0;
      font-size: 12px;
    }

    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
      padding: 3px 9px;
      border-radius: 9999px;
      font-size: 11.5px;
    }
    .status-dot {
      width: 7px;
      height: 7px;
      border-radius: 9999px;
      flex-shrink: 0;
    }

    .status-pill.bot { background: rgba(11, 110, 124, 0.14); color: var(--brand); }
    :host([data-theme="dark"]) .status-pill.bot { color: #67e8f9; }
    .status-pill.bot .status-dot { background: var(--brand); }

    .status-pill.waiting { background: rgba(217, 119, 6, 0.15); color: #b45309; }
    :host([data-theme="dark"]) .status-pill.waiting { color: #fcd34d; }
    .status-pill.waiting .status-dot { background: #f59e0b; animation: pulseDot 1.3s infinite; }

    .status-pill.human { background: rgba(16, 185, 129, 0.16); color: #047857; }
    :host([data-theme="dark"]) .status-pill.human { color: #6ee7b7; }
    .status-pill.human .status-dot { background: #10b981; }

    .status-pill.offline { background: var(--surface); color: var(--text-muted); }
    .status-pill.offline .status-dot { background: #94a3b8; }

    @keyframes pulseDot {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.4; transform: scale(0.85); }
    }

    .human-btn {
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      font-size: 11.5px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.15s ease;
      white-space: nowrap;
    }
    .human-btn:hover { border-color: var(--brand); color: var(--brand); }
    .human-btn.hidden { display: none; }

    .error-banner {
      display: none;
      background: #fef2f2;
      color: #b91c1c;
      border-bottom: 1px solid #fecaca;
      padding: 8px 14px;
      font-size: 12px;
      font-weight: 500;
      flex-shrink: 0;
    }
    :host([data-theme="dark"]) .error-banner {
      background: rgba(220, 38, 38, 0.18);
      color: #fca5a5;
      border-bottom-color: rgba(248, 113, 113, 0.3);
    }
    .error-banner.visible { display: block; }

    .messages {
      flex: 1;
      overflow-y: auto;
      padding: 14px;
      background: var(--surface);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .msg-row { display: flex; flex-direction: column; max-width: 85%; }
    .msg-row.user { align-self: flex-end; align-items: flex-end; }
    .msg-row.bot, .msg-row.agent { align-self: flex-start; align-items: flex-start; }
    .msg-row.system { align-self: center; align-items: center; max-width: 92%; }

    .msg-meta {
      font-size: 10.5px;
      color: var(--text-muted);
      margin-bottom: 3px;
      padding: 0 4px;
      font-weight: 500;
    }

    .bubble {
      padding: 9px 12px;
      border-radius: 14px;
      font-size: 13.5px;
      line-height: 1.45;
      word-wrap: break-word;
      white-space: pre-wrap;
    }

    .msg-row.user .bubble {
      background: var(--brand);
      color: #ffffff;
      border-bottom-right-radius: 4px;
    }

    .msg-row.bot .bubble {
      background: var(--bot-bg);
      color: var(--text);
      border: 1px solid var(--bot-border);
      border-bottom-left-radius: 4px;
    }

    .msg-row.agent .bubble {
      background: var(--agent-bg);
      color: var(--agent-text);
      border: 1px solid var(--agent-border);
      border-bottom-left-radius: 4px;
    }

    .msg-row.system .bubble {
      background: var(--sys-bg);
      color: var(--sys-text);
      font-size: 11.5px;
      padding: 5px 11px;
      border-radius: 9999px;
      text-align: center;
    }

    .bubble a { color: inherit; text-decoration: underline; }
    .bubble strong { font-weight: 700; }
    .bubble code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      background: rgba(15, 23, 42, 0.08);
      padding: 1px 5px;
      border-radius: 5px;
    }
    :host([data-theme="dark"]) .msg-row.bot .bubble code {
      background: rgba(255, 255, 255, 0.12);
    }
    .msg-row.user .bubble code { background: rgba(255, 255, 255, 0.22); }

    .md-li { display: flex; align-items: flex-start; gap: 6px; margin-top: 3px; }
    .md-li-dot { flex-shrink: 0; font-weight: 700; }

    .suggestions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .suggestion-chip {
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      font-size: 12px;
      font-weight: 500;
      padding: 5px 10px;
      border-radius: 9999px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .suggestion-chip:hover {
      border-color: var(--brand);
      color: var(--brand);
    }

    .email-bar {
      display: none;
      background: rgba(217, 119, 6, 0.12);
      border-top: 1px solid rgba(217, 119, 6, 0.28);
      padding: 8px 12px;
      gap: 6px;
      align-items: center;
      flex-shrink: 0;
    }
    .email-bar.visible { display: flex; }
    .email-bar input {
      flex: 1;
      min-width: 0;
      border: 1px solid rgba(217, 119, 6, 0.45);
      border-radius: 8px;
      padding: 6px 9px;
      font-size: 12px;
      font-family: inherit;
      background: var(--bg);
      color: var(--text);
      outline: none;
    }
    .email-bar button {
      border: none;
      background: #d97706;
      color: #ffffff;
      font-size: 11.5px;
      font-weight: 600;
      padding: 6px 10px;
      border-radius: 8px;
      cursor: pointer;
      white-space: nowrap;
    }

    .typing-row {
      display: none;
      align-items: center;
      gap: 8px;
      padding: 6px 14px 10px;
      background: var(--surface);
      font-size: 12px;
      color: var(--text-muted);
      flex-shrink: 0;
    }
    .typing-row.visible { display: flex; }
    .dots { display: inline-flex; gap: 3px; }
    .dots span {
      width: 6px;
      height: 6px;
      border-radius: 9999px;
      background: #94a3b8;
      animation: bounceDot 1.2s infinite ease-in-out;
    }
    .dots span:nth-child(2) { animation-delay: 0.16s; }
    .dots span:nth-child(3) { animation-delay: 0.32s; }
    @keyframes bounceDot {
      0%, 80%, 100% { transform: translateY(0); opacity: 0.45; }
      40% { transform: translateY(-4px); opacity: 1; }
    }

    .composer {
      padding: 10px 12px;
      background: var(--bg);
      border-top: 1px solid var(--border);
      display: flex;
      align-items: flex-end;
      gap: 8px;
      flex-shrink: 0;
    }
    .composer textarea {
      flex: 1;
      resize: none;
      border: 1px solid var(--input-border);
      border-radius: 10px;
      padding: 9px 11px;
      font-family: inherit;
      font-size: 13.5px;
      line-height: 1.4;
      color: var(--text);
      background: var(--input-bg);
      max-height: 96px;
      min-height: 38px;
      outline: none;
      transition: border-color 0.15s ease, background 0.15s ease;
    }
    .composer textarea:focus {
      border-color: var(--brand);
      background: var(--bg);
    }
    .send-btn {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      border: none;
      background: var(--brand);
      color: #ffffff;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: opacity 0.15s ease, transform 0.12s ease;
    }
    .send-btn:hover:not(:disabled) { opacity: 0.92; transform: translateY(-1px); }
    .send-btn:disabled { opacity: 0.45; cursor: not-allowed; }

    .hidden-by-triage { display: none !important; }

    .triage-view {
      flex: 1;
      overflow-y: auto;
      padding: 16px;
      background: var(--surface);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .triage-head {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .triage-title {
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
    }

    .triage-sub {
      font-size: 12.5px;
      color: var(--text-muted);
      line-height: 1.45;
    }

    .options-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .option-card {
      width: 100%;
      text-align: left;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      border-radius: 12px;
      padding: 11px 13px;
      cursor: pointer;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      font-family: inherit;
      transition: border-color 0.15s ease, transform 0.12s ease, background 0.15s ease;
    }

    .option-card:hover {
      border-color: var(--brand);
      background: var(--surface-2);
      transform: translateY(-1px);
    }

    .option-card-body {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .option-card-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text);
    }

    .option-card-desc {
      font-size: 11.5px;
      color: var(--text-muted);
      line-height: 1.35;
    }

    .option-card-arrow {
      color: var(--brand);
      font-weight: 700;
      font-size: 14px;
      flex-shrink: 0;
      margin-top: 2px;
    }

    .direct-chat-link {
      align-self: flex-start;
      border: none;
      background: transparent;
      color: var(--brand);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      padding: 4px 2px;
      cursor: pointer;
      text-decoration: underline;
    }

    .intake-back {
      align-self: flex-start;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text-muted);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 600;
      padding: 5px 10px;
      border-radius: 8px;
      cursor: pointer;
    }
    .intake-back:hover {
      color: var(--text);
      border-color: var(--brand);
    }

    .intake-form {
      display: flex;
      flex-direction: column;
      gap: 11px;
    }

    .intake-label {
      display: block;
      font-size: 12px;
      font-weight: 700;
      color: var(--text);
      margin-bottom: 5px;
    }

    .subtopic-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .subtopic-btn {
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 600;
      padding: 6px 10px;
      border-radius: 9999px;
      cursor: pointer;
      transition: all 0.14s ease;
    }

    .subtopic-btn:hover {
      border-color: var(--brand);
    }

    .subtopic-btn.selected {
      background: var(--brand);
      color: #ffffff;
      border-color: var(--brand);
    }

    .intake-textarea {
      width: 100%;
      min-height: 92px;
      resize: vertical;
      border: 1px solid var(--input-border);
      border-radius: 10px;
      padding: 9px 11px;
      font-family: inherit;
      font-size: 13px;
      line-height: 1.45;
      color: var(--text);
      background: var(--input-bg);
      outline: none;
    }

    .intake-textarea:focus {
      border-color: var(--brand);
      background: var(--bg);
    }

    .intake-err {
      font-size: 11.5px;
      color: #b91c1c;
      font-weight: 600;
      display: none;
    }
    :host([data-theme="dark"]) .intake-err {
      color: #fca5a5;
    }
    .intake-err.visible {
      display: block;
    }

    .intake-submit {
      border: none;
      background: var(--brand);
      color: #ffffff;
      font-family: inherit;
      font-size: 13px;
      font-weight: 700;
      padding: 10px 14px;
      border-radius: 10px;
      cursor: pointer;
      transition: opacity 0.15s ease;
    }
    .intake-submit:hover {
      opacity: 0.92;
    }

    .guide-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .guide-item {
      border: 1px solid var(--border);
      background: var(--bg);
      border-radius: 12px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .guide-item-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text);
    }
    .guide-item-text {
      font-size: 12px;
      color: var(--text-muted);
      line-height: 1.4;
    }

    @media (max-width: 767px) {
      :host(.has-mobile-nav) .launcher {
        bottom: 76px;
      }
      :host(.has-mobile-nav) .panel {
        bottom: ${CONFIG.hideLauncher ? '76px' : '142px'};
        height: min(520px, calc(100dvh - ${CONFIG.hideLauncher ? '100px' : '168px'}));
        max-height: calc(100dvh - ${CONFIG.hideLauncher ? '100px' : '168px'});
      }
    }
    @media (max-width: 440px) {
      .launcher {
        bottom: 14px;
        ${CONFIG.position === 'left' ? 'left: 14px;' : 'right: 14px;'}
      }
      ${
        CONFIG.position === 'right'
          ? `:host([dir="rtl"]) .launcher { right: auto; left: 14px; }`
          : ''
      }
      :host(.has-mobile-nav) .launcher {
        bottom: 76px;
      }
      .panel {
        bottom: ${CONFIG.hideLauncher ? '16px' : '74px'};
        left: 12px;
        right: 12px;
        width: auto;
        max-width: none;
        height: min(520px, calc(100dvh - ${CONFIG.hideLauncher ? '36px' : '96px'}));
        max-height: calc(100dvh - ${CONFIG.hideLauncher ? '36px' : '96px'});
      }
      :host(.has-mobile-nav) .panel {
        bottom: ${CONFIG.hideLauncher ? '76px' : '138px'};
        height: min(500px, calc(100dvh - ${CONFIG.hideLauncher ? '98px' : '160px'}));
        max-height: calc(100dvh - ${CONFIG.hideLauncher ? '98px' : '160px'});
      }
    }
  `;
  shadow.appendChild(styles);

  // ---------------------------------------------------------------------------
  // Theme & Mobile Nav Sync
  // ---------------------------------------------------------------------------
  function syncThemeFromHost() {
    const theme =
      document.documentElement.getAttribute('data-theme') === 'dark'
        ? 'dark'
        : 'light';
    host.setAttribute('data-theme', theme);
  }
  function syncLangFromHost() {
    const lang =
      window.I18n?.getLang?.() ||
      (document.documentElement.getAttribute('lang') === 'ar' ? 'ar' : 'en');
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    host.setAttribute('lang', lang);
    host.setAttribute('dir', dir);
    if (CONFIG.position === 'right') {
      host.style.right = dir === 'rtl' ? 'auto' : '0';
      host.style.left = dir === 'rtl' ? '0' : 'auto';
    }
  }
  syncThemeFromHost();
  syncLangFromHost();
  const themeObserver = new MutationObserver(() => {
    syncThemeFromHost();
    syncLangFromHost();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'lang', 'dir'],
  });

  // ---------------------------------------------------------------------------
  // Shadow DOM Tree
  // ---------------------------------------------------------------------------
  const container = document.createElement('div');
  const panel = document.createElement('div');
  panel.className = 'panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', CONFIG.title);

  const header = document.createElement('div');
  header.className = 'header';
  const headerInfo = document.createElement('div');
  headerInfo.className = 'header-info';
  const titleEl = document.createElement('div');
  titleEl.className = 'header-title';
  titleEl.textContent = CONFIG.title;
  const subtitleEl = document.createElement('div');
  subtitleEl.className = 'header-subtitle';
  subtitleEl.textContent = CONFIG.subtitle;
  headerInfo.append(titleEl, subtitleEl);

  const headerActions = document.createElement('div');
  headerActions.className = 'header-actions';

  const resetBtn = document.createElement('button');
  resetBtn.className = 'icon-btn';
  resetBtn.type = 'button';
  resetBtn.title = 'Start new support conversation';
  resetBtn.setAttribute('aria-label', 'Start new support conversation');
  resetBtn.innerHTML =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'icon-btn';
  closeBtn.type = 'button';
  closeBtn.title = 'Close support chat';
  closeBtn.setAttribute('aria-label', 'Close support chat');
  closeBtn.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  headerActions.append(resetBtn, closeBtn);
  header.append(headerInfo, headerActions);

  const statusBar = document.createElement('div');
  statusBar.className = 'status-bar';
  const statusPill = document.createElement('span');
  statusPill.className = 'status-pill offline';
  const statusDot = document.createElement('span');
  statusDot.className = 'status-dot';
  const statusText = document.createElement('span');
  statusText.textContent = 'Connecting...';
  statusPill.append(statusDot, statusText);

  const humanBtn = document.createElement('button');
  humanBtn.className = 'human-btn';
  humanBtn.type = 'button';
  humanBtn.textContent = 'Talk to a human';
  statusBar.append(statusPill, humanBtn);

  const errorBanner = document.createElement('div');
  errorBanner.className = 'error-banner';

  const triageView = document.createElement('div');
  triageView.className = 'triage-view';

  const messagesEl = document.createElement('div');
  messagesEl.className = 'messages';
  messagesEl.setAttribute('aria-live', 'polite');

  const typingRow = document.createElement('div');
  typingRow.className = 'typing-row';
  typingRow.innerHTML =
    '<div class="dots"><span></span><span></span><span></span></div>';
  const typingLabel = document.createElement('span');
  typingRow.appendChild(typingLabel);

  const emailBar = document.createElement('form');
  emailBar.className = 'email-bar';
  const emailInput = document.createElement('input');
  emailInput.type = 'email';
  emailInput.placeholder = 'Optional: leave email for follow-up...';
  emailInput.setAttribute('aria-label', 'Email for follow-up');
  const emailSubmitBtn = document.createElement('button');
  emailSubmitBtn.type = 'submit';
  emailSubmitBtn.textContent = 'Save';
  emailBar.append(emailInput, emailSubmitBtn);

  const composer = document.createElement('form');
  composer.className = 'composer';
  const inputEl = document.createElement('textarea');
  inputEl.rows = 1;
  inputEl.placeholder = 'Ask Campus Support...';
  inputEl.maxLength = 4000;
  inputEl.setAttribute('aria-label', 'Support message');

  const sendBtn = document.createElement('button');
  sendBtn.className = 'send-btn';
  sendBtn.type = 'submit';
  sendBtn.setAttribute('aria-label', 'Send message');
  sendBtn.innerHTML =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>';
  composer.append(inputEl, sendBtn);

  panel.append(
    header,
    statusBar,
    errorBanner,
    triageView,
    messagesEl,
    typingRow,
    emailBar,
    composer
  );

  const launcher = document.createElement('button');
  launcher.className = CONFIG.hideLauncher
    ? 'launcher launcher-hidden'
    : 'launcher';
  launcher.type = 'button';
  launcher.title = activeGuide ? activeGuide.launcherTitle : CONFIG.title;
  launcher.setAttribute(
    'aria-label',
    activeGuide ? activeGuide.launcherAria : 'Open technical support chat'
  );
  launcher.innerHTML = isGuideMode
    ? '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
    : '<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>';

  const unreadBadge = document.createElement('span');
  unreadBadge.className = 'unread-badge';
  launcher.appendChild(unreadBadge);

  container.append(panel, launcher);
  shadow.appendChild(container);

  // ---------------------------------------------------------------------------
  // XSS-Safe Rendering Helpers
  // ---------------------------------------------------------------------------
  function appendInlineSegments(parent, text) {
    const tokenRegex = /(https?:\/\/[^\s<]+|`[^`]+`|\*\*[^*]+\*\*)/g;
    const parts = String(text || '').split(tokenRegex);
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (!part) continue;
      if (/^https?:\/\//.test(part)) {
        const cleanUrl = part.replace(/[.,!?;:)\]'"]+$/, '');
        const trailing = part.slice(cleanUrl.length);
        const a = document.createElement('a');
        a.href = cleanUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = cleanUrl;
        parent.appendChild(a);
        if (trailing) {
          parent.appendChild(document.createTextNode(trailing));
        }
      } else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        const code = document.createElement('code');
        code.textContent = part.slice(1, -1);
        parent.appendChild(code);
      } else if (
        part.startsWith('**') &&
        part.endsWith('**') &&
        part.length > 4
      ) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        parent.appendChild(strong);
      } else {
        parent.appendChild(document.createTextNode(part));
      }
    }
  }

  function renderFormattedMessage(parent, text) {
    parent.textContent = '';
    const lines = String(text || '').split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const bulletMatch = line.match(/^\s*[-*]\s+(.+)$/);
      if (bulletMatch) {
        const li = document.createElement('div');
        li.className = 'md-li';
        const dot = document.createElement('span');
        dot.className = 'md-li-dot';
        dot.textContent = '•';
        const body = document.createElement('span');
        appendInlineSegments(body, bulletMatch[1]);
        li.append(dot, body);
        parent.appendChild(li);
      } else {
        if (i > 0 && !lines[i - 1].match(/^\s*[-*]\s+/)) {
          parent.appendChild(document.createTextNode('\n'));
        }
        appendInlineSegments(parent, line);
      }
    }
  }

  function formatTime(isoString) {
    if (!isoString) return '';
    try {
      const locale = window.I18n?.getLocale ? window.I18n.getLocale() : [];
      return new Date(isoString).toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  function refreshLocalizedChrome() {
    syncLangFromHost();
    panel.setAttribute('aria-label', tr(CONFIG.title));
    titleEl.textContent = tr(CONFIG.title);
    subtitleEl.textContent = tr(CONFIG.subtitle);
    resetBtn.title = tr('Start new support conversation');
    resetBtn.setAttribute('aria-label', tr('Start new support conversation'));
    closeBtn.title = tr('Close support chat');
    closeBtn.setAttribute('aria-label', tr('Close support chat'));
    humanBtn.textContent = tr('Talk to a human');
    emailInput.placeholder = tr('Optional: leave email for follow-up...');
    emailInput.setAttribute('aria-label', tr('Email for follow-up'));
    emailSubmitBtn.textContent = tr('Save');
    inputEl.placeholder = tr('Ask Campus Support...');
    inputEl.setAttribute('aria-label', tr('Support message'));
    sendBtn.setAttribute('aria-label', tr('Send message'));
    launcher.title = tr(activeGuide ? activeGuide.launcherTitle : CONFIG.title);
    launcher.setAttribute(
      'aria-label',
      tr(activeGuide ? activeGuide.launcherAria : 'Open technical support chat')
    );
  }

  function renderTriageView() {
    const showChat = state.view === 'chat';
    resetBtn.classList.toggle('hidden-by-triage', isGuideMode && !showChat);
    triageView.classList.toggle('hidden-by-triage', showChat);
    statusBar.classList.toggle('hidden-by-triage', !showChat);
    messagesEl.classList.toggle('hidden-by-triage', !showChat);
    composer.classList.toggle('hidden-by-triage', !showChat);
    if (!showChat) {
      typingRow.classList.remove('visible');
      emailBar.classList.remove('visible');
    }

    if (showChat) {
      triageView.innerHTML = '';
      renderStatus();
      renderTyping();
      return;
    }

    triageView.innerHTML = '';

    if (state.view === 'guide' && activeGuide) {
      const head = document.createElement('div');
      head.className = 'triage-head';
      const title = document.createElement('div');
      title.className = 'triage-title';
      title.textContent = tr(activeGuide.title);
      const sub = document.createElement('div');
      sub.className = 'triage-sub';
      sub.textContent = tr(activeGuide.subtitle);
      head.append(title, sub);

      const guideList = document.createElement('div');
      guideList.className = 'guide-list';
      for (const item of activeGuide.items) {
        const card = document.createElement('div');
        card.className = 'guide-item';
        const cardTitle = document.createElement('div');
        cardTitle.className = 'guide-item-title';
        cardTitle.textContent = tr(item.title);
        const cardText = document.createElement('div');
        cardText.className = 'guide-item-text';
        cardText.textContent = tr(item.text);
        card.append(cardTitle, cardText);
        guideList.appendChild(card);
      }

      const askBtn = document.createElement('button');
      askBtn.type = 'button';
      askBtn.className = 'direct-chat-link';
      askBtn.textContent = tr(activeGuide.askLabel);
      askBtn.addEventListener('click', () => {
        state.selectedOption = activeGuide.option;
        state.selectedSubtopic = activeGuide.option.subtopics[0];
        state.issueDetails = '';
        state.view = 'form';
        renderTriageView();
      });

      triageView.append(head, guideList, askBtn);
      return;
    }

    if (state.view === 'form' && state.selectedOption) {
      const opt = state.selectedOption;
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'intake-back';
      backBtn.textContent = tr(
        activeGuide ? activeGuide.backLabel : '← Back to options'
      );
      backBtn.addEventListener('click', () => {
        state.view = isGuideMode ? 'guide' : 'menu';
        state.selectedOption = null;
        state.selectedSubtopic = '';
        state.issueDetails = '';
        renderTriageView();
      });

      const head = document.createElement('div');
      head.className = 'triage-head';
      const title = document.createElement('div');
      title.className = 'triage-title';
      title.textContent = tr(opt.title);
      const sub = document.createElement('div');
      sub.className = 'triage-sub';
      sub.textContent = tr(opt.desc);
      head.append(title, sub);

      const form = document.createElement('form');
      form.className = 'intake-form';

      const subtopicWrap = document.createElement('div');
      const subLabel = document.createElement('span');
      subLabel.className = 'intake-label';
      subLabel.textContent = tr('Nature of your problem');
      const grid = document.createElement('div');
      grid.className = 'subtopic-grid';
      for (const topic of opt.subtopics) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className =
          'subtopic-btn' +
          (state.selectedSubtopic === topic ? ' selected' : '');
        pill.textContent = tr(topic);
        pill.dataset.rawTopic = topic;
        pill.addEventListener('click', () => {
          state.selectedSubtopic = topic;
          grid.querySelectorAll('.subtopic-btn').forEach((b) => {
            b.classList.toggle('selected', b.dataset.rawTopic === topic);
          });
        });
        grid.appendChild(pill);
      }
      subtopicWrap.append(subLabel, grid);

      const detailsWrap = document.createElement('div');
      const detailsLabel = document.createElement('label');
      detailsLabel.className = 'intake-label';
      detailsLabel.textContent = tr('Please specify the issue details');
      const textarea = document.createElement('textarea');
      textarea.className = 'intake-textarea';
      textarea.placeholder = tr(opt.placeholder);
      textarea.maxLength = 3500;
      textarea.value = state.issueDetails || '';
      textarea.addEventListener('input', () => {
        state.issueDetails = textarea.value;
      });
      detailsWrap.append(detailsLabel, textarea);

      const errEl = document.createElement('div');
      errEl.className = 'intake-err';

      const submitBtn = document.createElement('button');
      submitBtn.type = 'submit';
      submitBtn.className = 'intake-submit';
      submitBtn.textContent = tr(
        opt.escalateToHuman
          ? 'Connect & Send to Live Support'
          : 'Send & Get Support'
      );

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const details = textarea.value.trim();
        const chosenTopic = state.selectedSubtopic || opt.subtopics[0];
        if (details.length < 5) {
          errEl.textContent = tr(
            'Please describe the nature of your problem (at least 5 characters).'
          );
          errEl.classList.add('visible');
          textarea.focus();
          return;
        }
        errEl.classList.remove('visible');
        state.view = 'chat';
        state.issueDetails = '';
        renderTriageView();
        const formatted = `[${tr(opt.title)} — ${tr(chosenTopic)}]\n${details}`;
        if (opt.escalateToHuman) {
          await requestHumanAgent(`${opt.title}: ${chosenTopic}`);
        }
        await sendMessage(formatted);
        inputEl.focus();
      });

      form.append(subtopicWrap, detailsWrap, errEl, submitBtn);
      triageView.append(backBtn, head, form);
      setTimeout(() => textarea.focus(), 40);
      return;
    }

    // Default Menu View
    const head = document.createElement('div');
    head.className = 'triage-head';
    const title = document.createElement('div');
    title.className = 'triage-title';
    title.textContent = tr('How can we help you today?');
    const sub = document.createElement('div');
    sub.className = 'triage-sub';
    sub.textContent = tr(
      'Select an option below so we can direct you and gather the right details.'
    );
    head.append(title, sub);

    const list = document.createElement('div');
    list.className = 'options-list';
    for (const opt of SUPPORT_OPTIONS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'option-card';
      const body = document.createElement('div');
      body.className = 'option-card-body';
      const cardTitle = document.createElement('div');
      cardTitle.className = 'option-card-title';
      cardTitle.textContent = tr(opt.title);
      const cardDesc = document.createElement('div');
      cardDesc.className = 'option-card-desc';
      cardDesc.textContent = tr(opt.desc);
      body.append(cardTitle, cardDesc);

      const arrow = document.createElement('span');
      arrow.className = 'option-card-arrow';
      arrow.textContent = '→';
      card.append(body, arrow);

      card.addEventListener('click', () => {
        state.selectedOption = opt;
        state.selectedSubtopic = opt.subtopics[0];
        state.issueDetails = '';
        state.view = 'form';
        renderTriageView();
      });
      list.appendChild(card);
    }

    const directBtn = document.createElement('button');
    directBtn.type = 'button';
    directBtn.className = 'direct-chat-link';
    directBtn.textContent = tr('Or open AI support chat directly →');
    directBtn.addEventListener('click', () => {
      state.view = 'chat';
      renderTriageView();
      setTimeout(() => inputEl.focus(), 40);
    });

    triageView.append(head, list, directBtn);
  }

  function renderStatus() {
    const showEmailBar =
      state.view === 'chat' &&
      state.connected &&
      state.sessionState === 'WAITING_FOR_HUMAN' &&
      !state.visitorEmail;
    emailBar.classList.toggle('visible', showEmailBar);

    if (!state.connected) {
      statusPill.className = 'status-pill offline';
      statusText.textContent = tr('Connecting...');
      humanBtn.classList.add('hidden');
      return;
    }

    if (state.sessionState === 'HUMAN_ACTIVE') {
      statusPill.className = 'status-pill human';
      statusText.textContent = state.assignedAgent
        ? tr(`Live Admin: ${state.assignedAgent}`)
        : tr('Live Technical Support');
      humanBtn.classList.add('hidden');
    } else if (state.sessionState === 'WAITING_FOR_HUMAN') {
      statusPill.className = 'status-pill waiting';
      statusText.textContent = tr('Waiting for Admin Support...');
      humanBtn.classList.add('hidden');
    } else {
      statusPill.className = 'status-pill bot';
      statusText.textContent = tr('AI Support Assistant');
      humanBtn.classList.remove('hidden');
    }
  }

  function renderUnread() {
    if (state.unreadCount > 0 && !state.isOpen) {
      unreadBadge.textContent =
        state.unreadCount > 9 ? '9+' : String(state.unreadCount);
      unreadBadge.classList.add('visible');
    } else {
      unreadBadge.classList.remove('visible');
    }
  }

  function renderTyping() {
    if (state.typing.active) {
      typingLabel.textContent = tr(state.typing.label || 'Typing...');
      typingRow.classList.add('visible');
    } else {
      typingRow.classList.remove('visible');
    }
  }

  function showError(msg) {
    errorBanner.textContent = tr(msg);
    errorBanner.classList.add('visible');
    if (state.errorTimer) clearTimeout(state.errorTimer);
    state.errorTimer = setTimeout(() => {
      errorBanner.classList.remove('visible');
    }, 5500);
  }

  function createMessageNode(msg) {
    const row = document.createElement('div');
    row.className = `msg-row ${msg.sender || 'bot'}`;

    if (msg.sender !== 'system') {
      const meta = document.createElement('div');
      meta.className = 'msg-meta';
      let senderLabel = tr('You');
      if (msg.sender === 'bot') senderLabel = tr('AI Assistant');
      else if (msg.sender === 'agent') {
        senderLabel =
          (msg.metadata && msg.metadata.agentName) ||
          tr('Campus Technical Support');
      }
      const timeStr = formatTime(msg.createdAt);
      meta.textContent = timeStr
        ? `${senderLabel} · ${timeStr}`
        : senderLabel;
      row.appendChild(meta);
    }

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.setAttribute('dir', 'auto');
    renderFormattedMessage(bubble, msg.content);
    row.appendChild(bubble);
    return row;
  }

  function scrollToBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function renderAllMessages() {
    messagesEl.innerHTML = '';
    state.streamBubbles.clear();
    if (state.messages.length === 0) {
      messagesEl.appendChild(
        createMessageNode({
          sender: 'bot',
          content: tr(CONFIG.greeting),
          createdAt: null,
        })
      );
      if (CONFIG.suggestions.length > 0) {
        const chipsWrap = document.createElement('div');
        chipsWrap.className = 'suggestions';
        for (const label of CONFIG.suggestions) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'suggestion-chip';
          chip.textContent = tr(label);
          chip.addEventListener('click', () => {
            chipsWrap.remove();
            void sendMessage(tr(label));
          });
          chipsWrap.appendChild(chip);
        }
        messagesEl.appendChild(chipsWrap);
      }
    } else {
      for (const msg of state.messages) {
        messagesEl.appendChild(createMessageNode(msg));
      }
    }
    scrollToBottom();
  }

  function handleStreamDelta(streamId, delta) {
    if (!streamId || !delta) return;
    let entry = state.streamBubbles.get(streamId);
    if (!entry) {
      if (state.messages.length === 0) {
        messagesEl.innerHTML = '';
        messagesEl.appendChild(
          createMessageNode({
            sender: 'bot',
            content: tr(CONFIG.greeting),
            createdAt: null,
          })
        );
      }
      const row = document.createElement('div');
      row.className = 'msg-row bot';
      const meta = document.createElement('div');
      meta.className = 'msg-meta';
      meta.textContent = tr('AI Assistant');
      const bubble = document.createElement('div');
      bubble.className = 'bubble';
      bubble.setAttribute('dir', 'auto');
      row.append(meta, bubble);
      messagesEl.appendChild(row);
      entry = { row, meta, bubble, text: '' };
      state.streamBubbles.set(streamId, entry);
    }
    entry.text += delta;
    renderFormattedMessage(entry.bubble, entry.text);
    scrollToBottom();
  }

  function abortStreamBubble(streamId) {
    const entry = state.streamBubbles.get(streamId);
    if (entry) {
      entry.row.remove();
      state.streamBubbles.delete(streamId);
    }
  }

  function appendMessage(msg, streamId) {
    if (msg.messageId && state.messageIds.has(msg.messageId)) return;
    if (msg.messageId) state.messageIds.add(msg.messageId);

    if (streamId && state.streamBubbles.has(streamId)) {
      const entry = state.streamBubbles.get(streamId);
      state.streamBubbles.delete(streamId);
      state.messages.push(msg);
      const timeStr = formatTime(msg.createdAt);
      entry.meta.textContent = timeStr
        ? `${tr('AI Assistant')} · ${timeStr}`
        : tr('AI Assistant');
      renderFormattedMessage(entry.bubble, msg.content);
      scrollToBottom();
      if (!state.isOpen && msg.sender !== 'user') {
        state.unreadCount += 1;
        renderUnread();
      }
      return;
    }

    const wasEmpty = state.messages.length === 0;
    state.messages.push(msg);
    if (state.view !== 'chat') {
      state.view = 'chat';
      renderTriageView();
    }
    if (wasEmpty) {
      renderAllMessages();
    } else {
      messagesEl.appendChild(createMessageNode(msg));
      scrollToBottom();
    }

    if (!state.isOpen && msg.sender !== 'user') {
      state.unreadCount += 1;
      renderUnread();
    }
  }

  // ---------------------------------------------------------------------------
  // API + SSE Transport
  // ---------------------------------------------------------------------------
  async function apiFetch(path, options = {}, retried = false) {
    const { token } = getAuthContext();
    const headers = {
      Accept: 'application/json',
      ...(options.headers || {}),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    let body = options.body;
    if (body && typeof body !== 'string') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }

    const res = await fetch(`${CONFIG.apiBase}${path}`, {
      method: options.method || 'GET',
      headers,
      body,
      signal: options.signal,
    });

    if (
      res.status === 401 &&
      !retried &&
      window.ApiClient &&
      typeof window.ApiClient.refreshAccessToken === 'function'
    ) {
      const refreshed = await window.ApiClient.refreshAccessToken();
      if (refreshed) {
        return apiFetch(path, options, true);
      }
    }

    return res;
  }

  function rotateSessionCredentials() {
    const newId = generateUUID();
    const newToken = generateUUID();
    setStoredSessionId(newId);
    setStoredVisitorToken(newToken);
    state.sessionId = newId;
    state.visitorToken = newToken;
    state.visitorEmail = null;
    state.messages = [];
    state.messageIds = new Set();
    state.streamBubbles.clear();
    state.sessionState = 'BOT_ACTIVE';
    state.assignedAgent = null;
  }

  function handleSsePayload(data) {
    if (!data || typeof data !== 'object') return;
    switch (data.type) {
      case 'session_init':
        if (data.session) {
          state.sessionState = data.session.state || 'BOT_ACTIVE';
          state.assignedAgent = data.session.assignedAgent || null;
          state.visitorEmail = data.session.visitorEmail || null;
        }
        state.messages = Array.isArray(data.messages) ? data.messages : [];
        state.messageIds = new Set(
          state.messages.map((m) => m.messageId).filter(Boolean)
        );
        if (state.messages.length > 0 && state.view !== 'chat') {
          state.view = 'chat';
        }
        renderTriageView();
        renderStatus();
        renderAllMessages();
        break;

      case 'message_stream':
        handleStreamDelta(data.streamId, data.delta);
        break;

      case 'message_stream_abort':
        abortStreamBubble(data.streamId);
        break;

      case 'message':
        if (data.session) {
          state.sessionState = data.session.state || state.sessionState;
          state.assignedAgent = data.session.assignedAgent || null;
          state.visitorEmail = data.session.visitorEmail || state.visitorEmail;
          renderStatus();
        }
        if (data.message) {
          appendMessage(data.message, data.streamId);
        }
        break;

      case 'state_change':
        if (data.session) {
          state.sessionState = data.session.state || state.sessionState;
          state.assignedAgent = data.session.assignedAgent || null;
          state.visitorEmail = data.session.visitorEmail || state.visitorEmail;
          renderStatus();
        }
        break;

      case 'typing':
        if (data.isTyping) {
          state.typing = {
            active: true,
            label:
              data.sender === 'agent'
                ? `${data.agentName || 'Campus Support'} is typing...`
                : 'AI is thinking...',
          };
        } else {
          state.typing = { active: false, label: '' };
        }
        renderTyping();
        break;

      case 'session_deleted':
        rotateSessionCredentials();
        renderAllMessages();
        renderStatus();
        disconnectStream();
        connectStream();
        break;
    }
  }

  function clearReconnectTimer() {
    if (state.reconnectTimer) {
      clearTimeout(state.reconnectTimer);
      state.reconnectTimer = null;
    }
  }

  function disconnectStream() {
    clearReconnectTimer();
    if (state.streamAbort) {
      state.streamAbort.abort();
      state.streamAbort = null;
    }
    state.connected = false;
  }

  function scheduleReconnect() {
    if (state.reconnectTimer) return;
    const delay = Math.min(1000 * Math.pow(2, state.reconnectAttempts), 15000);
    state.reconnectAttempts += 1;
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      void connectStream();
    }, delay);
  }

  async function connectStream() {
    if (state.streamAbort) return;
    clearReconnectTimer();
    syncUserSessionBinding();

    const controller = new AbortController();
    state.streamAbort = controller;

    const visitorName = getAuthContext().fullName || CONFIG.visitorName;
    const params = new URLSearchParams({
      visitorToken: state.visitorToken,
      visitorName,
    });

    try {
      const res = await apiFetch(
        `/support/sessions/${encodeURIComponent(state.sessionId)}/stream?${params.toString()}`,
        {
          headers: { Accept: 'text/event-stream' },
          signal: controller.signal,
        }
      );

      if (res.status === 403) {
        state.streamAbort = null;
        rotateSessionCredentials();
        scheduleReconnect();
        return;
      }

      if (!res.ok || !res.body) {
        throw new Error(`Stream error (${res.status})`);
      }

      state.connected = true;
      state.reconnectAttempts = 0;
      renderStatus();

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const rawEvent of events) {
          const lines = rawEvent.split(/\r?\n/);
          const dataLines = [];
          for (const line of lines) {
            if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          if (dataLines.length > 0) {
            try {
              const parsed = JSON.parse(dataLines.join('\n'));
              handleSsePayload(parsed);
            } catch {
              // Ignore malformed SSE event
            }
          }
        }
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    } finally {
      if (state.streamAbort === controller) {
        state.streamAbort = null;
      }
      state.connected = false;
      state.typing = { active: false, label: '' };
      renderStatus();
      renderTyping();
      if (!controller.signal.aborted) {
        scheduleReconnect();
      }
    }
  }

  async function sendMessage(content) {
    const trimmed = String(content || '').trim();
    if (!trimmed) return false;
    try {
      window.localStorage.setItem(STORAGE_KEY_ACTIVE, '1');
    } catch {
      // ignore
    }
    if (!state.streamAbort) {
      void connectStream();
    }
    try {
      const visitorName = getAuthContext().fullName || CONFIG.visitorName;
      const res = await apiFetch(
        `/support/sessions/${encodeURIComponent(state.sessionId)}/messages`,
        {
          method: 'POST',
          body: {
            content: trimmed,
            visitorToken: state.visitorToken,
            visitorName,
          },
        }
      );
      if (res.status === 403) {
        rotateSessionCredentials();
        showError('Session refreshed. Please send your message again.');
        disconnectStream();
        void connectStream();
        return false;
      }
      const payload = await res.json().catch(() => null);
      if (!res.ok || (payload && payload.success === false)) {
        showError(
          (payload && payload.error && payload.error.message) ||
            'Unable to send message.'
        );
        return false;
      }
      if (payload && payload.data && payload.data.message && !state.connected) {
        appendMessage(payload.data.message);
      }
      return true;
    } catch {
      showError('Connection error while sending message.');
      return false;
    }
  }

  async function requestHumanAgent(customReason) {
    try {
      window.localStorage.setItem(STORAGE_KEY_ACTIVE, '1');
    } catch {
      // ignore
    }
    try {
      const res = await apiFetch(
        `/support/sessions/${encodeURIComponent(state.sessionId)}/escalate`,
        {
          method: 'POST',
          body: {
            visitorToken: state.visitorToken,
            reason:
              (typeof customReason === 'string' && customReason.trim()) ||
              "Student clicked 'Talk to a human'",
          },
        }
      );
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        showError(
          (payload && payload.error && payload.error.message) ||
            'Unable to request human support.'
        );
        return;
      }
      if (payload && payload.data && payload.data.session) {
        state.sessionState = payload.data.session.state;
        renderStatus();
      }
    } catch {
      showError('Unable to reach Campus Support right now.');
    }
  }

  async function submitVisitorEmail(email) {
    try {
      const res = await apiFetch(
        `/support/sessions/${encodeURIComponent(state.sessionId)}/email`,
        {
          method: 'PATCH',
          body: {
            email,
            visitorToken: state.visitorToken,
          },
        }
      );
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        showError(
          (payload && payload.error && payload.error.message) ||
            'Please enter a valid email address.'
        );
        return false;
      }
      state.visitorEmail = email;
      renderStatus();
      return true;
    } catch {
      showError('Unable to save follow-up email.');
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // UI Events
  // ---------------------------------------------------------------------------
  function setOpen(open) {
    state.isOpen = open;
    panel.classList.toggle('open', open);
    try {
      window.sessionStorage.setItem(STORAGE_KEY_OPEN, open ? '1' : '0');
      if (open) {
        window.localStorage.setItem(STORAGE_KEY_ACTIVE, '1');
      }
    } catch {
      // ignore
    }
    if (open) {
      state.unreadCount = 0;
      renderUnread();
      if (state.messages.length > 0) {
        state.view = 'chat';
      } else if (state.view !== 'form') {
        state.view = isGuideMode ? 'guide' : 'menu';
      }
      renderTriageView();
      if (!isGuideMode || state.view === 'chat') {
        void connectStream();
      }
      setTimeout(() => {
        if (state.view === 'chat') {
          scrollToBottom();
          inputEl.focus();
        }
      }, 60);
    }
  }

  launcher.addEventListener('click', () => setOpen(!state.isOpen));
  closeBtn.addEventListener('click', () => setOpen(false));
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.isOpen) {
      setOpen(false);
      launcher.focus();
    }
  });

  resetBtn.addEventListener('click', () => {
    disconnectStream();
    rotateSessionCredentials();
    state.view = isGuideMode ? 'guide' : 'menu';
    state.selectedOption = null;
    state.selectedSubtopic = '';
    state.issueDetails = '';
    state.typing = { active: false, label: '' };
    renderTriageView();
    renderAllMessages();
    renderStatus();
    renderTyping();
    if (!isGuideMode) {
      void connectStream();
    }
  });

  emailBar.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = emailInput.value.trim();
    if (!email) return;
    if (await submitVisitorEmail(email)) {
      emailInput.value = '';
    }
  });

  humanBtn.addEventListener('click', () => {
    void requestHumanAgent();
  });

  function autoResizeInput() {
    inputEl.style.height = 'auto';
    inputEl.style.height = `${Math.min(inputEl.scrollHeight, 96)}px`;
  }

  inputEl.addEventListener('input', autoResizeInput);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      composer.requestSubmit();
    }
  });

  composer.addEventListener('submit', async (e) => {
    e.preventDefault();
    const content = inputEl.value.trim();
    if (!content) return;
    inputEl.value = '';
    autoResizeInput();
    await sendMessage(content);
  });

  // Expose helper so platform banners/buttons can open support widget directly
  window.AlmaarefaSupportWidget = {
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!state.isOpen),
    requestHuman: () => {
      state.view = 'chat';
      setOpen(true);
      renderTriageView();
      void requestHumanAgent();
    },
  };

  window.addEventListener('almaarefa:lang-change', () => {
    refreshLocalizedChrome();
    renderTriageView();
    renderStatus();
    renderTyping();
    renderAllMessages();
  });

  function mount() {
    if (!document.body) return;
    if (document.getElementById('mobile-nav')) {
      host.classList.add('has-mobile-nav');
    }
    document.body.appendChild(host);
    refreshLocalizedChrome();
    renderTriageView();
    renderAllMessages();
    renderStatus();

    let previouslyOpen = false;
    let hasActiveSession = false;
    try {
      previouslyOpen = window.sessionStorage.getItem(STORAGE_KEY_OPEN) === '1';
      hasActiveSession = window.localStorage.getItem(STORAGE_KEY_ACTIVE) === '1';
    } catch {
      previouslyOpen = false;
      hasActiveSession = false;
    }

    if (previouslyOpen) {
      setOpen(true);
    } else if (hasActiveSession && !isGuideMode) {
      void connectStream();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
