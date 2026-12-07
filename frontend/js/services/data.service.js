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

    async getPosts({ feedType = 'all', postType, search, page = 1, limit = 20 } = {}) {
      const res = await api().get(
        `/posts${toQuery({ feedType, postType, search, page, limit })}`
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

    async createPostComment(postId, content) {
      const res = await api().post(`/posts/${postId}/comments`, { content });
      return res.data;
    },

    async reportPost(postId, reason = 'SPAM', description = null) {
      const res = await api().post('/reports', { postId, reason, description });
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

    async sendChatMessage(roomType, roomId, content) {
      const res = await api().post(
        `/chats/${encodeURIComponent(roomType)}/${encodeURIComponent(roomId)}/messages`,
        { content }
      );
      return res.data;
    },

    subscribeToChat(roomType, roomId, { onMessage, onStatus, onError } = {}) {
      let aborted = false;
      let controller = null;
      let reconnectTimer = null;

      const connect = async () => {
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
              }
            }
          }
        } catch (err) {
          if (aborted || err?.name === 'AbortError') return;
        }

        if (!aborted) {
          onStatus?.('reconnecting');
          reconnectTimer = setTimeout(connect, 2500);
        }
      };

      connect();

      return {
        close() {
          aborted = true;
          if (reconnectTimer) clearTimeout(reconnectTimer);
          if (controller) controller.abort();
        },
      };
    },

    async getClassGroups({ search, page = 1, limit = 20 } = {}) {
      const res = await api().get(`/class-groups${toQuery({ search, page, limit })}`);
      return res.data || [];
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

    async getEvents({ from, to, clubId, classGroupId } = {}) {
      const res = await api().get(`/events${toQuery({ from, to, clubId, classGroupId })}`);
      return res.data || [];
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

    async rsvpEvent(eventId) {
      const res = await api().post(`/events/${eventId}/rsvp`, {});
      return res.data;
    },

    async cancelRsvp(eventId) {
      const res = await api().delete(`/events/${eventId}/rsvp`);
      return res.data;
    },

    async getVerificationStatus() {
      const res = await api().get('/verification/status');
      return res.data;
    },

    async submitVerification({ submittedStudentId, proofDocumentUrl }) {
      const res = await api().post('/verification/submit', {
        submittedStudentId,
        proofDocumentUrl,
      });
      return res.data;
    },

    async getAdminReports(status = 'PENDING', page = 1, limit = 20) {
      const res = await api().get(`/admin/reports${toQuery({ status, page, limit })}`);
      return res.data || [];
    },

    async moderateReport({ reportId, postId, actionType, reason, suspendUser = false }) {
      const res = await api().post('/admin/moderation/action', {
        reportId,
        postId,
        actionType,
        reason,
        suspendUser,
      });
      return res.data;
    },

    async getAdminVerifications(status = 'PENDING', page = 1, limit = 20) {
      const res = await api().get(
        `/admin/verifications${toQuery({ status, page, limit })}`
      );
      return res.data || [];
    },

    async reviewVerification(requestId, status, reviewerNote = null) {
      const res = await api().patch(`/admin/verifications/${requestId}`, {
        status,
        reviewerNote,
      });
      return res.data;
    },
  };
})();
