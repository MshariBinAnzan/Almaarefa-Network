(function () {
  function resolveApiBaseUrl() {
    if (typeof window === 'undefined') {
      return 'http://localhost:5000/api/v1';
    }
    if (
      typeof window.__ALMAAREFA_API_URL__ === 'string' &&
      window.__ALMAAREFA_API_URL__.trim()
    ) {
      return window.__ALMAAREFA_API_URL__.trim().replace(/\/+$/, '');
    }
    try {
      const saved = localStorage.getItem('almaarefa_api_url');
      if (saved && saved.trim()) {
        return saved.trim().replace(/\/+$/, '');
      }
    } catch {
      // Ignore storage access errors
    }

    const { protocol, hostname, port, origin } = window.location;
    if (protocol === 'http:' || protocol === 'https:') {
      // If served directly from Express backend (port 5000) or production origin
      const isLocalHost =
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '[::1]';
      if (port === '5000' || !isLocalHost) {
        return `${origin}/api/v1`;
      }
    }

    // Default for Live Server (5500), Python http.server (3000), Vite (5173), or file://
    return 'http://localhost:5000/api/v1';
  }

  window.AppConfig = {
    API_BASE_URL: resolveApiBaseUrl(),
    SUPPORT_EMAIL: 'support@um.edu.sa',
    SUPPORT_SUBJECT: 'Almaarefa Network — Posting Privileges Review',
  };
})();
