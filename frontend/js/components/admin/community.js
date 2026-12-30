(function () {
  const A = window.AdminPanelApp;
  const { escapeHtml, formatShortDate } = window.Validators;
  const {
    adminState,
    toast,
    rerender,
    rerenderModal,
    avatar,
    renderSkeletonList,
    renderPaginationBar,
    renderClickableStudentLink,
  } = A;

  async function loadClubsAndAppeals() {
    adminState.clubRequestsLoading = true;
    adminState.appealsLoading = true;
    rerender();
    try {
      const [clubs, appealsRes] = await Promise.all([
        window.DataService.getAdminClubRequests(adminState.clubStatus, 1, 50),
        window.DataService.getAdminAppeals({
          status: adminState.appealsStatus,
          limit: 50,
        }),
      ]);
      adminState.clubRequests = clubs || [];
      adminState.appeals = appealsRes.items || [];
    } catch (err) {
      toast(err?.message || 'Unable to load requests and appeals.', true);
    } finally {
      adminState.clubRequestsLoading = false;
      adminState.appealsLoading = false;
      rerender();
    }
  }

  async function loadUsersOnly() {
    adminState.usersLoading = true;
    rerender();
    try {
      const usersRes = await window.DataService.getAdminUsers({
        filter: adminState.usersFilter === 'ALL' ? '' : adminState.usersFilter,
        search: adminState.usersSearch,
        page: adminState.usersPage,
        limit: 20,
      });
      adminState.users = usersRes.items || [];
      adminState.usersMeta = usersRes.meta || null;
    } catch (err) {
      toast(err?.message || 'Unable to load users.', true);
    } finally {
      adminState.usersLoading = false;
      rerender();
    }
  }

  async function loadWatchlist() {
    adminState.watchlistLoading = true;
    rerender();
    try {
      adminState.watchlistRules = await window.DataService.getAdminWatchlist();
    } catch (err) {
      toast(err?.message || 'Unable to load watchlist rules.', true);
    } finally {
      adminState.watchlistLoading = false;
      rerender();
    }
  }


  async function loadAcademics() {
    const ac = adminState.academics;
    ac.loading = true;
    ac.courseRequestsLoading = true;
    ac.error = null;
    rerender();
    try {
      const [departments, courses, classGroups, courseRequests] = await Promise.all([
        window.DataService.getDepartments(),
        window.DataService.getCourses(),
        window.DataService.getClassGroups({ limit: 100 }),
        window.DataService.getAdminCourseGroupRequests(
          ac.courseRequestsStatus || 'PENDING',
          1,
          50
        ),
      ]);
      ac.departments = Array.isArray(departments) ? departments : [];
      ac.courses = Array.isArray(courses) ? courses : [];
      ac.classGroups = Array.isArray(classGroups) ? classGroups : [];
      ac.courseRequests = Array.isArray(courseRequests) ? courseRequests : [];
    } catch (err) {
      ac.error = err?.message || 'Unable to load academic structure.';
    } finally {
      ac.loading = false;
      ac.courseRequestsLoading = false;
      rerender();
    }
  }


  async function openDossierDrawer(userId) {
    if (!userId) return;
    adminState.dossierDrawer = {
      userId,
      loading: true,
      data: null,
      error: '',
      activeSubTab: 'sanctions',
      actionReason: '',
      muteMinutes: 60,
      submitting: false,
    };
    rerenderModal();
    try {
      const data = await window.DataService.getAdminUserDossier(userId);
      if (adminState.dossierDrawer?.userId === userId) {
        adminState.dossierDrawer.data = data;
        adminState.dossierDrawer.loading = false;
        rerenderModal();
      }
    } catch (err) {
      if (adminState.dossierDrawer) {
        adminState.dossierDrawer.loading = false;
        adminState.dossierDrawer.error =
          err?.message || 'Unable to load student moderation dossier.';
        rerenderModal();
      }
    }
  }


  function renderClubsAndAppealsTab() {
    return `
      <div class="space-y-5">
        <!-- Support & Privilege Reinstatement Appeals -->
        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-bold text-slate-900">Privilege Reinstatement Appeals</h2>
              <p class="text-xs text-slate-500">Review support appeals from students whose posting privileges were restricted.</p>
            </div>
            <select id="admin-appeals-status-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="PENDING" ${adminState.appealsStatus === 'PENDING' ? 'selected' : ''}>Pending</option>
              <option value="APPROVED" ${adminState.appealsStatus === 'APPROVED' ? 'selected' : ''}>Approved</option>
              <option value="REJECTED" ${adminState.appealsStatus === 'REJECTED' ? 'selected' : ''}>Declined</option>
              <option value="ALL" ${adminState.appealsStatus === 'ALL' ? 'selected' : ''}>All</option>
            </select>
          </div>
          ${
            adminState.appealsLoading
              ? renderSkeletonList(2)
              : adminState.appeals.length === 0
              ? `<p class="text-xs text-slate-500 py-6 text-center">No privilege reinstatement appeals match this filter.</p>`
              : `<div class="space-y-3">
                  ${adminState.appeals
                    .map((a) => {
                      const busy = adminState.busyKeys.has(`appeal-${a.appealId}`);
                      const noteVal = adminState.appealNotes[a.appealId] || '';
                      return `
                        <div class="p-4 rounded-xl bg-surface-2 border border-line space-y-3">
                          <div class="flex flex-wrap items-start justify-between gap-2">
                            <div class="flex items-center gap-2.5">
                              ${avatar(a.user, 'sm')}
                              <div>
                                <div class="flex flex-wrap items-center gap-2">
                                  ${renderClickableStudentLink(a.user, 'Student')}
                                  <span class="text-xs text-slate-500">@${escapeHtml(a.user?.username || 'student')} · ${escapeHtml(a.user?.universityEmail || '')}</span>
                                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-700">${escapeHtml(a.status)}</span>
                                </div>
                                ${
                                  a.user?.restrictionReason
                                    ? `<p class="text-[11px] text-amber-800 mt-1">Original restriction: ${escapeHtml(a.user.restrictionReason)}</p>`
                                    : ''
                                }
                              </div>
                            </div>
                            <span class="text-[11px] text-slate-500">${formatShortDate(a.createdAt)}</span>
                          </div>
                          <p dir="auto" class="text-xs text-slate-800 bg-surface-1 border border-line rounded-xl p-3 whitespace-pre-line">${escapeHtml(a.message)}</p>
                          ${
                            a.status === 'PENDING'
                              ? `<div class="flex flex-col sm:flex-row gap-2">
                                  <input
                                    type="text"
                                    data-appeal-note="${escapeHtml(a.appealId)}"
                                    value="${escapeHtml(noteVal)}"
                                    placeholder="Optional support review note…"
                                    class="flex-1 text-xs bg-surface-1 border border-line rounded-xl px-3 py-2 outline-none focus:border-brand-500"
                                  />
                                  <div class="flex items-center gap-2 shrink-0">
                                    <button type="button" data-review-appeal="${escapeHtml(a.appealId)}" data-appeal-decision="APPROVED" ${busy ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer">
                                      <i data-lucide="check" class="w-3.5 h-3.5"></i>
                                      <span>Approve &amp; Restore</span>
                                    </button>
                                    <button type="button" data-review-appeal="${escapeHtml(a.appealId)}" data-appeal-decision="REJECTED" ${busy ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer">
                                      <i data-lucide="x" class="w-3.5 h-3.5"></i>
                                      <span>Decline</span>
                                    </button>
                                  </div>
                                </div>`
                              : a.reviewNote
                              ? `<p class="text-[11px] text-slate-500">Review note: ${escapeHtml(a.reviewNote)}</p>`
                              : ''
                          }
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>

        <!-- Club Creation Requests -->
        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-bold text-slate-900">Club Creation Proposals</h2>
              <p class="text-xs text-slate-500">Approve or reject new student club applications.</p>
            </div>
            <select id="admin-clubs-status-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="PENDING" ${adminState.clubStatus === 'PENDING' ? 'selected' : ''}>Pending</option>
              <option value="APPROVED" ${adminState.clubStatus === 'APPROVED' ? 'selected' : ''}>Approved</option>
              <option value="REJECTED" ${adminState.clubStatus === 'REJECTED' ? 'selected' : ''}>Rejected</option>
              <option value="ALL" ${adminState.clubStatus === 'ALL' ? 'selected' : ''}>All</option>
            </select>
          </div>
          ${
            adminState.clubRequestsLoading
              ? renderSkeletonList(2)
              : adminState.clubRequests.length === 0
              ? `<p class="text-xs text-slate-500 py-6 text-center">No club creation requests match this filter.</p>`
              : `<div class="space-y-3">
                  ${adminState.clubRequests
                    .map((req) => {
                      const busy = adminState.busyKeys.has(`club-${req.requestId}`);
                      const noteVal = adminState.clubNotes[req.requestId] || '';
                      return `
                        <div class="p-4 rounded-xl bg-surface-2 border border-line space-y-3">
                          <div class="flex flex-wrap items-center gap-2">
                            <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">${escapeHtml(req.category || 'Club')}</span>
                            <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-600">${escapeHtml(req.status)}</span>
                            <span class="text-[11px] text-slate-500">Submitted ${formatShortDate(req.submittedAt)}</span>
                          </div>
                          <h3 class="text-sm font-bold text-slate-900">${escapeHtml(req.proposedName)}</h3>
                          ${req.description ? `<p dir="auto" class="text-xs text-slate-700 leading-relaxed">${escapeHtml(req.description)}</p>` : ''}
                          <p class="text-[11px] text-slate-500">
                            Requested by ${renderClickableStudentLink(req.requester, 'Student')} (@${escapeHtml(req.requester?.username || 'student')})
                          </p>
                          ${
                            req.status === 'PENDING'
                              ? `<div class="flex flex-col sm:flex-row gap-2 pt-2 border-t border-line">
                                  <input
                                    type="text"
                                    data-club-note="${escapeHtml(req.requestId)}"
                                    value="${escapeHtml(noteVal)}"
                                    placeholder="Optional review note…"
                                    class="flex-1 text-xs bg-surface-1 border border-line rounded-xl px-3 py-2 outline-none focus:border-brand-500"
                                  />
                                  <div class="flex items-center gap-2 shrink-0">
                                    <button type="button" data-review-club-proposal="${escapeHtml(req.requestId)}" data-club-decision="APPROVED" ${busy ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer">
                                      <i data-lucide="check" class="w-3.5 h-3.5"></i>
                                      <span>Approve</span>
                                    </button>
                                    <button type="button" data-review-club-proposal="${escapeHtml(req.requestId)}" data-club-decision="REJECTED" ${busy ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer">
                                      <i data-lucide="x" class="w-3.5 h-3.5"></i>
                                      <span>Reject</span>
                                    </button>
                                  </div>
                                </div>`
                              : ''
                          }
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>
      </div>
    `;
  }

  function renderAcademicsTab() {
    const ac = adminState.academics;
    return `
      <div class="space-y-5">
        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 flex items-center justify-between gap-3">
          <div>
            <h2 class="text-sm font-bold text-slate-900">Academic Structure Management</h2>
            <p class="text-xs text-slate-500">Create university departments, courses, and semester class groups.</p>
          </div>
          <button type="button" id="admin-academics-refresh-btn" class="text-xs font-semibold px-3 min-h-9 rounded-xl border border-line bg-surface-2 hover:bg-surface-3 text-slate-700 cursor-pointer">
            Refresh
          </button>
        </div>

        ${
          ac.error
            ? `<div role="alert" class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(ac.error)}</div>`
            : ''
        }
        ${ac.loading ? renderSkeletonList(2) : ''}

        <!-- Student Course Group Requests -->
        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Student Course Group Requests</h3>
              <p class="text-xs text-slate-500">Approve student requests to create new official course groups and auto-enroll the requester.</p>
            </div>
            <select id="admin-course-requests-status-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="PENDING" ${(ac.courseRequestsStatus || 'PENDING') === 'PENDING' ? 'selected' : ''}>Pending</option>
              <option value="APPROVED" ${ac.courseRequestsStatus === 'APPROVED' ? 'selected' : ''}>Approved</option>
              <option value="REJECTED" ${ac.courseRequestsStatus === 'REJECTED' ? 'selected' : ''}>Rejected</option>
              <option value="ALL" ${ac.courseRequestsStatus === 'ALL' ? 'selected' : ''}>All</option>
            </select>
          </div>
          ${
            ac.courseRequestsLoading
              ? renderSkeletonList(2)
              : !ac.courseRequests || ac.courseRequests.length === 0
              ? `<p class="text-xs text-slate-500 py-5 text-center">No course group requests match this filter.</p>`
              : `<div class="space-y-3">
                  ${ac.courseRequests
                    .map((req) => {
                      const busy = adminState.busyKeys.has(`cg-req-${req.requestId}`);
                      const noteVal = (ac.courseRequestNotes && ac.courseRequestNotes[req.requestId]) || '';
                      return `
                        <div class="p-4 rounded-xl bg-surface-2 border border-line space-y-2.5">
                          <div class="flex flex-wrap items-center gap-2">
                            <span data-i18n-skip class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">${escapeHtml(req.courseCode)}</span>
                            <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-600">${escapeHtml(req.status)}</span>
                            ${
                              req.isCustomCourse
                                ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Custom Course</span>`
                                : ''
                            }
                            <span class="text-[11px] text-slate-500">Submitted ${formatShortDate(req.submittedAt)}</span>
                          </div>
                          <h4 data-i18n-skip class="text-sm font-bold text-slate-900">${escapeHtml(req.courseName)}</h4>
                          ${req.description ? `<p dir="auto" class="text-xs text-slate-700 leading-relaxed">${escapeHtml(req.description)}</p>` : ''}
                          <p class="text-[11px] text-slate-500">
                            Requested by ${renderClickableStudentLink(req.requester, 'Student')} (@${escapeHtml(req.requester?.username || 'student')})
                          </p>
                          ${
                            req.status === 'PENDING'
                              ? `<div class="flex flex-col sm:flex-row gap-2 pt-2 border-t border-line">
                                  <input
                                    type="text"
                                    data-course-req-note="${escapeHtml(req.requestId)}"
                                    value="${escapeHtml(noteVal)}"
                                    placeholder="Optional review note…"
                                    class="flex-1 text-xs bg-surface-1 border border-line rounded-xl px-3 py-2 outline-none focus:border-brand-500"
                                  />
                                  <div class="flex items-center gap-2 shrink-0">
                                    <button type="button" data-review-course-group-request="${escapeHtml(req.requestId)}" data-cg-decision="APPROVED" ${busy ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer">
                                      <i data-lucide="check" class="w-3.5 h-3.5"></i>
                                      <span>Approve &amp; Create Group</span>
                                    </button>
                                    <button type="button" data-review-course-group-request="${escapeHtml(req.requestId)}" data-cg-decision="REJECTED" ${busy ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer">
                                      <i data-lucide="x" class="w-3.5 h-3.5"></i>
                                      <span>Reject</span>
                                    </button>
                                  </div>
                                </div>`
                              : req.reviewNote
                              ? `<p class="text-[11px] text-slate-600">Review note: ${escapeHtml(req.reviewNote)}</p>`
                              : ''
                          }
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <!-- Departments -->
          <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
            <h3 class="text-sm font-bold text-slate-900">Departments (${ac.departments.length})</h3>
            <form id="admin-create-dept-form" class="space-y-2.5 p-3 rounded-xl bg-surface-2 border border-line">
              <input id="admin-dept-name" type="text" required minlength="2" maxlength="150" placeholder="Department name (e.g. Computer Science)" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500" />
              <input id="admin-dept-code" type="text" required minlength="2" maxlength="20" placeholder="Code (e.g. CS)" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500 uppercase" />
              <input id="admin-dept-desc" type="text" maxlength="1000" placeholder="Short description (optional)" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500" />
              <button type="submit" ${ac.submitting ? 'disabled' : ''} class="w-full bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold min-h-9 rounded-lg cursor-pointer disabled:opacity-60">Add Department</button>
            </form>
            <ul class="divide-y divide-line max-h-64 overflow-y-auto text-xs">
              ${
                ac.departments.length === 0
                  ? `<li class="py-3 text-slate-500">No departments found.</li>`
                  : ac.departments
                      .map(
                        (d) => `
                <li class="py-2.5">
                  <div class="font-semibold text-slate-900">${escapeHtml(d.code)} — ${escapeHtml(d.name)}</div>
                  ${d.description ? `<p class="text-[11px] text-slate-500">${escapeHtml(d.description)}</p>` : ''}
                </li>`
                      )
                      .join('')
              }
            </ul>
          </div>

          <!-- Courses -->
          <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
            <h3 class="text-sm font-bold text-slate-900">Courses (${ac.courses.length})</h3>
            <form id="admin-create-course-form" class="space-y-2.5 p-3 rounded-xl bg-surface-2 border border-line">
              <select id="admin-course-dept" required class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500">
                <option value="">Select department…</option>
                ${ac.departments
                  .map(
                    (d) =>
                      `<option value="${escapeHtml(d.departmentId)}">${escapeHtml(d.code)} — ${escapeHtml(d.name)}</option>`
                  )
                  .join('')}
              </select>
              <div class="grid grid-cols-2 gap-2">
                <input id="admin-course-code" type="text" required minlength="2" maxlength="50" placeholder="Code (CS301)" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500 uppercase" />
                <input id="admin-course-credits" type="number" min="1" max="12" value="3" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500" />
              </div>
              <input id="admin-course-name" type="text" required minlength="2" maxlength="150" placeholder="Course name" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500" />
              <button type="submit" ${ac.submitting || ac.departments.length === 0 ? 'disabled' : ''} class="w-full bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold min-h-9 rounded-lg cursor-pointer disabled:opacity-60">Add Course</button>
            </form>
            <ul class="divide-y divide-line max-h-64 overflow-y-auto text-xs">
              ${
                ac.courses.length === 0
                  ? `<li class="py-3 text-slate-500">No courses found.</li>`
                  : ac.courses
                      .map(
                        (c) => `
                <li class="py-2.5">
                  <div class="font-semibold text-slate-900">${escapeHtml(c.courseCode)} — ${escapeHtml(c.courseName)}</div>
                  <p class="text-[11px] text-slate-500">${escapeHtml(c.departmentCode || '')} · ${Number(c.creditHours || 3)} credits</p>
                </li>`
                      )
                      .join('')
              }
            </ul>
          </div>

          <!-- Class Groups -->
          <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
            <h3 class="text-sm font-bold text-slate-900">Class Groups (${ac.classGroups.length})</h3>
            <form id="admin-create-classgroup-form" class="space-y-2.5 p-3 rounded-xl bg-surface-2 border border-line">
              <select id="admin-cg-course" required class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500">
                <option value="">Select course…</option>
                ${ac.courses
                  .map(
                    (c) =>
                      `<option value="${escapeHtml(c.courseId)}">${escapeHtml(c.courseCode)} — ${escapeHtml(c.courseName)}</option>`
                  )
                  .join('')}
              </select>
              <input id="admin-cg-title" type="text" required minlength="2" maxlength="150" placeholder="Group title (e.g. Section A — Fall)" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500" />
              <div class="grid grid-cols-2 gap-2">
                <input id="admin-cg-semester" type="text" required minlength="2" maxlength="50" value="Fall" placeholder="Semester" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500" />
                <input id="admin-cg-year" type="number" required min="2020" max="2100" value="${new Date().getFullYear()}" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500" />
              </div>
              <input id="admin-cg-desc" type="text" maxlength="2000" placeholder="Description (optional)" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 outline-none focus:border-brand-500" />
              <button type="submit" ${ac.submitting || ac.courses.length === 0 ? 'disabled' : ''} class="w-full bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold min-h-9 rounded-lg cursor-pointer disabled:opacity-60">Add Class Group</button>
            </form>
            <ul class="divide-y divide-line max-h-64 overflow-y-auto text-xs">
              ${
                ac.classGroups.length === 0
                  ? `<li class="py-3 text-slate-500">No class groups found.</li>`
                  : ac.classGroups
                      .map(
                        (g) => `
                <li class="py-2.5">
                  <div class="font-semibold text-slate-900">${escapeHtml(g.courseCode || '')} — ${escapeHtml(g.title)}</div>
                  <p class="text-[11px] text-slate-500">${escapeHtml(g.semester)} ${escapeHtml(String(g.academicYear || ''))} · ${Number(g.membersCount || 0)} members</p>
                </li>`
                      )
                      .join('')
              }
            </ul>
          </div>
        </div>
      </div>
    `;
  }

  function renderUsersTab() {
    return `
      <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 class="text-sm font-bold text-slate-900">Campus Users &amp; Privilege Management</h2>
            <p class="text-xs text-slate-500">Click any student to open their full Moderation Dossier, restore posting privileges, or manage roles.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select id="admin-users-filter" class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
              <option value="ALL" ${adminState.usersFilter === 'ALL' ? 'selected' : ''}>All Users</option>
              <option value="RESTRICTED" ${adminState.usersFilter === 'RESTRICTED' ? 'selected' : ''}>Posting Restricted</option>
              <option value="MUTED" ${adminState.usersFilter === 'MUTED' ? 'selected' : ''}>Timed Out (Muted)</option>
              <option value="SUSPENDED" ${adminState.usersFilter === 'SUSPENDED' ? 'selected' : ''}>Emergency Suspended</option>
            </select>
            <input
              id="admin-users-search"
              type="search"
              value="${escapeHtml(adminState.usersSearch)}"
              placeholder="Search name, email, ID…"
              class="text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 w-52 focus:bg-surface-1 focus:border-brand-500 outline-none"
            />
          </div>
        </div>

        ${
          adminState.usersLoading
            ? renderSkeletonList(4)
            : adminState.users.length === 0
            ? `<p class="text-xs text-slate-500 py-8 text-center">No users match this filter.</p>`
            : `<div class="space-y-2.5">
                ${adminState.users
                  .map((u) => {
                    const isMuted =
                      u.mutedUntil && new Date(u.mutedUntil).getTime() > Date.now();
                    const busy = adminState.busyKeys.has(`user-${u.userId}`);
                    return `
                      <div class="p-3.5 rounded-xl bg-surface-2 border border-line flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div class="flex items-center gap-3 min-w-0">
                          ${avatar({ ...u.profile, userId: u.userId }, 'sm')}
                          <div class="min-w-0 space-y-1">
                            <div class="flex flex-wrap items-center gap-2">
                              ${renderClickableStudentLink({ userId: u.userId, fullName: u.profile?.fullName || u.universityEmail })}
                              <span data-i18n-skip class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">${escapeHtml(window.I18n?.translateRole ? window.I18n.translateRole(u.role) : u.role)}</span>
                              ${
                                u.profile?.departmentCode
                                  ? `<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-600">${escapeHtml(u.profile.departmentCode)}</span>`
                                  : ''
                              }
                              ${
                                u.isPostingRestricted
                                  ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gold-50 text-gold-700 border border-gold-200">Restricted (Read-Only)</span>`
                                  : ''
                              }
                              ${
                                isMuted
                                  ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Muted until ${formatShortDate(u.mutedUntil)}</span>`
                                  : ''
                              }
                              ${
                                !u.isActive
                                  ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">Suspended</span>`
                                  : ''
                              }
                              ${
                                u.warningsCount > 0
                                  ? `<span class="text-[10px] font-semibold text-slate-600">${u.warningsCount} warning(s)</span>`
                                  : ''
                              }
                            </div>
                            <p class="text-[11px] text-slate-500 truncate">${escapeHtml(u.universityEmail)}${u.profile?.studentId ? ` · ID: ${escapeHtml(u.profile.studentId)}` : ''}</p>
                          </div>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 shrink-0">
                          <button type="button" data-open-dossier="${escapeHtml(u.userId)}" class="inline-flex items-center gap-1 text-xs font-semibold px-3 min-h-8 rounded-lg border border-line bg-surface-1 hover:bg-brand-50 hover:text-brand-700 text-slate-700 cursor-pointer">
                            <i data-lucide="file-badge" class="w-3.5 h-3.5"></i>
                            <span>Dossier</span>
                          </button>
                          ${
                            u.isPostingRestricted || isMuted
                              ? `<button type="button" data-restore-user-posting="${escapeHtml(u.userId)}" ${busy ? 'disabled' : ''} class="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-inverse text-xs font-semibold px-3 min-h-8 rounded-lg cursor-pointer">
                                  <i data-lucide="unlock" class="w-3.5 h-3.5"></i>
                                  <span>Restore Privileges</span>
                                </button>`
                              : ''
                          }
                          ${
                            u.role !== 'ADMIN'
                              ? `<button type="button" data-toggle-user-active="${escapeHtml(u.userId)}" data-next-active="${!u.isActive}" ${busy ? 'disabled' : ''} class="text-xs font-semibold px-3 min-h-8 rounded-lg border border-line bg-surface-1 hover:bg-surface-3 text-slate-700 cursor-pointer disabled:opacity-60">
                                  ${u.isActive ? 'Emergency Suspend' : 'Reactivate Account'}
                                </button>
                                ${
                                  u.userId !== window.AuthService?.getCurrentUser?.()?.userId
                                    ? `<button type="button" data-delete-admin-user="${escapeHtml(u.userId)}" ${busy ? 'disabled' : ''} class="text-xs font-semibold px-3 min-h-8 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer disabled:opacity-60">
                                        Delete User
                                      </button>`
                                    : ''
                                }`
                              : ''
                          }
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }

        ${renderPaginationBar('users', adminState.usersMeta)}
      </div>
    `;
  }

  function renderWatchlistTab() {
    const f = adminState.watchlistForm;
    return `
      <div class="space-y-4">
        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
          <div>
            <h2 class="text-sm font-bold text-slate-900">Spam-Link &amp; Keyword Watchlist</h2>
            <p class="text-xs text-slate-500">Automatically flag or quarantine posts, comments, and chat messages containing banned domains, essay mills, or abusive terms.</p>
          </div>

          <form id="admin-watchlist-form" class="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div class="md:col-span-4">
              <label for="watchlist-pattern-input" class="block text-[11px] font-semibold text-slate-600 mb-1">Keyword or Domain Pattern</label>
              <input id="watchlist-pattern-input" type="text" required value="${escapeHtml(f.pattern)}" placeholder="e.g. essay-scam.com or leaked exam" class="w-full text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 outline-none focus:bg-surface-1 focus:border-brand-500" />
            </div>
            <div class="md:col-span-2">
              <label for="watchlist-type-select" class="block text-[11px] font-semibold text-slate-600 mb-1">Match Type</label>
              <select id="watchlist-type-select" class="w-full text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
                <option value="KEYWORD" ${f.matchType === 'KEYWORD' ? 'selected' : ''}>Keyword</option>
                <option value="DOMAIN" ${f.matchType === 'DOMAIN' ? 'selected' : ''}>Spam Domain</option>
              </select>
            </div>
            <div class="md:col-span-2">
              <label for="watchlist-action-select" class="block text-[11px] font-semibold text-slate-600 mb-1">Action Mode</label>
              <select id="watchlist-action-select" class="w-full text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 font-semibold text-slate-700">
                <option value="FLAG" ${f.actionMode === 'FLAG' ? 'selected' : ''}>Soft Flag to Queue</option>
                <option value="QUARANTINE" ${f.actionMode === 'QUARANTINE' ? 'selected' : ''}>Auto-Quarantine</option>
              </select>
            </div>
            <div class="md:col-span-2">
              <label for="watchlist-reason-input" class="block text-[11px] font-semibold text-slate-600 mb-1">Report Label</label>
              <input id="watchlist-reason-input" type="text" value="${escapeHtml(f.reasonLabel)}" placeholder="WATCHLIST_MATCH" class="w-full text-xs bg-surface-2 border border-line rounded-xl px-3 min-h-9 outline-none focus:bg-surface-1 focus:border-brand-500" />
            </div>
            <div class="md:col-span-2">
              <button type="submit" ${f.submitting ? 'disabled' : ''} class="w-full inline-flex items-center justify-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-xs font-semibold px-3 min-h-9 rounded-xl cursor-pointer">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>${f.submitting ? 'Adding…' : 'Add Rule'}</span>
              </button>
            </div>
          </form>
        </div>

        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">Active &amp; Paused Rules (${adminState.watchlistRules.length})</h3>
          </div>
          ${
            adminState.watchlistLoading
              ? renderSkeletonList(3)
              : adminState.watchlistRules.length === 0
              ? `<div class="py-10 text-center space-y-2 border border-dashed border-line rounded-xl">
                  <i data-lucide="shield-check" class="w-8 h-8 text-emerald-600 mx-auto"></i>
                  <p class="text-sm font-semibold text-slate-900">No watchlist rules configured</p>
                  <p class="text-xs text-slate-500">Add a keyword or spam domain above to start automated campus screening.</p>
                </div>`
              : `<div class="space-y-2.5">
                  ${adminState.watchlistRules
                    .map((w) => {
                      const busy = adminState.busyKeys.has(`wl-${w.ruleId}`);
                      return `
                        <div class="p-3.5 rounded-xl bg-surface-2 border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div class="min-w-0 space-y-1">
                            <div class="flex flex-wrap items-center gap-2">
                              <span class="font-mono font-bold text-slate-900 bg-surface-1 px-2.5 py-0.5 rounded-lg border border-line">${escapeHtml(w.pattern)}</span>
                              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">${escapeHtml(w.matchType)}</span>
                              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                w.actionMode === 'QUARANTINE'
                                  ? 'bg-red-50 text-red-700 border border-red-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }">${w.actionMode === 'QUARANTINE' ? 'Auto-Quarantine' : 'Soft Flag'}</span>
                              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                w.isActive
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-surface-1 text-slate-500 border border-line'
                              }">${w.isActive ? 'Active' : 'Paused'}</span>
                              <span class="text-[11px] font-semibold text-slate-600">${w.hitCount} match(es)</span>
                            </div>
                            <p class="text-[11px] text-slate-500">Label: ${escapeHtml(w.reasonLabel)} · Created by ${escapeHtml(w.creatorName || 'Admin')} · ${formatShortDate(w.createdAt)}</p>
                          </div>
                          <div class="flex flex-wrap items-center gap-2 shrink-0">
                            <button type="button" data-toggle-watchlist-active="${escapeHtml(w.ruleId)}" data-next-active="${!w.isActive}" ${busy ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg border border-line bg-surface-1 hover:bg-surface-3 text-slate-700 font-semibold cursor-pointer">
                              ${w.isActive ? 'Pause' : 'Enable'}
                            </button>
                            <button type="button" data-toggle-watchlist-mode="${escapeHtml(w.ruleId)}" data-next-mode="${w.actionMode === 'FLAG' ? 'QUARANTINE' : 'FLAG'}" ${busy ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg border border-line bg-surface-1 hover:bg-brand-50 hover:text-brand-700 text-slate-700 font-semibold cursor-pointer">
                              Switch to ${w.actionMode === 'FLAG' ? 'Quarantine' : 'Soft Flag'}
                            </button>
                            <button type="button" data-delete-watchlist-rule="${escapeHtml(w.ruleId)}" ${busy ? 'disabled' : ''} class="px-3 min-h-8 rounded-lg bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 font-semibold cursor-pointer">
                              Delete
                            </button>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>
      </div>
    `;
  }


  Object.assign(A, {
    loadClubsAndAppeals,
    loadUsersOnly,
    loadWatchlist,
    loadAcademics,
    openDossierDrawer,
    renderClubsAndAppealsTab,
    renderAcademicsTab,
    renderUsersTab,
    renderWatchlistTab,
  });
})();
