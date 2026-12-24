(function () {
  const { escapeHtml, formatShortDate } = window.Validators;

  const state = {
    open: false,
    activeTab: 'list', // list | prefs
    loading: false,
    items: [],
    unreadCount: 0,
    prefs: null,
    prefsLoading: false,
    prefsSaving: false,
    error: null,
    onNavigate: null,
  };

  let pollTimer = null;

  function getContainer() {
    return document.getElementById('notifications-bell-anchor');
  }

  async function refresh() {
    if (!window.DataService || !window.AuthService?.getCurrentUser?.()) return;
    try {
      const [allRes, unreadRes] = await Promise.all([
        window.DataService.getNotifications({ page: 1, limit: 25 }),
        window.DataService.getNotifications({ page: 1, limit: 1, unreadOnly: true }),
      ]);
      state.items = allRes.items || [];
      state.unreadCount = Number(unreadRes.meta?.totalCount ?? state.items.filter((n) => !n.isRead).length);
      state.error = null;
    } catch (err) {
      state.error = err?.message || 'Unable to load notifications.';
    }
    render();
  }

  async function loadPreferences() {
    state.prefsLoading = true;
    render();
    try {
      state.prefs = await window.DataService.getNotificationPreferences();
    } catch (err) {
      state.error = err?.message || 'Unable to load preferences.';
    } finally {
      state.prefsLoading = false;
      render();
    }
  }

  function render() {
    const anchor = getContainer();
    if (!anchor) return;

    const badgeText = state.unreadCount > 99 ? '99+' : String(state.unreadCount);

    anchor.innerHTML = `
      <div class="relative">
        <button
          type="button"
          id="notifications-bell-btn"
          aria-label="Notifications"
          aria-expanded="${state.open ? 'true' : 'false'}"
          title="Notifications & Preferences"
          class="relative p-2.5 rounded-xl border border-line bg-surface-1 hover:bg-surface-2 text-slate-600 hover:text-brand-700 transition-colors cursor-pointer"
        >
          <i data-lucide="bell" class="w-4 h-4"></i>
          ${
            state.unreadCount > 0
              ? `<span class="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-truewhite text-[10px] font-bold flex items-center justify-center ring-2 ring-surface-1">${escapeHtml(badgeText)}</span>`
              : ''
          }
        </button>

        ${
          state.open
            ? `<div
                id="notifications-dropdown"
                role="dialog"
                aria-label="Notifications Center"
                class="fixed sm:absolute end-3 sm:end-0 top-16 sm:top-full sm:mt-2 w-[calc(100vw-24px)] sm:w-96 bg-surface-1 border border-line rounded-2xl shadow-xl z-50 overflow-hidden"
              >
                <div class="px-4 py-3 border-b border-line flex items-center justify-between gap-2 bg-surface-2/60">
                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-notif-tab="list"
                      class="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        state.activeTab === 'list'
                          ? 'bg-brand-700 text-inverse'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
                      }"
                    >
                      Notifications${state.unreadCount > 0 ? ` (${state.unreadCount})` : ''}
                    </button>
                    <button
                      type="button"
                      data-notif-tab="prefs"
                      class="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        state.activeTab === 'prefs'
                          ? 'bg-brand-700 text-inverse'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
                      }"
                    >
                      Preferences
                    </button>
                  </div>
                  ${
                    state.activeTab === 'list' && state.unreadCount > 0
                      ? `<button type="button" id="notifications-mark-all-btn" class="text-[11px] font-semibold text-brand-700 hover:underline cursor-pointer">Mark all read</button>`
                      : ''
                  }
                </div>

                ${
                  state.error
                    ? `<div class="px-4 py-2 text-xs text-red-700 bg-red-50 border-b border-red-200">${escapeHtml(state.error)}</div>`
                    : ''
                }

                ${
                  state.activeTab === 'prefs'
                    ? renderPrefsBody()
                    : renderListBody()
                }
              </div>`
            : ''
        }
      </div>
    `;

    if (window.lucide) {
      window.lucide.createIcons({ nodes: [anchor] });
    }
    if (window.I18n?.translateSubtree) {
      window.I18n.translateSubtree(anchor);
    }
  }

  function renderListBody() {
    if (state.loading && state.items.length === 0) {
      return `<div class="p-6 text-center text-xs text-slate-500">Loading notifications…</div>`;
    }
    if (!state.items.length) {
      return `
        <div class="p-8 text-center space-y-1.5">
          <i data-lucide="bell-off" class="w-7 h-7 text-slate-400 mx-auto"></i>
          <p class="text-xs font-semibold text-slate-900">No notifications yet</p>
          <p class="text-[11px] text-slate-500">Replies, club updates, events, and moderation notices appear here.</p>
        </div>
      `;
    }
    return `
      <ul class="max-h-80 overflow-y-auto divide-y divide-line">
        ${state.items
          .map(
            (n) => `
          <li>
            <button
              type="button"
              data-open-notification="${escapeHtml(n.notificationId)}"
              class="w-full text-start p-3.5 hover:bg-surface-2/70 transition-colors flex items-start gap-2.5 cursor-pointer ${
                n.isRead ? 'opacity-80' : 'bg-brand-50/40'
              }"
            >
              <span class="mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                n.isRead ? 'bg-slate-300' : 'bg-brand-600'
              }"></span>
              <div class="min-w-0 flex-1 space-y-0.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-bold text-slate-900 truncate">${escapeHtml(n.title)}</span>
                  <span class="text-[10px] text-slate-500 shrink-0">${formatShortDate(n.createdAt)}</span>
                </div>
                <p class="text-xs text-slate-600 leading-snug line-clamp-2">${escapeHtml(n.message)}</p>
              </div>
            </button>
          </li>
        `
          )
          .join('')}
      </ul>
    `;
  }

  function renderPrefsBody() {
    if (state.prefsLoading || !state.prefs) {
      return `<div class="p-6 text-center text-xs text-slate-500">Loading notification preferences…</div>`;
    }
    const items = [
      { key: 'threadReplies', label: 'Comment & thread replies', desc: 'Notify when peers reply to your posts or comments' },
      { key: 'clubEvents', label: 'Club events & activities', desc: 'Notify when your clubs schedule a new event' },
      { key: 'campusAnnouncements', label: 'Campus announcements', desc: 'Official Almaarefa University updates' },
      { key: 'emailNotifications', label: 'Email notifications', desc: 'Receive summary alerts at your university email' },
      { key: 'pushNotifications', label: 'In-app push alerts', desc: 'Real-time alert badges while browsing' },
    ];
    return `
      <div class="p-4 space-y-3 max-h-80 overflow-y-auto">
        ${items
          .map(
            (it) => `
          <label class="flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div class="text-xs font-semibold text-slate-900">${escapeHtml(it.label)}</div>
              <div class="text-[11px] text-slate-500">${escapeHtml(it.desc)}</div>
            </div>
            <input
              type="checkbox"
              data-notif-pref-key="${escapeHtml(it.key)}"
              ${state.prefs[it.key] ? 'checked' : ''}
              ${state.prefsSaving ? 'disabled' : ''}
              class="mt-0.5 rounded border-line text-brand-700 focus:ring-brand-500 cursor-pointer"
            />
          </label>
        `
          )
          .join('')}
      </div>
    `;
  }

  document.addEventListener('click', async (e) => {
    const anchor = getContainer();
    if (!anchor) return;

    if (e.target.closest('#notifications-bell-btn')) {
      state.open = !state.open;
      if (state.open) {
        state.loading = true;
        render();
        await refresh();
        state.loading = false;
        render();
      } else {
        render();
      }
      return;
    }

    const tabBtn = e.target.closest('[data-notif-tab]');
    if (tabBtn && anchor.contains(tabBtn)) {
      state.activeTab = tabBtn.getAttribute('data-notif-tab') || 'list';
      if (state.activeTab === 'prefs' && !state.prefs) {
        await loadPreferences();
      } else {
        render();
      }
      return;
    }

    if (e.target.closest('#notifications-mark-all-btn')) {
      try {
        await window.DataService.markAllNotificationsRead();
        state.items = state.items.map((n) => ({ ...n, isRead: true }));
        state.unreadCount = 0;
        render();
      } catch (err) {
        state.error = err?.message || 'Unable to mark notifications read.';
        render();
      }
      return;
    }

    const itemBtn = e.target.closest('[data-open-notification]');
    if (itemBtn && anchor.contains(itemBtn)) {
      const id = itemBtn.getAttribute('data-open-notification');
      const notif = state.items.find((n) => n.notificationId === id);
      if (notif && !notif.isRead) {
        try {
          await window.DataService.markNotificationRead(id);
          notif.isRead = true;
          state.unreadCount = Math.max(0, state.unreadCount - 1);
        } catch {
          // Non-fatal
        }
      }
      state.open = false;
      render();
      if (notif && typeof state.onNavigate === 'function') {
        state.onNavigate(notif);
      }
      return;
    }

    if (state.open && !anchor.contains(e.target)) {
      state.open = false;
      render();
    }
  });

  document.addEventListener('change', async (e) => {
    const cb = e.target.closest?.('[data-notif-pref-key]');
    if (!cb) return;
    const key = cb.getAttribute('data-notif-pref-key');
    if (!key || !state.prefs) return;
    state.prefsSaving = true;
    render();
    try {
      state.prefs = await window.DataService.updateNotificationPreferences({
        [key]: cb.checked,
      });
      state.error = null;
    } catch (err) {
      state.error = err?.message || 'Unable to update preferences.';
    } finally {
      state.prefsSaving = false;
      render();
    }
  });

  function init(opts = {}) {
    state.onNavigate = opts.onNavigate || null;
    void refresh();
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    }, 60000);
  }

  function cleanup() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    state.open = false;
  }

  window.addEventListener('almaarefa:lang-change', () => {
    render();
  });

  window.NotificationsCenter = {
    init,
    refresh,
    cleanup,
  };
})();
