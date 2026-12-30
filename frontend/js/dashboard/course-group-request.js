(function () {
  const D = window.DashboardApp;
  const { escapeHtml, formatShortDate } = window.Validators;
  const {
    state,
    showToast,
    renderShell,
    renderModal,
    isUserRestrictedOrMuted,
    renderWriteRestrictionBanner,
  } = D;

  function catalogApi() {
    return window.MasterCourseCatalog || {
      COURSES: [],
      cleanCourseCode: (s) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase(),
      normalizeCourseCode: (s) => String(s || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, ''),
      looksLikeCourseCode: () => false,
      filterCourses: (q, list) => list || [],
      findExistingGroupByCode: () => null,
    };
  }

  function buildInitialCatalog() {
    const cat = catalogApi();
    return cat.COURSES.map((item) => {
      const existingGroup = cat.findExistingGroupByCode(item.code, state.classGroups);
      return {
        ...item,
        existsInSystem: Boolean(existingGroup),
        existingGroupId: existingGroup?.groupId || null,
        existingGroupTitle: existingGroup?.title || null,
        hasPendingRequest: false,
      };
    });
  }

  function getActiveCatalog(modal) {
    if (modal && Array.isArray(modal.catalog) && modal.catalog.length > 0) {
      return modal.catalog;
    }
    return buildInitialCatalog();
  }

  function getFilteredCourses(modal) {
    if (!modal) return [];
    const cat = catalogApi();
    return cat.filterCourses(modal.searchQuery || '', getActiveCatalog(modal));
  }

  function evaluateDuplicateStatus(courseCode, modal) {
    const cat = catalogApi();
    const norm = cat.normalizeCourseCode(courseCode);
    if (!norm || norm.length < 2) return null;

    // 1. Check live loaded class groups first
    const existingGroup = cat.findExistingGroupByCode(courseCode, state.classGroups);
    if (existingGroup) {
      return {
        kind: 'EXISTING_GROUP',
        code: existingGroup.courseCode || cat.cleanCourseCode(courseCode),
        title:
          existingGroup.title ||
          `${existingGroup.courseCode || cat.cleanCourseCode(courseCode)} - ${existingGroup.courseName || ''}`.trim(),
        groupId: existingGroup.groupId || null,
        message: `This course group ("${existingGroup.courseCode || cat.cleanCourseCode(courseCode)}") is already in the system.`,
      };
    }

    // 2. Check synced catalog metadata (covers groups beyond local cache & pending requests)
    const list = getActiveCatalog(modal);
    const catalogMatch = list.find((item) => item.normalizedCode === norm);
    if (catalogMatch?.existsInSystem) {
      return {
        kind: 'EXISTING_GROUP',
        code: catalogMatch.code,
        title: catalogMatch.existingGroupTitle || catalogMatch.label,
        groupId: catalogMatch.existingGroupId || null,
        message: `This course group ("${catalogMatch.label}") is already in the system.`,
      };
    }
    if (catalogMatch?.hasPendingRequest) {
      return {
        kind: 'PENDING_REQUEST',
        code: catalogMatch.code,
        title: catalogMatch.label,
        groupId: null,
        message: `A request to add "${catalogMatch.label}" is already pending admin review.`,
      };
    }

    // 3. Check user's own loaded pending requests for custom courses
    const myPending = (state.myCourseRequests || []).find(
      (r) =>
        r.status === 'PENDING' &&
        cat.normalizeCourseCode(r.courseCode || r.normalizedCourseCode) === norm
    );
    if (myPending) {
      return {
        kind: 'PENDING_REQUEST',
        code: myPending.courseCode,
        title: `${myPending.courseCode} - ${myPending.courseName}`,
        groupId: null,
        message: `You already have a pending request for "${myPending.courseCode} - ${myPending.courseName}".`,
      };
    }

    return null;
  }

  function highlightMatch(text, query) {
    const raw = String(text || '');
    const q = String(query || '').trim();
    if (!q) return escapeHtml(raw);
    const idx = raw.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) return escapeHtml(raw);
    const before = raw.slice(0, idx);
    const match = raw.slice(idx, idx + q.length);
    const after = raw.slice(idx + q.length);
    return `${escapeHtml(before)}<mark class="bg-brand-100 text-brand-900 rounded px-0.5 font-semibold">${escapeHtml(match)}</mark>${escapeHtml(after)}`;
  }

  function renderDropdownOptionsHtml(modal) {
    const matches = getFilteredCourses(modal);
    const q = modal.searchQuery || '';
    const highlighted = Number.isInteger(modal.highlightedIndex)
      ? modal.highlightedIndex
      : 0;
    const notListedIndex = matches.length;

    const courseItemsHtml = matches.length
      ? matches
          .map((item, idx) => {
            const isHighlighted = idx === highlighted;
            const isSelected = modal.selectedCourse?.normalizedCode === item.normalizedCode;
            const statusBadge = item.existsInSystem
              ? `<span class="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Already in system</span>`
              : item.hasPendingRequest
              ? `<span class="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">Pending review</span>`
              : isSelected
              ? `<span class="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Selected</span>`
              : '';
            return `
              <li
                role="option"
                id="course-opt-${idx}"
                aria-selected="${isSelected ? 'true' : 'false'}"
                data-select-master-course="${escapeHtml(item.normalizedCode)}"
                data-option-index="${idx}"
                class="px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors text-xs ${
                  isHighlighted ? 'bg-brand-50 text-brand-900' : 'text-slate-800 hover:bg-surface-2'
                }"
              >
                <div class="min-w-0 truncate" data-i18n-skip>
                  <span class="font-bold text-brand-700">${highlightMatch(item.code, q)}</span>
                  <span class="text-slate-400 mx-1">—</span>
                  <span class="text-slate-800">${highlightMatch(item.name, q)}</span>
                </div>
                ${statusBadge}
              </li>
            `;
          })
          .join('')
      : `<li class="px-3.5 py-4 text-center text-xs text-slate-500">
          No courses match &ldquo;<span data-i18n-skip class="font-semibold text-slate-700">${escapeHtml(q)}</span>&rdquo;. You can add it manually below.
        </li>`;

    const notListedHighlighted = highlighted === notListedIndex;
    const notListedHtml = `
      <li
        role="option"
        id="course-opt-not-listed"
        aria-selected="false"
        data-select-course-not-listed
        data-option-index="${notListedIndex}"
        class="border-t border-line bg-surface-2/60 px-3.5 py-3 flex items-center gap-2.5 cursor-pointer transition-colors text-xs sticky bottom-0 ${
          notListedHighlighted ? 'bg-brand-50 text-brand-800' : 'text-brand-700 hover:bg-brand-50'
        }"
      >
        <span class="w-6 h-6 rounded-lg bg-brand-100 text-brand-700 flex items-center justify-center shrink-0">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
        </span>
        <div class="min-w-0">
          <div class="font-bold">Not listed</div>
          <div class="text-[11px] text-slate-600">Enter course code &amp; name manually</div>
        </div>
      </li>
    `;

    return `${courseItemsHtml}${notListedHtml}`;
  }

  function renderDuplicateAlertHtml(duplicate) {
    if (!duplicate) return '';
    const isPending = duplicate.kind === 'PENDING_REQUEST';
    return `
      <div
        role="alert"
        class="p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isPending
            ? 'bg-blue-50 border-blue-200 text-blue-900'
            : 'bg-amber-50 border-amber-300 text-amber-900'
        }"
      >
        <div class="flex items-start gap-2.5 min-w-0">
          <i data-lucide="${isPending ? 'clock' : 'alert-triangle'}" class="w-4 h-4 shrink-0 mt-0.5 ${
            isPending ? 'text-blue-700' : 'text-amber-700'
          }"></i>
          <div class="text-xs leading-relaxed min-w-0">
            <p class="font-bold">${isPending ? 'Request Already Pending' : 'Course Group Already Exists'}</p>
            <p class="mt-0.5" data-i18n-skip>${escapeHtml(duplicate.message)}</p>
          </div>
        </div>
        ${
          duplicate.groupId
            ? `<button
                type="button"
                data-open-existing-course-group="${escapeHtml(duplicate.groupId)}"
                class="shrink-0 inline-flex items-center gap-1.5 bg-amber-700 hover:bg-amber-800 text-truewhite text-xs font-semibold px-3 min-h-8 rounded-lg cursor-pointer transition-colors"
              >
                <span>Open Existing Group</span>
              </button>`
            : ''
        }
      </div>
    `;
  }

  function getEffectiveCourseDraft(modal) {
    if (!modal) return { code: '', name: '', isCustom: false };
    if (modal.mode === 'custom') {
      return {
        code: (modal.customCode || '').trim(),
        name: (modal.customName || '').trim(),
        isCustom: true,
      };
    }
    return {
      code: modal.selectedCourse?.code || '',
      name: modal.selectedCourse?.name || '',
      isCustom: false,
    };
  }

  function updateModalAlertAndSubmitDom() {
    const modal = state.addCourseGroupModal;
    if (!modal) return;
    const draft = getEffectiveCourseDraft(modal);
    const duplicate = evaluateDuplicateStatus(draft.code, modal);
    modal.duplicateMatch = duplicate;

    const dupContainer = document.getElementById('course-group-duplicate-alert');
    if (dupContainer) {
      dupContainer.innerHTML = renderDuplicateAlertHtml(duplicate);
      if (window.lucide) window.lucide.createIcons();
      if (window.I18n?.translateSubtree) window.I18n.translateSubtree(dupContainer);
    }

    const submitBtn = document.getElementById('submit-course-group-request-btn');
    if (submitBtn) {
      const canSubmit =
        !modal.submitting &&
        !duplicate &&
        draft.code.length >= 2 &&
        draft.name.length >= 2;
      submitBtn.disabled = !canSubmit;
    }
  }

  function updateCourseAutocompleteDropdownDom() {
    const modal = state.addCourseGroupModal;
    if (!modal) return;
    const input = document.getElementById('course-autocomplete-input');
    const listbox = document.getElementById('course-autocomplete-listbox');
    if (!listbox) return;

    if (input) {
      input.setAttribute('aria-expanded', modal.dropdownOpen ? 'true' : 'false');
    }

    if (!modal.dropdownOpen) {
      listbox.classList.add('hidden');
      return;
    }

    listbox.classList.remove('hidden');
    listbox.innerHTML = renderDropdownOptionsHtml(modal);
    if (window.lucide) window.lucide.createIcons();
    if (window.I18n?.translateSubtree) window.I18n.translateSubtree(listbox);

    const activeEl = listbox.querySelector(`[data-option-index="${modal.highlightedIndex}"]`);
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }

  async function syncCatalogForModal() {
    const modal = state.addCourseGroupModal;
    if (!modal) return;
    modal.catalogLoading = true;
    const syncEl = document.getElementById('course-catalog-sync-indicator');
    if (syncEl) syncEl.classList.remove('hidden');

    try {
      const [remoteCatalog, groups] = await Promise.all([
        window.DataService.getCourseCatalog().catch(() => null),
        window.DataService.getClassGroups({ limit: 100 }).catch(() => null),
      ]);
      if (!state.addCourseGroupModal || state.addCourseGroupModal !== modal) return;
      if (Array.isArray(groups)) {
        state.classGroups = groups;
      }
      if (Array.isArray(remoteCatalog) && remoteCatalog.length > 0) {
        modal.catalog = remoteCatalog;
      } else {
        modal.catalog = buildInitialCatalog();
      }
      modal.catalogError = null;
    } catch {
      if (state.addCourseGroupModal === modal) {
        modal.catalogError = 'Using local course catalog (could not refresh server status).';
      }
    } finally {
      if (state.addCourseGroupModal === modal) {
        modal.catalogLoading = false;
        const syncIndicator = document.getElementById('course-catalog-sync-indicator');
        if (syncIndicator) syncIndicator.classList.add('hidden');
        updateCourseAutocompleteDropdownDom();
        updateModalAlertAndSubmitDom();
      }
    }
  }

  async function loadMyCourseGroupRequests() {
    state.myCourseRequestsLoading = true;
    state.myCourseRequestsError = null;
    renderShell();
    try {
      const items = await window.DataService.getMyCourseGroupRequests();
      state.myCourseRequests = Array.isArray(items) ? items : [];
    } catch (err) {
      state.myCourseRequestsError =
        err?.message || 'Unable to load your course group requests.';
    } finally {
      state.myCourseRequestsLoading = false;
      renderShell();
    }
  }

  function openAddCourseGroupModal() {
    state.addCourseGroupModal = {
      mode: 'select', // 'select' | 'custom'
      searchQuery: '',
      dropdownOpen: true,
      highlightedIndex: 0,
      selectedCourse: null,
      customCode: '',
      customName: '',
      description: '',
      catalog: buildInitialCatalog(),
      catalogLoading: true,
      catalogError: null,
      duplicateMatch: null,
      error: null,
      submitting: false,
      submittedRequest: null,
    };
    renderModal();
    syncCatalogForModal();
    setTimeout(() => {
      document.getElementById('course-autocomplete-input')?.focus();
    }, 20);
  }

  function closeAddCourseGroupModal() {
    if (state.addCourseGroupModal?.submitting) return;
    state.addCourseGroupModal = null;
    renderModal();
  }

  function selectMasterCourse(normalizedCode) {
    const modal = state.addCourseGroupModal;
    if (!modal) return;
    const item = getActiveCatalog(modal).find(
      (c) => c.normalizedCode === normalizedCode
    );
    if (!item) return;
    modal.mode = 'select';
    modal.selectedCourse = item;
    modal.searchQuery = item.label;
    modal.dropdownOpen = false;
    modal.error = null;
    modal.duplicateMatch = evaluateDuplicateStatus(item.code, modal);
    renderModal();
  }

  function switchToNotListedMode() {
    const modal = state.addCourseGroupModal;
    if (!modal) return;
    const cat = catalogApi();
    const typed = (modal.searchQuery || '').trim();
    modal.mode = 'custom';
    modal.selectedCourse = null;
    modal.dropdownOpen = false;
    modal.error = null;
    if (typed) {
      if (cat.looksLikeCourseCode(typed)) {
        modal.customCode = cat.cleanCourseCode(typed);
        modal.customName = modal.customName || '';
      } else {
        modal.customCode = modal.customCode || '';
        modal.customName = typed;
      }
    }
    modal.duplicateMatch = evaluateDuplicateStatus(modal.customCode, modal);
    renderModal();
    setTimeout(() => {
      const targetId = modal.customCode ? 'custom-course-name' : 'custom-course-code';
      document.getElementById(targetId)?.focus();
    }, 20);
  }

  function renderMyCourseRequestsPanel() {
    if (!state.showMyCourseRequests) return '';
    return `
      <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-bold text-slate-900">My Course Group Requests</h2>
          <button type="button" id="refresh-my-course-requests-btn" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">Refresh</button>
        </div>
        ${
          state.myCourseRequestsLoading
            ? `<div class="py-4 text-center text-xs text-slate-500">Loading your course group requests…</div>`
            : state.myCourseRequestsError
            ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(state.myCourseRequestsError)}</div>`
            : state.myCourseRequests.length === 0
            ? `<p class="text-xs text-slate-500 py-2">You haven't submitted any course group requests yet.</p>`
            : `<ul class="divide-y divide-line">
                ${state.myCourseRequests
                  .map((r) => {
                    const badgeCls =
                      r.status === 'APPROVED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : r.status === 'REJECTED'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200';
                    return `
                      <li class="py-3 first:pt-0 last:pb-0 space-y-1.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div class="flex flex-wrap items-center gap-2 min-w-0">
                            <span data-i18n-skip class="text-xs font-bold px-2 py-0.5 rounded-md bg-brand-50 text-brand-700">${escapeHtml(r.courseCode)}</span>
                            <span data-i18n-skip class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(r.courseName)}</span>
                            ${
                              r.isCustomCourse
                                ? `<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-2 border border-line text-slate-600">Custom</span>`
                                : ''
                            }
                          </div>
                          <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badgeCls}">${escapeHtml(r.status)}</span>
                        </div>
                        ${r.description ? `<p dir="auto" class="text-xs text-slate-600">${escapeHtml(r.description)}</p>` : ''}
                        <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>Submitted ${formatShortDate(r.submittedAt)}${r.reviewedAt ? ` · Reviewed ${formatShortDate(r.reviewedAt)}` : ''}</span>
                          ${
                            r.status === 'APPROVED' && r.createdGroupId
                              ? `<button type="button" data-open-course="${escapeHtml(r.createdGroupId)}" data-course-subtab="posts" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">Open Group →</button>`
                              : ''
                          }
                        </div>
                        ${r.reviewNote ? `<p class="text-xs text-slate-700 bg-surface-2 border border-line rounded-lg px-3 py-2"><strong>Review note:</strong> ${escapeHtml(r.reviewNote)}</p>` : ''}
                      </li>
                    `;
                  })
                  .join('')}
              </ul>`
        }
      </div>
    `;
  }

  function renderAddCourseGroupModal() {
    const m = state.addCourseGroupModal;
    if (!m) return '';

    const restricted = isUserRestrictedOrMuted().blocked;
    const draft = getEffectiveCourseDraft(m);
    const duplicate = m.duplicateMatch || evaluateDuplicateStatus(draft.code, m);
    m.duplicateMatch = duplicate;

    const canSubmit =
      !m.submitting &&
      !duplicate &&
      draft.code.length >= 2 &&
      draft.name.length >= 2;

    if (m.submittedRequest) {
      const sr = m.submittedRequest;
      return `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4" data-modal-backdrop>
          <div role="dialog" aria-modal="true" aria-labelledby="add-course-group-success-title" class="w-full max-w-md bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-5">
            <div class="text-center space-y-3">
              <div class="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <i data-lucide="check-circle-2" class="w-6 h-6"></i>
              </div>
              <div>
                <h2 id="add-course-group-success-title" class="text-lg font-bold text-slate-900">Course Group Request Submitted</h2>
                <p class="text-xs text-slate-600 mt-1">Campus administration will review your request and notify you once the group goes live.</p>
              </div>
            </div>
            <div class="p-4 rounded-xl bg-surface-2 border border-line space-y-2 text-xs">
              <div class="flex items-center justify-between gap-2">
                <span data-i18n-skip class="font-bold text-brand-700">${escapeHtml(sr.courseCode)}</span>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Pending Review</span>
              </div>
              <p data-i18n-skip class="text-sm font-semibold text-slate-900">${escapeHtml(sr.courseName)}</p>
              ${sr.isCustomCourse ? `<span class="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-600">Custom entry</span>` : ''}
            </div>
            <div class="flex items-center justify-end gap-2 pt-1">
              <button type="button" id="request-another-course-group-btn" class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-xl cursor-pointer">
                Request Another
              </button>
              <button type="button" data-close-modal class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-5 min-h-9 rounded-xl cursor-pointer">
                Done
              </button>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4" data-modal-backdrop>
        <form id="add-course-group-form" role="dialog" aria-modal="true" aria-labelledby="add-course-group-title" class="w-full max-w-lg bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 border border-brand-200 flex items-center justify-center shrink-0">
                <i data-lucide="book-plus" class="w-5 h-5"></i>
              </div>
              <div>
                <h2 id="add-course-group-title" class="text-base font-bold text-slate-900">Request New Course Group</h2>
                <p class="text-xs text-slate-500 mt-0.5">Search the Almaarefa master course list, or choose &ldquo;Not listed&rdquo; to enter a course manually.</p>
              </div>
            </div>
            <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} aria-label="Close modal" class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-surface-2 cursor-pointer">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>

          ${
            restricted
              ? renderWriteRestrictionBanner()
              : `
                <div id="course-catalog-sync-indicator" class="${m.catalogLoading ? '' : 'hidden'} flex items-center gap-2 text-[11px] text-slate-500">
                  <span class="w-3 h-3 border-2 border-brand-600 border-t-transparent rounded-full animate-spin inline-block"></span>
                  <span>Syncing existing groups…</span>
                </div>

                ${
                  m.error
                    ? `<div role="alert" class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
                    : ''
                }

                <div id="course-group-duplicate-alert">${renderDuplicateAlertHtml(duplicate)}</div>

                ${
                  m.mode === 'custom'
                    ? `
                      <div class="space-y-3 p-4 rounded-xl bg-surface-2/60 border border-line">
                        <div class="flex items-center justify-between gap-2">
                          <span class="text-xs font-bold text-slate-800">Manual Course Entry</span>
                          <button type="button" id="switch-to-master-course-list-btn" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">
                            Search master list instead
                          </button>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div class="sm:col-span-1">
                            <label for="custom-course-code" class="block text-xs font-semibold text-slate-700 mb-1">Course Code</label>
                            <input
                              id="custom-course-code"
                              type="text"
                              required
                              minlength="2"
                              maxlength="50"
                              value="${escapeHtml(m.customCode || '')}"
                              placeholder="e.g., COMP 499"
                              class="w-full px-3 py-2 text-xs uppercase rounded-lg border border-line bg-surface-1 focus:border-brand-500 outline-none"
                            />
                          </div>
                          <div class="sm:col-span-2">
                            <label for="custom-course-name" class="block text-xs font-semibold text-slate-700 mb-1">Course Name</label>
                            <input
                              id="custom-course-name"
                              type="text"
                              required
                              minlength="2"
                              maxlength="150"
                              value="${escapeHtml(m.customName || '')}"
                              placeholder="e.g., Advanced Cloud Computing"
                              class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-1 focus:border-brand-500 outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    `
                    : `
                      <div class="space-y-1.5" id="course-autocomplete-wrapper">
                        <label for="course-autocomplete-input" class="block text-xs font-semibold text-slate-700">Course</label>
                        <div class="relative">
                          <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                          <input
                            id="course-autocomplete-input"
                            type="text"
                            autocomplete="off"
                            role="combobox"
                            aria-autocomplete="list"
                            aria-expanded="${m.dropdownOpen ? 'true' : 'false'}"
                            aria-controls="course-autocomplete-listbox"
                            value="${escapeHtml(m.searchQuery || '')}"
                            placeholder="Type a course prefix or name (e.g., COMP)…"
                            class="w-full ps-10 pe-9 py-2.5 text-xs rounded-xl border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none transition"
                          />
                          ${
                            m.searchQuery
                              ? `<button type="button" id="clear-course-autocomplete-btn" aria-label="Clear search" class="absolute inset-y-0 end-0 px-3 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer">
                                  <i data-lucide="x" class="w-3.5 h-3.5"></i>
                                </button>`
                              : ''
                          }
                          <ul
                            id="course-autocomplete-listbox"
                            role="listbox"
                            class="${m.dropdownOpen ? '' : 'hidden'} absolute top-full inset-x-0 mt-1.5 bg-surface-1 border border-line rounded-xl shadow-lg max-h-60 overflow-y-auto z-50 divide-y divide-line/60"
                          >
                            ${renderDropdownOptionsHtml(m)}
                          </ul>
                        </div>
                        ${
                          m.selectedCourse
                            ? `<div class="flex items-center justify-between gap-2 pt-1.5">
                                <span data-i18n-skip class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                                  <i data-lucide="check" class="w-3 h-3"></i>
                                  <span>${escapeHtml(m.selectedCourse.label)}</span>
                                </span>
                                <button type="button" id="clear-course-autocomplete-btn" class="text-[11px] font-semibold text-slate-500 hover:text-brand-700 hover:underline cursor-pointer">Change</button>
                              </div>`
                            : `<p class="text-[11px] text-slate-500 pt-0.5">Select from ${getActiveCatalog(m).length} courses or pick &ldquo;Not listed&rdquo; at the bottom of the dropdown.</p>`
                        }
                      </div>
                    `
                }

                <div>
                  <label for="course-group-request-note" class="block text-xs font-semibold text-slate-700 mb-1">Optional Note / Description</label>
                  <textarea
                    id="course-group-request-note"
                    rows="2"
                    maxlength="1000"
                    placeholder="Add any section details or context for the admin reviewer…"
                    class="w-full px-3.5 py-2 text-xs rounded-xl border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none resize-y"
                  >${escapeHtml(m.description || '')}</textarea>
                </div>

                <div class="flex items-center justify-end gap-2 pt-2 border-t border-line">
                  <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-10 rounded-xl cursor-pointer disabled:opacity-60">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    id="submit-course-group-request-btn"
                    ${canSubmit ? '' : 'disabled'}
                    class="inline-flex items-center gap-2 bg-brand-700 hover:bg-brand-800 disabled:opacity-50 disabled:cursor-not-allowed text-inverse text-xs font-semibold px-5 min-h-10 rounded-xl cursor-pointer transition-colors"
                  >
                    ${
                      m.submitting
                        ? `<span class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin inline-block"></span>
                           <span>Submitting Request…</span>`
                        : `<i data-lucide="send" class="w-3.5 h-3.5"></i>
                           <span>Submit Request</span>`
                    }
                  </button>
                </div>
              `
          }
        </form>
      </div>
    `;
  }

  let eventsBound = false;
  function bindAddCourseGroupEvents() {
    if (eventsBound) return;
    eventsBound = true;

    document.addEventListener('focusin', (e) => {
      const m = state.addCourseGroupModal;
      if (!m || m.mode !== 'select' || m.submittedRequest) return;
      if (e.target.id === 'course-autocomplete-input') {
        m.dropdownOpen = true;
        updateCourseAutocompleteDropdownDom();
      }
    });

    document.addEventListener('input', (e) => {
      const m = state.addCourseGroupModal;
      if (!m) return;

      if (e.target.id === 'course-autocomplete-input') {
        m.searchQuery = e.target.value;
        m.selectedCourse = null;
        m.dropdownOpen = true;
        m.highlightedIndex = 0;
        m.error = null;
        updateCourseAutocompleteDropdownDom();
        updateModalAlertAndSubmitDom();
        return;
      }

      if (e.target.id === 'custom-course-code') {
        m.customCode = e.target.value;
        m.error = null;
        updateModalAlertAndSubmitDom();
        return;
      }

      if (e.target.id === 'custom-course-name') {
        m.customName = e.target.value;
        m.error = null;
        updateModalAlertAndSubmitDom();
        return;
      }

      if (e.target.id === 'course-group-request-note') {
        m.description = e.target.value;
      }
    });

    document.addEventListener('keydown', (e) => {
      const m = state.addCourseGroupModal;
      if (!m || m.submittedRequest || m.mode !== 'select') return;
      if (e.target.id !== 'course-autocomplete-input') return;

      const matches = getFilteredCourses(m);
      const totalOptions = matches.length + 1; // +1 for "Not listed"

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        m.dropdownOpen = true;
        m.highlightedIndex = (m.highlightedIndex + 1) % totalOptions;
        updateCourseAutocompleteDropdownDom();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        m.dropdownOpen = true;
        m.highlightedIndex = (m.highlightedIndex - 1 + totalOptions) % totalOptions;
        updateCourseAutocompleteDropdownDom();
      } else if (e.key === 'Enter' && m.dropdownOpen) {
        e.preventDefault();
        if (m.highlightedIndex === matches.length) {
          switchToNotListedMode();
        } else if (matches[m.highlightedIndex]) {
          selectMasterCourse(matches[m.highlightedIndex].normalizedCode);
        }
      } else if (e.key === 'Escape' && m.dropdownOpen) {
        e.preventDefault();
        e.stopPropagation();
        m.dropdownOpen = false;
        updateCourseAutocompleteDropdownDom();
      }
    });

    // Use mousedown for option selection so input blur doesn't swallow the click
    document.addEventListener('mousedown', (e) => {
      const m = state.addCourseGroupModal;
      if (!m || m.submittedRequest) return;

      const optBtn = e.target.closest('[data-select-master-course]');
      if (optBtn) {
        e.preventDefault();
        selectMasterCourse(optBtn.getAttribute('data-select-master-course'));
        return;
      }

      const notListedBtn = e.target.closest('[data-select-course-not-listed]');
      if (notListedBtn) {
        e.preventDefault();
        switchToNotListedMode();
      }
    });

    document.addEventListener('click', (e) => {
      const m = state.addCourseGroupModal;
      if (!m) return;

      if (
        m.dropdownOpen &&
        !e.target.closest('#course-autocomplete-wrapper')
      ) {
        m.dropdownOpen = false;
        updateCourseAutocompleteDropdownDom();
      }

      if (e.target.closest('#clear-course-autocomplete-btn')) {
        m.searchQuery = '';
        m.selectedCourse = null;
        m.duplicateMatch = null;
        m.error = null;
        m.highlightedIndex = 0;
        m.dropdownOpen = true;
        renderModal();
        setTimeout(() => {
          document.getElementById('course-autocomplete-input')?.focus();
        }, 10);
        return;
      }

      if (e.target.closest('#switch-to-master-course-list-btn')) {
        m.mode = 'select';
        m.error = null;
        m.duplicateMatch = null;
        m.dropdownOpen = true;
        renderModal();
        setTimeout(() => {
          document.getElementById('course-autocomplete-input')?.focus();
        }, 10);
        return;
      }

      if (e.target.closest('#request-another-course-group-btn')) {
        openAddCourseGroupModal();
        return;
      }

      const openExistingBtn = e.target.closest('[data-open-existing-course-group]');
      if (openExistingBtn) {
        const gid = openExistingBtn.getAttribute('data-open-existing-course-group');
        state.addCourseGroupModal = null;
        renderModal();
        if (gid && D.openCourseGroup) {
          D.openCourseGroup(gid, 'posts');
        }
      }
    });

    document.addEventListener('submit', async (e) => {
      if (e.target.id !== 'add-course-group-form') return;
      e.preventDefault();
      const m = state.addCourseGroupModal;
      if (!m || m.submitting) return;

      const draft = getEffectiveCourseDraft(m);
      const description = (
        document.getElementById('course-group-request-note')?.value ??
        m.description ??
        ''
      ).trim();
      m.description = description;

      if (!draft.code || draft.code.length < 2) {
        m.error = m.mode === 'custom'
          ? 'Please enter a valid course code (at least 2 characters).'
          : 'Please select a course from the dropdown or choose "Not listed" to enter it manually.';
        renderModal();
        return;
      }

      if (!draft.name || draft.name.length < 2) {
        m.error = 'Please enter a course name (at least 2 characters).';
        renderModal();
        return;
      }

      const duplicate = evaluateDuplicateStatus(draft.code, m);
      if (duplicate) {
        m.duplicateMatch = duplicate;
        m.error = null;
        showToast(duplicate.message, true);
        renderModal();
        return;
      }

      m.submitting = true;
      m.error = null;
      renderModal();

      try {
        const created = await window.DataService.submitCourseGroupRequest({
          courseCode: draft.code,
          courseName: draft.name,
          isCustomCourse: draft.isCustom,
          description: description || null,
        });
        m.submitting = false;
        m.submittedRequest = created;
        state.myCourseRequests = [created, ...(state.myCourseRequests || [])];
        showToast(`Request for "${created.courseCode}" submitted for review!`);
        renderModal();
        if (state.showMyCourseRequests) {
          renderShell();
        }
      } catch (err) {
        m.submitting = false;
        if (
          err?.code === 'COURSE_GROUP_ALREADY_EXISTS' ||
          err?.code === 'COURSE_GROUP_REQUEST_PENDING' ||
          err?.status === 409
        ) {
          const isPending = err?.code === 'COURSE_GROUP_REQUEST_PENDING';
          m.duplicateMatch = {
            kind: isPending ? 'PENDING_REQUEST' : 'EXISTING_GROUP',
            code: draft.code,
            title: `${draft.code} - ${draft.name}`,
            groupId: null,
            message:
              err?.message || 'This course group is already in the system.',
          };
          m.error = null;
          showToast(m.duplicateMatch.message, true);
          renderModal();
          syncCatalogForModal();
        } else {
          m.error =
            err?.details?.[0]?.issue ||
            err?.message ||
            'Unable to submit course group request.';
          showToast(m.error, true);
          renderModal();
        }
      }
    });
  }

  Object.assign(D, {
    openAddCourseGroupModal,
    closeAddCourseGroupModal,
    loadMyCourseGroupRequests,
    renderMyCourseRequestsPanel,
    renderAddCourseGroupModal,
    bindAddCourseGroupEvents,
  });
})();
