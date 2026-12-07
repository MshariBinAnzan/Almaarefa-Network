(function () {
  const form = document.getElementById('register-form');
  const deptSelect = document.getElementById('departmentId');
  const retryDeptsBtn = document.getElementById('retry-depts-btn');
  const errBox = document.getElementById('reg-error');
  const successBox = document.getElementById('reg-success');
  const submitBtn = document.getElementById('register-submit-btn');
  const btnLabel = document.getElementById('register-btn-label');

  window.AuthService.redirectIfAuthenticated();

  function showError(msg) {
    if (!errBox) return;
    errBox.textContent = msg;
    errBox.classList.remove('hidden');
    successBox?.classList.add('hidden');
  }

  function clearMessages() {
    errBox?.classList.add('hidden');
    successBox?.classList.add('hidden');
  }

  function setSubmitting(loading) {
    if (submitBtn) submitBtn.disabled = loading;
    if (btnLabel) {
      btnLabel.textContent = loading ? 'Creating Account…' : 'Register Student Account';
    }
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

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessages();

    const fullName = document.getElementById('fullName').value.trim();
    const studentId = document.getElementById('studentId').value.trim();
    const departmentId = deptSelect?.value || '';
    const universityEmail = document.getElementById('universityEmail').value.trim();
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

      if (result.requiresEmailConfirmation) {
        window.location.href = 'login.html?registered=confirm';
        return;
      }

      if (successBox) {
        successBox.textContent = 'Account created! Redirecting to campus dashboard…';
        successBox.classList.remove('hidden');
      }
      window.location.href = 'index.html';
    } catch (apiErr) {
      const firstDetail = Array.isArray(apiErr?.details) && apiErr.details[0]?.issue;
      showError(firstDetail || apiErr?.message || 'Registration failed. Please try again.');
      setSubmitting(false);
    }
  });

  loadDepartments();
})();
