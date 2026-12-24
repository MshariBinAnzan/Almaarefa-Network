(function () {
  const form = document.getElementById('reset-password-form');
  const newPassInput = document.getElementById('newPassword');
  const confirmPassInput = document.getElementById('confirmPassword');
  const submitBtn = document.getElementById('reset-submit-btn');
  const btnLabel = document.getElementById('reset-btn-label');
  const errBox = document.getElementById('reset-error');
  const successBox = document.getElementById('reset-success');
  const successText = document.getElementById('reset-success-text');
  const t = (k, p) => (window.I18n ? window.I18n.t(k, p) : k);

  let lastErrKey = null;

  function showError(msg, key = null) {
    lastErrKey = key;
    if (!errBox) return;
    errBox.textContent = msg;
    errBox.classList.remove('hidden');
    successBox?.classList.add('hidden');
  }

  function showSuccess(msg) {
    lastErrKey = null;
    if (!successBox || !successText) return;
    successText.textContent = msg;
    successBox.classList.remove('hidden');
    errBox?.classList.add('hidden');
  }

  function parseRecoveryParams() {
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);
    const queryParams = new URLSearchParams(window.location.search);

    return {
      accessToken: hashParams.get('access_token') || queryParams.get('access_token') || null,
      refreshToken: hashParams.get('refresh_token') || queryParams.get('refresh_token') || null,
      tokenHash: queryParams.get('token_hash') || hashParams.get('token_hash') || null,
      token: queryParams.get('token') || null,
      errorDesc: hashParams.get('error_description') || queryParams.get('error_description') || null,
    };
  }

  const recovery = parseRecoveryParams();
  if (recovery.errorDesc) {
    showError(recovery.errorDesc);
  } else if (!recovery.accessToken && !recovery.tokenHash && !recovery.token) {
    showError(t('auth.invalidResetLink'), 'auth.invalidResetLink');
    if (submitBtn) submitBtn.disabled = true;
  }

  window.addEventListener('almaarefa:lang-change', () => {
    if (lastErrKey && errBox && !errBox.classList.contains('hidden')) {
      errBox.textContent = t(lastErrKey);
    }
  });

  form?.addEventListener('input', () => {
    lastErrKey = null;
    errBox?.classList.add('hidden');
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    lastErrKey = null;
    errBox?.classList.add('hidden');

    const newPassword = newPassInput?.value || '';
    const confirmPassword = confirmPassInput?.value || '';

    const passErr = window.Validators.validatePassword(newPassword);
    if (passErr) {
      showError(passErr);
      newPassInput?.focus();
      return;
    }

    if (newPassword !== confirmPassword) {
      showError(t('auth.passwordsDoNotMatch'), 'auth.passwordsDoNotMatch');
      confirmPassInput?.focus();
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (btnLabel) btnLabel.textContent = t('auth.updatingPasswordBtn');

    try {
      await window.AuthService.resetPassword({
        newPassword,
        accessToken: recovery.accessToken,
        refreshToken: recovery.refreshToken,
        tokenHash: recovery.tokenHash,
        token: recovery.token,
      });
      form.classList.add('hidden');
      showSuccess(t('auth.passwordUpdatedRedirect'));
      setTimeout(() => {
        window.location.href = '/login.html?reset=success';
      }, 1500);
    } catch (err) {
      showError(err?.message || t('auth.unableResetPassword'));
      if (submitBtn) submitBtn.disabled = false;
      if (btnLabel) btnLabel.textContent = t('auth.updatePasswordBtn');
    }
  });
})();
