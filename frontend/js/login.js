(function () {
  const form = document.getElementById('login-form');
  const forgotForm = document.getElementById('forgot-form');
  const otpForm = document.getElementById('login-otp-form');

  const headerLogin = document.getElementById('panel-header-login');
  const headerForgot = document.getElementById('panel-header-forgot');
  const headerOtp = document.getElementById('panel-header-otp');

  const emailInput = document.getElementById('universityEmail');
  const passInput = document.getElementById('password');
  const forgotEmailInput = document.getElementById('forgotEmail');
  const otpEmailSpan = document.getElementById('login-otp-email');
  const otpCodeInput = document.getElementById('loginOtpCode');

  const emailErrEl = document.getElementById('email-error');
  const passErrEl = document.getElementById('password-error');
  const errorBox = document.getElementById('login-error');
  const noticeBox = document.getElementById('login-notice');
  const devResetHint = document.getElementById('dev-reset-hint');
  const devOtpHint = document.getElementById('login-dev-otp-hint');

  const submitBtn = document.getElementById('login-submit-btn');
  const btnLabel = document.getElementById('login-btn-label');
  const forgotSubmitBtn = document.getElementById('forgot-submit-btn');
  const forgotBtnLabel = document.getElementById('forgot-btn-label');
  const otpSubmitBtn = document.getElementById('login-otp-submit-btn');
  const otpBtnLabel = document.getElementById('login-otp-btn-label');
  const resendOtpBtn = document.getElementById('login-resend-otp-btn');

  window.AuthService.redirectIfAuthenticated();

  let unconfirmedEmail = '';

  const params = new URLSearchParams(window.location.search);
  if (params.get('session') === 'expired' && errorBox) {
    errorBox.textContent = 'Your session has expired. Please sign in again.';
    errorBox.classList.remove('hidden');
  } else if (params.get('registered') === 'confirm' && noticeBox) {
    noticeBox.textContent =
      'Account created! Please check your @student.um.edu.sa inbox to verify your email before signing in.';
    noticeBox.classList.remove('hidden');
  } else if (params.get('reset') === 'success' && noticeBox) {
    noticeBox.textContent =
      'Your password has been reset successfully. You can now sign in with your new password.';
    noticeBox.classList.remove('hidden');
  }

  function clearMessages() {
    if (errorBox) {
      errorBox.textContent = '';
      errorBox.classList.add('hidden');
    }
    if (noticeBox) {
      noticeBox.textContent = '';
      noticeBox.classList.add('hidden');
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

  function switchView(view) {
    clearMessages();
    form?.classList.toggle('hidden', view !== 'login');
    headerLogin?.classList.toggle('hidden', view !== 'login');
    forgotForm?.classList.toggle('hidden', view !== 'forgot');
    headerForgot?.classList.toggle('hidden', view !== 'forgot');
    otpForm?.classList.toggle('hidden', view !== 'otp');
    headerOtp?.classList.toggle('hidden', view !== 'otp');
    if (devResetHint && view !== 'forgot') devResetHint.classList.add('hidden');
    if (devOtpHint && view !== 'otp') devOtpHint.classList.add('hidden');
  }

  function setSubmitting(loading) {
    if (submitBtn) submitBtn.disabled = loading;
    if (btnLabel) {
      btnLabel.textContent = loading ? 'Signing in…' : 'Sign In to Campus Network';
    }
  }

  emailInput?.addEventListener('input', clearMessages);
  passInput?.addEventListener('input', clearMessages);
  forgotEmailInput?.addEventListener('input', clearMessages);
  otpCodeInput?.addEventListener('input', clearMessages);

  document.getElementById('open-forgot-btn')?.addEventListener('click', () => {
    switchView('forgot');
    if (forgotEmailInput && emailInput?.value) {
      forgotEmailInput.value = emailInput.value.trim();
    }
    forgotEmailInput?.focus();
  });

  document.getElementById('back-to-login-from-forgot')?.addEventListener('click', () => {
    switchView('login');
    emailInput?.focus();
  });

  document.getElementById('back-to-login-from-otp')?.addEventListener('click', () => {
    switchView('login');
    emailInput?.focus();
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessages();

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
      window.location.href = '/index.html';
    } catch (err) {
      if (err?.code === 'EMAIL_NOT_CONFIRMED') {
        setSubmitting(false);
        unconfirmedEmail = emailInput.value.trim().toLowerCase();
        if (otpEmailSpan) otpEmailSpan.textContent = unconfirmedEmail;
        switchView('otp');
        try {
          const resendRes = await window.AuthService.resendOtp({
            universityEmail: unconfirmedEmail,
          });
          if (resendRes?.devOtpCode && devOtpHint) {
            devOtpHint.innerHTML = `<strong>Local Dev Mode OTP:</strong> <code class="font-mono font-bold px-1.5 py-0.5 rounded bg-surface-1 border border-blue-200">${window.Validators.escapeHtml(resendRes.devOtpCode)}</code>`;
            devOtpHint.classList.remove('hidden');
          }
          if (noticeBox) {
            noticeBox.textContent =
              'Your email is not verified yet. Enter the OTP code sent to your university email.';
            noticeBox.classList.remove('hidden');
          }
        } catch {
          if (errorBox) {
            errorBox.textContent = err.message;
            errorBox.classList.remove('hidden');
          }
        }
        otpCodeInput?.focus();
        return;
      }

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

  forgotForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessages();

    const email = (forgotEmailInput?.value || '').trim().toLowerCase();
    const emailErr = window.Validators.validateUniversityEmail(email);
    if (emailErr) {
      if (errorBox) {
        errorBox.textContent = emailErr;
        errorBox.classList.remove('hidden');
      }
      forgotEmailInput?.focus();
      return;
    }

    if (forgotSubmitBtn) forgotSubmitBtn.disabled = true;
    if (forgotBtnLabel) forgotBtnLabel.textContent = 'Sending Reset Link…';
    try {
      const res = await window.AuthService.forgotPassword({
        universityEmail: email,
      });
      if (noticeBox) {
        noticeBox.textContent =
          'If an account exists for that email, a password reset link has been sent to your inbox.';
        noticeBox.classList.remove('hidden');
      }
      if (res?.devResetUrl && devResetHint) {
        devResetHint.innerHTML = `<strong>Local Dev Mode Reset Link:</strong> <a href="${window.Validators.escapeHtml(res.devResetUrl)}" class="font-semibold underline break-all">Open Reset Password Page</a>`;
        devResetHint.classList.remove('hidden');
      }
    } catch (err) {
      if (errorBox) {
        errorBox.textContent = err?.message || 'Unable to send password reset email.';
        errorBox.classList.remove('hidden');
      }
    } finally {
      if (forgotSubmitBtn) forgotSubmitBtn.disabled = false;
      if (forgotBtnLabel) forgotBtnLabel.textContent = 'Send Password Reset Link';
    }
  });

  resendOtpBtn?.addEventListener('click', async () => {
    if (!unconfirmedEmail) return;
    clearMessages();
    resendOtpBtn.disabled = true;
    try {
      const res = await window.AuthService.resendOtp({
        universityEmail: unconfirmedEmail,
      });
      if (res?.devOtpCode && devOtpHint) {
        devOtpHint.innerHTML = `<strong>Local Dev Mode OTP:</strong> <code class="font-mono font-bold px-1.5 py-0.5 rounded bg-surface-1 border border-blue-200">${window.Validators.escapeHtml(res.devOtpCode)}</code>`;
        devOtpHint.classList.remove('hidden');
      }
      if (noticeBox) {
        noticeBox.textContent = 'A fresh OTP code has been sent to your email.';
        noticeBox.classList.remove('hidden');
      }
    } catch (err) {
      if (errorBox) {
        errorBox.textContent = err?.message || 'Failed to resend OTP code.';
        errorBox.classList.remove('hidden');
      }
    } finally {
      resendOtpBtn.disabled = false;
    }
  });

  otpForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessages();

    const code = (otpCodeInput?.value || '').trim();
    if (!code || code.length < 4) {
      if (errorBox) {
        errorBox.textContent = 'Please enter the verification code sent to your email.';
        errorBox.classList.remove('hidden');
      }
      return;
    }

    if (otpSubmitBtn) otpSubmitBtn.disabled = true;
    if (otpBtnLabel) otpBtnLabel.textContent = 'Verifying…';
    try {
      await window.AuthService.verifyOtp({
        universityEmail: unconfirmedEmail,
        token: code,
      });
      window.location.href = '/index.html';
    } catch (err) {
      if (errorBox) {
        errorBox.textContent = err?.message || 'Invalid or expired verification code.';
        errorBox.classList.remove('hidden');
      }
      if (otpSubmitBtn) otpSubmitBtn.disabled = false;
      if (otpBtnLabel) otpBtnLabel.textContent = 'Verify Email & Sign In';
    }
  });
})();
