(function () {
  function toggleInputVisibility(btn) {
    const targetId = btn.getAttribute('data-password-toggle');
    const input = targetId
      ? document.getElementById(targetId)
      : btn.parentElement?.querySelector('input');
    if (!input) return;

    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    btn.setAttribute('aria-pressed', showing ? 'false' : 'true');
    btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    btn.title = showing ? 'Show password' : 'Hide password';

    btn.innerHTML = `<i data-lucide="${showing ? 'eye' : 'eye-off'}" class="w-4 h-4"></i>`;
    if (window.lucide) {
      window.lucide.createIcons({ nodes: [btn] });
    }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-password-toggle]');
    if (!btn) return;
    e.preventDefault();
    toggleInputVisibility(btn);
  });
})();
