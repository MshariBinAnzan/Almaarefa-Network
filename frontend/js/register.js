(function () {
  const form = document.getElementById('register-form');
  const otpForm = document.getElementById('otp-form');
  const registerHeader = document.getElementById('register-header');
  const otpHeader = document.getElementById('otp-header');
  const otpTargetEmail = document.getElementById('otp-target-email');
  const otpInput = document.getElementById('otpCode');
  const devOtpHint = document.getElementById('dev-otp-hint');
  const verifyOtpBtn = document.getElementById('verify-otp-btn');
  const verifyOtpLabel = document.getElementById('verify-otp-label');
  const resendOtpBtn = document.getElementById('resend-otp-btn');
  const changeEmailBtn = document.getElementById('change-email-btn');

  const deptSelect = document.getElementById('departmentId');
  const retryDeptsBtn = document.getElementById('retry-depts-btn');
  const errBox = document.getElementById('reg-error');
  const successBox = document.getElementById('reg-success');
  const submitBtn = document.getElementById('register-submit-btn');
  const btnLabel = document.getElementById('register-btn-label');

  window.AuthService.redirectIfAuthenticated();

  let pendingEmail = '';
  let resendTimer = null;

  function showError(msg) {
    if (!errBox) return;
    errBox.textContent = msg;
    errBox.classList.remove('hidden');
    successBox?.classList.add('hidden');
  }

  function showSuccess(msg) {
    if (!successBox) return;
    successBox.textContent = msg;
    successBox.classList.remove('hidden');
    errBox?.classList.add('hidden');
  }

  function clearMessages() {
    errBox?.classList.add('hidden');
    successBox?.classList.add('hidden');
  }

  function setSubmitting(loading) {
    if (submitBtn) submitBtn.disabled = loading;
    if (btnLabel) {
      btnLabel.textContent = loading ? 'Sending Verification Code…' : 'Send Verification Code';
    }
  }

  function setVerifyingOtp(loading) {
    if (verifyOtpBtn) verifyOtpBtn.disabled = loading;
    if (verifyOtpLabel) {
      verifyOtpLabel.textContent = loading ? 'Verifying Code…' : 'Verify & Access Campus';
    }
  }

  function startResendCooldown(seconds = 30) {
    if (!resendOtpBtn) return;
    if (resendTimer) clearInterval(resendTimer);
    let left = seconds;
    resendOtpBtn.disabled = true;
    resendOtpBtn.textContent = `Resend code (${left}s)`;
    resendTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(resendTimer);
        resendTimer = null;
        resendOtpBtn.disabled = false;
        resendOtpBtn.textContent = 'Resend code';
      } else {
        resendOtpBtn.textContent = `Resend code (${left}s)`;
      }
    }, 1000);
  }

  function updateDevOtpHint(devCode) {
    if (!devOtpHint) return;
    if (devCode) {
      devOtpHint.innerHTML = `<strong>Local Dev Mode OTP:</strong> Use code <code class="font-mono font-bold px-1.5 py-0.5 rounded bg-surface-1 border border-blue-200">${window.Validators.escapeHtml(devCode)}</code> to verify.`;
      devOtpHint.classList.remove('hidden');
    } else {
      devOtpHint.classList.add('hidden');
      devOtpHint.textContent = '';
    }
  }

  function showOtpStep(email, devCode) {
    pendingEmail = email;
    if (otpTargetEmail) otpTargetEmail.textContent = email;
    form?.classList.add('hidden');
    registerHeader?.classList.add('hidden');
    otpHeader?.classList.remove('hidden');
    otpForm?.classList.remove('hidden');
    updateDevOtpHint(devCode);
    showSuccess('A verification OTP has been sent to your @student.um.edu.sa email.');
    startResendCooldown(30);
    if (window.lucide) window.lucide.createIcons();
    otpInput?.focus();
  }

  function showRegisterStep() {
    otpForm?.classList.add('hidden');
    otpHeader?.classList.add('hidden');
    form?.classList.remove('hidden');
    registerHeader?.classList.remove('hidden');
    if (resendTimer) {
      clearInterval(resendTimer);
      resendTimer = null;
    }
    clearMessages();
    setSubmitting(false);
  }

  async function loadDepartments() {
    if (!deptSelect) return;
    deptSelect.disabled = true;
    deptSelect.innerHTML = '<option value="">Loading departments…</option>';
    retryDeptsBtn?.classList.add('hidden');

    try {
      const departments = await window.DataService.getDepartments();
      if (!departments.length) {
        deptSelect.innerHTML = '<option value="">No departments available</option>';
        return;
      }
      deptSelect.innerHTML = departments
        .map(
          (d) =>
            `<option value="${window.Validators.escapeHtml(d.departmentId)}">${window.Validators.escapeHtml(d.name)} (${window.Validators.escapeHtml(d.code)})</option>`
        )
        .join('');
      deptSelect.disabled = false;
    } catch (err) {
      deptSelect.innerHTML = '<option value="">Failed to load departments</option>';
      retryDeptsBtn?.classList.remove('hidden');
      showError(err?.message || 'Unable to load academic departments from server.');
    }
  }

  retryDeptsBtn?.addEventListener('click', () => {
    clearMessages();
    loadDepartments();
  });

  form?.addEventListener('input', clearMessages);
  otpForm?.addEventListener('input', clearMessages);

  changeEmailBtn?.addEventListener('click', showRegisterStep);

  resendOtpBtn?.addEventListener('click', async () => {
    if (!pendingEmail || resendOtpBtn.disabled) return;
    clearMessages();
    resendOtpBtn.disabled = true;
    try {
      const res = await window.AuthService.resendOtp({ universityEmail: pendingEmail });
      updateDevOtpHint(res?.devOtpCode);
      showSuccess('A new verification OTP has been sent to your university email.');
      startResendCooldown(30);
    } catch (err) {
      resendOtpBtn.disabled = false;
      showError(err?.message || 'Unable to resend verification code.');
    }
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessages();

    const fullName = document.getElementById('fullName').value.trim();
    const studentId = document.getElementById('studentId').value.trim();
    const departmentId = deptSelect?.value || '';
    const universityEmail = document.getElementById('universityEmail').value.trim().toLowerCase();
    const password = document.getElementById('password').value;

    const err =
      (!fullName || fullName.length < 2 ? 'Full name must be at least 2 characters.' : null) ||
      window.Validators.validateStudentId(studentId) ||
      (!departmentId ? 'Please select your academic department.' : null) ||
      window.Validators.validateUniversityEmail(universityEmail) ||
      window.Validators.validatePassword(password);

    if (err) {
      showError(err);
      return;
    }

    setSubmitting(true);
    try {
      const result = await window.AuthService.register({
        fullName,
        studentId,
        departmentId,
        universityEmail,
        password,
      });

      if (result.requiresOtpVerification) {
        setSubmitting(false);
        showOtpStep(universityEmail, result.devOtpCode);
        return;
      }

      showSuccess('Account verified! Redirecting to campus dashboard…');
      window.location.href = '/index.html';
    } catch (apiErr) {
      const firstDetail = Array.isArray(apiErr?.details) && apiErr.details[0]?.issue;
      showError(firstDetail || apiErr?.message || 'Registration failed. Please try again.');
      setSubmitting(false);
    }
  });

  otpForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessages();

    const token = (otpInput?.value || '').trim();
    if (!token || token.length < 4) {
      showError('Please enter the verification code sent to your email.');
      otpInput?.focus();
      return;
    }

    setVerifyingOtp(true);
    try {
      await window.AuthService.verifyOtp({
        universityEmail: pendingEmail,
        token,
      });
      showSuccess('Email verified! Entering Almaarefa Network…');
      window.location.href = '/index.html';
    } catch (err) {
      showError(err?.message || 'Invalid or expired verification code.');
      setVerifyingOtp(false);
    }
  });

  loadDepartments();
})();
