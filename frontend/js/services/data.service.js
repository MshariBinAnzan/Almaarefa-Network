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

    async getEvents({ from, to, clubId } = {}) {
      const res = await api().get(`/events${toQuery({ from, to, clubId })}`);
      return res.data || [];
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
