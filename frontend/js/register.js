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

  const t = (k, p) => (window.I18n ? window.I18n.t(k, p) : k);

  let pendingEmail = '';
  let resendTimer = null;
  let cachedDepartments = [];
  let lastDevCode = null;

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
      btnLabel.textContent = loading
        ? t('auth.sendingVerificationCode')
        : t('auth.sendVerificationCode');
    }
  }

  function setVerifyingOtp(loading) {
    if (verifyOtpBtn) verifyOtpBtn.disabled = loading;
    if (verifyOtpLabel) {
      verifyOtpLabel.textContent = loading
        ? t('auth.verifyingCode')
        : t('auth.verifyAndAccessCampus');
    }
  }

  function startResendCooldown(seconds = 30) {
    if (!resendOtpBtn) return;
    if (resendTimer) clearInterval(resendTimer);
    let left = seconds;
    resendOtpBtn.disabled = true;
    resendOtpBtn.textContent = t('auth.resendCodeCooldown', { seconds: left });
    resendTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(resendTimer);
        resendTimer = null;
        resendOtpBtn.disabled = false;
        resendOtpBtn.textContent = t('auth.resendCode');
      } else {
        resendOtpBtn.textContent = t('auth.resendCodeCooldown', { seconds: left });
      }
    }, 1000);
  }

  function updateDevOtpHint(devCode) {
    lastDevCode = devCode || null;
    if (!devOtpHint) return;
    if (devCode) {
      devOtpHint.innerHTML = `<strong>${t('auth.localDevOtpLabel')}</strong> ${t('auth.localDevUseOtpPrefix')} <code class="font-mono font-bold px-1.5 py-0.5 rounded bg-surface-1 border border-blue-200">${window.Validators.escapeHtml(devCode)}</code> ${t('auth.localDevUseOtpSuffix')}`;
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
    showSuccess(t('auth.otpSentSuccess'));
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

  function renderDepartmentSelect() {
    if (!deptSelect || !cachedDepartments.length) return;
    const prevValue = deptSelect.value || '';
    const placeholderOpt = `<option value="" disabled ${prevValue ? '' : 'selected'}>${window.Validators.escapeHtml(t('auth.selectMajorPlaceholder'))}</option>`;
    if (window.UserAvatar && typeof window.UserAvatar.renderMajorOptions === 'function') {
      deptSelect.innerHTML =
        placeholderOpt +
        window.UserAvatar.renderMajorOptions(cachedDepartments, prevValue);
    } else {
      deptSelect.innerHTML =
        placeholderOpt +
        cachedDepartments
          .map((d) => {
            const name = window.I18n ? window.I18n.translateDepartment(d) : d.name;
            return `<option value="${window.Validators.escapeHtml(d.departmentId)}" ${String(prevValue) === String(d.departmentId) ? 'selected' : ''}>${window.Validators.escapeHtml(name)}</option>`;
          })
          .join('');
    }
    deptSelect.disabled = false;
  }

  async function loadDepartments() {
    if (!deptSelect) return;
    deptSelect.disabled = true;
    deptSelect.innerHTML = `<option value="">${window.Validators.escapeHtml(t('auth.loadingDepartments'))}</option>`;
    retryDeptsBtn?.classList.add('hidden');

    try {
      const departments = await window.DataService.getDepartments();
      if (!departments.length) {
        deptSelect.innerHTML = `<option value="">${window.Validators.escapeHtml(t('auth.noDepartmentsAvailable'))}</option>`;
        return;
      }
      cachedDepartments = departments;
      renderDepartmentSelect();
    } catch (err) {
      deptSelect.innerHTML = `<option value="">${window.Validators.escapeHtml(t('auth.failedLoadDepartments'))}</option>`;
      retryDeptsBtn?.classList.remove('hidden');
      showError(err?.message || t('auth.unableLoadDepartments'));
    }
  }

  window.addEventListener('almaarefa:lang-change', () => {
    renderDepartmentSelect();
    if (lastDevCode) updateDevOtpHint(lastDevCode);
  });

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
      showSuccess(t('auth.newOtpSentSuccess'));
      startResendCooldown(30);
    } catch (err) {
      resendOtpBtn.disabled = false;
      showError(err?.message || t('auth.unableResendCode'));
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
      (!fullName || fullName.length < 2 ? t('auth.fullNameMinErr') : null) ||
      window.Validators.validateStudentId(studentId) ||
      (!departmentId ? t('auth.selectDepartmentErr') : null) ||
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

      showSuccess(t('auth.accountVerifiedRedirect'));
      window.location.href = '/index.html';
    } catch (apiErr) {
      const firstDetail = Array.isArray(apiErr?.details) && apiErr.details[0]?.issue;
      showError(firstDetail || apiErr?.message || t('auth.registrationFailed'));
      setSubmitting(false);
    }
  });

  otpForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessages();

    const token = (otpInput?.value || '').trim();
    if (!token || token.length < 4) {
      showError(t('auth.enterOtpError'));
      otpInput?.focus();
      return;
    }

    setVerifyingOtp(true);
    try {
      await window.AuthService.verifyOtp({
        universityEmail: pendingEmail,
        token,
      });
      showSuccess(t('auth.emailVerifiedEntering'));
      window.location.href = '/index.html';
    } catch (err) {
      showError(err?.message || t('auth.invalidOtpError'));
      setVerifyingOtp(false);
    }
  });

  loadDepartments();
})();
