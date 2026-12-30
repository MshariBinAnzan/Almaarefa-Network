(function () {
  const D = window.DashboardApp;

  D.bindFormAndGlobalEvents = function bindFormAndGlobalEvents() {
    const { pluralize, safeUrl } = window.Validators;
    const {
      state,
      ACCEPTED_AVATAR_TYPES,
      MAX_AVATAR_BYTES,
      parseInitialRoute,
      getCurrentUserId,
      formatFullDate,
      closeFilePreviewModal,
      syncCurrentUserAvatar,
      syncCurrentUserProfile,
      syncCurrentUserMajor,
      updateBrowserUrl,
      closeChatStream,
      showToast,
      refreshApiBadge,
      renderUserSearchDropdown,
      renderShell,
      renderModal,
      updateProfileDetailsSubmitState,
      syncPostInLists,
      removePostFromState,
      appendChatMessage,
      openProfile,
      loadCourseGroupFiles,
      openCourseGroup,
      loadClubFiles,
      leaveAdminSectionIfNeeded,
      loadMyClubRequests,
      loadClubFeedback,
      openClubDetail,
      loadFeedOnly,
    } = D;

    let userSearchTimer = null;
    let userSearchSeq = 0;
    let courseFilesTimer = null;
    let clubFilesTimer = null;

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
      leaveAdminSectionIfNeeded('feed');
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
        subtab: route.profileSubtab,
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
      leaveAdminSectionIfNeeded(route.section);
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
      if (
        state.addCourseGroupModal &&
        !state.addCourseGroupModal.submitting &&
        !state.addCourseGroupModal.dropdownOpen
      ) {
        state.addCourseGroupModal = null;
        renderModal();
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
      if (state.reportModal && !state.reportModal.submitting) {
        state.reportModal = null;
        renderModal();
      }
      if (state.supportModal && !state.supportModal.submitting) {
        state.supportModal = null;
        renderModal();
      }
      if (state.editEventModal && !state.editEventModal.submitting) {
        state.editEventModal = null;
        renderModal();
      }
      if (state.editClubModal && !state.editClubModal.submitting) {
        state.editClubModal = null;
        renderModal();
      }
      if (state.logoutAllModal && !state.logoutAllModal.busy) {
        state.logoutAllModal = null;
        renderModal();
      }
      if (state.deactivateModal && !state.deactivateModal.busy) {
        state.deactivateModal = null;
        renderModal();
      }
    }
  });

  window.addEventListener('almaarefa:theme-change', () => {
    if (state.activeSection === 'profile' && state.profileView.subtab === 'settings') {
      renderShell();
    }
  });

  window.addEventListener('almaarefa:lang-change', () => {
    refreshApiBadge();
    renderShell();
  });

  window.addEventListener('beforeunload', closeChatStream);

  // Event delegation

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
    if (e.target.id === 'unified-report-description' && state.reportModal) {
      state.reportModal.description = e.target.value;
      state.reportModal.error = null;
    }
    if (e.target.id === 'support-appeal-message' && state.supportModal) {
      state.supportModal.message = e.target.value;
      state.supportModal.error = null;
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
    if (e.target.id === 'settings-fullname') {
      state.profileView.profileForm.fullName = e.target.value;
      state.profileView.profileForm.error = null;
      state.profileView.profileForm.success = null;
      updateProfileDetailsSubmitState();
    }
    if (e.target.id === 'settings-username') {
      state.profileView.profileForm.username = e.target.value;
      state.profileView.profileForm.error = null;
      state.profileView.profileForm.success = null;
      updateProfileDetailsSubmitState();
    }
    if (e.target.id === 'settings-bio') {
      state.profileView.profileForm.bio = e.target.value;
      state.profileView.profileForm.error = null;
      state.profileView.profileForm.success = null;
      const counter = document.getElementById('settings-bio-counter');
      if (counter) counter.textContent = `${e.target.value.length}/1000`;
      updateProfileDetailsSubmitState();
    }
    if (e.target.id === 'settings-current-password') {
      state.profileView.passwordForm.currentPassword = e.target.value;
      state.profileView.passwordForm.error = null;
      state.profileView.passwordForm.success = null;
    }
    if (e.target.id === 'settings-new-password') {
      state.profileView.passwordForm.newPassword = e.target.value;
      state.profileView.passwordForm.error = null;
      state.profileView.passwordForm.success = null;
    }
    if (e.target.id === 'settings-confirm-password') {
      state.profileView.passwordForm.confirmPassword = e.target.value;
      state.profileView.passwordForm.error = null;
      state.profileView.passwordForm.success = null;
    }
    if (e.target.id === 'deactivate-password-input' && state.deactivateModal) {
      state.deactivateModal.password = e.target.value;
      state.deactivateModal.error = null;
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
    if (e.target.id === 'unified-report-reason' && state.reportModal) {
      state.reportModal.reason = e.target.value;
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
    if (e.target.id === 'settings-academic-year') {
      state.profileView.profileForm.academicYear = e.target.value;
      state.profileView.profileForm.error = null;
      state.profileView.profileForm.success = null;
      updateProfileDetailsSubmitState();
    }
    if (e.target.id === 'deactivate-confirm-checkbox' && state.deactivateModal) {
      state.deactivateModal.confirmChecked = Boolean(e.target.checked);
      state.deactivateModal.error = null;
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
            const pendingRes = await window.DataService.getAdminReports({
              status: 'PENDING',
              limit: 100,
            });
            const existingRep = (pendingRes.items || []).find(
              (r) => r.postId === modal.postId
            );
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
        state.myEvents = [created, ...(state.myEvents || [])];
        if (created.status === 'PENDING') {
          showToast('Your event has been submitted and is pending admin approval.');
        } else {
          state.events = [...state.events, created].sort(
            (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
          );
          showToast(`Event "${created.title}" published to the calendar.`);
        }
        state.showEventForm = false;
        state.eventDraft = null;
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

    if (e.target.id === 'profile-details-form') {
      e.preventDefault();
      const pv = state.profileView;
      const pf = pv.profileForm;
      const p = pv.profile;
      if (!p || pf.busy) return;

      const fullName = (
        document.getElementById('settings-fullname')?.value ?? pf.fullName ?? ''
      ).trim();
      const username = (
        document.getElementById('settings-username')?.value ?? pf.username ?? ''
      ).trim();
      const rawYear =
        document.getElementById('settings-academic-year')?.value ??
        pf.academicYear ??
        '';
      const rawBio =
        document.getElementById('settings-bio')?.value ?? pf.bio ?? '';

      pf.fullName = fullName;
      pf.username = username;
      pf.academicYear = rawYear;
      pf.bio = rawBio;

      if (fullName.length < 2 || fullName.length > 150) {
        pf.error = 'Full name must be between 2 and 150 characters.';
        pf.success = null;
        renderShell();
        return;
      }
      if (
        username.length < 3 ||
        username.length > 50 ||
        !/^[a-zA-Z0-9_.-]+$/.test(username)
      ) {
        pf.error =
          'Username must be 3–50 characters and can only contain letters, numbers, underscores, dots, and hyphens.';
        pf.success = null;
        renderShell();
        return;
      }
      if (rawBio.length > 1000) {
        pf.error = 'Bio cannot exceed 1000 characters.';
        pf.success = null;
        renderShell();
        return;
      }

      const academicYear = rawYear ? Number(rawYear) : null;
      const bio = rawBio.trim() ? rawBio.trim() : null;

      pf.busy = true;
      pf.error = null;
      pf.success = null;
      renderShell();
      try {
        const updated = await window.DataService.updateMyProfile({
          fullName,
          username,
          bio,
          academicYear,
        });
        pv.profile = updated;
        pf.fullName = updated?.fullName || fullName;
        pf.username = updated?.username || username;
        pf.bio = updated?.bio || '';
        pf.academicYear = updated?.academicYear ? String(updated.academicYear) : '';
        pf.success = 'Profile details updated successfully.';
        syncCurrentUserProfile(updated);
        showToast('Profile details saved.');
      } catch (err) {
        pf.error =
          err?.details?.[0]?.issue ||
          err?.message ||
          'Unable to save profile details.';
        showToast(pf.error, true);
      } finally {
        pf.busy = false;
        renderShell();
      }
      return;
    }

    if (e.target.id === 'profile-password-form') {
      e.preventDefault();
      const pwf = state.profileView.passwordForm;
      if (pwf.busy) return;

      const currentPassword =
        document.getElementById('settings-current-password')?.value ??
        pwf.currentPassword ??
        '';
      const newPassword =
        document.getElementById('settings-new-password')?.value ??
        pwf.newPassword ??
        '';
      const confirmPassword =
        document.getElementById('settings-confirm-password')?.value ??
        pwf.confirmPassword ??
        '';

      pwf.currentPassword = currentPassword;
      pwf.newPassword = newPassword;
      pwf.confirmPassword = confirmPassword;

      if (!currentPassword) {
        pwf.error = 'Please enter your current password.';
        pwf.success = null;
        renderShell();
        return;
      }
      if (
        newPassword.length < 8 ||
        !/[A-Za-z]/.test(newPassword) ||
        !/[0-9]/.test(newPassword)
      ) {
        pwf.error =
          'New password must be at least 8 characters and contain at least one letter and one number.';
        pwf.success = null;
        renderShell();
        return;
      }
      if (newPassword === currentPassword) {
        pwf.error = 'New password must be different from your current password.';
        pwf.success = null;
        renderShell();
        return;
      }
      if (newPassword !== confirmPassword) {
        pwf.error = 'New password and confirmation do not match.';
        pwf.success = null;
        renderShell();
        return;
      }

      pwf.busy = true;
      pwf.error = null;
      pwf.success = null;
      renderShell();
      try {
        await window.AuthService.changePassword({
          currentPassword,
          newPassword,
        });
        pwf.currentPassword = '';
        pwf.newPassword = '';
        pwf.confirmPassword = '';
        pwf.success =
          'Password updated successfully. Other devices have been signed out.';
        showToast('Password updated successfully.');
      } catch (err) {
        pwf.error =
          err?.details?.[0]?.issue ||
          err?.message ||
          'Unable to update password.';
        showToast(pwf.error, true);
      } finally {
        pwf.busy = false;
        renderShell();
      }
      return;
    }

    if (e.target.id === 'deactivate-account-form') {
      e.preventDefault();
      const modal = state.deactivateModal;
      if (!modal || modal.busy) return;

      const password =
        document.getElementById('deactivate-password-input')?.value ??
        modal.password ??
        '';
      const confirmChecked = Boolean(
        document.getElementById('deactivate-confirm-checkbox')?.checked
      );
      modal.password = password;
      modal.confirmChecked = confirmChecked;

      if (!password) {
        modal.error = 'Please enter your current password to confirm.';
        renderModal();
        return;
      }
      if (!confirmChecked) {
        modal.error = 'Please check the confirmation box before deactivating.';
        renderModal();
        return;
      }

      modal.busy = true;
      modal.error = null;
      renderModal();
      try {
        await window.AuthService.deactivateAccount({ password });
      } catch (err) {
        modal.busy = false;
        modal.error =
          err?.details?.[0]?.issue ||
          err?.message ||
          'Unable to deactivate account.';
        renderModal();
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

    if (e.target.id === 'unified-report-form') {
      e.preventDefault();
      const rm = state.reportModal;
      if (!rm || rm.submitting) return;
      const reason =
        document.getElementById('unified-report-reason')?.value || rm.reason || 'SPAM';
      const description =
        (document.getElementById('unified-report-description')?.value ?? rm.description ?? '').trim() ||
        null;

      rm.reason = reason;
      rm.description = description || '';
      rm.submitting = true;
      rm.error = null;
      renderModal();
      try {
        if (rm.targetType === 'CHAT') {
          await window.DataService.reportChatMessage(
            rm.roomType,
            rm.roomId,
            rm.messageId,
            reason,
            description
          );
          showToast('Chat message reported to campus moderators.');
        } else if (rm.targetType === 'COMMENT') {
          await window.DataService.reportComment(
            rm.postId,
            rm.commentId,
            reason,
            description
          );
          showToast('Comment reported to campus moderators.');
        } else {
          await window.DataService.reportPost(rm.postId, reason, description);
          state.reportedPostIds.add(rm.postId);
          showToast('Post reported to campus moderators.');
        }
        state.reportModal = null;
        renderModal();
        renderShell();
      } catch (err) {
        if (err?.status === 409 && rm.targetType === 'POST' && rm.postId) {
          state.reportedPostIds.add(rm.postId);
        }
        rm.submitting = false;
        rm.error = err?.message || 'Unable to submit report.';
        renderModal();
      }
      return;
    }

    if (e.target.id === 'support-appeal-form') {
      e.preventDefault();
      const sm = state.supportModal;
      if (!sm || sm.submitting) return;
      const message = (
        document.getElementById('support-appeal-message')?.value ??
        sm.message ??
        ''
      ).trim();
      if (message.length < 10) {
        sm.error = 'Please enter at least 10 characters explaining your request.';
        renderModal();
        return;
      }

      sm.message = message;
      sm.submitting = true;
      sm.error = null;
      renderModal();
      try {
        await window.DataService.submitSupportAppeal(message);
        sm.submitting = false;
        sm.submitted = true;
        showToast('Reinstatement request sent to campus support.');
        renderModal();
      } catch (err) {
        sm.submitting = false;
        sm.error = err?.message || 'Unable to submit support appeal.';
        renderModal();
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
        if (state.showMyClubRequests) {
          loadMyClubRequests();
        }
      } catch (err) {
        state.clubProposalError =
          err?.details?.[0]?.issue || err?.message || 'Unable to submit club proposal.';
      } finally {
        state.isSubmittingClubProposal = false;
        renderShell();
      }
    }

    if (e.target.id === 'edit-event-modal-form') {
      e.preventDefault();
      const modal = state.editEventModal;
      if (!modal || modal.submitting) return;

      const title = document.getElementById('edit-event-title')?.value.trim() || '';
      const location = document.getElementById('edit-event-location')?.value.trim() || '';
      const dateVal = document.getElementById('edit-event-date')?.value || '';
      const startVal = document.getElementById('edit-event-start')?.value || '';
      const endVal = document.getElementById('edit-event-end')?.value || '';
      const description =
        document.getElementById('edit-event-description')?.value.trim() || '';

      const startDate = new Date(`${dateVal}T${startVal}`);
      const endDate = new Date(`${dateVal}T${endVal}`);
      if (
        title.length < 2 ||
        Number.isNaN(startDate.getTime()) ||
        Number.isNaN(endDate.getTime()) ||
        endDate.getTime() <= startDate.getTime()
      ) {
        modal.error = 'Provide a valid title, date, and end time after start time.';
        renderModal();
        return;
      }

      modal.submitting = true;
      modal.error = null;
      renderModal();
      try {
        const updated = await window.DataService.updateEvent(modal.eventId, {
          title,
          location,
          description,
          startTime: startDate.toISOString(),
          endTime: endDate.toISOString(),
        });
        state.events = state.events
          .map((ev) => (ev.eventId === modal.eventId ? { ...ev, ...updated } : ev))
          .sort(
            (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
          );
        state.myEvents = (state.myEvents || []).map((ev) =>
          ev.eventId === modal.eventId ? { ...ev, ...updated } : ev
        );
        if (state.clubDetail?.events) {
          state.clubDetail.events = state.clubDetail.events.map((ev) =>
            ev.eventId === modal.eventId ? { ...ev, ...updated } : ev
          );
        }
        state.editEventModal = null;
        showToast('Event updated.');
        renderModal();
        renderShell();
      } catch (err) {
        modal.submitting = false;
        modal.error =
          err?.details?.[0]?.issue || err?.message || 'Unable to update event.';
        renderModal();
      }
      return;
    }

    if (e.target.id === 'edit-club-modal-form') {
      e.preventDefault();
      const modal = state.editClubModal;
      if (!modal || modal.submitting) return;

      const name = document.getElementById('edit-club-name')?.value.trim() || '';
      const category = document.getElementById('edit-club-category')?.value.trim() || '';
      const description =
        document.getElementById('edit-club-description')?.value.trim() || '';
      const rawLogo = document.getElementById('edit-club-logo')?.value.trim() || '';
      const logoUrl = rawLogo ? safeUrl(rawLogo) : null;
      if (rawLogo && !logoUrl) {
        modal.error = 'Logo URL must be a valid HTTP or HTTPS URL.';
        renderModal();
        return;
      }

      modal.submitting = true;
      modal.error = null;
      renderModal();
      try {
        const updated = await window.DataService.updateClub(modal.clubId, {
          name,
          category,
          description: description || null,
          logoUrl,
        });
        state.clubDetail.club = { ...(state.clubDetail.club || {}), ...updated };
        state.clubs = state.clubs.map((c) =>
          c.clubId === modal.clubId ? { ...c, ...updated } : c
        );
        state.editClubModal = null;
        showToast('Club details updated.');
        renderModal();
        renderShell();
      } catch (err) {
        modal.submitting = false;
        modal.error =
          err?.details?.[0]?.issue || err?.message || 'Unable to update club.';
        renderModal();
      }
      return;
    }

    if (e.target.id === 'club-feedback-form') {
      e.preventDefault();
      const cd = state.clubDetail;
      if (!cd.clubId || cd.feedbackSubmitting) return;
      const comment =
        document.getElementById('club-feedback-comment')?.value.trim() || '';
      const isAnonymous = Boolean(
        document.getElementById('club-feedback-anonymous')?.checked
      );

      cd.feedbackComment = comment;
      cd.feedbackAnonymous = isAnonymous;
      cd.feedbackSubmitting = true;
      renderShell();
      try {
        await window.DataService.submitClubFeedback(cd.clubId, {
          rating: Number(cd.feedbackRating || 5),
          comment: comment || null,
          isAnonymous,
        });
        cd.feedbackComment = '';
        cd.feedbackAnonymous = false;
        cd.feedbackRating = 5;
        if (cd.club) {
          cd.club = { ...cd.club, hasSubmittedFeedback: true };
        }
        state.clubs = state.clubs.map((c) =>
          c.clubId === cd.clubId ? { ...c, hasSubmittedFeedback: true } : c
        );
        showToast('Feedback submitted. Thank you!');
        await loadClubFeedback(cd.clubId);
      } catch (err) {
        showToast(err?.message || 'Unable to submit club feedback.', true);
        if (err?.code === 'FEEDBACK_ALREADY_SUBMITTED' || err?.status === 409) {
          if (cd.club) {
            cd.club = { ...cd.club, hasSubmittedFeedback: true };
          }
          state.clubs = state.clubs.map((c) =>
            c.clubId === cd.clubId ? { ...c, hasSubmittedFeedback: true } : c
          );
          await loadClubFeedback(cd.clubId);
        }
      } finally {
        cd.feedbackSubmitting = false;
        renderShell();
      }
    }
  });

  document.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (img && img.tagName === 'IMG' && img.hasAttribute('data-club-logo-img')) {
        img.classList.add('hidden');
      }
    },
    true
  );

  };
})();
