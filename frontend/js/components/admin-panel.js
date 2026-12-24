(function () {
  const A = window.AdminPanelApp;
  const {
    adminState,
    runtime,
    rerender,
    refreshStats,
    startPollingIfNeeded,
    loadReports,
    loadChatReports,
    loadDeletedPosts,
    loadClubsAndAppeals,
    loadUsersOnly,
    loadWatchlist,
    loadDataLogsSubTab,
    loadAcademics,
    loadOverview,
    ensureSupportStreamStarted,
    loadSupportTab,
    openDossierDrawer,
    syncAdminTabsSlider,
    renderAdminSidebar,
    renderOverviewTab,
    renderReportsTab,
    renderChatReportsTab,
    renderDeletedPostsTab,
    renderClubsAndAppealsTab,
    renderAcademicsTab,
    renderUsersTab,
    renderWatchlistTab,
    renderDataLogsTab,
    renderSupportTab,
    renderModals,
  } = A;

  async function loadActiveTab() {
    await refreshStats(false);
    if (adminState.activeTab === 'overview') return loadOverview();
    if (adminState.activeTab === 'reports') return loadReports();
    if (adminState.activeTab === 'chat') return loadChatReports();
    if (adminState.activeTab === 'deleted') return loadDeletedPosts();
    if (adminState.activeTab === 'clubs_appeals') return loadClubsAndAppeals();
    if (adminState.activeTab === 'users') return loadUsersOnly();
    if (adminState.activeTab === 'watchlist') return loadWatchlist();
    if (adminState.activeTab === 'data_logs') return loadDataLogsSubTab();
    if (adminState.activeTab === 'academics') return loadAcademics();
    if (adminState.activeTab === 'support') return loadSupportTab();
  }


  async function bootstrap() {
    adminState.loading = true;
    rerender();
    startPollingIfNeeded();
    ensureSupportStreamStarted();
    await loadActiveTab();
    adminState.loading = false;
    rerender();
  }


  function renderSection() {
    let tabBody = '';
    if (adminState.activeTab === 'overview') tabBody = renderOverviewTab();
    else if (adminState.activeTab === 'reports') tabBody = renderReportsTab();
    else if (adminState.activeTab === 'chat') tabBody = renderChatReportsTab();
    else if (adminState.activeTab === 'deleted') tabBody = renderDeletedPostsTab();
    else if (adminState.activeTab === 'clubs_appeals') tabBody = renderClubsAndAppealsTab();
    else if (adminState.activeTab === 'users') tabBody = renderUsersTab();
    else if (adminState.activeTab === 'watchlist') tabBody = renderWatchlistTab();
    else if (adminState.activeTab === 'data_logs') tabBody = renderDataLogsTab();
    else if (adminState.activeTab === 'academics') tabBody = renderAcademicsTab();
    else if (adminState.activeTab === 'support') tabBody = renderSupportTab();
    else tabBody = renderOverviewTab();

    requestAnimationFrame(syncAdminTabsSlider);

    return `
      <div id="admin-console-root" class="admin-console space-y-5">
        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-10 h-10 rounded-xl bg-brand-50 border border-brand-200 text-brand-700 flex items-center justify-center shrink-0">
              <i data-lucide="shield-check" class="w-5 h-5"></i>
            </span>
            <div class="min-w-0">
              <h1 class="text-lg font-bold text-slate-900 truncate">Admin Governance &amp; Support Workspace</h1>
              <p class="text-xs text-slate-500 truncate">Full-width moderation queues, live AI technical support, academics &amp; campus auditing.</p>
            </div>
          </div>
          <button type="button" id="admin-refresh-btn" class="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 min-h-9 rounded-xl border border-line bg-surface-2 hover:bg-surface-3 text-slate-700 cursor-pointer shrink-0">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
            <span>Refresh</span>
          </button>
        </div>

        ${
          adminState.newItemsAvailable > 0
            ? `<div class="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-brand-50 border border-brand-200 text-xs text-brand-700 font-semibold">
                <span>${adminState.newItemsAvailable} new moderation item(s) arrived since your last refresh.</span>
                <div class="flex items-center gap-2">
                  <button type="button" id="admin-apply-new-items-btn" class="px-3 min-h-7 rounded-lg bg-brand-700 hover:bg-brand-800 text-inverse font-semibold cursor-pointer">Refresh Queue</button>
                  <button type="button" id="admin-dismiss-new-items-btn" class="px-2 min-h-7 rounded-lg hover:bg-surface-2 text-slate-600 cursor-pointer">Dismiss</button>
                </div>
              </div>`
            : ''
        }

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div class="lg:col-span-3">
            ${renderAdminSidebar()}
          </div>
          <div class="lg:col-span-9 min-w-0 space-y-5">
            ${tabBody}
          </div>
        </div>
      </div>
    `;
  }


  function cleanup() {
    if (runtime.pollIntervalId) {
      clearInterval(runtime.pollIntervalId);
      runtime.pollIntervalId = null;
    }
    if (runtime.supportStreamSub) {
      runtime.supportStreamSub.close?.();
      runtime.supportStreamSub = null;
    }
    if (runtime.supportTypingTimer) {
      clearTimeout(runtime.supportTypingTimer);
      runtime.supportTypingTimer = null;
    }
  }

  A.loadActiveTab = loadActiveTab;
  A.bootstrap = bootstrap;
  A.renderSection = renderSection;
  A.cleanup = cleanup;
  A.bindEvents();

  window.AdminPanel = {
    bootstrap,
    renderSection,
    renderModals,
    refreshStats,
    openDossier: openDossierDrawer,
    cleanup,
  };
})();
