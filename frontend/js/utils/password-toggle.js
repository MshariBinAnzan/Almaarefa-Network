(function () {
  function getLabel(showing) {
    if (window.I18n?.t) {
      return window.I18n.t(showing ? 'common.showPassword' : 'common.hidePassword');
    }
    return showing ? 'Show password' : 'Hide password';
  }

  function toggleInputVisibility(btn) {
    const targetId = btn.getAttribute('data-password-toggle');
    const input = targetId
      ? document.getElementById(targetId)
      : btn.parentElement?.querySelector('input');
    if (!input) return;

    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    const label = getLabel(showing);
    btn.setAttribute('aria-pressed', showing ? 'false' : 'true');
    btn.setAttribute('aria-label', label);
    btn.title = label;

    btn.innerHTML = `<i data-lucide="${showing ? 'eye' : 'eye-off'}" class="w-4 h-4"></i>`;
    if (window.lucide) {
      window.lucide.createIcons({ nodes: [btn] });
    }
  }

  window.addEventListener('almaarefa:lang-change', () => {
    document.querySelectorAll('[data-password-toggle]').forEach((btn) => {
      const targetId = btn.getAttribute('data-password-toggle');
      const input = targetId
        ? document.getElementById(targetId)
        : btn.parentElement?.querySelector('input');
      const isHidden = !input || input.type === 'password';
      const label = getLabel(isHidden);
      btn.setAttribute('aria-label', label);
      btn.title = label;
    });
  });

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-password-toggle]');
    if (!btn) return;
    e.preventDefault();
    toggleInputVisibility(btn);
  });
})();
