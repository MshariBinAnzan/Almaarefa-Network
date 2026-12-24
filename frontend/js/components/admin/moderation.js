(function () {
  const A = window.AdminPanelApp;
  const { escapeHtml, formatShortDate } = window.Validators;
  const {
    adminState,
    toast,
    rerender,
    rerenderModal,
    avatar,
    formatWaitTime,
    getSeverityStripeClass,
    renderSkeletonList,
    renderPaginationBar,
    renderClickableStudentLink,
  } = A;

  async function loadReports() {
    adminState.reportsLoading = true;
    rerender();
    try {
      const res = await window.DataService.getAdminReports({
        status: adminState.reportsStatus,
        targetType: adminState.reportsTargetType,
        sort: adminState.reportsSort,
        grouped: true,
        page: adminState.reportsPage,
        limit: 20,
      });
      adminState.reports = res.items || [];
      adminState.reportsMeta = res.meta || null;
      adminState.selectedReportIds.clear();
    } catch (err) {
      toast(err?.message || 'Unable to load content reports.', true);
    } finally {
      adminState.reportsLoading = false;
      rerender();
    }
  }

  async function loadChatReports() {
    adminState.chatReportsLoading = true;
    rerender();
    try {
      const res = await window.DataService.getAdminChatReports({
        status: adminState.chatStatus,
        sort: adminState.chatSort,
        grouped: true,
        page: adminState.chatPage,
        limit: 20,
      });
      adminState.chatReports = res.items || [];
      adminState.chatMeta = res.meta || null;
      adminState.selectedChatReportIds.clear();
    } catch (err) {
      toast(err?.message || 'Unable to load chat spam reports.', true);
    } finally {
      adminState.chatReportsLoading = false;
      rerender();
    }
  }

  async function loadDeletedPosts() {
    adminState.deletedLoading = true;
    rerender();
    try {
      const res = await window.DataService.getAdminDeletedPosts({
        search: adminState.deletedSearch,
        page: adminState.deletedPage,
        limit: 20,
      });
      adminState.deletedPosts = res.items || [];
      adminState.deletedMeta = res.meta || null;
    } catch (err) {
      toast(err?.message || 'Unable to load deleted posts.', true);
    } finally {
      adminState.deletedLoading = false;
      rerender();
    }
  }


  async function openReportInspectorDrawer(reportId, saveAndNext = false) {
    adminState.inspectReportModal = {
      reportId,
      loading: true,
      detail: null,
      error: '',
      actionReason: '',
      muteMinutes: 60,
      deleteContent: true,
      saveAndNext,
      internalNotesInput: '',
      escalateSubmitting: false,
      submitting: false,
    };
    rerenderModal();
    try {
      const detail = await window.DataService.getAdminReportDetail(reportId);
      if (adminState.inspectReportModal?.reportId === reportId) {
        adminState.inspectReportModal.detail = detail;
        adminState.inspectReportModal.internalNotesInput =
          detail?.internalNotes || '';
        adminState.inspectReportModal.loading = false;
        rerenderModal();
      }
    } catch (err) {
      if (adminState.inspectReportModal) {
        adminState.inspectReportModal.loading = false;
        adminState.inspectReportModal.error =
          err?.message || 'Unable to load report details.';
        rerenderModal();
      }
    }
  }

  async function openChatInspectorDrawer(reportId, saveAndNext = false) {
    adminState.inspectChatModal = {
      reportId,
      loading: true,
      detail: null,
      error: '',
      actionReason: '',
      muteMinutes: 60,
      deleteMessage: true,
      saveAndNext,
      internalNotesInput: '',
      escalateSubmitting: false,
      submitting: false,
    };
    rerenderModal();
    try {
      const detail = await window.DataService.getAdminChatReportDetail(reportId);
      if (adminState.inspectChatModal?.reportId === reportId) {
        adminState.inspectChatModal.detail = detail;
        adminState.inspectChatModal.internalNotesInput =
          detail?.internalNotes || '';
        adminState.inspectChatModal.loading = false;
        rerenderModal();
      }
    } catch (err) {
      if (adminState.inspectChatModal) {
        adminState.inspectChatModal.loading = false;
        adminState.inspectChatModal.error =
          err?.message || 'Unable to load chat report context.';
        rerenderModal();
      }
    }
  }


  function renderReportsTab() {
    const pendingItems = adminState.reports.filter((r) => r.status === 'PENDING');
    const selectedCount = adminState.selectedReportIds.size;
    const allSelected =
      pendingItems.length > 0 &&
      pendingItems.every((r) => adminState.selectedReportIds.has(r.reportId));

    return `
      <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 class="text-sm font-bold text-slate-900">Post &amp; Comment Reports (Grouped by Item)</h2>
            <p class="text-xs text-slate-500">Duplicate reports are grouped per item. Content with 3+ unique reporters is auto-quarantined until reviewed.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select id="admin-reports-sort" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="urgent" ${adminState.reportsSort === 'urgent' ? 'selected' : ''}>Sort: Most Urgent</option>
              <option value="oldest" ${adminState.reportsSort === 'oldest' ? 'selected' : ''}>Sort: Oldest Waiting</option>
              <option value="newest" ${adminState.reportsSort === 'newest' ? 'selected' : ''}>Sort: Newest</option>
            </select>
            <select id="admin-reports-type-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="ALL" ${adminState.reportsTargetType === 'ALL' ? 'selected' : ''}>All Content</option>
              <option value="POST" ${adminState.reportsTargetType === 'POST' ? 'selected' : ''}>Posts Only</option>
              <option value="COMMENT" ${adminState.reportsTargetType === 'COMMENT' ? 'selected' : ''}>Comments Only</option>
            </select>
            <select id="admin-reports-status-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="PENDING" ${adminState.reportsStatus === 'PENDING' ? 'selected' : ''}>Pending</option>
              <option value="ESCALATED" ${adminState.reportsStatus === 'ESCALATED' ? 'selected' : ''}>Escalated</option>
              <option value="RESOLVED" ${adminState.reportsStatus === 'RESOLVED' ? 'selected' : ''}>Resolved</option>
              <option value="DISMISSED" ${adminState.reportsStatus === 'DISMISSED' ? 'selected' : ''}>Dismissed</option>
              <option value="ALL" ${adminState.reportsStatus === 'ALL' ? 'selected' : ''}>All Statuses</option>
            </select>
          </div>
        </div>

        ${
          pendingItems.length > 0
            ? `<div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-surface-2 border border-line text-xs">
                <label class="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input id="admin-reports-select-all" type="checkbox" ${allSelected ? 'checked' : ''} class="rounded border-line" />
                  <span>Select all pending (${pendingItems.length})${selectedCount > 0 ? ` · ${selectedCount} selected` : ''}</span>
                </label>
                ${
                  selectedCount > 0
                    ? `<div class="flex flex-wrap items-center gap-2">
                        <input id="admin-bulk-report-reason" type="text" value="${escapeHtml(adminState.bulkReportReason)}" placeholder="Bulk action reason…" class="text-xs bg-surface-1 border border-line rounded-lg px-2.5 py-1.5 w-56 outline-none focus:border-brand-500" />
                        <button type="button" data-bulk-report-action="DISMISS" ${adminState.bulkReportsBusy ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg border border-line bg-surface-1 hover:bg-surface-3 text-slate-700 font-semibold cursor-pointer disabled:opacity-60">Dismiss Selected</button>
                        <button type="button" data-bulk-report-action="DELETE_CONTENT" ${adminState.bulkReportsBusy ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg bg-red-600 hover:bg-red-700 text-inverse font-semibold cursor-pointer disabled:opacity-60">Delete Selected</button>
                      </div>`
                    : ''
                }
              </div>`
            : ''
        }

        ${
          adminState.reportsLoading
            ? renderSkeletonList(3)
            : adminState.reports.length === 0
            ? `<div class="py-10 text-center space-y-2 border border-dashed border-line rounded-xl">
                <i data-lucide="check-circle-2" class="w-8 h-8 text-emerald-600 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">Queue is clear</p>
                <p class="text-xs text-slate-500">No reports match this filter.</p>
              </div>`
            : `<div class="space-y-3">
                ${adminState.reports
                  .map((r) => {
                    const isComment = r.targetType === 'COMMENT' && r.comment;
                    const targetText = isComment ? r.comment.content : r.post?.content || '';
                    const breakdown =
                      Array.isArray(r.reasonBreakdown) && r.reasonBreakdown.length
                        ? r.reasonBreakdown
                        : [{ reason: r.reason, count: 1 }];
                    const reportersCount = r.reporters?.length || r.uniqueReporterCount || 1;
                    const wait = r.status === 'PENDING' ? formatWaitTime(r.reportedAt) : null;
                    const checked = adminState.selectedReportIds.has(r.reportId);
                    return `
                      <div class="p-4 rounded-xl bg-surface-2 border border-line ${getSeverityStripeClass(r)} flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div class="flex items-start gap-3 min-w-0 flex-1">
                          ${
                            r.status === 'PENDING'
                              ? `<input type="checkbox" data-select-report="${escapeHtml(r.reportId)}" ${checked ? 'checked' : ''} aria-label="Select report" class="mt-1 rounded border-line cursor-pointer shrink-0" />`
                              : ''
                          }
                          <div class="shrink-0 mt-0.5">${avatar(r.offender, 'sm')}</div>
                          <div class="min-w-0 space-y-1.5 flex-1">
                            <div class="flex flex-wrap items-center gap-1.5">
                              <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                                isComment
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : 'bg-brand-50 text-brand-700 border-brand-200'
                              }">${isComment ? 'Comment' : 'Post'}</span>
                              ${breakdown
                                .map(
                                  (b) =>
                                    `<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">${escapeHtml(b.reason)}${b.count > 1 ? ` ×${b.count}` : ''}</span>`
                                )
                                .join('')}
                              ${
                                r.isQuarantined
                                  ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                                      <i data-lucide="shield-ban" class="w-3 h-3"></i>
                                      Quarantined
                                    </span>`
                                  : ''
                              }
                              ${
                                r.isEscalated
                                  ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                                      <i data-lucide="shield-alert" class="w-3 h-3"></i>
                                      Escalated
                                    </span>`
                                  : ''
                              }
                              ${
                                r.isHighPriority
                                  ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-gold-50 text-gold-700 border border-gold-200">
                                      <i data-lucide="flame" class="w-3 h-3"></i>
                                      High Priority (${r.uniqueReporterCount})
                                    </span>`
                                  : ''
                              }
                              ${
                                wait
                                  ? `<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                      wait.isCritical
                                        ? 'bg-red-50 text-red-700 border-red-200'
                                        : wait.isWarning
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-surface-1 text-slate-600 border-line'
                                    }">${escapeHtml(wait.label)}</span>`
                                  : `<span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-600">${escapeHtml(r.status)}</span>`
                              }
                            </div>
                            <p dir="auto" class="text-sm font-semibold text-slate-900 line-clamp-2">“${escapeHtml(targetText)}”</p>
                            <p class="text-[11px] text-slate-500">
                              Author: ${renderClickableStudentLink(r.offender, r.post?.authorName || 'Student')}
                              ${r.offender?.departmentCode ? `<span class="text-[10px] font-semibold text-slate-500">(${escapeHtml(r.offender.departmentCode)})</span>` : ''}
                              · Reported by <strong class="text-slate-700">${reportersCount > 1 ? `${reportersCount} reporters` : escapeHtml(r.reporter?.fullName || 'Student')}</strong>
                              · ${formatShortDate(r.reportedAt)}
                            </p>
                          </div>
                        </div>
                        <div class="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            data-inspect-report="${escapeHtml(r.reportId)}"
                            class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer transition-colors shadow-sm"
                          >
                            <i data-lucide="panel-right-open" class="w-3.5 h-3.5"></i>
                            <span>Inspect Report</span>
                          </button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }

        ${renderPaginationBar('reports', adminState.reportsMeta)}
      </div>
    `;
  }

  function renderChatReportsTab() {
    const pendingItems = adminState.chatReports.filter((r) => r.status === 'PENDING');
    const selectedCount = adminState.selectedChatReportIds.size;
    const allSelected =
      pendingItems.length > 0 &&
      pendingItems.every((r) => adminState.selectedChatReportIds.has(r.reportId));

    return `
      <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 class="text-sm font-bold text-slate-900">Group &amp; Chat Anti-Spam Moderation (Grouped)</h2>
            <p class="text-xs text-slate-500">Inspect flagged messages alongside surrounding chat context. Messages with 3+ reports auto-hide until reviewed.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select id="admin-chat-sort" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="urgent" ${adminState.chatSort === 'urgent' ? 'selected' : ''}>Sort: Most Urgent</option>
              <option value="oldest" ${adminState.chatSort === 'oldest' ? 'selected' : ''}>Sort: Oldest Waiting</option>
              <option value="newest" ${adminState.chatSort === 'newest' ? 'selected' : ''}>Sort: Newest</option>
            </select>
            <select id="admin-chat-status-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="PENDING" ${adminState.chatStatus === 'PENDING' ? 'selected' : ''}>Pending</option>
              <option value="ESCALATED" ${adminState.chatStatus === 'ESCALATED' ? 'selected' : ''}>Escalated</option>
              <option value="RESOLVED" ${adminState.chatStatus === 'RESOLVED' ? 'selected' : ''}>Resolved</option>
              <option value="DISMISSED" ${adminState.chatStatus === 'DISMISSED' ? 'selected' : ''}>Dismissed</option>
              <option value="ALL" ${adminState.chatStatus === 'ALL' ? 'selected' : ''}>All Statuses</option>
            </select>
          </div>
        </div>

        ${
          pendingItems.length > 0
            ? `<div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-surface-2 border border-line text-xs">
                <label class="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input id="admin-chat-select-all" type="checkbox" ${allSelected ? 'checked' : ''} class="rounded border-line" />
                  <span>Select all pending (${pendingItems.length})${selectedCount > 0 ? ` · ${selectedCount} selected` : ''}</span>
                </label>
                ${
                  selectedCount > 0
                    ? `<div class="flex flex-wrap items-center gap-2">
                        <input id="admin-bulk-chat-reason" type="text" value="${escapeHtml(adminState.bulkChatReason)}" placeholder="Bulk action reason…" class="text-xs bg-surface-1 border border-line rounded-lg px-2.5 py-1.5 w-56 outline-none focus:border-brand-500" />
                        <button type="button" data-bulk-chat-action="DISMISS" ${adminState.bulkChatBusy ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg border border-line bg-surface-1 hover:bg-surface-3 text-slate-700 font-semibold cursor-pointer disabled:opacity-60">Dismiss Selected</button>
                        <button type="button" data-bulk-chat-action="DELETE_MESSAGE" ${adminState.bulkChatBusy ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg bg-red-600 hover:bg-red-700 text-inverse font-semibold cursor-pointer disabled:opacity-60">Delete Selected</button>
                      </div>`
                    : ''
                }
              </div>`
            : ''
        }

        ${
          adminState.chatReportsLoading
            ? renderSkeletonList(3)
            : adminState.chatReports.length === 0
            ? `<div class="py-10 text-center space-y-2 border border-dashed border-line rounded-xl">
                <i data-lucide="message-square-check" class="w-8 h-8 text-emerald-600 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">No chat spam reports</p>
                <p class="text-xs text-slate-500">Course and club chats are clean.</p>
              </div>`
            : `<div class="space-y-3">
                ${adminState.chatReports
                  .map((r) => {
                    const breakdown =
                      Array.isArray(r.reasonBreakdown) && r.reasonBreakdown.length
                        ? r.reasonBreakdown
                        : [{ reason: r.reason, count: 1 }];
                    const reportersCount = r.reporters?.length || r.uniqueReporterCount || 1;
                    const wait = r.status === 'PENDING' ? formatWaitTime(r.reportedAt) : null;
                    const checked = adminState.selectedChatReportIds.has(r.reportId);
                    return `
                      <div class="p-4 rounded-xl bg-surface-2 border border-line ${getSeverityStripeClass(r)} flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div class="flex items-start gap-3 min-w-0 flex-1">
                          ${
                            r.status === 'PENDING'
                              ? `<input type="checkbox" data-select-chat-report="${escapeHtml(r.reportId)}" ${checked ? 'checked' : ''} aria-label="Select chat report" class="mt-1 rounded border-line cursor-pointer shrink-0" />`
                              : ''
                          }
                          <div class="shrink-0 mt-0.5">${avatar(r.offender, 'sm')}</div>
                          <div class="min-w-0 space-y-1.5 flex-1">
                            <div class="flex flex-wrap items-center gap-1.5">
                              <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border bg-teal-50 text-teal-700 border-teal-200">
                                ${r.roomType === 'club' ? 'Club Chat' : 'Course Chat'} · ${escapeHtml(r.roomTitle)}
                              </span>
                              ${breakdown
                                .map(
                                  (b) =>
                                    `<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">${escapeHtml(b.reason)}${b.count > 1 ? ` ×${b.count}` : ''}</span>`
                                )
                                .join('')}
                              ${
                                r.isQuarantined
                                  ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                                      <i data-lucide="shield-ban" class="w-3 h-3"></i>
                                      Quarantined
                                    </span>`
                                  : ''
                              }
                              ${
                                r.isEscalated
                                  ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                                      <i data-lucide="shield-alert" class="w-3 h-3"></i>
                                      Escalated
                                    </span>`
                                  : ''
                              }
                              ${
                                r.isHighPriority
                                  ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-gold-50 text-gold-700 border border-gold-200">
                                      <i data-lucide="flame" class="w-3 h-3"></i>
                                      High Priority (${r.uniqueReporterCount})
                                    </span>`
                                  : ''
                              }
                              ${
                                wait
                                  ? `<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                      wait.isCritical
                                        ? 'bg-red-50 text-red-700 border-red-200'
                                        : wait.isWarning
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-surface-1 text-slate-600 border-line'
                                    }">${escapeHtml(wait.label)}</span>`
                                  : `<span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-600">${escapeHtml(r.status)}</span>`
                              }
                            </div>
                            <p dir="auto" class="text-sm font-semibold text-slate-900 line-clamp-2">“${escapeHtml(r.message?.content || '(Attachment)')}”</p>
                            <p class="text-[11px] text-slate-500">
                              Sender: ${renderClickableStudentLink(r.offender, 'Student')}
                              (${r.offender?.warningsCount || 0} warning(s)${r.offender?.isPostingRestricted ? ' · Restricted' : ''})
                              · Reported by <strong class="text-slate-700">${reportersCount > 1 ? `${reportersCount} members` : escapeHtml(r.reporter?.fullName || 'Student')}</strong>
                              · ${formatShortDate(r.reportedAt)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          data-inspect-chat-report="${escapeHtml(r.reportId)}"
                          class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer transition-colors shrink-0 shadow-sm"
                        >
                          <i data-lucide="panel-right-open" class="w-3.5 h-3.5"></i>
                          <span>Inspect Context</span>
                        </button>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }

        ${renderPaginationBar('chat', adminState.chatMeta)}
      </div>
    `;
  }

  function renderDeletedPostsTab() {
    return `
      <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-sm font-bold text-slate-900">Deleted Posts Vault (Soft Delete)</h2>
            <p class="text-xs text-slate-500">Audit all removed posts (by authors, club leaders, or moderators) with full restore or permanent purge controls.</p>
          </div>
          <div class="relative w-full sm:w-72">
            <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            <input
              id="admin-deleted-search"
              type="search"
              value="${escapeHtml(adminState.deletedSearch)}"
              placeholder="Search deleted content or author…"
              class="w-full ps-8 pe-3 py-2 text-xs rounded-xl border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none"
            />
          </div>
        </div>

        ${
          adminState.deletedLoading
            ? renderSkeletonList(3)
            : adminState.deletedPosts.length === 0
            ? `<div class="py-10 text-center space-y-2 border border-dashed border-line rounded-xl">
                <i data-lucide="archive" class="w-8 h-8 text-slate-400 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">No soft-deleted posts found</p>
                <p class="text-xs text-slate-500">Deleted posts remain auditable here until restored or purged.</p>
              </div>`
            : `<div class="space-y-3">
                ${adminState.deletedPosts
                  .map((p) => {
                    const busy = adminState.busyKeys.has(`deleted-${p.postId}`);
                    return `
                      <div class="p-4 rounded-xl bg-surface-2 border border-line space-y-3">
                        <div class="flex flex-wrap items-start justify-between gap-3">
                          <div class="flex items-center gap-2.5 min-w-0">
                            ${avatar(p.author, 'sm')}
                            <div class="min-w-0">
                              <div class="flex flex-wrap items-center gap-1.5">
                                ${renderClickableStudentLink(p.author, 'Student')}
                                <span class="text-[11px] text-slate-500">@${escapeHtml(p.author?.username || 'student')}</span>
                                <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-600">${escapeHtml(p.postType)}</span>
                              </div>
                              <p class="text-[11px] text-slate-500">
                                Posted ${formatShortDate(p.createdAt)} · Deleted ${p.deletedAt ? formatShortDate(p.deletedAt) : 'recently'}
                              </p>
                            </div>
                          </div>
                          <div class="text-[11px] px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold">
                            Deleted by: ${escapeHtml(p.deletedBy ? `${p.deletedBy.fullName} (${p.deletedBy.role})` : 'System')}
                          </div>
                        </div>

                        <p dir="auto" class="text-sm text-slate-800 whitespace-pre-line break-words bg-surface-1 rounded-xl p-3 border border-line">${escapeHtml(p.content)}</p>

                        ${
                          p.attachments?.length
                            ? `<div class="flex flex-wrap gap-2">
                                ${p.attachments
                                  .map(
                                    (att) =>
                                      `<span class="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg bg-surface-1 border border-line text-slate-700">
                                        <i data-lucide="paperclip" class="w-3 h-3 text-brand-600"></i>
                                        ${escapeHtml(att.name)}
                                      </span>`
                                  )
                                  .join('')}
                              </div>`
                            : ''
                        }

                        <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <p class="text-xs text-slate-600">
                            <strong>Reason:</strong> ${escapeHtml(p.deletionReason || 'No reason recorded')}
                          </p>
                          <div class="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              data-restore-deleted-post="${escapeHtml(p.postId)}"
                              ${busy ? 'disabled' : ''}
                              class="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer transition-colors"
                            >
                              <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                              <span>Restore Post</span>
                            </button>
                            <button
                              type="button"
                              data-ask-purge-post="${escapeHtml(p.postId)}"
                              ${busy ? 'disabled' : ''}
                              class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer transition-colors"
                            >
                              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                              <span>Purge Forever</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }

        ${renderPaginationBar('deleted', adminState.deletedMeta)}
      </div>
    `;
  }


  Object.assign(A, {
    loadReports,
    loadChatReports,
    loadDeletedPosts,
    openReportInspectorDrawer,
    openChatInspectorDrawer,
    renderReportsTab,
    renderChatReportsTab,
    renderDeletedPostsTab,
  });
})();
