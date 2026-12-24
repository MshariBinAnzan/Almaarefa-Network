(function () {
  const D = window.DashboardApp;
  const { pluralize, escapeHtml } = window.Validators;
  const {
    state,
    getCurrentUserId,
    formatFullDate,
    renderUserAvatar,
    updateBrowserUrl,
    closeChatStream,
    renderShell,
    renderPostCard,
    leaveAdminSectionIfNeeded,
  } = D;

  function renderUserSearchDropdown() {
    const dropdown = document.getElementById('global-search-dropdown');
    if (!dropdown) return;

    const { query, open, loading, results, error } = state.userSearch;
    if (!open || !query) {
      dropdown.classList.add('hidden');
      dropdown.innerHTML = '';
      return;
    }

    dropdown.classList.remove('hidden');

    if (loading) {
      dropdown.innerHTML = `
        <div class="p-4 flex items-center gap-2.5 text-xs text-slate-600">
          <div class="w-4 h-4 border-2 border-brand-600 border-t-transparent rounded-full animate-spin shrink-0"></div>
          <span>Searching Almaarefa students…</span>
        </div>
      `;
      return;
    }

    if (error) {
      dropdown.innerHTML = `
        <div class="p-3.5 text-xs text-red-700">${escapeHtml(error)}</div>
      `;
      return;
    }

    const usersHtml =
      results.length === 0
        ? `<div class="p-4 text-center text-xs text-slate-500">No students found matching “${escapeHtml(query)}”.</div>`
        : `<div class="py-1.5">
            <div class="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Students</div>
            ${results
              .map((u) => {
                const rawMajor = u.department?.name || 'Almaarefa University';
                const major = window.I18n?.translateDepartment
                  ? window.I18n.translateDepartment(u.department || rawMajor, u.departmentCode)
                  : rawMajor;
                const yearText = u.academicYear
                  ? window.I18n?.isRtl?.()
                    ? ` · السنة ${u.academicYear}`
                    : ` · Year ${u.academicYear}`
                  : '';
                return `
                  <button
                    type="button"
                    role="option"
                    data-search-profile="${escapeHtml(u.userId)}"
                    class="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-surface-2 transition-colors text-start cursor-pointer"
                  >
                    ${renderUserAvatar(u, 'md')}
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1.5">
                        <span data-i18n-skip class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(u.fullName)}</span>
                        ${
                          u.isVerified
                            ? '<i data-lucide="check-circle-2" class="w-3.5 h-3.5 text-brand-600 shrink-0"></i>'
                            : ''
                        }
                      </div>
                      <p data-i18n-skip class="text-xs text-slate-500 truncate">
                        @${escapeHtml(u.username)} · ${escapeHtml(major)}${escapeHtml(yearText)}
                      </p>
                    </div>
                    <i data-lucide="chevron-right" class="w-4 h-4 text-slate-400 shrink-0 rtl-flip"></i>
                  </button>
                `;
              })
              .join('')}
          </div>`;

    dropdown.innerHTML = `
      ${usersHtml}
      <div class="border-t border-line bg-surface-2 px-3 py-2">
        <button
          type="button"
          id="search-posts-fallback-btn"
          class="w-full flex items-center justify-between gap-2 text-xs font-semibold text-brand-700 hover:underline cursor-pointer"
        >
          <span class="truncate">Search posts for “${escapeHtml(query)}”</span>
          <i data-lucide="arrow-right" class="w-3.5 h-3.5 shrink-0 rtl-flip"></i>
        </button>
      </div>
    `;
    if (window.lucide) {
      window.lucide.createIcons({ nodes: [dropdown] });
    }
    if (window.I18n?.translateSubtree) {
      window.I18n.translateSubtree(dropdown);
    }
  }


  function isProfileDetailsUnchanged(p, pf) {
    if (!p || !pf) return true;
    const nextFullName = (pf.fullName || '').trim();
    const nextUsername = (pf.username || '').trim();
    const nextBio = (pf.bio || '').trim();
    const curBio = (p.bio || '').trim();
    const nextYear = pf.academicYear ? Number(pf.academicYear) : null;
    const curYear = p.academicYear ? Number(p.academicYear) : null;
    return (
      nextFullName === (p.fullName || '').trim() &&
      nextUsername === (p.username || '').trim() &&
      nextBio === curBio &&
      nextYear === curYear
    );
  }

  function updateProfileDetailsSubmitState() {
    const btn = document.getElementById('save-profile-details-btn');
    const pv = state.profileView;
    if (!btn || !pv?.profile) return;
    btn.disabled = Boolean(pv.profileForm?.busy || isProfileDetailsUnchanged(pv.profile, pv.profileForm));
  }

  function renderProfileSettingsSection(p, pv) {
    const pf = pv.profileForm || {};
    const pwf = pv.passwordForm || {};
    const isMajorLocked =
      p.canChangeMajor === false && Boolean(p.nextMajorChangeAt);
    const selectedDeptId =
      pv.selectedDepartmentId !== null && pv.selectedDepartmentId !== undefined
        ? pv.selectedDepartmentId
        : p.departmentId || '';
    const majorUnchanged = selectedDeptId === (p.departmentId || '');
    const daysRemaining = isMajorLocked
      ? Math.max(
          1,
          Math.ceil(
            (new Date(p.nextMajorChangeAt).getTime() - Date.now()) /
              (24 * 60 * 60 * 1000)
          )
        )
      : 0;

    const currentPref =
      window.ThemeManager?.getThemePreference?.() || 'system';
    const currentBioLen = (pf.bio || '').length;
    const detailsUnchanged = isProfileDetailsUnchanged(p, pf);
    const me = state.user || {};
    const hasActiveSanction = Boolean(
      me.mutedUntil || me.isPostingRestricted || Number(me.warningsCount || 0) > 0
    );
    const isAdmin = (me.role || p.role) === 'ADMIN';

    return `
      <div class="space-y-6">
        <!-- 1. Account Information (Read-only) -->
        <section class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-4">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="id-card" class="w-4 h-4 text-brand-600"></i>
                <span>Account Information</span>
              </h2>
              <p class="text-xs text-slate-500 mt-0.5">Verified university identity and membership details.</p>
            </div>
            <span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
              p.isVerified
                ? 'bg-gold-50 text-gold-700 border-gold-200'
                : 'bg-slate-100 text-slate-600 border-line'
            }">
              <i data-lucide="${p.isVerified ? 'badge-check' : 'clock'}" class="w-3 h-3"></i>
              <span>${p.isVerified ? 'Verified Student' : 'Pending Verification'}</span>
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="p-3.5 rounded-xl bg-surface-2 border border-line">
              <div class="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">University Email</div>
              <div data-i18n-skip dir="ltr" class="text-sm font-semibold text-slate-900 mt-1 break-all rtl:text-right">${escapeHtml(p.universityEmail || me.universityEmail || '—')}</div>
            </div>
            <div class="p-3.5 rounded-xl bg-surface-2 border border-line">
              <div class="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Student ID</div>
              <div data-i18n-skip dir="ltr" class="text-sm font-semibold text-slate-900 mt-1 rtl:text-right">${escapeHtml(p.studentId || '—')}</div>
            </div>
            <div class="p-3.5 rounded-xl bg-surface-2 border border-line">
              <div class="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Account Role</div>
              <div data-i18n-skip class="text-sm font-semibold text-slate-900 mt-1">${escapeHtml(window.I18n?.translateRole ? window.I18n.translateRole(p.role || me.role || 'STUDENT') : (p.role || me.role || 'STUDENT'))}</div>
            </div>
            <div class="p-3.5 rounded-xl bg-surface-2 border border-line">
              <div class="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Member Since</div>
              <div data-i18n-skip class="text-sm font-semibold text-slate-900 mt-1">${escapeHtml(p.joinedAt || p.createdAt ? formatFullDate(p.joinedAt || p.createdAt) : '—')}</div>
            </div>
            <div class="p-3.5 rounded-xl bg-surface-2 border border-line sm:col-span-2">
              <div class="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Account Standing</div>
              <div class="text-xs text-slate-700 mt-1 flex flex-wrap items-center gap-2">
                ${
                  hasActiveSanction
                    ? `<span class="inline-flex items-center gap-1 font-semibold text-amber-800">
                        <i data-lucide="alert-circle" class="w-3.5 h-3.5 text-amber-600"></i>
                        <span>${
                          me.isPostingRestricted
                            ? 'Posting Restricted'
                            : me.mutedUntil
                            ? `Muted until ${escapeHtml(formatFullDate(me.mutedUntil))}`
                            : `${pluralize(Number(me.warningsCount || 0), 'warning')} on record`
                        }</span>
                      </span>`
                    : `<span class="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <i data-lucide="shield-check" class="w-3.5 h-3.5 text-emerald-600"></i>
                        <span>Good Standing</span>
                      </span>`
                }
              </div>
            </div>
          </div>
        </section>

        <!-- 2. Profile & Academic Details -->
        <section class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-6">
          <div>
            <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="user-cog" class="w-4 h-4 text-brand-600"></i>
              <span>Profile &amp; Academic Details</span>
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">Manage how your profile appears to other verified Almaarefa students.</p>
          </div>

          ${
            pf.error
              ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(pf.error)}</div>`
              : ''
          }
          ${
            pf.success
              ? `<div role="status" class="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                  <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 shrink-0"></i>
                  <span>${escapeHtml(pf.success)}</span>
                </div>`
              : ''
          }

          <form id="profile-details-form" class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="settings-fullname" class="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  id="settings-fullname"
                  type="text"
                  required
                  minlength="2"
                  maxlength="150"
                  value="${escapeHtml(pf.fullName ?? p.fullName ?? '')}"
                  ${pf.busy ? 'disabled' : ''}
                  class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none disabled:opacity-60"
                />
              </div>
              <div>
                <label for="settings-username" class="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                <div dir="ltr" class="relative">
                  <span class="absolute inset-y-0 start-3 flex items-center text-sm text-slate-400 pointer-events-none">@</span>
                  <input
                    id="settings-username"
                    type="text"
                    required
                    minlength="3"
                    maxlength="50"
                    pattern="[a-zA-Z0-9_.\\-]+"
                    value="${escapeHtml(pf.username ?? p.username ?? '')}"
                    ${pf.busy ? 'disabled' : ''}
                    class="w-full ps-7 pe-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none disabled:opacity-60"
                  />
                </div>
                <p class="text-[11px] text-slate-500 mt-1">Letters, numbers, underscores, dots, and hyphens only.</p>
              </div>
            </div>

            <div>
              <label for="settings-academic-year" class="block text-xs font-semibold text-slate-700 mb-1">Academic Year</label>
              <select
                id="settings-academic-year"
                ${pf.busy ? 'disabled' : ''}
                class="w-full sm:w-64 px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none disabled:opacity-60"
              >
                <option value="" ${!pf.academicYear ? 'selected' : ''}>Not specified</option>
                ${[1, 2, 3, 4, 5, 6, 7]
                  .map(
                    (yr) =>
                      `<option value="${yr}" ${String(pf.academicYear || '') === String(yr) ? 'selected' : ''}>Year ${yr}</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div>
              <div class="flex items-center justify-between mb-1">
                <label for="settings-bio" class="block text-xs font-semibold text-slate-700">Bio</label>
                <span id="settings-bio-counter" class="text-[11px] text-slate-500">${currentBioLen}/1000</span>
              </div>
              <textarea
                id="settings-bio"
                rows="3"
                maxlength="1000"
                dir="auto"
                placeholder="Share a short introduction, study interests, or campus activities…"
                ${pf.busy ? 'disabled' : ''}
                class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none disabled:opacity-60"
              >${escapeHtml(pf.bio ?? '')}</textarea>
            </div>

            <div class="flex justify-end">
              <button
                type="submit"
                id="save-profile-details-btn"
                ${pf.busy || detailsUnchanged ? 'disabled' : ''}
                class="inline-flex items-center justify-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-50 disabled:cursor-not-allowed text-inverse text-xs font-semibold px-4 min-h-10 rounded-lg cursor-pointer transition-colors"
              >
                <i data-lucide="save" class="w-3.5 h-3.5"></i>
                <span>${pf.busy ? 'Saving…' : 'Save Profile Changes'}</span>
              </button>
            </div>
          </form>

          <!-- Academic Major Subsection -->
          <div class="pt-5 border-t border-line space-y-4">
            <div class="flex items-start justify-between gap-3">
              <div>
                <h3 class="text-sm font-bold text-slate-900">Academic Major / Department</h3>
                <p class="text-xs text-slate-500 mt-0.5">Major changes are allowed once every 30 days.</p>
              </div>
              ${
                isMajorLocked
                  ? `<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                      <i data-lucide="clock" class="w-3 h-3"></i>
                      <span>Cooldown Active</span>
                    </span>`
                  : ''
              }
            </div>

            ${
              pv.majorError
                ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(pv.majorError)}</div>`
                : ''
            }

            ${
              isMajorLocked
                ? `<div role="status" class="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                    <i data-lucide="lock" class="w-4 h-4 text-amber-700 shrink-0 mt-0.5"></i>
                    <div class="space-y-0.5">
                      <p class="font-semibold">Major change locked for 30 days</p>
                      <p data-i18n-skip>
                        ${
                          p.majorUpdatedAt
                            ? `${escapeHtml(window.I18n?.t ? window.I18n.t('dashboard.lastChangedMajorPrefix') : 'You last changed your major on')} <strong>${escapeHtml(formatFullDate(p.majorUpdatedAt))}</strong>. `
                            : ''
                        }${escapeHtml(window.I18n?.t ? window.I18n.t('dashboard.canChangeMajorAgainPrefix') : 'You can change your major again on')} <strong>${escapeHtml(formatFullDate(p.nextMajorChangeAt))}</strong> (${escapeHtml(pluralize(daysRemaining, 'day'))} ${escapeHtml(window.I18n?.t ? window.I18n.t('dashboard.remainingSuffix') : 'remaining')}).
                      </p>
                    </div>
                  </div>`
                : ''
            }

            <form id="profile-major-form" class="flex flex-col sm:flex-row sm:items-end gap-3">
              <div class="flex-1 min-w-0">
                <label for="profile-major-select" class="block text-xs font-semibold text-slate-700 mb-1">Select Major</label>
                <select
                  id="profile-major-select"
                  ${isMajorLocked || pv.majorBusy || !state.departments.length ? 'disabled' : ''}
                  class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  ${
                    state.departments.length === 0
                      ? `<option value="">Loading majors…</option>`
                      : window.UserAvatar?.renderMajorOptions
                      ? window.UserAvatar.renderMajorOptions(state.departments, selectedDeptId)
                      : state.departments
                          .map(
                            (d) =>
                              `<option value="${escapeHtml(d.departmentId)}" ${selectedDeptId === d.departmentId ? 'selected' : ''}>${escapeHtml(d.name)}</option>`
                          )
                          .join('')
                  }
                </select>
              </div>
              <button
                type="submit"
                id="save-major-btn"
                ${isMajorLocked || pv.majorBusy || majorUnchanged || !selectedDeptId ? 'disabled' : ''}
                class="inline-flex items-center justify-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-50 disabled:cursor-not-allowed text-inverse text-xs font-semibold px-4 min-h-10 rounded-lg cursor-pointer shrink-0 transition-colors"
              >
                <i data-lucide="check" class="w-3.5 h-3.5"></i>
                <span>${pv.majorBusy ? 'Updating…' : 'Update Major'}</span>
              </button>
            </form>
          </div>
        </section>

        <!-- 3. Appearance -->
        <section class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-4">
          <div>
            <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="palette" class="w-4 h-4 text-brand-600"></i>
              <span>Appearance</span>
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">Choose how Almaarefa Network looks on this device.</p>
          </div>

          <div role="radiogroup" aria-label="Theme preference" class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            ${[
              {
                id: 'light',
                label: 'Light',
                desc: 'Bright ivory campus workspace',
                icon: 'sun',
              },
              {
                id: 'dark',
                label: 'Dark',
                desc: 'Obsidian & luminous teal',
                icon: 'moon',
              },
              {
                id: 'system',
                label: 'System',
                desc: 'Match your device setting',
                icon: 'monitor',
              },
            ]
              .map((opt) => {
                const active = currentPref === opt.id;
                return `
                  <button
                    type="button"
                    role="radio"
                    aria-checked="${active ? 'true' : 'false'}"
                    data-settings-theme="${opt.id}"
                    class="text-start p-4 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                      active
                        ? 'border-brand-600 bg-brand-50/70 ring-1 ring-brand-600 shadow-sm'
                        : 'border-line bg-surface-2 hover:bg-surface-3/60'
                    }"
                  >
                    <div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      active
                        ? 'bg-brand-700 text-inverse'
                        : 'bg-surface-1 border border-line text-slate-600'
                    }">
                      <i data-lucide="${opt.icon}" class="w-4 h-4"></i>
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-sm font-bold text-slate-900">${opt.label}</span>
                        ${
                          active
                            ? `<i data-lucide="check-circle-2" class="w-4 h-4 text-brand-700 shrink-0"></i>`
                            : ''
                        }
                      </div>
                      <p class="text-[11px] text-slate-500 mt-0.5">${opt.desc}</p>
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </section>

        <!-- 3b. Language -->
        <section class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-4">
          <div>
            <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="languages" class="w-4 h-4 text-brand-600"></i>
              <span>${escapeHtml(window.I18n?.t ? window.I18n.t('dashboard.languageCardTitle') : 'Language')}</span>
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(window.I18n?.t ? window.I18n.t('dashboard.languageCardDesc') : 'Choose your preferred interface language and text direction.')}</p>
          </div>

          <div role="radiogroup" aria-label="${escapeHtml(window.I18n?.t ? window.I18n.t('dashboard.languageAriaLabel') : 'Interface language')}" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            ${[
              {
                id: 'en',
                label: window.I18n?.t ? window.I18n.t('dashboard.languageEnglishTitle') : 'English',
                desc: window.I18n?.t ? window.I18n.t('dashboard.languageEnglishDesc') : 'Left-to-right (LTR) interface',
                badge: 'EN',
              },
              {
                id: 'ar',
                label: window.I18n?.t ? window.I18n.t('dashboard.languageArabicTitle') : 'العربية',
                desc: window.I18n?.t ? window.I18n.t('dashboard.languageArabicDesc') : 'Right-to-left (RTL) interface',
                badge: 'ع',
              },
            ]
              .map((opt) => {
                const activeLang = (window.I18n?.getLang?.() || 'en') === opt.id;
                return `
                  <button
                    type="button"
                    role="radio"
                    aria-checked="${activeLang ? 'true' : 'false'}"
                    data-settings-lang="${opt.id}"
                    class="text-start p-4 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                      activeLang
                        ? 'border-brand-600 bg-brand-50/70 ring-1 ring-brand-600 shadow-sm'
                        : 'border-line bg-surface-2 hover:bg-surface-3/60'
                    }"
                  >
                    <div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-xs font-extrabold ${
                      activeLang
                        ? 'bg-brand-700 text-inverse'
                        : 'bg-surface-1 border border-line text-slate-700'
                    }">
                      <span>${opt.badge}</span>
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center justify-between gap-2">
                        <span data-i18n-skip class="text-sm font-bold text-slate-900">${escapeHtml(opt.label)}</span>
                        ${
                          activeLang
                            ? `<i data-lucide="check-circle-2" class="w-4 h-4 text-brand-700 shrink-0"></i>`
                            : ''
                        }
                      </div>
                      <p data-i18n-skip class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(opt.desc)}</p>
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </section>

        <!-- 4. Security & Password -->
        <section class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-6">
          <div>
            <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="shield-check" class="w-4 h-4 text-brand-600"></i>
              <span>Security &amp; Password</span>
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">Update your password and manage active sessions across devices.</p>
          </div>

          ${
            pwf.error
              ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(pwf.error)}</div>`
              : ''
          }
          ${
            pwf.success
              ? `<div role="status" class="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                  <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 shrink-0"></i>
                  <span>${escapeHtml(pwf.success)}</span>
                </div>`
              : ''
          }

          <form id="profile-password-form" class="space-y-4">
            <div>
              <label for="settings-current-password" class="block text-xs font-semibold text-slate-700 mb-1">Current Password</label>
              <div class="relative">
                <input
                  id="settings-current-password"
                  type="password"
                  required
                  autocomplete="current-password"
                  value="${escapeHtml(pwf.currentPassword || '')}"
                  ${pwf.busy ? 'disabled' : ''}
                  placeholder="Enter your current password"
                  class="w-full ps-3.5 pe-10 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  data-password-toggle="settings-current-password"
                  aria-label="Show password"
                  aria-pressed="false"
                  title="Show password"
                  class="absolute inset-y-0 end-0 px-3 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <i data-lucide="eye" class="w-4 h-4"></i>
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="settings-new-password" class="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
                <div class="relative">
                  <input
                    id="settings-new-password"
                    type="password"
                    required
                    minlength="8"
                    autocomplete="new-password"
                    value="${escapeHtml(pwf.newPassword || '')}"
                    ${pwf.busy ? 'disabled' : ''}
                    placeholder="Enter new password"
                    class="w-full ps-3.5 pe-10 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    data-password-toggle="settings-new-password"
                    aria-label="Show password"
                    aria-pressed="false"
                    title="Show password"
                    class="absolute inset-y-0 end-0 px-3 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <i data-lucide="eye" class="w-4 h-4"></i>
                  </button>
                </div>
              </div>

              <div>
                <label for="settings-confirm-password" class="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
                <div class="relative">
                  <input
                    id="settings-confirm-password"
                    type="password"
                    required
                    minlength="8"
                    autocomplete="new-password"
                    value="${escapeHtml(pwf.confirmPassword || '')}"
                    ${pwf.busy ? 'disabled' : ''}
                    placeholder="Re-enter new password"
                    class="w-full ps-3.5 pe-10 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    data-password-toggle="settings-confirm-password"
                    aria-label="Show password"
                    aria-pressed="false"
                    title="Show password"
                    class="absolute inset-y-0 end-0 px-3 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <i data-lucide="eye" class="w-4 h-4"></i>
                  </button>
                </div>
              </div>
            </div>

            <p class="text-[11px] text-slate-500">
              Password must be at least 8 characters and include at least one letter and one number. Other signed-in devices will be signed out automatically.
            </p>

            <div class="flex justify-end">
              <button
                type="submit"
                id="save-password-btn"
                ${pwf.busy ? 'disabled' : ''}
                class="inline-flex items-center justify-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-50 disabled:cursor-not-allowed text-inverse text-xs font-semibold px-4 min-h-10 rounded-lg cursor-pointer transition-colors"
              >
                <i data-lucide="key-round" class="w-3.5 h-3.5"></i>
                <span>${pwf.busy ? 'Updating Password…' : 'Update Password'}</span>
              </button>
            </div>
          </form>

          <div class="pt-5 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Active Sessions</h3>
              <p class="text-xs text-slate-500 mt-0.5">Sign out on every browser and device where your account is currently signed in.</p>
            </div>
            <button
              type="button"
              id="settings-logout-all-btn"
              class="inline-flex items-center justify-center gap-1.5 bg-surface-2 hover:bg-surface-3 border border-line text-slate-800 text-xs font-semibold px-4 min-h-10 rounded-lg cursor-pointer shrink-0 transition-colors"
            >
              <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
              <span>Sign Out of All Devices</span>
            </button>
          </div>
        </section>

        <!-- 5. Danger Zone -->
        <section class="bg-surface-1 rounded-2xl border border-red-200 shadow-sm p-6 space-y-4">
          <div class="flex items-start gap-3">
            <div class="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <i data-lucide="alert-triangle" class="w-4 h-4"></i>
            </div>
            <div>
              <h2 class="text-base font-bold text-slate-900">Danger Zone</h2>
              <p class="text-xs text-slate-600 mt-0.5">
                ${
                  isAdmin
                    ? 'Administrator accounts cannot be self-deactivated from account settings.'
                    : 'Deactivating your account disables sign-in and immediately ends all active sessions. Contact Technical Support if you need to reactivate it later.'
                }
              </p>
            </div>
          </div>

          ${
            isAdmin
              ? `<div class="p-3 rounded-xl bg-surface-2 border border-line text-xs text-slate-600">
                  Admin role safeguard active: coordinate with another platform administrator to modify admin account status.
                </div>`
              : `<div class="flex justify-end">
                  <button
                    type="button"
                    id="open-deactivate-modal-btn"
                    class="inline-flex items-center justify-center gap-1.5 bg-red-600 hover:bg-red-700 text-inverse text-xs font-semibold px-4 min-h-10 rounded-lg cursor-pointer transition-colors"
                  >
                    <i data-lucide="user-x" class="w-3.5 h-3.5"></i>
                    <span>Deactivate Account</span>
                  </button>
                </div>`
          }
        </section>
      </div>
    `;
  }

  function renderProfileSection() {
    const pv = state.profileView;

    if (pv.loading) {
      return `
        <div class="space-y-4">
          <div class="bg-surface-1 rounded-2xl border border-line p-6 animate-pulse space-y-3">
            <div class="flex items-center gap-4">
              <div class="w-16 h-16 rounded-full bg-slate-200"></div>
              <div class="space-y-2 flex-1">
                <div class="h-5 w-48 bg-slate-200 rounded"></div>
                <div class="h-3.5 w-64 bg-slate-100 rounded"></div>
              </div>
            </div>
          </div>
          <div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-xs text-slate-500">Loading profile…</div>
        </div>
      `;
    }

    if (pv.error) {
      return `
        <div class="bg-surface-1 rounded-2xl border border-red-200 p-8 text-center space-y-3">
          <i data-lucide="user-x" class="w-8 h-8 text-red-600 mx-auto"></i>
          <h1 class="text-base font-bold text-slate-900">Unable to load profile</h1>
          <p class="text-xs text-slate-600">${escapeHtml(pv.error)}</p>
          <button type="button" data-nav-section="feed" class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">
            Back to Campus Feed
          </button>
        </div>
      `;
    }

    const p = pv.profile;
    if (!p) {
      return `<div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-xs text-slate-500">Loading profile…</div>`;
    }

    const myId = getCurrentUserId();
    const isSelf = p.isSelf !== undefined ? p.isSelf : p.userId === myId;
    const rawDeptName = p.department?.name || 'Almaarefa University';
    const deptName = window.I18n?.translateDepartment
      ? window.I18n.translateDepartment(p.department || rawDeptName, p.departmentCode)
      : rawDeptName;
    const roleBadge = window.I18n?.translateRole ? window.I18n.translateRole(p.role) : p.role;
    const stats = p.stats || {
      postsCount: pv.posts.length,
      followersCount: 0,
      followingCount: 0,
    };

    return `
      <div class="space-y-6">
        <!-- Profile Header Card -->
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-5">
          <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div class="flex items-start gap-4 min-w-0">
              <div class="flex flex-col items-center gap-2 shrink-0">
                ${renderUserAvatar(p, 'xl')}
                ${
                  isSelf
                    ? `<div class="flex flex-wrap items-center justify-center gap-1.5">
                        <label for="profile-avatar-input" class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-md border border-line bg-surface-2 hover:bg-brand-50 text-slate-700 hover:text-brand-700 cursor-pointer ${pv.avatarBusy ? 'opacity-50 pointer-events-none' : ''}">
                          <i data-lucide="camera" class="w-3 h-3"></i>
                          <span>${pv.avatarBusy ? 'Saving…' : p.avatarUrl ? 'Change' : 'Upload Photo'}</span>
                          <input id="profile-avatar-input" type="file" accept=".jpg,.jpeg,.png,.webp,.gif" class="sr-only" />
                        </label>
                        ${
                          p.avatarUrl
                            ? `<button type="button" id="remove-avatar-btn" ${pv.avatarBusy ? 'disabled' : ''} class="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-line bg-surface-2 hover:bg-red-50 text-slate-600 hover:text-red-700 cursor-pointer disabled:opacity-50">
                                <i data-lucide="trash-2" class="w-3 h-3"></i>
                                <span>Remove</span>
                              </button>`
                            : ''
                        }
                      </div>`
                    : ''
                }
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <h1 data-i18n-skip class="text-xl font-bold text-slate-900">${escapeHtml(p.fullName)}</h1>
                  ${
                    p.isVerified
                      ? `<span class="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full border bg-gold-50 text-gold-700 border-gold-200">
                          <i data-lucide="badge-check" class="w-3.5 h-3.5 text-gold-600"></i>
                          <span>Verified Student</span>
                        </span>`
                      : ''
                  }
                  ${
                    p.role && p.role !== 'STUDENT'
                      ? `<span data-i18n-skip class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-line">${escapeHtml(roleBadge)}</span>`
                      : ''
                  }
                </div>
                <p data-i18n-skip dir="ltr" class="text-sm text-slate-600 mt-0.5 rtl:text-right">
                  @${escapeHtml(p.username || 'student')}${p.universityEmail ? ` · ${escapeHtml(p.universityEmail)}` : ''}
                </p>
                <p class="text-xs text-slate-600 mt-1">
                  <span>Major:</span> <strong data-i18n-skip class="text-slate-900">${escapeHtml(deptName)}</strong>
                  ${p.departmentCode || p.department?.code ? `<span data-i18n-skip> (${escapeHtml(p.departmentCode || p.department?.code)})</span>` : ''}
                  ${p.academicYear ? ` · <span>Year ${escapeHtml(p.academicYear)}</span>` : ''}
                  ${p.studentId ? ` · <span>ID: ${escapeHtml(p.studentId)}</span>` : ''}
                </p>
                ${p.bio ? `<p dir="auto" class="text-sm text-slate-700 mt-2.5 leading-relaxed">${escapeHtml(p.bio)}</p>` : ''}
                ${
                  Array.isArray(p.clubs) && p.clubs.length
                    ? `<div class="mt-3 flex flex-wrap items-center gap-2" aria-label="Joined clubs">
                        <span class="text-xs font-semibold text-slate-500">Clubs:</span>
                        ${p.clubs
                          .map((c) => {
                            const cid = escapeHtml(c.clubId || c.id || '');
                            return `
                              <a
                                href="/clubs/${cid}"
                                data-open-club="${cid}"
                                class="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 transition-colors cursor-pointer"
                              >
                                <i data-lucide="users" class="w-3 h-3 shrink-0"></i>
                                <span data-i18n-skip>${escapeHtml(c.name)}</span>
                              </a>
                            `;
                          })
                          .join('')}
                      </div>`
                    : ''
                }
              </div>
            </div>

            ${
              !isSelf
                ? `<button
                    type="button"
                    data-toggle-follow="${escapeHtml(p.userId)}"
                    ${pv.followBusy ? 'disabled' : ''}
                    class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-sm px-5 min-h-10 shrink-0 cursor-pointer disabled:opacity-60 transition-colors ${
                      p.isFollowing
                        ? 'bg-surface-2 text-slate-800 border-line hover:bg-red-50 hover:text-red-700 hover:border-red-200'
                        : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                    }"
                  >
                    <i data-lucide="${p.isFollowing ? 'user-check' : 'user-plus'}" class="w-4 h-4"></i>
                    <span>${pv.followBusy ? 'Updating…' : p.isFollowing ? 'Following' : 'Follow'}</span>
                  </button>`
                : ''
            }
          </div>

          <!-- 3 Live Profile Stats -->
          <div class="grid grid-cols-3 gap-3 pt-4 border-t border-line">
            <div class="p-3 rounded-xl bg-surface-2 border border-line text-center">
              <div class="text-lg font-bold text-slate-900">${stats.postsCount}</div>
              <div class="text-xs font-medium text-slate-500">Posts</div>
            </div>
            <div class="p-3 rounded-xl bg-surface-2 border border-line text-center">
              <div class="text-lg font-bold text-slate-900">${stats.followersCount}</div>
              <div class="text-xs font-medium text-slate-500">Followers</div>
            </div>
            <div class="p-3 rounded-xl bg-surface-2 border border-line text-center">
              <div class="text-lg font-bold text-slate-900">${stats.followingCount}</div>
              <div class="text-xs font-medium text-slate-500">Following</div>
            </div>
          </div>

          ${
            isSelf
              ? `<div class="flex flex-wrap items-center gap-1.5 pt-4 border-t border-line" role="tablist" aria-label="Profile sections">
                  <button
                    type="button"
                    role="tab"
                    aria-selected="${pv.subtab !== 'settings' ? 'true' : 'false'}"
                    data-profile-tab="posts"
                    class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      pv.subtab !== 'settings'
                        ? 'bg-brand-700 text-inverse shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
                    }"
                  >
                    <i data-lucide="newspaper" class="w-4 h-4"></i>
                    <span>Posts (${stats.postsCount})</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected="${pv.subtab === 'settings' ? 'true' : 'false'}"
                    data-profile-tab="settings"
                    class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      pv.subtab === 'settings'
                        ? 'bg-brand-700 text-inverse shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
                    }"
                  >
                    <i data-lucide="settings" class="w-4 h-4"></i>
                    <span>Settings</span>
                  </button>
                </div>`
              : ''
          }
        </div>

        ${
          isSelf && pv.subtab === 'settings'
            ? renderProfileSettingsSection(p, pv)
            : `<!-- User's Own Posts -->
              <div class="space-y-4">
                <div class="flex items-center justify-between">
                  <h2 class="text-base font-bold text-slate-900">
                    ${isSelf ? 'Your Posts' : `${escapeHtml(p.fullName.split(' ')[0])}’s Posts`}
                  </h2>
                  <span class="text-xs text-slate-500">${pluralize(stats.postsCount, 'post')}</span>
                </div>

                ${
                  pv.posts.length === 0
                    ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center space-y-2">
                        <i data-lucide="file-text" class="w-8 h-8 text-slate-400 mx-auto"></i>
                        <p class="text-sm font-semibold text-slate-900">No posts yet</p>
                        <p class="text-xs text-slate-600">${
                          isSelf
                            ? 'Share a question or update in the Campus Feed or a Course Group to see your posts here.'
                            : 'This student has not published any visible posts yet.'
                        }</p>
                      </div>`
                    : `<div class="space-y-4">
                        ${pv.posts.map((post) => renderPostCard(post)).join('')}
                      </div>`
                }
              </div>`
        }
      </div>
    `;
  }


  async function openProfile(targetUserId, { replaceHistory = false, subtab = 'posts' } = {}) {
    closeChatStream();
    leaveAdminSectionIfNeeded('profile');
    const myId = getCurrentUserId();
    const resolvedId = targetUserId || myId;
    const isSelfTarget = Boolean(resolvedId && myId && resolvedId === myId);
    const resolvedSubtab =
      isSelfTarget && subtab === 'settings' ? 'settings' : 'posts';
    state.activeSection = 'profile';
    state.profileView = {
      userId: resolvedId,
      subtab: resolvedSubtab,
      profile: null,
      posts: [],
      loading: true,
      error: null,
      followBusy: false,
      avatarBusy: false,
      selectedDepartmentId: null,
      majorBusy: false,
      majorError: null,
      profileForm: {
        fullName: '',
        username: '',
        bio: '',
        academicYear: '',
        initialized: false,
        busy: false,
        error: null,
        success: null,
      },
      passwordForm: {
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
        busy: false,
        error: null,
        success: null,
      },
    };
    state.userSearch.open = false;
    renderUserSearchDropdown();

    if (resolvedId) {
      updateBrowserUrl(
        resolvedSubtab === 'settings'
          ? `/profile/${encodeURIComponent(resolvedId)}?subtab=settings`
          : `/profile/${encodeURIComponent(resolvedId)}`,
        replaceHistory
      );
    } else {
      updateBrowserUrl('/profile', replaceHistory);
    }
    renderShell();
    window.scrollTo({ top: 0 });

    if (!resolvedId) {
      state.profileView.loading = false;
      state.profileView.error = 'Profile ID is missing.';
      renderShell();
      return;
    }

    try {
      const [profile, postsRes] = await Promise.all([
        window.DataService.getProfile(resolvedId),
        window.DataService.getProfilePosts(resolvedId),
      ]);
      if (state.activeSection !== 'profile' || state.profileView.userId !== resolvedId) {
        return;
      }
      state.profileView.profile = profile;
      state.profileView.selectedDepartmentId = profile?.departmentId || '';
      state.profileView.profileForm = {
        fullName: profile?.fullName || '',
        username: profile?.username || '',
        bio: profile?.bio || '',
        academicYear: profile?.academicYear ? String(profile.academicYear) : '',
        initialized: true,
        busy: false,
        error: null,
        success: null,
      };
      if (!(profile?.isSelf !== undefined ? profile.isSelf : profile?.userId === getCurrentUserId())) {
        state.profileView.subtab = 'posts';
      }
      state.profileView.posts = postsRes.posts || [];
      state.profileView.loading = false;
      state.profileView.error = null;
      if (!state.departments.length) {
        window.DataService.getDepartments()
          .then((depts) => {
            state.departments = depts || [];
            renderShell();
          })
          .catch(() => {});
      }
    } catch (err) {
      if (state.activeSection !== 'profile' || state.profileView.userId !== resolvedId) {
        return;
      }
      state.profileView.loading = false;
      state.profileView.error = err?.message || 'Unable to load student profile.';
    }
    renderShell();
  }


  Object.assign(D, {
    renderUserSearchDropdown,
    updateProfileDetailsSubmitState,
    renderProfileSection,
    openProfile,
  });
})();
