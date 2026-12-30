(function () {
  const A = window.AdminPanelApp;

  A.bindEvents = function bindEvents() {
    const {
      POLICY_REASON_CHIPS,
      adminState,
      runtime,
      toast,
      rerender,
      rerenderModal,
      formatAuditActionLabel,
      openPrintableIncident,
      downloadTextBlob,
      exportActivityLogsCsv,
      exportSystemLogsCsv,
      exportAnalyticsJson,
      openPrintableAnalyticsSummary,
      computePendingTotal,
      loadReports,
      loadChatReports,
      loadDeletedPosts,
      loadClubsAndAppeals,
      loadUsersOnly,
      loadWatchlist,
      loadAnalytics,
      loadActivityLogs,
      loadSystemLogs,
      loadDataLogsSubTab,
      loadAcademics,
      loadActiveTab,
      upsertSupportSession,
      syncSupportPendingStatsFromList,
      getFilteredSupportSessions,
      scrollSupportMessagesToBottom,
      updateSupportDomSurgically,
      selectSupportSession,
      loadSupportKbDocuments,
      openReportInspectorDrawer,
      openChatInspectorDrawer,
      openDossierDrawer,
      updateAdminTabsButtons,
    } = A;

    let searchTimer = null;
    let wasDraggingTabs = false;

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (adminState.support.deleteConfirmSessionId) {
        adminState.support.deleteConfirmSessionId = null;
        rerenderModal();
        return;
      }
      if (adminState.dossierDrawer && !adminState.dossierDrawer.submitting) {
        adminState.dossierDrawer = null;
        rerenderModal();
        return;
      }
      if (adminState.inspectReportModal && !adminState.inspectReportModal.submitting) {
        adminState.inspectReportModal = null;
        rerenderModal();
        return;
      }
      if (adminState.inspectChatModal && !adminState.inspectChatModal.submitting) {
        adminState.inspectChatModal = null;
        rerenderModal();
        return;
      }
      if (adminState.purgeConfirmPost && !adminState.purgeConfirmPost.submitting) {
        adminState.purgeConfirmPost = null;
        rerenderModal();
      }
      return;
    }

    if (e.target.id === 'admin-support-reply-input') {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        document.getElementById('admin-support-reply-form')?.requestSubmit();
      }
      return;
    }

    const activeTag = document.activeElement?.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) return;

    const num = Number(e.key);
    if (num >= 1 && num <= 5) {
      const chip = POLICY_REASON_CHIPS[num - 1];
      if (!chip) return;
      if (adminState.dossierDrawer) {
        adminState.dossierDrawer.actionReason = chip;
        const el = document.getElementById('admin-dossier-reason');
        if (el) el.value = chip;
      } else if (adminState.inspectReportModal) {
        adminState.inspectReportModal.actionReason = chip;
        const el = document.getElementById('admin-inspect-reason');
        if (el) el.value = chip;
      } else if (adminState.inspectChatModal) {
        adminState.inspectChatModal.actionReason = chip;
        const el = document.getElementById('admin-chat-reason');
        if (el) el.value = chip;
      }
    }
  });

  // Form submit delegation (Watchlist & AI Support KB/Reply)
  document.addEventListener('submit', async (e) => {
    if (e.target.id === 'admin-support-reply-form') {
      e.preventDefault();
      const sup = adminState.support;
      const sid = sup.selectedSessionId;
      const inputEl = document.getElementById('admin-support-reply-input');
      const content = (inputEl?.value ?? sup.replyText ?? '').trim();
      if (!sid || !content || sup.actionBusy) return;

      sup.actionBusy = true;
      try {
        await window.DataService.sendAdminSupportMessage(sid, content);
        sup.replyText = '';
        if (inputEl) inputEl.value = '';
        void window.DataService.sendAdminSupportTyping(sid, false).catch(() => {});
        const detail = await window.DataService.getAdminSupportSessionDetail(sid);
        if (detail.session) upsertSupportSession(detail.session);
        sup.messagesBySession[sid] = detail.messages || [];
        syncSupportPendingStatsFromList();
        updateSupportDomSurgically();
      } catch (err) {
        toast(err?.message || 'Unable to send support reply.', true);
      } finally {
        sup.actionBusy = false;
      }
      return;
    }

    if (e.target.id === 'admin-support-kb-text-form') {
      e.preventDefault();
      const sup = adminState.support;
      const title = (document.getElementById('support-kb-title-input')?.value ?? sup.kbTitle).trim();
      const content = (document.getElementById('support-kb-content-input')?.value ?? sup.kbContent).trim();
      const sourceType = document.getElementById('support-kb-type-select')?.value || sup.kbSourceType || 'markdown';
      if (!title || !content || sup.kbBusy) return;

      sup.kbBusy = true;
      rerender();
      try {
        const res = await window.DataService.ingestAdminSupportKbText({
          title,
          content,
          sourceType,
        });
        sup.kbTitle = '';
        sup.kbContent = '';
        toast(`Indexed "${res.document?.title || title}" (${res.document?.chunkCount || 0} chunks).`);
        await loadSupportKbDocuments(false);
      } catch (err) {
        toast(err?.message || 'Unable to ingest Knowledge Base document.', true);
      } finally {
        sup.kbBusy = false;
        rerender();
      }
      return;
    }

    if (e.target.id === 'admin-support-kb-file-form') {
      e.preventDefault();
      const sup = adminState.support;
      const fileInput = document.getElementById('support-kb-file-input');
      const file = fileInput?.files?.[0];
      if (!file || sup.kbBusy) return;

      sup.kbBusy = true;
      rerender();
      try {
        const text = await file.text();
        const res = await window.DataService.ingestAdminSupportKbFile({
          fileName: file.name,
          content: text,
        });
        toast(`Uploaded "${res.document?.title || file.name}" (${res.document?.chunkCount || 0} chunks).`);
        await loadSupportKbDocuments(false);
      } catch (err) {
        toast(err?.message || 'Unable to upload Knowledge Base file.', true);
      } finally {
        sup.kbBusy = false;
        rerender();
      }
      return;
    }

    if (e.target.id === 'admin-support-kb-search-form') {
      e.preventDefault();
      const sup = adminState.support;
      const query = (document.getElementById('support-kb-search-input')?.value ?? sup.kbSearchQuery).trim();
      if (!query || sup.kbSearchBusy) return;

      sup.kbSearchQuery = query;
      sup.kbSearchBusy = true;
      rerender();
      try {
        const res = await window.DataService.searchAdminSupportKb({ query, topK: 4 });
        sup.kbSearchResults = res.results || [];
      } catch (err) {
        toast(err?.message || 'Unable to search Knowledge Base.', true);
      } finally {
        sup.kbSearchBusy = false;
        rerender();
      }
      return;
    }

    if (e.target.id === 'admin-create-dept-form') {
      e.preventDefault();
      const ac = adminState.academics;
      if (ac.submitting) return;
      const name = (document.getElementById('admin-dept-name')?.value || '').trim();
      const code = (document.getElementById('admin-dept-code')?.value || '').trim().toUpperCase();
      const description = (document.getElementById('admin-dept-desc')?.value || '').trim() || null;
      ac.submitting = true;
      rerender();
      try {
        await window.DataService.createDepartment({ name, code, description });
        toast('Department created.');
        await loadAcademics();
      } catch (err) {
        toast(err?.message || 'Unable to create department.', true);
      } finally {
        ac.submitting = false;
        rerender();
      }
      return;
    }

    if (e.target.id === 'admin-create-course-form') {
      e.preventDefault();
      const ac = adminState.academics;
      if (ac.submitting) return;
      const departmentId = document.getElementById('admin-course-dept')?.value || '';
      const courseCode = (document.getElementById('admin-course-code')?.value || '').trim().toUpperCase();
      const courseName = (document.getElementById('admin-course-name')?.value || '').trim();
      const creditHours = Number(document.getElementById('admin-course-credits')?.value || 3);
      ac.submitting = true;
      rerender();
      try {
        await window.DataService.createCourse({
          departmentId,
          courseCode,
          courseName,
          creditHours,
        });
        toast('Course created.');
        await loadAcademics();
      } catch (err) {
        toast(err?.message || 'Unable to create course.', true);
      } finally {
        ac.submitting = false;
        rerender();
      }
      return;
    }

    if (e.target.id === 'admin-create-classgroup-form') {
      e.preventDefault();
      const ac = adminState.academics;
      if (ac.submitting) return;
      const selected = ac.cgSelectedCourse;
      if (!selected || (!selected.courseId && !selected.code)) {
        toast('Please search and select a course from the list.', true);
        ac.cgCourseDropdownOpen = true;
        rerender();
        document.getElementById('admin-cg-course-search')?.focus();
        return;
      }
      const title = (document.getElementById('admin-cg-title')?.value || ac.cgTitleDraft || '').trim();
      const semester = (document.getElementById('admin-cg-semester')?.value || ac.cgSemesterDraft || '').trim();
      const academicYear = Number(document.getElementById('admin-cg-year')?.value || ac.cgYearDraft || new Date().getFullYear());
      const description = (document.getElementById('admin-cg-desc')?.value || ac.cgDescDraft || '').trim() || null;
      ac.submitting = true;
      rerender();
      try {
        await window.DataService.createClassGroup({
          ...(selected.courseId
            ? { courseId: selected.courseId }
            : { courseCode: selected.code, courseName: selected.name }),
          title,
          semester,
          academicYear,
          description,
        });
        ac.cgSelectedCourse = null;
        ac.cgCourseQuery = '';
        ac.cgCourseDropdownOpen = false;
        ac.cgTitleDraft = '';
        ac.cgDescDraft = '';
        toast('Class group created.');
        await loadAcademics();
      } catch (err) {
        toast(err?.message || 'Unable to create class group.', true);
      } finally {
        ac.submitting = false;
        rerender();
      }
      return;
    }

    if (e.target.id !== 'admin-watchlist-form') return;
    e.preventDefault();
    const f = adminState.watchlistForm;
    const pattern = (document.getElementById('watchlist-pattern-input')?.value || '').trim();
    const matchType = document.getElementById('watchlist-type-select')?.value || 'KEYWORD';
    const actionMode = document.getElementById('watchlist-action-select')?.value || 'FLAG';
    const reasonLabel =
      (document.getElementById('watchlist-reason-input')?.value || '').trim() ||
      'WATCHLIST_MATCH';
    if (pattern.length < 2) {
      toast('Pattern must be at least 2 characters.', true);
      return;
    }
    f.submitting = true;
    rerender();
    try {
      await window.DataService.createAdminWatchlistRule({
        pattern,
        matchType,
        actionMode,
        reasonLabel,
      });
      adminState.watchlistForm = {
        pattern: '',
        matchType: 'KEYWORD',
        actionMode: 'FLAG',
        reasonLabel: 'WATCHLIST_MATCH',
        submitting: false,
      };
      toast('Watchlist rule added.');
      await loadActiveTab();
    } catch (err) {
      f.submitting = false;
      toast(err?.message || 'Unable to add watchlist rule.', true);
      rerender();
    }
  });

  // Click delegation for Admin Console
  document.addEventListener('click', async (e) => {
    if (e.target.hasAttribute?.('data-admin-modal-backdrop')) {
      if (adminState.dossierDrawer && !adminState.dossierDrawer.submitting) {
        adminState.dossierDrawer = null;
      } else {
        adminState.inspectReportModal = null;
        adminState.inspectChatModal = null;
        adminState.purgeConfirmPost = null;
        adminState.support.deleteConfirmSessionId = null;
      }
      rerenderModal();
      return;
    }

    if (e.target.closest('[data-close-dossier-drawer]')) {
      adminState.dossierDrawer = null;
      rerenderModal();
      return;
    }

    if (e.target.closest('[data-close-admin-modal]')) {
      adminState.inspectReportModal = null;
      adminState.inspectChatModal = null;
      adminState.purgeConfirmPost = null;
      adminState.support.deleteConfirmSessionId = null;
      rerenderModal();
      return;
    }

    // AI Technical Support Control Center Actions
    const supSubTabBtn = e.target.closest('[data-support-subtab]');
    if (supSubTabBtn) {
      adminState.support.subTab = supSubTabBtn.getAttribute('data-support-subtab');
      if (adminState.support.subTab === 'kb') {
        await loadSupportKbDocuments();
      } else {
        rerender();
        setTimeout(scrollSupportMessagesToBottom, 30);
      }
      return;
    }

    if (e.target.closest('#admin-support-sound-btn')) {
      adminState.support.soundEnabled = !adminState.support.soundEnabled;
      rerender();
      return;
    }

    if (e.target.closest('#admin-support-mobile-back')) {
      adminState.support.mobileShowChat = false;
      rerender();
      return;
    }

    const supFilterBtn = e.target.closest('[data-support-state-filter]');
    if (supFilterBtn) {
      adminState.support.stateFilter = supFilterBtn.getAttribute('data-support-state-filter');
      updateSupportDomSurgically();
      return;
    }

    const supSelectBtn = e.target.closest('[data-select-support-session]');
    if (supSelectBtn) {
      const sid = supSelectBtn.getAttribute('data-select-support-session');
      await selectSupportSession(sid);
      return;
    }

    const supTakeoverBtn = e.target.closest('[data-support-takeover]');
    if (supTakeoverBtn) {
      const sid = supTakeoverBtn.getAttribute('data-support-takeover');
      if (!sid || adminState.support.actionBusy) return;
      adminState.support.actionBusy = true;
      try {
        const res = await window.DataService.takeOverSupportSession(sid);
        if (res.session) upsertSupportSession(res.session);
        const detail = await window.DataService.getAdminSupportSessionDetail(sid);
        if (detail.session) upsertSupportSession(detail.session);
        adminState.support.messagesBySession[sid] = detail.messages || [];
        syncSupportPendingStatsFromList();
        toast(`You took over support chat as ${adminState.support.agentName}.`);
        updateSupportDomSurgically();
      } catch (err) {
        toast(err?.message || 'Unable to take over support session.', true);
      } finally {
        adminState.support.actionBusy = false;
      }
      return;
    }

    const supReleaseBtn = e.target.closest('[data-support-release]');
    if (supReleaseBtn) {
      const sid = supReleaseBtn.getAttribute('data-support-release');
      if (!sid || adminState.support.actionBusy) return;
      adminState.support.actionBusy = true;
      try {
        const res = await window.DataService.releaseSupportSession(sid);
        if (res.session) upsertSupportSession(res.session);
        const detail = await window.DataService.getAdminSupportSessionDetail(sid);
        if (detail.session) upsertSupportSession(detail.session);
        adminState.support.messagesBySession[sid] = detail.messages || [];
        syncSupportPendingStatsFromList();
        toast('Support chat released back to AI Assistant.');
        updateSupportDomSurgically();
      } catch (err) {
        toast(err?.message || 'Unable to release support session.', true);
      } finally {
        adminState.support.actionBusy = false;
      }
      return;
    }

    if (e.target.closest('#admin-support-suggest-btn')) {
      const sid = adminState.support.selectedSessionId;
      if (!sid || adminState.support.suggestBusy) return;
      adminState.support.suggestBusy = true;
      const btn = document.getElementById('admin-support-suggest-btn');
      if (btn) btn.textContent = 'Drafting…';
      try {
        const res = await window.DataService.suggestAdminSupportReply(sid);
        if (res.draft) {
          adminState.support.replyText = res.draft;
          const inputEl = document.getElementById('admin-support-reply-input');
          if (inputEl) {
            inputEl.value = res.draft;
            inputEl.focus();
          }
        }
      } catch (err) {
        toast(err?.message || 'Unable to draft suggested reply.', true);
      } finally {
        adminState.support.suggestBusy = false;
        if (btn) btn.textContent = 'Suggest Reply';
      }
      return;
    }

    const supExportBtn = e.target.closest('[data-support-export]');
    if (supExportBtn) {
      const sid = supExportBtn.getAttribute('data-support-export');
      const sess = adminState.support.sessions.find((s) => s.sessionId === sid);
      const msgs = adminState.support.messagesBySession[sid] || [];
      downloadTextBlob(
        `almaarefa-support-${sid.slice(0, 8)}.json`,
        JSON.stringify({ exportedAt: new Date().toISOString(), session: sess || { sessionId: sid }, messages: msgs }, null, 2),
        'application/json;charset=utf-8;'
      );
      toast('Support transcript JSON exported.');
      return;
    }

    const supAskDelBtn = e.target.closest('[data-support-ask-delete]');
    if (supAskDelBtn) {
      adminState.support.deleteConfirmSessionId = supAskDelBtn.getAttribute('data-support-ask-delete');
      rerenderModal();
      return;
    }

    const supConfirmDelBtn = e.target.closest('#confirm-delete-support-session-btn');
    if (supConfirmDelBtn) {
      const sid = supConfirmDelBtn.getAttribute('data-session-id');
      adminState.support.deleteConfirmSessionId = null;
      rerenderModal();
      if (!sid) return;
      try {
        await window.DataService.deleteAdminSupportSession(sid);
        adminState.support.sessions = adminState.support.sessions.filter((s) => s.sessionId !== sid);
        delete adminState.support.messagesBySession[sid];
        if (adminState.support.selectedSessionId === sid) {
          const ordered = getFilteredSupportSessions();
          adminState.support.selectedSessionId = ordered[0]?.sessionId || null;
          adminState.support.mobileShowChat = false;
          if (adminState.support.selectedSessionId) {
            await selectSupportSession(adminState.support.selectedSessionId);
          } else {
            rerender();
          }
        } else {
          updateSupportDomSurgically();
        }
        syncSupportPendingStatsFromList();
        toast('Support conversation deleted.');
      } catch (err) {
        toast(err?.message || 'Unable to delete support session.', true);
      }
      return;
    }

    if (e.target.closest('#admin-support-kb-refresh')) {
      await loadSupportKbDocuments();
      return;
    }

    const supDelDocBtn = e.target.closest('[data-support-delete-doc]');
    if (supDelDocBtn) {
      const docId = supDelDocBtn.getAttribute('data-support-delete-doc');
      if (!docId) return;
      try {
        await window.DataService.deleteAdminSupportKbDocument(docId);
        toast('Knowledge Base document deleted.');
        await loadSupportKbDocuments();
      } catch (err) {
        toast(err?.message || 'Unable to delete document.', true);
      }
      return;
    }

    if (e.target.closest('#admin-support-copy-snippet')) {
      const snippet = `<script src="${window.location.origin}/widget.js" data-title="Almaarefa Technical Support" data-color="#0b6e7c"></script>`;
      try {
        await navigator.clipboard.writeText(snippet);
        toast('Widget snippet copied to clipboard.');
      } catch {
        toast('Copy the snippet directly from the code block.');
      }
      return;
    }

    if (e.target.closest('#admin-refresh-btn') || e.target.closest('#admin-apply-new-items-btn')) {
      loadActiveTab();
      return;
    }

    if (e.target.closest('#admin-dismiss-new-items-btn')) {
      adminState.newItemsAvailable = 0;
      adminState.baselinePendingTotal = computePendingTotal(adminState.stats);
      rerender();
      return;
    }

    if (e.target.closest('#export-activity-csv-btn')) {
      exportActivityLogsCsv();
      return;
    }

    if (e.target.closest('#export-system-csv-btn')) {
      exportSystemLogsCsv();
      return;
    }

    if (e.target.closest('#export-analytics-json-btn')) {
      exportAnalyticsJson();
      return;
    }

    if (e.target.closest('#print-analytics-btn')) {
      openPrintableAnalyticsSummary();
      return;
    }

    if (e.target.closest('#prune-system-logs-btn')) {
      if (adminState.pruningSystemLogs) return;
      adminState.pruningSystemLogs = true;
      rerender();
      try {
        const res = await window.DataService.pruneAdminSystemLogs(90);
        toast(`Pruned ${Number(res?.deletedCount || 0)} system log(s) older than 90 days.`);
        await loadSystemLogs();
      } catch (err) {
        toast(err?.message || 'Unable to prune system logs.', true);
      } finally {
        adminState.pruningSystemLogs = false;
        rerender();
      }
      return;
    }

    const openDossierBtn = e.target.closest('[data-open-dossier]');
    if (openDossierBtn) {
      openDossierDrawer(openDossierBtn.getAttribute('data-open-dossier'));
      return;
    }

    const dossierSubTabBtn = e.target.closest('[data-dossier-subtab]');
    if (dossierSubTabBtn && adminState.dossierDrawer) {
      adminState.dossierDrawer.activeSubTab =
        dossierSubTabBtn.getAttribute('data-dossier-subtab');
      rerenderModal();
      return;
    }

    const dossierChipBtn = e.target.closest('[data-fill-dossier-chip]');
    if (dossierChipBtn && adminState.dossierDrawer) {
      const text = dossierChipBtn.getAttribute('data-fill-dossier-chip') || '';
      adminState.dossierDrawer.actionReason = text;
      const el = document.getElementById('admin-dossier-reason');
      if (el) el.value = text;
      return;
    }

    const dossierSanctionBtn = e.target.closest('[data-exec-dossier-sanction]');
    if (dossierSanctionBtn && adminState.dossierDrawer) {
      const m = adminState.dossierDrawer;
      const actionType = dossierSanctionBtn.getAttribute('data-exec-dossier-sanction');
      const reason = (m.actionReason || '').trim();
      if (reason.length < 3) {
        toast('Please enter a moderation reason (at least 3 characters).', true);
        return;
      }
      m.submitting = true;
      rerenderModal();
      try {
        await window.DataService.sanctionAdminUser(m.userId, {
          actionType,
          durationMinutes: actionType === 'MUTE' ? Number(m.muteMinutes || 60) : undefined,
          reason,
        });
        toast(`Applied ${formatAuditActionLabel(actionType)}.`);
        await openDossierDrawer(m.userId);
        loadActiveTab();
      } catch (err) {
        m.submitting = false;
        toast(err?.message || 'Unable to apply sanction.', true);
        rerenderModal();
      }
      return;
    }

    if (e.target.closest('[data-dossier-restore-posting]') && adminState.dossierDrawer) {
      const m = adminState.dossierDrawer;
      m.submitting = true;
      rerenderModal();
      try {
        await window.DataService.restoreUserPosting(
          m.userId,
          (m.actionReason || '').trim() || 'Restored from student dossier'
        );
        toast('Posting and messaging privileges restored.');
        await openDossierDrawer(m.userId);
        loadActiveTab();
      } catch (err) {
        m.submitting = false;
        toast(err?.message || 'Unable to restore privileges.', true);
        rerenderModal();
      }
      return;
    }

    const dossierRoleBtn = e.target.closest('[data-dossier-toggle-role]');
    if (dossierRoleBtn && adminState.dossierDrawer) {
      const m = adminState.dossierDrawer;
      const nextRole = dossierRoleBtn.getAttribute('data-dossier-toggle-role');
      m.submitting = true;
      rerenderModal();
      try {
        await window.DataService.updateAdminUserRole(m.userId, nextRole);
        toast(`Updated role to ${nextRole}.`);
        await openDossierDrawer(m.userId);
        loadActiveTab();
      } catch (err) {
        m.submitting = false;
        toast(err?.message || 'Unable to update user role.', true);
        rerenderModal();
      }
      return;
    }

    const pageBtn = e.target.closest('[data-admin-page-key]');
    if (pageBtn) {
      const key = pageBtn.getAttribute('data-admin-page-key');
      const nextPage = Math.max(1, Number(pageBtn.getAttribute('data-admin-page-num') || 1));
      if (key === 'reports') {
        adminState.reportsPage = nextPage;
        loadReports();
      } else if (key === 'chat') {
        adminState.chatPage = nextPage;
        loadChatReports();
      } else if (key === 'deleted') {
        adminState.deletedPage = nextPage;
        loadDeletedPosts();
      } else if (key === 'users') {
        adminState.usersPage = nextPage;
        loadUsersOnly();
      } else if (key === 'activity') {
        adminState.activityPage = nextPage;
        loadActivityLogs();
      } else if (key === 'system') {
        adminState.systemPage = nextPage;
        loadSystemLogs();
      }
      return;
    }

    const subTabBtn = e.target.closest('[data-data-logs-subtab]');
    if (subTabBtn) {
      adminState.dataLogsSubTab = subTabBtn.getAttribute('data-data-logs-subtab');
      loadDataLogsSubTab();
      return;
    }

    const rangeBtn = e.target.closest('[data-analytics-range]');
    if (rangeBtn) {
      adminState.analyticsRange = rangeBtn.getAttribute('data-analytics-range');
      loadAnalytics();
      return;
    }

    const exportIncidentBtn = e.target.closest('[data-export-incident]');
    if (exportIncidentBtn) {
      openPrintableIncident(exportIncidentBtn.getAttribute('data-export-incident'));
      return;
    }

    const reportChipBtn = e.target.closest('[data-fill-report-chip]');
    if (reportChipBtn && adminState.inspectReportModal) {
      const text = reportChipBtn.getAttribute('data-fill-report-chip') || '';
      adminState.inspectReportModal.actionReason = text;
      const inputEl = document.getElementById('admin-inspect-reason');
      if (inputEl) inputEl.value = text;
      return;
    }

    const chatChipBtn = e.target.closest('[data-fill-chat-chip]');
    if (chatChipBtn && adminState.inspectChatModal) {
      const text = chatChipBtn.getAttribute('data-fill-chat-chip') || '';
      adminState.inspectChatModal.actionReason = text;
      const inputEl = document.getElementById('admin-chat-reason');
      if (inputEl) inputEl.value = text;
      return;
    }

    const slideBtn = e.target.closest('[data-admin-tabs-slide]');
    if (slideBtn) {
      const scroller = document.getElementById('admin-tabs-scroller');
      if (scroller) {
        const dir = Number(slideBtn.getAttribute('data-admin-tabs-slide') || 1);
        const step = Math.max(180, Math.round(scroller.clientWidth * 0.6));
        scroller.scrollBy({ left: dir * step, behavior: 'smooth' });
      }
      return;
    }

    const tabBtn = e.target.closest('[data-admin-tab]');
    if (tabBtn) {
      if (wasDraggingTabs && tabBtn.closest('#admin-tabs-scroller')) {
        wasDraggingTabs = false;
        return;
      }
      adminState.activeTab = tabBtn.getAttribute('data-admin-tab');
      runtime.shouldRevealActiveTab = true;
      if (tabBtn.hasAttribute('data-admin-jump-escalated')) {
        adminState.reportsStatus = 'ESCALATED';
        adminState.reportsPage = 1;
      } else if (
        adminState.activeTab === 'reports' &&
        adminState.reportsStatus === 'ESCALATED' &&
        !tabBtn.hasAttribute('data-admin-jump-escalated')
      ) {
        adminState.reportsStatus = 'PENDING';
      }
      loadActiveTab();
      return;
    }

    // Bulk actions for content reports
    const bulkReportBtn = e.target.closest('[data-bulk-report-action]');
    if (bulkReportBtn) {
      const reportIds = Array.from(adminState.selectedReportIds);
      const actionType = bulkReportBtn.getAttribute('data-bulk-report-action');
      const reason = (adminState.bulkReportReason || '').trim();
      if (!reportIds.length) return;
      if (reason.length < 3) {
        toast('Please enter a reason (at least 3 characters) for bulk moderation.', true);
        return;
      }
      adminState.bulkReportsBusy = true;
      rerender();
      try {
        const res = await window.DataService.bulkAdminReportAction({
          reportIds,
          actionType,
          reason,
        });
        toast(`Bulk ${actionType === 'DISMISS' ? 'dismissed' : 'deleted'} ${res.processedCount} item(s).`);
        adminState.selectedReportIds.clear();
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to execute bulk action.', true);
      } finally {
        adminState.bulkReportsBusy = false;
        rerender();
      }
      return;
    }

    // Bulk actions for chat reports
    const bulkChatBtn = e.target.closest('[data-bulk-chat-action]');
    if (bulkChatBtn) {
      const reportIds = Array.from(adminState.selectedChatReportIds);
      const actionType = bulkChatBtn.getAttribute('data-bulk-chat-action');
      const reason = (adminState.bulkChatReason || '').trim();
      if (!reportIds.length) return;
      if (reason.length < 3) {
        toast('Please enter a reason (at least 3 characters) for bulk moderation.', true);
        return;
      }
      adminState.bulkChatBusy = true;
      rerender();
      try {
        const res = await window.DataService.bulkAdminChatReportAction({
          reportIds,
          actionType,
          reason,
        });
        toast(`Bulk ${actionType === 'DISMISS' ? 'dismissed' : 'deleted'} ${res.processedCount} message(s).`);
        adminState.selectedChatReportIds.clear();
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to execute bulk chat action.', true);
      } finally {
        adminState.bulkChatBusy = false;
        rerender();
      }
      return;
    }

    // Inspect Content Report
    const inspectBtn = e.target.closest('[data-inspect-report]');
    if (inspectBtn) {
      openReportInspectorDrawer(inspectBtn.getAttribute('data-inspect-report'), false);
      return;
    }

    // Toggle Escalation or Save Internal Note on Report
    if (
      (e.target.closest('[data-toggle-report-escalation]') ||
        e.target.closest('#save-report-notes-btn')) &&
      adminState.inspectReportModal?.detail
    ) {
      const m = adminState.inspectReportModal;
      const isToggle = Boolean(e.target.closest('[data-toggle-report-escalation]'));
      const nextEscalated = isToggle ? !m.detail.isEscalated : Boolean(m.detail.isEscalated);
      m.escalateSubmitting = true;
      rerenderModal();
      try {
        const updated = await window.DataService.escalateAdminReport(m.reportId, {
          isEscalated: nextEscalated,
          internalNotes: m.internalNotesInput,
        });
        m.detail.isEscalated = updated.isEscalated;
        m.detail.internalNotes = updated.internalNotes;
        toast(isToggle ? (updated.isEscalated ? 'Report escalated to Student Affairs.' : 'Escalation cleared.') : 'Internal note saved.');
        loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to update escalation/notes.', true);
      } finally {
        m.escalateSubmitting = false;
        rerenderModal();
      }
      return;
    }

    // Execute moderation action inside Content Report Inspector
    const execReportBtn = e.target.closest('[data-exec-report-action]');
    if (execReportBtn && adminState.inspectReportModal?.detail) {
      const m = adminState.inspectReportModal;
      const d = m.detail;
      const op = execReportBtn.getAttribute('data-exec-report-action');
      const reason = (m.actionReason || '').trim();
      if (op !== 'APPROVE_UNHIDE' && reason.length < 3) {
        m.error = 'Please enter a moderation reason or click a template chip above.';
        rerenderModal();
        return;
      }

      const isComment = d.targetType === 'COMMENT' && d.comment;
      let actionType = 'DISMISS';
      let durationMinutes;
      let deleteContent = false;

      if (op === 'APPROVE_UNHIDE') {
        actionType = isComment ? 'APPROVE_COMMENT' : 'APPROVE_POST';
      } else if (op === 'DISMISS') {
        actionType = 'DISMISS';
      } else if (op === 'DELETE_ONLY') {
        actionType = isComment ? 'DELETE_COMMENT' : 'DELETE_POST';
        deleteContent = true;
      } else if (op === 'WARNING') {
        actionType = 'WARNING';
        deleteContent = Boolean(m.deleteContent);
      } else if (op === 'MUTE') {
        actionType = 'MUTE';
        durationMinutes = Number(m.muteMinutes || 60);
        deleteContent = Boolean(m.deleteContent);
      } else if (op === 'RESTRICT_POSTING') {
        actionType = 'RESTRICT_POSTING';
        deleteContent = Boolean(m.deleteContent);
      }

      const currentReportId = d.reportId;
      const wantNext = Boolean(m.saveAndNext);
      const nextCandidate = wantNext
        ? adminState.reports.find(
            (r) => r.status === 'PENDING' && r.reportId !== currentReportId
          )
        : null;

      m.submitting = true;
      m.error = '';
      rerenderModal();
      try {
        await window.DataService.moderateReport({
          reportId: d.reportId,
          postId: d.postId,
          commentId: d.commentId || null,
          actionType,
          reason:
            reason ||
            (op === 'APPROVE_UNHIDE'
              ? 'Reviewed by moderator — false positive cleared'
              : reason),
          durationMinutes,
          deleteContent,
          dismissAllForTarget: true,
        });
        toast(
          op === 'APPROVE_UNHIDE'
            ? 'Content approved and unhidden for campus.'
            : `Moderation action (${actionType}) applied.`
        );
        await loadActiveTab();
        if (nextCandidate) {
          await openReportInspectorDrawer(nextCandidate.reportId, true);
        } else {
          adminState.inspectReportModal = null;
          rerenderModal();
        }
      } catch (err) {
        m.submitting = false;
        m.error = err?.message || 'Unable to execute moderation action.';
        rerenderModal();
      }
      return;
    }

    // Inspect Chat Spam Report
    const inspectChatBtn = e.target.closest('[data-inspect-chat-report]');
    if (inspectChatBtn) {
      openChatInspectorDrawer(inspectChatBtn.getAttribute('data-inspect-chat-report'), false);
      return;
    }

    // Toggle Escalation or Save Internal Note on Chat Report
    if (
      (e.target.closest('[data-toggle-chat-escalation]') ||
        e.target.closest('#save-chat-notes-btn')) &&
      adminState.inspectChatModal?.detail
    ) {
      const m = adminState.inspectChatModal;
      const isToggle = Boolean(e.target.closest('[data-toggle-chat-escalation]'));
      const nextEscalated = isToggle ? !m.detail.isEscalated : Boolean(m.detail.isEscalated);
      m.escalateSubmitting = true;
      rerenderModal();
      try {
        const updated = await window.DataService.escalateAdminChatReport(m.reportId, {
          isEscalated: nextEscalated,
          internalNotes: m.internalNotesInput,
        });
        m.detail.isEscalated = updated.isEscalated;
        m.detail.internalNotes = updated.internalNotes;
        toast(isToggle ? (updated.isEscalated ? 'Chat report escalated to Student Affairs.' : 'Escalation cleared.') : 'Internal note saved.');
        loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to update escalation/notes.', true);
      } finally {
        m.escalateSubmitting = false;
        rerenderModal();
      }
      return;
    }

    // Execute Chat Anti-Spam Action
    const execChatBtn = e.target.closest('[data-exec-chat-action]');
    if (execChatBtn && adminState.inspectChatModal?.detail) {
      const m = adminState.inspectChatModal;
      const d = m.detail;
      const op = execChatBtn.getAttribute('data-exec-chat-action');
      const actionType = op === 'UNHIDE' ? 'DISMISS' : op;
      const unhideMessage = op === 'UNHIDE';
      const reason = (m.actionReason || '').trim();
      if (!unhideMessage && reason.length < 3) {
        m.error = 'Please enter a moderation reason or click a template chip above.';
        rerenderModal();
        return;
      }

      const currentReportId = d.reportId;
      const wantNext = Boolean(m.saveAndNext);
      const nextCandidate = wantNext
        ? adminState.chatReports.find(
            (r) => r.status === 'PENDING' && r.reportId !== currentReportId
          )
        : null;

      m.submitting = true;
      m.error = '';
      rerenderModal();
      try {
        await window.DataService.actOnChatReport(d.reportId, {
          actionType,
          reason:
            reason ||
            (unhideMessage
              ? 'Reviewed by moderator — false positive cleared'
              : reason),
          durationMinutes: actionType === 'MUTE' ? Number(m.muteMinutes || 60) : undefined,
          deleteMessage: actionType !== 'DISMISS' && Boolean(m.deleteMessage),
          unhideMessage,
        });
        toast(
          unhideMessage
            ? 'Chat message unhidden and restored to room.'
            : `Chat moderation action (${actionType}) applied.`
        );
        await loadActiveTab();
        if (nextCandidate) {
          await openChatInspectorDrawer(nextCandidate.reportId, true);
        } else {
          adminState.inspectChatModal = null;
          rerenderModal();
        }
      } catch (err) {
        m.submitting = false;
        m.error = err?.message || 'Unable to apply chat moderation action.';
        rerenderModal();
      }
      return;
    }

    // Watchlist Actions
    const toggleWlActive = e.target.closest('[data-toggle-watchlist-active]');
    if (toggleWlActive) {
      const ruleId = toggleWlActive.getAttribute('data-toggle-watchlist-active');
      const isActive = toggleWlActive.getAttribute('data-next-active') === 'true';
      const key = `wl-${ruleId}`;
      if (adminState.busyKeys.has(key)) return;
      adminState.busyKeys.add(key);
      rerender();
      try {
        await window.DataService.updateAdminWatchlistRule(ruleId, { isActive });
        toast(isActive ? 'Watchlist rule enabled.' : 'Watchlist rule paused.');
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to update watchlist rule.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
      return;
    }

    const toggleWlMode = e.target.closest('[data-toggle-watchlist-mode]');
    if (toggleWlMode) {
      const ruleId = toggleWlMode.getAttribute('data-toggle-watchlist-mode');
      const actionMode = toggleWlMode.getAttribute('data-next-mode');
      const key = `wl-${ruleId}`;
      if (adminState.busyKeys.has(key)) return;
      adminState.busyKeys.add(key);
      rerender();
      try {
        await window.DataService.updateAdminWatchlistRule(ruleId, { actionMode });
        toast(`Watchlist action switched to ${actionMode}.`);
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to update watchlist mode.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
      return;
    }

    const deleteWlBtn = e.target.closest('[data-delete-watchlist-rule]');
    if (deleteWlBtn) {
      const ruleId = deleteWlBtn.getAttribute('data-delete-watchlist-rule');
      const key = `wl-${ruleId}`;
      if (adminState.busyKeys.has(key)) return;
      adminState.busyKeys.add(key);
      rerender();
      try {
        await window.DataService.deleteAdminWatchlistRule(ruleId);
        toast('Watchlist rule deleted.');
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to delete watchlist rule.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
      return;
    }

    const restoreBtn = e.target.closest('[data-restore-deleted-post]');
    if (restoreBtn) {
      const postId = restoreBtn.getAttribute('data-restore-deleted-post');
      const key = `deleted-${postId}`;
      if (adminState.busyKeys.has(key)) return;
      adminState.busyKeys.add(key);
      rerender();
      try {
        await window.DataService.restoreDeletedPost(postId);
        toast('Post restored to active campus feed.');
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to restore post.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
      return;
    }

    const askPurgeBtn = e.target.closest('[data-ask-purge-post]');
    if (askPurgeBtn) {
      const postId = askPurgeBtn.getAttribute('data-ask-purge-post');
      const post = adminState.deletedPosts.find((p) => p.postId === postId);
      if (post) {
        adminState.purgeConfirmPost = {
          postId,
          preview: post.content,
          authorName: post.author?.fullName || 'Student',
          submitting: false,
        };
        rerenderModal();
      }
      return;
    }

    if (e.target.closest('#confirm-purge-post-btn') && adminState.purgeConfirmPost) {
      const p = adminState.purgeConfirmPost;
      p.submitting = true;
      rerenderModal();
      try {
        await window.DataService.purgeDeletedPost(p.postId);
        adminState.purgeConfirmPost = null;
        toast('Post permanently purged.');
        rerenderModal();
        await loadActiveTab();
      } catch (err) {
        p.submitting = false;
        toast(err?.message || 'Unable to purge post.', true);
        rerenderModal();
      }
      return;
    }

    const reviewAppealBtn = e.target.closest('[data-review-appeal]');
    if (reviewAppealBtn) {
      const appealId = reviewAppealBtn.getAttribute('data-review-appeal');
      const decision = reviewAppealBtn.getAttribute('data-appeal-decision');
      const key = `appeal-${appealId}`;
      if (adminState.busyKeys.has(key)) return;
      adminState.busyKeys.add(key);
      rerender();
      try {
        const reviewNote = (adminState.appealNotes[appealId] || '').trim() || null;
        await window.DataService.reviewAdminAppeal(appealId, {
          status: decision,
          reviewNote,
        });
        toast(
          decision === 'APPROVED'
            ? 'Appeal approved and posting privileges restored.'
            : 'Support appeal declined.'
        );
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to review appeal.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
      return;
    }

    const selectAdminCgBtn = e.target.closest('[data-select-admin-cg-course]');
    if (selectAdminCgBtn) {
      const ac = adminState.academics;
      const courseId = selectAdminCgBtn.getAttribute('data-course-id') || null;
      const code = selectAdminCgBtn.getAttribute('data-course-code') || '';
      const name = selectAdminCgBtn.getAttribute('data-course-name') || '';
      const fromDb = selectAdminCgBtn.getAttribute('data-from-db') === 'true';
      ac.cgSelectedCourse = {
        courseId: courseId || null,
        code,
        name,
        fromDb,
      };
      ac.cgCourseQuery = '';
      ac.cgCourseDropdownOpen = false;
      if (!ac.cgTitleDraft) {
        ac.cgTitleDraft = `${code} - ${name}`;
      }
      rerender();
      return;
    }

    if (e.target.closest('#admin-cg-course-clear')) {
      const ac = adminState.academics;
      ac.cgSelectedCourse = null;
      ac.cgCourseQuery = '';
      ac.cgCourseDropdownOpen = true;
      rerender();
      document.getElementById('admin-cg-course-search')?.focus();
      return;
    }

    if (
      adminState.academics?.cgCourseDropdownOpen &&
      !e.target.closest?.('[data-admin-cg-course-picker]')
    ) {
      adminState.academics.cgCourseDropdownOpen = false;
      const listEl = document.getElementById('admin-cg-course-list');
      if (listEl) listEl.classList.add('hidden');
    }

    const reviewEventBtn = e.target.closest('[data-review-event-proposal]');
    if (reviewEventBtn) {
      const eventId = reviewEventBtn.getAttribute('data-review-event-proposal');
      const decision = reviewEventBtn.getAttribute('data-event-decision');
      const key = `event-req-${eventId}`;
      if (adminState.busyKeys.has(key)) return;
      adminState.busyKeys.add(key);
      rerender();
      try {
        const reviewNote = (adminState.eventNotes[eventId] || '').trim() || null;
        await window.DataService.reviewAdminEvent(eventId, {
          status: decision,
          reviewNote,
        });
        toast(
          decision === 'APPROVED'
            ? 'Event approved and published to the calendar.'
            : 'Event rejected.'
        );
        if (decision === 'APPROVED' && window.DashboardApp?.state) {
          window.DataService.getEvents()
            .then((evs) => {
              window.DashboardApp.state.events = evs || [];
            })
            .catch(() => {});
        }
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to review event.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
      return;
    }

    const reviewClubBtn = e.target.closest('[data-review-club-proposal]');
    if (reviewClubBtn) {
      const requestId = reviewClubBtn.getAttribute('data-review-club-proposal');
      const decision = reviewClubBtn.getAttribute('data-club-decision');
      const key = `club-${requestId}`;
      if (adminState.busyKeys.has(key)) return;
      adminState.busyKeys.add(key);
      rerender();
      try {
        const reviewNote = (adminState.clubNotes[requestId] || '').trim() || null;
        await window.DataService.reviewAdminClubRequest(requestId, {
          status: decision,
          reviewNote,
        });
        toast(
          decision === 'APPROVED'
            ? 'Club proposal approved and club created.'
            : 'Club proposal rejected.'
        );
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to review club proposal.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
      return;
    }

    const restoreUserBtn = e.target.closest('[data-restore-user-posting]');
    if (restoreUserBtn) {
      const userId = restoreUserBtn.getAttribute('data-restore-user-posting');
      const key = `user-${userId}`;
      if (adminState.busyKeys.has(key)) return;
      adminState.busyKeys.add(key);
      rerender();
      try {
        await window.DataService.restoreUserPosting(userId);
        toast('Posting and messaging privileges restored.');
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to restore privileges.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
      return;
    }

    const toggleUserBtn = e.target.closest('[data-toggle-user-active]');
    if (toggleUserBtn) {
      const userId = toggleUserBtn.getAttribute('data-toggle-user-active');
      const nextActive = toggleUserBtn.getAttribute('data-next-active') === 'true';
      const key = `user-${userId}`;
      if (adminState.busyKeys.has(key)) return;
      adminState.busyKeys.add(key);
      rerender();
      try {
        await window.DataService.updateAdminUserStatus(userId, {
          isActive: nextActive,
          reason: nextActive ? 'Account reactivated by admin' : 'Emergency account suspension',
        });
        toast(nextActive ? 'User account reactivated.' : 'User account suspended.');
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to update user status.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
      return;
    }

    if (e.target.closest('#admin-academics-refresh-btn')) {
      await loadAcademics();
      return;
    }

    const reviewCgBtn = e.target.closest('[data-review-course-group-request]');
    if (reviewCgBtn) {
      const requestId = reviewCgBtn.getAttribute('data-review-course-group-request');
      const decision = reviewCgBtn.getAttribute('data-cg-decision');
      const key = `cg-req-${requestId}`;
      if (!requestId || !decision || adminState.busyKeys.has(key)) return;
      adminState.busyKeys.add(key);
      rerender();
      try {
        const ac = adminState.academics;
        const reviewNote = (ac.courseRequestNotes?.[requestId] || '').trim() || null;
        await window.DataService.reviewAdminCourseGroupRequest(requestId, {
          status: decision,
          reviewNote,
        });
        if (ac.courseRequestNotes) delete ac.courseRequestNotes[requestId];
        toast(
          decision === 'APPROVED'
            ? 'Course group request approved and group created.'
            : 'Course group request rejected.'
        );
        await loadActiveTab();
      } catch (err) {
        toast(err?.message || 'Unable to review course group request.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
      return;
    }

    const deleteUserBtn = e.target.closest('[data-delete-admin-user]');
    if (deleteUserBtn) {
      const userId = deleteUserBtn.getAttribute('data-delete-admin-user');
      const key = `user-${userId}`;
      if (!userId || adminState.busyKeys.has(key)) return;
      if (!window.confirm('Permanently delete this user account and revoke access?')) {
        return;
      }
      adminState.busyKeys.add(key);
      rerender();
      try {
        await window.DataService.deleteAdminUser(userId);
        if (adminState.dossierDrawer?.data?.user?.userId === userId) {
          adminState.dossierDrawer = null;
          rerenderModal();
        }
        toast('User account deleted.');
        await loadUsersOnly();
      } catch (err) {
        toast(err?.message || 'Unable to delete user account.', true);
      } finally {
        adminState.busyKeys.delete(key);
        rerender();
      }
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'admin-inspect-reason' && adminState.inspectReportModal) {
      adminState.inspectReportModal.actionReason = e.target.value;
    }
    if (e.target.id === 'admin-report-internal-notes' && adminState.inspectReportModal) {
      adminState.inspectReportModal.internalNotesInput = e.target.value;
    }
    if (e.target.id === 'admin-chat-reason' && adminState.inspectChatModal) {
      adminState.inspectChatModal.actionReason = e.target.value;
    }
    if (e.target.id === 'admin-chat-internal-notes' && adminState.inspectChatModal) {
      adminState.inspectChatModal.internalNotesInput = e.target.value;
    }
    if (e.target.id === 'admin-dossier-reason' && adminState.dossierDrawer) {
      adminState.dossierDrawer.actionReason = e.target.value;
    }
    if (e.target.id === 'admin-bulk-report-reason') {
      adminState.bulkReportReason = e.target.value;
    }
    if (e.target.id === 'admin-bulk-chat-reason') {
      adminState.bulkChatReason = e.target.value;
    }
    if (e.target.id === 'watchlist-pattern-input') {
      adminState.watchlistForm.pattern = e.target.value;
    }
    if (e.target.id === 'watchlist-reason-input') {
      adminState.watchlistForm.reasonLabel = e.target.value;
    }
    if (e.target.id === 'admin-deleted-search') {
      adminState.deletedSearch = e.target.value;
      adminState.deletedPage = 1;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => loadDeletedPosts(), 260);
    }
    if (e.target.id === 'admin-users-search') {
      adminState.usersSearch = e.target.value;
      adminState.usersPage = 1;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => loadUsersOnly(), 260);
    }
    if (e.target.id === 'admin-activity-search') {
      adminState.activitySearch = e.target.value;
      adminState.activityPage = 1;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => loadActivityLogs(), 260);
    }
    if (e.target.id === 'admin-system-search') {
      adminState.systemSearch = e.target.value;
      adminState.systemPage = 1;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => loadSystemLogs(), 260);
    }
    if (e.target.id === 'admin-support-inbox-search') {
      adminState.support.search = e.target.value;
      updateSupportDomSurgically();
    }
    if (e.target.id === 'admin-support-reply-input') {
      adminState.support.replyText = e.target.value;
      const sid = adminState.support.selectedSessionId;
      if (sid) {
        void window.DataService.sendAdminSupportTyping(sid, true).catch(() => {});
        if (runtime.supportTypingTimer) clearTimeout(runtime.supportTypingTimer);
        runtime.supportTypingTimer = setTimeout(() => {
          if (adminState.support.selectedSessionId === sid) {
            void window.DataService.sendAdminSupportTyping(sid, false).catch(() => {});
          }
        }, 2000);
      }
    }
    if (e.target.id === 'support-kb-title-input') {
      adminState.support.kbTitle = e.target.value;
    }
    if (e.target.id === 'support-kb-content-input') {
      adminState.support.kbContent = e.target.value;
    }
    if (e.target.id === 'admin-cg-course-search') {
      const ac = adminState.academics;
      ac.cgCourseQuery = e.target.value;
      ac.cgCourseDropdownOpen = true;
      const listEl = document.getElementById('admin-cg-course-list');
      if (listEl && A.renderAdminCgCourseOptions) {
        listEl.innerHTML = A.renderAdminCgCourseOptions(ac.cgCourseQuery);
        listEl.classList.remove('hidden');
      }
    }
    if (e.target.id === 'admin-cg-title') {
      adminState.academics.cgTitleDraft = e.target.value;
    }
    if (e.target.id === 'admin-cg-semester') {
      adminState.academics.cgSemesterDraft = e.target.value;
    }
    if (e.target.id === 'admin-cg-year') {
      adminState.academics.cgYearDraft = e.target.value;
    }
    if (e.target.id === 'admin-cg-desc') {
      adminState.academics.cgDescDraft = e.target.value;
    }
    if (e.target.id === 'support-kb-search-input') {
      adminState.support.kbSearchQuery = e.target.value;
    }
    const appealNoteId = e.target.getAttribute?.('data-appeal-note');
    if (appealNoteId) {
      adminState.appealNotes[appealNoteId] = e.target.value;
    }
    const clubNoteId = e.target.getAttribute?.('data-club-note');
    if (clubNoteId) {
      adminState.clubNotes[clubNoteId] = e.target.value;
    }
    const eventNoteId = e.target.getAttribute?.('data-event-review-note');
    if (eventNoteId) {
      adminState.eventNotes[eventNoteId] = e.target.value;
    }
    const courseReqNoteId = e.target.getAttribute?.('data-course-req-note');
    if (courseReqNoteId) {
      adminState.academics.courseRequestNotes =
        adminState.academics.courseRequestNotes || {};
      adminState.academics.courseRequestNotes[courseReqNoteId] = e.target.value;
    }
  });

  document.addEventListener('change', (e) => {
    // Checkboxes for bulk selection
    if (e.target.id === 'admin-reports-select-all') {
      adminState.selectedReportIds.clear();
      if (e.target.checked) {
        adminState.reports
          .filter((r) => r.status === 'PENDING')
          .forEach((r) => adminState.selectedReportIds.add(r.reportId));
      }
      rerender();
      return;
    }
    const repCheck = e.target.getAttribute?.('data-select-report');
    if (repCheck) {
      if (e.target.checked) adminState.selectedReportIds.add(repCheck);
      else adminState.selectedReportIds.delete(repCheck);
      rerender();
      return;
    }
    if (e.target.id === 'admin-chat-select-all') {
      adminState.selectedChatReportIds.clear();
      if (e.target.checked) {
        adminState.chatReports
          .filter((r) => r.status === 'PENDING')
          .forEach((r) => adminState.selectedChatReportIds.add(r.reportId));
      }
      rerender();
      return;
    }
    const chatCheck = e.target.getAttribute?.('data-select-chat-report');
    if (chatCheck) {
      if (e.target.checked) adminState.selectedChatReportIds.add(chatCheck);
      else adminState.selectedChatReportIds.delete(chatCheck);
      rerender();
      return;
    }

    if (e.target.id === 'admin-reports-sort') {
      adminState.reportsSort = e.target.value;
      adminState.reportsPage = 1;
      loadReports();
    }
    if (e.target.id === 'admin-reports-status-filter') {
      adminState.reportsStatus = e.target.value;
      adminState.reportsPage = 1;
      loadReports();
    }
    if (e.target.id === 'admin-reports-type-filter') {
      adminState.reportsTargetType = e.target.value;
      adminState.reportsPage = 1;
      loadReports();
    }
    if (e.target.id === 'admin-chat-sort') {
      adminState.chatSort = e.target.value;
      adminState.chatPage = 1;
      loadChatReports();
    }
    if (e.target.id === 'admin-chat-status-filter') {
      adminState.chatStatus = e.target.value;
      adminState.chatPage = 1;
      loadChatReports();
    }
    if (e.target.id === 'admin-appeals-status-filter') {
      adminState.appealsStatus = e.target.value;
      loadClubsAndAppeals();
    }
    if (e.target.id === 'admin-clubs-status-filter') {
      adminState.clubStatus = e.target.value;
      loadClubsAndAppeals();
    }
    if (e.target.id === 'admin-events-status-filter') {
      adminState.eventStatus = e.target.value;
      loadClubsAndAppeals();
    }
    if (e.target.id === 'admin-course-requests-status-filter') {
      adminState.academics.courseRequestsStatus = e.target.value;
      loadAcademics();
    }
    if (e.target.id === 'admin-users-filter') {
      adminState.usersFilter = e.target.value;
      adminState.usersPage = 1;
      loadUsersOnly();
    }
    if (e.target.id === 'admin-activity-source-filter') {
      adminState.activitySource = e.target.value;
      adminState.activityPage = 1;
      loadActivityLogs();
    }
    if (e.target.id === 'admin-activity-action-filter') {
      adminState.activityActionFilter = e.target.value;
      adminState.activityPage = 1;
      loadActivityLogs();
    }
    if (e.target.id === 'admin-activity-range-filter') {
      adminState.activityRange = e.target.value;
      adminState.activityPage = 1;
      loadActivityLogs();
    }
    if (e.target.id === 'admin-system-level-filter') {
      adminState.systemLevel = e.target.value;
      adminState.systemPage = 1;
      loadSystemLogs();
    }
    if (e.target.id === 'admin-system-category-filter') {
      adminState.systemCategory = e.target.value;
      adminState.systemPage = 1;
      loadSystemLogs();
    }
    if (e.target.id === 'admin-system-range-filter') {
      adminState.systemRange = e.target.value;
      adminState.systemPage = 1;
      loadSystemLogs();
    }
    if (e.target.id === 'watchlist-type-select') {
      adminState.watchlistForm.matchType = e.target.value;
    }
    if (e.target.id === 'watchlist-action-select') {
      adminState.watchlistForm.actionMode = e.target.value;
    }
    if (e.target.id === 'admin-inspect-delete-check' && adminState.inspectReportModal) {
      adminState.inspectReportModal.deleteContent = e.target.checked;
    }
    if (e.target.id === 'admin-inspect-save-next' && adminState.inspectReportModal) {
      adminState.inspectReportModal.saveAndNext = e.target.checked;
    }
    if (e.target.id === 'admin-inspect-mute-mins' && adminState.inspectReportModal) {
      adminState.inspectReportModal.muteMinutes = Number(e.target.value);
    }
    if (e.target.id === 'admin-chat-delete-check' && adminState.inspectChatModal) {
      adminState.inspectChatModal.deleteMessage = e.target.checked;
    }
    if (e.target.id === 'admin-chat-save-next' && adminState.inspectChatModal) {
      adminState.inspectChatModal.saveAndNext = e.target.checked;
    }
    if (e.target.id === 'admin-chat-mute-mins' && adminState.inspectChatModal) {
      adminState.inspectChatModal.muteMinutes = Number(e.target.value);
    }
    if (e.target.id === 'support-kb-type-select') {
      adminState.support.kbSourceType = e.target.value;
    }
    if (e.target.id === 'admin-dossier-mute-mins' && adminState.dossierDrawer) {
      adminState.dossierDrawer.muteMinutes = Number(e.target.value);
    }
  });

  // Track horizontal tabs slider scroll, wheel, resize, and drag-to-slide
  document.addEventListener(
    'scroll',
    (e) => {
      if (e.target && e.target.id === 'admin-tabs-scroller') {
        runtime.adminTabsScrollLeft = e.target.scrollLeft;
        updateAdminTabsButtons(e.target);
      }
    },
    true
  );

  document.addEventListener(
    'wheel',
    (e) => {
      const scroller = e.target?.closest?.('#admin-tabs-scroller');
      if (!scroller) return;
      if (scroller.scrollWidth <= scroller.clientWidth + 2) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        scroller.scrollLeft += e.deltaY;
      }
    },
    { passive: false }
  );

  let dragTabsState = null;
  document.addEventListener('mousedown', (e) => {
    const scroller = e.target?.closest?.('#admin-tabs-scroller');
    if (!scroller || e.button !== 0) return;
    if (scroller.scrollWidth <= scroller.clientWidth + 2) return;
    dragTabsState = {
      scroller,
      startX: e.clientX,
      startScrollLeft: scroller.scrollLeft,
      moved: false,
    };
  });

  document.addEventListener('mousemove', (e) => {
    if (!dragTabsState) return;
    const dx = e.clientX - dragTabsState.startX;
    if (!dragTabsState.moved && Math.abs(dx) > 5) {
      dragTabsState.moved = true;
      dragTabsState.scroller.classList.add('is-dragging');
    }
    if (dragTabsState.moved) {
      dragTabsState.scroller.scrollLeft = dragTabsState.startScrollLeft - dx;
    }
  });

  document.addEventListener('mouseup', () => {
    if (!dragTabsState) return;
    dragTabsState.scroller.classList.remove('is-dragging');
    if (dragTabsState.moved) {
      wasDraggingTabs = true;
      setTimeout(() => {
        wasDraggingTabs = false;
      }, 60);
    }
    dragTabsState = null;
  });

  document.addEventListener('focusin', (e) => {
    if (e.target && e.target.id === 'admin-cg-course-search') {
      const ac = adminState.academics;
      ac.cgCourseDropdownOpen = true;
      const listEl = document.getElementById('admin-cg-course-list');
      if (listEl && A.renderAdminCgCourseOptions) {
        listEl.innerHTML = A.renderAdminCgCourseOptions(ac.cgCourseQuery || '');
        listEl.classList.remove('hidden');
      }
    }
  });

  window.addEventListener('resize', () => {
    const scroller = document.getElementById('admin-tabs-scroller');
    if (scroller) updateAdminTabsButtons(scroller);
  });

  };
})();
