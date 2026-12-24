(function () {
  const D = window.DashboardApp;
  const { pluralize, formatShortDate, formatEventDate, escapeHtml, safeUrl } =
    window.Validators;
  const {
    state,
    ACCEPTED_POST_FILE_ATTR,
    formatFileSize,
    renderUserAvatar,
    isUserRestrictedOrMuted,
    renderWriteRestrictionBanner,
    updateBrowserUrl,
    closeChatStream,
    renderShell,
    renderPostCard,
    renderFilesBrowser,
    renderMembersList,
    leaveAdminSectionIfNeeded,
  } = D;

  function getClubButtonMeta(club) {
    const status = club.membershipStatus || (club.isMember ? 'ACTIVE' : 'NONE');
    if (status === 'ACTIVE') {
      return {
        label: 'Member',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    }
    if (status === 'PENDING') {
      return {
        label: 'Request Pending',
        cls: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    }
    return {
      label: 'Join Club',
      cls: 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800',
    };
  }

  function renderClubsSection() {
    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-bold text-slate-900">Recognized Student Clubs</h1>
            <p class="text-sm text-slate-600 mt-1">Open any club page to read announcements, browse shared PDFs, view events, or join.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" id="toggle-my-club-requests-btn" class="inline-flex items-center gap-1.5 border border-line bg-surface-1 hover:bg-surface-2 text-slate-700 text-xs font-semibold px-3.5 min-h-11 rounded-lg cursor-pointer">
              <i data-lucide="clipboard-list" class="w-4 h-4"></i>
              <span>${state.showMyClubRequests ? 'Hide My Proposals' : 'My Proposals'}</span>
            </button>
            <button type="button" id="toggle-club-proposal-btn" class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-sm font-semibold px-4 min-h-11 rounded-lg cursor-pointer shrink-0">
              <i data-lucide="${state.showClubProposalForm ? 'x' : 'plus'}" class="w-4 h-4"></i>
              <span>${state.showClubProposalForm ? 'Cancel' : 'Propose new club'}</span>
            </button>
          </div>
        </div>

        ${
          state.showMyClubRequests
            ? `
          <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-sm font-bold text-slate-900">My Club Proposals</h2>
              <button type="button" id="refresh-my-club-requests-btn" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">Refresh</button>
            </div>
            ${
              state.myClubRequestsLoading
                ? `<div class="py-4 text-center text-xs text-slate-500">Loading your club proposals…</div>`
                : state.myClubRequestsError
                ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(state.myClubRequestsError)}</div>`
                : state.myClubRequests.length === 0
                ? `<p class="text-xs text-slate-500 py-2">You haven't submitted any club proposals yet.</p>`
                : `<ul class="divide-y divide-line">
                    ${state.myClubRequests
                      .map((r) => {
                        const badgeCls =
                          r.status === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : r.status === 'REJECTED'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200';
                        return `
                          <li class="py-3 first:pt-0 last:pb-0 space-y-1">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                              <div class="flex flex-wrap items-center gap-2">
                                <span class="text-sm font-bold text-slate-900">${escapeHtml(r.proposedName)}</span>
                                <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-2 border border-line text-slate-600">${escapeHtml(r.category)}</span>
                              </div>
                              <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badgeCls}">${escapeHtml(r.status)}</span>
                            </div>
                            ${r.description ? `<p class="text-xs text-slate-600">${escapeHtml(r.description)}</p>` : ''}
                            <div class="text-[11px] text-slate-500">Submitted ${formatShortDate(r.submittedAt)}${r.reviewedAt ? ` · Reviewed ${formatShortDate(r.reviewedAt)}` : ''}</div>
                            ${r.reviewNote ? `<p class="text-xs text-slate-700 bg-surface-2 border border-line rounded-lg px-3 py-2 mt-1"><strong>Review note:</strong> ${escapeHtml(r.reviewNote)}</p>` : ''}
                          </li>
                        `;
                      })
                      .join('')}
                  </ul>`
            }
          </div>
        `
            : ''
        }

        ${
          state.showClubProposalForm
            ? `
          <form id="club-proposal-form" class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-4">
            <h2 class="text-base font-bold text-slate-900">Submit a New Club Proposal</h2>
            ${
              state.clubProposalError
                ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(state.clubProposalError)}</div>`
                : ''
            }
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="proposal-name" class="block text-xs font-semibold text-slate-700 mb-1">Proposed Club Name</label>
                <input id="proposal-name" type="text" required minlength="3" placeholder="e.g., Google Developer Student Club" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
              <div>
                <label for="proposal-category" class="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <input id="proposal-category" type="text" required minlength="2" placeholder="e.g., Technology, Medical, Sports" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
            </div>
            <div>
              <label for="proposal-description" class="block text-xs font-semibold text-slate-700 mb-1">Description &amp; Mission (min 10 characters)</label>
              <textarea id="proposal-description" rows="3" required minlength="10" placeholder="Describe the club's goals and planned campus activities…" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none"></textarea>
            </div>
            <button type="submit" ${state.isSubmittingClubProposal ? 'disabled' : ''} class="bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer">
              ${state.isSubmittingClubProposal ? 'Submitting…' : 'Submit Club Proposal'}
            </button>
          </form>
        `
            : ''
        }

        ${
          state.clubs.length === 0
            ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center text-sm text-slate-600">No clubs found.</div>`
            : `<ul class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                ${state.clubs
                  .map((c) => {
                    const btnMeta = getClubButtonMeta(c);
                    return `
                    <li class="campus-card card-interactive bg-surface-1 rounded-2xl border border-line shadow-sm p-5 flex flex-col justify-between gap-4">
                      <div>
                        <div class="flex items-center justify-between gap-2">
                          <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-2 border border-line text-slate-700">${escapeHtml(c.category || 'Campus')}</span>
                          ${
                            c.canManage
                              ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">Club Admin</span>`
                              : ''
                          }
                        </div>
                        <a href="/clubs/${escapeHtml(c.clubId)}" data-open-club="${escapeHtml(c.clubId)}" data-club-subtab="posts" class="group flex items-center gap-2.5 mt-2 cursor-pointer">
                          ${
                            safeUrl(c.logoUrl)
                              ? `<img data-club-logo-img src="${escapeHtml(safeUrl(c.logoUrl))}" alt="${escapeHtml(c.name)} logo" class="w-8 h-8 rounded-lg object-cover border border-line shrink-0" />`
                              : ''
                          }
                          <h2 class="text-base font-bold text-slate-900 group-hover:text-brand-700 group-hover:underline">${escapeHtml(c.name)}</h2>
                        </a>
                        <p class="text-sm text-slate-600 mt-1">${escapeHtml(c.description || '')}</p>
                      </div>
                      <div class="pt-3 border-t border-line space-y-2.5">
                        <div class="flex items-center justify-between gap-2 text-xs text-slate-600">
                          <span><strong class="text-slate-900">${c.membersCount || 0}</strong> members · <strong class="text-slate-900">${c.filesCount || 0}</strong> files</span>
                          ${
                            (c.feedbackCount || 0) > 0 && c.averageRating != null
                              ? `<span class="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">★ ${Number(c.averageRating).toFixed(1)} (${c.feedbackCount})</span>`
                              : ''
                          }
                        </div>
                        <div class="flex flex-wrap items-center gap-2">
                          <button type="button" data-open-club="${escapeHtml(c.clubId)}" data-club-subtab="posts" class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border border-line bg-surface-1 hover:bg-surface-2 text-slate-800 text-xs px-3 min-h-9 cursor-pointer">
                            <span>Open Club</span>
                          </button>
                          <button type="button" data-open-club="${escapeHtml(c.clubId)}" data-club-subtab="files" class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border border-line bg-surface-2 hover:bg-brand-50 text-slate-700 hover:text-brand-700 text-xs px-2.5 min-h-9 cursor-pointer">
                            <i data-lucide="folder-open" class="w-3.5 h-3.5"></i>
                            <span>Files (${c.filesCount || 0})</span>
                          </button>
                          ${
                            c.canManage
                              ? `<button type="button" data-open-club="${escapeHtml(c.clubId)}" data-club-subtab="requests" class="inline-flex items-center justify-center gap-1 font-semibold rounded-lg border text-xs px-2.5 min-h-9 cursor-pointer ${
                                  (c.pendingRequestsCount || 0) > 0
                                    ? 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                                    : 'border-line bg-surface-2 hover:bg-brand-50 text-slate-700 hover:text-brand-700'
                                }">
                                  <i data-lucide="user-plus" class="w-3.5 h-3.5"></i>
                                  <span>Requests${(c.pendingRequestsCount || 0) > 0 ? ` (${c.pendingRequestsCount})` : ''}</span>
                                </button>`
                              : ''
                          }
                          ${
                            (c.membershipStatus || (c.isMember ? 'ACTIVE' : 'NONE')) === 'ACTIVE'
                              ? `<button type="button" data-open-chat="club" data-room-id="${c.clubId}" class="inline-flex items-center justify-center gap-1 font-semibold rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs px-2.5 min-h-9 cursor-pointer">
                                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                                  <span>Chat</span>
                                </button>`
                              : ''
                          }
                          <button type="button" data-toggle-club="${c.clubId}" ${state.busyIds.has(`club-${c.clubId}`) ? 'disabled' : ''} class="ms-auto inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-xs px-3 min-h-9 cursor-pointer disabled:opacity-60 ${btnMeta.cls}">
                            ${btnMeta.label}
                          </button>
                        </div>
                      </div>
                    </li>
                  `;
                  })
                  .join('')}
              </ul>`
        }
      </div>
    `;
  }

  function renderClubDetailSection() {
    const cd = state.clubDetail;
    const club = cd.club || state.clubs.find((item) => item.clubId === cd.clubId);

    if (!club) {
      return `
        <div class="bg-surface-1 rounded-2xl border border-line p-8 text-center space-y-3">
          <p class="text-sm font-semibold text-slate-900">Loading student club…</p>
        </div>
      `;
    }

    const canManage = Boolean(club.canManage || state.user?.role === 'ADMIN');
    const btnMeta = getClubButtonMeta(club);
    const isActiveMember =
      (club.membershipStatus || (club.isMember ? 'ACTIVE' : 'NONE')) === 'ACTIVE';
    const canAccessPrivate = isActiveMember || state.user?.role === 'ADMIN';
    const filesCount = club.filesCount ?? cd.files.length;
    const membersCount = club.membersCount ?? cd.members.length;
    const feedbackCount = Array.isArray(cd.feedback)
      ? cd.feedback.length
      : club.feedbackCount || 0;
    const computedAvgRating =
      Array.isArray(cd.feedback) && cd.feedback.length > 0
        ? Number(
            (
              cd.feedback.reduce((sum, f) => sum + Number(f.rating || 0), 0) /
              cd.feedback.length
            ).toFixed(1)
          )
        : club.averageRating != null
          ? Number(club.averageRating)
          : null;
    const pendingReqCount = cd.joinRequestsLoading
      ? club.pendingRequestsCount || 0
      : cd.joinRequests.length;

    return `
      <div class="space-y-5">
        <!-- Club Header -->
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <button type="button" data-nav-section="clubs" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700 bg-surface-2 hover:bg-brand-50 border border-line px-3 min-h-9 rounded-lg cursor-pointer">
              <i data-lucide="arrow-left" class="w-4 h-4"></i>
              <span>All Student Clubs</span>
            </button>
            <div class="flex flex-wrap items-center gap-2">
              ${
                canManage
                  ? `<button type="button" id="open-edit-club-btn" class="inline-flex items-center gap-1.5 font-semibold rounded-lg border border-line bg-surface-2 hover:bg-surface-1 text-slate-700 text-xs px-3.5 min-h-9 cursor-pointer">
                      <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                      <span>Edit Club</span>
                    </button>`
                  : ''
              }
              ${
                canAccessPrivate
                  ? `<button type="button" data-open-chat="club" data-room-id="${escapeHtml(club.clubId)}" class="inline-flex items-center gap-1.5 font-semibold rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs px-3.5 min-h-9 cursor-pointer">
                      <i data-lucide="message-circle" class="w-4 h-4"></i>
                      <span>Club Chat</span>
                    </button>`
                  : ''
              }
              <button type="button" data-toggle-club="${escapeHtml(club.clubId)}" ${state.busyIds.has(`club-${club.clubId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-xs px-4 min-h-9 cursor-pointer disabled:opacity-60 ${btnMeta.cls}">
                ${btnMeta.label}
              </button>
            </div>
          </div>

          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-surface-2 border border-line text-slate-700">${escapeHtml(club.category || 'Campus Club')}</span>
              ${
                canManage
                  ? `<span class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">Club Admin Access</span>`
                  : ''
              }
              <span class="text-xs text-slate-500">· ${pluralize(membersCount, 'member')}</span>
              ${
                feedbackCount > 0 && computedAvgRating != null
                  ? `<span class="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">★ ${computedAvgRating.toFixed(1)} (${feedbackCount})</span>`
                  : ''
              }
            </div>
            <div class="flex items-center gap-3 mt-2">
              ${
                safeUrl(club.logoUrl)
                  ? `<img data-club-logo-img src="${escapeHtml(safeUrl(club.logoUrl))}" alt="${escapeHtml(club.name)} logo" class="w-11 h-11 rounded-xl object-cover border border-line shrink-0" />`
                  : ''
              }
              <h1 class="text-xl sm:text-2xl font-bold text-slate-900">${escapeHtml(club.name)}</h1>
            </div>
            ${club.description ? `<p class="text-sm text-slate-600 mt-1">${escapeHtml(club.description)}</p>` : ''}
          </div>

          <!-- Club Tabs + Files Shortcut -->
          <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line">
            <button
              type="button"
              data-club-tab="posts"
              class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                cd.subtab === 'posts'
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="newspaper" class="w-4 h-4"></i>
              <span>Posts &amp; Events</span>
            </button>
            <button
              type="button"
              data-club-tab="files"
              class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                cd.subtab === 'files'
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="folder-open" class="w-4 h-4"></i>
              <span>Files (${filesCount})</span>
            </button>
            <button
              type="button"
              data-club-tab="members"
              class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                cd.subtab === 'members'
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="users" class="w-4 h-4"></i>
              <span>Members (${membersCount})</span>
            </button>
            ${
              canManage
                ? `<button
                    type="button"
                    data-club-tab="requests"
                    class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      cd.subtab === 'requests'
                        ? 'bg-brand-700 text-inverse shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
                    }"
                  >
                    <i data-lucide="user-plus" class="w-4 h-4"></i>
                    <span>Join Requests</span>
                    ${
                      pendingReqCount > 0
                        ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                            cd.subtab === 'requests'
                              ? 'bg-white/20 text-inverse'
                              : 'bg-amber-100 text-amber-800'
                          }">${pendingReqCount}</span>`
                        : ''
                    }
                  </button>`
                : ''
            }
            <button
              type="button"
              data-club-tab="feedback"
              class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                cd.subtab === 'feedback'
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="star" class="w-4 h-4"></i>
              <span>${feedbackCount > 0 ? `Feedback (${feedbackCount})` : 'Feedback'}</span>
            </button>
          </div>
        </div>

        ${
          cd.subtab === 'files'
            ? renderFilesBrowser({
                files: cd.files,
                loading: cd.filesLoading,
                error: cd.filesError,
                searchValue: cd.filesSearch,
                typeValue: cd.filesType,
                searchInputId: 'club-files-search',
                typeAttrName: 'data-club-file-type',
                sourceValue: cd.filesSource,
                sourceAttrName: canAccessPrivate ? 'data-club-file-source' : null,
                canViewPrivateFiles: canAccessPrivate,
                isClubBrowser: true,
                emptyActionAttr: 'data-club-tab="posts"',
                emptyHint: canAccessPrivate
                  ? 'Files attached to club posts and shared in club chat appear here.'
                  : 'PDFs, slides, and materials shared on public club posts appear here.',
              })
            : cd.subtab === 'members'
            ? renderMembersList(cd.members, cd.membersLoading)
            : cd.subtab === 'requests' && canManage
            ? renderClubJoinRequestsTab(club)
            : cd.subtab === 'feedback'
            ? renderClubFeedbackTab(club, canManage)
            : renderClubPostsTab(club, canManage)
        }
      </div>
    `;
  }

  function renderClubFeedbackTab(club, _canManage) {
    const cd = state.clubDetail;
    const ratingVal = Number(cd.feedbackRating || 5);
    const items = Array.isArray(cd.feedback) ? cd.feedback : [];
    const avg =
      items.length > 0
        ? (items.reduce((sum, f) => sum + Number(f.rating || 0), 0) / items.length).toFixed(1)
        : null;
    const membershipStatus =
      club.membershipStatus || (club.isMember ? 'ACTIVE' : 'NONE');
    const isActiveMember = membershipStatus === 'ACTIVE';
    const isPendingMember = membershipStatus === 'PENDING';
    const myFeedback = items.find((f) => f.isMine) || null;
    const hasRated = Boolean(club.hasSubmittedFeedback || myFeedback);
    const btnMeta = getClubButtonMeta(club);

    let topCardHtml = '';
    if (!isActiveMember) {
      topCardHtml = `
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 sm:p-6 space-y-3">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 class="text-base font-bold text-slate-900">Join this club to rate it</h2>
              <p class="text-xs text-slate-600 mt-1">${
                isPendingMember
                  ? 'Your membership request is pending approval. Once you become an active member, you can submit one rating for this club.'
                  : 'Only active club members can submit a rating for this club. You can still view all member ratings below.'
              }</p>
            </div>
            ${
              !isPendingMember
                ? `<button type="button" data-toggle-club="${escapeHtml(club.clubId)}" ${state.busyIds.has(`club-${club.clubId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-xs px-4 min-h-9 cursor-pointer disabled:opacity-60 ${btnMeta.cls}">
                    ${btnMeta.label}
                  </button>`
                : ''
            }
          </div>
        </div>
      `;
    } else if (hasRated) {
      topCardHtml = `
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 sm:p-6 space-y-3">
          <div>
            <h2 class="text-base font-bold text-slate-900">You have already rated this club</h2>
            <p class="text-xs text-slate-600 mt-1">Each member can submit one rating per club.</p>
          </div>
          ${
            myFeedback
              ? `<div class="rounded-xl border border-line bg-surface-2 p-3.5 space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <span class="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">${Number(myFeedback.rating)}/5</span>
                      <span class="text-xs font-semibold text-slate-800">Your rating</span>
                      ${
                        myFeedback.isAnonymous
                          ? `<span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-surface-1 border border-line text-slate-600">Anonymous</span>`
                          : ''
                      }
                    </div>
                    <span class="text-[11px] text-slate-500">${formatShortDate(myFeedback.createdAt)}</span>
                  </div>
                  ${myFeedback.comment ? `<p dir="auto" data-i18n-skip="true" class="text-xs text-slate-600">${escapeHtml(myFeedback.comment)}</p>` : ''}
                </div>`
              : ''
          }
        </div>
      `;
    } else {
      topCardHtml = `
        <form id="club-feedback-form" class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 sm:p-6 space-y-4">
          <div>
            <h2 class="text-base font-bold text-slate-900">Share Feedback for ${escapeHtml(club.name)}</h2>
            <p class="text-xs text-slate-600 mt-1">Rate events, workshops, and club organization (1 to 5 stars).</p>
          </div>
          <div>
            <span class="block text-xs font-semibold text-slate-700 mb-1.5">Rating</span>
            <div class="flex items-center gap-1.5">
              ${[1, 2, 3, 4, 5]
                .map(
                  (star) => `
                <button
                  type="button"
                  data-feedback-rating="${star}"
                  aria-label="Rate ${star} out of 5"
                  class="px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer inline-flex items-center gap-1 ${
                    star <= ratingVal
                      ? 'bg-amber-50 border-amber-300 text-amber-700'
                      : 'bg-surface-2 border-line text-slate-500'
                  }"
                >
                  <i data-lucide="star" class="w-3.5 h-3.5"></i>
                  <span>${star}</span>
                </button>`
                )
                .join('')}
            </div>
          </div>
          <div>
            <label for="club-feedback-comment" class="block text-xs font-semibold text-slate-700 mb-1">Comment (optional)</label>
            <textarea id="club-feedback-comment" rows="3" maxlength="2000" placeholder="Share suggestions or highlights…" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">${escapeHtml(cd.feedbackComment || '')}</textarea>
          </div>
          <label class="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input id="club-feedback-anonymous" type="checkbox" ${cd.feedbackAnonymous ? 'checked' : ''} class="rounded border-line text-brand-700 focus:ring-brand-500 cursor-pointer" />
            <span>Submit anonymously</span>
          </label>
          <div class="flex justify-end">
            <button type="submit" ${cd.feedbackSubmitting ? 'disabled' : ''} class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
              ${cd.feedbackSubmitting ? 'Submitting…' : 'Submit Feedback'}
            </button>
          </div>
        </form>
      `;
    }

    return `
      <div class="space-y-5">
        ${topCardHtml}

        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 sm:p-6 space-y-4">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Club Ratings &amp; Reviews</h3>
              <p class="text-xs text-slate-500">${items.length} rating(s)${avg ? ` · Average rating ${avg}/5` : ''}</p>
            </div>
          </div>
          ${
            cd.feedbackLoading
              ? `<div class="py-4 text-center text-xs text-slate-500">Loading club feedback…</div>`
              : cd.feedbackError
              ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(cd.feedbackError)}</div>`
              : items.length === 0
              ? `<p class="text-xs text-slate-500">No feedback submitted for this club yet.</p>`
              : `<ul class="divide-y divide-line">
                  ${items
                    .map(
                      (f) => `
                    <li class="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2 flex-wrap">
                          <span class="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">${Number(f.rating)}/5</span>
                          ${
                            f.isAnonymous || !f.author
                              ? `<span class="text-xs font-semibold text-slate-800">Anonymous Student</span>`
                              : `<span data-i18n-skip="true" class="text-xs font-semibold text-slate-800">${escapeHtml(f.author.fullName || f.author.username || 'Student')}</span>`
                          }
                          ${
                            f.isMine
                              ? `<span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">Your rating</span>`
                              : ''
                          }
                        </div>
                        <span class="text-[11px] text-slate-500">${formatShortDate(f.createdAt)}</span>
                      </div>
                      ${f.comment ? `<p dir="auto" data-i18n-skip="true" class="text-xs text-slate-600">${escapeHtml(f.comment)}</p>` : ''}
                    </li>`
                    )
                    .join('')}
                </ul>`
          }
        </div>
      </div>
    `;
  }

  function renderClubJoinRequestsTab(club) {
    const cd = state.clubDetail;
    if (cd.joinRequestsLoading) {
      return `<div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-xs text-slate-500">Loading pending membership requests…</div>`;
    }
    if (cd.joinRequestsError) {
      return `<div class="bg-surface-1 rounded-2xl border border-red-200 p-6 text-center text-xs text-red-700">${escapeHtml(cd.joinRequestsError)}</div>`;
    }
    if (!cd.joinRequests.length) {
      return `
        <div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center space-y-2">
          <i data-lucide="user-check" class="w-8 h-8 text-slate-400 mx-auto"></i>
          <p class="text-sm font-semibold text-slate-900">No pending join requests</p>
          <p class="text-xs text-slate-600">When students request to join ${escapeHtml(club.name)}, you can approve or decline them here.</p>
        </div>
      `;
    }

    return `
      <div class="bg-surface-1 rounded-2xl border border-line shadow-sm overflow-hidden">
        <div class="px-5 py-4 border-b border-line flex items-center justify-between gap-3">
          <div>
            <h2 class="text-sm font-bold text-slate-900">Pending Membership Requests</h2>
            <p class="text-xs text-slate-500 mt-0.5">Approve students to add them directly to the club's active member list.</p>
          </div>
          <span class="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full shrink-0">
            ${pluralize(cd.joinRequests.length, 'pending request')}
          </span>
        </div>
        <ul class="divide-y divide-line">
          ${cd.joinRequests
            .map((req) => {
              const s = req.student || {};
              const busy = state.busyIds.has(`join-req-${req.requestId}`);
              const deptLabel = s.departmentName || s.departmentCode || '';
              return `
                <li class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-2/40 transition-colors">
                  <a href="/profile/${escapeHtml(s.userId || req.userId)}" data-open-profile="${escapeHtml(s.userId || req.userId)}" class="group flex items-center gap-3 min-w-0 cursor-pointer">
                    ${renderUserAvatar(s, 'card', 'group-hover:ring-2 group-hover:ring-brand-500/40 transition')}
                    <div class="min-w-0">
                      <div class="text-sm font-bold text-slate-900 group-hover:text-brand-700 group-hover:underline truncate">${escapeHtml(s.fullName || 'Student')}</div>
                      <p class="text-xs text-slate-500 truncate">
                        @${escapeHtml(s.username || 'student')}${deptLabel ? ` · ${escapeHtml(deptLabel)}` : ''} · Requested ${formatShortDate(req.submittedAt)}
                      </p>
                    </div>
                  </a>
                  <div class="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-review-club-join="${escapeHtml(req.requestId)}"
                      data-club-id="${escapeHtml(club.clubId)}"
                      data-student-name="${escapeHtml(s.fullName || 'Student')}"
                      data-decision="APPROVED"
                      ${busy ? 'disabled' : ''}
                      class="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-lg cursor-pointer transition-colors"
                    >
                      <i data-lucide="check" class="w-3.5 h-3.5"></i>
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      data-review-club-join="${escapeHtml(req.requestId)}"
                      data-club-id="${escapeHtml(club.clubId)}"
                      data-student-name="${escapeHtml(s.fullName || 'Student')}"
                      data-decision="REJECTED"
                      ${busy ? 'disabled' : ''}
                      class="inline-flex items-center gap-1.5 bg-surface-2 hover:bg-red-50 text-slate-700 hover:text-red-700 border border-line hover:border-red-200 disabled:opacity-60 text-xs font-semibold px-3.5 min-h-9 rounded-lg cursor-pointer transition-colors"
                    >
                      <i data-lucide="x" class="w-3.5 h-3.5"></i>
                      <span>Decline</span>
                    </button>
                  </div>
                </li>
              `;
            })
            .join('')}
        </ul>
      </div>
    `;
  }

  function renderClubPostsTab(club, canManage) {
    const cd = state.clubDetail;
    const clubEvents = cd.events || [];

    return `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-8 space-y-5">
          ${
            canManage && isUserRestrictedOrMuted().blocked
              ? renderWriteRestrictionBanner()
              : canManage
              ? `<div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
                  <form id="club-post-composer-form" class="space-y-3">
                    <div class="flex items-start gap-3">
                      ${renderUserAvatar(state.user, 'card')}
                      <div class="flex-1 min-w-0 space-y-2.5">
                        <div class="flex items-center justify-between gap-2">
                          <span class="text-xs font-bold text-brand-700">Publish as Club Admin</span>
                          <select id="club-post-type-select" class="text-xs bg-surface-2 border border-line rounded-lg px-2.5 min-h-8 font-medium text-slate-700 cursor-pointer">
                            <option value="CLUB_EVENT" ${cd.newPostType === 'CLUB_EVENT' ? 'selected' : ''}>Club Activity / Announcement</option>
                            <option value="GENERAL" ${cd.newPostType === 'GENERAL' ? 'selected' : ''}>General Club Update</option>
                          </select>
                        </div>
                        <label for="club-post-input" class="sr-only">Write a club post</label>
                        <textarea
                          id="club-post-input"
                          rows="3"
                          maxlength="5000"
                          placeholder="Share announcements, workshop slides, or PDFs with ${escapeHtml(club.name)}…"
                          class="w-full text-sm bg-surface-2 border border-line rounded-lg p-3 focus:bg-surface-1 focus:border-brand-500 outline-none resize-y"
                        >${escapeHtml(cd.newPostContent)}</textarea>

                        ${
                          cd.newPostFiles.length
                            ? `<ul class="flex flex-wrap gap-2">
                                ${cd.newPostFiles
                                  .map(
                                    (f, idx) => `
                                  <li class="inline-flex items-center gap-2 text-xs bg-surface-2 border border-line px-2.5 py-1.5 rounded-lg">
                                    <i data-lucide="file-text" class="w-3.5 h-3.5 text-brand-600 shrink-0"></i>
                                    <span class="truncate max-w-[200px] font-medium">${escapeHtml(f.name)}</span>
                                    <span class="text-[11px] text-slate-500">${formatFileSize(f.size)}</span>
                                    <button type="button" data-remove-club-file="${idx}" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove file">
                                      <i data-lucide="x" class="w-3.5 h-3.5"></i>
                                    </button>
                                  </li>
                                `
                                  )
                                  .join('')}
                              </ul>`
                            : ''
                        }

                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <label for="club-post-files-input" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-brand-700 bg-surface-2 hover:bg-brand-50 border border-line px-3 min-h-9 rounded-lg transition-colors cursor-pointer">
                            <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                            <span>Upload PDF / Club Files</span>
                            <input id="club-post-files-input" type="file" multiple accept="${ACCEPTED_POST_FILE_ATTR}" class="sr-only" />
                          </label>
                          <button type="submit" ${cd.isPublishing ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer">
                            <i data-lucide="send" class="w-4 h-4"></i>
                            <span>${cd.isPublishing ? 'Uploading & Posting…' : 'Publish to Club'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </form>
                </div>`
              : `<div class="bg-surface-1 rounded-2xl border border-line px-5 py-3.5 flex items-center gap-2.5 text-xs text-slate-600">
                  <i data-lucide="shield-check" class="w-4 h-4 text-brand-600 shrink-0"></i>
                  <span>Only club leaders and administrators can publish or edit club posts. Members can like, reply, and download shared files.</span>
                </div>`
          }

          ${
            cd.postsLoading
              ? `<div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-xs text-slate-500">Loading club posts…</div>`
              : cd.postsError
              ? `<div class="bg-surface-1 rounded-2xl border border-red-200 p-6 text-center text-xs text-red-700">${escapeHtml(cd.postsError)}</div>`
              : cd.posts.length === 0
              ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center space-y-2">
                  <i data-lucide="newspaper" class="w-8 h-8 text-slate-400 mx-auto"></i>
                  <p class="text-sm font-semibold text-slate-900">No club posts yet</p>
                  <p class="text-xs text-slate-600">Announcements and study resources posted by club admins will appear here.</p>
                </div>`
              : `<div class="space-y-4">
                  ${cd.posts.map((p) => renderPostCard(p, { canManageClub: canManage })).join('')}
                </div>`
          }
        </div>

        <aside class="lg:col-span-4 space-y-5">
          <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3.5">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="calendar" class="w-4 h-4 text-brand-600"></i>
                <span>Upcoming Club Events</span>
              </h2>
              <button type="button" data-nav-section="calendar" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">Calendar</button>
            </div>
            ${
              clubEvents.length === 0
                ? `<p class="text-xs text-slate-500">No events scheduled for this club yet.</p>`
                : `<ul class="space-y-3">
                    ${clubEvents
                      .map(
                        (ev) => `
                      <li class="p-3.5 rounded-lg bg-surface-2 border border-line space-y-1.5">
                        <h3 class="text-xs font-bold text-slate-900">${escapeHtml(ev.title)}</h3>
                        <div class="flex items-center gap-1.5 text-[11px] text-slate-600">
                          <i data-lucide="calendar" class="w-3.5 h-3.5 text-slate-500"></i>
                          <span>${formatEventDate(ev.startTime)}</span>
                        </div>
                        ${
                          ev.location
                            ? `<div class="flex items-center gap-1.5 text-[11px] text-slate-600">
                                <i data-lucide="map-pin" class="w-3.5 h-3.5 text-slate-500"></i>
                                <span>${escapeHtml(ev.location)}</span>
                              </div>`
                            : ''
                        }
                        <div class="pt-1.5 flex items-center justify-between gap-2">
                          <span class="text-[11px] text-slate-500">${pluralize(ev.goingCount || 0, 'student')} going</span>
                          <button type="button" data-toggle-event="${ev.eventId}" aria-pressed="${Boolean(ev.isGoing)}" ${state.busyIds.has(`event-${ev.eventId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-md border text-xs px-3 min-h-8 shrink-0 cursor-pointer disabled:opacity-60 ${
                            ev.isGoing
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                          }">
                            ${ev.isGoing ? '<i data-lucide="check" class="w-3.5 h-3.5"></i>' : ''}
                            <span>Going</span>
                          </button>
                        </div>
                      </li>
                    `
                      )
                      .join('')}
                  </ul>`
            }
          </div>
        </aside>
      </div>
    `;
  }


  async function loadClubFiles(clubId) {
    state.clubDetail.filesLoading = true;
    state.clubDetail.filesError = null;
    renderShell();
    try {
      const res = await window.DataService.getClubFiles(clubId, {
        search: state.clubDetail.filesSearch || undefined,
        type: state.clubDetail.filesType || 'all',
        source: state.clubDetail.filesSource || 'all',
        limit: 100,
      });
      if (state.clubDetail.clubId !== clubId) return;
      state.clubDetail.files = res.files || [];
    } catch (err) {
      if (state.clubDetail.clubId !== clubId) return;
      state.clubDetail.filesError = err?.message || 'Unable to load club files.';
    } finally {
      if (state.clubDetail.clubId === clubId) {
        state.clubDetail.filesLoading = false;
        renderShell();
      }
    }
  }

  async function loadClubJoinRequests(clubId) {
    state.clubDetail.joinRequestsLoading = true;
    state.clubDetail.joinRequestsError = null;
    renderShell();
    try {
      const items = await window.DataService.getClubJoinRequests(clubId, 'PENDING');
      if (state.clubDetail.clubId !== clubId) return;
      state.clubDetail.joinRequests = items || [];
      if (state.clubDetail.club) {
        state.clubDetail.club = {
          ...state.clubDetail.club,
          pendingRequestsCount: state.clubDetail.joinRequests.length,
        };
      }
      state.clubs = state.clubs.map((c) =>
        c.clubId === clubId
          ? { ...c, pendingRequestsCount: state.clubDetail.joinRequests.length }
          : c
      );
    } catch (err) {
      if (state.clubDetail.clubId !== clubId) return;
      state.clubDetail.joinRequestsError =
        err?.message || 'Unable to load pending membership requests.';
    } finally {
      if (state.clubDetail.clubId === clubId) {
        state.clubDetail.joinRequestsLoading = false;
        renderShell();
      }
    }
  }


  async function loadMyClubRequests() {
    state.myClubRequestsLoading = true;
    state.myClubRequestsError = null;
    renderShell();
    try {
      state.myClubRequests = await window.DataService.getMyClubRequests();
    } catch (err) {
      state.myClubRequestsError =
        err?.message || 'Unable to load your club proposals.';
    } finally {
      state.myClubRequestsLoading = false;
      renderShell();
    }
  }

  async function loadClubFeedback(clubId) {
    state.clubDetail.feedbackLoading = true;
    state.clubDetail.feedbackError = null;
    renderShell();
    try {
      const items = await window.DataService.getClubFeedback(clubId);
      if (state.activeSection === 'club_detail' && state.clubDetail.clubId === clubId) {
        const list = items || [];
        state.clubDetail.feedback = list;
        const avg =
          list.length > 0
            ? Number(
                (
                  list.reduce((sum, f) => sum + Number(f.rating || 0), 0) /
                  list.length
                ).toFixed(1)
              )
            : null;
        const hasMine = list.some((f) => f.isMine);
        if (state.clubDetail.club) {
          state.clubDetail.club = {
            ...state.clubDetail.club,
            feedbackCount: list.length,
            averageRating: avg,
            hasSubmittedFeedback:
              hasMine || Boolean(state.clubDetail.club.hasSubmittedFeedback),
          };
        }
        state.clubs = state.clubs.map((c) =>
          c.clubId === clubId
            ? {
                ...c,
                feedbackCount: list.length,
                averageRating: avg,
                hasSubmittedFeedback: hasMine || Boolean(c.hasSubmittedFeedback),
              }
            : c
        );
      }
    } catch (err) {
      if (state.activeSection === 'club_detail' && state.clubDetail.clubId === clubId) {
        state.clubDetail.feedbackError =
          err?.message || 'Unable to load club feedback.';
      }
    } finally {
      if (state.activeSection === 'club_detail' && state.clubDetail.clubId === clubId) {
        state.clubDetail.feedbackLoading = false;
        renderShell();
      }
    }
  }

  async function openClubDetail(clubId, subtab = 'posts', { replaceHistory = false } = {}) {
    closeChatStream();
    leaveAdminSectionIfNeeded('club_detail');
    const existingClub = state.clubs.find((c) => c.clubId === clubId) || null;
    const validSub =
      subtab === 'files' ||
      subtab === 'members' ||
      subtab === 'requests' ||
      subtab === 'feedback'
        ? subtab
        : 'posts';
    state.activeSection = 'club_detail';
    state.clubDetail = {
      clubId,
      club: existingClub,
      subtab: validSub,
      posts: [],
      postsLoading: true,
      postsError: null,
      files: [],
      filesLoading: true,
      filesError: null,
      filesSearch: '',
      filesType: 'all',
      filesSource: 'all',
      members: [],
      membersLoading: true,
      joinRequests: [],
      joinRequestsLoading: Boolean(existingClub?.canManage || state.user?.role === 'ADMIN'),
      joinRequestsError: null,
      events: [],
      newPostContent: '',
      newPostType: 'CLUB_EVENT',
      newPostFiles: [],
      isPublishing: false,
      feedback: null,
      feedbackLoading: validSub === 'feedback',
      feedbackError: null,
      feedbackRating: 5,
      feedbackComment: '',
      feedbackAnonymous: false,
      feedbackSubmitting: false,
    };

    const nextUrl =
      validSub === 'posts'
        ? `/clubs/${encodeURIComponent(clubId)}`
        : `/clubs/${encodeURIComponent(clubId)}?subtab=${encodeURIComponent(validSub)}`;
    updateBrowserUrl(nextUrl, replaceHistory);
    renderShell();
    window.scrollTo({ top: 0 });

    try {
      const [club, postsRes, filesRes, membersRes, clubEvents] = await Promise.all([
        window.DataService.getClub(clubId),
        window.DataService.getPosts({
          feedType: 'club',
          targetId: clubId,
          limit: 50,
        }),
        window.DataService.getClubFiles(clubId, { limit: 100 }),
        window.DataService.getClubMembers(clubId, { limit: 100 }),
        window.DataService.getEvents({ clubId }),
      ]);
      if (state.activeSection !== 'club_detail' || state.clubDetail.clubId !== clubId) {
        return;
      }
      const canManage = Boolean(club?.canManage || state.user?.role === 'ADMIN');
      state.clubDetail.club = club;
      if (state.clubDetail.subtab === 'requests' && !canManage) {
        state.clubDetail.subtab = 'posts';
      }
      state.clubDetail.posts = postsRes.posts || [];
      state.clubDetail.files = filesRes.files || [];
      state.clubDetail.members = membersRes.members || [];
      state.clubDetail.events = clubEvents || [];
      state.clubDetail.postsLoading = false;
      state.clubDetail.filesLoading = false;
      state.clubDetail.membersLoading = false;
      state.clubs = state.clubs.map((c) =>
        c.clubId === clubId ? { ...c, ...club } : c
      );

      if (canManage) {
        try {
          const pendingRequests = await window.DataService.getClubJoinRequests(
            clubId,
            'PENDING'
          );
          if (state.activeSection === 'club_detail' && state.clubDetail.clubId === clubId) {
            state.clubDetail.joinRequests = pendingRequests || [];
            state.clubDetail.joinRequestsLoading = false;
          }
        } catch (reqErr) {
          if (state.activeSection === 'club_detail' && state.clubDetail.clubId === clubId) {
            state.clubDetail.joinRequestsLoading = false;
            state.clubDetail.joinRequestsError =
              reqErr?.message || 'Unable to load pending membership requests.';
          }
        }
      } else {
        state.clubDetail.joinRequestsLoading = false;
      }

      if (state.clubDetail.subtab === 'feedback') {
        try {
          const fbItems = await window.DataService.getClubFeedback(clubId);
          if (state.activeSection === 'club_detail' && state.clubDetail.clubId === clubId) {
            state.clubDetail.feedback = fbItems || [];
          }
        } catch (fbErr) {
          if (state.activeSection === 'club_detail' && state.clubDetail.clubId === clubId) {
            state.clubDetail.feedbackError =
              fbErr?.message || 'Unable to load club feedback.';
          }
        } finally {
          if (state.activeSection === 'club_detail' && state.clubDetail.clubId === clubId) {
            state.clubDetail.feedbackLoading = false;
          }
        }
      } else {
        state.clubDetail.feedbackLoading = false;
      }
    } catch (err) {
      if (state.activeSection !== 'club_detail' || state.clubDetail.clubId !== clubId) {
        return;
      }
      state.clubDetail.postsLoading = false;
      state.clubDetail.filesLoading = false;
      state.clubDetail.membersLoading = false;
      state.clubDetail.joinRequestsLoading = false;
      state.clubDetail.postsError = err?.message || 'Unable to load student club.';
      state.clubDetail.filesError = err?.message || 'Unable to load club files.';
    }
    renderShell();
  }


  Object.assign(D, {
    renderClubsSection,
    renderClubDetailSection,
    loadClubFiles,
    loadClubJoinRequests,
    loadMyClubRequests,
    loadClubFeedback,
    openClubDetail,
  });
})();
