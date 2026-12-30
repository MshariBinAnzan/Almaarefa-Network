(function () {
  const D = window.DashboardApp;

  D.bindClickEvents = function bindClickEvents() {
    const {
      state,
      getCurrentUserId,
      isOwnPost,
      canManagePostClub,
      isPostBookmarked,
      closeFilePreviewModal,
      openFilePreview,
      triggerProtectedDownload,
      syncCurrentUserAvatar,
      getTodayDateValue,
      updateBrowserUrl,
      closeChatStream,
      showToast,
      renderUserSearchDropdown,
      renderShell,
      renderModal,
      findPostById,
      syncPostInLists,
      removePostFromState,
      openProfile,
      loadCourseGroupFiles,
      openCourseGroup,
      loadClubFiles,
      loadClubJoinRequests,
      leaveAdminSectionIfNeeded,
      loadMyClubRequests,
      loadClubFeedback,
      openClubDetail,
      openChat,
      loadBookmarksOnly,
      loadFeedOnly,
      bootstrapDashboard,
    } = D;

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
      leaveAdminSectionIfNeeded('feed');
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
      if (state.addCourseGroupModal && !state.addCourseGroupModal.submitting) {
        state.addCourseGroupModal = null;
        renderModal();
        return;
      }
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
        return;
      }
      if (state.reportModal && !state.reportModal.submitting) {
        state.reportModal = null;
        renderModal();
        return;
      }
      if (state.supportModal && !state.supportModal.submitting) {
        state.supportModal = null;
        renderModal();
      }
      if (state.editEventModal && !state.editEventModal.submitting) {
        state.editEventModal = null;
        renderModal();
        return;
      }
      if (state.editClubModal && !state.editClubModal.submitting) {
        state.editClubModal = null;
        renderModal();
      }
      if (state.logoutAllModal && !state.logoutAllModal.busy) {
        state.logoutAllModal = null;
        renderModal();
        return;
      }
      if (state.deactivateModal && !state.deactivateModal.busy) {
        state.deactivateModal = null;
        renderModal();
      }
      return;
    }

    if (e.target.closest('#navbar-support-btn')) {
      window.AlmaarefaSupportWidget?.toggle?.();
      return;
    }

    if (e.target.closest('#open-support-appeal-btn')) {
      state.supportModal = {
        message: '',
        submitted: false,
        error: null,
        submitting: false,
      };
      renderModal();
      return;
    }

    if (e.target.closest('#logout-btn') || e.target.closest('#trust-logout-btn')) {
      closeChatStream();
      window.NotificationsCenter?.cleanup?.();
      window.AdminPanel?.cleanup?.();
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

    const profileTabBtn = e.target.closest('[data-profile-tab]');
    if (profileTabBtn && state.activeSection === 'profile') {
      const p = state.profileView.profile;
      const myId = getCurrentUserId();
      const isSelf = p ? (p.isSelf !== undefined ? p.isSelf : p.userId === myId) : false;
      if (!isSelf) return;
      const rawTab = profileTabBtn.getAttribute('data-profile-tab');
      const nextTab = rawTab === 'settings' ? 'settings' : 'posts';
      state.profileView.subtab = nextTab;
      const pid = state.profileView.userId || myId || '';
      updateBrowserUrl(
        nextTab === 'settings'
          ? `/profile/${encodeURIComponent(pid)}?subtab=settings`
          : `/profile/${encodeURIComponent(pid)}`,
        true
      );
      renderShell();
      return;
    }

    const settingsLangBtn = e.target.closest('[data-settings-lang]');
    if (settingsLangBtn) {
      const nextLang = settingsLangBtn.getAttribute('data-settings-lang') || 'en';
      window.I18n?.setLang?.(nextLang);
      return;
    }

    const settingsThemeBtn = e.target.closest('[data-settings-theme]');
    if (settingsThemeBtn) {
      const pref = settingsThemeBtn.getAttribute('data-settings-theme') || 'system';
      window.ThemeManager?.applyTheme?.(pref);
      return;
    }

    if (e.target.closest('#settings-logout-all-btn')) {
      state.logoutAllModal = { busy: false, error: null };
      renderModal();
      return;
    }

    if (e.target.closest('#confirm-logout-all-btn')) {
      const modal = state.logoutAllModal;
      if (!modal || modal.busy) return;
      modal.busy = true;
      modal.error = null;
      renderModal();
      try {
        await window.AuthService.logoutAll();
      } catch (err) {
        modal.busy = false;
        modal.error = err?.message || 'Unable to sign out of all devices.';
        renderModal();
      }
      return;
    }

    if (e.target.closest('#open-deactivate-modal-btn')) {
      if ((state.user?.role || state.profileView.profile?.role) === 'ADMIN') {
        showToast('Administrator accounts cannot be self-deactivated.', true);
        return;
      }
      state.deactivateModal = {
        password: '',
        confirmChecked: false,
        busy: false,
        error: null,
      };
      renderModal();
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
        rawTab === 'files' ||
        rawTab === 'members' ||
        rawTab === 'requests' ||
        rawTab === 'feedback'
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
      } else if (nextTab === 'feedback' && cid) {
        loadClubFeedback(cid);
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
      leaveAdminSectionIfNeeded(section);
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
        window.AdminPanel?.bootstrap?.();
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

    const switchModeBtn = e.target.closest('[data-switch-admin-mode]');
    if (switchModeBtn && state.user?.role === 'ADMIN') {
      const targetMode = switchModeBtn.getAttribute('data-switch-admin-mode');
      if (targetMode === 'admin') {
        closeChatStream();
        state.activeSection = 'admin';
        updateBrowserUrl('/index.html?tab=admin');
        renderShell();
        window.scrollTo({ top: 0 });
        window.AdminPanel?.bootstrap?.();
      } else {
        leaveAdminSectionIfNeeded('feed');
        state.activeSection = 'feed';
        updateBrowserUrl('/index.html?tab=feed');
        renderShell();
        window.scrollTo({ top: 0 });
      }
      return;
    }

    const fillAdminReasonBtn = e.target.closest('[data-fill-admin-delete-reason]');
    if (fillAdminReasonBtn && state.adminDeleteModal) {
      const reason = fillAdminReasonBtn.getAttribute('data-fill-admin-delete-reason') || '';
      state.adminDeleteModal.reasonText = reason;
      const ta = document.getElementById('admin-report-reason');
      if (ta) {
        ta.value = reason;
        ta.focus();
      }
      return;
    }

    const openDossierBtn = e.target.closest('[data-open-admin-dossier]');
    if (openDossierBtn && state.user?.role === 'ADMIN') {
      const uid = openDossierBtn.getAttribute('data-open-admin-dossier');
      if (uid) {
        window.AdminPanel?.openDossier?.(uid);
      }
      return;
    }

    const adminDeleteChatBtn = e.target.closest('[data-admin-delete-chat-msg]');
    if (adminDeleteChatBtn && state.user?.role === 'ADMIN' && state.chat.roomType && state.chat.roomId) {
      const messageId = adminDeleteChatBtn.getAttribute('data-admin-delete-chat-msg');
      if (!messageId) return;
      const reasonInput = window.prompt(
        'Enter moderation reason for deleting this chat message:',
        'Policy violation / spam in chat'
      );
      if (reasonInput === null) return;
      const reason = reasonInput.trim() || 'Deleted by campus administrator from live chat';
      try {
        await window.DataService.deleteChatMessageAsAdmin(
          state.chat.roomType,
          state.chat.roomId,
          messageId,
          reason
        );
        state.chat.messages = (state.chat.messages || []).filter(
          (m) => m.messageId !== messageId
        );
        showToast('Chat message removed and logged.');
        renderShell();
      } catch (err) {
        showToast(err?.message || 'Unable to delete chat message.', true);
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
      const post = findPostById(postId);
      state.reportModal = {
        targetType: 'POST',
        postId,
        commentId: null,
        roomType: null,
        roomId: null,
        messageId: null,
        preview: post?.content || '',
        reason: 'SPAM',
        description: '',
        error: null,
        submitting: false,
      };
      renderModal();
      return;
    }

    const reportCommentBtn = e.target.closest('[data-report-comment]');
    if (reportCommentBtn) {
      const commentId = reportCommentBtn.getAttribute('data-report-comment');
      const postId = reportCommentBtn.getAttribute('data-post-id');
      const entry = state.expandedComments[postId];
      const comment = entry?.items?.find((item) => item.commentId === commentId);
      state.reportModal = {
        targetType: 'COMMENT',
        postId,
        commentId,
        roomType: null,
        roomId: null,
        messageId: null,
        preview: comment?.content || '',
        reason: 'HARASSMENT',
        description: '',
        error: null,
        submitting: false,
      };
      renderModal();
      return;
    }

    const deleteCommentBtn = e.target.closest('[data-delete-comment]');
    if (deleteCommentBtn) {
      const commentId = deleteCommentBtn.getAttribute('data-delete-comment');
      const postId = deleteCommentBtn.getAttribute('data-post-id');
      if (!commentId || !postId) return;
      if (!window.confirm('Delete this comment?')) return;
      try {
        await window.DataService.deletePostComment(postId, commentId);
        const refreshed = await window.DataService.getPostComments(postId);
        if (state.expandedComments[postId]) {
          state.expandedComments[postId].items = refreshed || [];
        }
        syncPostInLists(postId, (p) => ({
          ...p,
          commentsCount: Math.max(
            0,
            Array.isArray(refreshed) ? refreshed.length : (p.commentsCount || 1) - 1
          ),
        }));
        showToast('Comment deleted.');
        renderShell();
      } catch (err) {
        showToast(err?.message || 'Unable to delete comment.', true);
      }
      return;
    }

    if (e.target.closest('#open-add-course-group-btn')) {
      D.openAddCourseGroupModal?.();
      return;
    }

    if (e.target.closest('#toggle-my-course-requests-btn')) {
      state.showMyCourseRequests = !state.showMyCourseRequests;
      renderShell();
      if (state.showMyCourseRequests) {
        D.loadMyCourseGroupRequests?.();
      }
      return;
    }

    if (e.target.closest('#refresh-my-course-requests-btn')) {
      D.loadMyCourseGroupRequests?.();
      return;
    }

    if (e.target.closest('#toggle-my-club-requests-btn')) {
      state.showMyClubRequests = !state.showMyClubRequests;
      renderShell();
      if (state.showMyClubRequests) {
        loadMyClubRequests();
      }
      return;
    }

    if (e.target.closest('#refresh-my-club-requests-btn')) {
      loadMyClubRequests();
      return;
    }

    if (e.target.closest('#open-edit-club-btn')) {
      const club = state.clubDetail.club;
      if (!club) return;
      state.editClubModal = {
        clubId: club.clubId,
        name: club.name || '',
        category: club.category || '',
        description: club.description || '',
        logoUrl: club.logoUrl || '',
        error: null,
        submitting: false,
      };
      renderModal();
      return;
    }

    const feedbackRatingBtn = e.target.closest('[data-feedback-rating]');
    if (feedbackRatingBtn && state.activeSection === 'club_detail') {
      const r = Number(feedbackRatingBtn.getAttribute('data-feedback-rating') || 5);
      state.clubDetail.feedbackRating = Math.min(5, Math.max(1, r));
      renderShell();
      return;
    }

    const editEventBtn = e.target.closest('[data-edit-event]');
    if (editEventBtn) {
      const eventId = editEventBtn.getAttribute('data-edit-event');
      const ev =
        state.events.find((x) => x.eventId === eventId) ||
        (state.myEvents || []).find((x) => x.eventId === eventId);
      if (!ev) return;
      const startD = new Date(ev.startTime);
      const endD = new Date(ev.endTime);
      const pad2 = (n) => String(n).padStart(2, '0');
      const dateStr = !Number.isNaN(startD.getTime())
        ? `${startD.getFullYear()}-${pad2(startD.getMonth() + 1)}-${pad2(startD.getDate())}`
        : getTodayDateValue();
      const startStr = !Number.isNaN(startD.getTime())
        ? `${pad2(startD.getHours())}:${pad2(startD.getMinutes())}`
        : '10:00';
      const endStr = !Number.isNaN(endD.getTime())
        ? `${pad2(endD.getHours())}:${pad2(endD.getMinutes())}`
        : '11:30';
      state.editEventModal = {
        eventId: ev.eventId,
        title: ev.title || '',
        location: ev.location || '',
        date: dateStr,
        startTime: startStr,
        endTime: endStr,
        description: ev.description || '',
        error: null,
        submitting: false,
      };
      renderModal();
      return;
    }

    const deleteEventBtn = e.target.closest('[data-delete-event]');
    if (deleteEventBtn) {
      const eventId = deleteEventBtn.getAttribute('data-delete-event');
      if (!eventId || !window.confirm('Delete this campus event?')) return;
      try {
        await window.DataService.deleteEvent(eventId);
        state.events = state.events.filter((ev) => ev.eventId !== eventId);
        state.myEvents = (state.myEvents || []).filter((ev) => ev.eventId !== eventId);
        if (state.clubDetail?.events) {
          state.clubDetail.events = state.clubDetail.events.filter(
            (ev) => ev.eventId !== eventId
          );
        }
        showToast('Event deleted.');
        renderShell();
      } catch (err) {
        showToast(err?.message || 'Unable to delete event.', true);
      }
      return;
    }

    const reportChatBtn = e.target.closest('[data-report-chat-message]');
    if (reportChatBtn) {
      const messageId = reportChatBtn.getAttribute('data-report-chat-message');
      const msg = (state.chat.messages || []).find((m) => m.messageId === messageId);
      state.reportModal = {
        targetType: 'CHAT',
        postId: null,
        commentId: null,
        roomType: state.chat.roomType,
        roomId: state.chat.roomId,
        messageId,
        preview: msg?.content || '(Attachment)',
        reason: 'SPAM',
        description: '',
        error: null,
        submitting: false,
      };
      renderModal();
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

  };
})();
