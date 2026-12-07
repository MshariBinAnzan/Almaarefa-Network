(function () {
  const TOKEN_KEYS = window.ApiClient.TOKEN_KEYS;

  function saveUser(user) {
    try {
      if (user) {
        localStorage.setItem(TOKEN_KEYS.USER, JSON.stringify(user));
      } else {
        localStorage.removeItem(TOKEN_KEYS.USER);
      }
    } catch {
      // Ignore storage failures
    }
  }

  function getStoredUser() {
    try {
      const raw = localStorage.getItem(TOKEN_KEYS.USER);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function hasToken() {
    return Boolean(window.ApiClient.getAccessToken());
  }

  window.AuthService = {
    TOKEN_STORAGE_KEYS: TOKEN_KEYS,

    getCurrentUser() {
      return hasToken() ? getStoredUser() : null;
    },

    async fetchCurrentUser() {
      const res = await window.ApiClient.get('/auth/me', {
        noRedirectOnAuthFail: true,
      });
      if (res?.data) {
        saveUser(res.data);
      }
      return res?.data || null;
    },

    async login({ universityEmail, password }) {
      const res = await window.ApiClient.post(
        '/auth/login',
        {
          universityEmail: universityEmail.trim().toLowerCase(),
          password,
        },
        { skipAuth: true }
      );

      const data = res?.data;
      if (!data?.accessToken || !data?.user) {
        throw new window.ApiClient.ApiError(
          'Unexpected response from authentication server.',
          500,
          'INVALID_RESPONSE'
        );
      }

      window.ApiClient.setTokens({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      });
      saveUser(data.user);
      return data.user;
    },

    async register(payload) {
      const regRes = await window.ApiClient.post(
        '/auth/register',
        {
          fullName: payload.fullName.trim(),
          studentId: payload.studentId.trim(),
          departmentId: payload.departmentId || null,
          universityEmail: payload.universityEmail.trim().toLowerCase(),
          password: payload.password,
        },
        { skipAuth: true }
      );

      try {
        const user = await this.login({
          universityEmail: payload.universityEmail,
          password: payload.password,
        });
        return { user, requiresEmailConfirmation: false };
      } catch (err) {
        if (err?.code === 'EMAIL_NOT_CONFIRMED') {
          return {
            user: regRes?.data || null,
            requiresEmailConfirmation: true,
          };
        }
        throw err;
      }
    },

    async requireAuth() {
      if (!hasToken()) {
        window.ApiClient.clearSession();
        window.location.replace('login.html');
        return null;
      }

      try {
        const user = await this.fetchCurrentUser();
        if (!user) {
          window.ApiClient.clearSession();
          window.location.replace('login.html?session=expired');
          return null;
        }
        return user;
      } catch (err) {
        if (err?.status === 401 || err?.status === 403) {
          window.ApiClient.clearSession();
          window.location.replace('login.html?session=expired');
          return null;
        }
        throw err;
      }
    },

    async redirectIfAuthenticated() {
      if (!hasToken()) return false;
      try {
        const user = await this.fetchCurrentUser();
        if (user) {
          window.location.replace('index.html');
          return true;
        }
      } catch {
        window.ApiClient.clearSession();
      }
      return false;
    },

    async logout() {
      const refreshToken = window.ApiClient.getRefreshToken();
      try {
        if (hasToken() || refreshToken) {
          await window.ApiClient.post(
            '/auth/logout',
            refreshToken ? { refreshToken } : {},
            { noRedirectOnAuthFail: true }
          );
        }
      } catch {
        // Always clear client session even if server logout fails
      } finally {
        window.ApiClient.clearSession();
        window.location.href = 'login.html';
      }
    },
  };
})();
