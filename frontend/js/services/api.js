(function () {
  const TOKEN_KEYS = {
    ACCESS: 'almaarefa_access_token',
    REFRESH: 'almaarefa_refresh_token',
    USER: 'almaarefa_user',
  };

  class ApiError extends Error {
    constructor(message, status = 0, code = 'API_ERROR', details = []) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.code = code;
      this.details = details;
    }
  }

  let refreshPromise = null;

  function getBaseUrl() {
    return (window.AppConfig && window.AppConfig.API_BASE_URL) || 'http://localhost:5000/api/v1';
  }

  function getAccessToken() {
    try {
      return localStorage.getItem(TOKEN_KEYS.ACCESS);
    } catch {
      return null;
    }
  }

  function getRefreshToken() {
    try {
      return localStorage.getItem(TOKEN_KEYS.REFRESH);
    } catch {
      return null;
    }
  }

  function setTokens({ accessToken, refreshToken }) {
    try {
      if (accessToken) localStorage.setItem(TOKEN_KEYS.ACCESS, accessToken);
      if (refreshToken) localStorage.setItem(TOKEN_KEYS.REFRESH, refreshToken);
    } catch {
      // Ignore storage failures
    }
  }

  function clearSession() {
    try {
      localStorage.removeItem(TOKEN_KEYS.ACCESS);
      localStorage.removeItem(TOKEN_KEYS.REFRESH);
      localStorage.removeItem(TOKEN_KEYS.USER);
    } catch {
      // Ignore storage failures
    }
  }

  async function refreshAccessToken() {
    if (refreshPromise) {
      return refreshPromise;
    }

    const refreshToken = getRefreshToken();
    if (!refreshToken) {
      return null;
    }

    refreshPromise = (async () => {
      try {
        const res = await fetch(`${getBaseUrl()}/auth/refresh-token`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ refreshToken }),
        });

        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.success || !payload?.data?.accessToken) {
          clearSession();
          return null;
        }

        setTokens({
          accessToken: payload.data.accessToken,
          refreshToken: payload.data.refreshToken || refreshToken,
        });
        return payload.data.accessToken;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();

    return refreshPromise;
  }

  function isAuthEndpoint(path) {
    return (
      path.startsWith('/auth/login') ||
      path.startsWith('/auth/register') ||
      path.startsWith('/auth/verify-otp') ||
      path.startsWith('/auth/resend-otp') ||
      path.startsWith('/auth/forgot-password') ||
      path.startsWith('/auth/reset-password') ||
      path.startsWith('/auth/refresh-token')
    );
  }

  function resolveUploadMimeType(file) {
    if (file.type && file.type !== 'application/octet-stream') {
      return file.type.toLowerCase();
    }
    const name = (file.name || '').toLowerCase();
    if (name.endsWith('.pdf')) return 'application/pdf';
    if (name.endsWith('.docx')) {
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    if (name.endsWith('.doc')) return 'application/msword';
    if (name.endsWith('.pptx')) {
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    }
    if (name.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
    if (name.endsWith('.xlsx')) {
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }
    if (name.endsWith('.xls')) return 'application/vnd.ms-excel';
    if (name.endsWith('.png')) return 'image/png';
    if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
    if (name.endsWith('.webp')) return 'image/webp';
    if (name.endsWith('.gif')) return 'image/gif';
    if (name.endsWith('.txt')) return 'text/plain';
    if (name.endsWith('.zip')) return 'application/zip';
    return 'application/octet-stream';
  }

  async function request(path, options = {}, _retried = false) {
    const url = path.startsWith('http') ? path : `${getBaseUrl()}${path}`;
    const headers = {
      Accept: 'application/json',
      ...(options.headers || {}),
    };

    const hasBody = options.body !== undefined && options.body !== null;
    const isRawBody =
      typeof FormData !== 'undefined' && options.body instanceof FormData ||
      typeof Blob !== 'undefined' && options.body instanceof Blob;

    let body = options.body;
    if (hasBody && !isRawBody && typeof body !== 'string') {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      body = JSON.stringify(body);
    }

    if (!options.skipAuth) {
      const token = getAccessToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers,
        body,
      });
    } catch {
      throw new ApiError(
        `Cannot reach the server at ${getBaseUrl()}. Ensure the backend is running.`,
        0,
        'NETWORK_ERROR'
      );
    }

    const contentType = response.headers.get('content-type') || '';
    const payload = contentType.includes('application/json')
      ? await response.json().catch(() => null)
      : null;

    if (
      response.status === 401 &&
      !_retried &&
      !options.skipAuth &&
      !isAuthEndpoint(path)
    ) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        return request(path, options, true);
      }

      clearSession();
      if (!options.noRedirectOnAuthFail) {
        const currentPage = window.location.pathname.split('/').pop() || '';
        if (
          currentPage !== 'login.html' &&
          currentPage !== 'register.html' &&
          currentPage !== 'reset-password.html'
        ) {
          window.location.href = '/login.html?session=expired';
        }
      }
    }

    if (!response.ok || (payload && payload.success === false)) {
      const errObj = payload?.error || {};
      throw new ApiError(
        errObj.message || `Request failed (${response.status})`,
        response.status,
        errObj.code || 'HTTP_ERROR',
        Array.isArray(errObj.details) ? errObj.details : []
      );
    }

    return payload;
  }

  async function fetchAuthorizedBlob(url, _retried = false) {
    const targetUrl =
      url.startsWith('http://') || url.startsWith('https://')
        ? url
        : url.startsWith('/api/')
        ? url
        : `${getBaseUrl()}${url.startsWith('/') ? url : `/${url}`}`;

    const headers = {};
    const token = getAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
      response = await fetch(targetUrl, {
        method: 'GET',
        headers,
      });
    } catch {
      throw new ApiError('Unable to download file due to a network error.', 0, 'NETWORK_ERROR');
    }

    if (response.status === 401 && !_retried) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        return fetchAuthorizedBlob(url, true);
      }
    }

    if (!response.ok) {
      const contentType = response.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? await response.json().catch(() => null)
        : null;
      const errObj = payload?.error || {};
      throw new ApiError(
        errObj.message || `Download failed (${response.status})`,
        response.status,
        errObj.code || 'HTTP_ERROR',
        Array.isArray(errObj.details) ? errObj.details : []
      );
    }

    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    return {
      blob,
      blobUrl,
      contentType: response.headers.get('content-type') || blob.type || '',
    };
  }

  async function uploadFile(file, category = 'attachment', extraBody = {}) {
    const resolvedMime = resolveUploadMimeType(file);
    const ticketRes = await request('/uploads/presigned-url', {
      method: 'POST',
      body: {
        ...extraBody,
        fileName: file.name,
        fileType: resolvedMime,
        category,
        sizeBytes: file.size,
      },
    });

    const ticket = ticketRes.data;
    const uploadContentType = ticket?.headers?.['Content-Type'] || resolvedMime;
    let putResponse;
    try {
      putResponse = await fetch(ticket.uploadUrl, {
        method: ticket.method || 'PUT',
        headers: {
          'Content-Type': uploadContentType,
        },
        body: file,
      });
    } catch {
      throw new ApiError('File upload failed due to a network error.', 0, 'NETWORK_ERROR');
    }

    const putPayload = await putResponse.json().catch(() => null);
    if (!putResponse.ok || (putPayload && putPayload.success === false)) {
      const errObj = putPayload?.error || {};
      throw new ApiError(
        errObj.message || `Upload failed (${putResponse.status})`,
        putResponse.status,
        errObj.code || 'UPLOAD_FAILED',
        Array.isArray(errObj.details) ? errObj.details : []
      );
    }

    return {
      uploadId: ticket.uploadId,
      publicUrl: putPayload?.data?.publicUrl || ticket.publicUrl || ticket.fileUrl,
      fileName: file.name,
      fileType: putPayload?.data?.fileType || uploadContentType,
      sizeBytes: putPayload?.data?.sizeBytes || file.size,
    };
  }

  window.ApiClient = {
    TOKEN_KEYS,
    ApiError,
    getBaseUrl,
    getAccessToken,
    getRefreshToken,
    setTokens,
    clearSession,
    refreshAccessToken,
    request,
    get: (path, opts) => request(path, { ...opts, method: 'GET' }),
    post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
    patch: (path, body, opts) => request(path, { ...opts, method: 'PATCH', body }),
    delete: (path, opts) => request(path, { ...opts, method: 'DELETE' }),
    uploadFile,
    fetchAuthorizedBlob,
  };
})();
