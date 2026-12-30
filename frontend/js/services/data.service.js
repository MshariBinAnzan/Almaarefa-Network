(function () {
  const api = () => window.ApiClient;

  function toQuery(params) {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        qs.set(k, String(v));
      }
    });
    const str = qs.toString();
    return str ? `?${str}` : '';
  }

  window.DataService = {
    async getHealth() {
      const res = await api().get('/health', { skipAuth: true });
      return res.data;
    },

    async getDepartments() {
      const res = await api().get('/departments', { skipAuth: true });
      return res.data || [];
    },

    async getPosts({
      feedType = 'all',
      targetId,
      classGroupId,
      clubId,
      authorId,
      postType,
      search,
      page = 1,
      limit = 20,
    } = {}) {
      const res = await api().get(
        `/posts${toQuery({
          feedType,
          targetId,
          classGroupId,
          clubId,
          authorId,
          postType,
          search,
          page,
          limit,
        })}`
      );
      return { posts: res.data || [], meta: res.meta };
    },

    async createPost({ postType, content, attachments = [], classGroupId = null, clubId = null }) {
      const res = await api().post('/posts', {
        postType,
        content,
        attachments,
        classGroupId,
        clubId,
      });
      return res.data;
    },

    async updatePost(postId, { content, postType, attachments }) {
      const res = await api().patch(`/posts/${encodeURIComponent(postId)}`, {
        ...(content !== undefined ? { content } : {}),
        ...(postType !== undefined ? { postType } : {}),
        ...(attachments !== undefined ? { attachments } : {}),
      });
      return res.data;
    },

    async togglePostLike(postId) {
      const res = await api().post(`/posts/${postId}/reactions`, {
        reactionType: 'LIKE',
      });
      return res.data;
    },

    async getPostComments(postId, page = 1, limit = 20) {
      const res = await api().get(`/posts/${postId}/comments${toQuery({ page, limit })}`);
      return res.data || [];
    },

    async createPostComment(postId, content, parentCommentId = null) {
      const res = await api().post(`/posts/${postId}/comments`, {
        content,
        ...(parentCommentId ? { parentCommentId } : {}),
      });
      return res.data;
    },

    async deletePostComment(postId, commentId) {
      const res = await api().delete(
        `/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`
      );
      return res.data;
    },

    async reportPost(postId, reason = 'SPAM', description = null) {
      const res = await api().post('/reports', { postId, reason, description });
      return res.data;
    },

    async reportComment(postId, commentId, reason = 'SPAM', description = null) {
      const res = await api().post('/reports', {
        postId,
        commentId,
        reason,
        description,
      });
      return res.data;
    },

    async reportChatMessage(roomType, roomId, messageId, reason = 'SPAM', description = null) {
      const res = await api().post(
        `/chats/${encodeURIComponent(roomType)}/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}/report`,
        { reason, description }
      );
      return res.data;
    },

    async deleteChatMessageAsAdmin(roomType, roomId, messageId, reason = null) {
      const res = await api().delete(
        `/chats/${encodeURIComponent(roomType)}/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}`,
        { body: reason ? { reason } : {} }
      );
      return res.data;
    },

    async submitSupportAppeal(message) {
      const res = await api().post('/reports/support-appeal', { message });
      return res.data;
    },

    async deletePost(postId, options = {}) {
      const qs = options.reportId ? `?reportId=${encodeURIComponent(options.reportId)}` : '';
      const res = await api().delete(`/posts/${postId}${qs}`);
      return res.data;
    },

    async getBookmarks({ page = 1, limit = 50 } = {}) {
      const res = await api().get(`/bookmarks${toQuery({ page, limit })}`);
      return { posts: res.data || [], meta: res.meta };
    },

    async addBookmark(postId) {
      const res = await api().post(`/bookmarks/${postId}`, {});
      return res.data;
    },

    async removeBookmark(postId) {
      const res = await api().delete(`/bookmarks/${postId}`);
      return res.data;
    },

    async getChatMessages(roomType, roomId) {
      const res = await api().get(
        `/chats/${encodeURIComponent(roomType)}/${encodeURIComponent(roomId)}/messages`
      );
      return res.data;
    },

    async sendChatMessage(roomType, roomId, content, attachments = []) {
      const res = await api().post(
        `/chats/${encodeURIComponent(roomType)}/${encodeURIComponent(roomId)}/messages`,
        { content, attachments }
      );
      return res.data;
    },

    subscribeToChat(roomType, roomId, { onMessage, onMessageDeleted, onStatus, onError } = {}) {
      let aborted = false;
      let controller = null;
      let reconnectTimer = null;

      const connect = async (retriedAuth = false) => {
        if (aborted) return;
        controller = new AbortController();
        onStatus?.('connecting');

        const url = `${api().getBaseUrl()}/chats/${encodeURIComponent(roomType)}/${encodeURIComponent(roomId)}/stream`;
        const token = api().getAccessToken();
        try {
          const response = await fetch(url, {
            method: 'GET',
            headers: {
              Accept: 'text/event-stream',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            signal: controller.signal,
          });

          if (response.status === 401 && !retriedAuth) {
            const refreshed = await api().refreshAccessToken();
            if (refreshed && !aborted) {
              return connect(true);
            }
          }

          if (!response.ok || !response.body) {
            if (response.status === 401 || response.status === 403 || response.status === 404) {
              onStatus?.('disconnected');
              onError?.(new Error(`Unable to connect to live chat (${response.status})`));
              return;
            }
            throw new Error(`Stream error (${response.status})`);
          }

          onStatus?.('live');
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (!aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const events = buffer.split('\n\n');
            buffer = events.pop() || '';

            for (const rawEvent of events) {
              const lines = rawEvent.split(/\r?\n/);
              let eventName = 'message';
              const dataLines = [];
              for (const line of lines) {
                if (line.startsWith('event:')) {
                  eventName = line.slice(6).trim();
                } else if (line.startsWith('data:')) {
                  dataLines.push(line.slice(5).trim());
                }
              }
              if (eventName === 'message' && dataLines.length > 0) {
                try {
                  const parsed = JSON.parse(dataLines.join('\n'));
                  onMessage?.(parsed);
                } catch {
                  // Ignore malformed SSE payload
                }
              } else if (eventName === 'message_deleted' && dataLines.length > 0) {
                try {
                  const parsed = JSON.parse(dataLines.join('\n'));
                  onMessageDeleted?.(parsed);
                } catch {
                  // Ignore malformed SSE payload
                }
              } else if (eventName === 'force_disconnect') {
                aborted = true;
                onStatus?.('disconnected');
                onError?.(new Error('Chat connection closed due to account status update.'));
                return;
              }
            }
          }
        } catch (err) {
          if (aborted || err?.name === 'AbortError') return;
        }

        if (!aborted) {
          onStatus?.('reconnecting');
          reconnectTimer = setTimeout(() => connect(false), 2500);
        }
      };

      connect(false);

      return {
        close() {
          aborted = true;
          if (reconnectTimer) clearTimeout(reconnectTimer);
          if (controller) controller.abort();
        },
      };
    },

    async getCourses({ departmentId = '', search = '' } = {}) {
      const res = await api().get(`/courses${toQuery({ departmentId, search })}`);
      return res.data || [];
    },

    async createDepartment({ name, code, description = null }) {
      const res = await api().post('/departments', { name, code, description });
      return res.data;
    },

    async createCourse({ departmentId, courseCode, courseName, creditHours = 3 }) {
      const res = await api().post('/courses', {
        departmentId,
        courseCode,
        courseName,
        creditHours: Number(creditHours) || 3,
      });
      return res.data;
    },

    async createClassGroup({
      courseId,
      courseCode,
      courseName,
      title,
      semester,
      academicYear,
      description = null,
    }) {
      const res = await api().post('/class-groups', {
        ...(courseId ? { courseId } : {}),
        ...(courseCode ? { courseCode } : {}),
        ...(courseName ? { courseName } : {}),
        title,
        semester,
        academicYear: Number(academicYear),
        description,
      });
      return res.data;
    },

    async getClassGroups({ search, page = 1, limit = 100 } = {}) {
      const res = await api().get(`/class-groups${toQuery({ search, page, limit })}`);
      return res.data || [];
    },

    async getCourseCatalog({ search = '' } = {}) {
      const res = await api().get(`/class-groups/catalog${toQuery({ search })}`);
      return res.data || [];
    },

    async submitCourseGroupRequest({
      courseCode,
      courseName,
      isCustomCourse = false,
      description = null,
    }) {
      const res = await api().post('/class-groups/requests', {
        courseCode,
        courseName,
        isCustomCourse: Boolean(isCustomCourse),
        description: description || null,
      });
      return res.data;
    },

    async getMyCourseGroupRequests() {
      const res = await api().get('/class-groups/requests/me');
      return res.data || [];
    },

    async getAdminCourseGroupRequests(status = 'PENDING', page = 1, limit = 50) {
      const res = await api().get(
        `/admin/course-group-requests${toQuery({ status, page, limit })}`
      );
      return res.data || [];
    },

    async reviewAdminCourseGroupRequest(
      requestId,
      { status, reviewNote = null, departmentId = null }
    ) {
      const res = await api().patch(
        `/admin/course-group-requests/${encodeURIComponent(requestId)}`,
        {
          status,
          ...(reviewNote ? { reviewNote } : {}),
          ...(departmentId ? { departmentId } : {}),
        }
      );
      return res.data;
    },

    async getClassGroup(groupId) {
      const res = await api().get(`/class-groups/${encodeURIComponent(groupId)}`);
      return res.data;
    },

    async getClassGroupFiles(groupId, { search, type = 'all', page = 1, limit = 50 } = {}) {
      const res = await api().get(
        `/class-groups/${encodeURIComponent(groupId)}/files${toQuery({
          search,
          type,
          page,
          limit,
        })}`
      );
      return { files: res.data || [], meta: res.meta };
    },

    async getClassGroupMembers(groupId, { page = 1, limit = 50 } = {}) {
      const res = await api().get(
        `/class-groups/${encodeURIComponent(groupId)}/members${toQuery({ page, limit })}`
      );
      return { members: res.data || [], meta: res.meta };
    },

    async joinClassGroup(groupId) {
      const res = await api().post(`/class-groups/${groupId}/join`, {});
      return res.data;
    },

    async leaveClassGroup(groupId) {
      const res = await api().delete(`/class-groups/${groupId}/leave`);
      return res.data;
    },

    async getClubs({ search, category, page = 1, limit = 20 } = {}) {
      const res = await api().get(`/clubs${toQuery({ search, category, page, limit })}`);
      return res.data || [];
    },

    async getClub(clubId) {
      const res = await api().get(`/clubs/${encodeURIComponent(clubId)}`);
      return res.data;
    },

    async getClubMembers(clubId, { page = 1, limit = 50 } = {}) {
      const res = await api().get(
        `/clubs/${encodeURIComponent(clubId)}/members${toQuery({ page, limit })}`
      );
      return { members: res.data || [], meta: res.meta };
    },

    async getClubFiles(clubId, { search, type = 'all', source = 'all', page = 1, limit = 50 } = {}) {
      const res = await api().get(
        `/clubs/${encodeURIComponent(clubId)}/files${toQuery({
          search,
          type,
          source,
          page,
          limit,
        })}`
      );
      return { files: res.data || [], meta: res.meta };
    },

    async joinClub(clubId) {
      const res = await api().post(`/clubs/${clubId}/join`, {});
      return res.data;
    },

    async leaveClub(clubId) {
      const res = await api().delete(`/clubs/${clubId}/leave`);
      return res.data;
    },

    async proposeClub({ proposedName, category, description }) {
      const res = await api().post('/clubs/request', {
        proposedName,
        category,
        description,
      });
      return res.data;
    },

    async getMyClubRequests() {
      const res = await api().get('/clubs/requests/me');
      return res.data || [];
    },

    async updateClub(clubId, payload) {
      const res = await api().patch(`/clubs/${encodeURIComponent(clubId)}`, payload);
      return res.data;
    },

    async submitClubFeedback(clubId, { rating, comment = null, isAnonymous = false }) {
      const res = await api().post(`/clubs/${encodeURIComponent(clubId)}/feedback`, {
        rating: Number(rating),
        comment: comment || null,
        isAnonymous: Boolean(isAnonymous),
      });
      return res.data;
    },

    async getClubFeedback(clubId) {
      const res = await api().get(`/clubs/${encodeURIComponent(clubId)}/feedback`);
      return res.data || [];
    },

    async getClubJoinRequests(clubId, status = 'PENDING') {
      const res = await api().get(
        `/clubs/${encodeURIComponent(clubId)}/join-requests${toQuery({ status })}`
      );
      return res.data || [];
    },

    async reviewClubJoinRequest(clubId, requestId, { status, reviewNote = null }) {
      const res = await api().patch(
        `/clubs/${encodeURIComponent(clubId)}/join-requests/${encodeURIComponent(requestId)}`,
        {
          status,
          ...(reviewNote ? { reviewNote } : {}),
        }
      );
      return res.data;
    },

    async getEvents({ from, to, clubId, classGroupId } = {}) {
      const res = await api().get(`/events${toQuery({ from, to, clubId, classGroupId })}`);
      return res.data || [];
    },

    async getMyEvents() {
      const res = await api().get('/events/mine');
      return res.data || [];
    },

    async getAdminEvents(status = 'PENDING', page = 1, limit = 50) {
      const res = await api().get(
        `/admin/events${toQuery({ status, page, limit })}`
      );
      return res.data || [];
    },

    async reviewAdminEvent(eventId, { status, reviewNote = null }) {
      const res = await api().patch(
        `/admin/events/${encodeURIComponent(eventId)}`,
        {
          status,
          ...(reviewNote ? { reviewNote } : {}),
        }
      );
      return res.data;
    },

    async createEvent({ title, description, location, startTime, endTime, clubId = null, classGroupId = null }) {
      const res = await api().post('/events', {
        title,
        description,
        location,
        startTime,
        endTime,
        clubId,
        classGroupId,
      });
      return res.data;
    },

    async updateEvent(eventId, payload) {
      const res = await api().patch(`/events/${encodeURIComponent(eventId)}`, payload);
      return res.data;
    },

    async deleteEvent(eventId) {
      const res = await api().delete(`/events/${encodeURIComponent(eventId)}`);
      return res.data;
    },

    async markEventGoing(eventId) {
      const res = await api().post(`/events/${eventId}/going`, {});
      return res.data;
    },

    async cancelEventGoing(eventId) {
      const res = await api().delete(`/events/${eventId}/going`);
      return res.data;
    },

    async getProfile(userId) {
      const path = userId ? `/profiles/${encodeURIComponent(userId)}` : '/profiles/me';
      const res = await api().get(path);
      return res.data;
    },

    async updateMyProfile(payload) {
      const res = await api().patch('/profiles/me', payload);
      return res.data;
    },

    async getProfilePosts(userId, { page = 1, limit = 20 } = {}) {
      const res = await api().get(
        `/profiles/${encodeURIComponent(userId)}/posts${toQuery({ page, limit })}`
      );
      return { posts: res.data || [], meta: res.meta };
    },

    async searchProfiles(q, limit = 8) {
      const res = await api().get(`/profiles/search${toQuery({ q, limit })}`);
      return res.data || [];
    },

    async followUser(userId) {
      const res = await api().post(`/profiles/${encodeURIComponent(userId)}/follow`, {});
      return res.data;
    },

    async unfollowUser(userId) {
      const res = await api().delete(`/profiles/${encodeURIComponent(userId)}/follow`);
      return res.data;
    },

    async getAdminStats() {
      const res = await api().get('/admin/stats');
      return res.data || {};
    },

    async getAdminReports({
      status = 'PENDING',
      targetType = 'ALL',
      sort = 'urgent',
      escalatedOnly = false,
      grouped = false,
      page = 1,
      limit = 20,
    } = {}) {
      const res = await api().get(
        `/admin/reports${toQuery({
          status,
          targetType,
          sort,
          ...(escalatedOnly ? { escalatedOnly: 'true' } : {}),
          ...(grouped ? { grouped: 'true' } : {}),
          page,
          limit,
        })}`
      );
      return { items: res.data || [], meta: res.meta };
    },

    async getAdminReportDetail(reportId) {
      const res = await api().get(`/admin/reports/${encodeURIComponent(reportId)}`);
      return res.data;
    },

    async escalateAdminReport(reportId, { isEscalated, internalNotes }) {
      const res = await api().patch(
        `/admin/reports/${encodeURIComponent(reportId)}/escalate`,
        {
          isEscalated,
          ...(internalNotes !== undefined ? { internalNotes } : {}),
        }
      );
      return res.data;
    },

    async bulkAdminReportAction({ reportIds, actionType, reason }) {
      const res = await api().post('/admin/reports/bulk-action', {
        reportIds,
        actionType,
        reason,
      });
      return res.data;
    },

    async getAdminDeletedPosts({ search = '', page = 1, limit = 20 } = {}) {
      const res = await api().get(
        `/admin/deleted-posts${toQuery({ search, page, limit })}`
      );
      return { items: res.data || [], meta: res.meta };
    },

    async restoreDeletedPost(postId) {
      const res = await api().post(
        `/admin/deleted-posts/${encodeURIComponent(postId)}/restore`,
        {}
      );
      return res.data;
    },

    async purgeDeletedPost(postId) {
      const res = await api().delete(
        `/admin/deleted-posts/${encodeURIComponent(postId)}/purge`
      );
      return res.data;
    },

    async getAdminChatReports({
      status = 'PENDING',
      sort = 'urgent',
      escalatedOnly = false,
      grouped = false,
      page = 1,
      limit = 20,
    } = {}) {
      const res = await api().get(
        `/admin/chat-reports${toQuery({
          status,
          sort,
          ...(escalatedOnly ? { escalatedOnly: 'true' } : {}),
          ...(grouped ? { grouped: 'true' } : {}),
          page,
          limit,
        })}`
      );
      return { items: res.data || [], meta: res.meta };
    },

    async getAdminChatReportDetail(reportId) {
      const res = await api().get(
        `/admin/chat-reports/${encodeURIComponent(reportId)}`
      );
      return res.data;
    },

    async escalateAdminChatReport(reportId, { isEscalated, internalNotes }) {
      const res = await api().patch(
        `/admin/chat-reports/${encodeURIComponent(reportId)}/escalate`,
        {
          isEscalated,
          ...(internalNotes !== undefined ? { internalNotes } : {}),
        }
      );
      return res.data;
    },

    async bulkAdminChatReportAction({ reportIds, actionType, reason }) {
      const res = await api().post('/admin/chat-reports/bulk-action', {
        reportIds,
        actionType,
        reason,
      });
      return res.data;
    },

    async actOnChatReport(
      reportId,
      { actionType, reason, durationMinutes, deleteMessage = false, unhideMessage = false }
    ) {
      const res = await api().post(
        `/admin/chat-reports/${encodeURIComponent(reportId)}/action`,
        {
          actionType,
          reason,
          ...(durationMinutes ? { durationMinutes } : {}),
          deleteMessage,
          unhideMessage,
        }
      );
      return res.data;
    },

    async getAdminAppeals({ status = 'PENDING', page = 1, limit = 20 } = {}) {
      const res = await api().get(
        `/admin/appeals${toQuery({ status, page, limit })}`
      );
      return { items: res.data || [], meta: res.meta };
    },

    async reviewAdminAppeal(appealId, { status, reviewNote = null }) {
      const res = await api().patch(
        `/admin/appeals/${encodeURIComponent(appealId)}`,
        { status, ...(reviewNote ? { reviewNote } : {}) }
      );
      return res.data;
    },

    async getAdminUsers({ search = '', role = '', filter = '', page = 1, limit = 20 } = {}) {
      const res = await api().get(
        `/admin/users${toQuery({ search, role, filter, page, limit })}`
      );
      return { items: res.data || [], meta: res.meta };
    },

    async getAdminUserDossier(userId) {
      const res = await api().get(
        `/admin/users/${encodeURIComponent(userId)}/dossier`
      );
      return res.data;
    },

    async sanctionAdminUser(userId, { actionType, durationMinutes, reason }) {
      const res = await api().post(
        `/admin/users/${encodeURIComponent(userId)}/sanction`,
        {
          actionType,
          reason,
          ...(durationMinutes ? { durationMinutes } : {}),
        }
      );
      return res.data;
    },

    async getAdminWatchlist() {
      const res = await api().get('/admin/watchlist');
      return res.data || [];
    },

    async createAdminWatchlistRule({ pattern, matchType, actionMode, reasonLabel }) {
      const res = await api().post('/admin/watchlist', {
        pattern,
        matchType,
        actionMode,
        ...(reasonLabel ? { reasonLabel } : {}),
      });
      return res.data;
    },

    async updateAdminWatchlistRule(ruleId, payload) {
      const res = await api().patch(
        `/admin/watchlist/${encodeURIComponent(ruleId)}`,
        payload
      );
      return res.data;
    },

    async deleteAdminWatchlistRule(ruleId) {
      const res = await api().delete(
        `/admin/watchlist/${encodeURIComponent(ruleId)}`
      );
      return res.data;
    },

    async restoreUserPosting(userId, reason = '') {
      const res = await api().post(
        `/admin/users/${encodeURIComponent(userId)}/restore-posting`,
        reason ? { reason } : {}
      );
      return res.data;
    },

    async updateAdminUserStatus(userId, { isActive, reason = '' }) {
      const res = await api().patch(
        `/admin/users/${encodeURIComponent(userId)}/status`,
        { isActive, ...(reason ? { reason } : {}) }
      );
      return res.data;
    },

    async updateAdminUserRole(userId, role) {
      const res = await api().patch(
        `/admin/users/${encodeURIComponent(userId)}/role`,
        { role }
      );
      return res.data;
    },

    async deleteAdminUser(userId) {
      const res = await api().delete(`/admin/users/${encodeURIComponent(userId)}`);
      return res.data;
    },

    async getNotifications({ page = 1, limit = 20, unreadOnly = false } = {}) {
      const res = await api().get(
        `/notifications${toQuery({ page, limit, ...(unreadOnly ? { unreadOnly: 'true' } : {}) })}`
      );
      return { items: res.data || [], meta: res.meta };
    },

    async markNotificationRead(notificationId) {
      const res = await api().patch(
        `/notifications/${encodeURIComponent(notificationId)}/read`,
        {}
      );
      return res.data;
    },

    async markAllNotificationsRead() {
      const res = await api().patch('/notifications/read-all', {});
      return res.data;
    },

    async getNotificationPreferences() {
      const res = await api().get('/notifications/preferences');
      return res.data;
    },

    async updateNotificationPreferences(payload) {
      const res = await api().patch('/notifications/preferences', payload);
      return res.data;
    },

    async getAdminAuditLogs({
      actionType = '',
      targetType = '',
      search = '',
      page = 1,
      limit = 50,
    } = {}) {
      const res = await api().get(
        `/admin/audit-logs${toQuery({ actionType, targetType, search, page, limit })}`
      );
      return { items: res.data || [], meta: res.meta };
    },

    async getAdminAnalytics(range = '30d') {
      const res = await api().get(`/admin/analytics${toQuery({ range })}`);
      return res.data;
    },

    async getAdminActivityLogs({
      source = 'ALL',
      actionType = '',
      range = '30d',
      search = '',
      page = 1,
      limit = 60,
    } = {}) {
      const res = await api().get(
        `/admin/activity-logs${toQuery({ source, actionType, range, search, page, limit })}`
      );
      return { items: res.data || [], meta: res.meta };
    },

    async getAdminSystemLogs({
      level = 'ALL',
      category = 'ALL',
      range = '30d',
      search = '',
      page = 1,
      limit = 60,
    } = {}) {
      const res = await api().get(
        `/admin/system-logs${toQuery({ level, category, range, search, page, limit })}`
      );
      return { items: res.data || [], meta: res.meta };
    },

    async pruneAdminSystemLogs(days = 90) {
      const res = await api().delete(`/admin/system-logs/prune${toQuery({ days })}`);
      return res.data;
    },

    async getAdminClubRequests(status = 'PENDING', page = 1, limit = 50) {
      const res = await api().get(
        `/admin/club-requests${toQuery({ status, page, limit })}`
      );
      return res.data || [];
    },

    async reviewAdminClubRequest(requestId, { status, reviewNote = null }) {
      const res = await api().patch(
        `/admin/club-requests/${encodeURIComponent(requestId)}`,
        {
          status,
          ...(reviewNote ? { reviewNote } : {}),
        }
      );
      return res.data;
    },

    async moderateReport({
      reportId = null,
      postId,
      commentId = null,
      actionType,
      reason,
      suspendUser = false,
      dismissAllForTarget = true,
      sanction = null,
    }) {
      const res = await api().post('/admin/moderation/action', {
        reportId,
        postId,
        ...(commentId ? { commentId } : {}),
        actionType,
        reason,
        suspendUser,
        dismissAllForTarget,
        ...(sanction ? { sanction } : {}),
      });
      return res.data;
    },

    // =========================================================================
    // AI Technical Support & Human-in-the-Loop (Admin Support Agent)
    // =========================================================================
    subscribeToAdminSupport({ onEvent, onStatus, onError } = {}) {
      let aborted = false;
      let controller = null;
      let reconnectTimer = null;

      const connect = async (retriedAuth = false) => {
        if (aborted) return;
        controller = new AbortController();
        onStatus?.('connecting');

        const url = `${api().getBaseUrl()}/admin/support/stream`;
        const token = api().getAccessToken();
        try {
          const response = await fetch(url, {
            method: 'GET',
            headers: {
              Accept: 'text/event-stream',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            signal: controller.signal,
          });

          if (response.status === 401 && !retriedAuth) {
            const refreshed = await api().refreshAccessToken();
            if (refreshed && !aborted) {
              return connect(true);
            }
          }

          if (!response.ok || !response.body) {
            if (response.status === 401 || response.status === 403) {
              onStatus?.('disconnected');
              onError?.(new Error(`Support stream unauthorized (${response.status})`));
              return;
            }
            throw new Error(`Support stream error (${response.status})`);
          }

          onStatus?.('live');
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (!aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const events = buffer.split('\n\n');
            buffer = events.pop() || '';

            for (const rawEvent of events) {
              const lines = rawEvent.split(/\r?\n/);
              const dataLines = [];
              for (const line of lines) {
                if (line.startsWith('data:')) {
                  dataLines.push(line.slice(5).trim());
                }
              }
              if (dataLines.length > 0) {
                try {
                  const parsed = JSON.parse(dataLines.join('\n'));
                  onEvent?.(parsed);
                } catch {
                  // Ignore malformed SSE payload
                }
              }
            }
          }
        } catch (err) {
          if (aborted || err?.name === 'AbortError') return;
        }

        if (!aborted) {
          onStatus?.('reconnecting');
          reconnectTimer = setTimeout(() => connect(false), 2500);
        }
      };

      connect(false);

      return {
        close() {
          aborted = true;
          if (reconnectTimer) clearTimeout(reconnectTimer);
          if (controller) controller.abort();
        },
      };
    },

    async getAdminSupportSessions({ state = '', search = '', limit = 200, offset = 0 } = {}) {
      const res = await api().get(
        `/admin/support/sessions${toQuery({ state, search, limit, offset })}`
      );
      return res.data;
    },

    async getAdminSupportSessionDetail(sessionId) {
      const res = await api().get(
        `/admin/support/sessions/${encodeURIComponent(sessionId)}`
      );
      return res.data;
    },

    async takeOverSupportSession(sessionId) {
      const res = await api().post(
        `/admin/support/sessions/${encodeURIComponent(sessionId)}/takeover`,
        {}
      );
      return res.data;
    },

    async releaseSupportSession(sessionId) {
      const res = await api().post(
        `/admin/support/sessions/${encodeURIComponent(sessionId)}/release`,
        {}
      );
      return res.data;
    },

    async sendAdminSupportMessage(sessionId, content) {
      const res = await api().post(
        `/admin/support/sessions/${encodeURIComponent(sessionId)}/messages`,
        { content }
      );
      return res.data;
    },

    async sendAdminSupportTyping(sessionId, isTyping) {
      const res = await api().post(
        `/admin/support/sessions/${encodeURIComponent(sessionId)}/typing`,
        { isTyping: Boolean(isTyping) }
      );
      return res.data;
    },

    async suggestAdminSupportReply(sessionId) {
      const res = await api().post(
        `/admin/support/sessions/${encodeURIComponent(sessionId)}/suggest`,
        {}
      );
      return res.data;
    },

    async deleteAdminSupportSession(sessionId) {
      const res = await api().delete(
        `/admin/support/sessions/${encodeURIComponent(sessionId)}`
      );
      return res.data;
    },

    async getAdminSupportKbDocuments() {
      const res = await api().get('/admin/support/kb/documents');
      return res.data;
    },

    async ingestAdminSupportKbText({ title, content, sourceType = 'markdown' }) {
      const res = await api().post('/admin/support/kb/ingest/text', {
        title,
        content,
        sourceType,
      });
      return res.data;
    },

    async ingestAdminSupportKbFile({ fileName, content }) {
      const res = await api().post('/admin/support/kb/ingest/file', {
        fileName,
        content,
      });
      return res.data;
    },

    async searchAdminSupportKb({ query, topK = 4 }) {
      const res = await api().post('/admin/support/kb/search', {
        query,
        topK,
      });
      return res.data;
    },

    async deleteAdminSupportKbDocument(documentId) {
      const res = await api().delete(
        `/admin/support/kb/documents/${encodeURIComponent(documentId)}`
      );
      return res.data;
    },
  };
})();
