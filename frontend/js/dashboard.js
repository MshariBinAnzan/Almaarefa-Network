(function () {
  const { pluralize, formatShortDate, formatEventDate, escapeHtml } =
    window.Validators;

  const ACCEPTED_POST_FILE_ATTR =
    '.jpg,.jpeg,.png,.webp,.gif,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip';
  const ACCEPTED_AVATAR_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
  ];
  const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

  function parseInitialRoute() {
    const pathname = window.location.pathname || '/';
    const profileMatch = pathname.match(/^\/profile\/([^/]+)\/?$/i);
    if (profileMatch) {
      return {
        section: 'profile',
        profileUserId: decodeURIComponent(profileMatch[1]),
        groupId: null,
        groupSubtab: 'posts',
        clubId: null,
        clubSubtab: 'posts',
        roomType: null,
        roomId: null,
      };
    }
    if (/^\/profile\/?$/i.test(pathname)) {
      return {
        section: 'profile',
        profileUserId: null,
        groupId: null,
        groupSubtab: 'posts',
        clubId: null,
        clubSubtab: 'posts',
        roomType: null,
        roomId: null,
      };
    }
    const clubMatch = pathname.match(/^\/clubs\/([^/]+)\/?$/i);
    if (clubMatch) {
      const qs = new URLSearchParams(window.location.search);
      const sub = qs.get('subtab');
      return {
        section: 'club_detail',
        profileUserId: null,
        groupId: null,
        groupSubtab: 'posts',
        clubId: decodeURIComponent(clubMatch[1]),
        clubSubtab:
          sub === 'files' || sub === 'members' || sub === 'requests'
            ? sub
            : 'posts',
        roomType: null,
        roomId: null,
      };
    }
    if (/^\/clubs\/?$/i.test(pathname)) {
      return {
        section: 'clubs',
        profileUserId: null,
        groupId: null,
        groupSubtab: 'posts',
        clubId: null,
        clubSubtab: 'posts',
        roomType: null,
        roomId: null,
      };
    }

    const params = new URLSearchParams(window.location.search);
    const groupSub = params.get('subtab');
    return {
      section: params.get('tab') || 'feed',
      profileUserId: params.get('userId') || null,
      groupId: params.get('groupId') || null,
      groupSubtab:
        groupSub === 'files' || groupSub === 'members' ? groupSub : 'posts',
      clubId: params.get('clubId') || null,
      clubSubtab:
        groupSub === 'files' || groupSub === 'members' || groupSub === 'requests'
          ? groupSub
          : 'posts',
      roomType: params.get('roomType') || null,
      roomId: params.get('roomId') || null,
    };
  }

  const initialRoute = parseInitialRoute();

  const state = {
    user: window.AuthService.getCurrentUser(),
    activeSection: initialRoute.section,
    feedFilter: 'ALL',
    searchQuery: '',
    userSearch: {
      query: '',
      open: false,
      loading: false,
      results: [],
      error: null,
    },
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
    departments: [],
    classGroups: [],
    courseDetail: {
      groupId: initialRoute.groupId,
      group: null,
      subtab: initialRoute.groupSubtab || 'posts',
      posts: [],
      postsLoading: false,
      postsError: null,
      files: [],
      filesLoading: false,
      filesError: null,
      filesSearch: '',
      filesType: 'all',
      filesSource: 'all',
      members: [],
      membersLoading: false,
      newPostContent: '',
      newPostFiles: [],
      isPublishing: false,
    },
    clubs: [],
    clubDetail: {
      clubId: initialRoute.clubId,
      club: null,
      subtab: initialRoute.clubSubtab || 'posts',
      posts: [],
      postsLoading: false,
      postsError: null,
      files: [],
      filesLoading: false,
      filesError: null,
      filesSearch: '',
      filesType: 'all',
      filesSource: 'all',
      members: [],
      membersLoading: false,
      joinRequests: [],
      joinRequestsLoading: false,
      joinRequestsError: null,
      events: [],
      newPostContent: '',
      newPostType: 'CLUB_EVENT',
      newPostFiles: [],
      isPublishing: false,
    },
    events: [],
    reportedPostIds: new Set(),
    expandedComments: {},
    chat: {
      roomType: initialRoute.roomType,
      roomId: initialRoute.roomId,
      room: null,
      messages: [],
      loading: false,
      error: null,
      errorCode: null,
      draft: '',
      pendingFiles: [],
      sending: false,
      status: 'disconnected',
    },
    profileView: {
      userId: initialRoute.profileUserId,
      profile: null,
      posts: [],
      loading: false,
      error: null,
      followBusy: false,
      avatarBusy: false,
      selectedDepartmentId: null,
      majorBusy: false,
      majorError: null,
    },
    showEventForm: false,
    isSubmittingEvent: false,
    eventFormError: null,
    eventDraft: null,
    deleteOwnPostModal: null,
    editPostModal: null, // { postId, content, postType, attachments, newFiles, error, submitting }
    adminDeleteModal: null,
    filePreviewModal: null,
    showClubProposalForm: false,
    isSubmittingClubProposal: false,
    clubProposalError: null,
    adminReports: [],
    adminClubRequests: [],
    adminClubRequestsLoading: false,
    adminClubRequestNotes: {},
    confirmingDeleteReportId: null,
    busyIds: new Set(),
  };

  let toastTimer = null;
  let userSearchTimer = null;
  let userSearchSeq = 0;
  let courseFilesTimer = null;
  let clubFilesTimer = null;
  let chatSubscription = null;

  function getCurrentUserId() {
    return state.user?.userId || state.user?.id || null;
  }

  function isOwnPost(post) {
    const uid = getCurrentUserId();
    const authorId = post?.author?.userId || post?.authorId || null;
    return Boolean(uid && authorId && uid === authorId);
  }

  function canManagePostClub(post) {
    if (!post?.clubId) return false;
    if (state.user?.role === 'ADMIN') return true;
    if (state.clubDetail.clubId === post.clubId && state.clubDetail.club) {
      return Boolean(state.clubDetail.club.canManage);
    }
    const club = state.clubs.find((c) => c.clubId === post.clubId);
    return Boolean(club?.canManage);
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

  function formatFullDate(iso) {
    return new Date(iso).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }

  function formatCourseGroupTitle(g) {
    const raw = String(g?.title || g?.courseName || '').trim();
    const cleaned = raw
      .replace(/\s*\((?:Fall|Spring|Summer|Winter)?\s*\d{4}\)\s*$/i, '')
      .trim();
    if (cleaned) return cleaned;
    if (g?.courseCode && g?.courseName) {
      return `${g.courseCode} - ${g.courseName}`;
    }
    return g?.courseName || raw || 'Course Group';
  }

  function formatFileSize(bytes) {
    const n = Number(bytes || 0);
    if (!n) return '';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function getFileMeta(name, mimeType, attachmentType) {
    const lowerName = (name || '').toLowerCase();
    const lowerMime = (mimeType || '').toLowerCase();
    if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
      return {
        label: 'PDF',
        icon: 'file-text',
        badgeCls: 'bg-red-50 text-red-700 border-red-200',
        isPdf: true,
        isImage: false,
      };
    }
    if (
      attachmentType === 'IMAGE' ||
      lowerMime.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif)$/i.test(lowerName)
    ) {
      return {
        label: 'IMAGE',
        icon: 'image',
        badgeCls: 'bg-teal-50 text-teal-700 border-teal-200',
        isPdf: false,
        isImage: true,
      };
    }
    if (/\.(docx?)$/i.test(lowerName) || lowerMime.includes('word')) {
      return {
        label: 'DOCX',
        icon: 'file-text',
        badgeCls: 'bg-blue-50 text-blue-700 border-blue-200',
        isPdf: false,
        isImage: false,
      };
    }
    if (/\.(pptx?)$/i.test(lowerName) || lowerMime.includes('presentation')) {
      return {
        label: 'PPTX',
        icon: 'presentation',
        badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
        isPdf: false,
        isImage: false,
      };
    }
    return {
      label: 'FILE',
      icon: 'file',
      badgeCls: 'bg-slate-100 text-slate-700 border-line',
      isPdf: false,
      isImage: false,
    };
  }

  function isProtectedFileUrl(url, visibility) {
    if (visibility === 'CLUB_PRIVATE') return true;
    const raw = String(url || '');
    return (
      /\/api\/v1\/clubs\/[^/]+\/files\/[^/]+\/download/i.test(raw) ||
      /\/api\/v1\/uploads\/private\//i.test(raw)
    );
  }

  function closeFilePreviewModal() {
    if (state.filePreviewModal?.blobUrl) {
      try {
        URL.revokeObjectURL(state.filePreviewModal.blobUrl);
      } catch {
        // Ignore URL revoke failures
      }
    }
    state.filePreviewModal = null;
  }

  async function openFilePreview({ name, url, mimeType, attachmentType, visibility }) {
    closeFilePreviewModal();
    const needsAuth = isProtectedFileUrl(url, visibility);
    state.filePreviewModal = {
      name: name || 'Attachment',
      url: url || '',
      mimeType: mimeType || '',
      attachmentType: attachmentType || 'DOCUMENT',
      visibility: visibility || 'PUBLIC',
      loading: needsAuth,
      error: null,
      blobUrl: null,
    };
    renderModal();

    if (!needsAuth) return;

    try {
      const res = await window.ApiClient.fetchAuthorizedBlob(url);
      if (!state.filePreviewModal || state.filePreviewModal.url !== url) {
        URL.revokeObjectURL(res.blobUrl);
        return;
      }
      state.filePreviewModal.blobUrl = res.blobUrl;
      state.filePreviewModal.loading = false;
      renderModal();
    } catch (err) {
      if (!state.filePreviewModal || state.filePreviewModal.url !== url) return;
      state.filePreviewModal.loading = false;
      state.filePreviewModal.error = err?.message || 'You do not have permission to preview this file.';
      renderModal();
    }
  }

  async function triggerProtectedDownload({ url, fileName, visibility }) {
    if (!url) return;
    if (!isProtectedFileUrl(url, visibility)) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      const downloadUrl = url.includes('download=')
        ? url
        : `${url}${url.includes('?') ? '&' : '?'}download=1`;
      const res = await window.ApiClient.fetchAuthorizedBlob(downloadUrl);
      const a = document.createElement('a');
      a.href = res.blobUrl;
      a.download = fileName || 'club-file';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => {
        try {
          URL.revokeObjectURL(res.blobUrl);
        } catch {
          // Ignore revoke failure
        }
      }, 4000);
    } catch (err) {
      showToast(err?.message || 'Unable to download this file.', true);
    }
  }

  function renderUserAvatar(userLike, size = 'card', extraClass = '') {
    const profile = userLike?.profile || userLike || {};
    return window.UserAvatar.render({
      fullName: profile.fullName || userLike?.fullName || 'Student',
      avatarUrl: profile.avatarUrl ?? userLike?.avatarUrl ?? null,
      departmentCode:
        profile.departmentCode ||
        profile.department?.code ||
        userLike?.departmentCode ||
        userLike?.department?.code ||
        null,
      departmentName:
        profile.departmentName ||
        profile.department?.name ||
        userLike?.departmentName ||
        userLike?.department?.name ||
        null,
      size,
      extraClass,
    });
  }

  function syncCurrentUserAvatar(newAvatarUrl) {
    const myId = getCurrentUserId();
    if (state.user) {
      state.user = {
        ...state.user,
        profile: {
          ...(state.user.profile || {}),
          avatarUrl: newAvatarUrl,
        },
      };
      try {
        localStorage.setItem(
          window.ApiClient.TOKEN_KEYS.USER,
          JSON.stringify(state.user)
        );
      } catch {
        // Ignore storage errors
      }
    }

    if (state.profileView.profile && state.profileView.profile.userId === myId) {
      state.profileView.profile = {
        ...state.profileView.profile,
        avatarUrl: newAvatarUrl,
      };
    }

    const updatePostAuthor = (p) =>
      p.author?.userId === myId
        ? { ...p, author: { ...p.author, avatarUrl: newAvatarUrl } }
        : p;

    state.posts = state.posts.map(updatePostAuthor);
    state.bookmarks = state.bookmarks.map(updatePostAuthor);
    state.courseDetail.posts = state.courseDetail.posts.map(updatePostAuthor);
    state.clubDetail.posts = state.clubDetail.posts.map(updatePostAuthor);
    state.profileView.posts = state.profileView.posts.map(updatePostAuthor);

    const updateMember = (m) =>
      m.userId === myId ? { ...m, avatarUrl: newAvatarUrl } : m;
    state.courseDetail.members = state.courseDetail.members.map(updateMember);
    state.clubDetail.members = state.clubDetail.members.map(updateMember);

    const updateFileUploader = (f) =>
      f.uploader?.userId === myId
        ? { ...f, uploader: { ...f.uploader, avatarUrl: newAvatarUrl } }
        : f;
    state.courseDetail.files = state.courseDetail.files.map(updateFileUploader);
    state.clubDetail.files = state.clubDetail.files.map(updateFileUploader);

    Object.keys(state.expandedComments).forEach((pid) => {
      const entry = state.expandedComments[pid];
      if (entry?.items?.length) {
        entry.items = entry.items.map((c) =>
          c.author?.userId === myId
            ? { ...c, author: { ...c.author, avatarUrl: newAvatarUrl } }
            : c
        );
      }
    });
  }

  function syncCurrentUserMajor(updatedProfile) {
    const myId = getCurrentUserId();
    const deptId = updatedProfile?.departmentId ?? updatedProfile?.department?.departmentId ?? null;
    const deptName = updatedProfile?.department?.name ?? null;
    const deptCode = updatedProfile?.departmentCode ?? updatedProfile?.department?.code ?? null;

    if (state.user) {
      state.user = {
        ...state.user,
        profile: {
          ...(state.user.profile || {}),
          departmentId: deptId,
          departmentName: deptName,
          departmentCode: deptCode,
        },
      };
      try {
        localStorage.setItem(
          window.ApiClient.TOKEN_KEYS.USER,
          JSON.stringify(state.user)
        );
      } catch {
        // Ignore storage errors
      }
    }

    const updatePostAuthorDept = (p) =>
      p.author?.userId === myId
        ? {
            ...p,
            author: {
              ...p.author,
              departmentName: deptName || 'Almaarefa University',
              departmentCode: deptCode,
            },
          }
        : p;

    state.posts = state.posts.map(updatePostAuthorDept);
    state.bookmarks = state.bookmarks.map(updatePostAuthorDept);
    state.courseDetail.posts = state.courseDetail.posts.map(updatePostAuthorDept);
    state.clubDetail.posts = state.clubDetail.posts.map(updatePostAuthorDept);
    state.profileView.posts = state.profileView.posts.map(updatePostAuthorDept);
  }

  function getTodayDateValue() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function updateBrowserUrl(url, replace = false) {
    if (replace) {
      window.history.replaceState(null, '', url);
    } else {
      window.history.pushState(null, '', url);
    }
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
      { id: 'profile', label: 'My Profile', icon: 'user' },
    ];
    if (state.user?.role === 'ADMIN') {
      items.push({ id: 'admin', label: 'Moderation Panel', icon: 'shield-alert' });
    }
    return items;
  }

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
                const major = u.department?.name || 'Almaarefa University';
                const yearText = u.academicYear ? ` · Year ${u.academicYear}` : '';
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
                        <span class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(u.fullName)}</span>
                        ${
                          u.isVerified
                            ? '<i data-lucide="check-circle-2" class="w-3.5 h-3.5 text-brand-600 shrink-0"></i>'
                            : ''
                        }
                      </div>
                      <p class="text-xs text-slate-500 truncate">
                        @${escapeHtml(u.username)} · ${escapeHtml(major)}${escapeHtml(yearText)}
                      </p>
                    </div>
                    <i data-lucide="chevron-right" class="w-4 h-4 text-slate-400 shrink-0"></i>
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
          <i data-lucide="arrow-right" class="w-3.5 h-3.5 shrink-0"></i>
        </button>
      </div>
    `;
    if (window.lucide) {
      window.lucide.createIcons({ nodes: [dropdown] });
    }
  }

  function renderShell() {
    const { user } = state;
    if (!user) return;

    if (state.activeSection === 'admin' && user.role !== 'ADMIN') {
      state.activeSection = 'feed';
    }

    const navUser = document.getElementById('navbar-user');
    if (navUser) {
      const myId = getCurrentUserId();
      const fullName = user.profile?.fullName || user.universityEmail;
      const deptName =
        user.profile?.departmentName ||
        user.profile?.department?.name ||
        user.universityEmail;
      navUser.innerHTML = `
        <a
          href="/profile/${escapeHtml(myId || '')}"
          data-open-profile="${escapeHtml(myId || '')}"
          class="group flex items-center gap-2.5 cursor-pointer rounded-xl px-1.5 py-1 hover:bg-surface-2 transition-colors"
          title="View your profile"
        >
          <div class="text-end hidden sm:block">
            <div class="flex items-center justify-end gap-1 font-semibold">
              <span class="text-sm text-slate-900 group-hover:text-brand-700 group-hover:underline">${escapeHtml(fullName)}</span>
              <i data-lucide="check-circle-2" class="w-4 h-4 text-brand-600 shrink-0" title="Verified Student"></i>
            </div>
            <div class="flex items-center justify-end gap-1.5 text-xs text-slate-500">
              <span>${escapeHtml(deptName)}</span>
              <span class="px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded font-medium text-[10px]">${escapeHtml(user.role)}</span>
            </div>
          </div>
          ${renderUserAvatar(user, 'md', 'group-hover:ring-2 group-hover:ring-brand-500/40 transition')}
        </a>
        <button type="button" id="logout-btn" title="Sign out" aria-label="Sign out" class="p-2 font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer">
          <i data-lucide="log-out" class="w-4 h-4"></i>
        </button>
      `;
    }

    const trustStatus = document.getElementById('trust-card-status');
    if (trustStatus) {
      trustStatus.textContent = 'Status: Verified Student';
    }

    const navItems = getNavItems();
    const myId = getCurrentUserId();
    const isViewingOwnProfile =
      state.activeSection === 'profile' &&
      (!state.profileView.userId || state.profileView.userId === myId);

    const desktopNav = document.getElementById('desktop-nav');
    if (desktopNav) {
      desktopNav.innerHTML = navItems
        .map((item) => {
          const isActive =
            item.id === 'profile'
              ? isViewingOwnProfile
              : state.activeSection === item.id ||
                (state.activeSection === 'course_detail' && item.id === 'courses') ||
                (state.activeSection === 'club_detail' && item.id === 'clubs') ||
                (state.activeSection === 'chat' &&
                  ((state.chat.roomType === 'course' && item.id === 'courses') ||
                    (state.chat.roomType === 'club' && item.id === 'clubs')));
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
            item.id === 'profile'
              ? isViewingOwnProfile
              : state.activeSection === item.id ||
                (state.activeSection === 'course_detail' && item.id === 'courses') ||
                (state.activeSection === 'club_detail' && item.id === 'clubs') ||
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
    else if (state.activeSection === 'course_detail') main.innerHTML = renderCourseDetailSection();
    else if (state.activeSection === 'clubs') main.innerHTML = renderClubsSection();
    else if (state.activeSection === 'club_detail') main.innerHTML = renderClubDetailSection();
    else if (state.activeSection === 'chat') main.innerHTML = renderChatSection();
    else if (state.activeSection === 'calendar') main.innerHTML = renderCalendarSection();
    else if (state.activeSection === 'profile') main.innerHTML = renderProfileSection();
    else if (state.activeSection === 'admin') main.innerHTML = renderAdminSection();
  }

  function renderModal() {
    const container = document.getElementById('modal-container');
    if (!container) return;

    if (state.filePreviewModal) {
      const f = state.filePreviewModal;
      const meta = getFileMeta(f.name, f.mimeType, f.attachmentType);
      const isProtected = isProtectedFileUrl(f.url, f.visibility);
      const viewUrl = f.blobUrl || f.url;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4" data-modal-backdrop>
          <div role="dialog" aria-modal="true" aria-labelledby="file-preview-title" class="w-full max-w-4xl bg-surface-1 rounded-2xl border border-line shadow-xl overflow-hidden flex flex-col max-h-[90dvh]">
            <div class="px-5 py-3.5 border-b border-line flex items-center justify-between gap-3">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeCls} shrink-0">${meta.label}</span>
                ${
                  isProtected
                    ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-200 shrink-0"><i data-lucide="lock" class="w-3 h-3"></i>Members Only</span>`
                    : ''
                }
                <h2 id="file-preview-title" class="text-sm font-bold text-slate-900 truncate">${escapeHtml(f.name)}</h2>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                ${
                  !isProtected || f.blobUrl
                    ? `<a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:bg-surface-2 border border-line px-3 min-h-8 rounded-lg">
                        <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                        <span>Open tab</span>
                      </a>`
                    : ''
                }
                ${
                  isProtected
                    ? `<button type="button" data-download-file data-file-url="${escapeHtml(f.url)}" data-file-name="${escapeHtml(f.name)}" data-file-visibility="${escapeHtml(f.visibility || 'CLUB_PRIVATE')}" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-3 min-h-8 rounded-lg cursor-pointer">
                        <i data-lucide="download" class="w-3.5 h-3.5"></i>
                        <span>Download</span>
                      </button>`
                    : `<a href="${escapeHtml(f.url)}" download="${escapeHtml(f.name)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-3 min-h-8 rounded-lg">
                        <i data-lucide="download" class="w-3.5 h-3.5"></i>
                        <span>Download</span>
                      </a>`
                }
                <button type="button" data-close-modal aria-label="Close preview" class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-surface-2 cursor-pointer">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
            <div class="flex-1 bg-surface-2 p-4 overflow-auto flex items-center justify-center min-h-[360px]">
              ${
                f.loading
                  ? `<div class="text-center space-y-2 p-8">
                      <div class="w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
                      <p class="text-xs text-slate-600">Loading protected file preview…</p>
                    </div>`
                  : f.error
                  ? `<div class="text-center space-y-2 p-8 max-w-md">
                      <i data-lucide="lock" class="w-10 h-10 text-red-600 mx-auto"></i>
                      <p class="text-sm font-bold text-slate-900">Access Restricted</p>
                      <p class="text-xs text-slate-600">${escapeHtml(f.error)}</p>
                    </div>`
                  : meta.isImage
                  ? `<img src="${escapeHtml(viewUrl)}" alt="${escapeHtml(f.name)}" class="max-w-full max-h-[72dvh] rounded-lg object-contain shadow-sm" />`
                  : meta.isPdf
                  ? `<iframe src="${escapeHtml(viewUrl)}" title="${escapeHtml(f.name)}" class="w-full h-[72dvh] rounded-lg border border-line bg-white"></iframe>`
                  : `<div class="text-center space-y-3 p-8">
                      <i data-lucide="file-text" class="w-12 h-12 text-brand-600 mx-auto"></i>
                      <p class="text-sm font-semibold text-slate-900">${escapeHtml(f.name)}</p>
                      <p class="text-xs text-slate-600">Preview is not available for this format. Download or open it directly.</p>
                      ${
                        isProtected
                          ? `<button type="button" data-download-file data-file-url="${escapeHtml(f.url)}" data-file-name="${escapeHtml(f.name)}" data-file-visibility="${escapeHtml(f.visibility || 'CLUB_PRIVATE')}" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-4 min-h-9 rounded-lg cursor-pointer">
                              <i data-lucide="download" class="w-4 h-4"></i>
                              <span>Download File</span>
                            </button>`
                          : `<a href="${escapeHtml(f.url)}" download="${escapeHtml(f.name)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-4 min-h-9 rounded-lg">
                              <i data-lucide="download" class="w-4 h-4"></i>
                              <span>Download File</span>
                            </a>`
                      }
                    </div>`
              }
            </div>
          </div>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    if (state.editPostModal) {
      const m = state.editPostModal;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" data-modal-backdrop>
          <form id="edit-post-modal-form" role="dialog" aria-modal="true" aria-labelledby="edit-post-modal-title" class="w-full max-w-lg bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-center justify-between gap-2">
              <h2 id="edit-post-modal-title" class="text-base font-bold text-slate-900">Edit Post</h2>
              <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-surface-2 cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>
            ${
              m.error
                ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
                : ''
            }
            <div>
              <label for="edit-post-content" class="block text-xs font-semibold text-slate-700 mb-1">Post Content</label>
              <textarea id="edit-post-content" rows="4" required maxlength="10000" class="w-full px-3.5 py-2.5 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none resize-y">${escapeHtml(m.content || '')}</textarea>
            </div>
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-700">Attachments</span>
                <label for="edit-post-files-input" class="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline cursor-pointer">
                  <i data-lucide="paperclip" class="w-3.5 h-3.5"></i>
                  <span>Add PDF / Files</span>
                  <input id="edit-post-files-input" type="file" multiple accept="${ACCEPTED_POST_FILE_ATTR}" class="sr-only" />
                </label>
              </div>
              ${
                m.attachments.length || m.newFiles.length
                  ? `<ul class="flex flex-wrap gap-2">
                      ${m.attachments
                        .map(
                          (att, idx) => `
                        <li class="inline-flex items-center gap-1.5 text-xs bg-surface-2 border border-line px-2.5 py-1 rounded-lg">
                          <i data-lucide="file-text" class="w-3.5 h-3.5 text-brand-600"></i>
                          <span class="truncate max-w-[180px]">${escapeHtml(att.name)}</span>
                          <button type="button" data-remove-edit-att="${idx}" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove attachment">
                            <i data-lucide="x" class="w-3.5 h-3.5"></i>
                          </button>
                        </li>
                      `
                        )
                        .join('')}
                      ${m.newFiles
                        .map(
                          (f, idx) => `
                        <li class="inline-flex items-center gap-1.5 text-xs bg-brand-50 border border-brand-200 px-2.5 py-1 rounded-lg">
                          <i data-lucide="upload" class="w-3.5 h-3.5 text-brand-700"></i>
                          <span class="truncate max-w-[180px]">${escapeHtml(f.name)}</span>
                          <button type="button" data-remove-edit-newfile="${idx}" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove file">
                            <i data-lucide="x" class="w-3.5 h-3.5"></i>
                          </button>
                        </li>
                      `
                        )
                        .join('')}
                    </ul>`
                  : `<p class="text-xs text-slate-500">No files attached.</p>`
              }
            </div>
            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                Cancel
              </button>
              <button type="submit" ${m.submitting ? 'disabled' : ''} class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                ${m.submitting ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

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
                <h2 id="delete-own-modal-title" class="text-base font-bold text-slate-900">Delete post?</h2>
                <p class="text-xs text-slate-600 mt-1">This will permanently remove this post from the feed, files list, and bookmarks.</p>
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

  function buildCommentTree(items) {
    const byId = new Map();
    const roots = [];
    (items || []).forEach((c) => {
      byId.set(c.commentId, { ...c, replies: [] });
    });
    byId.forEach((node) => {
      const parentId = node.parentCommentId || null;
      if (parentId && byId.has(parentId)) {
        byId.get(parentId).replies.push(node);
      } else {
        roots.push(node);
      }
    });
    return roots;
  }

  function renderCommentNode(postId, c, entry, depth = 0) {
    const isReplyingHere = entry.replyToCommentId === c.commentId;
    const replyDraft = (entry.replyDrafts && entry.replyDrafts[c.commentId]) || '';
    const isSubmittingThis = entry.submittingParentId === c.commentId;
    const childIndentCls =
      depth < 4 ? 'ms-4 sm:ms-6 ps-3 border-s-2 border-brand-200/80' : 'ms-2 ps-2.5 border-s-2 border-brand-200/60';

    return `
      <li class="space-y-2">
        <div class="p-2.5 rounded-lg bg-surface-2 border border-line text-xs space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <a href="/profile/${escapeHtml(c.author?.userId || '')}" data-open-profile="${escapeHtml(c.author?.userId || '')}" class="group inline-flex items-center gap-2 cursor-pointer">
              ${renderUserAvatar(c.author, 'xs', 'group-hover:ring-2 group-hover:ring-brand-500/40 transition')}
              <span class="font-semibold text-slate-900 group-hover:text-brand-700 group-hover:underline">${escapeHtml(c.author?.fullName || 'Student')}</span>
            </a>
            <span class="text-[11px] text-slate-500">${formatShortDate(c.createdAt)}</span>
          </div>
          <p class="text-slate-700 whitespace-pre-line ps-8 break-words">${escapeHtml(c.content)}</p>
          <div class="ps-8 pt-0.5 flex items-center gap-3">
            <button
              type="button"
              data-reply-to-comment="${escapeHtml(c.commentId)}"
              data-post-id="${escapeHtml(postId)}"
              class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-brand-700 transition-colors cursor-pointer"
            >
              <i data-lucide="corner-down-right" class="w-3 h-3"></i>
              <span>${isReplyingHere ? 'Cancel reply' : 'Reply'}</span>
            </button>
            ${
              c.replies.length > 0
                ? `<span class="text-[11px] text-slate-400">${pluralize(c.replies.length, 'reply', 'replies')}</span>`
                : ''
            }
          </div>
          ${
            isReplyingHere
              ? `<form
                  data-nested-reply-form="${escapeHtml(postId)}"
                  data-parent-comment-id="${escapeHtml(c.commentId)}"
                  class="ps-8 pt-2 space-y-1.5"
                >
                  <div class="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Replying to <strong class="text-slate-800">${escapeHtml(c.author?.fullName || 'Student')}</strong></span>
                    <button
                      type="button"
                      data-cancel-nested-reply="${escapeHtml(postId)}"
                      class="text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div class="flex items-center gap-2">
                    <input
                      type="text"
                      data-nested-reply-input="${escapeHtml(c.commentId)}"
                      data-post-id="${escapeHtml(postId)}"
                      value="${escapeHtml(replyDraft)}"
                      placeholder="Write a reply to ${escapeHtml(c.author?.fullName || 'Student')}…"
                      class="flex-1 text-xs bg-surface-1 border border-line rounded-lg px-3 py-1.5 focus:border-brand-500 outline-none"
                    />
                    <button
                      type="submit"
                      ${isSubmittingThis ? 'disabled' : ''}
                      class="bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-xs font-semibold px-3 min-h-8 rounded-lg cursor-pointer shrink-0"
                    >
                      ${isSubmittingThis ? 'Sending…' : 'Reply'}
                    </button>
                  </div>
                </form>`
              : ''
          }
        </div>
        ${
          c.replies.length > 0
            ? `<ul class="space-y-2 ${childIndentCls}">
                ${c.replies.map((child) => renderCommentNode(postId, child, entry, depth + 1)).join('')}
              </ul>`
            : ''
        }
      </li>
    `;
  }

  function renderCommentsBlock(postId) {
    const entry = state.expandedComments[postId];
    if (!entry) return '';

    const commentTree = buildCommentTree(entry.items);

    return `
      <div class="pt-3 border-t border-line space-y-3">
        ${
          entry.loading
            ? `<p class="text-xs text-slate-500">Loading replies…</p>`
            : entry.error
            ? `<p class="text-xs text-red-700">${escapeHtml(entry.error)}</p>`
            : commentTree.length === 0
            ? `<p class="text-xs text-slate-500">No replies yet. Be the first to reply!</p>`
            : `<ul class="space-y-2.5">
                ${commentTree.map((c) => renderCommentNode(postId, c, entry, 0)).join('')}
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

  function renderAttachmentCard(att) {
    const meta = getFileMeta(att.name, att.mimeType, att.type);
    const sizeText = formatFileSize(att.sizeBytes);
    return `
      <li class="rounded-xl bg-surface-2 border border-line overflow-hidden">
        ${
          meta.isImage
            ? `<div class="border-b border-line bg-surface-0/40 max-h-72 overflow-hidden flex items-center justify-center">
                <img src="${escapeHtml(att.url)}" alt="${escapeHtml(att.name)}" class="max-h-72 w-auto object-contain" />
              </div>`
            : ''
        }
        <div class="flex items-center justify-between gap-3 p-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${meta.badgeCls}">
              <i data-lucide="${meta.icon}" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="text-xs font-semibold text-slate-900 truncate">${escapeHtml(att.name)}</div>
              <div class="flex items-center gap-2 text-[11px] text-slate-500">
                <span class="font-semibold">${meta.label}</span>
                ${sizeText ? `<span>· ${sizeText}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${
              meta.isPdf || meta.isImage
                ? `<button
                    type="button"
                    data-preview-file
                    data-file-name="${escapeHtml(att.name)}"
                    data-file-url="${escapeHtml(att.url)}"
                    data-file-mime="${escapeHtml(att.mimeType || '')}"
                    data-file-type="${escapeHtml(att.type || '')}"
                    class="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-brand-700 hover:bg-surface-1 border border-line px-2.5 min-h-8 rounded-md transition-colors cursor-pointer"
                  >
                    <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                    <span>Preview</span>
                  </button>`
                : ''
            }
            <a
              href="${escapeHtml(att.url)}"
              download="${escapeHtml(att.name)}"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 px-2.5 min-h-8 rounded-md transition-colors cursor-pointer"
            >
              <i data-lucide="download" class="w-3.5 h-3.5"></i>
              <span>Download</span>
            </a>
          </div>
        </div>
      </li>
    `;
  }

  function renderPostCard(post, options = {}) {
    const meta = POST_TYPE_META[post.postType] || POST_TYPE_META.GENERAL;
    const isReported = state.reportedPostIds.has(post.postId);
    const authorId = post.author?.userId || post.authorId || '';
    const authorName = post.author?.fullName || 'Almaarefa Student';
    const ownPost = isOwnPost(post);
    const isAdmin = state.user?.role === 'ADMIN';
    const clubManager = Boolean(options.canManageClub || canManagePostClub(post));
    const canEditPost = post.clubId ? clubManager : ownPost || isAdmin;
    const canDirectDelete = post.clubId ? clubManager : ownPost;
    const bookmarked = isPostBookmarked(post);

    return `
      <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3.5">
        <div class="flex items-start justify-between gap-3">
          <a
            href="/profile/${escapeHtml(authorId)}"
            data-open-profile="${escapeHtml(authorId)}"
            class="group flex items-center gap-3 min-w-0 cursor-pointer rounded-xl -m-1 p-1 hover:bg-surface-2/70 transition-colors"
          >
            ${renderUserAvatar(post.author, 'card', 'group-hover:ring-2 group-hover:ring-brand-500/40 transition')}
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-x-1.5">
                <h2 class="text-sm font-bold text-slate-900 group-hover:text-brand-700 group-hover:underline transition-colors">${escapeHtml(authorName)}</h2>
                ${post.author?.isVerified ? '<i data-lucide="check-circle-2" class="w-4 h-4 text-brand-600 icon-bold"></i>' : ''}
                <span class="text-xs text-slate-500">@${escapeHtml(post.author?.username || 'student')}</span>
              </div>
              <p class="text-xs text-slate-500">
                ${escapeHtml(post.author?.departmentName || 'Almaarefa University')} · ${formatShortDate(post.createdAt)}
              </p>
            </div>
          </a>
          <span class="text-[11px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${meta.cls}">
            ${meta.label}
          </span>
        </div>

        <p class="text-sm text-slate-800 leading-relaxed whitespace-pre-line break-words">${escapeHtml(post.content)}</p>

        ${
          post.attachments?.length
            ? `<ul class="space-y-2 pt-1">
                ${post.attachments.map((att) => renderAttachmentCard(att)).join('')}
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
              canEditPost
                ? `<button type="button" data-ask-edit-post="${post.postId}" class="inline-flex items-center gap-1.5 font-medium px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer text-slate-500 hover:text-brand-700 hover:bg-brand-50">
                    <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                    <span>Edit</span>
                  </button>`
                : ''
            }
            ${
              canDirectDelete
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
            <form id="post-composer-form">
              <div class="flex items-start gap-3">
                ${renderUserAvatar(user, 'card')}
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
                        <input id="post-attachment-input" type="file" accept="${ACCEPTED_POST_FILE_ATTR}" class="sr-only" />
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
          </div>

          ${
            state.searchQuery
              ? `<div class="bg-surface-1 rounded-xl border border-line px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span>Showing posts matching <strong class="text-slate-900">“${escapeHtml(state.searchQuery)}”</strong></span>
                  <button type="button" id="clear-post-search-btn" class="font-semibold text-brand-700 hover:underline cursor-pointer">Clear search</button>
                </div>`
              : ''
          }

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
                      <li class="p-3 rounded-lg bg-surface-2 border border-line space-y-2">
                        <div class="flex items-start justify-between gap-2">
                          <button type="button" data-open-course="${g.groupId}" data-course-subtab="posts" class="min-w-0 text-start group cursor-pointer">
                            <span class="text-[11px] font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded">${escapeHtml(g.courseCode || '')}</span>
                            <h3 class="text-xs font-semibold text-slate-900 group-hover:text-brand-700 group-hover:underline mt-1 truncate">${escapeHtml(g.courseName || formatCourseGroupTitle(g))}</h3>
                            <p class="text-[11px] text-slate-500">${pluralize(g.membersCount || 0, 'student')}</p>
                          </button>
                          <button type="button" data-open-course="${g.groupId}" data-course-subtab="files" title="Open Course Files" class="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-line bg-surface-1 hover:bg-brand-50 text-slate-700 hover:text-brand-700 cursor-pointer shrink-0">
                            <i data-lucide="folder-open" class="w-3 h-3"></i>
                            <span>Files (${g.filesCount || 0})</span>
                          </button>
                        </div>
                        <div class="flex items-center justify-end gap-1.5">
                          ${
                            g.isMember
                              ? `<button type="button" data-open-chat="course" data-room-id="${g.groupId}" title="Open course chat" class="inline-flex items-center justify-center gap-1 font-semibold rounded-md border border-line bg-surface-1 hover:bg-brand-50 text-brand-700 text-xs px-2.5 min-h-8 cursor-pointer">
                                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                                  <span>Chat</span>
                                </button>`
                              : ''
                          }
                          <button type="button" data-toggle-group="${g.groupId}" ${state.busyIds.has(`group-${g.groupId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-md border text-xs px-3 min-h-8 shrink-0 cursor-pointer disabled:opacity-60 transition-colors ${
                            g.isMember
                              ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                              : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                          }">
                            ${g.isMember ? 'Leave' : 'Join'}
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
                          <span class="text-[11px] text-slate-500">${pluralize(ev.goingCount || 0, 'student')} going</span>
                          <button type="button" data-toggle-event="${ev.eventId}" aria-pressed="${Boolean(ev.isGoing)}" ${state.busyIds.has(`event-${ev.eventId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-md border text-xs px-3 min-h-9 shrink-0 cursor-pointer disabled:opacity-60 ${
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

  function renderFilesBrowser({
    files,
    loading,
    error,
    searchValue,
    typeValue,
    searchInputId,
    typeAttrName,
    sourceValue = 'all',
    sourceAttrName = null,
    canViewPrivateFiles = false,
    isClubBrowser = false,
    emptyActionAttr,
    emptyHint,
  }) {
    const typePills = [
      { id: 'all', label: 'All Types' },
      { id: 'pdf', label: 'PDFs' },
      { id: 'document', label: 'Documents' },
      { id: 'image', label: 'Images' },
    ];
    const sourcePills = [
      { id: 'all', label: 'All Sources' },
      { id: 'post', label: 'Public Posts' },
      { id: 'chat', label: 'Private Chat' },
    ];

    return `
      <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="relative flex-1 max-w-sm">
            <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            <input
              id="${searchInputId}"
              type="search"
              value="${escapeHtml(searchValue)}"
              placeholder="Search PDFs, slides, or uploader…"
              class="w-full ps-9 pe-3 py-2 text-xs bg-surface-2 border border-line rounded-lg focus:bg-surface-1 focus:border-brand-500 outline-none"
            />
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            ${typePills
              .map(
                (t) => `
              <button
                type="button"
                ${typeAttrName}="${t.id}"
                class="px-3 min-h-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  typeValue === t.id
                    ? 'bg-brand-700 text-inverse'
                    : 'bg-surface-2 text-slate-600 hover:text-slate-900 border border-line'
                }"
              >
                ${t.label}
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        ${
          isClubBrowser && sourceAttrName && canViewPrivateFiles
            ? `<div class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-line/70">
                <span class="text-[11px] font-semibold text-slate-500 me-1">Source:</span>
                ${sourcePills
                  .map(
                    (s) => `
                  <button
                    type="button"
                    ${sourceAttrName}="${s.id}"
                    class="px-2.5 min-h-7 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      sourceValue === s.id
                        ? 'bg-slate-800 text-white'
                        : 'bg-surface-2 text-slate-600 hover:text-slate-900 border border-line'
                    }"
                  >
                    ${s.label}
                  </button>
                `
                  )
                  .join('')}
              </div>`
            : isClubBrowser && !canViewPrivateFiles
            ? `<div class="flex items-center gap-2 text-[11px] text-slate-600 bg-surface-2 border border-line rounded-lg px-3 py-2">
                <i data-lucide="lock" class="w-3.5 h-3.5 text-slate-500 shrink-0"></i>
                <span>Showing files attached to public club posts. Join this club to access private club chat files.</span>
              </div>`
            : ''
        }

        ${
          loading
            ? `<div class="py-10 text-center text-xs text-slate-500">Loading files…</div>`
            : error
            ? `<div class="py-8 text-center text-xs text-red-700">${escapeHtml(error)}</div>`
            : files.length === 0
            ? `<div class="py-10 border border-dashed border-line rounded-xl text-center space-y-2">
                <i data-lucide="folder-open" class="w-8 h-8 text-slate-400 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">No files found</p>
                <p class="text-xs text-slate-600">${escapeHtml(emptyHint)}</p>
                <button type="button" ${emptyActionAttr} class="mt-1 inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">
                  Go to Posts
                </button>
              </div>`
            : `<ul class="divide-y divide-line border border-line rounded-xl overflow-hidden">
                ${files
                  .map((f) => {
                    const meta = getFileMeta(f.fileName, f.mimeType, f.attachmentType);
                    const sizeText = formatFileSize(f.sizeBytes);
                    const targetUrl = f.downloadUrl || f.fileUrl;
                    const isPrivate = isProtectedFileUrl(targetUrl, f.visibility) || f.source === 'CHAT';
                    const sourceBadge =
                      f.source === 'CHAT'
                        ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-200 shrink-0"><i data-lucide="lock" class="w-2.5 h-2.5"></i>Private Chat</span>`
                        : f.source === 'POST'
                        ? `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-surface-2 text-slate-600 border-line shrink-0">Public Post</span>`
                        : '';
                    return `
                      <li class="p-3.5 bg-surface-1 hover:bg-surface-2/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div class="flex items-start gap-3 min-w-0">
                          <div class="w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${meta.badgeCls}">
                            <i data-lucide="${meta.icon}" class="w-5 h-5"></i>
                          </div>
                          <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-1.5">
                              <span class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(f.fileName)}</span>
                              <span class="text-[10px] font-bold px-1.5 py-0.5 rounded border ${meta.badgeCls} shrink-0">${meta.label}</span>
                              ${sourceBadge}
                            </div>
                            <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                              <a href="/profile/${escapeHtml(f.uploader?.userId || '')}" data-open-profile="${escapeHtml(f.uploader?.userId || '')}" class="group inline-flex items-center gap-1.5 cursor-pointer">
                                ${renderUserAvatar(f.uploader, 'xs')}
                                <span class="font-semibold text-slate-700 group-hover:text-brand-700 group-hover:underline">${escapeHtml(f.uploader?.fullName || 'Student')}</span>
                              </a>
                              <span>· ${formatShortDate(f.uploadedAt)}</span>
                              ${sizeText ? `<span>· ${sizeText}</span>` : ''}
                            </div>
                          </div>
                        </div>
                        <div class="flex items-center gap-2 shrink-0">
                          ${
                            meta.isPdf || meta.isImage
                              ? `<button
                                  type="button"
                                  data-preview-file
                                  data-file-name="${escapeHtml(f.fileName)}"
                                  data-file-url="${escapeHtml(targetUrl)}"
                                  data-file-mime="${escapeHtml(f.mimeType || '')}"
                                  data-file-type="${escapeHtml(f.attachmentType || '')}"
                                  data-file-visibility="${escapeHtml(f.visibility || (isPrivate ? 'CLUB_PRIVATE' : 'PUBLIC'))}"
                                  class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-brand-700 bg-surface-2 hover:bg-surface-1 border border-line px-3 min-h-9 rounded-lg cursor-pointer"
                                >
                                  <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                                  <span>Preview</span>
                                </button>`
                              : ''
                          }
                          ${
                            isPrivate
                              ? `<button
                                  type="button"
                                  data-download-file
                                  data-file-name="${escapeHtml(f.fileName)}"
                                  data-file-url="${escapeHtml(targetUrl)}"
                                  data-file-visibility="CLUB_PRIVATE"
                                  class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-3 min-h-9 rounded-lg cursor-pointer"
                                >
                                  <i data-lucide="download" class="w-3.5 h-3.5"></i>
                                  <span>Download</span>
                                </button>`
                              : `<a
                                  href="${escapeHtml(targetUrl)}"
                                  download="${escapeHtml(f.fileName)}"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-3 min-h-9 rounded-lg cursor-pointer"
                                >
                                  <i data-lucide="download" class="w-3.5 h-3.5"></i>
                                  <span>Download</span>
                                </a>`
                          }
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

  function renderMembersList(members, loading) {
    if (loading) {
      return `<div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-xs text-slate-500">Loading members…</div>`;
    }
    if (!members.length) {
      return `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center text-sm text-slate-600">No active members yet.</div>`;
    }
    return `
      <ul class="bg-surface-1 rounded-2xl border border-line shadow-sm divide-y divide-line overflow-hidden">
        ${members
          .map(
            (m) => `
          <li class="p-4 flex items-center justify-between gap-3 hover:bg-surface-2/50 transition-colors">
            <a href="/profile/${escapeHtml(m.userId)}" data-open-profile="${escapeHtml(m.userId)}" class="group flex items-center gap-3 min-w-0 cursor-pointer">
              ${renderUserAvatar(m, 'card', 'group-hover:ring-2 group-hover:ring-brand-500/40 transition')}
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="text-sm font-bold text-slate-900 group-hover:text-brand-700 group-hover:underline truncate">${escapeHtml(m.fullName)}</span>
                  ${m.isVerified ? '<i data-lucide="check-circle-2" class="w-3.5 h-3.5 text-brand-600 shrink-0"></i>' : ''}
                </div>
                <p class="text-xs text-slate-500 truncate">@${escapeHtml(m.username)} · Joined ${formatShortDate(m.joinedAt)}</p>
              </div>
            </a>
            <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
              ['PRESIDENT', 'LEADER', 'OFFICER', 'ADMIN'].includes(String(m.memberRole || '').toUpperCase())
                ? 'bg-brand-50 text-brand-700 border-brand-200'
                : 'bg-surface-2 text-slate-600 border-line'
            }">
              ${escapeHtml(m.memberRole || 'MEMBER')}
            </span>
          </li>
        `
          )
          .join('')}
      </ul>
    `;
  }

  function renderCoursesSection() {
    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6">
          <h1 class="text-xl font-bold text-slate-900">Official Course Communities</h1>
          <p class="text-sm text-slate-600 mt-1">Open any course group to share lecture PDFs, browse study files, or chat with peers.</p>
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
                      </div>
                      <button type="button" data-open-course="${g.groupId}" data-course-subtab="posts" class="text-start group cursor-pointer mt-2 block">
                        <h2 class="text-base font-bold text-slate-900 group-hover:text-brand-700 group-hover:underline">${escapeHtml(formatCourseGroupTitle(g))}</h2>
                      </button>
                      <p class="text-sm text-slate-600 mt-1">${escapeHtml(g.description || '')}</p>
                    </div>
                    <div class="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
                      <span class="text-xs text-slate-600"><strong class="text-slate-900">${g.membersCount || 0}</strong> students · <strong class="text-slate-900">${g.filesCount || 0}</strong> files</span>
                      <div class="flex flex-wrap items-center gap-2">
                        <button type="button" data-open-course="${g.groupId}" data-course-subtab="files" class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border border-line bg-surface-2 hover:bg-brand-50 text-slate-700 hover:text-brand-700 text-xs px-3 min-h-10 cursor-pointer">
                          <i data-lucide="folder-open" class="w-4 h-4"></i>
                          <span>Files (${g.filesCount || 0})</span>
                        </button>
                        <button type="button" data-open-course="${g.groupId}" data-course-subtab="posts" class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border border-line bg-surface-1 hover:bg-surface-2 text-slate-800 text-xs px-3 min-h-10 cursor-pointer">
                          <span>Open Group</span>
                        </button>
                        ${
                          g.isMember
                            ? `<button type="button" data-open-chat="course" data-room-id="${g.groupId}" class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs px-3 min-h-10 cursor-pointer">
                                <i data-lucide="message-circle" class="w-4 h-4"></i>
                                <span>Chat</span>
                              </button>`
                            : ''
                        }
                        <button type="button" data-toggle-group="${g.groupId}" ${state.busyIds.has(`group-${g.groupId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-xs px-3.5 min-h-10 cursor-pointer disabled:opacity-60 transition-colors ${
                          g.isMember
                            ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                            : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                        }">
                          ${g.isMember ? 'Leave' : 'Join'}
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

  function renderCourseDetailSection() {
    const cd = state.courseDetail;
    const g =
      cd.group || state.classGroups.find((item) => item.groupId === cd.groupId);

    if (!g) {
      return `
        <div class="bg-surface-1 rounded-2xl border border-line p-8 text-center space-y-3">
          <p class="text-sm font-semibold text-slate-900">Loading course group…</p>
        </div>
      `;
    }

    const canPost = Boolean(g.isMember || state.user?.role === 'ADMIN');
    const filesCount = g.filesCount ?? cd.files.length;

    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <button type="button" data-nav-section="courses" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700 bg-surface-2 hover:bg-brand-50 border border-line px-3 min-h-9 rounded-lg cursor-pointer">
              <i data-lucide="arrow-left" class="w-4 h-4"></i>
              <span>All Course Groups</span>
            </button>
            <div class="flex items-center gap-2">
              ${
                g.isMember
                  ? `<button type="button" data-open-chat="course" data-room-id="${g.groupId}" class="inline-flex items-center gap-1.5 font-semibold rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs px-3.5 min-h-9 cursor-pointer">
                      <i data-lucide="message-circle" class="w-4 h-4"></i>
                      <span>Course Chat</span>
                    </button>`
                  : ''
              }
              <button type="button" data-toggle-group="${g.groupId}" ${state.busyIds.has(`group-${g.groupId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-xs px-4 min-h-9 cursor-pointer disabled:opacity-60 transition-colors ${
                g.isMember
                  ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                  : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
              }">
                ${g.isMember ? 'Leave' : 'Join'}
              </button>
            </div>
          </div>

          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-bold px-2.5 py-0.5 rounded-md bg-brand-50 text-brand-700">${escapeHtml(g.courseCode || '')}</span>
              <span class="text-xs text-slate-500">${pluralize(g.membersCount || 0, 'member')}</span>
            </div>
            <h1 class="text-xl font-bold text-slate-900 mt-2">${escapeHtml(formatCourseGroupTitle(g))}</h1>
            ${g.description ? `<p class="text-sm text-slate-600 mt-1">${escapeHtml(g.description)}</p>` : ''}
          </div>

          <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line">
            <button
              type="button"
              data-course-tab="posts"
              class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                cd.subtab === 'posts'
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="message-square" class="w-4 h-4"></i>
              <span>Posts &amp; Discussions</span>
            </button>
            <button
              type="button"
              data-course-tab="files"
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
              data-course-tab="members"
              class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                cd.subtab === 'members'
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="users" class="w-4 h-4"></i>
              <span>Members (${g.membersCount || cd.members.length})</span>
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
                searchInputId: 'course-files-search',
                typeAttrName: 'data-course-file-type',
                emptyActionAttr: 'data-course-tab="posts"',
                emptyHint:
                  'PDFs, slides, and images attached to posts in this course group automatically appear here.',
              })
            : cd.subtab === 'members'
            ? renderMembersList(cd.members, cd.membersLoading)
            : renderCoursePostsTab(g, canPost)
        }
      </div>
    `;
  }

  function renderCoursePostsTab(group, canPost) {
    const cd = state.courseDetail;
    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
          ${
            canPost
              ? `<form id="course-post-composer-form" class="space-y-3">
                  <div class="flex items-start gap-3">
                    ${renderUserAvatar(state.user, 'card')}
                    <div class="flex-1 min-w-0 space-y-2.5">
                      <label for="course-post-input" class="sr-only">Share study notes or ask a question</label>
                      <textarea
                        id="course-post-input"
                        rows="3"
                        maxlength="5000"
                        placeholder="Share lecture PDFs, slides, summaries, or ask a question in ${escapeHtml(group.courseCode || group.title)}…"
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
                                  <button type="button" data-remove-course-file="${idx}" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove file">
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
                        <label for="course-post-files-input" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-brand-700 bg-surface-2 hover:bg-brand-50 border border-line px-3 min-h-9 rounded-lg transition-colors cursor-pointer">
                          <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                          <span>Upload PDF / Study Files</span>
                          <input id="course-post-files-input" type="file" multiple accept="${ACCEPTED_POST_FILE_ATTR}" class="sr-only" />
                        </label>
                        <button type="submit" ${cd.isPublishing ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer">
                          <i data-lucide="send" class="w-4 h-4"></i>
                          <span>${cd.isPublishing ? 'Uploading & Posting…' : 'Post to Group'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </form>`
              : `<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p class="text-sm font-semibold text-slate-900">Join this course group to post &amp; upload materials</p>
                    <p class="text-xs text-slate-600 mt-0.5">You can browse existing discussions and download shared files under the Files tab.</p>
                  </div>
                  <button type="button" data-toggle-group="${group.groupId}" class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer shrink-0">
                    Join
                  </button>
                </div>`
          }
        </div>

        ${
          cd.postsLoading
            ? `<div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-xs text-slate-500">Loading course group posts…</div>`
            : cd.postsError
            ? `<div class="bg-surface-1 rounded-2xl border border-red-200 p-6 text-center text-xs text-red-700">${escapeHtml(cd.postsError)}</div>`
            : cd.posts.length === 0
            ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center space-y-2">
                <i data-lucide="book-open" class="w-8 h-8 text-slate-400 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">No posts in this course group yet</p>
                <p class="text-xs text-slate-600">Share lecture notes, PDFs, or questions with your classmates above.</p>
              </div>`
            : `<div class="space-y-4">
                ${cd.posts.map((p) => renderPostCard(p)).join('')}
              </div>`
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
            <p class="text-sm text-slate-600 mt-1">Open any club page to read announcements, browse shared PDFs, view events, or join.</p>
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
                        <div class="flex items-center justify-between gap-2">
                          <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-2 border border-line text-slate-700">${escapeHtml(c.category || 'Campus')}</span>
                          ${
                            c.canManage
                              ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">Club Admin</span>`
                              : ''
                          }
                        </div>
                        <a href="/clubs/${escapeHtml(c.clubId)}" data-open-club="${escapeHtml(c.clubId)}" data-club-subtab="posts" class="group block mt-2 cursor-pointer">
                          <h2 class="text-base font-bold text-slate-900 group-hover:text-brand-700 group-hover:underline">${escapeHtml(c.name)}</h2>
                        </a>
                        <p class="text-sm text-slate-600 mt-1">${escapeHtml(c.description || '')}</p>
                      </div>
                      <div class="pt-3 border-t border-line space-y-2.5">
                        <div class="flex items-center justify-between text-xs text-slate-600">
                          <span><strong class="text-slate-900">${c.membersCount || 0}</strong> members · <strong class="text-slate-900">${c.filesCount || 0}</strong> files</span>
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
            </div>
            <h1 class="text-xl sm:text-2xl font-bold text-slate-900 mt-2">${escapeHtml(club.name)}</h1>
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
            : renderClubPostsTab(club, canManage)
        }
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
                      class="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold px-3.5 min-h-9 rounded-lg cursor-pointer transition-colors"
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
            canManage
              ? `<div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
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

  function renderChatAttachmentList(attachments, isMine, isClubChat) {
    if (!Array.isArray(attachments) || !attachments.length) return '';
    return `
      <ul class="mt-2 space-y-1.5">
        ${attachments
          .map((att) => {
            const meta = getFileMeta(att.name, att.mimeType, att.type);
            const visibility =
              att.visibility || (isClubChat ? 'CLUB_PRIVATE' : 'PUBLIC');
            const isPrivate = isProtectedFileUrl(att.url, visibility);
            return `
              <li class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs ${
                isMine
                  ? 'bg-white/10 border-white/25 text-inverse'
                  : 'bg-surface-1 border-line text-slate-800'
              }">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="text-[10px] font-bold px-1.5 py-0.5 rounded border ${meta.badgeCls} shrink-0">${meta.label}</span>
                  <span class="font-medium truncate max-w-[180px]">${escapeHtml(att.name || 'File')}</span>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  ${
                    meta.isPdf || meta.isImage
                      ? `<button type="button" data-preview-file data-file-name="${escapeHtml(att.name)}" data-file-url="${escapeHtml(att.url)}" data-file-mime="${escapeHtml(att.mimeType || '')}" data-file-type="${escapeHtml(att.type || '')}" data-file-visibility="${escapeHtml(visibility)}" class="px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          isMine
                            ? 'bg-white/15 hover:bg-white/25 text-inverse'
                            : 'bg-surface-2 hover:bg-surface-1 border border-line text-slate-700'
                        }">Preview</button>`
                      : ''
                  }
                  ${
                    isPrivate
                      ? `<button type="button" data-download-file data-file-name="${escapeHtml(att.name)}" data-file-url="${escapeHtml(att.url)}" data-file-visibility="${escapeHtml(visibility)}" class="px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          isMine
                            ? 'bg-white/20 hover:bg-white/30 text-inverse'
                            : 'bg-brand-700 hover:bg-brand-800 text-inverse'
                        }">Download</button>`
                      : `<a href="${escapeHtml(att.url)}" download="${escapeHtml(att.name || 'file')}" target="_blank" rel="noopener noreferrer" class="px-2 py-1 rounded-md text-[11px] font-semibold ${
                          isMine
                            ? 'bg-white/20 hover:bg-white/30 text-inverse'
                            : 'bg-brand-700 hover:bg-brand-800 text-inverse'
                        }">Download</a>`
                  }
                </div>
              </li>
            `;
          })
          .join('')}
      </ul>
    `;
  }

  function renderChatMessageItems(messages) {
    const myId = getCurrentUserId();
    const isClubChat = state.chat.roomType === 'club';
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
        const attsHtml = renderChatAttachmentList(msg.attachments, isMine, isClubChat);
        return `
          <div class="flex ${isMine ? 'justify-end' : 'justify-start'}">
            <div class="max-w-[82%] sm:max-w-[72%] space-y-1">
              <div class="flex items-center gap-2 text-[11px] text-slate-500 ${isMine ? 'justify-end' : 'justify-start'}">
                <span class="font-semibold text-slate-700">${escapeHtml(isMine ? 'You' : senderName)}</span>
                <span>${formatTimeShort(msg.createdAt)}</span>
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl text-sm ${
                isMine
                  ? 'bg-brand-700 text-inverse rounded-te-sm'
                  : 'bg-surface-2 border border-line text-slate-800 rounded-ts-sm'
              }">
                ${msg.content ? `<div class="whitespace-pre-wrap break-words">${escapeHtml(msg.content)}</div>` : ''}
                ${attsHtml}
              </div>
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
                ${
                  chat.pendingFiles?.length
                    ? `<div class="px-3 sm:px-4 pt-2.5 border-t border-line flex flex-wrap gap-2 bg-surface-2/60">
                        ${chat.pendingFiles
                          .map(
                            (f, idx) => `
                          <span class="inline-flex items-center gap-1.5 text-xs bg-surface-1 border border-line px-2.5 py-1 rounded-lg">
                            <i data-lucide="file-text" class="w-3.5 h-3.5 text-brand-600 shrink-0"></i>
                            <span class="truncate max-w-[180px] font-medium">${escapeHtml(f.name)}</span>
                            <span class="text-[11px] text-slate-500">${formatFileSize(f.size)}</span>
                            <button type="button" data-remove-chat-file="${idx}" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove file">
                              <i data-lucide="x" class="w-3.5 h-3.5"></i>
                            </button>
                          </span>
                        `
                          )
                          .join('')}
                      </div>`
                    : ''
                }
                <form id="chat-message-form" class="p-3 sm:p-4 border-t border-line space-y-1.5">
                  <div class="flex items-center gap-2">
                    <label for="chat-file-input" title="Attach PDF or file" class="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-line bg-surface-2 hover:bg-brand-50 text-slate-600 hover:text-brand-700 cursor-pointer shrink-0">
                      <i data-lucide="paperclip" class="w-4 h-4"></i>
                      <input id="chat-file-input" type="file" multiple accept="${ACCEPTED_POST_FILE_ATTR}" class="sr-only" />
                    </label>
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
                  </div>
                  ${
                    chat.roomType === 'club'
                      ? `<p class="text-[11px] text-slate-500 flex items-center gap-1"><i data-lucide="lock" class="w-3 h-3"></i><span>Files uploaded in club chat are private to active club members only.</span></p>`
                      : ''
                  }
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
                              `<option value="course:${escapeHtml(g.groupId)}" ${draft.target === `course:${g.groupId}` ? 'selected' : ''}>${escapeHtml(formatCourseGroupTitle(g))}</option>`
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
                        <span>· ${ev.goingCount || 0} going</span>
                      </div>
                    </div>
                    <button type="button" data-toggle-event="${ev.eventId}" aria-pressed="${Boolean(ev.isGoing)}" ${state.busyIds.has(`event-${ev.eventId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-sm px-4 min-h-11 shrink-0 cursor-pointer disabled:opacity-60 ${
                      ev.isGoing
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                    }">
                      ${ev.isGoing ? '<i data-lucide="check" class="w-4 h-4"></i>' : ''}
                      <span>Going</span>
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
    const deptName = p.department?.name || 'Almaarefa University';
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
                  <h1 class="text-xl font-bold text-slate-900">${escapeHtml(p.fullName)}</h1>
                  ${
                    p.isVerified
                      ? `<span class="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
                          <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
                          <span>Verified Student</span>
                        </span>`
                      : ''
                  }
                  ${
                    p.role && p.role !== 'STUDENT'
                      ? `<span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-line">${escapeHtml(p.role)}</span>`
                      : ''
                  }
                </div>
                <p class="text-sm text-slate-600 mt-0.5">
                  @${escapeHtml(p.username || 'student')}${p.universityEmail ? ` · ${escapeHtml(p.universityEmail)}` : ''}
                </p>
                <p class="text-xs text-slate-600 mt-1">
                  Major: <strong class="text-slate-900">${escapeHtml(deptName)}</strong>
                  ${p.departmentCode || p.department?.code ? ` (${escapeHtml(p.departmentCode || p.department?.code)})` : ''}
                  ${p.academicYear ? ` · Year ${escapeHtml(p.academicYear)}` : ''}
                  ${p.studentId ? ` · ID: ${escapeHtml(p.studentId)}` : ''}
                </p>
                ${p.bio ? `<p class="text-sm text-slate-700 mt-2.5 leading-relaxed">${escapeHtml(p.bio)}</p>` : ''}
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
                                <span>${escapeHtml(c.name)}</span>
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
        </div>

        ${
          isSelf
            ? (() => {
                const isMajorLocked =
                  p.canChangeMajor === false && Boolean(p.nextMajorChangeAt);
                const selectedDeptId =
                  pv.selectedDepartmentId !== null && pv.selectedDepartmentId !== undefined
                    ? pv.selectedDepartmentId
                    : p.departmentId || '';
                const unchanged = selectedDeptId === (p.departmentId || '');
                const daysRemaining = isMajorLocked
                  ? Math.max(
                      1,
                      Math.ceil(
                        (new Date(p.nextMajorChangeAt).getTime() - Date.now()) /
                          (24 * 60 * 60 * 1000)
                      )
                    )
                  : 0;

                return `
                  <!-- Profile Settings: Academic Major -->
                  <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-4">
                    <div class="flex items-start justify-between gap-3">
                      <div>
                        <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
                          <i data-lucide="settings" class="w-4 h-4 text-brand-600"></i>
                          <span>Profile Settings</span>
                        </h2>
                        <p class="text-xs text-slate-500 mt-0.5">Update your academic major. Major changes are allowed once every 30 days.</p>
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
                              <p>
                                ${p.majorUpdatedAt ? `You last changed your major on <strong>${escapeHtml(formatFullDate(p.majorUpdatedAt))}</strong>. ` : ''}You can change your major again on <strong>${escapeHtml(formatFullDate(p.nextMajorChangeAt))}</strong> (${pluralize(daysRemaining, 'day')} remaining).
                              </p>
                            </div>
                          </div>`
                        : ''
                    }

                    <form id="profile-major-form" class="flex flex-col sm:flex-row sm:items-end gap-3">
                      <div class="flex-1 min-w-0">
                        <label for="profile-major-select" class="block text-xs font-semibold text-slate-700 mb-1">Academic Major / Department</label>
                        <select
                          id="profile-major-select"
                          ${isMajorLocked || pv.majorBusy || !state.departments.length ? 'disabled' : ''}
                          class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          ${
                            state.departments.length === 0
                              ? `<option value="">Loading majors…</option>`
                              : state.departments
                                  .map(
                                    (d) =>
                                      `<option value="${escapeHtml(d.departmentId)}" ${selectedDeptId === d.departmentId ? 'selected' : ''}>${escapeHtml(d.name)} (${escapeHtml(d.code)})</option>`
                                  )
                                  .join('')
                          }
                        </select>
                      </div>
                      <button
                        type="submit"
                        id="save-major-btn"
                        ${isMajorLocked || pv.majorBusy || unchanged || !selectedDeptId ? 'disabled' : ''}
                        class="inline-flex items-center justify-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-50 disabled:cursor-not-allowed text-inverse text-xs font-semibold px-4 min-h-10 rounded-lg cursor-pointer shrink-0 transition-colors"
                      >
                        <i data-lucide="check" class="w-3.5 h-3.5"></i>
                        <span>${pv.majorBusy ? 'Updating…' : 'Update Major'}</span>
                      </button>
                    </form>
                  </div>
                `;
              })()
            : ''
        }

        <!-- User's Own Posts -->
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
            <p class="text-sm text-slate-600 mt-0.5">Review pending student club proposals and flagged content reports.</p>
          </div>
          <i data-lucide="shield-alert" class="w-10 h-10 text-brand-700 icon-bold hidden sm:block"></i>
        </div>

        <!-- Pending Club Creation Requests -->
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
          <div class="flex items-center justify-between gap-3 mb-3">
            <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="users" class="w-4 h-4 text-brand-600"></i>
              <span>Pending club creation requests</span>
              <span class="text-xs font-semibold text-slate-600 bg-surface-2 border border-line px-2 py-0.5 rounded-full">${state.adminClubRequests.length}</span>
            </h2>
          </div>
          ${
            state.adminClubRequestsLoading
              ? `<p class="text-xs text-slate-500 py-6 text-center">Loading pending club requests…</p>`
              : state.adminClubRequests.length === 0
              ? `<p class="text-sm text-slate-600 py-6 text-center">All caught up — no pending club creation requests to review.</p>`
              : `<div class="space-y-3">
                  ${state.adminClubRequests
                    .map((req) => {
                      const busy = state.busyIds.has(`admin-club-req-${req.requestId}`);
                      const noteVal = state.adminClubRequestNotes[req.requestId] || '';
                      return `
                        <div class="p-4 rounded-xl bg-surface-2 border border-line space-y-3">
                          <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div class="min-w-0 space-y-1">
                              <div class="flex flex-wrap items-center gap-2">
                                <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">${escapeHtml(req.category || 'Club')}</span>
                                <span class="text-[11px] text-slate-500">Submitted ${formatShortDate(req.submittedAt)}</span>
                              </div>
                              <h3 class="text-sm font-bold text-slate-900">${escapeHtml(req.proposedName)}</h3>
                              ${req.description ? `<p class="text-xs text-slate-700 leading-relaxed">${escapeHtml(req.description)}</p>` : ''}
                              <p class="text-[11px] text-slate-500">
                                Requested by <strong class="text-slate-800">${escapeHtml(req.requester?.fullName || 'Student')}</strong> (@${escapeHtml(req.requester?.username || 'student')}${req.requester?.universityEmail ? ` · ${escapeHtml(req.requester.universityEmail)}` : ''})
                              </p>
                            </div>
                          </div>
                          <div class="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-line/70">
                            <input
                              type="text"
                              data-club-request-note="${escapeHtml(req.requestId)}"
                              value="${escapeHtml(noteVal)}"
                              placeholder="Optional review note…"
                              ${busy ? 'disabled' : ''}
                              class="flex-1 text-xs bg-surface-1 border border-line rounded-lg px-3 py-2 focus:border-brand-500 outline-none disabled:opacity-60"
                            />
                            <div class="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                data-review-admin-club-req="${escapeHtml(req.requestId)}"
                                data-decision="APPROVED"
                                ${busy ? 'disabled' : ''}
                                class="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold px-3.5 min-h-9 rounded-lg cursor-pointer transition-colors"
                              >
                                <i data-lucide="check" class="w-3.5 h-3.5"></i>
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                data-review-admin-club-req="${escapeHtml(req.requestId)}"
                                data-decision="REJECTED"
                                ${busy ? 'disabled' : ''}
                                class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold px-3.5 min-h-9 rounded-lg cursor-pointer transition-colors"
                              >
                                <i data-lucide="x" class="w-3.5 h-3.5"></i>
                                <span>Reject</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>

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
      </div>
    `;
  }

  function findPostById(postId) {
    return (
      state.posts.find((p) => p.postId === postId) ||
      state.bookmarks.find((p) => p.postId === postId) ||
      state.courseDetail.posts.find((p) => p.postId === postId) ||
      state.clubDetail.posts.find((p) => p.postId === postId) ||
      state.profileView.posts.find((p) => p.postId === postId) ||
      null
    );
  }

  function syncPostInLists(postId, updater) {
    state.posts = state.posts.map((p) => (p.postId === postId ? updater(p) : p));
    state.bookmarks = state.bookmarks.map((p) =>
      p.postId === postId ? updater(p) : p
    );
    state.courseDetail.posts = state.courseDetail.posts.map((p) =>
      p.postId === postId ? updater(p) : p
    );
    state.clubDetail.posts = state.clubDetail.posts.map((p) =>
      p.postId === postId ? updater(p) : p
    );
    state.profileView.posts = state.profileView.posts.map((p) =>
      p.postId === postId ? updater(p) : p
    );
  }

  function removePostFromState(postId) {
    const wasInProfile = state.profileView.posts.some((p) => p.postId === postId);
    state.posts = state.posts.filter((p) => p.postId !== postId);
    state.bookmarks = state.bookmarks.filter((p) => p.postId !== postId);
    state.courseDetail.posts = state.courseDetail.posts.filter((p) => p.postId !== postId);
    state.clubDetail.posts = state.clubDetail.posts.filter((p) => p.postId !== postId);
    state.profileView.posts = state.profileView.posts.filter((p) => p.postId !== postId);
    state.adminReports = state.adminReports.filter((r) => r.postId !== postId);
    if (wasInProfile && state.profileView.profile?.stats) {
      state.profileView.profile.stats.postsCount = Math.max(
        0,
        state.profileView.profile.stats.postsCount - 1
      );
    }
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

  async function openProfile(targetUserId, { replaceHistory = false } = {}) {
    closeChatStream();
    const resolvedId = targetUserId || getCurrentUserId();
    state.activeSection = 'profile';
    state.profileView = {
      userId: resolvedId,
      profile: null,
      posts: [],
      loading: true,
      error: null,
      followBusy: false,
      avatarBusy: false,
      selectedDepartmentId: null,
      majorBusy: false,
      majorError: null,
    };
    state.userSearch.open = false;
    renderUserSearchDropdown();

    if (resolvedId) {
      updateBrowserUrl(`/profile/${encodeURIComponent(resolvedId)}`, replaceHistory);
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

  async function loadCourseGroupFiles(groupId) {
    state.courseDetail.filesLoading = true;
    state.courseDetail.filesError = null;
    renderShell();
    try {
      const res = await window.DataService.getClassGroupFiles(groupId, {
        search: state.courseDetail.filesSearch || undefined,
        type: state.courseDetail.filesType || 'all',
        limit: 100,
      });
      if (state.courseDetail.groupId !== groupId) return;
      state.courseDetail.files = res.files || [];
    } catch (err) {
      if (state.courseDetail.groupId !== groupId) return;
      state.courseDetail.filesError = err?.message || 'Unable to load course files.';
    } finally {
      if (state.courseDetail.groupId === groupId) {
        state.courseDetail.filesLoading = false;
        renderShell();
      }
    }
  }

  async function openCourseGroup(groupId, subtab = 'posts', { replaceHistory = false } = {}) {
    closeChatStream();
    const existingGroup = state.classGroups.find((g) => g.groupId === groupId) || null;
    const validSub = subtab === 'files' || subtab === 'members' ? subtab : 'posts';
    state.activeSection = 'course_detail';
    state.courseDetail = {
      groupId,
      group: existingGroup,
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
      newPostContent: '',
      newPostFiles: [],
      isPublishing: false,
    };

    const nextUrl = `/index.html?tab=course_detail&groupId=${encodeURIComponent(groupId)}&subtab=${encodeURIComponent(validSub)}`;
    updateBrowserUrl(nextUrl, replaceHistory);
    renderShell();
    window.scrollTo({ top: 0 });

    try {
      const [group, postsRes, filesRes, membersRes] = await Promise.all([
        window.DataService.getClassGroup(groupId),
        window.DataService.getPosts({
          feedType: 'class_group',
          targetId: groupId,
          limit: 50,
        }),
        window.DataService.getClassGroupFiles(groupId, { limit: 100 }),
        window.DataService.getClassGroupMembers(groupId, { limit: 100 }),
      ]);
      if (state.activeSection !== 'course_detail' || state.courseDetail.groupId !== groupId) {
        return;
      }
      state.courseDetail.group = group;
      state.courseDetail.posts = postsRes.posts || [];
      state.courseDetail.files = filesRes.files || [];
      state.courseDetail.members = membersRes.members || [];
      state.courseDetail.postsLoading = false;
      state.courseDetail.filesLoading = false;
      state.courseDetail.membersLoading = false;
      state.classGroups = state.classGroups.map((g) =>
        g.groupId === groupId ? { ...g, ...group } : g
      );
    } catch (err) {
      if (state.activeSection !== 'course_detail' || state.courseDetail.groupId !== groupId) {
        return;
      }
      state.courseDetail.postsLoading = false;
      state.courseDetail.filesLoading = false;
      state.courseDetail.membersLoading = false;
      state.courseDetail.postsError = err?.message || 'Unable to load course group.';
      state.courseDetail.filesError = err?.message || 'Unable to load course files.';
    }
    renderShell();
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

  async function openClubDetail(clubId, subtab = 'posts', { replaceHistory = false } = {}) {
    closeChatStream();
    const existingClub = state.clubs.find((c) => c.clubId === clubId) || null;
    const validSub =
      subtab === 'files' || subtab === 'members' || subtab === 'requests'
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
      pendingFiles: [],
      sending: false,
      status: 'connecting',
    };
    const nextUrl = `/index.html?tab=chat&roomType=${encodeURIComponent(roomType)}&roomId=${encodeURIComponent(roomId)}`;
    updateBrowserUrl(nextUrl, true);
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
        window.DataService.getDepartments(),
      ];
      if (user.role === 'ADMIN') {
        requests.push(window.DataService.getAdminReports('PENDING'));
        requests.push(window.DataService.getAdminClubRequests('PENDING'));
      }

      const [
        postsRes,
        bookmarksRes,
        groups,
        clubs,
        events,
        departments,
        adminReports,
        adminClubRequests,
      ] = await Promise.all(requests);

      state.posts = postsRes.posts || [];
      state.bookmarks = bookmarksRes.posts || [];
      state.classGroups = groups || [];
      state.clubs = clubs || [];
      state.events = events || [];
      state.departments = departments || [];
      state.adminReports = adminReports || [];
      state.adminClubRequests = adminClubRequests || [];
    } catch (err) {
      state.loadError = err?.message || 'Failed to load campus data.';
    } finally {
      state.isBootstrapping = false;
      renderShell();
    }

    if (!state.loadError) {
      if (state.activeSection === 'profile') {
        openProfile(state.profileView.userId || getCurrentUserId(), {
          replaceHistory: true,
        });
      } else if (state.activeSection === 'course_detail' && state.courseDetail.groupId) {
        openCourseGroup(
          state.courseDetail.groupId,
          state.courseDetail.subtab,
          { replaceHistory: true }
        );
      } else if (state.activeSection === 'club_detail' && state.clubDetail.clubId) {
        openClubDetail(
          state.clubDetail.clubId,
          state.clubDetail.subtab,
          { replaceHistory: true }
        );
      } else if (
        state.activeSection === 'chat' &&
        state.chat.roomType &&
        state.chat.roomId
      ) {
        openChat(state.chat.roomType, state.chat.roomId);
      }
    }
  }

  // Global search bar: live user profile search dropdown + Enter searches feed posts
  const globalSearchInput = document.getElementById('global-search-input');
  globalSearchInput?.addEventListener('input', (e) => {
    const q = e.target.value.trim();
    state.userSearch.query = q;

    if (userSearchTimer) clearTimeout(userSearchTimer);
    if (!q) {
      state.userSearch.open = false;
      state.userSearch.loading = false;
      state.userSearch.results = [];
      state.userSearch.error = null;
      renderUserSearchDropdown();
      return;
    }

    state.userSearch.open = true;
    state.userSearch.loading = true;
    state.userSearch.error = null;
    renderUserSearchDropdown();

    const seq = ++userSearchSeq;
    userSearchTimer = setTimeout(async () => {
      try {
        const results = await window.DataService.searchProfiles(q, 8);
        if (seq !== userSearchSeq) return;
        state.userSearch.results = results;
        state.userSearch.loading = false;
        state.userSearch.error = null;
      } catch (err) {
        if (seq !== userSearchSeq) return;
        state.userSearch.loading = false;
        state.userSearch.results = [];
        state.userSearch.error = err?.message || 'Unable to search students.';
      }
      renderUserSearchDropdown();
    }, 220);
  });

  globalSearchInput?.addEventListener('focus', () => {
    if (state.userSearch.query) {
      state.userSearch.open = true;
      renderUserSearchDropdown();
    }
  });

  globalSearchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const q = globalSearchInput.value.trim();
      state.userSearch.open = false;
      renderUserSearchDropdown();
      state.searchQuery = q;
      closeChatStream();
      state.activeSection = 'feed';
      updateBrowserUrl('/index.html');
      loadFeedOnly();
    } else if (e.key === 'Escape') {
      state.userSearch.open = false;
      renderUserSearchDropdown();
    }
  });

  window.addEventListener('popstate', () => {
    const route = parseInitialRoute();
    if (route.section === 'profile') {
      openProfile(route.profileUserId || getCurrentUserId(), {
        replaceHistory: true,
      });
    } else if (route.section === 'course_detail' && route.groupId) {
      openCourseGroup(route.groupId, route.groupSubtab, {
        replaceHistory: true,
      });
    } else if (route.section === 'club_detail' && route.clubId) {
      openClubDetail(route.clubId, route.clubSubtab, {
        replaceHistory: true,
      });
    } else {
      closeChatStream();
      state.activeSection = route.section;
      renderShell();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.userSearch.open) {
        state.userSearch.open = false;
        renderUserSearchDropdown();
      }
      if (state.filePreviewModal) {
        closeFilePreviewModal();
        renderModal();
      }
      if (state.editPostModal && !state.editPostModal.submitting) {
        state.editPostModal = null;
        renderModal();
      }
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
    if (!e.target.closest('#global-search-wrapper') && state.userSearch.open) {
      state.userSearch.open = false;
      renderUserSearchDropdown();
    }

    const searchProfileBtn = e.target.closest('[data-search-profile]');
    if (searchProfileBtn) {
      const uid = searchProfileBtn.getAttribute('data-search-profile');
      if (globalSearchInput) globalSearchInput.value = '';
      state.userSearch.query = '';
      state.userSearch.open = false;
      renderUserSearchDropdown();
      await openProfile(uid);
      return;
    }

    if (e.target.closest('#search-posts-fallback-btn')) {
      const q = state.userSearch.query;
      state.userSearch.open = false;
      renderUserSearchDropdown();
      state.searchQuery = q;
      closeChatStream();
      state.activeSection = 'feed';
      updateBrowserUrl('/index.html');
      loadFeedOnly();
      return;
    }

    if (e.target.closest('#clear-post-search-btn')) {
      state.searchQuery = '';
      if (globalSearchInput) globalSearchInput.value = '';
      loadFeedOnly();
      return;
    }

    const openProfileEl = e.target.closest('[data-open-profile]');
    if (openProfileEl) {
      e.preventDefault();
      const uid = openProfileEl.getAttribute('data-open-profile');
      if (uid) {
        await openProfile(uid);
      }
      return;
    }

    const previewBtn = e.target.closest('[data-preview-file]');
    if (previewBtn) {
      await openFilePreview({
        name: previewBtn.getAttribute('data-file-name') || 'Attachment',
        url: previewBtn.getAttribute('data-file-url') || '',
        mimeType: previewBtn.getAttribute('data-file-mime') || '',
        attachmentType: previewBtn.getAttribute('data-file-type') || 'DOCUMENT',
        visibility: previewBtn.getAttribute('data-file-visibility') || 'PUBLIC',
      });
      return;
    }

    const downloadBtn = e.target.closest('[data-download-file]');
    if (downloadBtn) {
      await triggerProtectedDownload({
        url: downloadBtn.getAttribute('data-file-url') || '',
        fileName: downloadBtn.getAttribute('data-file-name') || 'club-file',
        visibility: downloadBtn.getAttribute('data-file-visibility') || 'CLUB_PRIVATE',
      });
      return;
    }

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
      if (state.filePreviewModal) {
        closeFilePreviewModal();
        renderModal();
        return;
      }
      if (state.editPostModal && !state.editPostModal.submitting) {
        state.editPostModal = null;
        renderModal();
        return;
      }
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
      updateBrowserUrl(`/index.html?tab=${encodeURIComponent(target)}`);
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

    const openCourseBtn = e.target.closest('[data-open-course]');
    if (openCourseBtn) {
      const groupId = openCourseBtn.getAttribute('data-open-course');
      const subtab = openCourseBtn.getAttribute('data-course-subtab') || 'posts';
      if (groupId) {
        await openCourseGroup(groupId, subtab);
      }
      return;
    }

    const openClubBtn = e.target.closest('[data-open-club]');
    if (openClubBtn) {
      e.preventDefault();
      const clubId = openClubBtn.getAttribute('data-open-club');
      const subtab = openClubBtn.getAttribute('data-club-subtab') || 'posts';
      if (clubId) {
        await openClubDetail(clubId, subtab);
      }
      return;
    }

    const courseTabBtn = e.target.closest('[data-course-tab]');
    if (courseTabBtn && state.activeSection === 'course_detail') {
      const rawTab = courseTabBtn.getAttribute('data-course-tab');
      const nextTab =
        rawTab === 'files' || rawTab === 'members' ? rawTab : 'posts';
      state.courseDetail.subtab = nextTab;
      updateBrowserUrl(
        `/index.html?tab=course_detail&groupId=${encodeURIComponent(state.courseDetail.groupId || '')}&subtab=${nextTab}`,
        true
      );
      renderShell();
      if (nextTab === 'files' && state.courseDetail.groupId) {
        loadCourseGroupFiles(state.courseDetail.groupId);
      }
      return;
    }

    const clubTabBtn = e.target.closest('[data-club-tab]');
    if (clubTabBtn && state.activeSection === 'club_detail') {
      const rawTab = clubTabBtn.getAttribute('data-club-tab');
      const nextTab =
        rawTab === 'files' || rawTab === 'members' || rawTab === 'requests'
          ? rawTab
          : 'posts';
      state.clubDetail.subtab = nextTab;
      const cid = state.clubDetail.clubId || '';
      updateBrowserUrl(
        nextTab === 'posts'
          ? `/clubs/${encodeURIComponent(cid)}`
          : `/clubs/${encodeURIComponent(cid)}?subtab=${nextTab}`,
        true
      );
      renderShell();
      if (nextTab === 'files' && cid) {
        loadClubFiles(cid);
      } else if (nextTab === 'requests' && cid) {
        loadClubJoinRequests(cid);
      }
      return;
    }

    const fileTypeBtn = e.target.closest('[data-course-file-type]');
    if (fileTypeBtn && state.activeSection === 'course_detail') {
      state.courseDetail.filesType = fileTypeBtn.getAttribute('data-course-file-type') || 'all';
      if (state.courseDetail.groupId) {
        loadCourseGroupFiles(state.courseDetail.groupId);
      }
      return;
    }

    const clubFileTypeBtn = e.target.closest('[data-club-file-type]');
    if (clubFileTypeBtn && state.activeSection === 'club_detail') {
      state.clubDetail.filesType = clubFileTypeBtn.getAttribute('data-club-file-type') || 'all';
      if (state.clubDetail.clubId) {
        loadClubFiles(state.clubDetail.clubId);
      }
      return;
    }

    const clubFileSourceBtn = e.target.closest('[data-club-file-source]');
    if (clubFileSourceBtn && state.activeSection === 'club_detail') {
      state.clubDetail.filesSource = clubFileSourceBtn.getAttribute('data-club-file-source') || 'all';
      if (state.clubDetail.clubId) {
        loadClubFiles(state.clubDetail.clubId);
      }
      return;
    }

    const removeChatFileBtn = e.target.closest('[data-remove-chat-file]');
    if (removeChatFileBtn && state.activeSection === 'chat') {
      const idx = Number(removeChatFileBtn.getAttribute('data-remove-chat-file'));
      state.chat.pendingFiles = (state.chat.pendingFiles || []).filter(
        (_, i) => i !== idx
      );
      renderShell();
      return;
    }

    const removeCourseFileBtn = e.target.closest('[data-remove-course-file]');
    if (removeCourseFileBtn) {
      const idx = Number(removeCourseFileBtn.getAttribute('data-remove-course-file'));
      state.courseDetail.newPostFiles = state.courseDetail.newPostFiles.filter(
        (_, i) => i !== idx
      );
      renderShell();
      return;
    }

    const removeClubFileBtn = e.target.closest('[data-remove-club-file]');
    if (removeClubFileBtn) {
      const idx = Number(removeClubFileBtn.getAttribute('data-remove-club-file'));
      state.clubDetail.newPostFiles = state.clubDetail.newPostFiles.filter(
        (_, i) => i !== idx
      );
      renderShell();
      return;
    }

    const removeEditAttBtn = e.target.closest('[data-remove-edit-att]');
    if (removeEditAttBtn && state.editPostModal) {
      const idx = Number(removeEditAttBtn.getAttribute('data-remove-edit-att'));
      state.editPostModal.attachments = state.editPostModal.attachments.filter(
        (_, i) => i !== idx
      );
      renderModal();
      return;
    }

    const removeEditNewFileBtn = e.target.closest('[data-remove-edit-newfile]');
    if (removeEditNewFileBtn && state.editPostModal) {
      const idx = Number(removeEditNewFileBtn.getAttribute('data-remove-edit-newfile'));
      state.editPostModal.newFiles = state.editPostModal.newFiles.filter(
        (_, i) => i !== idx
      );
      renderModal();
      return;
    }

    if (e.target.closest('#remove-avatar-btn')) {
      if (state.profileView.avatarBusy) return;
      state.profileView.avatarBusy = true;
      renderShell();
      try {
        const updated = await window.DataService.updateMyProfile({ avatarUrl: null });
        syncCurrentUserAvatar(updated?.avatarUrl ?? null);
        showToast('Profile picture removed. Showing your major shortcut badge.');
      } catch (err) {
        showToast(err?.message || 'Unable to remove profile picture.', true);
      } finally {
        state.profileView.avatarBusy = false;
        renderShell();
      }
      return;
    }

    const navBtn = e.target.closest('[data-nav-section]');
    if (navBtn) {
      const section = navBtn.getAttribute('data-nav-section');
      if (section === 'profile') {
        await openProfile(getCurrentUserId());
        return;
      }
      closeChatStream();
      state.activeSection = section;
      const nextUrl =
        section === 'feed'
          ? '/index.html'
          : section === 'clubs'
          ? '/clubs'
          : `/index.html?tab=${encodeURIComponent(section)}`;
      updateBrowserUrl(nextUrl);
      renderShell();
      window.scrollTo({ top: 0 });
      if (section === 'bookmarks') {
        loadBookmarksOnly();
      } else if (section === 'admin' && state.user?.role === 'ADMIN') {
        state.adminClubRequestsLoading = true;
        renderShell();
        Promise.all([
          window.DataService.getAdminReports('PENDING'),
          window.DataService.getAdminClubRequests('PENDING'),
        ])
          .then(([reports, clubReqs]) => {
            state.adminReports = reports || [];
            state.adminClubRequests = clubReqs || [];
          })
          .catch(() => {})
          .finally(() => {
            state.adminClubRequestsLoading = false;
            renderShell();
          });
      }
      return;
    }

    const followBtn = e.target.closest('[data-toggle-follow]');
    if (followBtn) {
      const targetUserId = followBtn.getAttribute('data-toggle-follow');
      const p = state.profileView.profile;
      if (!p || p.userId !== targetUserId || state.profileView.followBusy) return;

      state.profileView.followBusy = true;
      renderShell();
      try {
        const res = p.isFollowing
          ? await window.DataService.unfollowUser(targetUserId)
          : await window.DataService.followUser(targetUserId);
        state.profileView.profile = {
          ...p,
          isFollowing: Boolean(res.isFollowing),
          stats: {
            ...p.stats,
            followersCount: Number(res.followersCount ?? p.stats?.followersCount ?? 0),
          },
        };
        showToast(res.isFollowing ? `Following ${p.fullName}.` : `Unfollowed ${p.fullName}.`);
      } catch (err) {
        showToast(err?.message || 'Unable to update follow status.', true);
      } finally {
        state.profileView.followBusy = false;
        renderShell();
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

    const askEditBtn = e.target.closest('[data-ask-edit-post]');
    if (askEditBtn) {
      const postId = askEditBtn.getAttribute('data-ask-edit-post');
      const post = findPostById(postId);
      if (!post) return;
      state.editPostModal = {
        postId,
        content: post.content || '',
        postType: post.postType || 'GENERAL',
        attachments: Array.isArray(post.attachments) ? [...post.attachments] : [],
        newFiles: [],
        error: null,
        submitting: false,
      };
      renderModal();
      return;
    }

    const askDeleteOwnBtn = e.target.closest('[data-ask-delete-own-post]');
    if (askDeleteOwnBtn) {
      const postId = askDeleteOwnBtn.getAttribute('data-ask-delete-own-post');
      const post = findPostById(postId);
      if (!post) return;
      const allowed = post.clubId ? canManagePostClub(post) : isOwnPost(post);
      if (!allowed) return;
      state.deleteOwnPostModal = {
        postId,
        clubId: post.clubId || null,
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
        if (modal.clubId && state.clubDetail.clubId === modal.clubId) {
          const [filesRes, updatedClub] = await Promise.all([
            window.DataService.getClubFiles(modal.clubId, { limit: 100 }),
            window.DataService.getClub(modal.clubId),
          ]);
          state.clubDetail.files = filesRes.files || [];
          state.clubDetail.club = updatedClub;
          state.clubs = state.clubs.map((c) =>
            c.clubId === modal.clubId ? { ...c, ...updatedClub } : c
          );
        }
        state.deleteOwnPostModal = null;
        showToast('Post deleted.');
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
        replyToCommentId: null,
        replyDrafts: {},
        submitting: false,
        submittingParentId: null,
        error: null,
      };
      renderShell();
      try {
        const items = await window.DataService.getPostComments(postId);
        state.expandedComments[postId] = {
          loading: false,
          items,
          draft: '',
          replyToCommentId: null,
          replyDrafts: {},
          submitting: false,
          submittingParentId: null,
          error: null,
        };
      } catch (err) {
        state.expandedComments[postId] = {
          loading: false,
          items: [],
          draft: '',
          replyToCommentId: null,
          replyDrafts: {},
          submitting: false,
          submittingParentId: null,
          error: err?.message || 'Unable to load replies.',
        };
      }
      renderShell();
      return;
    }

    const replyToCommentBtn = e.target.closest('[data-reply-to-comment]');
    if (replyToCommentBtn) {
      const commentId = replyToCommentBtn.getAttribute('data-reply-to-comment');
      const postId = replyToCommentBtn.getAttribute('data-post-id');
      const entry = state.expandedComments[postId];
      if (!entry) return;
      entry.replyToCommentId =
        entry.replyToCommentId === commentId ? null : commentId;
      entry.replyDrafts = entry.replyDrafts || {};
      renderShell();
      if (entry.replyToCommentId) {
        const inputEl = document.querySelector(
          `[data-nested-reply-input="${CSS.escape(commentId)}"]`
        );
        inputEl?.focus();
      }
      return;
    }

    const cancelNestedReplyBtn = e.target.closest('[data-cancel-nested-reply]');
    if (cancelNestedReplyBtn) {
      const postId = cancelNestedReplyBtn.getAttribute('data-cancel-nested-reply');
      const entry = state.expandedComments[postId];
      if (entry) {
        entry.replyToCommentId = null;
        renderShell();
      }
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
      const group =
        state.classGroups.find((g) => g.groupId === groupId) ||
        (state.courseDetail.group?.groupId === groupId ? state.courseDetail.group : null);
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
          if (state.courseDetail.group?.groupId === groupId) {
            state.courseDetail.group = {
              ...state.courseDetail.group,
              isMember: false,
              membersCount: Math.max(0, (state.courseDetail.group.membersCount || 1) - 1),
            };
            const myId = getCurrentUserId();
            state.courseDetail.members = state.courseDetail.members.filter(
              (m) => m.userId !== myId
            );
          }
          showToast(`Left ${group.courseCode || 'class group'}.`);
        } else {
          await window.DataService.joinClassGroup(groupId);
          state.classGroups = state.classGroups.map((g) =>
            g.groupId === groupId
              ? { ...g, isMember: true, membersCount: (g.membersCount || 0) + 1 }
              : g
          );
          if (state.courseDetail.group?.groupId === groupId) {
            state.courseDetail.group = {
              ...state.courseDetail.group,
              isMember: true,
              membersCount: (state.courseDetail.group.membersCount || 0) + 1,
            };
            window.DataService.getClassGroupMembers(groupId, { limit: 100 })
              .then((res) => {
                if (state.courseDetail.groupId === groupId) {
                  state.courseDetail.members = res.members || [];
                  renderShell();
                }
              })
              .catch(() => {});
          }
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
      const club =
        state.clubs.find((c) => c.clubId === clubId) ||
        (state.clubDetail.club?.clubId === clubId ? state.clubDetail.club : null);
      if (!club) return;
      const busyKey = `club-${clubId}`;
      if (state.busyIds.has(busyKey)) return;
      state.busyIds.add(busyKey);
      renderShell();
      try {
        const currentStatus = club.membershipStatus || (club.isMember ? 'ACTIVE' : 'NONE');
        if (currentStatus === 'NONE') {
          await window.DataService.joinClub(clubId);
          const applyPending = (c) => ({ ...c, membershipStatus: 'PENDING' });
          state.clubs = state.clubs.map((c) => (c.clubId === clubId ? applyPending(c) : c));
          if (state.clubDetail.club?.clubId === clubId) {
            state.clubDetail.club = applyPending(state.clubDetail.club);
          }
          showToast(`Join request sent to ${club.name}.`);
        } else {
          await window.DataService.leaveClub(clubId);
          const applyLeft = (c) => ({
            ...c,
            isMember: false,
            membershipStatus: 'NONE',
            membersCount:
              currentStatus === 'ACTIVE'
                ? Math.max(0, (c.membersCount || 1) - 1)
                : c.membersCount,
          });
          state.clubs = state.clubs.map((c) => (c.clubId === clubId ? applyLeft(c) : c));
          if (state.clubDetail.club?.clubId === clubId) {
            state.clubDetail.club = applyLeft(state.clubDetail.club);
          }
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
      const ev =
        state.events.find((x) => x.eventId === eventId) ||
        state.clubDetail.events.find((x) => x.eventId === eventId);
      if (!ev) return;
      const busyKey = `event-${eventId}`;
      if (state.busyIds.has(busyKey)) return;
      state.busyIds.add(busyKey);
      renderShell();
      try {
        const res = ev.isGoing
          ? await window.DataService.cancelEventGoing(eventId)
          : await window.DataService.markEventGoing(eventId);
        const updateEv = (item) =>
          item.eventId === eventId
            ? {
                ...item,
                isGoing: Boolean(res.isGoing),
                goingCount: Number(res.goingCount ?? item.goingCount ?? 0),
              }
            : item;
        state.events = state.events.map(updateEv);
        state.clubDetail.events = state.clubDetail.events.map(updateEv);
        showToast(
          res.isGoing
            ? `You're marked as Going to "${ev.title}".`
            : `Removed from Going.`
        );
      } catch (err) {
        showToast(err?.message || 'Unable to update attendance.', true);
      } finally {
        state.busyIds.delete(busyKey);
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

    const reviewClubJoinBtn = e.target.closest('[data-review-club-join]');
    if (reviewClubJoinBtn) {
      const requestId = reviewClubJoinBtn.getAttribute('data-review-club-join');
      const clubId = reviewClubJoinBtn.getAttribute('data-club-id');
      const decision = reviewClubJoinBtn.getAttribute('data-decision');
      const studentName = reviewClubJoinBtn.getAttribute('data-student-name') || 'Student';
      const busyKey = `join-req-${requestId}`;
      if (!requestId || !clubId || !decision || state.busyIds.has(busyKey)) return;

      state.busyIds.add(busyKey);
      renderShell();
      try {
        await window.DataService.reviewClubJoinRequest(clubId, requestId, {
          status: decision,
        });
        state.clubDetail.joinRequests = state.clubDetail.joinRequests.filter(
          (r) => r.requestId !== requestId
        );
        const nextPendingCount = state.clubDetail.joinRequests.length;
        if (decision === 'APPROVED') {
          const [updatedClub, membersRes] = await Promise.all([
            window.DataService.getClub(clubId),
            window.DataService.getClubMembers(clubId, { limit: 100 }),
          ]);
          state.clubDetail.club = {
            ...updatedClub,
            pendingRequestsCount: nextPendingCount,
          };
          state.clubDetail.members = membersRes.members || [];
          state.clubs = state.clubs.map((c) =>
            c.clubId === clubId
              ? { ...c, ...updatedClub, pendingRequestsCount: nextPendingCount }
              : c
          );
          showToast(`${studentName} has been approved and added to the club.`);
        } else {
          if (state.clubDetail.club?.clubId === clubId) {
            state.clubDetail.club = {
              ...state.clubDetail.club,
              pendingRequestsCount: nextPendingCount,
            };
          }
          state.clubs = state.clubs.map((c) =>
            c.clubId === clubId
              ? { ...c, pendingRequestsCount: nextPendingCount }
              : c
          );
          showToast(`Declined join request from ${studentName}.`);
        }
      } catch (err) {
        showToast(err?.message || 'Unable to review membership request.', true);
      } finally {
        state.busyIds.delete(busyKey);
        renderShell();
      }
      return;
    }

    const reviewAdminClubBtn = e.target.closest('[data-review-admin-club-req]');
    if (reviewAdminClubBtn) {
      const requestId = reviewAdminClubBtn.getAttribute('data-review-admin-club-req');
      const decision = reviewAdminClubBtn.getAttribute('data-decision');
      const busyKey = `admin-club-req-${requestId}`;
      if (!requestId || !decision || state.busyIds.has(busyKey)) return;

      const reqItem = state.adminClubRequests.find((r) => r.requestId === requestId);
      const reviewNote = (state.adminClubRequestNotes[requestId] || '').trim() || null;

      state.busyIds.add(busyKey);
      renderShell();
      try {
        await window.DataService.reviewAdminClubRequest(requestId, {
          status: decision,
          reviewNote,
        });
        state.adminClubRequests = state.adminClubRequests.filter(
          (r) => r.requestId !== requestId
        );
        delete state.adminClubRequestNotes[requestId];

        if (decision === 'APPROVED') {
          const refreshedClubs = await window.DataService.getClubs().catch(() => null);
          if (Array.isArray(refreshedClubs)) {
            state.clubs = refreshedClubs;
          }
          const clubName = reqItem?.proposedName || 'New club';
          const presidentName = reqItem?.requester?.fullName || 'The requesting student';
          showToast(
            `"${clubName}" approved and created! ${presidentName} is now the club president.`
          );
        } else {
          showToast(
            `Rejected club proposal "${reqItem?.proposedName || 'request'}".`
          );
        }
      } catch (err) {
        showToast(err?.message || 'Unable to review club creation request.', true);
      } finally {
        state.busyIds.delete(busyKey);
        renderShell();
      }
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
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'post-composer-input') {
      state.newPostContent = e.target.value;
    }
    if (e.target.id === 'course-post-input') {
      state.courseDetail.newPostContent = e.target.value;
    }
    if (e.target.id === 'club-post-input') {
      state.clubDetail.newPostContent = e.target.value;
    }
    if (e.target.id === 'edit-post-content' && state.editPostModal) {
      state.editPostModal.content = e.target.value;
      state.editPostModal.error = null;
    }
    if (e.target.id === 'course-files-search') {
      state.courseDetail.filesSearch = e.target.value;
      if (courseFilesTimer) clearTimeout(courseFilesTimer);
      const groupId = state.courseDetail.groupId;
      courseFilesTimer = setTimeout(() => {
        if (state.activeSection === 'course_detail' && state.courseDetail.groupId === groupId) {
          loadCourseGroupFiles(groupId);
        }
      }, 250);
    }
    if (e.target.id === 'club-files-search') {
      state.clubDetail.filesSearch = e.target.value;
      if (clubFilesTimer) clearTimeout(clubFilesTimer);
      const clubId = state.clubDetail.clubId;
      clubFilesTimer = setTimeout(() => {
        if (state.activeSection === 'club_detail' && state.clubDetail.clubId === clubId) {
          loadClubFiles(clubId);
        }
      }, 250);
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
    const nestedParentId = e.target.getAttribute?.('data-nested-reply-input');
    if (nestedParentId) {
      const postId = e.target.getAttribute?.('data-post-id');
      if (postId && state.expandedComments[postId]) {
        state.expandedComments[postId].replyDrafts =
          state.expandedComments[postId].replyDrafts || {};
        state.expandedComments[postId].replyDrafts[nestedParentId] = e.target.value;
      }
    }
    const clubReqNoteId = e.target.getAttribute?.('data-club-request-note');
    if (clubReqNoteId) {
      state.adminClubRequestNotes[clubReqNoteId] = e.target.value;
    }
  });

  document.addEventListener('change', async (e) => {
    if (e.target.id === 'post-type-select') {
      state.newPostType = e.target.value;
    }
    if (e.target.id === 'club-post-type-select') {
      state.clubDetail.newPostType = e.target.value;
    }
    if (e.target.id === 'admin-report-category' && state.adminDeleteModal) {
      state.adminDeleteModal.reasonCategory = e.target.value;
    }
    if (e.target.id === 'post-attachment-input') {
      state.postAttachmentFile = e.target.files?.[0] || null;
      renderShell();
    }
    if (e.target.id === 'course-post-files-input') {
      const picked = Array.from(e.target.files || []);
      if (picked.length) {
        state.courseDetail.newPostFiles = [
          ...state.courseDetail.newPostFiles,
          ...picked,
        ].slice(0, 10);
        renderShell();
      }
    }
    if (e.target.id === 'club-post-files-input') {
      const picked = Array.from(e.target.files || []);
      if (picked.length) {
        state.clubDetail.newPostFiles = [
          ...state.clubDetail.newPostFiles,
          ...picked,
        ].slice(0, 10);
        renderShell();
      }
    }
    if (e.target.id === 'edit-post-files-input' && state.editPostModal) {
      const picked = Array.from(e.target.files || []);
      if (picked.length) {
        state.editPostModal.newFiles = [
          ...state.editPostModal.newFiles,
          ...picked,
        ].slice(0, 10);
        renderModal();
      }
    }
    if (e.target.id === 'chat-file-input') {
      const picked = Array.from(e.target.files || []);
      if (picked.length) {
        state.chat.pendingFiles = [
          ...(state.chat.pendingFiles || []),
          ...picked,
        ].slice(0, 5);
        renderShell();
      }
    }
    if (e.target.id === 'profile-major-select') {
      state.profileView.selectedDepartmentId = e.target.value;
      state.profileView.majorError = null;
      renderShell();
    }
    if (e.target.id === 'profile-avatar-input') {
      const file = e.target.files?.[0] || null;
      if (!file || state.profileView.avatarBusy) return;
      if (!ACCEPTED_AVATAR_TYPES.includes((file.type || '').toLowerCase())) {
        showToast('Please choose a JPG, PNG, WEBP, or GIF image.', true);
        return;
      }
      if (file.size > MAX_AVATAR_BYTES) {
        showToast('Profile picture must be 5 MB or smaller.', true);
        return;
      }

      state.profileView.avatarBusy = true;
      renderShell();
      try {
        const uploaded = await window.ApiClient.uploadFile(file, 'avatar');
        const updated = await window.DataService.updateMyProfile({
          avatarUrl: uploaded.publicUrl,
        });
        syncCurrentUserAvatar(updated?.avatarUrl || uploaded.publicUrl);
        showToast('Profile picture updated across Almaarefa Network!');
      } catch (err) {
        showToast(err?.message || 'Unable to upload profile picture.', true);
      } finally {
        state.profileView.avatarBusy = false;
        renderShell();
      }
    }
  });

  document.addEventListener('submit', async (e) => {
    if (e.target.id === 'edit-post-modal-form') {
      e.preventDefault();
      const modal = state.editPostModal;
      if (!modal || modal.submitting) return;
      const content = (
        document.getElementById('edit-post-content')?.value ||
        modal.content ||
        ''
      ).trim();
      if (!content) {
        modal.error = 'Post content cannot be empty.';
        renderModal();
        return;
      }

      modal.submitting = true;
      modal.error = null;
      renderModal();
      try {
        const nextAttachments = [...modal.attachments];
        for (const file of modal.newFiles) {
          const uploaded = await window.ApiClient.uploadFile(file, 'attachment');
          nextAttachments.push({
            type: (uploaded.fileType || file.type || '').startsWith('image/')
              ? 'IMAGE'
              : 'DOCUMENT',
            url: uploaded.publicUrl,
            name: uploaded.fileName,
            mimeType: uploaded.fileType,
            sizeBytes: uploaded.sizeBytes,
          });
        }

        const updated = await window.DataService.updatePost(modal.postId, {
          content,
          attachments: nextAttachments,
        });
        syncPostInLists(modal.postId, () => updated);

        if (updated.clubId && state.clubDetail.clubId === updated.clubId) {
          const [filesRes, updatedClub] = await Promise.all([
            window.DataService.getClubFiles(updated.clubId, { limit: 100 }),
            window.DataService.getClub(updated.clubId),
          ]);
          state.clubDetail.files = filesRes.files || [];
          state.clubDetail.club = updatedClub;
        } else if (
          updated.classGroupId &&
          state.courseDetail.groupId === updated.classGroupId
        ) {
          const [filesRes, updatedGroup] = await Promise.all([
            window.DataService.getClassGroupFiles(updated.classGroupId, { limit: 100 }),
            window.DataService.getClassGroup(updated.classGroupId),
          ]);
          state.courseDetail.files = filesRes.files || [];
          state.courseDetail.group = updatedGroup;
        }

        state.editPostModal = null;
        showToast('Post updated.');
        renderShell();
      } catch (err) {
        modal.submitting = false;
        modal.error = err?.message || 'Unable to update post.';
        renderModal();
      }
      return;
    }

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
      const pendingFiles = state.chat.pendingFiles || [];
      if (
        (!text && pendingFiles.length === 0) ||
        state.chat.sending ||
        !state.chat.roomType ||
        !state.chat.roomId
      ) {
        return;
      }

      state.chat.sending = true;
      const sendBtn = document.getElementById('chat-send-btn');
      if (sendBtn) sendBtn.disabled = true;

      try {
        const attachments = [];
        for (const file of pendingFiles) {
          const uploadCategory =
            state.chat.roomType === 'club' ? 'club_chat' : 'attachment';
          const extraBody =
            state.chat.roomType === 'club'
              ? { clubId: state.chat.roomId }
              : {};
          const uploaded = await window.ApiClient.uploadFile(
            file,
            uploadCategory,
            extraBody
          );
          attachments.push({
            type: (uploaded.fileType || file.type || '').startsWith('image/')
              ? 'IMAGE'
              : 'DOCUMENT',
            url: uploaded.publicUrl,
            name: uploaded.fileName,
            mimeType: uploaded.fileType,
            sizeBytes: uploaded.sizeBytes,
            uploadId: uploaded.uploadId,
          });
        }

        const created = await window.DataService.sendChatMessage(
          state.chat.roomType,
          state.chat.roomId,
          text,
          attachments
        );
        state.chat.draft = '';
        state.chat.pendingFiles = [];
        if (inputEl) inputEl.value = '';
        renderShell();
        appendChatMessage(created);
      } catch (err) {
        showToast(err?.message || 'Failed to send message.', true);
      } finally {
        state.chat.sending = false;
        if (sendBtn) sendBtn.disabled = false;
        document.getElementById('chat-message-input')?.focus();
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

    if (e.target.id === 'course-post-composer-form') {
      e.preventDefault();
      const cd = state.courseDetail;
      if (!cd.groupId || cd.isPublishing) return;

      const rawContent = (cd.newPostContent || '').trim();
      const hasFiles = cd.newPostFiles.length > 0;
      if (!rawContent && !hasFiles) {
        showToast('Write a message or attach a file before posting.', true);
        return;
      }
      const content =
        rawContent ||
        `Shared ${pluralize(cd.newPostFiles.length, 'study file')}: ${cd.newPostFiles
          .map((f) => f.name)
          .join(', ')}`;

      cd.isPublishing = true;
      renderShell();
      try {
        const attachments = [];
        for (const file of cd.newPostFiles) {
          const uploaded = await window.ApiClient.uploadFile(file, 'attachment');
          attachments.push({
            type: (uploaded.fileType || file.type || '').startsWith('image/')
              ? 'IMAGE'
              : 'DOCUMENT',
            url: uploaded.publicUrl,
            name: uploaded.fileName,
            mimeType: uploaded.fileType,
            sizeBytes: uploaded.sizeBytes,
          });
        }

        const created = await window.DataService.createPost({
          postType: 'ACADEMIC',
          classGroupId: cd.groupId,
          content,
          attachments,
        });

        cd.posts = [created, ...cd.posts];
        cd.newPostContent = '';
        cd.newPostFiles = [];

        const [filesRes, updatedGroup] = await Promise.all([
          window.DataService.getClassGroupFiles(cd.groupId, {
            search: cd.filesSearch || undefined,
            type: cd.filesType || 'all',
            limit: 100,
          }),
          window.DataService.getClassGroup(cd.groupId),
        ]);
        cd.files = filesRes.files || [];
        cd.group = updatedGroup;
        state.classGroups = state.classGroups.map((g) =>
          g.groupId === cd.groupId ? { ...g, ...updatedGroup } : g
        );

        showToast(
          attachments.length
            ? 'Post & files shared with the course group!'
            : 'Posted to the course group!'
        );
      } catch (err) {
        showToast(err?.message || 'Failed to publish course post.', true);
      } finally {
        cd.isPublishing = false;
        renderShell();
      }
      return;
    }

    if (e.target.id === 'club-post-composer-form') {
      e.preventDefault();
      const cd = state.clubDetail;
      if (!cd.clubId || cd.isPublishing) return;

      const rawContent = (cd.newPostContent || '').trim();
      const hasFiles = cd.newPostFiles.length > 0;
      if (!rawContent && !hasFiles) {
        showToast('Write a message or attach a file before posting.', true);
        return;
      }
      const content =
        rawContent ||
        `Shared ${pluralize(cd.newPostFiles.length, 'club file')}: ${cd.newPostFiles
          .map((f) => f.name)
          .join(', ')}`;

      cd.isPublishing = true;
      renderShell();
      try {
        const attachments = [];
        for (const file of cd.newPostFiles) {
          const uploaded = await window.ApiClient.uploadFile(file, 'attachment');
          attachments.push({
            type: (uploaded.fileType || file.type || '').startsWith('image/')
              ? 'IMAGE'
              : 'DOCUMENT',
            url: uploaded.publicUrl,
            name: uploaded.fileName,
            mimeType: uploaded.fileType,
            sizeBytes: uploaded.sizeBytes,
          });
        }

        const created = await window.DataService.createPost({
          postType: cd.newPostType || 'CLUB_EVENT',
          clubId: cd.clubId,
          content,
          attachments,
        });

        cd.posts = [created, ...cd.posts];
        cd.newPostContent = '';
        cd.newPostFiles = [];

        const [filesRes, updatedClub] = await Promise.all([
          window.DataService.getClubFiles(cd.clubId, {
            search: cd.filesSearch || undefined,
            type: cd.filesType || 'all',
            limit: 100,
          }),
          window.DataService.getClub(cd.clubId),
        ]);
        cd.files = filesRes.files || [];
        cd.club = updatedClub;
        state.clubs = state.clubs.map((c) =>
          c.clubId === cd.clubId ? { ...c, ...updatedClub } : c
        );

        showToast(
          attachments.length
            ? 'Club post & files published!'
            : 'Club post published!'
        );
      } catch (err) {
        showToast(err?.message || 'Failed to publish club post.', true);
      } finally {
        cd.isPublishing = false;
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
              type: (uploaded.fileType || state.postAttachmentFile.type || '').startsWith('image/')
                ? 'IMAGE'
                : 'DOCUMENT',
              url: uploaded.publicUrl,
              name: uploaded.fileName,
              mimeType: uploaded.fileType,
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

    if (e.target.id === 'profile-major-form') {
      e.preventDefault();
      const pv = state.profileView;
      const p = pv.profile;
      if (!p || pv.majorBusy) return;
      if (p.canChangeMajor === false && p.nextMajorChangeAt) {
        pv.majorError = `You can only change your major once every 30 days. You can change your major again on ${formatFullDate(p.nextMajorChangeAt)}.`;
        renderShell();
        return;
      }
      const nextDeptId =
        document.getElementById('profile-major-select')?.value ||
        pv.selectedDepartmentId ||
        '';
      if (!nextDeptId) {
        pv.majorError = 'Please select an academic major.';
        renderShell();
        return;
      }
      if (nextDeptId === (p.departmentId || '')) {
        showToast('Your major is already set to this department.');
        return;
      }

      pv.majorBusy = true;
      pv.majorError = null;
      renderShell();
      try {
        const updated = await window.DataService.updateMyProfile({
          departmentId: nextDeptId,
        });
        pv.profile = updated;
        pv.selectedDepartmentId = updated?.departmentId || nextDeptId;
        syncCurrentUserMajor(updated);
        showToast(
          `Major updated to ${updated?.department?.name || 'selected department'}.`
        );
      } catch (err) {
        pv.majorError = err?.message || 'Unable to update your major.';
        showToast(pv.majorError, true);
      } finally {
        pv.majorBusy = false;
        renderShell();
      }
      return;
    }

    const nestedReplyPostId = e.target.getAttribute?.('data-nested-reply-form');
    if (nestedReplyPostId && state.expandedComments[nestedReplyPostId]) {
      e.preventDefault();
      const parentCommentId = e.target.getAttribute?.('data-parent-comment-id');
      const entry = state.expandedComments[nestedReplyPostId];
      const text = ((entry.replyDrafts && entry.replyDrafts[parentCommentId]) || '').trim();
      if (!parentCommentId || !text || entry.submittingParentId) return;

      entry.submittingParentId = parentCommentId;
      entry.error = null;
      renderShell();
      try {
        const created = await window.DataService.createPostComment(
          nestedReplyPostId,
          text,
          parentCommentId
        );
        entry.items = [...entry.items, created];
        if (entry.replyDrafts) {
          delete entry.replyDrafts[parentCommentId];
        }
        entry.replyToCommentId = null;
        syncPostInLists(nestedReplyPostId, (p) => ({
          ...p,
          stats: {
            ...p.stats,
            commentsCount: (p.stats?.commentsCount || 0) + 1,
          },
        }));
      } catch (err) {
        entry.error = err?.message || 'Failed to send reply.';
      } finally {
        entry.submittingParentId = null;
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
