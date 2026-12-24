(function () {
  const A = window.AdminPanelApp;
  const { escapeHtml, formatShortDate } = window.Validators;
  const {
    adminState,
    avatar,
    formatAuditActionLabel,
    renderSkeletonList,
    renderPolicyChips,
    renderClickableStudentLink,
  } = A;

  function renderModals() {
    // Slide-Over Student Moderation Dossier Drawer (topmost when open alongside another drawer)
    if (adminState.dossierDrawer) {
      const m = adminState.dossierDrawer;
      const d = m.data;
      const u = d?.user;
      const st = d?.stats || {};
      const falseRatio =
        st.reportsSubmittedCount >= 3
          ? Math.round((st.dismissedSubmittedReportsCount / st.reportsSubmittedCount) * 100)
          : 0;
      const showAbuseWarn = st.dismissedSubmittedReportsCount >= 3 && falseRatio >= 60;
      const isMuted = u?.mutedUntil && new Date(u.mutedUntil).getTime() > Date.now();
      const isAdminTarget = u?.role === 'ADMIN';

      return `
        <div class="fixed inset-0 z-50 flex justify-end bg-slate-900/60 backdrop-blur-xs" data-admin-modal-backdrop>
          <div role="dialog" aria-modal="true" class="admin-console admin-drawer-panel w-full max-w-2xl h-full bg-surface-1 border-s border-line shadow-2xl flex flex-col">
            <div class="px-6 py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
              <div class="flex items-center gap-2.5">
                <i data-lucide="file-badge" class="w-4 h-4 text-brand-600"></i>
                <h2 class="text-sm font-bold text-slate-900">Student Moderation Dossier</h2>
              </div>
              <button type="button" data-close-dossier-drawer ${m.submitting ? 'disabled' : ''} class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-surface-2 cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>

            <div class="p-6 overflow-y-auto flex-1 space-y-4">
              ${
                m.loading
                  ? renderSkeletonList(3)
                  : m.error
                  ? `<div role="alert" class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
                  : u
                  ? `
                    <div class="p-4 rounded-2xl bg-surface-2 border border-line flex flex-wrap items-center justify-between gap-3">
                      <div class="flex items-center gap-3 min-w-0">
                        ${avatar({ ...u.profile, userId: u.userId }, 'md')}
                        <div class="min-w-0">
                          <div class="flex flex-wrap items-center gap-2">
                            <h3 data-i18n-skip class="text-base font-bold text-slate-900">${escapeHtml(u.profile?.fullName || 'Student')}</h3>
                            <span data-i18n-skip class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">${escapeHtml(window.I18n?.translateRole ? window.I18n.translateRole(u.role) : u.role)}</span>
                            ${u.isPostingRestricted ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gold-50 text-gold-700 border border-gold-200">Read-Only Restricted</span>` : ''}
                            ${isMuted ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Muted</span>` : ''}
                            ${!u.isActive ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">Suspended</span>` : ''}
                          </div>
                          <p data-i18n-skip dir="ltr" class="text-xs text-slate-500 text-start">@${escapeHtml(u.profile?.username || 'student')} · ${escapeHtml(u.universityEmail)}</p>
                          <p class="text-[11px] text-slate-500 mt-0.5">
                            ${
                              u.profile?.departmentName
                                ? `<span data-i18n-skip>${escapeHtml(u.profile.departmentCode || '')} · ${escapeHtml(window.I18n?.translateDepartment ? window.I18n.translateDepartment(u.profile.departmentName, u.profile.departmentCode) : u.profile.departmentName)}</span>`
                                : 'Major unset'
                            }
                            ${u.profile?.studentId ? ` · <span>ID: ${escapeHtml(u.profile.studentId)}</span>` : ''}
                          </p>
                        </div>
                      </div>
                    </div>

                    ${
                      showAbuseWarn
                        ? `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-semibold">
                            Potential False-Reporting Pattern: ${st.dismissedSubmittedReportsCount} of ${st.reportsSubmittedCount} submitted reports were dismissed (${falseRatio}%).
                          </div>`
                        : ''
                    }

                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                      <div class="p-3 rounded-xl bg-surface-2 border border-line">
                        <p class="text-lg font-extrabold text-slate-900 tabular-nums">${(st.postsCount ?? 0) + (st.commentsCount ?? 0)}</p>
                        <p class="text-[10px] font-semibold text-slate-500">Posts &amp; Comments</p>
                      </div>
                      <div class="p-3 rounded-xl bg-surface-2 border border-line">
                        <p class="text-lg font-extrabold text-slate-900 tabular-nums">${u.warningsCount ?? 0} / ${st.sanctionsCount ?? 0}</p>
                        <p class="text-[10px] font-semibold text-slate-500">Warnings / Sanctions</p>
                      </div>
                      <div class="p-3 rounded-xl bg-surface-2 border border-line">
                        <p class="text-lg font-extrabold text-slate-900 tabular-nums">${st.reportsAgainstCount ?? 0}</p>
                        <p class="text-[10px] font-semibold text-slate-500">Reports Against</p>
                      </div>
                      <div class="p-3 rounded-xl bg-surface-2 border border-line">
                        <p class="text-lg font-extrabold text-slate-900 tabular-nums">${st.reportsSubmittedCount ?? 0}</p>
                        <p class="text-[10px] font-semibold text-slate-500">Reports Submitted</p>
                      </div>
                    </div>

                    <!-- Dossier Sub-tabs -->
                    <div class="flex flex-wrap gap-1.5 border-b border-line pb-2">
                      ${[
                        { id: 'sanctions', label: `Sanctions (${(d.sanctions || []).length})` },
                        { id: 'against', label: `Reports Against (${(d.reportsAgainst || []).length})` },
                        { id: 'submitted', label: `Reports Submitted (${(d.reportsSubmitted || []).length})` },
                        { id: 'appeals', label: `Appeals (${(d.appeals || []).length})` },
                      ]
                        .map(
                          (t) => `
                        <button type="button" data-dossier-subtab="${t.id}" class="px-3 min-h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                          m.activeSubTab === t.id
                            ? 'bg-brand-700 text-inverse'
                            : 'bg-surface-2 text-slate-600 hover:text-slate-900'
                        }">${t.label}</button>
                      `
                        )
                        .join('')}
                    </div>

                    <div class="space-y-2 max-h-60 overflow-y-auto">
                      ${
                        m.activeSubTab === 'against'
                          ? (d.reportsAgainst || []).length === 0
                            ? `<p class="text-xs text-slate-500 py-4 text-center">No reports filed against this student.</p>`
                            : d.reportsAgainst
                                .map(
                                  (r) => `
                              <div class="p-3 rounded-xl bg-surface-2 border border-line text-xs space-y-1">
                                <div class="flex items-center justify-between gap-2">
                                  <span class="font-bold text-slate-900">${escapeHtml(r.sourceType)} · ${escapeHtml(r.reason)}</span>
                                  <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-1 border border-line">${escapeHtml(r.status)}</span>
                                </div>
                                ${r.excerpt ? `<p class="text-slate-600 line-clamp-2">“${escapeHtml(r.excerpt)}”</p>` : ''}
                                <p class="text-[10px] text-slate-500">${formatShortDate(r.reportedAt)}</p>
                              </div>
                            `
                                )
                                .join('')
                          : m.activeSubTab === 'submitted'
                          ? (d.reportsSubmitted || []).length === 0
                            ? `<p class="text-xs text-slate-500 py-4 text-center">This user has not submitted any reports.</p>`
                            : d.reportsSubmitted
                                .map(
                                  (r) => `
                              <div class="p-3 rounded-xl bg-surface-2 border border-line flex items-center justify-between gap-2 text-xs">
                                <div>
                                  <span class="font-bold text-slate-900">${escapeHtml(r.sourceType)} · ${escapeHtml(r.reason)}</span>
                                  <p class="text-[10px] text-slate-500">${formatShortDate(r.reportedAt)}</p>
                                </div>
                                <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-1 border border-line">${escapeHtml(r.status)}</span>
                              </div>
                            `
                                )
                                .join('')
                          : m.activeSubTab === 'appeals'
                          ? (d.appeals || []).length === 0
                            ? `<p class="text-xs text-slate-500 py-4 text-center">No support appeals submitted.</p>`
                            : d.appeals
                                .map(
                                  (a) => `
                              <div class="p-3 rounded-xl bg-surface-2 border border-line text-xs space-y-1">
                                <div class="flex items-center justify-between">
                                  <span class="font-bold text-slate-900">${escapeHtml(a.status)}</span>
                                  <span class="text-[10px] text-slate-500">${formatShortDate(a.createdAt)}</span>
                                </div>
                                <p class="text-slate-700">${escapeHtml(a.message)}</p>
                                ${a.reviewNote ? `<p class="text-[11px] text-slate-500">Note: ${escapeHtml(a.reviewNote)}</p>` : ''}
                              </div>
                            `
                                )
                                .join('')
                          : (d.sanctions || []).length === 0
                          ? `<p class="text-xs text-slate-500 py-4 text-center">Clean record — no moderation sanctions issued.</p>`
                          : d.sanctions
                              .map(
                                (s) => `
                            <div class="p-3 rounded-xl bg-surface-2 border border-line text-xs space-y-1">
                              <div class="flex items-center justify-between gap-2">
                                <span class="font-bold text-slate-900">${escapeHtml(formatAuditActionLabel(s.sanctionType))}</span>
                                <span class="text-[10px] text-slate-500">${formatShortDate(s.createdAt)} · by ${escapeHtml(s.issuerName || 'Admin')}</span>
                              </div>
                              <p class="text-slate-700">${escapeHtml(s.reason)}</p>
                            </div>
                          `
                              )
                              .join('')
                      }
                    </div>
                  `
                  : ''
              }
            </div>

            ${
              u && !isAdminTarget
                ? `<div class="px-6 py-4 border-t border-line bg-surface-2/70 space-y-3 shrink-0">
                    ${renderPolicyChips('data-fill-dossier-chip')}
                    <div class="flex flex-wrap gap-2">
                      <input id="admin-dossier-reason" type="text" value="${escapeHtml(m.actionReason || '')}" placeholder="Reason for direct sanction / action…" class="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-xl border border-line bg-surface-1 outline-none focus:border-brand-500" />
                      <select id="admin-dossier-mute-mins" class="text-xs bg-surface-1 border border-line rounded-xl px-2.5 py-2 font-semibold">
                        <option value="15" ${m.muteMinutes === 15 ? 'selected' : ''}>15 min</option>
                        <option value="60" ${m.muteMinutes === 60 ? 'selected' : ''}>1 hour</option>
                        <option value="1440" ${m.muteMinutes === 1440 ? 'selected' : ''}>24 hours</option>
                        <option value="10080" ${m.muteMinutes === 10080 ? 'selected' : ''}>7 days</option>
                      </select>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      <button type="button" data-exec-dossier-sanction="WARNING" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg bg-amber-600 hover:bg-amber-700 text-inverse text-xs font-semibold cursor-pointer">Warning</button>
                      <button type="button" data-exec-dossier-sanction="MUTE" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold cursor-pointer">Mute</button>
                      <button type="button" data-exec-dossier-sanction="RESTRICT_POSTING" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-truewhite text-xs font-semibold cursor-pointer">Restrict Read-Only</button>
                      ${
                        u.isPostingRestricted || isMuted
                          ? `<button type="button" data-dossier-restore-posting ${m.submitting ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-inverse text-xs font-semibold cursor-pointer">Restore Privileges</button>`
                          : ''
                      }
                      <button type="button" data-dossier-toggle-role="${u.role === 'CLUB_LEADER' ? 'STUDENT' : 'CLUB_LEADER'}" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg border border-line bg-surface-1 hover:bg-surface-3 text-slate-700 text-xs font-semibold cursor-pointer">
                        Set ${u.role === 'CLUB_LEADER' ? 'Student' : 'Club Leader'}
                      </button>
                      ${
                        u.userId !== window.AuthService?.getCurrentUser?.()?.userId
                          ? `<button type="button" data-delete-admin-user="${escapeHtml(u.userId)}" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold cursor-pointer">
                              Delete User
                            </button>`
                          : ''
                      }
                    </div>
                  </div>`
                : ''
            }
          </div>
        </div>
      `;
    }

    // Slide-Over Content Report Inspector Drawer
    if (adminState.inspectReportModal) {
      const m = adminState.inspectReportModal;
      const d = m.detail;
      const isComment = d?.targetType === 'COMMENT' && d?.comment;
      const targetContent = isComment ? d.comment.content : d?.post?.content || '';
      const isPending = d?.status === 'PENDING';
      const reporters =
        Array.isArray(d?.allReporters) && d.allReporters.length
          ? d.allReporters
          : d?.reporter
          ? [{ ...d.reporter, reason: d.reason, description: d.description, reportedAt: d.reportedAt }]
          : [];

      return `
        <div class="fixed inset-0 z-50 flex justify-end bg-slate-900/60 backdrop-blur-xs" data-admin-modal-backdrop>
          <div role="dialog" aria-modal="true" class="admin-console admin-drawer-panel w-full max-w-2xl h-full bg-surface-1 border-s border-line shadow-2xl flex flex-col">
            <div class="px-6 py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  ${isComment ? 'Reported Comment' : 'Reported Post'}
                </span>
                ${
                  d?.isQuarantined
                    ? `<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">Quarantined</span>`
                    : ''
                }
                ${
                  d?.isEscalated
                    ? `<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">Escalated</span>`
                    : ''
                }
                ${
                  d?.isHighPriority
                    ? `<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gold-50 text-gold-700 border border-gold-200">${d.uniqueReporterCount} reporters</span>`
                    : ''
                }
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${
                  d
                    ? `<button type="button" data-export-incident="report" class="inline-flex items-center gap-1 text-xs font-semibold px-2.5 min-h-8 rounded-lg border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-700 cursor-pointer">
                        <i data-lucide="printer" class="w-3.5 h-3.5"></i>
                        <span>Export Incident</span>
                      </button>`
                    : ''
                }
                <button type="button" data-close-admin-modal ${m.submitting ? 'disabled' : ''} class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-surface-2 cursor-pointer">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>
            </div>

            <div class="p-6 overflow-y-auto flex-1 space-y-4">
              ${
                m.loading
                  ? renderSkeletonList(3)
                  : m.error
                  ? `<div role="alert" class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
                  : ''
              }

              ${
                d
                  ? `
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div class="p-3.5 rounded-xl bg-surface-2 border border-line space-y-1.5">
                    <p class="text-[11px] font-bold uppercase text-slate-500">Reporters (${reporters.length})</p>
                    <div class="space-y-1.5 max-h-28 overflow-y-auto">
                      ${reporters
                        .map(
                          (rr) => `
                        <div class="border-b border-line/60 pb-1 last:border-none last:pb-0">
                          ${renderClickableStudentLink(rr, 'Student')}
                          <span class="text-slate-500">· ${escapeHtml(rr.reason)}</span>
                          ${rr.description ? `<p class="text-[11px] text-slate-600">${escapeHtml(rr.description)}</p>` : ''}
                        </div>
                      `
                        )
                        .join('')}
                    </div>
                  </div>
                  <div class="p-3.5 rounded-xl bg-surface-2 border border-line space-y-1.5">
                    <p class="text-[11px] font-bold uppercase text-slate-500">Content Author</p>
                    <div class="flex items-center gap-2.5">
                      ${avatar(d.offender, 'sm')}
                      <div class="min-w-0">
                        ${renderClickableStudentLink(d.offender, 'Student')}
                        <p class="text-slate-500 truncate">@${escapeHtml(d.offender?.username || 'student')} ${d.offender?.departmentCode ? `· ${escapeHtml(d.offender.departmentCode)}` : ''}</p>
                      </div>
                    </div>
                    <p class="text-slate-700">
                      <strong>History:</strong> ${d.offender?.warningsCount || 0} warning(s)
                      ${d.offender?.isPostingRestricted ? ' · <span class="text-red-700 font-bold">Restricted</span>' : ''}
                    </p>
                  </div>
                </div>

                ${
                  isComment && d.post
                    ? `<div class="p-3 rounded-xl bg-surface-2/70 border border-line text-xs space-y-1">
                        <p class="text-[11px] font-semibold text-slate-500">Parent Post by ${escapeHtml(d.post.authorName || 'Student')}</p>
                        <p dir="auto" class="text-slate-700 line-clamp-3">${escapeHtml(d.post.content)}</p>
                      </div>`
                    : ''
                }

                <div class="space-y-1.5">
                  <p class="text-xs font-bold text-slate-700">Exact Reported ${isComment ? 'Comment' : 'Post'} Content</p>
                  <div dir="auto" class="p-4 rounded-xl bg-surface-2 border border-red-200 text-sm text-slate-900 whitespace-pre-line break-words">
                    ${escapeHtml(targetContent)}
                  </div>
                  ${
                    !isComment && d.post?.attachments?.length
                      ? `<div class="flex flex-wrap gap-2 pt-1">
                          ${d.post.attachments
                            .map(
                              (att) => `<span class="text-xs px-2.5 py-1 rounded-lg bg-surface-2 border border-line text-slate-700">${escapeHtml(att.name)}</span>`
                            )
                            .join('')}
                        </div>`
                      : ''
                  }
                </div>

                <!-- Student Affairs Escalation & Private Moderator Notes -->
                <div class="p-3.5 rounded-xl bg-surface-2 border border-line space-y-2 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-bold text-slate-800 inline-flex items-center gap-1.5">
                      <i data-lucide="shield-alert" class="w-3.5 h-3.5 text-purple-700"></i>
                      Student Affairs Escalation &amp; Internal Notes
                    </span>
                    <button
                      type="button"
                      data-toggle-report-escalation
                      ${m.escalateSubmitting ? 'disabled' : ''}
                      class="px-2.5 min-h-7 rounded-lg font-semibold cursor-pointer border ${
                        d.isEscalated
                          ? 'bg-purple-50 text-purple-700 border-purple-200'
                          : 'bg-surface-1 text-slate-700 border-line hover:bg-purple-50'
                      }"
                    >
                      ${d.isEscalated ? 'Escalated to Student Affairs' : 'Mark as Escalated'}
                    </button>
                  </div>
                  <textarea
                    id="admin-report-internal-notes"
                    rows="2"
                    placeholder="Private moderator notes for Student Affairs (never visible to students)…"
                    class="w-full px-3 py-2 text-xs rounded-xl border border-line bg-surface-1 outline-none focus:border-brand-500"
                  >${escapeHtml(m.internalNotesInput || '')}</textarea>
                  <div class="flex justify-end">
                    <button type="button" id="save-report-notes-btn" ${m.escalateSubmitting ? 'disabled' : ''} class="px-3 min-h-7 rounded-lg border border-line bg-surface-1 hover:bg-surface-3 text-slate-700 font-semibold cursor-pointer">
                      ${m.escalateSubmitting ? 'Saving…' : 'Save Internal Note'}
                    </button>
                  </div>
                </div>
              `
                  : ''
              }
            </div>

            ${
              d && isPending
                ? `<div class="px-6 py-4 border-t border-line bg-surface-2/80 space-y-3 shrink-0">
                    ${renderPolicyChips('data-fill-report-chip')}
                    <div>
                      <label for="admin-inspect-reason" class="block text-xs font-semibold text-slate-700 mb-1">Moderator Decision Note (required)</label>
                      <input
                        id="admin-inspect-reason"
                        type="text"
                        value="${escapeHtml(m.actionReason || '')}"
                        placeholder="Select a template above or write a decision note…"
                        class="w-full px-3.5 py-2 text-xs rounded-xl border border-line bg-surface-1 focus:border-brand-500 outline-none"
                      />
                    </div>
                    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div class="flex flex-wrap items-center gap-4">
                        <label class="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium">
                          <input id="admin-inspect-delete-check" type="checkbox" ${m.deleteContent ? 'checked' : ''} class="rounded border-line" />
                          <span>Remove ${isComment ? 'comment' : 'post'}</span>
                        </label>
                        <label class="inline-flex items-center gap-1.5 cursor-pointer text-brand-700 font-semibold">
                          <input id="admin-inspect-save-next" type="checkbox" ${m.saveAndNext ? 'checked' : ''} class="rounded border-line" />
                          <span>Save &amp; Next →</span>
                        </label>
                      </div>
                      <div class="flex items-center gap-1.5">
                        <span class="text-slate-500">Mute:</span>
                        <select id="admin-inspect-mute-mins" class="text-xs bg-surface-1 border border-line rounded-lg px-2 py-1 font-semibold">
                          <option value="15" ${m.muteMinutes === 15 ? 'selected' : ''}>15 min</option>
                          <option value="60" ${m.muteMinutes === 60 ? 'selected' : ''}>1 hour</option>
                          <option value="1440" ${m.muteMinutes === 1440 ? 'selected' : ''}>24 hours</option>
                          <option value="10080" ${m.muteMinutes === 10080 ? 'selected' : ''}>7 days</option>
                        </select>
                      </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-2 pt-1">
                      ${
                        d.isQuarantined
                          ? `<button type="button" data-exec-report-action="APPROVE_UNHIDE" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-inverse text-xs font-semibold cursor-pointer">
                              Approve &amp; Unhide
                            </button>`
                          : `<button type="button" data-exec-report-action="DISMISS" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl border border-line bg-surface-1 hover:bg-surface-3 text-slate-700 text-xs font-semibold cursor-pointer">
                              Dismiss
                            </button>`
                      }
                      <button type="button" data-exec-report-action="DELETE_ONLY" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl bg-red-600 hover:bg-red-700 text-inverse text-xs font-semibold cursor-pointer">
                        Delete ${isComment ? 'Comment' : 'Post'}
                      </button>
                      <button type="button" data-exec-report-action="WARNING" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl bg-amber-600 hover:bg-amber-700 text-inverse text-xs font-semibold cursor-pointer">
                        Warning
                      </button>
                      <button type="button" data-exec-report-action="MUTE" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold cursor-pointer">
                        Mute
                      </button>
                      <button type="button" data-exec-report-action="RESTRICT_POSTING" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-truewhite text-xs font-semibold cursor-pointer">
                        Restrict (Read-Only)
                      </button>
                    </div>
                  </div>`
                : d
                ? `<div class="px-6 py-3 border-t border-line bg-surface-2 text-xs text-slate-600 shrink-0">
                    Status: <strong>${escapeHtml(d.status)}</strong>${d.reviewNote ? ` · Note: ${escapeHtml(d.reviewNote)}` : ''}
                  </div>`
                : ''
            }
          </div>
        </div>
      `;
    }

    // Slide-Over Chat Context Inspector Drawer
    if (adminState.inspectChatModal) {
      const m = adminState.inspectChatModal;
      const d = m.detail;
      const isPending = d?.status === 'PENDING';
      const reporters =
        Array.isArray(d?.allReporters) && d.allReporters.length
          ? d.allReporters
          : d?.reporter
          ? [{ ...d.reporter, reason: d.reason, description: d.description, reportedAt: d.reportedAt }]
          : [];

      return `
        <div class="fixed inset-0 z-50 flex justify-end bg-slate-900/60 backdrop-blur-xs" data-admin-modal-backdrop>
          <div role="dialog" aria-modal="true" class="admin-console admin-drawer-panel w-full max-w-2xl h-full bg-surface-1 border-s border-line shadow-2xl flex flex-col">
            <div class="px-6 py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
              <div class="flex flex-wrap items-center gap-2">
                <div>
                  <h2 class="text-sm font-bold text-slate-900">Chat Spam Context Inspector</h2>
                  ${d ? `<p class="text-xs text-slate-500">${d.roomType === 'club' ? 'Club Chat' : 'Course Chat'} · ${escapeHtml(d.roomTitle)}</p>` : ''}
                </div>
                ${
                  d?.isQuarantined
                    ? `<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">Quarantined</span>`
                    : ''
                }
                ${
                  d?.isEscalated
                    ? `<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">Escalated</span>`
                    : ''
                }
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${
                  d
                    ? `<button type="button" data-export-incident="chat" class="inline-flex items-center gap-1 text-xs font-semibold px-2.5 min-h-8 rounded-lg border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-700 cursor-pointer">
                        <i data-lucide="printer" class="w-3.5 h-3.5"></i>
                        <span>Export Incident</span>
                      </button>`
                    : ''
                }
                <button type="button" data-close-admin-modal ${m.submitting ? 'disabled' : ''} class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-surface-2 cursor-pointer">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>
            </div>

            <div class="p-6 overflow-y-auto flex-1 space-y-4">
              ${
                m.loading
                  ? renderSkeletonList(3)
                  : m.error
                  ? `<div role="alert" class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
                  : ''
              }

              ${
                d
                  ? `
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div class="p-3 rounded-xl bg-surface-2 border border-line space-y-1">
                    <p class="text-[11px] font-bold uppercase text-slate-500">Reporters (${reporters.length})</p>
                    <div class="space-y-1 max-h-24 overflow-y-auto">
                      ${reporters
                        .map(
                          (rr) => `
                        <div>
                          ${renderClickableStudentLink(rr, 'Student')}
                          <span class="text-slate-500">· ${escapeHtml(rr.reason)}</span>
                          ${rr.description ? `<p class="text-[11px] text-slate-600">${escapeHtml(rr.description)}</p>` : ''}
                        </div>
                      `
                        )
                        .join('')}
                    </div>
                  </div>
                  <div class="p-3 rounded-xl bg-surface-2 border border-line space-y-1">
                    <p class="text-[11px] font-bold uppercase text-slate-500">Message Sender</p>
                    <div class="flex items-center gap-2">
                      ${avatar(d.offender, 'sm')}
                      <div class="min-w-0">
                        ${renderClickableStudentLink(d.offender, 'Student')}
                        <p class="text-slate-500 truncate">${escapeHtml(d.offender?.universityEmail || '')}</p>
                      </div>
                    </div>
                    <p class="text-slate-700">${d.offender?.warningsCount || 0} warning(s)${d.offender?.isPostingRestricted ? ' · Restricted' : ''}</p>
                  </div>
                </div>

                <div class="space-y-1.5">
                  <p class="text-xs font-bold text-slate-700">Surrounding Chat Context</p>
                  <div class="bg-surface-2 border border-line rounded-xl p-3 space-y-2 max-h-64 overflow-y-auto">
                    ${(d.contextMessages || [])
                      .map(
                        (cm) => `
                      <div class="p-2.5 rounded-xl text-xs ${
                        cm.isReportedMessage
                          ? 'bg-red-50 border border-red-200 ring-1 ring-red-300/60'
                          : 'bg-surface-1 border border-line'
                      }">
                        <div class="flex items-center justify-between gap-2 mb-1">
                          <span class="font-bold ${cm.isReportedMessage ? 'text-red-700' : 'text-slate-800'}">
                            ${escapeHtml(cm.senderName)}
                            ${cm.isReportedMessage ? ' · [REPORTED MESSAGE]' : ''}
                          </span>
                          <span class="text-[10px] text-slate-500">${formatShortDate(cm.createdAt)}</span>
                        </div>
                        <p dir="auto" class="text-slate-800 whitespace-pre-wrap break-words">${escapeHtml(cm.content || '(Attachment)')}</p>
                      </div>
                    `
                      )
                      .join('')}
                  </div>
                </div>

                <!-- Student Affairs Escalation & Private Moderator Notes -->
                <div class="p-3.5 rounded-xl bg-surface-2 border border-line space-y-2 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-bold text-slate-800 inline-flex items-center gap-1.5">
                      <i data-lucide="shield-alert" class="w-3.5 h-3.5 text-purple-700"></i>
                      Student Affairs Escalation &amp; Internal Notes
                    </span>
                    <button
                      type="button"
                      data-toggle-chat-escalation
                      ${m.escalateSubmitting ? 'disabled' : ''}
                      class="px-2.5 min-h-7 rounded-lg font-semibold cursor-pointer border ${
                        d.isEscalated
                          ? 'bg-purple-50 text-purple-700 border-purple-200'
                          : 'bg-surface-1 text-slate-700 border-line hover:bg-purple-50'
                      }"
                    >
                      ${d.isEscalated ? 'Escalated to Student Affairs' : 'Mark as Escalated'}
                    </button>
                  </div>
                  <textarea
                    id="admin-chat-internal-notes"
                    rows="2"
                    placeholder="Private moderator notes for Student Affairs (never visible to students)…"
                    class="w-full px-3 py-2 text-xs rounded-xl border border-line bg-surface-1 outline-none focus:border-brand-500"
                  >${escapeHtml(m.internalNotesInput || '')}</textarea>
                  <div class="flex justify-end">
                    <button type="button" id="save-chat-notes-btn" ${m.escalateSubmitting ? 'disabled' : ''} class="px-3 min-h-7 rounded-lg border border-line bg-surface-1 hover:bg-surface-3 text-slate-700 font-semibold cursor-pointer">
                      ${m.escalateSubmitting ? 'Saving…' : 'Save Internal Note'}
                    </button>
                  </div>
                </div>
              `
                  : ''
              }
            </div>

            ${
              d && isPending
                ? `<div class="px-6 py-4 border-t border-line bg-surface-2/80 space-y-3 shrink-0">
                    ${renderPolicyChips('data-fill-chat-chip')}
                    <div>
                      <label for="admin-chat-reason" class="block text-xs font-semibold text-slate-700 mb-1">Moderation Note (required)</label>
                      <input
                        id="admin-chat-reason"
                        type="text"
                        value="${escapeHtml(m.actionReason || '')}"
                        placeholder="Select a template above or write a decision note…"
                        class="w-full px-3.5 py-2 text-xs rounded-xl border border-line bg-surface-1 focus:border-brand-500 outline-none"
                      />
                    </div>
                    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div class="flex flex-wrap items-center gap-4">
                        <label class="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium">
                          <input id="admin-chat-delete-check" type="checkbox" ${m.deleteMessage ? 'checked' : ''} class="rounded border-line" />
                          <span>Remove message</span>
                        </label>
                        <label class="inline-flex items-center gap-1.5 cursor-pointer text-brand-700 font-semibold">
                          <input id="admin-chat-save-next" type="checkbox" ${m.saveAndNext ? 'checked' : ''} class="rounded border-line" />
                          <span>Save &amp; Next →</span>
                        </label>
                      </div>
                      <div class="flex items-center gap-1.5">
                        <span class="text-slate-500">Mute:</span>
                        <select id="admin-chat-mute-mins" class="text-xs bg-surface-1 border border-line rounded-lg px-2 py-1 font-semibold">
                          <option value="15" ${m.muteMinutes === 15 ? 'selected' : ''}>15 min</option>
                          <option value="60" ${m.muteMinutes === 60 ? 'selected' : ''}>1 hour</option>
                          <option value="1440" ${m.muteMinutes === 1440 ? 'selected' : ''}>24 hours</option>
                          <option value="10080" ${m.muteMinutes === 10080 ? 'selected' : ''}>7 days</option>
                        </select>
                      </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-2 pt-1">
                      ${
                        d.isQuarantined
                          ? `<button type="button" data-exec-chat-action="UNHIDE" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-inverse text-xs font-semibold cursor-pointer">
                              Approve &amp; Unhide
                            </button>`
                          : `<button type="button" data-exec-chat-action="DISMISS" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl border border-line bg-surface-1 hover:bg-surface-3 text-slate-700 text-xs font-semibold cursor-pointer">
                              Dismiss
                            </button>`
                      }
                      <button type="button" data-exec-chat-action="WARN" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl bg-amber-600 hover:bg-amber-700 text-inverse text-xs font-semibold cursor-pointer">
                        Warning
                      </button>
                      <button type="button" data-exec-chat-action="MUTE" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold cursor-pointer">
                        Mute
                      </button>
                      <button type="button" data-exec-chat-action="RESTRICT_POSTING" ${m.submitting ? 'disabled' : ''} class="px-3 min-h-9 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-truewhite text-xs font-semibold cursor-pointer">
                        Restrict (Read-Only)
                      </button>
                    </div>
                  </div>`
                : d
                ? `<div class="px-6 py-3 border-t border-line bg-surface-2 text-xs text-slate-600 shrink-0">
                    Resolution: <strong>${escapeHtml(d.resolutionAction || d.status)}</strong>${d.reviewNote ? ` · ${escapeHtml(d.reviewNote)}` : ''}
                  </div>`
                : ''
            }
          </div>
        </div>
      `;
    }

    if (adminState.purgeConfirmPost) {
      const p = adminState.purgeConfirmPost;
      return `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4" data-admin-modal-backdrop>
          <div role="dialog" aria-modal="true" class="admin-console w-full max-w-md bg-surface-1 rounded-2xl border border-red-200 shadow-xl p-6 space-y-4">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <i data-lucide="alert-triangle" class="w-5 h-5"></i>
              </div>
              <div>
                <h2 class="text-base font-bold text-slate-900">Permanently Purge Post?</h2>
                <p class="text-xs text-slate-600 mt-1">This irreversibly deletes the post and its comments/reactions from the database. An audit log snapshot will remain.</p>
              </div>
            </div>
            <p dir="auto" class="text-xs text-slate-700 bg-surface-2 border border-line rounded-xl p-3 line-clamp-3">“${escapeHtml(p.preview)}”</p>
            <div class="flex items-center justify-end gap-2">
              <button type="button" data-close-admin-modal ${p.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-xl cursor-pointer">
                Cancel
              </button>
              <button type="button" id="confirm-purge-post-btn" ${p.submitting ? 'disabled' : ''} class="bg-red-600 hover:bg-red-700 text-inverse text-xs font-semibold px-4 min-h-9 rounded-xl cursor-pointer disabled:opacity-60">
                ${p.submitting ? 'Purging…' : 'Confirm Permanent Purge'}
              </button>
            </div>
          </div>
        </div>
      `;
    }

    if (adminState.support.deleteConfirmSessionId) {
      const sid = adminState.support.deleteConfirmSessionId;
      return `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4" data-admin-modal-backdrop>
          <div role="dialog" aria-modal="true" class="admin-console w-full max-w-md bg-surface-1 rounded-2xl border border-red-200 shadow-xl p-6 space-y-4">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <i data-lucide="trash-2" class="w-5 h-5"></i>
              </div>
              <div>
                <h2 class="text-base font-bold text-slate-900">Delete Support Conversation?</h2>
                <p class="text-xs text-slate-600 mt-1">This permanently removes session <span class="font-mono">${escapeHtml(sid.slice(0, 12))}</span> and all of its messages.</p>
              </div>
            </div>
            <div class="flex items-center justify-end gap-2">
              <button type="button" data-close-admin-modal class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-xl cursor-pointer">
                Cancel
              </button>
              <button type="button" id="confirm-delete-support-session-btn" data-session-id="${escapeHtml(sid)}" class="bg-red-600 hover:bg-red-700 text-truewhite text-xs font-semibold px-4 min-h-9 rounded-xl cursor-pointer">
                Delete Conversation
              </button>
            </div>
          </div>
        </div>
      `;
    }

    return null;
  }

  // Keyboard shortcuts for open drawers

  Object.assign(A, { renderModals });
})();
