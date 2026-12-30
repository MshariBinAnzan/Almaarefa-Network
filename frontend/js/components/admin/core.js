(function () {
  const A = (window.AdminPanelApp = window.AdminPanelApp || {});

  const { escapeHtml, formatShortDate } = window.Validators;

  const POLICY_REASON_CHIPS = [
    'Abusive language — Student Conduct Policy',
    'Commercial spam / unauthorized promotion',
    'Off-topic course chat flooding',
    'Academic integrity / exam leak',
    'False report — no policy violation',
  ];

  const adminState = {
    activeTab: 'overview', // overview | reports | chat | deleted | clubs_appeals | users | watchlist | data_logs | academics | support
    loading: false,
    stats: null,
    baselinePendingTotal: null,
    newItemsAvailable: 0,

    // Tab 1: Content Reports
    reportsStatus: 'PENDING',
    reportsTargetType: 'ALL',
    reportsSort: 'urgent',
    reportsPage: 1,
    reportsMeta: null,
    reports: [],
    reportsLoading: false,
    selectedReportIds: new Set(),
    bulkReportReason: 'Confirmed policy violation (bulk moderation)',
    bulkReportsBusy: false,
    inspectReportModal: null, // { reportId, loading, detail, error, actionReason, muteMinutes, deleteContent, saveAndNext, internalNotesInput, escalateSubmitting, submitting }

    // Tab 2: Chat Anti-Spam
    chatStatus: 'PENDING',
    chatSort: 'urgent',
    chatPage: 1,
    chatMeta: null,
    chatReports: [],
    chatReportsLoading: false,
    selectedChatReportIds: new Set(),
    bulkChatReason: 'Course/club chat spam cleanup (bulk moderation)',
    bulkChatBusy: false,
    inspectChatModal: null, // { reportId, loading, detail, error, actionReason, muteMinutes, deleteMessage, saveAndNext, internalNotesInput, escalateSubmitting, submitting }

    // Tab 3: Deleted Posts Vault
    deletedSearch: '',
    deletedPage: 1,
    deletedMeta: null,
    deletedPosts: [],
    deletedLoading: false,
    purgeConfirmPost: null,

    // Tab 4: Club Requests, Event Approvals & Support Appeals
    clubStatus: 'PENDING',
    clubRequests: [],
    clubRequestsLoading: false,
    clubNotes: {},
    eventStatus: 'PENDING',
    eventRequests: [],
    eventRequestsLoading: false,
    eventNotes: {},
    appealsStatus: 'PENDING',
    appeals: [],
    appealsLoading: false,
    appealNotes: {},

    // Tab 5: Users
    usersFilter: 'ALL',
    usersSearch: '',
    usersPage: 1,
    usersMeta: null,
    users: [],
    usersLoading: false,

    // Student Moderation Dossier Drawer
    dossierDrawer: null, // { userId, loading, data, error, activeSubTab, actionReason, muteMinutes, submitting }

    // Tab 6: Watchlist
    watchlistRules: [],
    watchlistLoading: false,
    watchlistForm: {
      pattern: '',
      matchType: 'KEYWORD',
      actionMode: 'FLAG',
      reasonLabel: 'WATCHLIST_MATCH',
      submitting: false,
    },

    // Tab 7: Data & Logs
    dataLogsSubTab: 'overview', // overview | activity | system
    analyticsRange: '30d',
    analytics: null,
    analyticsLoading: false,
    activitySource: 'ALL',
    activityActionFilter: 'ALL',
    activityRange: '30d',
    activitySearch: '',
    activityPage: 1,
    activityMeta: null,
    activityLogs: [],
    activityLoading: false,
    systemLevel: 'ALL',
    systemCategory: 'ALL',
    systemRange: '30d',
    systemSearch: '',
    systemPage: 1,
    systemMeta: null,
    systemLogs: [],
    systemLoading: false,
    pruningSystemLogs: false,

    // Tab 8: AI Technical Support Control Center
    support: {
      subTab: 'inbox', // inbox | kb
      streamStatus: 'connecting',
      soundEnabled: true,
      agentName: 'Campus Technical Support',
      aiInfo: {},
      kbStats: { documentCount: 0, chunkCount: 0, embeddingModels: [] },
      sessions: [],
      loading: false,
      stateFilter: 'ALL',
      search: '',
      selectedSessionId: null,
      mobileShowChat: false,
      messagesBySession: {},
      botTypingSessions: {},
      replyText: '',
      suggestBusy: false,
      actionBusy: false,
      deleteConfirmSessionId: null,
      documents: [],
      docsLoading: false,
      kbTitle: '',
      kbSourceType: 'markdown',
      kbContent: '',
      kbBusy: false,
      kbSearchQuery: '',
      kbSearchBusy: false,
      kbSearchResults: null,
    },

    academics: {
      loading: false,
      error: null,
      departments: [],
      courses: [],
      classGroups: [],
      courseRequestsStatus: 'PENDING',
      courseRequests: [],
      courseRequestsLoading: false,
      courseRequestNotes: {},
      cgCourseQuery: '',
      cgCourseDropdownOpen: false,
      cgSelectedCourse: null,
      cgTitleDraft: '',
      cgSemesterDraft: 'Fall',
      cgYearDraft: new Date().getFullYear(),
      cgDescDraft: '',
      submitting: false,
    },

    busyKeys: new Set(),
  };


  const runtime = {
    pollIntervalId: null,
    supportStreamSub: null,
    supportTypingTimer: null,
    adminTabsScrollLeft: 0,
    shouldRevealActiveTab: true,
  };

  function toast(msg, isErr = false) {
    window.DashboardHelpers?.showToast?.(msg, isErr);
  }

  function rerender() {
    window.DashboardHelpers?.renderShell?.();
  }

  function rerenderModal() {
    window.DashboardHelpers?.renderModal?.();
  }

  function avatar(userLike, size = 'sm') {
    return window.UserAvatar.render(userLike || {}, size);
  }

  function formatDurationLabel(mins) {
    if (mins >= 1440) return `${Math.round(mins / 1440)} day(s)`;
    if (mins >= 60) return `${Math.round(mins / 60)} hour(s)`;
    return `${mins} min`;
  }

  function formatWaitTime(isoDate) {
    if (!isoDate) return null;
    const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
    const mins = Math.floor(diffMs / 60000);
    const hours = Math.floor(mins / 60);
    const days = Math.floor(hours / 24);
    let label = '';
    if (days >= 1) label = `${days}d waiting`;
    else if (hours >= 1) label = `${hours}h waiting`;
    else label = `${Math.max(1, mins)}m waiting`;
    return {
      label,
      isCritical: hours >= 72,
      isWarning: hours >= 24 && hours < 72,
    };
  }

  function getSeverityStripeClass(item) {
    if (item?.isQuarantined) return 'severity-stripe-critical';
    if (item?.isEscalated) return 'severity-stripe-escalated';
    if (item?.isHighPriority) return 'severity-stripe-high';
    return 'severity-stripe-normal';
  }

  function parseAuditDetails(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : { note: String(raw) };
    } catch {
      return { note: String(raw) };
    }
  }

  function formatAuditActionLabel(actionType) {
    return String(actionType || 'ACTION')
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }

  function renderSkeletonList(count = 3) {
    return `
      <div class="space-y-3" aria-hidden="true">
        ${Array.from({ length: count })
          .map(
            () => `
          <div class="p-4 rounded-xl bg-surface-2 border border-line space-y-2.5">
            <div class="flex items-center gap-2">
              <div class="admin-skeleton h-5 w-16 rounded-full"></div>
              <div class="admin-skeleton h-5 w-24 rounded-full"></div>
              <div class="admin-skeleton h-5 w-20 rounded-full"></div>
            </div>
            <div class="admin-skeleton h-4 w-3/4 rounded-lg"></div>
            <div class="admin-skeleton h-3 w-1/2 rounded-lg"></div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  function renderPaginationBar(pageKey, meta) {
    if (!meta || Number(meta.totalPages || 1) <= 1) return '';
    const page = Number(meta.page || 1);
    const totalPages = Number(meta.totalPages || 1);
    const totalCount = Number(meta.totalCount || 0);
    return `
      <div class="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-line text-xs">
        <span class="text-slate-500">
          Page <strong class="text-slate-900">${page}</strong> of <strong class="text-slate-900">${totalPages}</strong> · ${totalCount} total items
        </span>
        <div class="flex items-center gap-2">
          <button
            type="button"
            data-admin-page-key="${escapeHtml(pageKey)}"
            data-admin-page-num="${page - 1}"
            ${page <= 1 ? 'disabled' : ''}
            class="px-3 min-h-8 rounded-lg border border-line bg-surface-2 hover:bg-surface-3 disabled:opacity-45 text-slate-700 font-semibold cursor-pointer"
          >
            Previous
          </button>
          <button
            type="button"
            data-admin-page-key="${escapeHtml(pageKey)}"
            data-admin-page-num="${page + 1}"
            ${page >= totalPages ? 'disabled' : ''}
            class="px-3 min-h-8 rounded-lg border border-line bg-surface-2 hover:bg-surface-3 disabled:opacity-45 text-slate-700 font-semibold cursor-pointer"
          >
            Next
          </button>
        </div>
      </div>
    `;
  }

  function renderPolicyChips(targetAttr) {
    return `
      <div class="space-y-1.5">
        <p class="text-[11px] font-semibold text-slate-500">1-Click Policy Templates (or press keys 1–5):</p>
        <div class="flex flex-wrap gap-1.5">
          ${POLICY_REASON_CHIPS.map(
            (chip, idx) => `
            <button
              type="button"
              ${targetAttr}="${escapeHtml(chip)}"
              class="text-[11px] font-medium px-2.5 py-1 rounded-full border border-line bg-surface-2 hover:bg-brand-50 hover:border-brand-200 hover:text-brand-700 text-slate-700 transition-colors cursor-pointer"
            >
              <span class="opacity-60 me-1">[${idx + 1}]</span>${escapeHtml(chip)}
            </button>
          `
          ).join('')}
        </div>
      </div>
    `;
  }

  function renderClickableStudentLink(userLike, fallback = 'Student') {
    const uid = userLike?.userId;
    const name = escapeHtml(userLike?.fullName || fallback);
    if (!uid) return `<strong class="text-slate-800">${name}</strong>`;
    return `<button type="button" data-open-dossier="${escapeHtml(uid)}" class="font-bold text-brand-700 hover:underline cursor-pointer">${name}</button>`;
  }

  function openPrintableIncident(kind) {
    const isChat = kind === 'chat';
    const d = isChat
      ? adminState.inspectChatModal?.detail
      : adminState.inspectReportModal?.detail;
    if (!d) {
      toast('Report details are not loaded yet.', true);
      return;
    }

    const reporters =
      Array.isArray(d.allReporters) && d.allReporters.length
        ? d.allReporters
        : d.reporter
        ? [{ ...d.reporter, reason: d.reason, description: d.description, reportedAt: d.reportedAt }]
        : [];

    const isComment = !isChat && d.targetType === 'COMMENT' && d.comment;
    const flaggedText = isChat
      ? d.message?.content || '(Attachment)'
      : isComment
      ? d.comment?.content || ''
      : d.post?.content || '';

    const contextHtml =
      isChat && Array.isArray(d.contextMessages)
        ? `
        <h3>Surrounding Chat Context (${escapeHtml(d.roomTitle || '')})</h3>
        <div class="box">
          ${d.contextMessages
            .map(
              (cm) => `
            <div class="msg ${cm.isReportedMessage ? 'flagged' : ''}">
              <div class="meta"><strong>${escapeHtml(cm.senderName)}</strong> (@${escapeHtml(cm.senderUsername)}) · ${escapeHtml(new Date(cm.createdAt).toLocaleString())} ${cm.isReportedMessage ? '· [FLAGGED]' : ''}</div>
              <div>${escapeHtml(cm.content || '(Attachment)')}</div>
            </div>
          `
            )
            .join('')}
        </div>
      `
        : '';

    const win = window.open('', '_blank', 'width=900,height=760');
    if (!win) {
      toast('Please allow pop-ups to print or save the incident report.', true);
      return;
    }

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Almaarefa University — Incident Report ${escapeHtml(d.reportId)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #181d23; margin: 32px; line-height: 1.5; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0b6e7c; padding-bottom: 14px; margin-bottom: 20px; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #0b6e7c; }
    h2 { font-size: 14px; margin: 18px 0 8px; color: #0b6e7c; text-transform: uppercase; letter-spacing: 0.04em; }
    h3 { font-size: 13px; margin: 16px 0 8px; }
    .meta { font-size: 12px; color: #52606d; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .box { border: 1px solid #d9d4cb; border-radius: 8px; padding: 12px; background: #faf8f4; margin-bottom: 12px; }
    .flagged { border-left: 4px solid #dc2626; background: #fef2f2; padding: 8px 10px; border-radius: 6px; margin: 6px 0; }
    .escalated { border-left: 4px solid #7c3aed; background: #f5f3ff; padding: 10px 12px; border-radius: 6px; margin-bottom: 12px; }
    .msg { padding: 6px 10px; border-bottom: 1px solid #e5e7eb; font-size: 12px; }
    .msg:last-child { border-bottom: none; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 6px; }
    th, td { border: 1px solid #d9d4cb; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f3efe7; }
    .sig { margin-top: 32px; display: grid; grid-template-columns: 1fr 1fr; gap: 28px; font-size: 12px; }
    .sig-line { border-top: 1px solid #52606d; padding-top: 6px; margin-top: 28px; }
    @media print { body { margin: 16px; } .no-print { display: none; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Almaarefa University — Campus Moderation Incident Report</h1>
      <div class="meta">Student Affairs &amp; Digital Campus Governance · Generated ${escapeHtml(new Date().toLocaleString(window.I18n?.getLocale?.() || 'en-US'))}</div>
    </div>
    <div style="text-align:right">
      <div class="meta"><strong>Incident ID:</strong> ${escapeHtml(d.reportId)}</div>
      <div class="meta"><strong>Status:</strong> ${escapeHtml(d.status)} ${d.isQuarantined ? '(Auto-Quarantined)' : ''} ${d.isEscalated ? '(Escalated)' : ''}</div>
      <button class="no-print" onclick="window.print()" style="margin-top:8px;padding:6px 12px;background:#0b6e7c;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;">Print / Save PDF</button>
    </div>
  </header>

  ${
    d.isEscalated || d.internalNotes
      ? `<div class="escalated">
          <strong>Student Affairs Escalation ${d.isEscalated ? 'ACTIVE' : 'Note'}:</strong>
          ${d.internalNotes ? `<div style="margin-top:4px;font-size:13px;">${escapeHtml(d.internalNotes)}</div>` : 'Marked for Student Affairs committee review.'}
        </div>`
      : ''
  }

  <div class="grid">
    <div class="box">
      <h2 style="margin-top:0">Subject / Content Author</h2>
      <div><strong>Name:</strong> ${escapeHtml(d.offender?.fullName || 'Student')}</div>
      <div><strong>Username:</strong> @${escapeHtml(d.offender?.username || 'student')}</div>
      <div><strong>Email:</strong> ${escapeHtml(d.offender?.universityEmail || 'N/A')}</div>
      <div><strong>Prior Warnings:</strong> ${Number(d.offender?.warningsCount || 0)} · <strong>Restricted:</strong> ${d.offender?.isPostingRestricted ? 'Yes' : 'No'}</div>
    </div>
    <div class="box">
      <h2 style="margin-top:0">Report Summary</h2>
      <div><strong>Type:</strong> ${isChat ? `Chat Message (${escapeHtml(d.roomTitle || '')})` : isComment ? 'Post Comment' : 'Campus Post'}</div>
      <div><strong>Unique Reporters:</strong> ${Number(d.uniqueReporterCount || reporters.length || 1)} ${d.isHighPriority ? '(High Priority)' : ''}</div>
      <div><strong>Primary Reason:</strong> ${escapeHtml(d.reason)}</div>
      <div><strong>Reported At:</strong> ${escapeHtml(new Date(d.reportedAt).toLocaleString(window.I18n?.getLocale?.() || 'en-US'))}</div>
    </div>
  </div>

  <h2>Flagged Content</h2>
  <div class="flagged">
    <div style="white-space:pre-wrap;font-size:13px;">${escapeHtml(flaggedText)}</div>
  </div>

  ${contextHtml}

  <h2>Reporter Log (${reporters.length})</h2>
  <table>
    <thead>
      <tr><th>Reporter</th><th>Reason</th><th>Details</th><th>Timestamp</th></tr>
    </thead>
    <tbody>
      ${reporters
        .map(
          (rr) => `
        <tr>
          <td>${escapeHtml(rr.fullName || 'Student')} (@${escapeHtml(rr.username || 'student')})</td>
          <td>${escapeHtml(rr.reason || '')}</td>
          <td>${escapeHtml(rr.description || '—')}</td>
          <td>${escapeHtml(rr.reportedAt ? new Date(rr.reportedAt).toLocaleString(window.I18n?.getLocale?.() || 'en-US') : '—')}</td>
        </tr>
      `
        )
        .join('')}
    </tbody>
  </table>

  <h2>Moderation Disposition</h2>
  <div class="box">
    <div><strong>Status:</strong> ${escapeHtml(d.status)}${d.resolutionAction ? ` (${escapeHtml(d.resolutionAction)})` : ''}</div>
    <div><strong>Moderator Note:</strong> ${escapeHtml(d.reviewNote || 'Pending final moderator action')}</div>
    <div><strong>Reviewed At:</strong> ${d.reviewedAt ? escapeHtml(new Date(d.reviewedAt).toLocaleString(window.I18n?.getLocale?.() || 'en-US')) : '—'}</div>
  </div>

  <div class="sig">
    <div class="sig-line">Campus Moderator Signature &amp; Date</div>
    <div class="sig-line">Student Affairs Officer Review &amp; Date</div>
  </div>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  function downloadTextBlob(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csvCell(val) {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  }

  function exportActivityLogsCsv() {
    if (!adminState.activityLogs.length) {
      toast('No moderation or audit log rows available to export.', true);
      return;
    }
    const headers = [
      'Timestamp',
      'Source',
      'Action Type',
      'Target Type',
      'Target ID',
      'Actor Name',
      'Actor Username',
      'Target Student',
      'Status / Expiry',
      'Details',
    ];
    const lines = [
      headers.map(csvCell).join(','),
      ...adminState.activityLogs.map((l) =>
        [
          l.createdAt,
          l.source,
          l.actionType,
          l.targetType,
          l.targetId || '',
          l.actorName || 'Admin',
          l.actorUsername || '',
          l.targetUserName ? `${l.targetUserName} (@${l.targetUsername || ''})` : '',
          l.source === 'SANCTION'
            ? l.isActive
              ? l.expiresAt
                ? `Active until ${l.expiresAt}`
                : 'Active'
              : 'Resolved'
            : 'Recorded',
          l.details || '',
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    downloadTextBlob(
      `almaarefa-moderation-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      lines.join('\r\n'),
      'text/csv;charset=utf-8;'
    );
    toast('Moderation & audit logs CSV exported.');
  }

  function exportSystemLogsCsv() {
    if (!adminState.systemLogs.length) {
      toast('No system or security log rows available to export.', true);
      return;
    }
    const headers = [
      'Timestamp',
      'Level',
      'Category',
      'Event Type',
      'Status Code',
      'Method',
      'Path',
      'Masked IP',
      'Username',
      'Message',
      'Metadata',
    ];
    const lines = [
      headers.map(csvCell).join(','),
      ...adminState.systemLogs.map((l) =>
        [
          l.createdAt,
          l.level,
          l.category,
          l.eventType,
          l.statusCode ?? '',
          l.method || '',
          l.path || '',
          l.maskedIp || '',
          l.username || '',
          l.message || '',
          JSON.stringify(l.metadata || {}),
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    downloadTextBlob(
      `almaarefa-system-security-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      lines.join('\r\n'),
      'text/csv;charset=utf-8;'
    );
    toast('System & security logs CSV exported.');
  }

  function exportAnalyticsJson() {
    if (!adminState.analytics) {
      toast('Analytics data is not loaded yet.', true);
      return;
    }
    downloadTextBlob(
      `almaarefa-campus-analytics-${adminState.analyticsRange}-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(adminState.analytics, null, 2),
      'application/json;charset=utf-8;'
    );
    toast('Campus analytics JSON snapshot downloaded.');
  }

  function openPrintableAnalyticsSummary() {
    const a = adminState.analytics;
    if (!a) {
      toast('Analytics data is not loaded yet.', true);
      return;
    }
    const win = window.open('', '_blank', 'width=940,height=780');
    if (!win) {
      toast('Please allow pop-ups to print or save the analytics summary.', true);
      return;
    }
    const s = a.summary || {};
    const mh = a.moderationHealth || {};
    const st = a.campusEngagement?.storage || {};
    const rangeLabel =
      a.range === 'all' ? 'All Time' : `Last ${String(a.range || '30d').toUpperCase()}`;

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Almaarefa University — Campus Data &amp; Moderation Summary (${escapeHtml(rangeLabel)})</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #181d23; margin: 32px; line-height: 1.5; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0b6e7c; padding-bottom: 14px; margin-bottom: 20px; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #0b6e7c; }
    h2 { font-size: 13px; margin: 20px 0 8px; color: #0b6e7c; text-transform: uppercase; letter-spacing: 0.04em; }
    .meta { font-size: 12px; color: #52606d; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 18px; }
    .card { border: 1px solid #d9d4cb; border-radius: 8px; padding: 12px; background: #faf8f4; }
    .val { font-size: 22px; font-weight: 800; color: #181d23; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 6px; }
    th, td { border: 1px solid #d9d4cb; padding: 6px 8px; text-align: left; }
    th { background: #f3efe7; }
    @media print { body { margin: 16px; } .no-print { display: none; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Almaarefa University — Campus Data &amp; Moderation Summary</h1>
      <div class="meta">Reporting Window: <strong>${escapeHtml(rangeLabel)}</strong> · Generated ${escapeHtml(new Date().toLocaleString(window.I18n?.getLocale?.() || 'en-US'))}</div>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:7px 14px;background:#0b6e7c;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;">Print / Save PDF</button>
  </header>

  <div class="kpis">
    <div class="card"><div class="meta">Total Users</div><div class="val">${Number(s.totalUsers || 0)}</div><div class="meta">+${Number(s.newUsersInRange || 0)} in window</div></div>
    <div class="card"><div class="meta">Posts &amp; Comments</div><div class="val">${Number(s.postsInRange || 0)} / ${Number(s.commentsInRange || 0)}</div><div class="meta">Total: ${Number(s.totalPosts || 0)} posts</div></div>
    <div class="card"><div class="meta">Chat Messages</div><div class="val">${Number(s.chatMessagesInRange || 0)}</div><div class="meta">Total: ${Number(s.totalChatMessages || 0)}</div></div>
    <div class="card"><div class="meta">Moderation Resolution</div><div class="val">${Number(mh.resolutionRatePct ?? 100)}%</div><div class="meta">${Number(mh.pendingReports || 0)} pending · ${Number(mh.restrictedUsers || 0)} restricted</div></div>
  </div>

  <h2>Students by Academic Major (14 Majors)</h2>
  <table>
    <thead><tr><th>Code</th><th>Academic Major</th><th>Students</th><th>New in Period</th></tr></thead>
    <tbody>
      ${(a.studentsByMajor || [])
        .map(
          (m) => `<tr><td>${escapeHtml(m.code)}</td><td>${escapeHtml(m.name)}</td><td>${Number(m.studentCount || 0)}</td><td>+${Number(m.newInRange || 0)}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2>Moderation Health &amp; Storage</h2>
  <div class="card">
    <div><strong>Quarantined Items:</strong> ${Number(mh.quarantinedPosts || 0)} posts, ${Number(mh.quarantinedComments || 0)} comments, ${Number(mh.quarantinedChatMessages || 0)} chat messages</div>
    <div><strong>Active Sanctions:</strong> ${Number(mh.activeMutes || 0)} mutes · ${Number(mh.restrictedUsers || 0)} read-only restrictions · ${Number(mh.pendingAppeals || 0)} pending appeals</div>
    <div><strong>Campus Storage Footprint:</strong> ${Number(st.totalMegabytes || 0)} MB across ${Number(st.totalFiles || 0)} files (${Number(st.courseFilesCount || 0)} course files, ${Number(st.clubFilesCount || 0)} club files)</div>
  </div>
</body>
</html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  function computePendingTotal(stats) {
    return (
      Number(stats?.pendingReports || 0) +
      Number(stats?.pendingChatReports || 0) +
      Number(stats?.pendingAppealsCount || 0) +
      Number(stats?.pendingClubRequests || 0) +
      Number(stats?.pendingEventRequests || 0) +
      Number(stats?.pendingCourseGroupRequests || 0) +
      Number(stats?.waitingSupportCount || 0)
    );
  }

  async function refreshStats(isPoll = false) {
    try {
      const stats = await window.DataService.getAdminStats();
      adminState.stats = stats;
      const pendingTotal = computePendingTotal(stats);
      window.DashboardHelpers?.setAdminPendingCount?.(pendingTotal);
      if (isPoll && adminState.baselinePendingTotal !== null) {
        if (pendingTotal > adminState.baselinePendingTotal) {
          adminState.newItemsAvailable =
            pendingTotal - adminState.baselinePendingTotal;
          rerender();
        }
      } else {
        adminState.baselinePendingTotal = pendingTotal;
        adminState.newItemsAvailable = 0;
      }
    } catch {
      // Keep previous stats
    }
  }

  function startPollingIfNeeded() {
    if (runtime.pollIntervalId) clearInterval(runtime.pollIntervalId);
    runtime.pollIntervalId = setInterval(() => {
      if (!document.getElementById('admin-console-root')) return;
      refreshStats(true);
    }, 60000);
  }


  async function loadOverview() {
    adminState.reportsLoading = true;
    try {
      const [repRes, supRes] = await Promise.all([
        window.DataService.getAdminReports({
          status: 'PENDING',
          sort: 'urgent',
          page: 1,
          limit: 5,
        }).catch(() => null),
        window.DataService.getAdminSupportSessions({ limit: 25 }).catch(
          () => null
        ),
      ]);
      if (repRes) {
        adminState.reports = repRes.items || [];
        adminState.reportsMeta = repRes.meta || null;
      }
      if (supRes) {
        adminState.support.sessions = supRes.sessions || [];
        if (supRes.kbStats) adminState.support.kbStats = supRes.kbStats;
        if (supRes.aiInfo) adminState.support.aiInfo = supRes.aiInfo;
        A.syncSupportPendingStatsFromList();
      }
    } finally {
      adminState.reportsLoading = false;
      rerender();
    }
  }


  function renderKpiStrip() {
    const s = adminState.stats || {};
    const cards = [
      {
        tab: 'reports',
        label: 'Content Reports',
        value: s.pendingReports ?? adminState.reports.length ?? 0,
        icon: 'flag',
        tone: 'text-amber-700 bg-amber-50 border-amber-200',
      },
      {
        tab: 'chat',
        label: 'Chat Spam',
        value: s.pendingChatReports ?? 0,
        icon: 'message-square-warning',
        tone: 'text-red-700 bg-red-50 border-red-200',
      },
      {
        tab: 'reports',
        filterEscalated: true,
        label: 'Escalated',
        value: s.escalatedCount ?? 0,
        icon: 'shield-alert',
        tone: 'text-purple-700 bg-purple-50 border-purple-200',
      },
      {
        tab: 'clubs_appeals',
        label: 'Appeals, Clubs & Events',
        value:
          (s.pendingAppealsCount ?? 0) +
          (s.pendingClubRequests ?? 0) +
          (s.pendingEventRequests ?? 0),
        icon: 'inbox',
        tone: 'text-brand-700 bg-brand-50 border-brand-200',
      },
      {
        tab: 'users',
        label: 'Restricted / Muted',
        value: (s.restrictedUsersCount ?? 0) + (s.activeMutesCount ?? 0),
        icon: 'user-x',
        tone: 'text-gold-700 bg-gold-50 border-gold-200',
      },
      {
        tab: 'watchlist',
        label: 'Watchlist Rules',
        value: s.activeWatchlistRulesCount ?? 0,
        icon: 'eye',
        tone: 'text-emerald-700 bg-emerald-50 border-emerald-200',
      },
      {
        tab: 'support',
        label: 'Tech Support',
        value: s.waitingSupportCount ?? 0,
        icon: 'headset',
        tone: 'text-teal-700 bg-teal-50 border-teal-200',
      },
    ];

    return `
      <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-7 gap-3">
        ${cards
          .map((c) => {
            const active = c.filterEscalated
              ? adminState.activeTab === 'reports' &&
                adminState.reportsStatus === 'ESCALATED'
              : adminState.activeTab === c.tab &&
                !(c.tab === 'reports' && adminState.reportsStatus === 'ESCALATED');
            return `
          <button
            type="button"
            data-admin-tab="${c.tab}"
            ${c.filterEscalated ? 'data-admin-jump-escalated="true"' : ''}
            class="campus-card card-interactive text-start bg-surface-1 rounded-2xl border p-4 cursor-pointer ${
              active ? 'border-brand-500 ring-1 ring-brand-500/30' : 'border-line'
            }"
          >
            <div class="flex items-center justify-between gap-2 mb-2">
              <span class="w-8 h-8 rounded-xl border flex items-center justify-center ${c.tone}">
                <i data-lucide="${c.icon}" class="w-4 h-4"></i>
              </span>
              <span class="text-xl font-extrabold text-slate-900 tabular-nums">${c.value}</span>
            </div>
            <p class="text-xs font-semibold text-slate-600 truncate">${escapeHtml(c.label)}</p>
          </button>
        `;
          })
          .join('')}
      </div>
    `;
  }

  function updateAdminTabsButtons(scroller) {
    if (!scroller) return;
    const prevBtn = document.getElementById('admin-tabs-slide-prev');
    const nextBtn = document.getElementById('admin-tabs-slide-next');
    const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const hasOverflow = maxScroll > 2;

    if (prevBtn) {
      prevBtn.classList.toggle('hidden', !hasOverflow);
      prevBtn.disabled = scroller.scrollLeft <= 2;
    }
    if (nextBtn) {
      nextBtn.classList.toggle('hidden', !hasOverflow);
      nextBtn.disabled = scroller.scrollLeft >= maxScroll - 2;
    }
  }

  function syncAdminTabsSlider() {
    const scroller = document.getElementById('admin-tabs-scroller');
    if (!scroller) return;

    const prevBehavior = scroller.style.scrollBehavior;
    scroller.style.scrollBehavior = 'auto';
    scroller.scrollLeft = runtime.adminTabsScrollLeft;

    if (runtime.shouldRevealActiveTab) {
      const activeBtn = scroller.querySelector(
        `[data-admin-tab="${adminState.activeTab}"]`
      );
      if (activeBtn) {
        const left = activeBtn.offsetLeft;
        const right = left + activeBtn.offsetWidth;
        const viewLeft = scroller.scrollLeft;
        const viewRight = viewLeft + scroller.clientWidth;
        if (left < viewLeft) {
          scroller.scrollLeft = Math.max(0, left - 8);
        } else if (right > viewRight) {
          scroller.scrollLeft = Math.max(0, right - scroller.clientWidth + 8);
        }
        runtime.adminTabsScrollLeft = scroller.scrollLeft;
      }
      runtime.shouldRevealActiveTab = false;
    }

    scroller.style.scrollBehavior = prevBehavior;
    updateAdminTabsButtons(scroller);
  }

  function renderAdminSidebar() {
    const s = adminState.stats || {};
    const groups = [
      {
        title: 'Command Center',
        items: [
          {
            id: 'overview',
            label: 'Overview',
            icon: 'layout-dashboard',
            count: null,
          },
        ],
      },
      {
        title: 'Moderation & Safety',
        items: [
          {
            id: 'reports',
            label: 'Content Reports',
            icon: 'flag',
            count: s.pendingReports,
          },
          {
            id: 'chat',
            label: 'Chat Anti-Spam',
            icon: 'message-square-warning',
            count: s.pendingChatReports,
          },
          {
            id: 'deleted',
            label: 'Deleted Vault',
            icon: 'archive',
            count: s.deletedPostsCount,
          },
          {
            id: 'watchlist',
            label: 'Watchlist Rules',
            icon: 'eye',
            count: s.activeWatchlistRulesCount,
          },
        ],
      },
      {
        title: 'Support & Community',
        items: [
          {
            id: 'support',
            label: 'Live Tech Support',
            icon: 'headset',
            count: s.waitingSupportCount,
          },
          {
            id: 'users',
            label: 'Users & Sanctions',
            icon: 'users',
            count: null,
          },
          {
            id: 'clubs_appeals',
            label: 'Clubs & Appeals',
            icon: 'inbox',
            count:
              (s.pendingClubRequests ?? 0) + (s.pendingAppealsCount ?? 0),
          },
        ],
      },
      {
        title: 'Campus & System',
        items: [
          {
            id: 'academics',
            label: 'Academics',
            icon: 'graduation-cap',
            count: s.pendingCourseGroupRequests ?? null,
          },
          {
            id: 'data_logs',
            label: 'Analytics & Logs',
            icon: 'bar-chart-3',
            count: null,
          },
        ],
      },
    ];

    const flatTabs = groups.flatMap((g) => g.items);

    return `
      <!-- Mobile / Tablet Compact Switcher -->
      <div class="lg:hidden bg-surface-1 rounded-2xl p-1.5 border border-line shadow-sm flex items-center gap-1">
        <button
          type="button"
          id="admin-tabs-slide-prev"
          data-admin-tabs-slide="-1"
          aria-label="Slide tabs left"
          class="shrink-0 w-8 h-9 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-600 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center cursor-pointer"
        >
          <i data-lucide="chevron-left" class="w-4 h-4"></i>
        </button>
        <div id="admin-tabs-scroller" class="admin-tabs-slider flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 px-0.5">
          ${flatTabs
            .map(
              (t) => `
            <button
              type="button"
              data-admin-tab="${t.id}"
              class="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-3 min-h-9 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                adminState.activeTab === t.id
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="${t.icon}" class="w-3.5 h-3.5"></i>
              <span>${t.label}</span>
              ${
                t.count !== null && t.count !== undefined && Number(t.count) > 0
                  ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      adminState.activeTab === t.id
                        ? 'bg-truewhite/20 text-truewhite'
                        : 'bg-gold-50 text-gold-700 border border-gold-200'
                    }">${t.count}</span>`
                  : ''
              }
            </button>
          `
            )
            .join('')}
        </div>
        <button
          type="button"
          id="admin-tabs-slide-next"
          data-admin-tabs-slide="1"
          aria-label="Slide tabs right"
          class="shrink-0 w-8 h-9 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-600 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center cursor-pointer"
        >
          <i data-lucide="chevron-right" class="w-4 h-4"></i>
        </button>
      </div>

      <!-- Desktop Grouped Admin Sidebar -->
      <aside class="hidden lg:block lg:sticky lg:top-28 bg-surface-1 rounded-2xl border border-line shadow-sm p-3 space-y-4">
        ${groups
          .map(
            (g) => `
          <div class="space-y-1">
            <p class="px-3 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">${escapeHtml(g.title)}</p>
            ${g.items
              .map((t) => {
                const active = adminState.activeTab === t.id;
                return `
              <button
                type="button"
                data-admin-tab="${t.id}"
                class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-colors text-start cursor-pointer ${
                  active
                    ? 'nav-active-rail bg-brand-50 text-brand-700 font-semibold'
                    : 'text-slate-600 hover:bg-surface-2 hover:text-slate-900 font-medium'
                }"
              >
                <span class="flex items-center gap-2.5 min-w-0">
                  <i data-lucide="${t.icon}" class="w-4 h-4 shrink-0 ${active ? 'text-brand-600' : 'text-slate-400'}"></i>
                  <span class="truncate">${t.label}</span>
                </span>
                ${
                  t.count !== null && t.count !== undefined && Number(t.count) > 0
                    ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-gold-50 text-gold-700 border border-gold-200 tabular-nums shrink-0">${t.count}</span>`
                    : ''
                }
              </button>
            `;
              })
              .join('')}
          </div>
        `
          )
          .join('')}
      </aside>
    `;
  }

  function renderOverviewTab() {
    const s = adminState.stats || {};
    const pendingReps = (adminState.reports || []).slice(0, 5);
    const waitingSessions = (adminState.support.sessions || []).filter(
      (sess) => sess.state === 'WAITING_FOR_HUMAN'
    );

    return `
      <div class="space-y-5">
        ${renderKpiStrip()}

        <div class="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <!-- Left: Urgent Reports Queue -->
          <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3.5">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h2 class="text-sm font-bold text-slate-900">Needs Attention Now — Reports</h2>
                <p class="text-xs text-slate-500">Highest-priority pending post &amp; comment flags.</p>
              </div>
              <button type="button" data-admin-tab="reports" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer shrink-0">
                Open Queue →
              </button>
            </div>

            ${
              adminState.reportsLoading && pendingReps.length === 0
                ? renderSkeletonList(2)
                : pendingReps.length === 0
                ? `<div class="p-6 rounded-xl bg-surface-2 border border-line text-center text-xs text-slate-500">All clear — no pending content reports right now.</div>`
                : `<div class="space-y-2.5">
                    ${pendingReps
                      .map((r) => {
                        const excerpt =
                          r.targetType === 'COMMENT'
                            ? r.comment?.content
                            : r.post?.content;
                        return `
                        <div class="p-3 rounded-xl bg-surface-2 border border-line flex items-start justify-between gap-3">
                          <div class="min-w-0 space-y-1">
                            <div class="flex flex-wrap items-center gap-1.5">
                              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-700">${escapeHtml(r.targetType)}</span>
                              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">${escapeHtml(r.reason)}</span>
                              ${
                                r.isEscalated
                                  ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-purple-700">Escalated</span>`
                                  : ''
                              }
                            </div>
                            <p class="text-xs text-slate-800 line-clamp-2">${escapeHtml(excerpt || '(Attachment post)')}</p>
                            <p class="text-[11px] text-slate-500">By ${escapeHtml(r.offender?.fullName || 'Student')} · ${formatShortDate(r.reportedAt)}</p>
                          </div>
                          <button type="button" data-inspect-report="${escapeHtml(r.reportId)}" class="px-3 min-h-8 rounded-lg bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold cursor-pointer shrink-0">
                            Inspect
                          </button>
                        </div>
                      `;
                      })
                      .join('')}
                  </div>`
            }
          </div>

          <!-- Right: Live Support Waiting & Quick Jumps -->
          <div class="space-y-5">
            <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3.5">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <h2 class="text-sm font-bold text-slate-900">Live Support Escalations</h2>
                  <p class="text-xs text-slate-500">${waitingSessions.length} waiting for human agent · ${s.waitingSupportCount ?? 0} total queued.</p>
                </div>
                <button type="button" data-admin-tab="support" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer shrink-0">
                  Open Inbox →
                </button>
              </div>
              ${
                waitingSessions.length === 0
                  ? `<div class="p-4 rounded-xl bg-surface-2 border border-line text-center text-xs text-slate-500">No students waiting in the human handoff queue.</div>`
                  : `<div class="space-y-2">
                      ${waitingSessions
                        .slice(0, 4)
                        .map(
                          (sess) => `
                        <div class="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-3">
                          <div class="min-w-0">
                            <p class="text-xs font-bold text-slate-900 truncate">${escapeHtml(sess.visitorName || 'Campus Visitor')}</p>
                            <p class="text-[11px] text-slate-600 truncate">${escapeHtml(sess.escalationReason || 'Requested human support')}</p>
                          </div>
                          <button type="button" data-admin-tab="support" class="px-3 min-h-8 rounded-lg bg-amber-600 hover:bg-amber-700 text-truewhite text-xs font-semibold cursor-pointer shrink-0">
                            Respond
                          </button>
                        </div>
                      `
                        )
                        .join('')}
                    </div>`
              }
            </div>

            <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3">
              <h2 class="text-sm font-bold text-slate-900">Governance Shortcuts</h2>
              <div class="grid grid-cols-2 gap-2.5">
                <button type="button" data-admin-tab="clubs_appeals" class="p-3 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:border-brand-300 text-start cursor-pointer transition-colors">
                  <div class="text-xs font-bold text-slate-900">Clubs, Events &amp; Appeals</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">${(s.pendingClubRequests ?? 0) + (s.pendingEventRequests ?? 0) + (s.pendingAppealsCount ?? 0)} pending reviews</div>
                </button>
                <button type="button" data-admin-tab="users" class="p-3 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:border-brand-300 text-start cursor-pointer transition-colors">
                  <div class="text-xs font-bold text-slate-900">Users &amp; Sanctions</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">${(s.restrictedUsersCount ?? 0) + (s.activeMutesCount ?? 0)} active sanctions</div>
                </button>
                <button type="button" data-admin-tab="academics" class="p-3 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:border-brand-300 text-start cursor-pointer transition-colors">
                  <div class="text-xs font-bold text-slate-900">Academics Setup</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">${
                    (s.pendingCourseGroupRequests ?? 0) > 0
                      ? `${s.pendingCourseGroupRequests} pending group request(s)`
                      : 'Departments, courses & groups'
                  }</div>
                </button>
                <button type="button" data-admin-tab="data_logs" class="p-3 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:border-brand-300 text-start cursor-pointer transition-colors">
                  <div class="text-xs font-bold text-slate-900">Analytics &amp; Logs</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">Campus metrics &amp; audit trail</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderTabsBar() {
    const s = adminState.stats || {};
    const tabs = [
      { id: 'reports', label: 'Post & Comment Reports', count: s.pendingReports },
      { id: 'chat', label: 'Group & Chat Anti-Spam', count: s.pendingChatReports },
      { id: 'deleted', label: 'Deleted Posts', count: s.deletedPostsCount },
      {
        id: 'clubs_appeals',
        label: 'Clubs, Events & Appeals',
        count:
          (s.pendingClubRequests ?? 0) +
          (s.pendingEventRequests ?? 0) +
          (s.pendingAppealsCount ?? 0),
      },
      { id: 'users', label: 'Users', count: null },
      { id: 'watchlist', label: 'Watchlist', count: s.activeWatchlistRulesCount },
      { id: 'data_logs', label: 'Data & Logs', count: null },
      { id: 'academics', label: 'Academics', count: s.pendingCourseGroupRequests ?? null },
      { id: 'support', label: 'AI Technical Support', count: s.waitingSupportCount },
    ];

    return `
      <div class="bg-surface-1 rounded-2xl p-1.5 border border-line shadow-sm flex items-center gap-1">
        <button
          type="button"
          id="admin-tabs-slide-prev"
          data-admin-tabs-slide="-1"
          aria-label="Slide tabs left"
          title="Slide left"
          class="shrink-0 w-8 h-9 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-600 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-colors cursor-pointer"
        >
          <i data-lucide="chevron-left" class="w-4 h-4"></i>
        </button>

        <div id="admin-tabs-scroller" class="admin-tabs-slider flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto pb-1.5 pt-0.5 px-0.5">
          ${tabs
            .map(
              (t) => `
            <button
              type="button"
              data-admin-tab="${t.id}"
              class="inline-flex items-center gap-2 whitespace-nowrap shrink-0 px-3.5 min-h-9 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                adminState.activeTab === t.id
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <span>${t.label}</span>
              ${
                t.count !== null && t.count !== undefined && Number(t.count) > 0
                  ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      adminState.activeTab === t.id
                        ? 'bg-truewhite/20 text-inverse'
                        : 'bg-gold-50 text-gold-700 border border-gold-200'
                    }">${t.count}</span>`
                  : ''
              }
            </button>
          `
            )
            .join('')}
        </div>

        <button
          type="button"
          id="admin-tabs-slide-next"
          data-admin-tabs-slide="1"
          aria-label="Slide tabs right"
          title="Slide right"
          class="shrink-0 w-8 h-9 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-600 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-colors cursor-pointer"
        >
          <i data-lucide="chevron-right" class="w-4 h-4"></i>
        </button>
      </div>
    `;
  }


  Object.assign(A, {
    POLICY_REASON_CHIPS,
    adminState,
    runtime,
    toast,
    rerender,
    rerenderModal,
    avatar,
    formatDurationLabel,
    formatWaitTime,
    getSeverityStripeClass,
    parseAuditDetails,
    formatAuditActionLabel,
    renderSkeletonList,
    renderPaginationBar,
    renderPolicyChips,
    renderClickableStudentLink,
    openPrintableIncident,
    downloadTextBlob,
    csvCell,
    exportActivityLogsCsv,
    exportSystemLogsCsv,
    exportAnalyticsJson,
    openPrintableAnalyticsSummary,
    computePendingTotal,
    refreshStats,
    startPollingIfNeeded,
    loadOverview,
    renderKpiStrip,
    updateAdminTabsButtons,
    syncAdminTabsSlider,
    renderAdminSidebar,
    renderOverviewTab,
    renderTabsBar,
  });
})();
