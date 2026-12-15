(function () {
  const form = document.getElementById('reset-password-form');
  const newPassInput = document.getElementById('newPassword');
  const confirmPassInput = document.getElementById('confirmPassword');
  const submitBtn = document.getElementById('reset-submit-btn');
  const btnLabel = document.getElementById('reset-btn-label');
  const errBox = document.getElementById('reset-error');
  const successBox = document.getElementById('reset-success');
  const successText = document.getElementById('reset-success-text');

  function showError(msg) {
    if (!errBox) return;
    errBox.textContent = msg;
    errBox.classList.remove('hidden');
    successBox?.classList.add('hidden');
  }

  function showSuccess(msg) {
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
    showError('Invalid or missing password reset link. Please request a new reset email from the Sign In page.');
    if (submitBtn) submitBtn.disabled = true;
  }

  form?.addEventListener('input', () => {
    errBox?.classList.add('hidden');
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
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
      showError('Passwords do not match.');
      confirmPassInput?.focus();
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (btnLabel) btnLabel.textContent = 'Updating Password…';

    try {
      await window.AuthService.resetPassword({
        newPassword,
        accessToken: recovery.accessToken,
        refreshToken: recovery.refreshToken,
        tokenHash: recovery.tokenHash,
        token: recovery.token,
      });
      form.classList.add('hidden');
      showSuccess('Your password has been updated! Redirecting you to Sign In…');
      setTimeout(() => {
        window.location.href = '/login.html?reset=success';
      }, 1500);
    } catch (err) {
      showError(err?.message || 'Unable to reset password. The reset link may have expired.');
      if (submitBtn) submitBtn.disabled = false;
      if (btnLabel) btnLabel.textContent = 'Update Password';
    }
  });
})();
