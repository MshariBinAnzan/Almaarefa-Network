import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { SEED_IDS } from '../src/database/seed.js';
import {
  createIntegrationTestEnv,
  loginSeededAccounts,
} from './helpers/integration-setup.js';

describe('Chat, Bookmarks, Club RBAC & File Permissions Integration Suite', () => {
  let cleanupEnv: (() => Promise<void>) | null = null;
  let studentAccessToken = '';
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
  });

  afterAll(async () => {
    await cleanupEnv?.();
  });

  describe('12. Report-Before-Delete, Post Ownership, Bookmarks, Chat & Flexible Events', () => {
    it('Blocks Admin from deleting another user post without a report, and allows deletion after reporting', async () => {
      const createRes = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          postType: 'GENERAL',
          content: 'Post to test admin report-before-delete enforcement.',
        });
      expect(createRes.status).toBe(201);
      const targetPostId = createRes.body.data.postId;

      // Direct DELETE by admin without a report is rejected
      const directDel = await request(app)
        .delete(`/api/v1/posts/${targetPostId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(directDel.status).toBe(403);
      expect(directDel.body.error.code).toBe('REPORT_REQUIRED');

      // Direct moderation DELETE_POST without a report is also rejected
      const directMod = await request(app)
        .post('/api/v1/admin/moderation/action')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          postId: targetPostId,
          actionType: 'DELETE_POST',
          reason: 'Attempting delete without report',
        });
      expect(directMod.status).toBe(403);
      expect(directMod.body.error.code).toBe('REPORT_REQUIRED');

      // Admin submits report first
      const reportRes = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          postId: targetPostId,
          reason: 'POLICY_VIOLATION',
          description: 'Off-topic solicitation posted in general feed.',
        });
      expect(reportRes.status).toBe(201);
      expect(reportRes.body.data.reportId).toBeTruthy();
      expect(reportRes.body.data.createdAt).toBeTruthy();

      // Now moderation delete succeeds
      const modDeleteRes = await request(app)
        .post('/api/v1/admin/moderation/action')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          reportId: reportRes.body.data.reportId,
          postId: targetPostId,
          actionType: 'DELETE_POST',
          reason: 'POLICY_VIOLATION: Off-topic solicitation.',
        });
      expect(modDeleteRes.status).toBe(200);

      const getAfter = await request(app)
        .get(`/api/v1/posts/${targetPostId}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(getAfter.status).toBe(404);
    });

    it('Allows a student to delete their own post and blocks deleting another student post', async () => {
      const ownPostRes = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          postType: 'GENERAL',
          content: 'Student own post that will be deleted by author.',
        });
      expect(ownPostRes.status).toBe(201);
      const ownPostId = ownPostRes.body.data.postId;

      // Another student cannot delete it
      const otherDel = await request(app)
        .delete(`/api/v1/posts/${ownPostId}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(otherDel.status).toBe(403);

      // Author can delete their own post directly
      const selfDel = await request(app)
        .delete(`/api/v1/posts/${ownPostId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(selfDel.status).toBe(200);
      expect(selfDel.body.data.deleted).toBe(true);

      const checkGone = await request(app)
        .get(`/api/v1/posts/${ownPostId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(checkGone.status).toBe(404);
    });

    it('Supports bookmarking, newest-first listing, deduplication, unbookmarking, and deleted-post cleanup', async () => {
      const p1Res = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ postType: 'GENERAL', content: 'Bookmarkable post #1' });
      const p2Res = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ postType: 'GENERAL', content: 'Bookmarkable post #2' });
      const p1Id = p1Res.body.data.postId;
      const p2Id = p2Res.body.data.postId;

      // Bookmark p1 then p2
      const b1 = await request(app)
        .post(`/api/v1/bookmarks/${p1Id}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(b1.status).toBe(201);
      expect(b1.body.data.isBookmarked).toBe(true);

      // Duplicate bookmark is idempotent (no duplicate rows)
      const b1Dup = await request(app)
        .post(`/api/v1/bookmarks/${p1Id}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(b1Dup.status).toBe(200);

      await new Promise((r) => setTimeout(r, 15));

      const b2 = await request(app)
        .post(`/api/v1/bookmarks/${p2Id}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(b2.status).toBe(201);

      // List bookmarks newest first: p2 should appear before p1
      const listRes = await request(app)
        .get('/api/v1/bookmarks')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(listRes.status).toBe(200);
      const ids = listRes.body.data.map((p: any) => p.postId);
      expect(ids).toEqual([p2Id, p1Id]);

      // Post detail reflects hasBookmarked = true
      const detailRes = await request(app)
        .get(`/api/v1/posts/${p1Id}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(detailRes.body.data.isBookmarked).toBe(true);
      expect(detailRes.body.data.stats.hasBookmarked).toBe(true);

      // Deleting a bookmarked post removes it from bookmarks
      const delP2 = await request(app)
        .delete(`/api/v1/posts/${p2Id}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(delP2.status).toBe(200);

      const listAfterDel = await request(app)
        .get('/api/v1/bookmarks')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(listAfterDel.body.data.map((p: any) => p.postId)).toEqual([p1Id]);

      // Unbookmark p1
      const unb1 = await request(app)
        .delete(`/api/v1/bookmarks/${p1Id}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(unb1.status).toBe(200);
      expect(unb1.body.data.isBookmarked).toBe(false);

      const listEmpty = await request(app)
        .get('/api/v1/bookmarks')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(listEmpty.body.data).toEqual([]);
    });

    it('Enforces membership on Course Chat & Club Chat and persists messages', async () => {
      // Student is NOT enrolled in CS401 -> 403 NOT_ENROLLED
      const blockedCourse = await request(app)
        .get(`/api/v1/chats/course/${SEED_IDS.classGroupCs401}/messages`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(blockedCourse.status).toBe(403);
      expect(blockedCourse.body.error.code).toBe('NOT_ENROLLED');

      // Student IS enrolled in CS312 -> can send & load messages
      const sendCourse = await request(app)
        .post(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ content: 'Hello CS312! Ready for the SQL lab?' });
      expect(sendCourse.status).toBe(201);
      expect(sendCourse.body.data.content).toBe(
        'Hello CS312! Ready for the SQL lab?'
      );

      const loadCourse = await request(app)
        .get(`/api/v1/chats/course/${SEED_IDS.classGroupCs312}/messages`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(loadCourse.status).toBe(200);
      expect(loadCourse.body.data.room.roomId).toBe(SEED_IDS.classGroupCs312);
      expect(loadCourse.body.data.messages).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            content: 'Hello CS312! Ready for the SQL lab?',
          }),
        ])
      );

      // Sarah is NOT a member of Cybersecurity Club -> 403 NOT_CLUB_MEMBER
      const blockedClub = await request(app)
        .get(`/api/v1/chats/club/${SEED_IDS.clubCyber}/messages`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(blockedClub.status).toBe(403);
      expect(blockedClub.body.error.code).toBe('NOT_CLUB_MEMBER');

      // Sarah IS an active member of AI & Robotics Club -> can send & load messages
      const sendClub = await request(app)
        .post(`/api/v1/chats/club/${SEED_IDS.clubAi}/messages`)
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ content: 'Excited for this week AI workshop!' });
      expect(sendClub.status).toBe(201);

      const loadClub = await request(app)
        .get(`/api/v1/chats/club/${SEED_IDS.clubAi}/messages`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);
      expect(loadClub.status).toBe(200);
      expect(loadClub.body.data.messages).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            content: 'Excited for this week AI workshop!',
          }),
        ])
      );
    });

    it('Creates general and course-linked calendar events with validation and persists them', async () => {
      // Invalid: endTime before startTime -> 422
      const badTime = await request(app)
        .post('/api/v1/events')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          title: 'Invalid Time Event',
          startTime: '2026-12-10T14:00:00.000Z',
          endTime: '2026-12-10T13:00:00.000Z',
        });
      expect(badTime.status).toBe(422);

      // Invalid: missing title -> 422
      const badTitle = await request(app)
        .post('/api/v1/events')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          title: '',
          startTime: '2026-12-10T14:00:00.000Z',
          endTime: '2026-12-10T15:00:00.000Z',
        });
      expect(badTitle.status).toBe(422);

      // General campus event (no clubId required) — created PENDING for student
      const generalEv = await request(app)
        .post('/api/v1/events')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          title: 'Finals Study Group',
          description: 'Open campus study session in the library.',
          location: 'Central Library Floor 2',
          startTime: '2026-12-15T10:00:00.000Z',
          endTime: '2026-12-15T12:00:00.000Z',
        });
      expect(generalEv.status).toBe(201);
      expect(generalEv.body.data.clubId).toBeNull();
      expect(generalEv.body.data.title).toBe('Finals Study Group');
      expect(generalEv.body.data.status).toBe('PENDING');

      // Course-linked event — created PENDING for student
      const courseEv = await request(app)
        .post('/api/v1/events')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          title: 'CS312 Lab Review',
          classGroupId: SEED_IDS.classGroupCs312,
          location: 'Lab 204',
          startTime: '2026-12-16T09:00:00.000Z',
          endTime: '2026-12-16T10:30:00.000Z',
        });
      expect(courseEv.status).toBe(201);
      expect(courseEv.body.data.classGroupId).toBe(SEED_IDS.classGroupCs312);
      expect(courseEv.body.data.status).toBe('PENDING');

      // Pending events are NOT visible in public GET /api/v1/events
      const beforeApproveEvs = await request(app)
        .get('/api/v1/events')
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(beforeApproveEvs.status).toBe(200);
      expect(
        beforeApproveEvs.body.data.some(
          (e: { eventId: string }) => e.eventId === generalEv.body.data.eventId
        )
      ).toBe(false);

      // Creator sees both PENDING submissions in GET /api/v1/events/mine
      const myEvs = await request(app)
        .get('/api/v1/events/mine')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(myEvs.status).toBe(200);
      expect(myEvs.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            eventId: generalEv.body.data.eventId,
            status: 'PENDING',
          }),
          expect.objectContaining({
            eventId: courseEv.body.data.eventId,
            status: 'PENDING',
          }),
        ])
      );

      // Non-admin gets 403 on admin event listing & approval routes
      const nonAdminList = await request(app)
        .get('/api/v1/admin/events')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(nonAdminList.status).toBe(403);

      const nonAdminReview = await request(app)
        .patch(`/api/v1/admin/events/${generalEv.body.data.eventId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ status: 'APPROVED' });
      expect(nonAdminReview.status).toBe(403);

      // Admin sees pending events and approves both
      const adminList = await request(app)
        .get('/api/v1/admin/events?status=PENDING')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(adminList.status).toBe(200);
      expect(adminList.body.data.length).toBeGreaterThanOrEqual(2);

      const app1 = await request(app)
        .patch(`/api/v1/admin/events/${generalEv.body.data.eventId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ status: 'APPROVED' });
      expect(app1.status).toBe(200);
      expect(app1.body.data.status).toBe('APPROVED');

      const app2 = await request(app)
        .patch(`/api/v1/admin/events/${courseEv.body.data.eventId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ status: 'APPROVED' });
      expect(app2.status).toBe(200);
      expect(app2.body.data.status).toBe('APPROVED');

      // Both now appear in public GET /api/v1/events
      const allEvs = await request(app)
        .get('/api/v1/events')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(allEvs.status).toBe(200);
      expect(allEvs.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            title: 'Finals Study Group',
            status: 'APPROVED',
          }),
          expect.objectContaining({
            title: 'CS312 Lab Review',
            classGroupId: SEED_IDS.classGroupCs312,
            status: 'APPROVED',
          }),
        ])
      );
    });

    it('Publishes admin-created events immediately and hides rejected student events with reviewNote', async () => {
      const adminEv = await request(app)
        .post('/api/v1/events')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          title: 'Official Orientation Day',
          description: 'University-wide orientation hosted by administration.',
          location: 'Main Auditorium',
          startTime: '2026-12-20T09:00:00.000Z',
          endTime: '2026-12-20T12:00:00.000Z',
        });
      expect(adminEv.status).toBe(201);
      expect(adminEv.body.data.status).toBe('APPROVED');

      const rejEv = await request(app)
        .post('/api/v1/events')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          title: 'Unapproved Off-Campus Gathering',
          location: 'Outside Campus',
          startTime: '2026-12-22T14:00:00.000Z',
          endTime: '2026-12-22T16:00:00.000Z',
        });
      expect(rejEv.status).toBe(201);
      expect(rejEv.body.data.status).toBe('PENDING');

      const statsBefore = await request(app)
        .get('/api/v1/admin/stats')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(statsBefore.status).toBe(200);
      expect(statsBefore.body.data.pendingEventRequests).toBeGreaterThanOrEqual(1);

      const rejRes = await request(app)
        .patch(`/api/v1/admin/events/${rejEv.body.data.eventId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          status: 'REJECTED',
          reviewNote: 'Events must be hosted inside campus venues.',
        });
      expect(rejRes.status).toBe(200);
      expect(rejRes.body.data.status).toBe('REJECTED');

      const publicEvs = await request(app)
        .get('/api/v1/events')
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(publicEvs.status).toBe(200);
      expect(
        publicEvs.body.data.some(
          (e: { eventId: string }) => e.eventId === adminEv.body.data.eventId
        )
      ).toBe(true);
      expect(
        publicEvs.body.data.some(
          (e: { eventId: string }) => e.eventId === rejEv.body.data.eventId
        )
      ).toBe(false);

      const mineRes = await request(app)
        .get('/api/v1/events/mine')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(mineRes.status).toBe(200);
      expect(mineRes.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            eventId: rejEv.body.data.eventId,
            status: 'REJECTED',
            reviewNote: 'Events must be hosted inside campus venues.',
          }),
        ])
      );
    });
  });

  // ==========================================================================
  // 13. COURSE GROUP FILES SHORTCUT & PROFILE POSTS FEED
  // ==========================================================================

  // =========================================================================
  // 14. Club Admin Posting RBAC, Club Files Shortcut & Major Shortcut Avatars
  // =========================================================================
  describe('14. Club Admin Posting RBAC, Club Files Shortcut & Major Shortcut Avatars', () => {
    let clubPdfPostId: string;
    let uploadedPdfUrl: string;

    it('blocks regular club member from creating a club post (403)', async () => {
      const res = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          postType: 'CLUB_EVENT',
          clubId: SEED_IDS.clubAi,
          content: 'Unauthorized member post attempt inside AI club.',
        });

      expect(res.status).toBe(403);
    });

    it('allows club leader to upload a PDF and publish a club post, visible to members and Club Files', async () => {
      const presignRes = await request(app)
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({
          fileName: 'ai-club-workshop-slides.pdf',
          fileType: 'application/pdf',
          sizeBytes: 1024,
          category: 'attachment',
        });

      expect(presignRes.status).toBe(201);
      const { uploadUrl, fileUrl } = presignRes.body.data;
      expect(uploadUrl).toBeTruthy();
      expect(fileUrl).toBeTruthy();
      uploadedPdfUrl = fileUrl;

      const parsedUploadUrl = new URL(uploadUrl);
      const uploadRes = await request(app)
        .put(`${parsedUploadUrl.pathname}${parsedUploadUrl.search}`)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.from('%PDF-1.4\n%Almaarefa Club Test PDF\n%%EOF'));

      expect(uploadRes.status).toBe(200);

      const postRes = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({
          postType: 'CLUB_EVENT',
          clubId: SEED_IDS.clubAi,
          content: 'AI Club Workshop materials attached as PDF.',
          attachments: [
            {
              type: 'DOCUMENT',
              url: uploadedPdfUrl,
              name: 'ai-club-workshop-slides.pdf',
              mimeType: 'application/pdf',
              sizeBytes: 1024,
            },
          ],
        });

      expect(postRes.status).toBe(201);
      clubPdfPostId = postRes.body.data.postId;
      expect(postRes.body.data.author.departmentCode).toBe('CS');
      expect(postRes.body.data.attachments).toHaveLength(1);
      expect(postRes.body.data.attachments[0].name).toBe(
        'ai-club-workshop-slides.pdf'
      );

      // Regular club member can view the club feed, like, and comment
      const feedRes = await request(app)
        .get(`/api/v1/posts?clubId=${SEED_IDS.clubAi}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(feedRes.status).toBe(200);
      const foundPost = feedRes.body.data.find(
        (p: { postId: string }) => p.postId === clubPdfPostId
      );
      expect(foundPost).toBeDefined();
      expect(foundPost.author.departmentCode).toBe('CS');

      const likeRes = await request(app)
        .post(`/api/v1/posts/${clubPdfPostId}/reactions`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ reactionType: 'LIKE' });
      expect(likeRes.status).toBe(200);

      const commentRes = await request(app)
        .post(`/api/v1/posts/${clubPdfPostId}/comments`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ content: 'Thanks for sharing the workshop PDF!' });
      expect(commentRes.status).toBe(201);
      expect(commentRes.body.data.author.departmentCode).toBe('CS');

      // Club detail reports canManage and filesCount
      const studentClubRes = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubAi}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(studentClubRes.status).toBe(200);
      expect(studentClubRes.body.data.canManage).toBe(false);
      expect(studentClubRes.body.data.filesCount).toBeGreaterThanOrEqual(1);

      const leaderClubRes = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubAi}`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);
      expect(leaderClubRes.status).toBe(200);
      expect(leaderClubRes.body.data.canManage).toBe(true);

      // Club Files shortcut filters and returns the uploaded PDF
      const filesRes = await request(app)
        .get(
          `/api/v1/clubs/${SEED_IDS.clubAi}/files?type=pdf&search=workshop`
        )
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(filesRes.status).toBe(200);
      const foundFile = filesRes.body.data.find(
        (f: { fileName: string }) => f.fileName === 'ai-club-workshop-slides.pdf'
      );
      expect(foundFile).toBeDefined();
      expect(foundFile.fileUrl).toBe(uploadedPdfUrl);
      expect(foundFile.uploader.departmentCode).toBe('CS');
    });

    it('enforces club post edit/delete RBAC (403 for regular member, 200 for leader and platform admin)', async () => {
      const forbiddenPatch = await request(app)
        .patch(`/api/v1/posts/${clubPdfPostId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ content: 'Member should not be able to edit club post.' });
      expect(forbiddenPatch.status).toBe(403);

      const forbiddenDelete = await request(app)
        .delete(`/api/v1/posts/${clubPdfPostId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(forbiddenDelete.status).toBe(403);

      const leaderPatch = await request(app)
        .patch(`/api/v1/posts/${clubPdfPostId}`)
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({ content: 'Updated AI Club Workshop materials attached as PDF.' });
      expect(leaderPatch.status).toBe(200);
      expect(leaderPatch.body.data.content).toContain('Updated AI Club');

      // Create & delete a temporary club post as club leader
      const tempLeaderPost = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({
          postType: 'CLUB_EVENT',
          clubId: SEED_IDS.clubAi,
          content: 'Temporary club post for leader delete check.',
        });
      expect(tempLeaderPost.status).toBe(201);

      const leaderDelete = await request(app)
        .delete(`/api/v1/posts/${tempLeaderPost.body.data.postId}`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);
      expect(leaderDelete.status).toBe(200);
      expect(leaderDelete.body.data).toEqual({
        postId: tempLeaderPost.body.data.postId,
        deleted: true,
      });

      // Platform ADMIN can also create and delete club posts directly
      const adminPost = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          postType: 'CLUB_EVENT',
          clubId: SEED_IDS.clubAi,
          content: 'Platform admin announcement in AI club.',
        });
      expect(adminPost.status).toBe(201);

      const adminDelete = await request(app)
        .delete(`/api/v1/posts/${adminPost.body.data.postId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(adminDelete.status).toBe(200);
      expect(adminDelete.body.data.deleted).toBe(true);
    });

    it('clears default avatar placeholders, exposes departmentCode everywhere, and supports profile picture override/removal', async () => {
      // Seeded users default to avatarUrl = null and departmentCode = 'CS'
      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.profile.avatarUrl).toBeNull();
      expect(meRes.body.data.profile.departmentCode).toBe('CS');

      const publicProfileRes = await request(app)
        .get(`/api/v1/profiles/${SEED_IDS.userSarah}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(publicProfileRes.status).toBe(200);
      expect(publicProfileRes.body.data.avatarUrl).toBeNull();
      expect(publicProfileRes.body.data.departmentCode).toBe('CS');

      const searchRes = await request(app)
        .get('/api/v1/profiles/search?q=Sarah')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(searchRes.status).toBe(200);
      const sarahResult = searchRes.body.data.find(
        (u: { userId: string }) => u.userId === SEED_IDS.userSarah
      );
      expect(sarahResult).toBeDefined();
      expect(sarahResult.avatarUrl).toBeNull();
      expect(sarahResult.departmentCode).toBe('CS');

      const commentsRes = await request(app)
        .get(`/api/v1/posts/${clubPdfPostId}/comments`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(commentsRes.status).toBe(200);
      expect(commentsRes.body.data[0].author.departmentCode).toBe('CS');

      const clubMembersRes = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubAi}/members`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(clubMembersRes.status).toBe(200);
      expect(clubMembersRes.body.data[0].departmentCode).toBe('CS');

      const groupMembersRes = await request(app)
        .get(`/api/v1/class-groups/${SEED_IDS.classGroupCs312}/members`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(groupMembersRes.status).toBe(200);
      expect(groupMembersRes.body.data[0].departmentCode).toBe('CS');

      // Custom avatar upload overrides null, and setting null restores major badge fallback
      const customAvatarUrl = 'https://storage.example.edu/custom/sarah-avatar.png';
      const setAvatarRes = await request(app)
        .patch('/api/v1/profiles/me')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ avatarUrl: customAvatarUrl });
      expect(setAvatarRes.status).toBe(200);
      expect(setAvatarRes.body.data.avatarUrl).toBe(customAvatarUrl);
      expect(setAvatarRes.body.data.departmentCode).toBe('CS');

      const clearAvatarRes = await request(app)
        .patch('/api/v1/profiles/me')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ avatarUrl: null });
      expect(clearAvatarRes.status).toBe(200);
      expect(clearAvatarRes.body.data.avatarUrl).toBeNull();
      expect(clearAvatarRes.body.data.departmentCode).toBe('CS');
    });
  });

  // =========================================================================
  // 15. Club File Visibility Permissions (Private Chat vs Public Posts) & Profile Joined Clubs
  // =========================================================================

  describe('15. Club File Visibility Permissions & Profile Bio Joined Clubs', () => {
    let publicFileId: string;
    let privateFileId: string;
    let privateUploadId: string;

    it('isolates private club chat files from non-members (hidden in UI list + 403 on download/endpoints) while allowing public post attachments', async () => {
      // 1. Club leader uploads & attaches a PUBLIC PDF to a club post in Cybersecurity Club
      const pubPresign = await request(app)
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({
          fileName: 'cyber-public-agenda.pdf',
          fileType: 'application/pdf',
          sizeBytes: 1024,
          category: 'attachment',
        });
      expect(pubPresign.status).toBe(201);
      const parsedPubUpload = new URL(pubPresign.body.data.uploadUrl);
      const pubPut = await request(app)
        .put(`${parsedPubUpload.pathname}${parsedPubUpload.search}`)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.from('%PDF-1.4\n%Public Club Post PDF\n%%EOF'));
      expect(pubPut.status).toBe(200);

      const pubPostRes = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({
          postType: 'CLUB_EVENT',
          clubId: SEED_IDS.clubCyber,
          content: 'Public Cybersecurity Club Agenda PDF attached.',
          attachments: [
            {
              type: 'DOCUMENT',
              url: pubPresign.body.data.publicUrl,
              name: 'cyber-public-agenda.pdf',
              mimeType: 'application/pdf',
              sizeBytes: 1024,
            },
          ],
        });
      expect(pubPostRes.status).toBe(201);

      // 2. Club leader uploads a PRIVATE PDF inside Cybersecurity Club Chat
      const privPresign = await request(app)
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({
          fileName: 'cyber-private-notes.pdf',
          fileType: 'application/pdf',
          sizeBytes: 1024,
          category: 'club_chat',
          clubId: SEED_IDS.clubCyber,
        });
      expect(privPresign.status).toBe(201);
      privateUploadId = privPresign.body.data.uploadId;
      expect(privPresign.body.data.visibility).toBe('CLUB_PRIVATE');
      expect(privPresign.body.data.publicUrl).toContain(
        `/api/v1/uploads/private/${privateUploadId}`
      );

      const parsedPrivUpload = new URL(privPresign.body.data.uploadUrl);
      const privPut = await request(app)
        .put(`${parsedPrivUpload.pathname}${parsedPrivUpload.search}`)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.from('%PDF-1.4\n%Private Club Chat PDF\n%%EOF'));
      expect(privPut.status).toBe(200);

      const chatMsgRes = await request(app)
        .post(`/api/v1/chats/club/${SEED_IDS.clubCyber}/messages`)
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({
          content: 'Sharing internal CTF prep notes for members only.',
          attachments: [
            {
              type: 'DOCUMENT',
              url: privPut.body.data.publicUrl,
              name: 'cyber-private-notes.pdf',
              mimeType: 'application/pdf',
              sizeBytes: 1024,
              uploadId: privateUploadId,
            },
          ],
        });
      expect(chatMsgRes.status).toBe(201);
      expect(chatMsgRes.body.data.attachments).toHaveLength(1);
      privateFileId = chatMsgRes.body.data.attachments[0].fileId;
      expect(privateFileId).toBeTruthy();

      // 3. Club member (leader) sees BOTH files in /files and /chats/club/:id/files
      const leaderFilesRes = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubCyber}/files`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);
      expect(leaderFilesRes.status).toBe(200);
      const pubEntry = leaderFilesRes.body.data.find(
        (f: { fileName: string }) => f.fileName === 'cyber-public-agenda.pdf'
      );
      const privEntry = leaderFilesRes.body.data.find(
        (f: { fileName: string }) => f.fileName === 'cyber-private-notes.pdf'
      );
      expect(pubEntry).toBeDefined();
      expect(pubEntry.source).toBe('POST');
      expect(pubEntry.visibility).toBe('PUBLIC');
      publicFileId = pubEntry.fileId;

      expect(privEntry).toBeDefined();
      expect(privEntry.source).toBe('CHAT');
      expect(privEntry.visibility).toBe('CLUB_PRIVATE');

      const leaderChatFiles = await request(app)
        .get(`/api/v1/chats/club/${SEED_IDS.clubCyber}/files`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);
      expect(leaderChatFiles.status).toBe(200);
      expect(leaderChatFiles.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            fileId: privateFileId,
            fileName: 'cyber-private-notes.pdf',
            visibility: 'CLUB_PRIVATE',
          }),
        ])
      );

      // Member downloads private chat file via both club download endpoint and private upload endpoint
      const leaderDownloadClubFile = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubCyber}/files/${privateFileId}/download`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);
      expect(leaderDownloadClubFile.status).toBe(200);
      expect(leaderDownloadClubFile.headers['content-type']).toContain('application/pdf');

      const leaderDownloadPrivateUpload = await request(app)
        .get(`/api/v1/uploads/private/${privateUploadId}`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);
      expect(leaderDownloadPrivateUpload.status).toBe(200);
      expect(leaderDownloadPrivateUpload.headers['content-type']).toContain('application/pdf');

      // Platform ADMIN can also access private club chat files
      const adminDownloadPrivate = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubCyber}/files/${privateFileId}/download`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(adminDownloadPrivate.status).toBe(200);

      // 4. Non-member (Sarah is NOT a member of Cybersecurity Club)
      const sarahClubDetail = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubCyber}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(sarahClubDetail.status).toBe(200);
      expect(sarahClubDetail.body.data.isMember).toBe(false);
      // filesCount for non-member excludes private chat file
      expect(sarahClubDetail.body.data.filesCount).toBe(1);

      const sarahClubFiles = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubCyber}/files`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(sarahClubFiles.status).toBe(200);
      expect(
        sarahClubFiles.body.data.some(
          (f: { fileName: string }) => f.fileName === 'cyber-public-agenda.pdf'
        )
      ).toBe(true);
      expect(
        sarahClubFiles.body.data.some(
          (f: { fileName: string }) => f.fileName === 'cyber-private-notes.pdf'
        )
      ).toBe(false);

      // Non-member CAN download the public post file
      const sarahPublicDownload = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubCyber}/files/${publicFileId}/download`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(sarahPublicDownload.status).toBe(200);
      expect(sarahPublicDownload.headers['content-type']).toContain('application/pdf');

      // Non-member gets 403 Forbidden on every private chat file access vector
      const nonMemberSourceChat = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubCyber}/files?source=chat`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(nonMemberSourceChat.status).toBe(403);

      const nonMemberChatFiles = await request(app)
        .get(`/api/v1/chats/club/${SEED_IDS.clubCyber}/files`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(nonMemberChatFiles.status).toBe(403);

      const nonMemberDownloadFile = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubCyber}/files/${privateFileId}/download`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(nonMemberDownloadFile.status).toBe(403);

      const nonMemberDownloadUpload = await request(app)
        .get(`/api/v1/uploads/private/${privateUploadId}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);
      expect(nonMemberDownloadUpload.status).toBe(403);

      const nonMemberPresignChat = await request(app)
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          fileName: 'unauth.pdf',
          fileType: 'application/pdf',
          category: 'club_chat',
          clubId: SEED_IDS.clubCyber,
        });
      expect(nonMemberPresignChat.status).toBe(403);

      const staticPrivateAttempt = await request(app).get(
        `/uploads/_private/club_chat/${SEED_IDS.clubCyber}/anything.pdf`
      );
      expect(staticPrivateAttempt.status).toBe(403);
    });

    it('returns active joined clubs inside GET /api/v1/profiles/:userId for clickable bio chips', async () => {
      const sarahProfileRes = await request(app)
        .get(`/api/v1/profiles/${SEED_IDS.userSarah}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(sarahProfileRes.status).toBe(200);
      expect(Array.isArray(sarahProfileRes.body.data.clubs)).toBe(true);
      expect(sarahProfileRes.body.data.clubs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: SEED_IDS.clubAi,
            clubId: SEED_IDS.clubAi,
            name: 'AI & Robotics Club',
          }),
        ])
      );
      expect(
        sarahProfileRes.body.data.clubs.some(
          (c: { id: string }) => c.id === SEED_IDS.clubCyber
        )
      ).toBe(false);

      const leaderProfileRes = await request(app)
        .get(`/api/v1/profiles/${SEED_IDS.userLeader}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(leaderProfileRes.status).toBe(200);
      const leaderClubIds = leaderProfileRes.body.data.clubs.map(
        (c: { id: string }) => c.id
      );
      expect(leaderClubIds).toEqual(
        expect.arrayContaining([SEED_IDS.clubAi, SEED_IDS.clubCyber])
      );
    });
  });

});
