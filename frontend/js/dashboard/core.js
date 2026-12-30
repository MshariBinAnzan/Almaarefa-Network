(function () {
  const D = (window.DashboardApp = window.DashboardApp || {});

  const { pluralize, formatShortDate, formatEventDate, escapeHtml, safeUrl } =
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
    const qs = new URLSearchParams(window.location.search);
    const profileSubtab = qs.get('subtab') === 'settings' ? 'settings' : 'posts';
    const profileMatch = pathname.match(/^\/profile\/([^/]+)\/?$/i);
    if (profileMatch) {
      return {
        section: 'profile',
        profileUserId: decodeURIComponent(profileMatch[1]),
        profileSubtab,
        groupId: null,
        groupSubtab: 'posts',
        clubId: null,
        clubSubtab: 'posts',
        roomType: null,
        roomId: null,
        hasExplicitRoute: true,
      };
    }
    if (/^\/profile\/?$/i.test(pathname)) {
      return {
        section: 'profile',
        profileUserId: null,
        profileSubtab,
        groupId: null,
        groupSubtab: 'posts',
        clubId: null,
        clubSubtab: 'posts',
        roomType: null,
        roomId: null,
        hasExplicitRoute: true,
      };
    }
    const clubMatch = pathname.match(/^\/clubs\/([^/]+)\/?$/i);
    if (clubMatch) {
      const sub = qs.get('subtab');
      return {
        section: 'club_detail',
        profileUserId: null,
        profileSubtab: 'posts',
        groupId: null,
        groupSubtab: 'posts',
        clubId: decodeURIComponent(clubMatch[1]),
        clubSubtab:
          sub === 'files' || sub === 'members' || sub === 'requests' || sub === 'feedback'
            ? sub
            : 'posts',
        roomType: null,
        roomId: null,
        hasExplicitRoute: true,
      };
    }
    if (/^\/clubs\/?$/i.test(pathname)) {
      return {
        section: 'clubs',
        profileUserId: null,
        profileSubtab: 'posts',
        groupId: null,
        groupSubtab: 'posts',
        clubId: null,
        clubSubtab: 'posts',
        roomType: null,
        roomId: null,
        hasExplicitRoute: true,
      };
    }

    const params = new URLSearchParams(window.location.search);
    const groupSub = params.get('subtab');
    const hasExplicitRoute = Boolean(
      params.get('tab') ||
        params.get('userId') ||
        params.get('groupId') ||
        params.get('clubId') ||
        (params.get('roomType') && params.get('roomId'))
    );
    return {
      section: params.get('tab') || 'feed',
      profileUserId: params.get('userId') || null,
      profileSubtab: groupSub === 'settings' ? 'settings' : 'posts',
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
      hasExplicitRoute,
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
      feedback: null,
      feedbackLoading: false,
      feedbackError: null,
      feedbackRating: 5,
      feedbackComment: '',
      feedbackAnonymous: false,
      feedbackSubmitting: false,
    },
    events: [],
    myEvents: [],
    editEventModal: null,
    showMyClubRequests: false,
    myClubRequests: [],
    myClubRequestsLoading: false,
    myClubRequestsError: null,
    editClubModal: null,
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
      subtab: initialRoute.profileSubtab || 'posts',
      profile: null,
      posts: [],
      loading: false,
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
    },
    logoutAllModal: null, // { busy, error }
    deactivateModal: null, // { password, confirmChecked, busy, error }
    showEventForm: false,
    isSubmittingEvent: false,
    eventFormError: null,
    eventDraft: null,
    deleteOwnPostModal: null,
    editPostModal: null, // { postId, content, postType, attachments, newFiles, error, submitting }
    adminDeleteModal: null,
    reportModal: null, // { targetType: 'POST'|'COMMENT'|'CHAT', postId, commentId, roomType, roomId, messageId, preview, reason, description, error, submitting }
    supportModal: null, // { message, submitted, error, submitting }
    filePreviewModal: null,
    showClubProposalForm: false,
    isSubmittingClubProposal: false,
    clubProposalError: null,
    showMyCourseRequests: false,
    myCourseRequests: [],
    myCourseRequestsLoading: false,
    myCourseRequestsError: null,
    addCourseGroupModal: null,
    adminReports: [],
    adminPendingCount: 0,
    adminClubRequests: [],
    adminClubRequestsLoading: false,
    adminClubRequestNotes: {},
    confirmingDeleteReportId: null,
    busyIds: new Set(),
  };

  let toastTimer = null;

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
    if (window.I18n?.formatTimeShort) {
      return window.I18n.formatTimeShort(iso);
    }
    return new Date(iso).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function formatFullDate(iso) {
    if (window.I18n?.formatFullDate) {
      return window.I18n.formatFullDate(iso);
    }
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
    D.renderModal();

    if (!needsAuth) return;

    try {
      const res = await window.ApiClient.fetchAuthorizedBlob(url);
      if (!state.filePreviewModal || state.filePreviewModal.url !== url) {
        URL.revokeObjectURL(res.blobUrl);
        return;
      }
      state.filePreviewModal.blobUrl = res.blobUrl;
      state.filePreviewModal.loading = false;
      D.renderModal();
    } catch (err) {
      if (!state.filePreviewModal || state.filePreviewModal.url !== url) return;
      state.filePreviewModal.loading = false;
      state.filePreviewModal.error = err?.message || 'You do not have permission to preview this file.';
      D.renderModal();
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
      userId: userLike?.userId || userLike?.id || profile?.userId || '',
      username: profile.username || userLike?.username || '',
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

  function isUserRestrictedOrMuted(user = state.user) {
    if (!user) return { blocked: false, kind: null, reason: null, mutedUntil: null };
    if (user.isPostingRestricted) {
      return {
        blocked: true,
        kind: 'RESTRICTED',
        reason: user.restrictionReason || null,
        mutedUntil: null,
      };
    }
    if (user.mutedUntil) {
      const expiryMs = new Date(user.mutedUntil).getTime();
      if (!Number.isNaN(expiryMs) && expiryMs > Date.now()) {
        return {
          blocked: true,
          kind: 'MUTED',
          reason: user.muteReason || null,
          mutedUntil: user.mutedUntil,
        };
      }
    }
    return { blocked: false, kind: null, reason: null, mutedUntil: null };
  }

  function renderWriteRestrictionBanner(user = state.user) {
    const status = isUserRestrictedOrMuted(user);
    if (!status.blocked) return '';

    const supportEmail = window.AppConfig?.SUPPORT_EMAIL || 'support@um.edu.sa';
    if (status.kind === 'RESTRICTED') {
      return `
        <div role="alert" class="campus-card rounded-2xl border border-gold-200 bg-gold-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div class="flex items-start gap-3">
            <div class="w-9 h-9 rounded-xl bg-surface-1 border border-gold-200 text-gold-700 flex items-center justify-center shrink-0">
              <i data-lucide="shield-alert" class="w-4 h-4"></i>
            </div>
            <div class="space-y-1">
              <p class="text-xs sm:text-sm font-bold text-slate-900">Posting &amp; Messaging Restricted (Read-Only Mode)</p>
              <p class="text-xs text-slate-700 leading-relaxed">
                You can still view your enrolled courses, clubs, and campus updates. To regain posting privileges, please contact support.
                ${status.reason ? `<span class="block mt-1 text-[11px] text-slate-600"><strong>Reason:</strong> ${escapeHtml(status.reason)}</span>` : ''}
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button
              type="button"
              id="open-support-appeal-btn"
              class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-3.5 min-h-9 rounded-xl cursor-pointer transition-colors shadow-sm"
            >
              <i data-lucide="life-buoy" class="w-3.5 h-3.5"></i>
              <span>Contact Support</span>
            </button>
            <a
              href="mailto:${escapeHtml(supportEmail)}?subject=${encodeURIComponent(window.AppConfig?.SUPPORT_SUBJECT || 'Posting Privileges Review')}"
              class="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline px-2 min-h-9"
            >
              Email
            </a>
          </div>
        </div>
      `;
    }

    return `
      <div role="status" class="campus-card rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex items-start gap-3">
          <i data-lucide="clock" class="w-5 h-5 text-amber-700 shrink-0 mt-0.5"></i>
          <div class="text-xs text-amber-900 space-y-0.5">
            <p class="font-bold">Temporary Timeout Active until ${escapeHtml(formatShortDate(status.mutedUntil))} (${escapeHtml(formatTimeShort(status.mutedUntil))})</p>
            <p>You can continue reading courses, clubs, and chats while your timeout finishes.${status.reason ? ` Reason: ${escapeHtml(status.reason)}` : ''}</p>
          </div>
        </div>
      </div>
    `;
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

  function syncCurrentUserProfile(updatedProfile) {
    const myId = getCurrentUserId();
    const deptId =
      updatedProfile?.departmentId ??
      updatedProfile?.department?.departmentId ??
      state.user?.profile?.departmentId ??
      null;
    const deptName =
      updatedProfile?.department?.name ??
      (updatedProfile?.department === null ? null : state.user?.profile?.departmentName ?? null);
    const deptCode =
      updatedProfile?.departmentCode ??
      updatedProfile?.department?.code ??
      (updatedProfile?.department === null ? null : state.user?.profile?.departmentCode ?? null);
    const fullName = updatedProfile?.fullName ?? state.user?.profile?.fullName;
    const username = updatedProfile?.username ?? state.user?.profile?.username;
    const bio =
      updatedProfile?.bio !== undefined ? updatedProfile.bio : state.user?.profile?.bio;
    const academicYear =
      updatedProfile?.academicYear !== undefined
        ? updatedProfile.academicYear
        : state.user?.profile?.academicYear;

    if (state.user) {
      state.user = {
        ...state.user,
        profile: {
          ...(state.user.profile || {}),
          ...(fullName !== undefined ? { fullName } : {}),
          ...(username !== undefined ? { username } : {}),
          ...(bio !== undefined ? { bio } : {}),
          ...(academicYear !== undefined ? { academicYear } : {}),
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

    const updatePostAuthor = (p) =>
      p.author?.userId === myId
        ? {
            ...p,
            author: {
              ...p.author,
              ...(fullName !== undefined ? { fullName } : {}),
              ...(username !== undefined ? { username } : {}),
              departmentName: deptName || 'Almaarefa University',
              departmentCode: deptCode,
            },
          }
        : p;

    state.posts = state.posts.map(updatePostAuthor);
    state.bookmarks = state.bookmarks.map(updatePostAuthor);
    state.courseDetail.posts = state.courseDetail.posts.map(updatePostAuthor);
    state.clubDetail.posts = state.clubDetail.posts.map(updatePostAuthor);
    state.profileView.posts = state.profileView.posts.map(updatePostAuthor);

    const updateMember = (m) =>
      m.userId === myId
        ? {
            ...m,
            ...(fullName !== undefined ? { fullName } : {}),
            ...(username !== undefined ? { username } : {}),
          }
        : m;
    state.courseDetail.members = state.courseDetail.members.map(updateMember);
    state.clubDetail.members = state.clubDetail.members.map(updateMember);

    const updateFileUploader = (f) =>
      f.uploader?.userId === myId
        ? {
            ...f,
            uploader: {
              ...f.uploader,
              ...(fullName !== undefined ? { fullName } : {}),
              ...(username !== undefined ? { username } : {}),
            },
          }
        : f;
    state.courseDetail.files = state.courseDetail.files.map(updateFileUploader);
    state.clubDetail.files = state.clubDetail.files.map(updateFileUploader);

    Object.keys(state.expandedComments).forEach((pid) => {
      const entry = state.expandedComments[pid];
      if (entry?.items?.length) {
        entry.items = entry.items.map((c) =>
          c.author?.userId === myId
            ? {
                ...c,
                author: {
                  ...c.author,
                  ...(fullName !== undefined ? { fullName } : {}),
                  ...(username !== undefined ? { username } : {}),
                },
              }
            : c
        );
      }
    });
  }

  function syncCurrentUserMajor(updatedProfile) {
    syncCurrentUserProfile(updatedProfile);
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
    const displayMsg = window.I18n?.tr ? window.I18n.tr(msg) : msg;
    const dismissLabel = window.I18n?.t ? window.I18n.t('common.dismissNotification') : 'Dismiss notification';

    container.innerHTML = `
      <div class="pointer-events-auto max-w-sm bg-toast text-toast-fg ps-4 pe-2 py-2 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 border border-line">
        <i data-lucide="${iconName}" class="w-4 h-4 ${iconColor} shrink-0"></i>
        <span class="flex-1">${escapeHtml(displayMsg)}</span>
        <button type="button" id="dismiss-toast" aria-label="${escapeHtml(dismissLabel)}" class="p-2 rounded text-toast-muted hover:text-toast-fg hover:bg-toast-hover transition-colors cursor-pointer">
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

  let lastHealthPayload = null;
  let lastHealthOffline = false;

  function setApiBadge(health, offline = false) {
    lastHealthPayload = health;
    lastHealthOffline = offline;
    const badge = document.getElementById('api-status-badge');
    if (!badge) return;
    const t = window.I18n?.t?.bind(window.I18n);
    if (offline) {
      badge.textContent = t ? t('dashboard.apiOffline') : 'API Offline';
      badge.className =
        'text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-red-50 text-red-700 border-red-200';
      return;
    }
    const modeLabel =
      health?.authMode === 'supabase'
        ? t
          ? t('dashboard.apiSupabase')
          : 'Supabase'
        : t
        ? t('dashboard.apiLocal')
        : 'Local API';
    const liveWord = t ? t('dashboard.apiLive') : 'Live';
    const rlsLabel = health?.rlsEnforced ? ' • RLS' : '';
    badge.textContent = `${liveWord} · ${modeLabel}${rlsLabel}`;
    badge.className =
      'text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200';
  }

  function getNavItems() {
    const t = window.I18n?.t?.bind(window.I18n);
    const isAr = window.I18n?.isRtl?.();
    const items = [
      { id: 'feed', label: t ? t('dashboard.navFeed') : 'Campus Feed', shortLabel: isAr ? 'الساحة' : 'Campus', icon: 'home' },
      { id: 'bookmarks', label: t ? t('dashboard.navBookmarks') : 'Bookmarks', shortLabel: isAr ? 'المحفوظات' : 'Bookmarks', icon: 'bookmark' },
      { id: 'courses', label: t ? t('dashboard.navCourses') : 'Course Groups', shortLabel: isAr ? 'المقررات' : 'Course', icon: 'book-open' },
      { id: 'clubs', label: t ? t('dashboard.navClubs') : 'Student Clubs', shortLabel: isAr ? 'الأندية' : 'Student', icon: 'users' },
      { id: 'calendar', label: t ? t('dashboard.navCalendar') : 'Events Calendar', shortLabel: isAr ? 'الفعاليات' : 'Events', icon: 'calendar' },
      { id: 'profile', label: t ? t('dashboard.navProfile') : 'My Profile', shortLabel: isAr ? 'ملفي' : 'My', icon: 'user' },
    ];
    if (state.user?.role === 'ADMIN') {
      items.push({ id: 'admin', label: t ? t('dashboard.navAdmin') : 'Moderation Panel', shortLabel: isAr ? 'الإشراف' : 'Moderation', icon: 'shield-alert' });
    }
    return items;
  }


  function refreshApiBadge() {
    setApiBadge(lastHealthPayload, lastHealthOffline);
  }

  function renderShell() {
    const { user } = state;
    if (!user) return;

    const isAdmin = user.role === 'ADMIN';
    if (state.activeSection === 'admin' && !isAdmin) {
      state.activeSection = 'feed';
    }
    const inAdminWorkspace = isAdmin && state.activeSection === 'admin';

    const studentSidebar = document.getElementById('student-sidebar');
    if (studentSidebar) {
      studentSidebar.className = inAdminWorkspace
        ? 'hidden'
        : 'hidden md:block md:col-span-3 lg:col-span-3';
    }

    const mainContentEl = document.getElementById('main-content');
    if (mainContentEl) {
      mainContentEl.className = inAdminWorkspace
        ? 'md:col-span-12 lg:col-span-12'
        : 'md:col-span-9 lg:col-span-9';
    }

    const navbarSupportBtn = document.getElementById('navbar-support-btn');
    if (navbarSupportBtn) {
      navbarSupportBtn.classList.toggle('hidden', isAdmin);
    }

    const modeAnchor = document.getElementById('admin-mode-switch-anchor');
    if (modeAnchor) {
      if (isAdmin) {
        modeAnchor.classList.remove('hidden');
        modeAnchor.innerHTML = inAdminWorkspace
          ? `<button type="button" data-switch-admin-mode="campus" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-line bg-surface-1 hover:bg-surface-2 text-xs font-semibold text-slate-700 hover:text-brand-700 transition-colors cursor-pointer whitespace-nowrap">
               <i data-lucide="globe" class="w-3.5 h-3.5 text-brand-600"></i>
               <span>Campus View</span>
             </button>`
          : `<button type="button" data-switch-admin-mode="admin" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap">
               <i data-lucide="shield-check" class="w-3.5 h-3.5"></i>
               <span>Admin Console</span>
               ${
                 state.adminPendingCount > 0
                   ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-truewhite/20 text-truewhite tabular-nums">${state.adminPendingCount}</span>`
                   : ''
               }
             </button>`;
      } else {
        modeAnchor.classList.add('hidden');
        modeAnchor.innerHTML = '';
      }
    }

    const navUser = document.getElementById('navbar-user');
    if (navUser) {
      const myId = getCurrentUserId();
      const fullName = user.profile?.fullName || user.universityEmail;
      const rawDeptName =
        user.profile?.departmentName ||
        user.profile?.department?.name ||
        user.universityEmail;
      const deptName =
        user.profile?.departmentName || user.profile?.department?.name
          ? window.I18n?.translateDepartment
            ? window.I18n.translateDepartment(
                user.profile?.department || rawDeptName,
                user.profile?.departmentCode
              )
            : rawDeptName
          : rawDeptName;
      const roleLabel = window.I18n?.translateRole
        ? window.I18n.translateRole(user.role)
        : user.role;
      navUser.innerHTML = `
        <a
          href="/profile/${escapeHtml(myId || '')}"
          data-open-profile="${escapeHtml(myId || '')}"
          class="group flex items-center gap-3.5 cursor-pointer rounded-xl px-3 py-1.5 hover:bg-surface-2 transition-colors"
          title="View your profile"
        >
          <div class="text-end hidden sm:block min-w-0">
            <div class="flex items-center justify-end gap-1.5 font-semibold">
              <span data-i18n-skip class="text-sm text-slate-900 group-hover:text-brand-700 group-hover:underline truncate max-w-[170px] xl:max-w-[230px]">${escapeHtml(fullName)}</span>
              <i data-lucide="check-circle-2" class="w-4 h-4 text-gold-600 shrink-0" title="Verified Student"></i>
            </div>
            <div class="flex items-center justify-end gap-2.5 mt-0.5 text-xs text-slate-500">
              <span data-i18n-skip class="truncate max-w-[140px] xl:max-w-[200px]">${escapeHtml(deptName)}</span>
              <span data-i18n-skip class="px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded font-medium text-[10px] shrink-0">${escapeHtml(roleLabel)}</span>
            </div>
          </div>
          ${renderUserAvatar(user, 'md', 'group-hover:ring-2 group-hover:ring-brand-500/40 transition')}
        </a>
        <button type="button" id="logout-btn" title="Sign out" aria-label="Sign out" class="p-2.5 font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-xl transition cursor-pointer shrink-0">
          <i data-lucide="log-out" class="w-4 h-4 rtl-flip"></i>
        </button>
      `;
    }

    const trustStatus = document.getElementById('trust-card-status');
    if (trustStatus) {
      const t = window.I18n?.t?.bind(window.I18n);
      trustStatus.textContent =
        user.role === 'ADMIN'
          ? t
            ? t('dashboard.statusAdmin')
            : 'Status: Campus Administrator'
          : t
          ? t('dashboard.statusStudent')
          : 'Status: Verified Student';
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
              class="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm transition text-start cursor-pointer ${
                isActive
                  ? 'nav-active-rail bg-brand-50 text-brand-700 font-semibold'
                  : 'text-slate-600 hover:bg-surface-2 hover:text-slate-900 font-medium'
              }"
            >
              <span class="flex items-center gap-3 min-w-0">
                <i data-lucide="${item.icon}" class="w-5 h-5 shrink-0 ${isActive ? 'text-brand-600' : 'text-slate-400'}"></i>
                <span class="truncate">${item.label}</span>
              </span>
              ${
                item.id === 'admin' && state.adminPendingCount > 0
                  ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-gold-50 text-gold-700 border border-gold-200 tabular-nums shrink-0">${state.adminPendingCount}</span>`
                  : ''
              }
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
              class="relative flex flex-col items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer shrink-0 ${
                isActive ? 'text-brand-700 font-semibold' : 'text-slate-500 font-medium'
              }"
            >
              <i data-lucide="${item.icon}" class="w-5 h-5"></i>
              <span>${escapeHtml(item.shortLabel || item.label.split(' ')[0])}</span>
              ${
                item.id === 'admin' && state.adminPendingCount > 0
                  ? `<span class="absolute top-0.5 end-0.5 min-w-4 h-4 px-1 rounded-full bg-red-600 text-inverse text-[9px] font-bold flex items-center justify-center tabular-nums">${state.adminPendingCount}</span>`
                  : ''
              }
            </button>
          `;
        })
        .join('');
    }

    renderMainSection();
    D.renderModal();
    if (window.lucide) window.lucide.createIcons();
    if (window.I18n?.translateSubtree) {
      if (modeAnchor) window.I18n.translateSubtree(modeAnchor);
      if (navUser) window.I18n.translateSubtree(navUser);
      const mainEl = document.getElementById('main-content');
      if (mainEl) window.I18n.translateSubtree(mainEl);
      const modalEl = document.getElementById('modal-container');
      if (modalEl) window.I18n.translateSubtree(modalEl);
    }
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

    let html = '';
    if (state.activeSection === 'feed') html = D.renderFeedSection();
    else if (state.activeSection === 'bookmarks') html = D.renderBookmarksSection();
    else if (state.activeSection === 'courses') html = D.renderCoursesSection();
    else if (state.activeSection === 'course_detail') html = D.renderCourseDetailSection();
    else if (state.activeSection === 'clubs') html = D.renderClubsSection();
    else if (state.activeSection === 'club_detail') html = D.renderClubDetailSection();
    else if (state.activeSection === 'chat') html = D.renderChatSection();
    else if (state.activeSection === 'calendar') html = D.renderCalendarSection();
    else if (state.activeSection === 'profile') html = D.renderProfileSection();
    else if (state.activeSection === 'admin') html = renderAdminSection();

    const adminCampusBanner =
      state.user?.role === 'ADMIN' && state.activeSection !== 'admin'
        ? `<div class="mb-5 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-brand-50 border border-brand-200 text-xs">
             <div class="flex items-center gap-2 text-brand-700 font-semibold">
               <i data-lucide="shield-check" class="w-4 h-4 shrink-0"></i>
               <span>Admin Campus View — Inline moderation actions are active across posts, comments, and live chat.</span>
             </div>
             <button type="button" data-switch-admin-mode="admin" class="inline-flex items-center gap-1.5 px-3 min-h-8 rounded-lg bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold cursor-pointer">
               <i data-lucide="layout-dashboard" class="w-3.5 h-3.5"></i>
               <span>Back to Admin Console</span>
             </button>
           </div>`
        : '';

    main.innerHTML = adminCampusBanner + html;
  }


  function renderAdminSection() {
    if (window.AdminPanel && typeof window.AdminPanel.renderSection === 'function') {
      return window.AdminPanel.renderSection();
    }
    return `
      <div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-sm text-slate-600">
        Loading Enterprise Admin Console…
      </div>
    `;
  }


  function leaveAdminSectionIfNeeded(nextSection) {
    if (state.activeSection === 'admin' && nextSection !== 'admin') {
      window.AdminPanel?.cleanup?.();
    }
  }


  function setAdminPendingCount(count) {
    const next = Math.max(0, Number(count || 0));
    if (state.adminPendingCount !== next) {
      state.adminPendingCount = next;
      renderShell();
    }
  }

  Object.assign(D, {
    ACCEPTED_POST_FILE_ATTR,
    ACCEPTED_AVATAR_TYPES,
    MAX_AVATAR_BYTES,
    initialRoute,
    state,
    parseInitialRoute,
    getCurrentUserId,
    isOwnPost,
    canManagePostClub,
    isPostBookmarked,
    getEventOwnerLabel,
    formatTimeShort,
    formatFullDate,
    formatCourseGroupTitle,
    formatFileSize,
    getFileMeta,
    isProtectedFileUrl,
    closeFilePreviewModal,
    openFilePreview,
    triggerProtectedDownload,
    renderUserAvatar,
    isUserRestrictedOrMuted,
    renderWriteRestrictionBanner,
    syncCurrentUserAvatar,
    syncCurrentUserProfile,
    syncCurrentUserMajor,
    getTodayDateValue,
    updateBrowserUrl,
    updateScrollFade,
    bindHorizontalScrollers,
    showToast,
    setApiBadge,
    refreshApiBadge,
    getNavItems,
    renderShell,
    renderMainSection,
    renderAdminSection,
    leaveAdminSectionIfNeeded,
    setAdminPendingCount,
  });
})();
