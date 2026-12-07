(function () {
  const form = document.getElementById('login-form');
  const emailInput = document.getElementById('universityEmail');
  const passInput = document.getElementById('password');
  const emailErrEl = document.getElementById('email-error');
  const passErrEl = document.getElementById('password-error');
  const errorBox = document.getElementById('login-error');
  const noticeBox = document.getElementById('login-notice');
  const submitBtn = document.getElementById('login-submit-btn');
  const btnLabel = document.getElementById('login-btn-label');

  window.AuthService.redirectIfAuthenticated();

  const params = new URLSearchParams(window.location.search);
  if (params.get('session') === 'expired' && errorBox) {
    errorBox.textContent = 'Your session has expired. Please sign in again.';
    errorBox.classList.remove('hidden');
  } else if (params.get('registered') === 'confirm' && noticeBox) {
    noticeBox.textContent =
      'Account created! Please check your @student.um.edu.sa inbox to confirm your email before signing in.';
    noticeBox.classList.remove('hidden');
  }

  function clearErrors() {
    if (errorBox) {
      errorBox.textContent = '';
      errorBox.classList.add('hidden');
    }
    if (emailErrEl) {
      emailErrEl.innerHTML = 'Must end with <strong>@student.um.edu.sa</strong>';
      emailErrEl.className = 'mt-1 text-[11px] text-slate-500';
    }
    if (passErrEl) {
      passErrEl.textContent = '';
      passErrEl.classList.add('hidden');
    }
  }

  function setSubmitting(loading) {
    if (submitBtn) submitBtn.disabled = loading;
    if (btnLabel) {
      btnLabel.textContent = loading ? 'Signing in…' : 'Sign In to Campus Network';
    }
  }

  emailInput?.addEventListener('input', clearErrors);
  passInput?.addEventListener('input', clearErrors);

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();

    const emailErr = window.Validators.validateUniversityEmail(emailInput.value);
    if (emailErr) {
      emailErrEl.textContent = emailErr;
      emailErrEl.className = 'mt-1.5 text-xs text-red-700 font-medium';
      emailInput.focus();
      return;
    }

    if (!passInput.value) {
      passErrEl.textContent = 'Password is required.';
      passErrEl.classList.remove('hidden');
      passInput.focus();
      return;
    }

    setSubmitting(true);
    try {
      await window.AuthService.login({
        universityEmail: emailInput.value.trim(),
        password: passInput.value,
      });
      window.location.href = 'index.html';
    } catch (err) {
      const details = Array.isArray(err?.details) ? err.details : [];
      const emailDetail = details.find((d) => d.field === 'universityEmail');
      const passDetail = details.find((d) => d.field === 'password');

      if (emailDetail && emailErrEl) {
        emailErrEl.textContent = emailDetail.issue;
        emailErrEl.className = 'mt-1.5 text-xs text-red-700 font-medium';
      }
      if (passDetail && passErrEl) {
        passErrEl.textContent = passDetail.issue;
        passErrEl.classList.remove('hidden');
      }

      if (errorBox) {
        errorBox.textContent =
          err?.message || 'Unable to sign in. Please verify your credentials.';
        errorBox.classList.remove('hidden');
      }
      setSubmitting(false);
    }
  });
})();
