(function () {
  const { getInitials, pluralize, formatShortDate, formatEventDate, escapeHtml } = window.Validators;

  const MAX_ID_FILE_BYTES = 5 * 1024 * 1024;
  const ACCEPTED_ID_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

  const initialParams = new URLSearchParams(window.location.search);

  const state = {
    user: window.AuthService.getCurrentUser(),
    activeSection: initialParams.get('tab') || 'feed',
    feedFilter: 'ALL',
    searchQuery: '',
    isBootstrapping: true,
    loadError: null,
    feedLoading: false,
    newPostContent: '',
    newPostType: 'ACADEMIC',
    postAttachmentFile: null,
    isPublishingPost: false,
    posts: [],
    bookmarks: [],
    bookmarksLoading: false,
    bookmarksError: null,
    classGroups: [],
    clubs: [],
    events: [],
    reportedPostIds: new Set(),
    expandedComments: {}, // { [postId]: { loading, items, draft, submitting, error } }
    chat: {
      roomType: initialParams.get('roomType') || null,
      roomId: initialParams.get('roomId') || null,
      room: null,
      messages: [],
      loading: false,
      error: null,
      errorCode: null,
      draft: '',
      sending: false,
      status: 'disconnected',
    },
    showEventForm: false,
    isSubmittingEvent: false,
    eventFormError: null,
    eventDraft: null,
    deleteOwnPostModal: null, // { postId, preview, submitting }
    adminDeleteModal: null, // { postId, preview, reasonCategory, reasonText, error, submitting }
    verificationStatus: null,
    idFile: null,
    idFileError: null,
    isSubmittingVerification: false,
    showClubProposalForm: false,
    isSubmittingClubProposal: false,
    clubProposalError: null,
    adminReports: [],
    adminVerifications: [],
    confirmingDeleteReportId: null,
    busyIds: new Set(),
  };

  let toastTimer = null;
  let searchTimer = null;
  let chatSubscription = null;

  function getCurrentUserId() {
    return state.user?.userId || state.user?.id || null;
  }

  function isOwnPost(post) {
    const uid = getCurrentUserId();
    const authorId = post?.author?.userId || post?.authorId || null;
    return Boolean(uid && authorId && uid === authorId);
  }

  function isPostBookmarked(post) {
    return Boolean(post?.isBookmarked || post?.stats?.hasBookmarked);
  }

  function getEventOwnerLabel(ev) {
    return ev?.club?.name || ev?.clubName || ev?.classGroupTitle || 'Campus Event';
  }

  function formatTimeShort(iso) {
    return new Date(iso).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function getTodayDateValue() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function closeChatStream() {
    if (chatSubscription) {
      chatSubscription.close();
      chatSubscription = null;
    }
    state.chat.status = 'disconnected';
  }

  function updateScrollFade(el) {
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 2) {
      el.removeAttribute('data-fade-start');
      el.removeAttribute('data-fade-end');
      return;
    }
    if (el.scrollLeft > 2) el.setAttribute('data-fade-start', '');
    else el.removeAttribute('data-fade-start');

    if (el.scrollLeft < maxScroll - 2) el.setAttribute('data-fade-end', '');
    else el.removeAttribute('data-fade-end');
  }

  function bindHorizontalScrollers() {
    document.querySelectorAll('.scroll-fade-x').forEach((el) => {
      updateScrollFade(el);
      if (!el.dataset.scrollBound) {
        el.dataset.scrollBound = 'true';
        el.addEventListener('scroll', () => updateScrollFade(el), { passive: true });
      }
    });
  }

  window.addEventListener(
    'resize',
    () => {
      document.querySelectorAll('.scroll-fade-x').forEach(updateScrollFade);
    },
    { passive: true }
  );

  function showToast(msg, isError = false) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    if (toastTimer) clearTimeout(toastTimer);

    const iconName = isError ? 'alert-circle' : 'check-circle-2';
    const iconColor = isError ? 'text-red-400' : 'text-emerald-400';

    container.innerHTML = `
      <div class="pointer-events-auto max-w-sm bg-toast text-toast-fg ps-4 pe-2 py-2 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 border border-line">
        <i data-lucide="${iconName}" class="w-4 h-4 ${iconColor} shrink-0"></i>
        <span class="flex-1">${escapeHtml(msg)}</span>
        <button type="button" id="dismiss-toast" aria-label="Dismiss notification" class="p-2 rounded text-toast-muted hover:text-toast-fg hover:bg-toast-hover transition-colors cursor-pointer">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    document.getElementById('dismiss-toast')?.addEventListener('click', () => {
      container.innerHTML = '';
    });
    toastTimer = setTimeout(() => {
      container.innerHTML = '';
    }, 4500);
  }

  function setApiBadge(health, offline = false) {
    const badge = document.getElementById('api-status-badge');
    if (!badge) return;
    if (offline) {
      badge.textContent = 'API Offline';
      badge.className =
        'text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-red-50 text-red-700 border-red-200';
      return;
    }
    const modeLabel = health?.authMode === 'supabase' ? 'Supabase' : 'Local API';
    const rlsLabel = health?.rlsEnforced ? ' • RLS' : '';
    badge.textContent = `Live ${modeLabel}${rlsLabel}`;
    badge.className =
      'text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200';
  }

  function getNavItems() {
    const items = [
      { id: 'feed', label: 'Campus Feed', icon: 'home' },
      { id: 'bookmarks', label: 'Bookmarks', icon: 'bookmark' },
      { id: 'courses', label: 'Course Groups', icon: 'book-open' },
      { id: 'clubs', label: 'Student Clubs', icon: 'users' },
      { id: 'calendar', label: 'Events Calendar', icon: 'calendar' },
      { id: 'profile', label: 'My Profile & ID', icon: 'user' },
    ];
    if (state.user?.role === 'ADMIN') {
      items.push({ id: 'admin', label: 'Moderation Panel', icon: 'shield-alert' });
    }
    return items;
  }

  function renderShell() {
    const { user } = state;
    if (!user) return;

    if (state.activeSection === 'admin' && user.role !== 'ADMIN') {
      state.activeSection = 'feed';
    }

    const navUser = document.getElementById('navbar-user');
    if (navUser) {
      const fullName = user.profile?.fullName || user.universityEmail;
      const deptName =
        user.profile?.departmentName ||
        user.profile?.department?.name ||
        user.universityEmail;
      navUser.innerHTML = `
        <div class="text-end hidden sm:block">
          <div class="flex items-center justify-end gap-1 font-semibold">
            <span class="text-sm text-slate-900">${escapeHtml(fullName)}</span>
            ${
              user.isVerified
                ? '<i data-lucide="check-circle-2" class="w-4 h-4 text-brand-600 shrink-0" title="Verified Student"></i>'
                : '<i data-lucide="alert-triangle" class="w-4 h-4 text-amber-500 shrink-0" title="Verification Pending"></i>'
            }
          </div>
          <div class="flex items-center justify-end gap-1.5 text-xs text-slate-500">
            <span>${escapeHtml(deptName)}</span>
            <span class="px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded font-medium text-[10px]">${escapeHtml(user.role)}</span>
          </div>
        </div>
        <div class="w-9 h-9 rounded-full bg-brand-100 text-brand-700 font-bold flex items-center justify-center text-sm border border-line">
          ${getInitials(fullName)}
        </div>
        <button type="button" id="logout-btn" title="Sign out" aria-label="Sign out" class="p-2 font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer">
          <i data-lucide="log-out" class="w-4 h-4"></i>
        </button>
      `;
    }

    const banner = document.getElementById('unverified-banner');
    if (banner) banner.classList.toggle('hidden', !!user.isVerified);
    const trustStatus = document.getElementById('trust-card-status');
    if (trustStatus) {
      trustStatus.textContent = `Status: ${user.isVerified ? 'Verified ID' : 'Pending ID Proof'}`;
    }

    const navItems = getNavItems();
    const desktopNav = document.getElementById('desktop-nav');
    if (desktopNav) {
      desktopNav.innerHTML = navItems
        .map((item) => {
          const isActive = state.activeSection === item.id;
          return `
            <button
              type="button"
              data-nav-section="${item.id}"
              class="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition text-start cursor-pointer ${
                isActive
                  ? 'bg-brand-50 text-brand-700 font-semibold'
                  : 'text-slate-600 hover:bg-surface-2 hover:text-slate-900 font-medium'
              }"
            >
              <i data-lucide="${item.icon}" class="w-5 h-5 ${isActive ? 'text-brand-600' : 'text-slate-400'}"></i>
              <span>${item.label}</span>
            </button>
          `;
        })
        .join('');
    }

    const mobileNav = document.getElementById('mobile-nav');
    if (mobileNav) {
      mobileNav.innerHTML = navItems
        .map((item) => {
          const isActive =
            state.activeSection === item.id ||
            (state.activeSection === 'chat' &&
              ((state.chat.roomType === 'course' && item.id === 'courses') ||
                (state.chat.roomType === 'club' && item.id === 'clubs')));
          return `
            <button
              type="button"
              data-nav-section="${item.id}"
              class="flex flex-col items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer shrink-0 ${
                isActive ? 'text-brand-700 font-semibold' : 'text-slate-500 font-medium'
              }"
            >
              <i data-lucide="${item.icon}" class="w-5 h-5"></i>
              <span>${item.label.split(' ')[0]}</span>
            </button>
          `;
        })
        .join('');
    }

    renderMainSection();
    renderModal();
    if (window.lucide) window.lucide.createIcons();
    requestAnimationFrame(bindHorizontalScrollers);
  }

  function renderMainSection() {
    const main = document.getElementById('main-content');
    if (!main) return;

    if (state.isBootstrapping) {
      main.innerHTML = `
        <div class="space-y-4">
          <div class="bg-surface-1 rounded-2xl border border-line p-6 animate-pulse space-y-3">
            <div class="h-4 w-48 bg-slate-200 rounded"></div>
            <div class="h-20 bg-slate-100 rounded-lg"></div>
          </div>
          <div class="bg-surface-1 rounded-2xl border border-line p-6 animate-pulse space-y-3">
            <div class="h-4 w-36 bg-slate-200 rounded"></div>
            <div class="h-4 w-full bg-slate-100 rounded"></div>
            <div class="h-4 w-3/4 bg-slate-100 rounded"></div>
          </div>
        </div>
      `;
      return;
    }

    if (state.loadError) {
      main.innerHTML = `
        <div class="bg-surface-1 rounded-2xl border border-red-200 p-8 text-center space-y-3">
          <i data-lucide="alert-circle" class="w-8 h-8 text-red-600 mx-auto"></i>
          <h2 class="text-base font-bold text-slate-900">Unable to load campus data</h2>
          <p class="text-sm text-slate-600">${escapeHtml(state.loadError)}</p>
          <button type="button" id="retry-bootstrap-btn" class="bg-brand-700 hover:bg-brand-800 text-inverse text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer">
            Retry Connection
          </button>
        </div>
      `;
      return;
    }

    if (state.activeSection === 'feed') main.innerHTML = renderFeedSection();
    else if (state.activeSection === 'bookmarks') main.innerHTML = renderBookmarksSection();
    else if (state.activeSection === 'courses') main.innerHTML = renderCoursesSection();
    else if (state.activeSection === 'clubs') main.innerHTML = renderClubsSection();
    else if (state.activeSection === 'chat') main.innerHTML = renderChatSection();
    else if (state.activeSection === 'calendar') main.innerHTML = renderCalendarSection();
    else if (state.activeSection === 'profile') main.innerHTML = renderProfileSection();
    else if (state.activeSection === 'admin') main.innerHTML = renderAdminSection();
  }

  function renderModal() {
    const container = document.getElementById('modal-container');
    if (!container) return;

    if (state.deleteOwnPostModal) {
      const m = state.deleteOwnPostModal;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" data-modal-backdrop>
          <div role="dialog" aria-modal="true" aria-labelledby="delete-own-modal-title" class="w-full max-w-md bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <i data-lucide="trash-2" class="w-5 h-5"></i>
              </div>
              <div class="min-w-0 flex-1">
                <h2 id="delete-own-modal-title" class="text-base font-bold text-slate-900">Delete your post?</h2>
                <p class="text-xs text-slate-600 mt-1">This will permanently remove your post from the campus feed and any bookmarks.</p>
              </div>
            </div>
            ${
              m.preview
                ? `<p class="text-xs text-slate-700 bg-surface-2 border border-line rounded-lg p-3 line-clamp-3">“${escapeHtml(m.preview)}”</p>`
                : ''
            }
            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                Cancel
              </button>
              <button type="button" id="confirm-delete-own-post-btn" ${m.submitting ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                <span>${m.submitting ? 'Deleting…' : 'Delete Post'}</span>
              </button>
            </div>
          </div>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    if (state.adminDeleteModal) {
      const m = state.adminDeleteModal;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" data-modal-backdrop>
          <form id="admin-report-delete-form" role="dialog" aria-modal="true" aria-labelledby="admin-delete-modal-title" class="w-full max-w-md bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <i data-lucide="shield-alert" class="w-5 h-5"></i>
              </div>
              <div class="min-w-0 flex-1">
                <h2 id="admin-delete-modal-title" class="text-base font-bold text-slate-900">Report &amp; Delete Post</h2>
                <p class="text-xs text-slate-600 mt-1">Policy requires logging a moderation report before an admin can delete another user's post.</p>
              </div>
            </div>
            ${
              m.preview
                ? `<p class="text-xs text-slate-700 bg-surface-2 border border-line rounded-lg p-3 line-clamp-3">“${escapeHtml(m.preview)}”</p>`
                : ''
            }
            ${
              m.error
                ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
                : ''
            }
            <div>
              <label for="admin-report-category" class="block text-xs font-semibold text-slate-700 mb-1">Report Category</label>
              <select id="admin-report-category" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">
                <option value="POLICY_VIOLATION" ${m.reasonCategory === 'POLICY_VIOLATION' ? 'selected' : ''}>Campus Policy Violation</option>
                <option value="SPAM" ${m.reasonCategory === 'SPAM' ? 'selected' : ''}>Spam / Commercial Advertising</option>
                <option value="HARASSMENT" ${m.reasonCategory === 'HARASSMENT' ? 'selected' : ''}>Harassment / Abusive Content</option>
                <option value="MISINFORMATION" ${m.reasonCategory === 'MISINFORMATION' ? 'selected' : ''}>Misinformation / Academic Integrity</option>
                <option value="OTHER" ${m.reasonCategory === 'OTHER' ? 'selected' : ''}>Other</option>
              </select>
            </div>
            <div>
              <label for="admin-report-reason" class="block text-xs font-semibold text-slate-700 mb-1">Report Reason (required)</label>
              <textarea id="admin-report-reason" rows="3" required minlength="2" placeholder="Explain why this post is being reported and removed…" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">${escapeHtml(m.reasonText || '')}</textarea>
            </div>
            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                Cancel
              </button>
              <button type="submit" ${m.submitting ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                <i data-lucide="flag" class="w-3.5 h-3.5"></i>
                <span>${m.submitting ? 'Submitting…' : 'Submit Report & Delete'}</span>
              </button>
            </div>
          </form>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    container.innerHTML = '';
  }

  function renderCommentsBlock(postId) {
    const entry = state.expandedComments[postId];
    if (!entry) return '';

    return `
      <div class="pt-3 border-t border-line space-y-3">
        ${
          entry.loading
            ? `<p class="text-xs text-slate-500">Loading replies…</p>`
            : entry.error
            ? `<p class="text-xs text-red-700">${escapeHtml(entry.error)}</p>`
            : entry.items.length === 0
            ? `<p class="text-xs text-slate-500">No replies yet. Be the first to reply!</p>`
            : `<ul class="space-y-2">
                ${entry.items
                  .map(
                    (c) => `
                  <li class="p-2.5 rounded-lg bg-surface-2 border border-line text-xs space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-semibold text-slate-900">${escapeHtml(c.author?.fullName || 'Student')}</span>
                      <span class="text-[11px] text-slate-500">${formatShortDate(c.createdAt)}</span>
                    </div>
                    <p class="text-slate-700 whitespace-pre-line">${escapeHtml(c.content)}</p>
                  </li>
                `
                  )
                  .join('')}
              </ul>`
        }
        <form data-comment-form="${postId}" class="flex items-center gap-2">
          <input
            type="text"
            data-comment-input="${postId}"
            value="${escapeHtml(entry.draft || '')}"
            placeholder="Write a helpful reply…"
            class="flex-1 text-xs bg-surface-2 border border-line rounded-lg px-3 py-2 focus:bg-surface-1 focus:border-brand-500 outline-none"
          />
          <button
            type="submit"
            ${entry.submitting ? 'disabled' : ''}
            class="bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-xs font-semibold px-3 min-h-9 rounded-lg cursor-pointer"
          >
            ${entry.submitting ? 'Sending…' : 'Reply'}
          </button>
        </form>
      </div>
    `;
  }

  const POST_TYPE_META = {
    ACADEMIC: { label: 'Course Q&A', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
    CLUB_EVENT: { label: 'Club Activity', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
    GENERAL: { label: 'Campus Update', cls: 'bg-slate-100 text-slate-700 border-line' },
  };

  function renderPostCard(post) {
    const meta = POST_TYPE_META[post.postType] || POST_TYPE_META.GENERAL;
    const isReported = state.reportedPostIds.has(post.postId);
    const authorName = post.author?.fullName || 'Almaarefa Student';
    const ownPost = isOwnPost(post);
    const isAdmin = state.user?.role === 'ADMIN';
    const bookmarked = isPostBookmarked(post);

    return `
      <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3.5">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-full bg-surface-2 text-slate-700 font-bold flex items-center justify-center text-sm border border-line shrink-0">
              ${getInitials(authorName)}
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-x-1.5">
                <h2 class="text-sm font-bold text-slate-900">${escapeHtml(authorName)}</h2>
                ${post.author?.isVerified ? '<i data-lucide="check-circle-2" class="w-4 h-4 text-brand-600 icon-bold"></i>' : ''}
                <span class="text-xs text-slate-500">@${escapeHtml(post.author?.username || 'student')}</span>
              </div>
              <p class="text-xs text-slate-500">
                ${escapeHtml(post.author?.departmentName || 'Almaarefa University')} · ${formatShortDate(post.createdAt)}
              </p>
            </div>
          </div>
          <span class="text-[11px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${meta.cls}">
            ${meta.label}
          </span>
        </div>

        <p class="text-sm text-slate-800 leading-relaxed whitespace-pre-line break-words">${escapeHtml(post.content)}</p>

        ${
          post.attachments?.length
            ? `<ul class="space-y-2 pt-1">
                ${post.attachments
                  .map(
                    (att) => `
                  <li class="flex items-center justify-between gap-3 p-3 rounded-lg bg-surface-2 border border-line">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <i data-lucide="file-text" class="w-5 h-5 text-brand-600 icon-semibold shrink-0"></i>
                      <div class="min-w-0">
                        <div class="text-xs font-semibold text-slate-900 truncate">${escapeHtml(att.name)}</div>
                        ${att.sizeBytes ? `<div class="text-[11px] text-slate-500">${(att.sizeBytes / 1024).toFixed(0)} KB</div>` : ''}
                      </div>
                    </div>
                    <a href="${escapeHtml(att.url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50 px-3 min-h-9 rounded-md transition-colors cursor-pointer">
                      <i data-lucide="download" class="w-4 h-4"></i>
                      <span>Open</span>
                    </a>
                  </li>
                `
                  )
                  .join('')}
              </ul>`
            : ''
        }

        <div class="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div class="flex items-center gap-1.5">
            <button type="button" data-like-post="${post.postId}" ${state.busyIds.has(`like-${post.postId}`) ? 'disabled' : ''} class="inline-flex items-center gap-1.5 px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
              post.stats?.hasLiked
                ? 'text-rose-600 font-semibold hover:bg-rose-50'
                : 'font-medium hover:text-slate-900 hover:bg-surface-2'
            }">
              <i data-lucide="heart" class="w-4 h-4 ${post.stats?.hasLiked ? 'fill-current' : ''}"></i>
              <span>${pluralize(post.stats?.likesCount || 0, 'Like')}</span>
            </button>
            <button type="button" data-toggle-comments="${post.postId}" class="inline-flex items-center gap-1.5 font-medium px-2.5 min-h-9 rounded-lg hover:text-slate-900 hover:bg-surface-2 transition-colors cursor-pointer">
              <i data-lucide="message-square" class="w-4 h-4"></i>
              <span>${pluralize(post.stats?.commentsCount || 0, 'Reply', 'Replies')}</span>
            </button>
            <button type="button" data-toggle-bookmark="${post.postId}" aria-label="${bookmarked ? 'Remove bookmark' : 'Bookmark post'}" title="${bookmarked ? 'Saved' : 'Save post'}" ${state.busyIds.has(`bookmark-${post.postId}`) ? 'disabled' : ''} class="inline-flex items-center gap-1.5 px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
              bookmarked
                ? 'text-brand-700 font-semibold hover:bg-brand-50'
                : 'font-medium hover:text-slate-900 hover:bg-surface-2'
            }">
              <i data-lucide="bookmark" class="w-4 h-4 ${bookmarked ? 'fill-current' : ''}"></i>
              <span>${bookmarked ? 'Saved' : 'Save'}</span>
            </button>
          </div>
          <div class="flex items-center gap-1.5">
            ${
              ownPost
                ? `<button type="button" data-ask-delete-own-post="${post.postId}" class="inline-flex items-center gap-1.5 font-medium px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer text-slate-500 hover:text-red-700 hover:bg-red-50">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    <span>Delete</span>
                  </button>`
                : isAdmin
                ? `<button type="button" data-ask-admin-delete-post="${post.postId}" class="inline-flex items-center gap-1.5 font-medium px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer text-slate-500 hover:text-red-700 hover:bg-red-50">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    <span>Delete</span>
                  </button>`
                : `<button type="button" data-report-post="${post.postId}" ${isReported || state.busyIds.has(`report-${post.postId}`) ? 'disabled' : ''} class="inline-flex items-center gap-1.5 font-medium px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer disabled:opacity-60 text-slate-500 hover:text-red-700 hover:bg-red-50">
                    <i data-lucide="flag" class="w-3.5 h-3.5"></i>
                    <span>${isReported ? 'Reported' : 'Report'}</span>
                  </button>`
            }
          </div>
        </div>

        ${renderCommentsBlock(post.postId)}
      </div>
    `;
  }

  function renderBookmarksSection() {
    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 flex items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-bold text-slate-900">Saved Bookmarks</h1>
            <p class="text-sm text-slate-600 mt-1">Posts you have bookmarked for quick access, newest first.</p>
          </div>
          <span class="text-xs font-semibold text-brand-700 bg-brand-50 border border-line px-3 py-1 rounded-full shrink-0">
            ${pluralize(state.bookmarks.length, 'saved post')}
          </span>
        </div>

        ${
          state.bookmarksLoading
            ? `<div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-xs text-slate-500">Loading your bookmarks…</div>`
            : state.bookmarksError
            ? `<div class="bg-surface-1 rounded-2xl border border-red-200 p-8 text-center space-y-3">
                <i data-lucide="alert-circle" class="w-7 h-7 text-red-600 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">Unable to load bookmarks</p>
                <p class="text-xs text-slate-600">${escapeHtml(state.bookmarksError)}</p>
                <button type="button" id="retry-bookmarks-btn" class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">Retry</button>
              </div>`
            : state.bookmarks.length === 0
            ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center space-y-2.5">
                <i data-lucide="bookmark" class="w-8 h-8 text-slate-400 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">No saved posts yet</p>
                <p class="text-xs text-slate-600">Tap the Save icon on any post in the Campus Feed to bookmark it here.</p>
                <button type="button" data-nav-section="feed" class="mt-2 inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">
                  Browse Campus Feed
                </button>
              </div>`
            : `<div class="space-y-4">
                ${state.bookmarks.map((post) => renderPostCard(post)).join('')}
              </div>`
        }
      </div>
    `;
  }

  function renderFeedSection() {
    const { user } = state;
    const fullName = user.profile?.fullName || user.universityEmail;
    const firstName = fullName.split(' ')[0];

    const tabs = [
      { id: 'ALL', label: 'All Activity' },
      { id: 'ACADEMIC', label: 'Course Discussions' },
      { id: 'CLUB_EVENT', label: 'Club Announcements' },
      { id: 'GENERAL', label: 'Campus Updates' },
    ];

    return `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-8 space-y-5">
          <!-- Post Composer -->
          <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-4 sm:p-5">
            ${
              user.isVerified
                ? `
              <form id="post-composer-form">
                <div class="flex items-start gap-3">
                  <div class="w-10 h-10 rounded-full bg-brand-100 text-brand-700 font-bold flex items-center justify-center text-sm border border-line shrink-0">
                    ${getInitials(fullName)}
                  </div>
                  <div class="flex-1 min-w-0">
                    <label for="post-composer-input" class="sr-only">Write a post</label>
                    <textarea
                      id="post-composer-input"
                      rows="3"
                      maxlength="2000"
                      placeholder="Ask a course question or share an update, ${escapeHtml(firstName)}…"
                      class="w-full text-sm bg-surface-2 border border-line rounded-lg p-3 focus:bg-surface-1 focus:border-brand-500 focus:outline-none resize-y transition-colors"
                    >${escapeHtml(state.newPostContent)}</textarea>
                    ${
                      state.postAttachmentFile
                        ? `<div class="mt-2 inline-flex items-center gap-2 text-xs bg-surface-2 border border-line px-2.5 py-1 rounded-lg">
                            <i data-lucide="file-text" class="w-3.5 h-3.5 text-brand-600"></i>
                            <span class="truncate max-w-xs">${escapeHtml(state.postAttachmentFile.name)}</span>
                            <button type="button" id="clear-post-attachment" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove attachment">
                              <i data-lucide="x" class="w-3.5 h-3.5"></i>
                            </button>
                          </div>`
                        : ''
                    }
                    <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div class="flex flex-wrap items-center gap-2">
                        <label for="post-type-select" class="sr-only">Post category</label>
                        <select id="post-type-select" class="text-xs bg-surface-2 border border-line rounded-lg px-2.5 min-h-9 font-medium text-slate-700 cursor-pointer">
                          <option value="ACADEMIC" ${state.newPostType === 'ACADEMIC' ? 'selected' : ''}>Academic / Course Q&amp;A</option>
                          <option value="GENERAL" ${state.newPostType === 'GENERAL' ? 'selected' : ''}>General Campus Discussion</option>
                        </select>
                        <label for="post-attachment-input" class="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-brand-700 px-2.5 min-h-9 rounded-lg hover:bg-surface-2 transition-colors cursor-pointer">
                          <i data-lucide="paperclip" class="w-3.5 h-3.5"></i>
                          <span>Attach file</span>
                          <input id="post-attachment-input" type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.ppt,.pptx,.txt" class="sr-only" />
                        </label>
                      </div>
                      <button type="submit" ${state.isPublishingPost ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 disabled:cursor-not-allowed text-inverse text-sm font-semibold px-4 min-h-10 rounded-lg transition-colors shadow-sm cursor-pointer">
                        <i data-lucide="send" class="w-4 h-4"></i>
                        <span>${state.isPublishingPost ? 'Publishing…' : 'Publish'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </form>
            `
                : `
              <div class="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                <i data-lucide="shield-check" class="w-8 h-8 text-amber-600 icon-semibold shrink-0"></i>
                <div class="flex-1">
                  <p class="text-sm font-semibold text-slate-900">Verify your Student ID to start posting</p>
                  <p class="text-xs text-slate-600 mt-0.5">You can read every feed now. Posting unlocks once Student Affairs confirms your ID.</p>
                </div>
                <button type="button" data-nav-section="profile" class="bg-brand-700 hover:bg-brand-800 text-inverse text-sm font-semibold px-4 min-h-11 rounded-lg transition-colors shrink-0 cursor-pointer">
                  Verify Student ID
                </button>
              </div>
            `
            }
          </div>

          <!-- Feed Filter Tabs -->
          <div class="scroll-fade-x flex items-center gap-1 overflow-x-auto bg-surface-1 rounded-xl p-1.5 border border-line shadow-sm">
            ${tabs
              .map(
                (t) => `
              <button
                type="button"
                data-feed-filter="${t.id}"
                class="flex-1 whitespace-nowrap min-h-9 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  state.feedFilter === t.id
                    ? 'bg-brand-700 text-inverse shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
                }"
              >
                ${t.label}
              </button>
            `
              )
              .join('')}
          </div>

          <!-- Posts List -->
          <div class="space-y-4">
            ${
              state.feedLoading
                ? `<div class="bg-surface-1 rounded-2xl border border-line p-6 text-center text-xs text-slate-500">Refreshing campus feed…</div>`
                : state.posts.length === 0
                ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center space-y-2">
                    <i data-lucide="inbox" class="w-8 h-8 text-slate-400 mx-auto"></i>
                    <p class="text-sm font-semibold text-slate-900">No posts match this view</p>
                    <p class="text-xs text-slate-600">Try clearing the filter or search, or start a new discussion above.</p>
                  </div>`
                : state.posts.map((post) => renderPostCard(post)).join('')
            }
          </div>
        </div>

        <!-- Right Widgets -->
        <aside class="lg:col-span-4 space-y-6">
          <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
            <div class="flex items-center justify-between mb-3.5">
              <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="book-open" class="w-4 h-4 text-brand-600"></i>
                <span>Official Course Groups</span>
              </h2>
              <button type="button" data-nav-section="courses" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">View all</button>
            </div>
            ${
              state.classGroups.length === 0
                ? `<p class="text-xs text-slate-500">No course groups available yet.</p>`
                : `<ul class="space-y-3">
                    ${state.classGroups
                      .slice(0, 4)
                      .map(
                        (g) => `
                      <li class="p-3 rounded-lg bg-surface-2 border border-line flex items-center justify-between gap-2">
                        <div class="min-w-0">
                          <span class="text-[11px] font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded">${escapeHtml(g.courseCode || '')}</span>
                          <h3 class="text-xs font-semibold text-slate-900 mt-1 truncate">${escapeHtml(g.courseName || g.title)}</h3>
                          <p class="text-[11px] text-slate-500">${escapeHtml(g.semester || '')} · ${pluralize(g.membersCount || 0, 'student')}</p>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                          ${
                            g.isMember
                              ? `<button type="button" data-open-chat="course" data-room-id="${g.groupId}" title="Open course chat" class="inline-flex items-center justify-center gap-1 font-semibold rounded-md border border-line bg-surface-1 hover:bg-brand-50 text-brand-700 text-xs px-2.5 min-h-9 cursor-pointer">
                                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                                  <span>Chat</span>
                                </button>`
                              : ''
                          }
                          <button type="button" data-toggle-group="${g.groupId}" ${state.busyIds.has(`group-${g.groupId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-md border text-xs px-3 min-h-9 shrink-0 cursor-pointer disabled:opacity-60 ${
                            g.isMember
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                          }">
                            ${g.isMember ? 'Joined' : 'Join'}
                          </button>
                        </div>
                      </li>
                    `
                      )
                      .join('')}
                  </ul>`
            }
          </div>

          <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
            <div class="flex items-center justify-between mb-3.5">
              <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="calendar" class="w-4 h-4 text-brand-600"></i>
                <span>Upcoming Campus Events</span>
              </h2>
              <button type="button" data-nav-section="calendar" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">View calendar</button>
            </div>
            ${
              state.events.length === 0
                ? `<p class="text-xs text-slate-500">No upcoming events scheduled.</p>`
                : `<ul class="space-y-3">
                    ${state.events
                      .slice(0, 3)
                      .map(
                        (ev) => `
                      <li class="p-3.5 rounded-lg bg-surface-2 border border-line space-y-1.5">
                        <div class="text-[11px] font-semibold text-brand-700">${escapeHtml(getEventOwnerLabel(ev))}</div>
                        <h3 class="text-xs font-bold text-slate-900">${escapeHtml(ev.title)}</h3>
                        <div class="flex items-center gap-1.5 text-[11px] text-slate-600">
                          <i data-lucide="calendar" class="w-3.5 h-3.5 text-slate-500"></i>
                          <span>${formatEventDate(ev.startTime)}</span>
                        </div>
                        <div class="flex items-center gap-1.5 text-[11px] text-slate-600">
                          <i data-lucide="map-pin" class="w-3.5 h-3.5 text-slate-500"></i>
                          <span>${escapeHtml(ev.location)}</span>
                        </div>
                        <div class="pt-1.5 flex items-center justify-between gap-2">
                          <span class="text-[11px] text-slate-500">${pluralize(ev.rsvpCount || 0, 'student')} going</span>
                          <button type="button" data-toggle-event="${ev.eventId}" ${state.busyIds.has(`event-${ev.eventId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-md border text-xs px-3 min-h-9 shrink-0 cursor-pointer disabled:opacity-60 ${
                            ev.hasRsvp
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                          }">
                            ${ev.hasRsvp ? 'Going' : 'RSVP'}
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

  function renderCoursesSection() {
    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6">
          <h1 class="text-xl font-bold text-slate-900">Official Course Communities</h1>
          <p class="text-sm text-slate-600 mt-1">Class groups linked to the Almaarefa University academic catalog.</p>
        </div>
        ${
          state.classGroups.length === 0
            ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center text-sm text-slate-600">No course groups found.</div>`
            : `<ul class="grid grid-cols-1 xl:grid-cols-2 gap-4">
                ${state.classGroups
                  .map(
                    (g) => `
                  <li class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs font-bold px-2.5 py-1 rounded-md bg-brand-50 text-brand-700">${escapeHtml(g.courseCode || '')}</span>
                        <span class="text-xs text-slate-500">${escapeHtml(g.semester || '')}</span>
                      </div>
                      <h2 class="text-base font-bold text-slate-900 mt-2">${escapeHtml(g.title)}</h2>
                      <p class="text-sm text-slate-600 mt-1">${escapeHtml(g.description || '')}</p>
                    </div>
                    <div class="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
                      <span class="text-xs text-slate-600"><strong class="text-slate-900">${g.membersCount || 0}</strong> verified students enrolled</span>
                      <div class="flex items-center gap-2">
                        ${
                          g.isMember
                            ? `<button type="button" data-open-chat="course" data-room-id="${g.groupId}" class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-sm px-3.5 min-h-11 cursor-pointer">
                                <i data-lucide="message-circle" class="w-4 h-4"></i>
                                <span>Open Chat</span>
                              </button>`
                            : `<span class="text-xs text-slate-500 inline-flex items-center gap-1 px-2" title="Join this course group to unlock chat">
                                <i data-lucide="lock" class="w-3.5 h-3.5"></i>
                                <span>Enroll for chat</span>
                              </span>`
                        }
                        <button type="button" data-toggle-group="${g.groupId}" ${state.busyIds.has(`group-${g.groupId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-sm px-4 min-h-11 cursor-pointer disabled:opacity-60 ${
                          g.isMember
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                        }">
                          ${g.isMember ? 'Joined' : 'Join class group'}
                        </button>
                      </div>
                    </div>
                  </li>
                `
                  )
                  .join('')}
              </ul>`
        }
      </div>
    `;
  }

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
            <p class="text-sm text-slate-600 mt-1">Join official clubs, participate in committees, or propose a new student organization.</p>
          </div>
          <button type="button" id="toggle-club-proposal-btn" class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-sm font-semibold px-4 min-h-11 rounded-lg cursor-pointer shrink-0">
            <i data-lucide="${state.showClubProposalForm ? 'x' : 'plus'}" class="w-4 h-4"></i>
            <span>${state.showClubProposalForm ? 'Cancel' : 'Propose new club'}</span>
          </button>
        </div>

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
                    <li class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 flex flex-col justify-between gap-4">
                      <div>
                        <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-2 border border-line text-slate-700">${escapeHtml(c.category || 'Campus')}</span>
                        <h2 class="text-base font-bold text-slate-900 mt-2">${escapeHtml(c.name)}</h2>
                        <p class="text-sm text-slate-600 mt-1">${escapeHtml(c.description || '')}</p>
                      </div>
                      <div class="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
                        <span class="text-xs text-slate-600">${pluralize(c.membersCount || 0, 'member')}</span>
                        <div class="flex items-center gap-2">
                          ${
                            (c.membershipStatus || (c.isMember ? 'ACTIVE' : 'NONE')) === 'ACTIVE'
                              ? `<button type="button" data-open-chat="club" data-room-id="${c.clubId}" class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs px-3 min-h-9 cursor-pointer">
                                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                                  <span>Open Chat</span>
                                </button>`
                              : `<span class="text-[11px] text-slate-500 inline-flex items-center gap-1" title="Active club members can access club chat">
                                  <i data-lucide="lock" class="w-3 h-3"></i>
                                  <span>Members chat</span>
                                </span>`
                          }
                          <button type="button" data-toggle-club="${c.clubId}" ${state.busyIds.has(`club-${c.clubId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-xs px-3 min-h-9 cursor-pointer disabled:opacity-60 ${btnMeta.cls}">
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

  function renderChatMessageItems(messages) {
    const myId = getCurrentUserId();
    if (!messages.length) {
      return `
        <div class="py-12 text-center space-y-2">
          <i data-lucide="message-circle" class="w-8 h-8 text-slate-400 mx-auto"></i>
          <p class="text-sm font-semibold text-slate-900">No messages yet</p>
          <p class="text-xs text-slate-600">Start the conversation with your peers below.</p>
        </div>
      `;
    }

    return messages
      .map((msg) => {
        const isMine = msg.senderId === myId || msg.sender?.userId === myId;
        const senderName = msg.sender?.fullName || 'Student';
        return `
          <div class="flex ${isMine ? 'justify-end' : 'justify-start'}">
            <div class="max-w-[82%] sm:max-w-[72%] space-y-1">
              <div class="flex items-center gap-2 text-[11px] text-slate-500 ${isMine ? 'justify-end' : 'justify-start'}">
                <span class="font-semibold text-slate-700">${escapeHtml(isMine ? 'You' : senderName)}</span>
                <span>${formatTimeShort(msg.createdAt)}</span>
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl text-sm whitespace-pre-wrap break-words ${
                isMine
                  ? 'bg-brand-700 text-inverse rounded-te-sm'
                  : 'bg-surface-2 border border-line text-slate-800 rounded-ts-sm'
              }">${escapeHtml(msg.content)}</div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderChatSection() {
    const { chat } = state;
    const backTarget = chat.roomType === 'club' ? 'clubs' : 'courses';
    const backLabel = chat.roomType === 'club' ? 'Back to Clubs' : 'Back to Course Groups';
    const statusBadge =
      chat.status === 'live'
        ? '<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Live</span>'
        : chat.status === 'connecting' || chat.status === 'reconnecting'
        ? '<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Connecting…</span>'
        : '<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-line">Offline</span>';

    return `
      <div class="space-y-4">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <button type="button" data-close-chat="${backTarget}" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700 bg-surface-2 hover:bg-brand-50 border border-line px-3 min-h-9 rounded-lg cursor-pointer shrink-0">
              <i data-lucide="arrow-left" class="w-4 h-4"></i>
              <span>${backLabel}</span>
            </button>
            <div class="min-w-0">
              <h1 class="text-base sm:text-lg font-bold text-slate-900 truncate">
                ${escapeHtml(chat.room?.title || (chat.roomType === 'club' ? 'Club Chat' : 'Course Chat'))}
              </h1>
              <p class="text-xs text-slate-500 truncate">
                ${
                  chat.room
                    ? `${escapeHtml(chat.room.subtitle || '')} · ${pluralize(chat.room.membersCount || 0, 'member')}`
                    : chat.roomType === 'club'
                    ? 'Members-only club discussion'
                    : 'Enrolled students course discussion'
                }
              </p>
            </div>
          </div>
          ${!chat.error && !chat.loading ? statusBadge : ''}
        </div>

        ${
          chat.loading
            ? `<div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-8 text-center space-y-3">
                <div class="w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
                <p class="text-sm text-slate-600">Loading chat messages…</p>
              </div>`
            : chat.error
            ? `<div class="bg-surface-1 rounded-2xl border border-red-200 shadow-sm p-8 text-center space-y-3">
                <i data-lucide="${chat.errorCode === 'NOT_ENROLLED' || chat.errorCode === 'NOT_CLUB_MEMBER' ? 'lock' : 'alert-circle'}" class="w-8 h-8 text-red-600 mx-auto"></i>
                <h2 class="text-base font-bold text-slate-900">Unable to open chat</h2>
                <p class="text-sm text-slate-600 max-w-md mx-auto">${escapeHtml(chat.error)}</p>
                <div class="flex items-center justify-center gap-2 pt-1">
                  <button type="button" data-close-chat="${backTarget}" class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">
                    ${backLabel}
                  </button>
                  <button type="button" id="retry-chat-btn" class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">
                    Retry
                  </button>
                </div>
              </div>`
            : `<div class="bg-surface-1 rounded-2xl border border-line shadow-sm flex flex-col h-[65dvh] min-h-[420px]">
                <div id="chat-messages-list" class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                  ${renderChatMessageItems(chat.messages)}
                </div>
                <form id="chat-message-form" class="p-3 sm:p-4 border-t border-line flex items-center gap-2">
                  <label for="chat-message-input" class="sr-only">Write a chat message</label>
                  <input
                    id="chat-message-input"
                    type="text"
                    maxlength="4000"
                    autocomplete="off"
                    value="${escapeHtml(chat.draft || '')}"
                    placeholder="Message ${escapeHtml(chat.room?.title || 'this room')}…"
                    class="flex-1 text-sm bg-surface-2 border border-line rounded-lg px-3.5 py-2.5 focus:bg-surface-1 focus:border-brand-500 outline-none"
                  />
                  <button
                    type="submit"
                    id="chat-send-btn"
                    ${chat.sending ? 'disabled' : ''}
                    class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer shrink-0"
                  >
                    <i data-lucide="send" class="w-4 h-4"></i>
                    <span>${chat.sending ? 'Sending…' : 'Send'}</span>
                  </button>
                </form>
              </div>`
        }
      </div>
    `;
  }

  function renderCalendarSection() {
    const enrolledCourses = state.classGroups.filter((g) => g.isMember);
    const manageableClubs = state.clubs.filter(
      (c) => c.canManage || state.user?.role === 'ADMIN'
    );
    const draft = state.eventDraft || {
      title: '',
      location: '',
      date: getTodayDateValue(),
      startTime: '10:00',
      endTime: '11:30',
      target: '',
      description: '',
    };

    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-bold text-slate-900">Campus Event Calendar</h1>
            <p class="text-sm text-slate-600 mt-1">Every upcoming Almaarefa University workshop, club activity, and seminar in one place.</p>
          </div>
          <button type="button" id="toggle-event-form-btn" class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-sm font-semibold px-4 min-h-11 rounded-lg cursor-pointer shrink-0">
            <i data-lucide="${state.showEventForm ? 'x' : 'plus'}" class="w-4 h-4"></i>
            <span>${state.showEventForm ? 'Cancel' : 'Create Event'}</span>
          </button>
        </div>

        ${
          state.showEventForm
            ? `
          <form id="create-event-form" novalidate class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-4">
            <h2 class="text-base font-bold text-slate-900">Schedule a New Event</h2>
            ${
              state.eventFormError
                ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(state.eventFormError)}</div>`
                : ''
            }
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="event-title" class="block text-xs font-semibold text-slate-700 mb-1">Event Title <span class="text-red-600">*</span></label>
                <input id="event-title" type="text" required minlength="2" maxlength="200" value="${escapeHtml(draft.title)}" placeholder="e.g., CS312 Midterm Review Session" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
              <div>
                <label for="event-location" class="block text-xs font-semibold text-slate-700 mb-1">Location (optional)</label>
                <input id="event-location" type="text" maxlength="255" value="${escapeHtml(draft.location)}" placeholder="e.g., Auditorium Hall B or Online" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label for="event-date" class="block text-xs font-semibold text-slate-700 mb-1">Date <span class="text-red-600">*</span></label>
                <input id="event-date" type="date" required value="${escapeHtml(draft.date)}" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
              <div>
                <label for="event-start-time" class="block text-xs font-semibold text-slate-700 mb-1">Start Time <span class="text-red-600">*</span></label>
                <input id="event-start-time" type="time" required value="${escapeHtml(draft.startTime)}" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
              <div>
                <label for="event-end-time" class="block text-xs font-semibold text-slate-700 mb-1">End Time <span class="text-red-600">*</span></label>
                <input id="event-end-time" type="time" required value="${escapeHtml(draft.endTime)}" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
            </div>
            <div>
              <label for="event-target" class="block text-xs font-semibold text-slate-700 mb-1">Course or Club (optional)</label>
              <select id="event-target" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">
                <option value="" ${draft.target === '' ? 'selected' : ''}>General Campus Event</option>
                ${
                  enrolledCourses.length
                    ? `<optgroup label="My Course Groups">
                        ${enrolledCourses
                          .map(
                            (g) =>
                              `<option value="course:${escapeHtml(g.groupId)}" ${draft.target === `course:${g.groupId}` ? 'selected' : ''}>${escapeHtml(g.title)}</option>`
                          )
                          .join('')}
                      </optgroup>`
                    : ''
                }
                ${
                  manageableClubs.length
                    ? `<optgroup label="Clubs You Manage">
                        ${manageableClubs
                          .map(
                            (c) =>
                              `<option value="club:${escapeHtml(c.clubId)}" ${draft.target === `club:${c.clubId}` ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
                          )
                          .join('')}
                      </optgroup>`
                    : ''
                }
              </select>
            </div>
            <div>
              <label for="event-description" class="block text-xs font-semibold text-slate-700 mb-1">Description (optional)</label>
              <textarea id="event-description" rows="3" maxlength="3000" placeholder="Add agenda details, topics covered, or notes for attendees…" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">${escapeHtml(draft.description)}</textarea>
            </div>
            <div class="flex items-center justify-end gap-2">
              <button type="button" id="cancel-event-form-btn" class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer">
                Cancel
              </button>
              <button type="submit" ${state.isSubmittingEvent ? 'disabled' : ''} class="bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer">
                ${state.isSubmittingEvent ? 'Creating…' : 'Publish Event'}
              </button>
            </div>
          </form>
        `
            : ''
        }

        ${
          state.events.length === 0
            ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center text-sm text-slate-600">No upcoming campus events.</div>`
            : `<ul class="space-y-4">
                ${state.events
                  .map(
                    (ev) => `
                  <li class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div class="space-y-1.5">
                      <span class="text-xs font-bold text-brand-700">${escapeHtml(getEventOwnerLabel(ev))}</span>
                      <h2 class="text-base font-bold text-slate-900">${escapeHtml(ev.title)}</h2>
                      ${ev.description ? `<p class="text-sm text-slate-600">${escapeHtml(ev.description)}</p>` : ''}
                      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-600">
                        <span>${formatEventDate(ev.startTime)} – ${formatTimeShort(ev.endTime)}</span>
                        ${ev.location ? `<span>· ${escapeHtml(ev.location)}</span>` : ''}
                        <span>· ${ev.rsvpCount || 0} going</span>
                      </div>
                    </div>
                    <button type="button" data-toggle-event="${ev.eventId}" ${state.busyIds.has(`event-${ev.eventId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-sm px-4 min-h-11 shrink-0 cursor-pointer disabled:opacity-60 ${
                      ev.hasRsvp
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                    }">
                      ${ev.hasRsvp ? 'Going' : 'RSVP'}
                    </button>
                  </li>
                `
                  )
                  .join('')}
              </ul>`
        }
      </div>
    `;
  }

  function renderProfileSection() {
    const { user } = state;
    const fullName = user.profile?.fullName || user.universityEmail;
    const deptName =
      user.profile?.departmentName ||
      user.profile?.department?.name ||
      'Almaarefa University';
    const latestReq = state.verificationStatus?.latestRequest;
    const isPending = latestReq?.status === 'PENDING';
    const isRejected = latestReq?.status === 'REJECTED';

    return `
      <div class="space-y-6">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 flex items-center gap-4">
          <div class="w-16 h-16 rounded-xl bg-brand-100 text-brand-700 font-bold text-xl flex items-center justify-center border border-line shrink-0">
            ${getInitials(fullName)}
          </div>
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-xl font-bold text-slate-900">${escapeHtml(fullName)}</h1>
              <span class="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                user.isVerified
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }">
                ${user.isVerified ? 'Verified Student' : 'Verification pending'}
              </span>
            </div>
            <p class="text-sm text-slate-600 mt-0.5">@${escapeHtml(user.profile?.username || 'student')} · ${escapeHtml(user.universityEmail)}</p>
            <p class="text-xs text-slate-600 mt-1">
              Department: <strong class="text-slate-900">${escapeHtml(deptName)}</strong>
              ${user.profile?.studentId ? ` · Student ID: ${escapeHtml(user.profile.studentId)}` : ''}
            </p>
          </div>
        </div>

        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-4">
          <div>
            <h2 class="text-base font-bold text-slate-900">University identity verification</h2>
            <p class="text-sm text-slate-600 mt-1">Upload a clear photo or PDF of your official Almaarefa University Student ID card.</p>
          </div>
          ${
            user.isVerified
              ? `
            <div class="p-4 rounded-lg border text-sm flex items-start gap-2.5 bg-emerald-50 border-emerald-200 text-emerald-900">
              <i data-lucide="check-circle-2" class="w-5 h-5 text-emerald-600 icon-semibold shrink-0"></i>
              <div>
                <strong>Your student identity is verified.</strong>
                <p class="mt-0.5 text-xs">You have full access to publish posts, join course communities, and RSVP to campus events.</p>
              </div>
            </div>
          `
              : isPending
              ? `
            <div class="p-4 rounded-lg border text-sm flex items-start gap-2.5 bg-blue-50 border-blue-200 text-blue-900">
              <i data-lucide="clock" class="w-5 h-5 text-blue-600 icon-semibold shrink-0"></i>
              <div>
                <strong>Verification submitted — pending review</strong>
                <p class="mt-0.5 text-xs">Submitted Student ID: ${escapeHtml(latestReq.submittedStudentId)}. Student Affairs administrators will review your document shortly.</p>
              </div>
            </div>
          `
              : `
            <div class="space-y-3">
              ${
                isRejected
                  ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                      Previous request was rejected.${latestReq.reviewerNote ? ` Reason: ${escapeHtml(latestReq.reviewerNote)}` : ''} Please upload a clearer ID image or PDF.
                    </div>`
                  : ''
              }
              <label for="student-id-file" class="block border-2 border-dashed border-line hover:border-brand-500 bg-surface-2 rounded-xl p-6 text-center cursor-pointer transition-colors">
                <i data-lucide="upload-cloud" class="w-8 h-8 text-slate-500 icon-semibold mx-auto mb-2"></i>
                <span class="block text-sm font-semibold text-slate-800">
                  ${state.idFile ? escapeHtml(state.idFile.name) : 'Choose your Student ID photo or PDF'}
                </span>
                <span class="block text-xs text-slate-600 mt-1">
                  ${state.idFile ? `${(state.idFile.size / 1024).toFixed(0)} KB · Click to choose another file` : 'JPG, PNG, or PDF · Max 5 MB'}
                </span>
                <input id="student-id-file" type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" class="sr-only" />
              </label>
              ${
                state.idFileError
                  ? `<p role="alert" class="text-xs font-medium text-red-700">${escapeHtml(state.idFileError)}</p>`
                  : ''
              }
              <button type="button" id="submit-id-btn" ${!state.idFile || state.isSubmittingVerification ? 'disabled' : ''} class="bg-brand-700 hover:bg-brand-800 disabled:opacity-60 disabled:cursor-not-allowed text-inverse text-sm font-semibold px-4 min-h-11 rounded-lg transition-colors cursor-pointer">
                ${state.isSubmittingVerification ? 'Uploading & Submitting…' : 'Submit for verification'}
              </button>
            </div>
          `
          }
        </div>
      </div>
    `;
  }

  function renderAdminSection() {
    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 flex items-center justify-between gap-4">
          <div>
            <span class="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-2.5 py-1 rounded-full">Admin only</span>
            <h1 class="text-xl font-bold text-slate-900 mt-2">Content Moderation &amp; Governance</h1>
            <p class="text-sm text-slate-600 mt-0.5">Review flagged posts and pending Student ID verification requests.</p>
          </div>
          <i data-lucide="shield-alert" class="w-10 h-10 text-brand-700 icon-bold hidden sm:block"></i>
        </div>

        <!-- Pending Reports -->
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
          <h2 class="text-sm font-bold text-slate-900 mb-3">
            Pending content reports
            <span class="ms-1 text-xs font-semibold text-slate-600 bg-surface-2 border border-line px-2 py-0.5 rounded-full">${state.adminReports.length}</span>
          </h2>
          ${
            state.adminReports.length === 0
              ? `<p class="text-sm text-slate-600 py-6 text-center">All caught up — no pending reports to review.</p>`
              : `<div class="space-y-3">
                  ${state.adminReports
                    .map((r) => {
                      const confirming = state.confirmingDeleteReportId === r.reportId;
                      return `
                        <div class="p-4 rounded-lg bg-surface-2 border border-line flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                          <div class="min-w-0">
                            <span class="text-[11px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">Reason: ${escapeHtml(r.reason)}</span>
                            <p class="text-sm font-semibold text-slate-900 mt-1.5">“${escapeHtml(r.post?.content || '')}”</p>
                            <p class="text-[11px] text-slate-500 mt-0.5">
                              Reported by ${escapeHtml(r.reporter?.fullName || 'Student')} · Report ID: ${escapeHtml(r.reportId)}
                            </p>
                          </div>
                          ${
                            confirming
                              ? `<div class="flex flex-wrap items-center gap-2 shrink-0">
                                  <span class="text-xs font-medium text-red-700">Delete permanently?</span>
                                  <button type="button" data-confirm-delete-report="${r.reportId}" data-post-id="${r.postId}" class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-inverse text-xs font-semibold px-3 min-h-9 rounded-md cursor-pointer">
                                    Yes, delete
                                  </button>
                                  <button type="button" data-cancel-delete-report="${r.reportId}" class="bg-surface-3 border border-line hover:bg-slate-100 text-slate-700 text-xs font-semibold px-3 min-h-9 rounded-md cursor-pointer">
                                    Cancel
                                  </button>
                                </div>`
                              : `<div class="flex items-center gap-2 shrink-0">
                                  <button type="button" data-ask-delete-report="${r.reportId}" class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-inverse text-xs font-semibold px-3 min-h-9 rounded-md cursor-pointer">
                                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                                    <span>Delete post</span>
                                  </button>
                                  <button type="button" data-dismiss-report="${r.reportId}" data-post-id="${r.postId}" class="bg-surface-3 border border-line hover:bg-slate-100 text-slate-700 text-xs font-semibold px-3 min-h-9 rounded-md cursor-pointer">
                                    Dismiss
                                  </button>
                                </div>`
                          }
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>

        <!-- Pending Student Verifications -->
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
          <h2 class="text-sm font-bold text-slate-900 mb-3">
            Pending Student ID verifications
            <span class="ms-1 text-xs font-semibold text-slate-600 bg-surface-2 border border-line px-2 py-0.5 rounded-full">${state.adminVerifications.length}</span>
          </h2>
          ${
            state.adminVerifications.length === 0
              ? `<p class="text-sm text-slate-600 py-6 text-center">No pending verification requests.</p>`
              : `<div class="space-y-3">
                  ${state.adminVerifications
                    .map(
                      (v) => `
                    <div class="p-4 rounded-lg bg-surface-2 border border-line flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                      <div class="min-w-0">
                        <p class="text-sm font-semibold text-slate-900">${escapeHtml(v.student?.fullName || v.submittedStudentId)} (${escapeHtml(v.submittedStudentId)})</p>
                        <p class="text-xs text-slate-600 mt-0.5">${escapeHtml(v.student?.universityEmail || '')}</p>
                      </div>
                      <div class="flex items-center gap-2 shrink-0">
                        <button type="button" data-review-verification="${v.requestId}" data-status="APPROVED" class="bg-emerald-600 hover:bg-emerald-700 text-inverse text-xs font-semibold px-3 min-h-9 rounded-md cursor-pointer">
                          Approve
                        </button>
                        <button type="button" data-review-verification="${v.requestId}" data-status="REJECTED" class="bg-surface-3 border border-line hover:bg-red-50 text-red-700 text-xs font-semibold px-3 min-h-9 rounded-md cursor-pointer">
                          Reject
                        </button>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>
      </div>
    `;
  }

  function findPostById(postId) {
    return (
      state.posts.find((p) => p.postId === postId) ||
      state.bookmarks.find((p) => p.postId === postId) ||
      null
    );
  }

  function syncPostInLists(postId, updater) {
    state.posts = state.posts.map((p) => (p.postId === postId ? updater(p) : p));
    state.bookmarks = state.bookmarks.map((p) =>
      p.postId === postId ? updater(p) : p
    );
  }

  function removePostFromState(postId) {
    state.posts = state.posts.filter((p) => p.postId !== postId);
    state.bookmarks = state.bookmarks.filter((p) => p.postId !== postId);
    state.adminReports = state.adminReports.filter((r) => r.postId !== postId);
    delete state.expandedComments[postId];
  }

  function scrollChatToBottom() {
    requestAnimationFrame(() => {
      const list = document.getElementById('chat-messages-list');
      if (list) list.scrollTop = list.scrollHeight;
    });
  }

  function appendChatMessage(msg) {
    if (!msg || !msg.messageId) return;
    if (
      state.activeSection !== 'chat' ||
      state.chat.roomId !== msg.roomId ||
      state.chat.roomType !== msg.roomType
    ) {
      return;
    }
    if (state.chat.messages.some((m) => m.messageId === msg.messageId)) {
      return;
    }
    state.chat.messages = [...state.chat.messages, msg];
    const listEl = document.getElementById('chat-messages-list');
    if (listEl) {
      listEl.innerHTML = renderChatMessageItems(state.chat.messages);
      if (window.lucide) window.lucide.createIcons();
      scrollChatToBottom();
    } else {
      renderShell();
      scrollChatToBottom();
    }
  }

  async function openChat(roomType, roomId) {
    closeChatStream();
    state.activeSection = 'chat';
    state.chat = {
      roomType,
      roomId,
      room: null,
      messages: [],
      loading: true,
      error: null,
      errorCode: null,
      draft: '',
      sending: false,
      status: 'connecting',
    };
    const nextUrl = `index.html?tab=chat&roomType=${encodeURIComponent(roomType)}&roomId=${encodeURIComponent(roomId)}`;
    window.history.replaceState(null, '', nextUrl);
    renderShell();
    window.scrollTo({ top: 0 });

    if (!roomType || !roomId) {
      state.chat.loading = false;
      state.chat.error = 'Missing chat room details. Please select a course or club first.';
      renderShell();
      return;
    }

    try {
      const data = await window.DataService.getChatMessages(roomType, roomId);
      if (state.activeSection !== 'chat' || state.chat.roomId !== roomId) return;
      state.chat.room = data.room || null;
      state.chat.messages = Array.isArray(data.messages) ? data.messages : [];
      state.chat.loading = false;
      state.chat.error = null;
      state.chat.errorCode = null;
      renderShell();
      scrollChatToBottom();

      chatSubscription = window.DataService.subscribeToChat(roomType, roomId, {
        onMessage: (msg) => appendChatMessage(msg),
        onStatus: (status) => {
          if (state.activeSection !== 'chat' || state.chat.roomId !== roomId) return;
          if (state.chat.status !== status) {
            state.chat.status = status;
            // Only update status without losing focus in chat input
            const inputEl = document.getElementById('chat-message-input');
            const wasFocused = document.activeElement === inputEl;
            if (!wasFocused) renderShell();
          }
        },
        onError: () => {
          state.chat.status = 'disconnected';
        },
      });
    } catch (err) {
      if (state.activeSection !== 'chat' || state.chat.roomId !== roomId) return;
      state.chat.loading = false;
      state.chat.error = err?.message || 'Unable to load chat messages.';
      state.chat.errorCode = err?.code || null;
      state.chat.status = 'disconnected';
      renderShell();
    }
  }

  async function loadBookmarksOnly() {
    state.bookmarksLoading = true;
    state.bookmarksError = null;
    renderShell();
    try {
      const res = await window.DataService.getBookmarks();
      state.bookmarks = res.posts || [];
    } catch (err) {
      state.bookmarksError = err?.message || 'Failed to load saved bookmarks.';
    } finally {
      state.bookmarksLoading = false;
      renderShell();
    }
  }

  async function loadFeedOnly() {
    state.feedLoading = true;
    renderShell();
    try {
      const postType = state.feedFilter === 'ALL' ? undefined : state.feedFilter;
      const res = await window.DataService.getPosts({
        feedType: 'all',
        postType,
        search: state.searchQuery || undefined,
      });
      state.posts = res.posts || [];
    } catch (err) {
      showToast(err?.message || 'Failed to load feed posts.', true);
    } finally {
      state.feedLoading = false;
      renderShell();
    }
  }

  async function bootstrapDashboard() {
    state.isBootstrapping = true;
    state.loadError = null;
    renderShell();

    // Health check (non-blocking for UI)
    window.DataService.getHealth()
      .then((h) => setApiBadge(h, false))
      .catch(() => setApiBadge(null, true));

    const user = await window.AuthService.requireAuth().catch((err) => {
      state.isBootstrapping = false;
      state.loadError = err?.message || 'Unable to verify your session.';
      renderShell();
      return null;
    });
    if (!user) return;
    state.user = user;

    try {
      const requests = [
        window.DataService.getPosts({ feedType: 'all' }),
        window.DataService.getBookmarks(),
        window.DataService.getClassGroups(),
        window.DataService.getClubs(),
        window.DataService.getEvents(),
        window.DataService.getVerificationStatus(),
      ];
      if (user.role === 'ADMIN') {
        requests.push(
          window.DataService.getAdminReports('PENDING'),
          window.DataService.getAdminVerifications('PENDING')
        );
      }

      const [
        postsRes,
        bookmarksRes,
        groups,
        clubs,
        events,
        verStatus,
        adminReports,
        adminVerifications,
      ] = await Promise.all(requests);

      state.posts = postsRes.posts || [];
      state.bookmarks = bookmarksRes.posts || [];
      state.classGroups = groups || [];
      state.clubs = clubs || [];
      state.events = events || [];
      state.verificationStatus = verStatus || null;
      state.adminReports = adminReports || [];
      state.adminVerifications = adminVerifications || [];
    } catch (err) {
      state.loadError = err?.message || 'Failed to load campus data.';
    } finally {
      state.isBootstrapping = false;
      renderShell();
    }

    if (
      !state.loadError &&
      state.activeSection === 'chat' &&
      state.chat.roomType &&
      state.chat.roomId
    ) {
      openChat(state.chat.roomType, state.chat.roomId);
    }
  }

  // Global search handler
  document.getElementById('global-search-input')?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value.trim();
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (state.activeSection !== 'feed') {
        closeChatStream();
        state.activeSection = 'feed';
      }
      loadFeedOnly();
    }, 300);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.deleteOwnPostModal && !state.deleteOwnPostModal.submitting) {
        state.deleteOwnPostModal = null;
        renderModal();
      }
      if (state.adminDeleteModal && !state.adminDeleteModal.submitting) {
        state.adminDeleteModal = null;
        renderModal();
      }
    }
  });

  window.addEventListener('beforeunload', closeChatStream);

  // Event delegation
  document.addEventListener('click', async (e) => {
    if (e.target.closest('#retry-bootstrap-btn')) {
      bootstrapDashboard();
      return;
    }

    if (e.target.closest('#retry-bookmarks-btn')) {
      loadBookmarksOnly();
      return;
    }

    if (e.target.closest('#retry-chat-btn')) {
      openChat(state.chat.roomType, state.chat.roomId);
      return;
    }

    if (
      e.target.closest('[data-close-modal]') ||
      e.target.hasAttribute?.('data-modal-backdrop')
    ) {
      if (state.deleteOwnPostModal && !state.deleteOwnPostModal.submitting) {
        state.deleteOwnPostModal = null;
        renderModal();
      }
      if (state.adminDeleteModal && !state.adminDeleteModal.submitting) {
        state.adminDeleteModal = null;
        renderModal();
      }
      return;
    }

    if (e.target.closest('#logout-btn') || e.target.closest('#trust-logout-btn')) {
      closeChatStream();
      await window.AuthService.logout();
      return;
    }

    const closeChatBtn = e.target.closest('[data-close-chat]');
    if (closeChatBtn) {
      const target = closeChatBtn.getAttribute('data-close-chat') || 'courses';
      closeChatStream();
      state.activeSection = target;
      window.history.replaceState(null, '', `index.html?tab=${target}`);
      renderShell();
      window.scrollTo({ top: 0 });
      return;
    }

    const openChatBtn = e.target.closest('[data-open-chat]');
    if (openChatBtn) {
      const roomType = openChatBtn.getAttribute('data-open-chat');
      const roomId = openChatBtn.getAttribute('data-room-id');
      await openChat(roomType, roomId);
      return;
    }

    const navBtn = e.target.closest('[data-nav-section]');
    if (navBtn) {
      const section = navBtn.getAttribute('data-nav-section');
      closeChatStream();
      state.activeSection = section;
      const nextUrl = section === 'feed' ? 'index.html' : `index.html?tab=${section}`;
      window.history.replaceState(null, '', nextUrl);
      renderShell();
      window.scrollTo({ top: 0 });
      if (section === 'bookmarks') {
        loadBookmarksOnly();
      }
      return;
    }

    const filterBtn = e.target.closest('[data-feed-filter]');
    if (filterBtn) {
      state.feedFilter = filterBtn.getAttribute('data-feed-filter');
      await loadFeedOnly();
      return;
    }

    if (e.target.closest('#clear-post-attachment')) {
      state.postAttachmentFile = null;
      renderShell();
      return;
    }

    const likeBtn = e.target.closest('[data-like-post]');
    if (likeBtn) {
      const postId = likeBtn.getAttribute('data-like-post');
      const busyKey = `like-${postId}`;
      if (state.busyIds.has(busyKey)) return;
      state.busyIds.add(busyKey);
      renderShell();
      try {
        const res = await window.DataService.togglePostLike(postId);
        syncPostInLists(postId, (p) => ({
          ...p,
          stats: {
            ...p.stats,
            hasLiked: Boolean(res.hasLiked),
            likesCount: Number(res.likesCount ?? p.stats?.likesCount ?? 0),
          },
        }));
      } catch (err) {
        showToast(err?.message || 'Unable to update reaction.', true);
      } finally {
        state.busyIds.delete(busyKey);
        renderShell();
      }
      return;
    }

    const bookmarkBtn = e.target.closest('[data-toggle-bookmark]');
    if (bookmarkBtn) {
      const postId = bookmarkBtn.getAttribute('data-toggle-bookmark');
      const post = findPostById(postId);
      if (!post) return;
      const busyKey = `bookmark-${postId}`;
      if (state.busyIds.has(busyKey)) return;
      const wasBookmarked = isPostBookmarked(post);
      state.busyIds.add(busyKey);
      renderShell();
      try {
        if (wasBookmarked) {
          await window.DataService.removeBookmark(postId);
          syncPostInLists(postId, (p) => ({
            ...p,
            isBookmarked: false,
            stats: { ...p.stats, hasBookmarked: false },
          }));
          state.bookmarks = state.bookmarks.filter((b) => b.postId !== postId);
          showToast('Removed from bookmarks.');
        } else {
          const res = await window.DataService.addBookmark(postId);
          const savedPost = {
            ...post,
            isBookmarked: true,
            bookmarkedAt: res?.bookmarkedAt || new Date().toISOString(),
            stats: { ...post.stats, hasBookmarked: true },
          };
          syncPostInLists(postId, (p) => ({
            ...p,
            isBookmarked: true,
            stats: { ...p.stats, hasBookmarked: true },
          }));
          state.bookmarks = [
            savedPost,
            ...state.bookmarks.filter((b) => b.postId !== postId),
          ];
          showToast('Post saved to Bookmarks.');
        }
      } catch (err) {
        showToast(err?.message || 'Unable to update bookmark.', true);
      } finally {
        state.busyIds.delete(busyKey);
        renderShell();
      }
      return;
    }

    const askDeleteOwnBtn = e.target.closest('[data-ask-delete-own-post]');
    if (askDeleteOwnBtn) {
      const postId = askDeleteOwnBtn.getAttribute('data-ask-delete-own-post');
      const post = findPostById(postId);
      if (!post || !isOwnPost(post)) return;
      state.deleteOwnPostModal = {
        postId,
        preview: (post.content || '').slice(0, 180),
        submitting: false,
      };
      renderModal();
      return;
    }

    if (e.target.closest('#confirm-delete-own-post-btn')) {
      const modal = state.deleteOwnPostModal;
      if (!modal || modal.submitting) return;
      modal.submitting = true;
      renderModal();
      try {
        await window.DataService.deletePost(modal.postId);
        removePostFromState(modal.postId);
        state.deleteOwnPostModal = null;
        showToast('Your post has been deleted.');
        renderShell();
      } catch (err) {
        modal.submitting = false;
        showToast(err?.message || 'Unable to delete post.', true);
        renderModal();
      }
      return;
    }

    const askAdminDeleteBtn = e.target.closest('[data-ask-admin-delete-post]');
    if (askAdminDeleteBtn) {
      const postId = askAdminDeleteBtn.getAttribute('data-ask-admin-delete-post');
      const post = findPostById(postId);
      if (!post || state.user?.role !== 'ADMIN') return;
      state.adminDeleteModal = {
        postId,
        preview: (post.content || '').slice(0, 180),
        reasonCategory: 'POLICY_VIOLATION',
        reasonText: '',
        error: null,
        submitting: false,
      };
      renderModal();
      return;
    }

    const commentsBtn = e.target.closest('[data-toggle-comments]');
    if (commentsBtn) {
      const postId = commentsBtn.getAttribute('data-toggle-comments');
      if (state.expandedComments[postId]) {
        delete state.expandedComments[postId];
        renderShell();
        return;
      }
      state.expandedComments[postId] = {
        loading: true,
        items: [],
        draft: '',
        submitting: false,
        error: null,
      };
      renderShell();
      try {
        const items = await window.DataService.getPostComments(postId);
        state.expandedComments[postId] = {
          loading: false,
          items,
          draft: '',
          submitting: false,
          error: null,
        };
      } catch (err) {
        state.expandedComments[postId] = {
          loading: false,
          items: [],
          draft: '',
          submitting: false,
          error: err?.message || 'Unable to load replies.',
        };
      }
      renderShell();
      return;
    }

    const reportBtn = e.target.closest('[data-report-post]');
    if (reportBtn) {
      const postId = reportBtn.getAttribute('data-report-post');
      const busyKey = `report-${postId}`;
      if (state.busyIds.has(busyKey)) return;
      state.busyIds.add(busyKey);
      renderShell();
      try {
        await window.DataService.reportPost(
          postId,
          'SPAM',
          'Flagged via campus feed one-click report.'
        );
        state.reportedPostIds.add(postId);
        showToast('Thanks — a moderator will review this post.');
      } catch (err) {
        if (err?.status === 409) {
          state.reportedPostIds.add(postId);
        }
        showToast(err?.message || 'Unable to submit report.', true);
      } finally {
        state.busyIds.delete(busyKey);
        renderShell();
      }
      return;
    }

    const groupBtn = e.target.closest('[data-toggle-group]');
    if (groupBtn) {
      const groupId = groupBtn.getAttribute('data-toggle-group');
      const group = state.classGroups.find((g) => g.groupId === groupId);
      if (!group) return;
      const busyKey = `group-${groupId}`;
      if (state.busyIds.has(busyKey)) return;
      state.busyIds.add(busyKey);
      renderShell();
      try {
        if (group.isMember) {
          await window.DataService.leaveClassGroup(groupId);
          state.classGroups = state.classGroups.map((g) =>
            g.groupId === groupId
              ? { ...g, isMember: false, membersCount: Math.max(0, (g.membersCount || 1) - 1) }
              : g
          );
          showToast(`Left ${group.courseCode || 'class group'}.`);
        } else {
          await window.DataService.joinClassGroup(groupId);
          state.classGroups = state.classGroups.map((g) =>
            g.groupId === groupId
              ? { ...g, isMember: true, membersCount: (g.membersCount || 0) + 1 }
              : g
          );
          showToast(`Joined ${group.courseCode || 'class group'}.`);
        }
      } catch (err) {
        showToast(err?.message || 'Unable to update group membership.', true);
      } finally {
        state.busyIds.delete(busyKey);
        renderShell();
      }
      return;
    }

    if (e.target.closest('#toggle-club-proposal-btn')) {
      state.showClubProposalForm = !state.showClubProposalForm;
      state.clubProposalError = null;
      renderShell();
      return;
    }

    if (
      e.target.closest('#toggle-event-form-btn') ||
      e.target.closest('#cancel-event-form-btn')
    ) {
      state.showEventForm = !state.showEventForm;
      state.eventFormError = null;
      if (!state.showEventForm) state.eventDraft = null;
      renderShell();
      return;
    }

    const clubBtn = e.target.closest('[data-toggle-club]');
    if (clubBtn) {
      const clubId = clubBtn.getAttribute('data-toggle-club');
      const club = state.clubs.find((c) => c.clubId === clubId);
      if (!club) return;
      const busyKey = `club-${clubId}`;
      if (state.busyIds.has(busyKey)) return;
      state.busyIds.add(busyKey);
      renderShell();
      try {
        const currentStatus = club.membershipStatus || (club.isMember ? 'ACTIVE' : 'NONE');
        if (currentStatus === 'NONE') {
          await window.DataService.joinClub(clubId);
          state.clubs = state.clubs.map((c) =>
            c.clubId === clubId ? { ...c, membershipStatus: 'PENDING' } : c
          );
          showToast(`Join request sent to ${club.name}.`);
        } else {
          await window.DataService.leaveClub(clubId);
          state.clubs = state.clubs.map((c) =>
            c.clubId === clubId
              ? {
                  ...c,
                  isMember: false,
                  membershipStatus: 'NONE',
                  membersCount:
                    currentStatus === 'ACTIVE'
                      ? Math.max(0, (c.membersCount || 1) - 1)
                      : c.membersCount,
                }
              : c
          );
          showToast(
            currentStatus === 'PENDING'
              ? `Canceled join request for ${club.name}.`
              : `Left ${club.name}.`
          );
        }
      } catch (err) {
        showToast(err?.message || 'Unable to update club membership.', true);
      } finally {
        state.busyIds.delete(busyKey);
        renderShell();
      }
      return;
    }

    const eventBtn = e.target.closest('[data-toggle-event]');
    if (eventBtn) {
      const eventId = eventBtn.getAttribute('data-toggle-event');
      const ev = state.events.find((x) => x.eventId === eventId);
      if (!ev) return;
      const busyKey = `event-${eventId}`;
      if (state.busyIds.has(busyKey)) return;
      state.busyIds.add(busyKey);
      renderShell();
      try {
        const res = ev.hasRsvp
          ? await window.DataService.cancelRsvp(eventId)
          : await window.DataService.rsvpEvent(eventId);
        state.events = state.events.map((item) =>
          item.eventId === eventId
            ? {
                ...item,
                hasRsvp: Boolean(res.hasRsvp),
                rsvpCount: Number(res.rsvpCount ?? item.rsvpCount ?? 0),
              }
            : item
        );
        showToast(res.hasRsvp ? `You're going to "${ev.title}".` : `RSVP canceled.`);
      } catch (err) {
        showToast(err?.message || 'Unable to update RSVP.', true);
      } finally {
        state.busyIds.delete(busyKey);
        renderShell();
      }
      return;
    }

    if (e.target.closest('#submit-id-btn')) {
      if (!state.idFile) {
        state.idFileError = 'Please choose a JPG, PNG, or PDF of your Student ID first.';
        renderShell();
        return;
      }
      state.isSubmittingVerification = true;
      state.idFileError = null;
      renderShell();
      try {
        const uploaded = await window.ApiClient.uploadFile(state.idFile, 'verification');
        const submitted = await window.DataService.submitVerification({
          submittedStudentId:
            state.user.profile?.studentId || state.user.profile?.username || 'STUDENT-ID',
          proofDocumentUrl: uploaded.publicUrl,
        });
        state.verificationStatus = {
          isVerified: false,
          latestRequest: submitted,
        };
        state.idFile = null;
        showToast('Student ID proof uploaded and submitted for review.');
      } catch (err) {
        state.idFileError = err?.message || 'Failed to submit verification proof.';
        showToast(state.idFileError, true);
      } finally {
        state.isSubmittingVerification = false;
        renderShell();
      }
      return;
    }

    const askDeleteBtn = e.target.closest('[data-ask-delete-report]');
    if (askDeleteBtn) {
      state.confirmingDeleteReportId = askDeleteBtn.getAttribute('data-ask-delete-report');
      renderShell();
      return;
    }

    if (e.target.closest('[data-cancel-delete-report]')) {
      state.confirmingDeleteReportId = null;
      renderShell();
      return;
    }

    const confirmDeleteBtn = e.target.closest('[data-confirm-delete-report]');
    if (confirmDeleteBtn) {
      const reportId = confirmDeleteBtn.getAttribute('data-confirm-delete-report');
      const postId = confirmDeleteBtn.getAttribute('data-post-id');
      try {
        await window.DataService.moderateReport({
          reportId,
          postId,
          actionType: 'DELETE_POST',
          reason: 'Removed by campus moderator via admin review.',
        });
        removePostFromState(postId);
        state.confirmingDeleteReportId = null;
        showToast('Post deleted and logged to the audit trail.');
      } catch (err) {
        showToast(err?.message || 'Failed to delete post.', true);
      }
      renderShell();
      return;
    }

    const dismissBtn = e.target.closest('[data-dismiss-report]');
    if (dismissBtn) {
      const reportId = dismissBtn.getAttribute('data-dismiss-report');
      const postId = dismissBtn.getAttribute('data-post-id');
      try {
        await window.DataService.moderateReport({
          reportId,
          postId,
          actionType: 'DISMISS_REPORT',
          reason: 'Report dismissed by moderator.',
        });
        state.adminReports = state.adminReports.filter((r) => r.reportId !== reportId);
        showToast('Report dismissed.');
      } catch (err) {
        showToast(err?.message || 'Failed to dismiss report.', true);
      }
      renderShell();
      return;
    }

    const reviewVerBtn = e.target.closest('[data-review-verification]');
    if (reviewVerBtn) {
      const requestId = reviewVerBtn.getAttribute('data-review-verification');
      const status = reviewVerBtn.getAttribute('data-status');
      try {
        await window.DataService.reviewVerification(requestId, status);
        state.adminVerifications = state.adminVerifications.filter(
          (v) => v.requestId !== requestId
        );
        showToast(
          status === 'APPROVED' ? 'Student ID approved.' : 'Verification request rejected.'
        );
      } catch (err) {
        showToast(err?.message || 'Failed to review verification.', true);
      }
      renderShell();
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'post-composer-input') {
      state.newPostContent = e.target.value;
    }
    if (e.target.id === 'chat-message-input') {
      state.chat.draft = e.target.value;
    }
    if (e.target.id === 'admin-report-reason' && state.adminDeleteModal) {
      state.adminDeleteModal.reasonText = e.target.value;
      state.adminDeleteModal.error = null;
    }
    const commentPostId = e.target.getAttribute?.('data-comment-input');
    if (commentPostId && state.expandedComments[commentPostId]) {
      state.expandedComments[commentPostId].draft = e.target.value;
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'post-type-select') {
      state.newPostType = e.target.value;
    }
    if (e.target.id === 'admin-report-category' && state.adminDeleteModal) {
      state.adminDeleteModal.reasonCategory = e.target.value;
    }
    if (e.target.id === 'post-attachment-input') {
      state.postAttachmentFile = e.target.files?.[0] || null;
      renderShell();
    }
    if (e.target.id === 'student-id-file') {
      const file = e.target.files?.[0] || null;
      state.idFileError = null;
      if (!file) {
        state.idFile = null;
      } else if (!ACCEPTED_ID_TYPES.includes(file.type)) {
        state.idFile = null;
        state.idFileError = 'Unsupported file type. Please choose a JPG, PNG, or PDF.';
      } else if (file.size > MAX_ID_FILE_BYTES) {
        state.idFile = null;
        state.idFileError = 'File exceeds the 5 MB limit.';
      } else {
        state.idFile = file;
      }
      renderShell();
    }
  });

  document.addEventListener('submit', async (e) => {
    if (e.target.id === 'admin-report-delete-form') {
      e.preventDefault();
      const modal = state.adminDeleteModal;
      if (!modal || modal.submitting) return;

      const reasonCategory =
        document.getElementById('admin-report-category')?.value ||
        modal.reasonCategory ||
        'POLICY_VIOLATION';
      const reasonText = (
        document.getElementById('admin-report-reason')?.value ||
        modal.reasonText ||
        ''
      ).trim();

      if (reasonText.length < 2) {
        modal.error = 'Please provide a clear report reason before deleting this post.';
        renderModal();
        return;
      }

      modal.reasonCategory = reasonCategory;
      modal.reasonText = reasonText;
      modal.error = null;
      modal.submitting = true;
      renderModal();

      try {
        let reportId = null;
        try {
          const report = await window.DataService.reportPost(
            modal.postId,
            reasonCategory,
            reasonText
          );
          reportId = report?.reportId || null;
        } catch (reportErr) {
          if (reportErr?.status === 409) {
            const pending = await window.DataService.getAdminReports('PENDING', 1, 100);
            const existingRep = pending.find((r) => r.postId === modal.postId);
            reportId = existingRep?.reportId || null;
          } else {
            throw reportErr;
          }
        }

        await window.DataService.moderateReport({
          reportId,
          postId: modal.postId,
          actionType: 'DELETE_POST',
          reason: `${reasonCategory}: ${reasonText}`,
        });

        removePostFromState(modal.postId);
        state.adminDeleteModal = null;
        showToast('Report submitted and post deleted.');
        renderShell();
      } catch (err) {
        modal.submitting = false;
        modal.error = err?.message || 'Unable to submit report and delete post.';
        renderModal();
      }
      return;
    }

    if (e.target.id === 'chat-message-form') {
      e.preventDefault();
      const inputEl = document.getElementById('chat-message-input');
      const text = (inputEl?.value ?? state.chat.draft ?? '').trim();
      if (!text || state.chat.sending || !state.chat.roomType || !state.chat.roomId) {
        return;
      }

      state.chat.sending = true;
      const sendBtn = document.getElementById('chat-send-btn');
      if (sendBtn) sendBtn.disabled = true;

      try {
        const created = await window.DataService.sendChatMessage(
          state.chat.roomType,
          state.chat.roomId,
          text
        );
        state.chat.draft = '';
        if (inputEl) inputEl.value = '';
        appendChatMessage(created);
      } catch (err) {
        showToast(err?.message || 'Failed to send message.', true);
      } finally {
        state.chat.sending = false;
        if (sendBtn) sendBtn.disabled = false;
        inputEl?.focus();
      }
      return;
    }

    if (e.target.id === 'create-event-form') {
      e.preventDefault();
      if (state.isSubmittingEvent) return;

      const title = document.getElementById('event-title')?.value.trim() || '';
      const location = document.getElementById('event-location')?.value.trim() || '';
      const dateVal = document.getElementById('event-date')?.value || '';
      const startVal = document.getElementById('event-start-time')?.value || '';
      const endVal = document.getElementById('event-end-time')?.value || '';
      const targetVal = document.getElementById('event-target')?.value || '';
      const description =
        document.getElementById('event-description')?.value.trim() || '';

      state.eventDraft = {
        title,
        location,
        date: dateVal,
        startTime: startVal,
        endTime: endVal,
        target: targetVal,
        description,
      };

      if (title.length < 2) {
        state.eventFormError = 'Event title is required (at least 2 characters).';
        renderShell();
        return;
      }
      if (!dateVal || !startVal || !endVal) {
        state.eventFormError = 'Please select a date, start time, and end time.';
        renderShell();
        return;
      }

      const startDate = new Date(`${dateVal}T${startVal}`);
      const endDate = new Date(`${dateVal}T${endVal}`);
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
        state.eventFormError = 'Invalid event date or time.';
        renderShell();
        return;
      }
      if (endDate.getTime() <= startDate.getTime()) {
        state.eventFormError = 'End time must be after start time.';
        renderShell();
        return;
      }

      let clubId = null;
      let classGroupId = null;
      if (targetVal.startsWith('club:')) {
        clubId = targetVal.slice(5);
      } else if (targetVal.startsWith('course:')) {
        classGroupId = targetVal.slice(7);
      }

      state.isSubmittingEvent = true;
      state.eventFormError = null;
      renderShell();
      try {
        const created = await window.DataService.createEvent({
          title,
          description,
          location,
          startTime: startDate.toISOString(),
          endTime: endDate.toISOString(),
          clubId,
          classGroupId,
        });
        state.events = [...state.events, created].sort(
          (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
        );
        state.showEventForm = false;
        state.eventDraft = null;
        showToast(`Event "${created.title}" added to the calendar.`);
      } catch (err) {
        state.eventFormError =
          err?.details?.[0]?.issue || err?.message || 'Unable to create event.';
      } finally {
        state.isSubmittingEvent = false;
        renderShell();
      }
      return;
    }

    if (e.target.id === 'post-composer-form') {
      e.preventDefault();
      const content = (state.newPostContent || '').trim();
      if (!content || state.isPublishingPost) return;

      state.isPublishingPost = true;
      renderShell();
      try {
        let attachments = [];
        if (state.postAttachmentFile) {
          const uploaded = await window.ApiClient.uploadFile(
            state.postAttachmentFile,
            'attachment'
          );
          attachments = [
            {
              type: state.postAttachmentFile.type.startsWith('image/')
                ? 'IMAGE'
                : 'DOCUMENT',
              url: uploaded.publicUrl,
              name: uploaded.fileName,
              sizeBytes: uploaded.sizeBytes,
            },
          ];
        }

        const created = await window.DataService.createPost({
          postType: state.newPostType,
          content,
          attachments,
        });
        state.posts = [created, ...state.posts];
        state.newPostContent = '';
        state.postAttachmentFile = null;
        if (state.feedFilter !== 'ALL' && state.feedFilter !== state.newPostType) {
          state.feedFilter = 'ALL';
        }
        showToast('Your post is live on the campus feed.');
      } catch (err) {
        showToast(err?.message || 'Failed to publish post.', true);
      } finally {
        state.isPublishingPost = false;
        renderShell();
      }
      return;
    }

    const commentPostId = e.target.getAttribute?.('data-comment-form');
    if (commentPostId && state.expandedComments[commentPostId]) {
      e.preventDefault();
      const entry = state.expandedComments[commentPostId];
      const text = (entry.draft || '').trim();
      if (!text || entry.submitting) return;

      entry.submitting = true;
      entry.error = null;
      renderShell();
      try {
        const created = await window.DataService.createPostComment(commentPostId, text);
        entry.items = [...entry.items, created];
        entry.draft = '';
        syncPostInLists(commentPostId, (p) => ({
          ...p,
          stats: {
            ...p.stats,
            commentsCount: (p.stats?.commentsCount || 0) + 1,
          },
        }));
      } catch (err) {
        entry.error = err?.message || 'Failed to send reply.';
      } finally {
        entry.submitting = false;
        renderShell();
      }
      return;
    }

    if (e.target.id === 'club-proposal-form') {
      e.preventDefault();
      if (state.isSubmittingClubProposal) return;

      const proposedName = document.getElementById('proposal-name')?.value.trim() || '';
      const category = document.getElementById('proposal-category')?.value.trim() || '';
      const description = document.getElementById('proposal-description')?.value.trim() || '';

      state.isSubmittingClubProposal = true;
      state.clubProposalError = null;
      renderShell();
      try {
        await window.DataService.proposeClub({
          proposedName,
          category,
          description,
        });
        state.showClubProposalForm = false;
        showToast('Club proposal submitted for Student Affairs review.');
      } catch (err) {
        state.clubProposalError =
          err?.details?.[0]?.issue || err?.message || 'Unable to submit club proposal.';
      } finally {
        state.isSubmittingClubProposal = false;
        renderShell();
      }
    }
  });

  document.addEventListener('DOMContentLoaded', bootstrapDashboard);
})();
