import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { db } from '../src/config/db.js';
import { SEED_IDS } from '../src/database/seed.js';
import {
  createIntegrationTestEnv,
  loginSeededAccounts,
} from './helpers/integration-setup.js';

describe('Majors, Moderation Governance, Analytics & Dossier Integration Suite', () => {
  let cleanupEnv: (() => Promise<void>) | null = null;
  let studentAccessToken = '';
  let registeredUserId = '';
  let adminAccessToken = '';
  let leaderAccessToken = '';
  let sarahAccessToken = '';

  beforeAll(async () => {
    const envCtx = await createIntegrationTestEnv();
    cleanupEnv = envCtx.cleanup;
    const tokens = await loginSeededAccounts();
    adminAccessToken = tokens.adminAccessToken;
    leaderAccessToken = tokens.leaderAccessToken;
    sarahAccessToken = tokens.sarahAccessToken;
    studentAccessToken = tokens.studentAccessToken;
    registeredUserId = tokens.studentUserId;
  });

  afterAll(async () => {
    await cleanupEnv?.();
  });

  // ==========================================================================
  // 14. FEATURE UPDATES: STUDENT ID VALIDATION, MAJOR COOLDOWN, NESTED REPLIES,
  //     ADMIN CLUB APPROVAL & PRESIDENT MEMBER APPROVAL
  // ==========================================================================
  describe('14. Student ID Validation, 30-Day Major Cooldown, Nested Replies & Club Approvals', () => {
    it('Silently enforces Student ID regex ^\\d{4}20\\d{3}$ with generic error message', async () => {
      const invalidIds = ['202110234', '12342012', '1234201234', 'abcd20123', '202199234'];
      for (const badId of invalidIds) {
        const res = await request(app).post('/api/v1/auth/register').send({
          universityEmail: `check_${badId}@student.um.edu.sa`,
          password: 'StrongPassword123!',
          fullName: 'Validation Student',
          studentId: badId,
          departmentId: SEED_IDS.deptCs,
        });
        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
        expect(res.body.error.details).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              field: 'studentId',
              issue: 'Invalid Student ID.',
            }),
          ])
        );
        // Ensure no pattern hint is revealed
        expect(JSON.stringify(res.body)).not.toContain('20');
        expect(JSON.stringify(res.body)).not.toContain('9 digits');
      }

      const validRes = await request(app).post('/api/v1/auth/register').send({
        universityEmail: 'valid_sid_check@student.um.edu.sa',
        password: 'StrongPassword123!',
        fullName: 'Valid ID Student',
        studentId: '445520789',
        departmentId: SEED_IDS.deptCs,
      });
      expect(validRes.status).toBe(201);
      expect(validRes.body.data.profile.studentId).toBe('445520789');
    });

    it('Enforces 30-day cooldown on major/department changes while allowing other profile updates', async () => {
      // Initial major change succeeds
      const firstChange = await request(app)
        .patch('/api/v1/profiles/me')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ departmentId: SEED_IDS.deptIs });

      expect(firstChange.status).toBe(200);
      expect(firstChange.body.data.departmentId).toBe(SEED_IDS.deptIs);
      expect(firstChange.body.data.majorUpdatedAt).toBeTruthy();
      expect(firstChange.body.data.nextMajorChangeAt).toBeTruthy();
      expect(firstChange.body.data.canChangeMajor).toBe(false);

      // Updating bio without changing major still succeeds during cooldown
      const bioUpdate = await request(app)
        .patch('/api/v1/profiles/me')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ bio: 'Updated bio during major cooldown.' });
      expect(bioUpdate.status).toBe(200);
      expect(bioUpdate.body.data.bio).toBe('Updated bio during major cooldown.');

      // Immediate second major change is blocked with 403 MAJOR_CHANGE_COOLDOWN
      const blockedChange = await request(app)
        .patch('/api/v1/profiles/me')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ departmentId: SEED_IDS.deptMed });

      expect(blockedChange.status).toBe(403);
      expect(blockedChange.body.error.code).toBe('MAJOR_CHANGE_COOLDOWN');
      expect(blockedChange.body.error.message).toContain('30 days');

      // Backdate major_updated_at by 31 days and verify change is allowed again
      await db.query(
        `UPDATE profiles SET major_updated_at = CURRENT_TIMESTAMP - INTERVAL '31 days' WHERE user_id = $1`,
        [registeredUserId]
      );

      const afterCooldown = await request(app)
        .patch('/api/v1/profiles/me')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ departmentId: SEED_IDS.deptCs });
      expect(afterCooldown.status).toBe(200);
      expect(afterCooldown.body.data.departmentId).toBe(SEED_IDS.deptCs);
      expect(afterCooldown.body.data.canChangeMajor).toBe(false);
    });

    it('Supports multi-level nested replies on posts via parentCommentId', async () => {
      const postRes = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          postType: 'GENERAL',
          content: 'Discussion post for testing nested threaded replies.',
        });
      expect(postRes.status).toBe(201);
      const threadPostId = postRes.body.data.postId;

      // Top-level comment by Sarah
      const c1 = await request(app)
        .post(`/api/v1/posts/${threadPostId}/comments`)
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ content: 'Top-level comment from Sarah.' });
      expect(c1.status).toBe(201);
      expect(c1.body.data.parentCommentId).toBeNull();
      const c1Id = c1.body.data.commentId;

      // Reply to Sarah's comment by student
      const c2 = await request(app)
        .post(`/api/v1/posts/${threadPostId}/comments`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          content: 'Direct reply to Sarah.',
          parentCommentId: c1Id,
        });
      expect(c2.status).toBe(201);
      expect(c2.body.data.parentCommentId).toBe(c1Id);
      const c2Id = c2.body.data.commentId;

      // Nested reply to student's reply by leader
      const c3 = await request(app)
        .post(`/api/v1/posts/${threadPostId}/comments`)
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({
          content: 'Nested reply to the reply!',
          parentCommentId: c2Id,
        });
      expect(c3.status).toBe(201);
      expect(c3.body.data.parentCommentId).toBe(c2Id);

      // Invalid parentCommentId from another post is rejected
      const badParent = await request(app)
        .post(`/api/v1/posts/${threadPostId}/comments`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          content: 'Should fail',
          parentCommentId: '00000000-0000-4000-8000-000000000000',
        });
      expect(badParent.status).toBe(404);

      const listRes = await request(app)
        .get(`/api/v1/posts/${threadPostId}/comments`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toHaveLength(3);
      expect(listRes.body.data[0].parentCommentId).toBeNull();
      expect(listRes.body.data[1].parentCommentId).toBe(c1Id);
      expect(listRes.body.data[2].parentCommentId).toBe(c2Id);
    });

    it('Lets admin approve/reject club creation requests and lets new club president manage join requests', async () => {
      // Student submits two club proposals
      const propApprove = await request(app)
        .post('/api/v1/clubs/request')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          proposedName: 'Almaarefa Data Science Society',
          category: 'Technology',
          description: 'A student-led community exploring data analytics and statistics.',
        });
      expect(propApprove.status).toBe(201);
      const approveReqId = propApprove.body.data.requestId;

      const propReject = await request(app)
        .post('/api/v1/clubs/request')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          proposedName: 'Unapproved Test Club',
          category: 'General',
          description: 'A proposal that the administrator will reject during review.',
        });
      expect(propReject.status).toBe(201);
      const rejectReqId = propReject.body.data.requestId;

      // Admin views pending club creation requests
      const pendingList = await request(app)
        .get('/api/v1/admin/club-requests?status=PENDING')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(pendingList.status).toBe(200);
      expect(pendingList.body.data.map((r: { requestId: string }) => r.requestId)).toEqual(
        expect.arrayContaining([approveReqId, rejectReqId])
      );

      // Admin rejects one
      const rejectRes = await request(app)
        .patch(`/api/v1/admin/club-requests/${rejectReqId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ status: 'REJECTED', reviewNote: 'Duplicate scope.' });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.status).toBe('REJECTED');
      expect(rejectRes.body.data.createdClubId).toBeNull();

      // Admin approves the other -> auto-creates club & assigns student as PRESIDENT
      const approveRes = await request(app)
        .patch(`/api/v1/admin/club-requests/${approveReqId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ status: 'APPROVED' });
      expect(approveRes.status).toBe(200);
      const newClubId = approveRes.body.data.createdClubId;
      expect(newClubId).toBeTruthy();

      const membersRes = await request(app)
        .get(`/api/v1/clubs/${newClubId}/members`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(membersRes.status).toBe(200);
      expect(membersRes.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            userId: registeredUserId,
            memberRole: 'PRESIDENT',
          }),
        ])
      );

      // Sarah and Leader request to join the new club
      const sarahJoin = await request(app)
        .post(`/api/v1/clubs/${newClubId}/join`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(sarahJoin.status).toBe(201);

      const leaderJoin = await request(app)
        .post(`/api/v1/clubs/${newClubId}/join`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);
      expect(leaderJoin.status).toBe(201);

      // New president sees pending join requests and pendingRequestsCount = 2
      const clubDetailForPres = await request(app)
        .get(`/api/v1/clubs/${newClubId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(clubDetailForPres.status).toBe(200);
      expect(clubDetailForPres.body.data.canManage).toBe(true);
      expect(clubDetailForPres.body.data.pendingRequestsCount).toBe(2);

      const joinReqs = await request(app)
        .get(`/api/v1/clubs/${newClubId}/join-requests?status=PENDING`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(joinReqs.status).toBe(200);
      expect(joinReqs.body.data).toHaveLength(2);

      // President approves Sarah and declines Leader
      const approveSarah = await request(app)
        .patch(`/api/v1/clubs/${newClubId}/join-requests/${sarahJoin.body.data.requestId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ status: 'APPROVED' });
      expect(approveSarah.status).toBe(200);

      const declineLeader = await request(app)
        .patch(`/api/v1/clubs/${newClubId}/join-requests/${leaderJoin.body.data.requestId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ status: 'REJECTED' });
      expect(declineLeader.status).toBe(200);

      // Verify Sarah is in active members and Leader is not
      const updatedMembers = await request(app)
        .get(`/api/v1/clubs/${newClubId}/members`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      const memberUserIds = updatedMembers.body.data.map(
        (m: { userId: string }) => m.userId
      );
      expect(memberUserIds).toContain(SEED_IDS.userSarah);
      expect(memberUserIds).not.toContain(SEED_IDS.userLeader);
    });
  });

  // ==========================================================================
  // 16. 14 MAJORS, COMMENT/CHAT REPORTING, DELETED POSTS VAULT & RESTRICTIONS
  // ==========================================================================

  describe('16. 14 Academic Majors, Comment/Chat Reporting, Deleted Posts Vault & Read-Only Posting Restrictions', () => {
    it('Returns all 14 exact academic majors from GET /api/v1/departments', async () => {
      const res = await request(app).get('/api/v1/departments');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const names = (res.body.data as Array<{ name: string }>).map((d) => d.name);

      const expectedMajors = [
        'Medicine & Surgery (MBBS)',
        'Doctor of Pharmacy (Pharm.D)',
        'Nursing',
        'Anaesthesia Technology',
        'Emergency Medical Services',
        'Respiratory Care',
        'Health Information Systems',
        'Computer Science',
        'Information Systems',
        'Industrial Engineering',
        'Accounting',
        'Finance',
        'Business Analytics & AI',
        'Operations & Supply Chain Management',
      ];
      for (const major of expectedMajors) {
        expect(names).toContain(major);
      }
      expect(names.length).toBeGreaterThanOrEqual(14);
    });

    it('Supports comment reporting, blocks self-report & duplicate reports, escalates 3+ reporters, and inspects/deletes comment', async () => {
      // Sarah creates a post; Student comments on it
      const postRes = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          postType: 'GENERAL',
          content: 'Study group tonight in Library Hall A.',
        });
      expect(postRes.status).toBe(201);
      const targetPostId = postRes.body.data.postId;

      const commentRes = await request(app)
        .post(`/api/v1/posts/${targetPostId}/comments`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ content: 'Spam advertisement link check bio!' });
      expect(commentRes.status).toBe(201);
      const targetCommentId = commentRes.body.data.commentId;

      // Self-report rejected (400)
      const selfRep = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          postId: targetPostId,
          commentId: targetCommentId,
          reason: 'SPAM',
        });
      expect(selfRep.status).toBe(400);

      // Sarah reports the comment
      const rep1 = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          postId: targetPostId,
          commentId: targetCommentId,
          reason: 'SPAM',
          description: 'Unwanted ad comment',
        });
      expect(rep1.status).toBe(201);
      expect(rep1.body.data.targetType).toBe('COMMENT');
      const commentReportId = rep1.body.data.reportId;

      // Duplicate pending report rejected (409)
      const dupRep = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          postId: targetPostId,
          commentId: targetCommentId,
          reason: 'SPAM',
        });
      expect(dupRep.status).toBe(409);

      // 3 distinct reporters on the post trigger High-Priority escalation + Auto-Quarantine
      const rPost1 = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ postId: targetPostId, reason: 'SPAM' });
      expect(rPost1.status).toBe(201);
      expect(rPost1.body.data.autoQuarantined).toBe(false);

      const rPost2 = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({ postId: targetPostId, reason: 'SPAM' });
      expect(rPost2.status).toBe(201);
      expect(rPost2.body.data.autoQuarantined).toBe(false);

      const rPost3 = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ postId: targetPostId, reason: 'HARASSMENT' });
      expect(rPost3.status).toBe(201);
      expect(rPost3.body.data.autoQuarantined).toBe(true);

      // Quarantined post is hidden from regular students (404)
      const hiddenPostRes = await request(app)
        .get(`/api/v1/posts/${targetPostId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(hiddenPostRes.status).toBe(404);

      const adminListRes = await request(app)
        .get('/api/v1/admin/reports?status=PENDING&targetType=POST&grouped=true')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(adminListRes.status).toBe(200);
      const groupedMatches = adminListRes.body.data.filter(
        (r: { postId: string }) => r.postId === targetPostId
      );
      expect(groupedMatches.length).toBe(1);
      const escalated = groupedMatches[0];
      expect(escalated.uniqueReporterCount).toBeGreaterThanOrEqual(3);
      expect(escalated.isHighPriority).toBe(true);
      expect(escalated.isQuarantined).toBe(true);
      expect(escalated.reporters.length).toBeGreaterThanOrEqual(3);
      expect(escalated.reasonBreakdown.length).toBeGreaterThanOrEqual(1);

      // Admin uses Approve & Unhide (APPROVE_POST) -> restores post and clears pending grouped reports
      const approvePostRes = await request(app)
        .post('/api/v1/admin/moderation/action')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          reportId: escalated.reportId,
          postId: targetPostId,
          actionType: 'APPROVE_POST',
          reason: 'Verified study group post — false positive flags cleared',
        });
      expect(approvePostRes.status).toBe(200);

      const unhiddenPostRes = await request(app)
        .get(`/api/v1/posts/${targetPostId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(unhiddenPostRes.status).toBe(200);

      const clearedQueueRes = await request(app)
        .get('/api/v1/admin/reports?status=PENDING&targetType=POST&grouped=true')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(
        clearedQueueRes.body.data.find(
          (r: { postId: string }) => r.postId === targetPostId
        )
      ).toBeUndefined();

      // Admin inspects the comment report
      const inspectRes = await request(app)
        .get(`/api/v1/admin/reports/${commentReportId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(inspectRes.status).toBe(200);
      expect(inspectRes.body.data.targetType).toBe('COMMENT');
      expect(inspectRes.body.data.comment.content).toContain('Spam advertisement');
      expect(inspectRes.body.data.post.content).toContain('Study group tonight');

      // Admin deletes the reported comment
      const deleteCommentRes = await request(app)
        .post('/api/v1/admin/moderation/action')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          reportId: commentReportId,
          postId: targetPostId,
          commentId: targetCommentId,
          actionType: 'DELETE_COMMENT',
          reason: 'Removed spam comment',
        });
      expect(deleteCommentRes.status).toBe(200);
      expect(deleteCommentRes.body.data.actionType).toBe('DELETE_COMMENT');

      // Comment is no longer returned in GET /posts/:postId/comments
      const commentsAfter = await request(app)
        .get(`/api/v1/posts/${targetPostId}/comments`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(commentsAfter.status).toBe(200);
      expect(
        commentsAfter.body.data.find(
          (c: { commentId: string }) => c.commentId === targetCommentId
        )
      ).toBeUndefined();
    });

    it('Exposes soft-deleted posts in Admin Deleted Posts vault with Restore & Permanent Purge', async () => {
      const created = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          postType: 'GENERAL',
          content: 'Soft-delete audit test post content 98765',
        });
      expect(created.status).toBe(201);
      const pId = created.body.data.postId;

      // Author soft-deletes own post
      const delRes = await request(app)
        .delete(`/api/v1/posts/${pId}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(delRes.status).toBe(200);

      // Admin sees it in /admin/deleted-posts with author & deletedBy info
      const vaultRes = await request(app)
        .get('/api/v1/admin/deleted-posts?search=98765')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(vaultRes.status).toBe(200);
      const found = vaultRes.body.data.find(
        (item: { postId: string }) => item.postId === pId
      );
      expect(found).toBeTruthy();
      expect(found.content).toContain('Soft-delete audit test post content 98765');
      expect(found.deletedBy.userId).toBe(SEED_IDS.userSarah);

      // Admin restores the post
      const restoreRes = await request(app)
        .post(`/api/v1/admin/deleted-posts/${pId}/restore`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(restoreRes.status).toBe(200);
      expect(restoreRes.body.data.restored).toBe(true);

      // Post is visible again
      const getRestored = await request(app)
        .get(`/api/v1/posts/${pId}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(getRestored.status).toBe(200);

      // Soft-delete again and permanently purge
      await request(app)
        .delete(`/api/v1/posts/${pId}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);

      const purgeRes = await request(app)
        .delete(`/api/v1/admin/deleted-posts/${pId}/purge`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(purgeRes.status).toBe(200);
      expect(purgeRes.body.data.purged).toBe(true);

      // Gone from deleted-posts vault & recorded in audit logs
      const vaultAfter = await request(app)
        .get('/api/v1/admin/deleted-posts?search=98765')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(
        vaultAfter.body.data.find(
          (item: { postId: string }) => item.postId === pId
        )
      ).toBeUndefined();

      const auditRes = await request(app)
        .get('/api/v1/admin/audit-logs')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(auditRes.status).toBe(200);
      expect(
        auditRes.body.data.some(
          (l: { actionType: string; targetId: string }) =>
            l.actionType === 'PURGE_POST' && l.targetId === pId
        )
      ).toBe(true);
    });

    it('Supports chat anti-spam reporting, surrounding context inspection, Mute, Read-Only Posting Restriction, Support Appeal & Restore', async () => {
      // Ensure student is enrolled in CS312 course group (Sarah is already seeded)
      await request(app)
        .post(`/api/v1/class-groups/${SEED_IDS.classGroupCs312}/join`)
        .set('Authorization', `Bearer ${studentAccessToken}`);

      // Context before + spam message + context after
      await request(app)
        .post(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages`)
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ content: 'Has everyone reviewed Chapter 4 SQL joins?' });

      const spamMsgRes = await request(app)
        .post(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ content: 'BUY CHEAP ESSAYS NOW AT SPAM-LINK!!' });
      expect(spamMsgRes.status).toBe(201);
      const spamMsgId = spamMsgRes.body.data.messageId;

      await request(app)
        .post(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages`)
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ content: 'Please keep the chat focused on CS312.' });

      // Sarah reports the spam message
      const chatRepRes = await request(app)
        .post(
          `/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages/${spamMsgId}/report`
        )
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          reason: 'SPAM',
          description: 'Commercial essay spam in course chat',
        });
      expect(chatRepRes.status).toBe(201);
      const chatReportId = chatRepRes.body.data.reportId;

      // Admin inspects chat report & sees surrounding context messages
      const inspectChat = await request(app)
        .get(`/api/v1/admin/chat-reports/${chatReportId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(inspectChat.status).toBe(200);
      const ctx = inspectChat.body.data.contextMessages as Array<{
        messageId: string;
        content: string;
        isReportedMessage: boolean;
      }>;
      expect(ctx.length).toBeGreaterThanOrEqual(3);
      expect(
        ctx.some((m) => m.messageId === spamMsgId && m.isReportedMessage === true)
      ).toBe(true);
      expect(
        ctx.some((m) => m.content.includes('Chapter 4 SQL joins'))
      ).toBe(true);

      // Admin issues MUTE (15 min) + deletes the spam message
      const muteRes = await request(app)
        .post(`/api/v1/admin/chat-reports/${chatReportId}/action`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          actionType: 'MUTE',
          durationMinutes: 15,
          deleteMessage: true,
          reason: 'Spam links in course chat',
        });
      expect(muteRes.status).toBe(200);
      expect(muteRes.body.data.messageDeleted).toBe(true);

      // Muted student is blocked from sending chat messages or creating posts (403 USER_MUTED)
      const mutedChatAttempt = await request(app)
        .post(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ content: 'Trying while muted' });
      expect(mutedChatAttempt.status).toBe(403);
      expect(mutedChatAttempt.body.error.code).toBe('USER_MUTED');

      const mutedPostAttempt = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ postType: 'GENERAL', content: 'Trying to post while muted' });
      expect(mutedPostAttempt.status).toBe(403);
      expect(mutedPostAttempt.body.error.code).toBe('USER_MUTED');

      // Now Admin applies Read-Only Posting Restriction (RESTRICT_POSTING) via another report
      // First restore privileges briefly so student can send a 2nd offending message
      await request(app)
        .post(`/api/v1/admin/users/${registeredUserId}/restore-posting`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ reason: 'Resetting for restriction test' });

      const abusiveMsg = await request(app)
        .post(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ content: 'Abusive language message for read-only restriction test' });
      expect(abusiveMsg.status).toBe(201);

      const rep2 = await request(app)
        .post(
          `/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages/${abusiveMsg.body.data.messageId}/report`
        )
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ reason: 'HARASSMENT' });
      expect(rep2.status).toBe(201);

      const restrictRes = await request(app)
        .post(`/api/v1/admin/chat-reports/${rep2.body.data.reportId}/action`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          actionType: 'RESTRICT_POSTING',
          deleteMessage: true,
          reason: 'Abusive language in course chat',
        });
      expect(restrictRes.status).toBe(200);

      // Student sees isPostingRestricted=true on /auth/me, is blocked on write, but retains READ access!
      const meRestricted = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(meRestricted.status).toBe(200);
      expect(meRestricted.body.data.isPostingRestricted).toBe(true);

      const writeBlocked = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ postType: 'GENERAL', content: 'Should be blocked' });
      expect(writeBlocked.status).toBe(403);
      expect(writeBlocked.body.error.code).toBe('POSTING_RESTRICTED');
      expect(writeBlocked.body.error.message).toContain('contact support');

      const readCourses = await request(app)
        .get('/api/v1/class-groups')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(readCourses.status).toBe(200);

      const readChat = await request(app)
        .get(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(readChat.status).toBe(200);

      // Student submits Support Appeal
      const appealRes = await request(app)
        .post('/api/v1/reports/support-appeal')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          message: 'I apologize for my message and will strictly follow Almaarefa campus guidelines.',
        });
      expect(appealRes.status).toBe(201);
      const appealId = appealRes.body.data.appealId;

      // Admin approves Support Appeal -> posting privileges restored
      const approveAppeal = await request(app)
        .patch(`/api/v1/admin/appeals/${appealId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ status: 'APPROVED', reviewNote: 'First offense reviewed' });
      expect(approveAppeal.status).toBe(200);

      const postAfterRestore = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ postType: 'GENERAL', content: 'Back to sharing helpful study notes!' });
      expect(postAfterRestore.status).toBe(201);
    });

    it('Auto-quarantines chat messages at >=3 reporters, groups chat reports, unhides on DISMISS, and filters audit logs', async () => {
      // Ensure leader & admin can report in CS312 (reports check enrollment, so join course first)
      await request(app)
        .post(`/api/v1/class-groups/${SEED_IDS.classGroupCs312}/join`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);
      await request(app)
        .post(`/api/v1/class-groups/${SEED_IDS.classGroupCs312}/join`)
        .set('Authorization', `Bearer ${adminAccessToken}`);

      const msgRes = await request(app)
        .post(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages`)
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ content: 'Helpful CS312 lecture summary slides link' });
      expect(msgRes.status).toBe(201);
      const targetMsgId = msgRes.body.data.messageId;

      const cRep1 = await request(app)
        .post(
          `/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages/${targetMsgId}/report`
        )
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ reason: 'SPAM' });
      expect(cRep1.status).toBe(201);
      expect(cRep1.body.data.autoQuarantined).toBe(false);

      const cRep2 = await request(app)
        .post(
          `/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages/${targetMsgId}/report`
        )
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({ reason: 'SPAM' });
      expect(cRep2.status).toBe(201);
      expect(cRep2.body.data.autoQuarantined).toBe(false);

      const cRep3 = await request(app)
        .post(
          `/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages/${targetMsgId}/report`
        )
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ reason: 'MISINFORMATION' });
      expect(cRep3.status).toBe(201);
      expect(cRep3.body.data.autoQuarantined).toBe(true);

      // Quarantined message is hidden from regular students
      const msgsWhileQuarantined = await request(app)
        .get(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages?limit=50`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(msgsWhileQuarantined.status).toBe(200);
      expect(
        msgsWhileQuarantined.body.data.messages.find(
          (m: { messageId: string }) => m.messageId === targetMsgId
        )
      ).toBeUndefined();

      // Admin sees 1 grouped card for the flagged chat message
      const groupedChatRes = await request(app)
        .get('/api/v1/admin/chat-reports?status=PENDING&grouped=true')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(groupedChatRes.status).toBe(200);
      const chatMatches = groupedChatRes.body.data.filter(
        (r: { messageId: string }) => r.messageId === targetMsgId
      );
      expect(chatMatches.length).toBe(1);
      expect(chatMatches[0].isQuarantined).toBe(true);
      expect(chatMatches[0].uniqueReporterCount).toBeGreaterThanOrEqual(3);

      // Admin dismisses & unhides the message
      const unhideRes = await request(app)
        .post(`/api/v1/admin/chat-reports/${chatMatches[0].reportId}/action`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          actionType: 'DISMISS',
          unhideMessage: true,
          reason: 'False positive verified lecture resource',
        });
      expect(unhideRes.status).toBe(200);
      expect(unhideRes.body.data.messageUnhidden).toBe(true);

      // Message is visible again to regular students
      const msgsAfterUnhide = await request(app)
        .get(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages?limit=50`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(msgsAfterUnhide.status).toBe(200);
      expect(
        msgsAfterUnhide.body.data.messages.find(
          (m: { messageId: string }) => m.messageId === targetMsgId
        )
      ).toBeTruthy();

      // Audit logs filter accurately by actionType & search
      const filteredAudit = await request(app)
        .get(
          '/api/v1/admin/audit-logs?actionType=CHAT_MODERATION_UNHIDE&search=False+positive'
        )
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(filteredAudit.status).toBe(200);
      expect(
        filteredAudit.body.data.some(
          (l: { actionType: string; targetId: string; adminUsername: string | null }) =>
            l.actionType === 'CHAT_MODERATION_UNHIDE' &&
            l.targetId === targetMsgId &&
            Boolean(l.adminUsername)
        )
      ).toBe(true);
    });
  });


  describe('17. Admin Data & Logs (Analytics, Unified Activity Logs & System Security Logs)', () => {
    it('Returns campus analytics with 14 majors, 30d activity trend, moderation health, and storage (admin-only)', async () => {
      const forbiddenRes = await request(app)
        .get('/api/v1/admin/analytics?range=30d')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(forbiddenRes.status).toBe(403);

      const analyticsRes = await request(app)
        .get('/api/v1/admin/analytics?range=30d')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(analyticsRes.status).toBe(200);

      const data = analyticsRes.body.data;
      expect(data.range).toBe('30d');
      expect(data.summary.totalUsers).toBeGreaterThanOrEqual(4);
      expect(data.summary.totalPosts).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(data.activityTrend)).toBe(true);
      expect(data.activityTrend.length).toBe(30);
      expect(Array.isArray(data.studentsByMajor)).toBe(true);
      expect(data.studentsByMajor.length).toBe(14);
      expect(data.moderationHealth).toHaveProperty('resolutionRatePct');
      expect(data.moderationHealth).toHaveProperty('quarantinedPosts');
      expect(data.campusEngagement).toHaveProperty('topCourses');
      expect(data.campusEngagement).toHaveProperty('topClubs');
      expect(typeof data.campusEngagement.storage.totalMegabytes).toBe('number');
    });

    it('Unifies Admin Audit Logs and User Sanctions inside GET /api/v1/admin/activity-logs with source & range filters', async () => {
      const allRes = await request(app)
        .get('/api/v1/admin/activity-logs?source=ALL&range=30d&limit=100')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(allRes.status).toBe(200);
      const items = allRes.body.data as Array<{ source: string; actionType: string }>;
      expect(items.some((i) => i.source === 'AUDIT')).toBe(true);
      expect(items.some((i) => i.source === 'SANCTION')).toBe(true);

      const sanctionsOnly = await request(app)
        .get('/api/v1/admin/activity-logs?source=SANCTIONS')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(sanctionsOnly.status).toBe(200);
      expect(sanctionsOnly.body.data.length).toBeGreaterThan(0);
      expect(
        sanctionsOnly.body.data.every(
          (i: { source: string }) => i.source === 'SANCTION'
        )
      ).toBe(true);

      const auditOnly = await request(app)
        .get('/api/v1/admin/activity-logs?source=AUDIT&search=False+positive')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(auditOnly.status).toBe(200);
      expect(auditOnly.body.data.length).toBeGreaterThan(0);
      expect(
        auditOnly.body.data.every((i: { source: string }) => i.source === 'AUDIT')
      ).toBe(true);
    });

    it('Captures Auth, Security & Reset events with masked IPs and zero credentials, and supports log pruning', async () => {
      // Trigger 401 INVALID_CREDENTIALS with a spoofable X-Forwarded-For/IP header or local socket
      await request(app)
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', '203.0.113.42')
        .send({
          universityEmail: 'sarah.k@student.um.edu.sa',
          password: 'WrongPassword!123',
        });

      // Trigger 403 FORBIDDEN on admin route from student token
      await request(app)
        .get('/api/v1/admin/stats')
        .set('Authorization', `Bearer ${studentAccessToken}`);

      // Trigger INFO PASSWORD_RESET_REQUESTED event
      await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ universityEmail: 'sarah.k@student.um.edu.sa' });

      const sysRes = await request(app)
        .get('/api/v1/admin/system-logs?range=30d&limit=100')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(sysRes.status).toBe(200);
      const logs = sysRes.body.data as Array<{
        category: string;
        level: string;
        eventType: string;
        maskedIp: string | null;
        metadata: Record<string, unknown>;
      }>;

      expect(
        logs.some((l) => l.category === 'AUTH' && l.eventType === 'INVALID_CREDENTIALS')
      ).toBe(true);
      expect(
        logs.some((l) => l.category === 'SECURITY' && l.eventType === 'FORBIDDEN')
      ).toBe(true);
      expect(
        logs.some(
          (l) => l.category === 'AUTH' && l.eventType === 'PASSWORD_RESET_REQUESTED'
        )
      ).toBe(true);

      // Privacy guarantee: no raw 4-octet IPv4 addresses or plaintext password leaked
      for (const l of logs) {
        if (l.maskedIp) {
          expect(l.maskedIp).not.toMatch(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/);
        }
        expect(JSON.stringify(l.metadata)).not.toContain('WrongPassword!123');
      }

      // Filter check
      const secOnly = await request(app)
        .get('/api/v1/admin/system-logs?category=SECURITY&level=WARN')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(secOnly.status).toBe(200);
      expect(
        secOnly.body.data.every(
          (l: { category: string; level: string }) =>
            l.category === 'SECURITY' && l.level === 'WARN'
        )
      ).toBe(true);

      // Prune > 90 days check
      const pruneRes = await request(app)
        .delete('/api/v1/admin/system-logs/prune?days=90')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(pruneRes.status).toBe(200);
      expect(pruneRes.body.data.olderThanDays).toBe(90);
      expect(typeof pruneRes.body.data.deletedCount).toBe('number');
    });
  });


  describe('18. Comprehensive Admin Governance (Watchlist, Escalation, Bulk Actions & Student Dossier)', () => {
    it('Manages watchlist rules and auto-flags / auto-quarantines matching posts and chat messages', async () => {
      const flagRuleRes = await request(app)
        .post('/api/v1/admin/watchlist')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          pattern: 'zz-leaked-exam',
          matchType: 'KEYWORD',
          actionMode: 'FLAG',
          reasonLabel: 'WATCHLIST_MATCH',
        });
      expect(flagRuleRes.status).toBe(201);
      const flagRuleId = flagRuleRes.body.data.ruleId;

      const dupRuleRes = await request(app)
        .post('/api/v1/admin/watchlist')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ pattern: 'ZZ-LEAKED-EXAM' });
      expect(dupRuleRes.status).toBe(409);

      const quarRuleRes = await request(app)
        .post('/api/v1/admin/watchlist')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          pattern: 'https://zz-essay-mill.example/order',
          matchType: 'DOMAIN',
          actionMode: 'QUARANTINE',
          reasonLabel: 'SPAM',
        });
      expect(quarRuleRes.status).toBe(201);
      const quarRuleId = quarRuleRes.body.data.ruleId;

      // Student posts matching keyword rule -> soft-flagged (post remains 200 visible, appears in reports)
      const flaggedPost = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          postType: 'GENERAL',
          content: 'Check out zz-leaked-exam study tips here',
        });
      expect(flaggedPost.status).toBe(201);
      const flaggedPostId = flaggedPost.body.data.postId;

      const visiblePostCheck = await request(app)
        .get(`/api/v1/posts/${flaggedPostId}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(visiblePostCheck.status).toBe(200);

      const adminQueue = await request(app)
        .get('/api/v1/admin/reports?status=PENDING&grouped=true&sort=urgent')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(adminQueue.status).toBe(200);
      expect(
        adminQueue.body.data.some(
          (r: { postId: string; reason: string }) =>
            r.postId === flaggedPostId && r.reason === 'WATCHLIST_MATCH'
        )
      ).toBe(true);

      // Student sends chat message matching QUARANTINE domain rule -> hidden from students, queued for admin
      const quarChat = await request(app)
        .post(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ content: 'Visit zz-essay-mill.example for papers' });
      expect(quarChat.status).toBe(201);
      const quarMsgId = quarChat.body.data.messageId;

      const roomMsgs = await request(app)
        .get(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages?limit=50`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(roomMsgs.status).toBe(200);
      expect(
        roomMsgs.body.data.messages.find(
          (m: { messageId: string }) => m.messageId === quarMsgId
        )
      ).toBeUndefined();

      const chatQueue = await request(app)
        .get('/api/v1/admin/chat-reports?status=PENDING&grouped=true')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(chatQueue.status).toBe(200);
      const matchedChatRep = chatQueue.body.data.find(
        (r: { messageId: string }) => r.messageId === quarMsgId
      );
      expect(matchedChatRep).toBeTruthy();
      expect(matchedChatRep.isQuarantined).toBe(true);

      // Toggle & check hitCount + cleanup rules
      const wlList = await request(app)
        .get('/api/v1/admin/watchlist')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(wlList.status).toBe(200);
      const savedFlagRule = wlList.body.data.find(
        (w: { ruleId: string }) => w.ruleId === flagRuleId
      );
      expect(savedFlagRule.hitCount).toBeGreaterThanOrEqual(1);

      const pauseRes = await request(app)
        .patch(`/api/v1/admin/watchlist/${flagRuleId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ isActive: false });
      expect(pauseRes.status).toBe(200);
      expect(pauseRes.body.data.isActive).toBe(false);

      await request(app)
        .delete(`/api/v1/admin/watchlist/${flagRuleId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      await request(app)
        .delete(`/api/v1/admin/watchlist/${quarRuleId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
    });

    it('Supports Student Affairs escalation, internal notes, queue sorting, and bulk moderation actions', async () => {
      const pendingRepRes = await request(app)
        .get('/api/v1/admin/reports?status=PENDING&grouped=true')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(pendingRepRes.status).toBe(200);
      const firstReport = pendingRepRes.body.data[0];
      expect(firstReport).toBeTruthy();

      const escRes = await request(app)
        .patch(`/api/v1/admin/reports/${firstReport.reportId}/escalate`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          isEscalated: true,
          internalNotes: 'Refer to Student Affairs committee for review.',
        });
      expect(escRes.status).toBe(200);
      expect(escRes.body.data.isEscalated).toBe(true);

      const escalatedList = await request(app)
        .get('/api/v1/admin/reports?status=ESCALATED&grouped=true&sort=oldest')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(escalatedList.status).toBe(200);
      const foundEsc = escalatedList.body.data.find(
        (r: { reportId: string }) => r.reportId === firstReport.reportId
      );
      expect(foundEsc).toBeTruthy();
      expect(foundEsc.internalNotes).toContain('Student Affairs committee');

      // Bulk dismiss pending content report(s)
      const bulkRepRes = await request(app)
        .post('/api/v1/admin/reports/bulk-action')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          reportIds: [firstReport.reportId],
          actionType: 'DISMISS',
          reason: 'Bulk cleared after verification',
        });
      expect(bulkRepRes.status).toBe(200);
      expect(bulkRepRes.body.data.processedCount).toBeGreaterThanOrEqual(1);

      // Escalate & bulk delete pending chat report(s)
      const pendingChatRes = await request(app)
        .get('/api/v1/admin/chat-reports?status=PENDING&grouped=true')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      if (pendingChatRes.body.data.length > 0) {
        const chatRep = pendingChatRes.body.data[0];
        const chatEscRes = await request(app)
          .patch(`/api/v1/admin/chat-reports/${chatRep.reportId}/escalate`)
          .set('Authorization', `Bearer ${adminAccessToken}`)
          .send({ isEscalated: true, internalNotes: 'Essay spam escalated' });
        expect(chatEscRes.status).toBe(200);
        expect(chatEscRes.body.data.isEscalated).toBe(true);

        const bulkChatRes = await request(app)
          .post('/api/v1/admin/chat-reports/bulk-action')
          .set('Authorization', `Bearer ${adminAccessToken}`)
          .send({
            reportIds: [chatRep.reportId],
            actionType: 'DELETE_MESSAGE',
            reason: 'Bulk removed confirmed spam link',
          });
        expect(bulkChatRes.status).toBe(200);
        expect(bulkChatRes.body.data.processedCount).toBe(1);
      }
    });

    it('Returns complete Student Moderation Dossier and enforces direct sanction rules', async () => {
      const dossierRes = await request(app)
        .get(`/api/v1/admin/users/${registeredUserId}/dossier`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(dossierRes.status).toBe(200);
      const d = dossierRes.body.data;
      expect(d.user.userId).toBe(registeredUserId);
      expect(typeof d.stats.postsCount).toBe('number');
      expect(typeof d.stats.reportsAgainstCount).toBe('number');
      expect(typeof d.stats.reportsSubmittedCount).toBe('number');
      expect(Array.isArray(d.sanctions)).toBe(true);
      expect(Array.isArray(d.appeals)).toBe(true);

      const warnBefore = Number(d.user.warningsCount || 0);
      const warnRes = await request(app)
        .post(`/api/v1/admin/users/${registeredUserId}/sanction`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          actionType: 'WARNING',
          reason: 'Direct dossier warning test',
        });
      expect(warnRes.status).toBe(200);

      const dossierAfter = await request(app)
        .get(`/api/v1/admin/users/${registeredUserId}/dossier`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(dossierAfter.status).toBe(200);
      expect(dossierAfter.body.data.user.warningsCount).toBe(warnBefore + 1);

      // Admin cannot sanction another Admin account
      const adminSelfRes = await request(app)
        .post(`/api/v1/admin/users/${SEED_IDS.userAdmin}/sanction`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          actionType: 'WARNING',
          reason: 'Should fail on admin account',
        });
      expect(adminSelfRes.status).toBe(403);
    });
  });
});
