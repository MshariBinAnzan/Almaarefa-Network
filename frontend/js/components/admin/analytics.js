(function () {
  const A = window.AdminPanelApp;
  const { escapeHtml, formatShortDate } = window.Validators;
  const {
    adminState,
    toast,
    rerender,
    formatDurationLabel,
    parseAuditDetails,
    formatAuditActionLabel,
    renderSkeletonList,
    renderPaginationBar,
    renderClickableStudentLink,
  } = A;

  async function loadAnalytics() {
    adminState.analyticsLoading = true;
    rerender();
    try {
      adminState.analytics = await window.DataService.getAdminAnalytics(
        adminState.analyticsRange
      );
    } catch (err) {
      toast(err?.message || 'Unable to load campus analytics.', true);
    } finally {
      adminState.analyticsLoading = false;
      rerender();
    }
  }

  async function loadActivityLogs() {
    adminState.activityLoading = true;
    rerender();
    try {
      const res = await window.DataService.getAdminActivityLogs({
        source: adminState.activitySource,
        actionType:
          adminState.activityActionFilter === 'ALL'
            ? ''
            : adminState.activityActionFilter,
        range: adminState.activityRange,
        search: adminState.activitySearch,
        page: adminState.activityPage,
        limit: 40,
      });
      adminState.activityLogs = res.items || [];
      adminState.activityMeta = res.meta || null;
    } catch (err) {
      toast(err?.message || 'Unable to load moderation & audit logs.', true);
    } finally {
      adminState.activityLoading = false;
      rerender();
    }
  }

  async function loadSystemLogs() {
    adminState.systemLoading = true;
    rerender();
    try {
      const res = await window.DataService.getAdminSystemLogs({
        level: adminState.systemLevel,
        category: adminState.systemCategory,
        range: adminState.systemRange,
        search: adminState.systemSearch,
        page: adminState.systemPage,
        limit: 40,
      });
      adminState.systemLogs = res.items || [];
      adminState.systemMeta = res.meta || null;
    } catch (err) {
      toast(err?.message || 'Unable to load system & security logs.', true);
    } finally {
      adminState.systemLoading = false;
      rerender();
    }
  }

  function loadDataLogsSubTab() {
    if (adminState.dataLogsSubTab === 'activity') return loadActivityLogs();
    if (adminState.dataLogsSubTab === 'system') return loadSystemLogs();
    return loadAnalytics();
  }


  function renderActivityTrendSvg(points) {
    if (!Array.isArray(points) || points.length === 0) {
      return `<p class="text-xs text-slate-500 py-8 text-center">No activity points recorded in this window.</p>`;
    }

    const w = 720;
    const h = 190;
    const padL = 32;
    const padR = 14;
    const padT = 14;
    const padB = 26;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const maxVal = Math.max(
      4,
      ...points.map((p) => Math.max(p.posts || 0, p.comments || 0, p.chatMessages || 0))
    );
    const stepX = points.length > 1 ? innerW / (points.length - 1) : innerW / 2;

    const toCoords = (key) =>
      points.map((p, idx) => {
        const x = points.length > 1 ? padL + idx * stepX : padL + innerW / 2;
        const y = padT + innerH - ((p[key] || 0) / maxVal) * innerH;
        return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), val: p[key] || 0, date: p.date };
      });

    const postsCoords = toCoords('posts');
    const commentsCoords = toCoords('comments');
    const chatCoords = toCoords('chatMessages');

    const toPolyline = (coords) => coords.map((c) => `${c.x},${c.y}`).join(' ');
    const yTicks = [0, 0.5, 1].map((ratio) => ({
      y: Number((padT + innerH - ratio * innerH).toFixed(1)),
      label: Math.round(ratio * maxVal),
    }));

    const firstDate = points[0].date.slice(5);
    const midDate = points[Math.floor(points.length / 2)].date.slice(5);
    const lastDate = points[points.length - 1].date.slice(5);

    return `
      <div class="w-full overflow-x-auto">
        <svg viewBox="0 0 ${w} ${h}" class="w-full h-48 min-w-[440px]" role="img" aria-label="Daily campus activity trend chart">
          ${yTicks
            .map(
              (tk) => `
            <line x1="${padL}" y1="${tk.y}" x2="${w - padR}" y2="${tk.y}" stroke="currentColor" class="text-slate-300/60" stroke-dasharray="3 3" stroke-width="1" />
            <text x="${padL - 6}" y="${tk.y + 3}" text-anchor="end" font-size="10" fill="currentColor" class="text-slate-400">${tk.label}</text>
          `
            )
            .join('')}

          <polyline fill="none" stroke="#10B981" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${toPolyline(chatCoords)}" />
          <polyline fill="none" stroke="#D99B26" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${toPolyline(commentsCoords)}" />
          <polyline fill="none" stroke="#0E8A9C" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="${toPolyline(postsCoords)}" />

          ${points
            .map((p, idx) => {
              const x = postsCoords[idx].x;
              return `
                <g>
                  <circle cx="${x}" cy="${postsCoords[idx].y}" r="2.8" fill="#0E8A9C"><title>${escapeHtml(p.date)}: ${p.posts} posts</title></circle>
                  <circle cx="${x}" cy="${commentsCoords[idx].y}" r="2.4" fill="#D99B26"><title>${escapeHtml(p.date)}: ${p.comments} comments</title></circle>
                  <circle cx="${x}" cy="${chatCoords[idx].y}" r="2.4" fill="#10B981"><title>${escapeHtml(p.date)}: ${p.chatMessages} chat messages</title></circle>
                </g>
              `;
            })
            .join('')}

          <text x="${padL}" y="${h - 6}" text-anchor="start" font-size="10" fill="currentColor" class="text-slate-400">${escapeHtml(firstDate)}</text>
          <text x="${(padL + (w - padR)) / 2}" y="${h - 6}" text-anchor="middle" font-size="10" fill="currentColor" class="text-slate-400">${escapeHtml(midDate)}</text>
          <text x="${w - padR}" y="${h - 6}" text-anchor="end" font-size="10" fill="currentColor" class="text-slate-400">${escapeHtml(lastDate)}</text>
        </svg>
      </div>
    `;
  }

  function renderDataLogsOverviewSubTab() {
    if (adminState.analyticsLoading && !adminState.analytics) {
      return renderSkeletonList(3);
    }

    const a = adminState.analytics;
    if (!a) {
      return `<div class="campus-card bg-surface-1 rounded-2xl border border-line p-10 text-center text-xs text-slate-500">Analytics data is unavailable right now. Click Refresh to retry.</div>`;
    }

    const s = a.summary || {};
    const mh = a.moderationHealth || {};
    const eng = a.campusEngagement || {};
    const st = eng.storage || {};
    const majors = Array.isArray(a.studentsByMajor) ? a.studentsByMajor : [];
    const maxMajorCount = Math.max(1, ...majors.map((m) => m.studentCount || 0));
    const reasons = Array.isArray(mh.reportsByReason) ? mh.reportsByReason : [];
    const maxReasonCount = Math.max(1, ...reasons.map((r) => r.count || 0));

    return `
      <div class="space-y-4">
        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-xs font-semibold text-slate-500 me-1">Window:</span>
            ${[
              { id: '7d', label: '7 Days' },
              { id: '30d', label: '30 Days' },
              { id: '90d', label: '90 Days' },
              { id: 'all', label: 'All Time' },
            ]
              .map(
                (r) => `
              <button
                type="button"
                data-analytics-range="${r.id}"
                class="px-3 min-h-8 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                  adminState.analyticsRange === r.id
                    ? 'bg-brand-700 text-inverse shadow-xs'
                    : 'bg-surface-2 hover:bg-surface-3 text-slate-700 border border-line'
                }"
              >
                ${r.label}
              </button>
            `
              )
              .join('')}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="print-analytics-btn" class="inline-flex items-center gap-1.5 text-xs font-semibold px-3 min-h-8 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-700 cursor-pointer">
              <i data-lucide="printer" class="w-3.5 h-3.5"></i>
              <span>Print Summary</span>
            </button>
            <button type="button" id="export-analytics-json-btn" class="inline-flex items-center gap-1.5 text-xs font-semibold px-3 min-h-8 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-700 cursor-pointer">
              <i data-lucide="braces" class="w-3.5 h-3.5"></i>
              <span>Export JSON</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="campus-card bg-surface-1 rounded-2xl border border-line p-4 space-y-1">
            <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total Users</p>
            <p class="text-2xl font-extrabold text-slate-900 tabular-nums">${s.totalUsers ?? 0}</p>
            <p class="text-[11px] text-emerald-700 font-semibold">+${s.newUsersInRange ?? 0} in window · ${s.verifiedUsers ?? 0} verified</p>
          </div>
          <div class="campus-card bg-surface-1 rounded-2xl border border-line p-4 space-y-1">
            <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Posts &amp; Comments</p>
            <p class="text-2xl font-extrabold text-slate-900 tabular-nums">${s.postsInRange ?? 0} <span class="text-sm font-semibold text-slate-500">/ ${s.commentsInRange ?? 0}</span></p>
            <p class="text-[11px] text-slate-500">All time: ${s.totalPosts ?? 0} posts · ${s.totalComments ?? 0} comments</p>
          </div>
          <div class="campus-card bg-surface-1 rounded-2xl border border-line p-4 space-y-1">
            <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Chat Messages</p>
            <p class="text-2xl font-extrabold text-slate-900 tabular-nums">${s.chatMessagesInRange ?? 0}</p>
            <p class="text-[11px] text-slate-500">All time: ${s.totalChatMessages ?? 0} messages</p>
          </div>
          <div class="campus-card bg-surface-1 rounded-2xl border border-line p-4 space-y-1">
            <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Communities &amp; RSVPs</p>
            <p class="text-2xl font-extrabold text-slate-900 tabular-nums">${(s.activeClubs ?? 0) + (s.activeCourseGroups ?? 0)}</p>
            <p class="text-[11px] text-slate-500">${s.activeClubs ?? 0} clubs · ${s.activeCourseGroups ?? 0} courses · ${s.totalEventRsvps ?? 0} RSVPs</p>
          </div>
        </div>

        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Campus Activity Trend</h3>
              <p class="text-xs text-slate-500">Daily posts, comments, and course/club chat messages.</p>
            </div>
            <div class="flex items-center gap-3 text-[11px] font-semibold">
              <span class="inline-flex items-center gap-1.5 text-slate-700"><span class="w-2.5 h-2.5 rounded-full" style="background:#0E8A9C"></span>Posts</span>
              <span class="inline-flex items-center gap-1.5 text-slate-700"><span class="w-2.5 h-2.5 rounded-full" style="background:#D99B26"></span>Comments</span>
              <span class="inline-flex items-center gap-1.5 text-slate-700"><span class="w-2.5 h-2.5 rounded-full" style="background:#10B981"></span>Chat</span>
            </div>
          </div>
          ${renderActivityTrendSvg(a.activityTrend)}
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Students by Academic Major (14 Majors)</h3>
              <p class="text-xs text-slate-500">Live distribution and new enrollments across all Almaarefa programs.</p>
            </div>
            <div class="space-y-2 max-h-80 overflow-y-auto pe-1">
              ${majors
                .map((m) => {
                  const pct = Math.round(((m.studentCount || 0) / maxMajorCount) * 100);
                  const majorDisplayName = window.I18n?.translateDepartment
                    ? window.I18n.translateDepartment(m.name, m.code)
                    : m.name;
                  return `
                    <div class="space-y-1">
                      <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="truncate text-slate-800 font-medium">
                          <span data-i18n-skip class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-surface-2 border border-line text-slate-600 me-1">${escapeHtml(m.code)}</span>
                          <span data-i18n-skip>${escapeHtml(majorDisplayName)}</span>
                        </span>
                        <span class="shrink-0 font-bold text-slate-900 tabular-nums">
                          ${m.studentCount}
                          ${m.newInRange > 0 ? `<span class="text-[10px] font-semibold text-emerald-700">+${m.newInRange}</span>` : ''}
                        </span>
                      </div>
                      <div class="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                        <div class="h-full rounded-full bg-brand-700" style="width:${Math.max(pct, m.studentCount > 0 ? 4 : 0)}%"></div>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>

          <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold text-slate-900">Moderation Health &amp; Safety</h3>
                <p class="text-xs text-slate-500">Resolution efficiency, auto-quarantined queue, and active sanctions.</p>
              </div>
              <span class="text-lg font-extrabold text-brand-700 tabular-nums">${mh.resolutionRatePct ?? 100}% resolved</span>
            </div>

            <div class="h-2 rounded-full bg-surface-2 overflow-hidden">
              <div class="h-full rounded-full bg-emerald-600" style="width:${mh.resolutionRatePct ?? 100}%"></div>
            </div>

            <div class="grid grid-cols-3 gap-2 text-center">
              <div class="p-2.5 rounded-xl bg-surface-2 border border-line">
                <p class="text-base font-extrabold text-slate-900 tabular-nums">${(mh.quarantinedPosts ?? 0) + (mh.quarantinedComments ?? 0) + (mh.quarantinedChatMessages ?? 0)}</p>
                <p class="text-[10px] font-semibold text-slate-500">Auto-Quarantined</p>
              </div>
              <div class="p-2.5 rounded-xl bg-surface-2 border border-line">
                <p class="text-base font-extrabold text-slate-900 tabular-nums">${mh.activeMutes ?? 0}</p>
                <p class="text-[10px] font-semibold text-slate-500">Active Mutes</p>
              </div>
              <div class="p-2.5 rounded-xl bg-surface-2 border border-line">
                <p class="text-base font-extrabold text-slate-900 tabular-nums">${mh.restrictedUsers ?? 0}</p>
                <p class="text-[10px] font-semibold text-slate-500">Read-Only Users</p>
              </div>
            </div>

            <div class="space-y-2">
              <p class="text-xs font-bold text-slate-700">Reports by Reason (${mh.totalReportsInRange ?? 0} in window · ${mh.pendingReports ?? 0} open)</p>
              ${
                reasons.length === 0
                  ? `<p class="text-xs text-slate-500 py-2">No reports recorded in this time window.</p>`
                  : reasons
                      .map((r) => {
                        const pct = Math.round(((r.count || 0) / maxReasonCount) * 100);
                        return `
                          <div class="space-y-1">
                            <div class="flex items-center justify-between text-xs">
                              <span class="font-semibold text-slate-700">${escapeHtml(r.reason)}</span>
                              <span class="font-bold text-slate-900 tabular-nums">${r.count}</span>
                            </div>
                            <div class="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                              <div class="h-full rounded-full bg-gold-500" style="width:${Math.max(pct, 6)}%"></div>
                            </div>
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3">
            <h3 class="text-sm font-bold text-slate-900">Top Active Course Groups</h3>
            ${
              (eng.topCourses || []).length === 0
                ? `<p class="text-xs text-slate-500">No course groups found.</p>`
                : `<div class="space-y-2">
                    ${eng.topCourses
                      .map(
                        (c) => `
                      <div class="p-2.5 rounded-xl bg-surface-2 border border-line flex items-center justify-between gap-2 text-xs">
                        <div class="min-w-0">
                          <p class="font-bold text-slate-900 truncate">${escapeHtml(c.courseCode)} · ${escapeHtml(c.title)}</p>
                          <p class="text-[11px] text-slate-500">${c.membersCount} members · ${c.postsCount} posts · ${c.chatCount} chat</p>
                        </div>
                        <span class="shrink-0 font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200 tabular-nums">${c.activityCount}</span>
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
            }
          </div>

          <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3">
            <h3 class="text-sm font-bold text-slate-900">Top Active Student Clubs</h3>
            ${
              (eng.topClubs || []).length === 0
                ? `<p class="text-xs text-slate-500">No active clubs found.</p>`
                : `<div class="space-y-2">
                    ${eng.topClubs
                      .map(
                        (c) => `
                      <div class="p-2.5 rounded-xl bg-surface-2 border border-line flex items-center justify-between gap-2 text-xs">
                        <div class="min-w-0">
                          <p class="font-bold text-slate-900 truncate">${escapeHtml(c.name)}</p>
                          <p class="text-[11px] text-slate-500">${c.membersCount} members · ${c.postsCount} posts · ${c.chatCount} chat</p>
                        </div>
                        <span class="shrink-0 font-bold px-2 py-0.5 rounded-full bg-gold-50 text-gold-700 border border-gold-200 tabular-nums">${c.activityCount}</span>
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
            }
          </div>

          <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3">
            <h3 class="text-sm font-bold text-slate-900">Campus Files &amp; Storage</h3>
            <div class="p-4 rounded-xl bg-surface-2 border border-line text-center">
              <p class="text-2xl font-extrabold text-brand-700 tabular-nums">${st.totalMegabytes ?? 0} MB</p>
              <p class="text-xs text-slate-500 mt-0.5">${st.totalFiles ?? 0} tracked files across campus</p>
            </div>
            <div class="space-y-1.5 text-xs text-slate-700">
              <div class="flex items-center justify-between py-1 border-b border-line/60">
                <span>Upload Tickets</span>
                <strong class="tabular-nums">${st.uploadTicketsCount ?? 0}</strong>
              </div>
              <div class="flex items-center justify-between py-1 border-b border-line/60">
                <span>Course Group Files</span>
                <strong class="tabular-nums">${st.courseFilesCount ?? 0}</strong>
              </div>
              <div class="flex items-center justify-between py-1">
                <span>Club Library &amp; Chat Files</span>
                <strong class="tabular-nums">${st.clubFilesCount ?? 0}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderDataLogsActivitySubTab() {
    return `
      <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
        <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">Unified Moderation &amp; Audit Logs</h3>
            <p class="text-xs text-slate-500">Consolidated timeline of Admin Audit actions and Student Sanctions history.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select id="admin-activity-source-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="ALL" ${adminState.activitySource === 'ALL' ? 'selected' : ''}>All Sources</option>
              <option value="AUDIT" ${adminState.activitySource === 'AUDIT' ? 'selected' : ''}>Admin Audit Log</option>
              <option value="SANCTIONS" ${adminState.activitySource === 'SANCTIONS' ? 'selected' : ''}>User Sanctions</option>
            </select>
            <select id="admin-activity-action-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="ALL" ${adminState.activityActionFilter === 'ALL' ? 'selected' : ''}>All Actions</option>
              <option value="MODERATION_*" ${adminState.activityActionFilter === 'MODERATION_*' ? 'selected' : ''}>Content Moderation</option>
              <option value="CHAT_MODERATION_*" ${adminState.activityActionFilter === 'CHAT_MODERATION_*' ? 'selected' : ''}>Chat Anti-Spam</option>
              <option value="BULK_*" ${adminState.activityActionFilter === 'BULK_*' ? 'selected' : ''}>Bulk Actions</option>
              <option value="REPORT_ESCALATED" ${adminState.activityActionFilter === 'REPORT_ESCALATED' ? 'selected' : ''}>Escalations</option>
              <option value="WATCHLIST_RULE_*" ${adminState.activityActionFilter === 'WATCHLIST_RULE_*' ? 'selected' : ''}>Watchlist Rules</option>
              <option value="SANCTION_*" ${adminState.activityActionFilter === 'SANCTION_*' ? 'selected' : ''}>Sanction Events</option>
              <option value="WARNING" ${adminState.activityActionFilter === 'WARNING' ? 'selected' : ''}>Warnings</option>
              <option value="MUTE" ${adminState.activityActionFilter === 'MUTE' ? 'selected' : ''}>Mutes (Timeouts)</option>
              <option value="RESTRICT_POSTING" ${adminState.activityActionFilter === 'RESTRICT_POSTING' ? 'selected' : ''}>Read-Only Restrictions</option>
              <option value="RESTORE_POST" ${adminState.activityActionFilter === 'RESTORE_POST' ? 'selected' : ''}>Restored Posts</option>
              <option value="PURGE_POST" ${adminState.activityActionFilter === 'PURGE_POST' ? 'selected' : ''}>Purged Posts</option>
              <option value="RESTORE_POSTING_PRIVILEGES" ${adminState.activityActionFilter === 'RESTORE_POSTING_PRIVILEGES' ? 'selected' : ''}>Restored Privileges</option>
              <option value="CLUB_REQUEST_*" ${adminState.activityActionFilter === 'CLUB_REQUEST_*' ? 'selected' : ''}>Club Requests</option>
              <option value="PRUNE_SYSTEM_LOGS" ${adminState.activityActionFilter === 'PRUNE_SYSTEM_LOGS' ? 'selected' : ''}>System Log Prunes</option>
            </select>
            <select id="admin-activity-range-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="7d" ${adminState.activityRange === '7d' ? 'selected' : ''}>Last 7d</option>
              <option value="30d" ${adminState.activityRange === '30d' ? 'selected' : ''}>Last 30d</option>
              <option value="90d" ${adminState.activityRange === '90d' ? 'selected' : ''}>Last 90d</option>
              <option value="all" ${adminState.activityRange === 'all' ? 'selected' : ''}>All Time</option>
            </select>
            <input
              id="admin-activity-search"
              type="search"
              value="${escapeHtml(adminState.activitySearch)}"
              placeholder="Search actor, student, details…"
              class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 w-48 focus:bg-surface-1 focus:border-brand-500 outline-none"
            />
            <button
              type="button"
              id="export-activity-csv-btn"
              class="inline-flex items-center gap-1.5 text-xs font-semibold px-3 min-h-9 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-700 cursor-pointer"
            >
              <i data-lucide="download" class="w-3.5 h-3.5"></i>
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        ${
          adminState.activityLoading
            ? renderSkeletonList(4)
            : adminState.activityLogs.length === 0
            ? `<p class="text-xs text-slate-500 py-8 text-center">No moderation or audit events match this filter.</p>`
            : `<div class="space-y-2">
                ${adminState.activityLogs
                  .map((log) => {
                    const isSanction = log.source === 'SANCTION';
                    const parsed = isSanction ? {} : parseAuditDetails(log.details);
                    const badges = [];
                    if (isSanction && log.details) badges.push(`Reason: ${log.details}`);
                    if (parsed.reason) badges.push(`Reason: ${parsed.reason}`);
                    if (parsed.durationMinutes) badges.push(`Duration: ${formatDurationLabel(parsed.durationMinutes)}`);
                    if (parsed.proposedName) badges.push(`Club: ${parsed.proposedName}`);
                    if (parsed.pattern) badges.push(`Rule: ${parsed.pattern}`);
                    if (parsed.contentExcerpt) badges.push(`Excerpt: "${String(parsed.contentExcerpt).slice(0, 80)}"`);
                    if (parsed.reviewNote) badges.push(`Note: ${parsed.reviewNote}`);
                    if (parsed.newRole) badges.push(`New Role: ${parsed.newRole}`);
                    if (parsed.deletedCount !== undefined) badges.push(`Deleted: ${parsed.deletedCount} logs`);

                    return `
                      <div class="p-3.5 rounded-xl bg-surface-2 border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div class="min-w-0 space-y-1">
                          <div class="flex flex-wrap items-center gap-2">
                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isSanction
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-brand-50 text-brand-700 border border-brand-200'
                            }">${isSanction ? 'User Sanction' : 'Admin Audit'}</span>
                            <span class="font-bold text-slate-900">${escapeHtml(formatAuditActionLabel(log.actionType))}</span>
                            <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-600">${escapeHtml(log.targetType)}</span>
                            <span class="text-slate-600">by <strong class="text-slate-900">${escapeHtml(log.actorName || 'Admin')}</strong></span>
                            ${
                              log.targetUserName
                                ? `<span class="text-slate-600">→ ${renderClickableStudentLink({ userId: log.targetId, fullName: log.targetUserName })}</span>`
                                : ''
                            }
                            ${
                              isSanction && log.isActive
                                ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">${log.expiresAt ? `Active until ${formatShortDate(log.expiresAt)}` : 'Active'}</span>`
                                : ''
                            }
                          </div>
                          ${
                            badges.length
                              ? `<div class="flex flex-wrap gap-1.5 pt-0.5">
                                  ${badges
                                    .map(
                                      (b) =>
                                        `<span class="text-[11px] text-slate-700 bg-surface-1 border border-line px-2 py-0.5 rounded-lg truncate max-w-md">${escapeHtml(b)}</span>`
                                    )
                                    .join('')}
                                </div>`
                              : ''
                          }
                        </div>
                        <span class="text-[11px] text-slate-500 shrink-0">${formatShortDate(log.createdAt)}</span>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }

        ${renderPaginationBar('activity', adminState.activityMeta)}
      </div>
    `;
  }

  function renderDataLogsSystemSubTab() {
    return `
      <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
        <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">System, Auth &amp; Security Event Logs</h3>
            <p class="text-xs text-slate-500">90-day retention · Masked client IPs · Passwords, OTPs &amp; tokens are never logged.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select id="admin-system-level-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="ALL" ${adminState.systemLevel === 'ALL' ? 'selected' : ''}>All Levels</option>
              <option value="ERROR" ${adminState.systemLevel === 'ERROR' ? 'selected' : ''}>ERROR (5xx)</option>
              <option value="WARN" ${adminState.systemLevel === 'WARN' ? 'selected' : ''}>WARN (Auth / Security)</option>
              <option value="INFO" ${adminState.systemLevel === 'INFO' ? 'selected' : ''}>INFO</option>
            </select>
            <select id="admin-system-category-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="ALL" ${adminState.systemCategory === 'ALL' ? 'selected' : ''}>All Categories</option>
              <option value="AUTH" ${adminState.systemCategory === 'AUTH' ? 'selected' : ''}>Auth Events</option>
              <option value="SECURITY" ${adminState.systemCategory === 'SECURITY' ? 'selected' : ''}>Security (401/403)</option>
              <option value="API_ERROR" ${adminState.systemCategory === 'API_ERROR' ? 'selected' : ''}>API Errors (5xx)</option>
              <option value="RATE_LIMIT" ${adminState.systemCategory === 'RATE_LIMIT' ? 'selected' : ''}>Rate Limits (429)</option>
            </select>
            <select id="admin-system-range-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="7d" ${adminState.systemRange === '7d' ? 'selected' : ''}>Last 7d</option>
              <option value="30d" ${adminState.systemRange === '30d' ? 'selected' : ''}>Last 30d</option>
              <option value="90d" ${adminState.systemRange === '90d' ? 'selected' : ''}>Last 90d</option>
              <option value="all" ${adminState.systemRange === 'all' ? 'selected' : ''}>All</option>
            </select>
            <input
              id="admin-system-search"
              type="search"
              value="${escapeHtml(adminState.systemSearch)}"
              placeholder="Search path, event, IP…"
              class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 w-44 focus:bg-surface-1 focus:border-brand-500 outline-none"
            />
            <button
              type="button"
              id="export-system-csv-btn"
              class="inline-flex items-center gap-1.5 text-xs font-semibold px-3 min-h-9 rounded-xl border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-700 cursor-pointer"
            >
              <i data-lucide="download" class="w-3.5 h-3.5"></i>
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              id="prune-system-logs-btn"
              ${adminState.pruningSystemLogs ? 'disabled' : ''}
              class="inline-flex items-center gap-1.5 text-xs font-semibold px-3 min-h-9 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer disabled:opacity-60"
            >
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              <span>${adminState.pruningSystemLogs ? 'Pruning…' : 'Prune > 90d'}</span>
            </button>
          </div>
        </div>

        ${
          adminState.systemLoading
            ? renderSkeletonList(4)
            : adminState.systemLogs.length === 0
            ? `<p class="text-xs text-slate-500 py-8 text-center">No system or security events recorded for this filter.</p>`
            : `<div class="space-y-2">
                ${adminState.systemLogs
                  .map((log) => {
                    const levelCls =
                      log.level === 'ERROR'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : log.level === 'WARN'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-brand-50 text-brand-700 border-brand-200';
                    const metaEntries = Object.entries(log.metadata || {}).filter(
                      ([, v]) => v !== null && v !== undefined && v !== ''
                    );
                    return `
                      <div class="p-3.5 rounded-xl bg-surface-2 border border-line flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
                        <div class="min-w-0 space-y-1">
                          <div class="flex flex-wrap items-center gap-2">
                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${levelCls}">${escapeHtml(log.level)}</span>
                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-700">${escapeHtml(log.category)}</span>
                            <span class="font-bold text-slate-900">${escapeHtml(log.eventType)}</span>
                            ${
                              log.statusCode
                                ? `<span class="text-[11px] font-mono px-1.5 py-0.5 rounded bg-surface-1 border border-line text-slate-700">${log.statusCode}</span>`
                                : ''
                            }
                            ${
                              log.method || log.path
                                ? `<span class="text-[11px] font-mono text-slate-600 truncate max-w-sm">${escapeHtml(log.method || '')} ${escapeHtml(log.path || '')}</span>`
                                : ''
                            }
                          </div>
                          <p class="text-slate-700">${escapeHtml(log.message)}</p>
                          <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            ${log.maskedIp ? `<span class="px-2 py-0.5 rounded bg-surface-1 border border-line font-mono">IP: ${escapeHtml(log.maskedIp)}</span>` : ''}
                            ${log.username ? `<span class="px-2 py-0.5 rounded bg-surface-1 border border-line">@${escapeHtml(log.username)}</span>` : ''}
                            ${metaEntries
                              .map(
                                ([k, v]) =>
                                  `<span class="px-2 py-0.5 rounded bg-surface-1 border border-line">${escapeHtml(k)}: ${escapeHtml(String(v))}</span>`
                              )
                              .join('')}
                          </div>
                        </div>
                        <span class="text-[11px] text-slate-500 shrink-0">${formatShortDate(log.createdAt)}</span>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }

        ${renderPaginationBar('system', adminState.systemMeta)}
      </div>
    `;
  }

  function renderDataLogsTab() {
    const subTabs = [
      { id: 'overview', label: 'Campus Overview & Charts', icon: 'bar-chart-3' },
      { id: 'activity', label: 'Moderation & Audit Logs', icon: 'scroll-text' },
      { id: 'system', label: 'System & Security Logs', icon: 'shield-alert' },
    ];

    let innerBody = '';
    if (adminState.dataLogsSubTab === 'activity') innerBody = renderDataLogsActivitySubTab();
    else if (adminState.dataLogsSubTab === 'system') innerBody = renderDataLogsSystemSubTab();
    else innerBody = renderDataLogsOverviewSubTab();

    return `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center gap-2 bg-surface-1 rounded-2xl p-1.5 border border-line shadow-sm">
          ${subTabs
            .map(
              (st) => `
            <button
              type="button"
              data-data-logs-subtab="${st.id}"
              class="inline-flex items-center gap-1.5 px-3.5 min-h-9 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                adminState.dataLogsSubTab === st.id
                  ? 'bg-brand-700 text-inverse shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="${st.icon}" class="w-3.5 h-3.5"></i>
              <span>${st.label}</span>
            </button>
          `
            )
            .join('')}
        </div>
        ${innerBody}
      </div>
    `;
  }


  Object.assign(A, {
    loadAnalytics,
    loadActivityLogs,
    loadSystemLogs,
    loadDataLogsSubTab,
    renderActivityTrendSvg,
    renderDataLogsOverviewSubTab,
    renderDataLogsActivitySubTab,
    renderDataLogsSystemSubTab,
    renderDataLogsTab,
  });
})();
