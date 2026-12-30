(function () {
  const D = window.DashboardApp;
  const {
    state,
    initialRoute,
    getCurrentUserId,
    updateBrowserUrl,
    closeChatStream,
    setApiBadge,
    renderShell,
    renderModal,
    showToast,
    removePostFromState,
    setAdminPendingCount,
    openProfile,
    openCourseGroup,
    leaveAdminSectionIfNeeded,
    openClubDetail,
    openChat,
    loadFeedOnly,
  } = D;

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
    if (user.role === 'ADMIN' && !initialRoute.hasExplicitRoute) {
      state.activeSection = 'admin';
      updateBrowserUrl('/index.html?tab=admin', true);
    }

    try {
      const requests = [
        window.DataService.getPosts({ feedType: 'all' }),
        window.DataService.getBookmarks(),
        window.DataService.getClassGroups({ limit: 100 }),
        window.DataService.getClubs(),
        window.DataService.getEvents(),
        window.DataService.getMyEvents().catch(() => []),
        window.DataService.getDepartments(),
      ];

      if (user.role === 'ADMIN') {
        requests.push(window.DataService.getAdminStats().catch(() => null));
      }

      const [
        postsRes,
        bookmarksRes,
        groups,
        clubs,
        events,
        myEvents,
        departments,
        adminStats,
      ] = await Promise.all(requests);

      state.posts = postsRes.posts || [];
      state.bookmarks = bookmarksRes.posts || [];
      state.classGroups = groups || [];
      state.clubs = clubs || [];
      state.events = events || [];
      state.myEvents = myEvents || [];
      state.departments = departments || [];
      if (adminStats) {
        state.adminPendingCount =
          Number(adminStats.pendingReports || 0) +
          Number(adminStats.pendingChatReports || 0) +
          Number(adminStats.pendingAppealsCount || 0) +
          Number(adminStats.pendingClubRequests || 0) +
          Number(adminStats.pendingCourseGroupRequests || 0) +
          Number(adminStats.pendingEventRequests || 0) +
          Number(adminStats.waitingSupportCount || 0);
      }
    } catch (err) {
      state.loadError = err?.message || 'Failed to load campus data.';
    } finally {
      state.isBootstrapping = false;
      renderShell();
    }

    if (!state.loadError) {
      if (state.activeSection === 'admin' && user.role === 'ADMIN') {
        window.AdminPanel?.bootstrap?.();
      } else if (state.activeSection === 'profile') {
        openProfile(state.profileView.userId || getCurrentUserId(), {
          replaceHistory: true,
          subtab: state.profileView.subtab,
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

    window.NotificationsCenter?.init?.({
      onNavigate: (notif) => {
        if (!notif) return;
        const refType = notif.referenceType || '';
        const refId = notif.referenceId || '';
        if (refType === 'CLUB' && refId) {
          openClubDetail(refId, 'posts');
        } else if (refType === 'CLASS_GROUP' && refId) {
          openCourseGroup(refId, 'posts');
        } else if (refType === 'USER' && refId) {
          openProfile(refId);
        } else if (refType === 'EVENT') {
          closeChatStream();
          leaveAdminSectionIfNeeded('calendar');
          state.activeSection = 'calendar';
          updateBrowserUrl('/index.html?tab=calendar');
          renderShell();
          window.scrollTo({ top: 0 });
        } else {
          closeChatStream();
          leaveAdminSectionIfNeeded('feed');
          state.activeSection = 'feed';
          updateBrowserUrl('/index.html');
          loadFeedOnly();
          window.scrollTo({ top: 0 });
        }
      },
    });
  }


  D.bootstrapDashboard = bootstrapDashboard;
  D.bindAddCourseGroupEvents?.();
  D.bindFormAndGlobalEvents();
  D.bindClickEvents();

  window.DashboardHelpers = {
    showToast,
    renderShell,
    renderModal,
    removePostFromState,
    setAdminPendingCount,
  };

  document.addEventListener('DOMContentLoaded', bootstrapDashboard);
})();
