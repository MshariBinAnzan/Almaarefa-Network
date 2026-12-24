import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { app } from '../src/app.js';
import { db } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { seedDatabase, SEED_IDS } from '../src/database/seed.js';

describe('Security Hardening & Regression Fixes Integration Suite', () => {
  let tempUploadDir = '';
  let originalUploadDir = '';
  let adminToken = '';
  let leaderToken = '';
  let sarahToken = '';
  let sarahId = '';
  let studentToken = '';
  let studentId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    originalUploadDir = env.uploadStorageDir;
    tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'almaarefa-security-uploads-'));
    env.uploadStorageDir = tempUploadDir;
    await db.resetForTests();
    await seedDatabase();

    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      universityEmail: 'admin@student.um.edu.sa',
      password: 'AdminPassword123!',
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;

    const leaderLogin = await request(app).post('/api/v1/auth/login').send({
      universityEmail: 'leader@student.um.edu.sa',
      password: 'LeaderPassword123!',
    });
    expect(leaderLogin.status).toBe(200);
    leaderToken = leaderLogin.body.data.accessToken;

    const sarahLogin = await request(app).post('/api/v1/auth/login').send({
      universityEmail: 'sarah@student.um.edu.sa',
      password: 'StrongPassword123!',
    });
    expect(sarahLogin.status).toBe(200);
    sarahToken = sarahLogin.body.data.accessToken;
    sarahId = sarahLogin.body.data.user.userId;

    const studentLogin = await request(app).post('/api/v1/auth/login').send({
      universityEmail: 'student@student.um.edu.sa',
      password: 'StrongPassword123!',
    });
    expect(studentLogin.status).toBe(200);
    studentToken = studentLogin.body.data.accessToken;
    studentId = studentLogin.body.data.user.userId;
  });

  afterAll(async () => {
    await db.close();
    env.uploadStorageDir = originalUploadDir;
    if (tempUploadDir && fs.existsSync(tempUploadDir)) {
      fs.rmSync(tempUploadDir, { recursive: true, force: true });
    }
  });

  it('1. Rejects javascript: and data: URLs across posts, chat, profiles, clubs, and club proposals', async () => {
    const postRes = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        postType: 'GENERAL',
        content: 'Post with unsafe link',
        attachments: [
          { type: 'DOCUMENT', url: 'javascript:alert(1)', name: 'bad.pdf' },
        ],
      });
    expect(postRes.status).toBe(422);

    const chatRes = await request(app)
      .post(`/api/v1/chats/club/${SEED_IDS.clubAi}/messages`)
      .set('Authorization', `Bearer ${leaderToken}`)
      .send({
        content: 'Bad chat link',
        attachments: [
          {
            type: 'DOCUMENT',
            url: 'data:text/html,<script>alert(1)</script>',
            name: 'bad.html',
          },
        ],
      });
    expect(chatRes.status).toBe(422);

    const profileRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({ avatarUrl: 'javascript:alert(1)' });
    expect(profileRes.status).toBe(422);

    const clubRes = await request(app)
      .patch(`/api/v1/clubs/${SEED_IDS.clubAi}`)
      .set('Authorization', `Bearer ${leaderToken}`)
      .send({ logoUrl: 'data:image/svg+xml,<svg></svg>' });
    expect(clubRes.status).toBe(422);

    const proposalRes = await request(app)
      .post('/api/v1/clubs/request')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        proposedName: 'XSS Club Proposal',
        category: 'Academic',
        proposalFileUrl: 'javascript:alert(1)',
      });
    expect(proposalRes.status).toBe(422);
  });

  it('2. Blocks cross-club and cross-user chat attachment IDOR', async () => {
    // Leader uploads a private file scoped to clubAi
    const presignRes = await request(app)
      .post('/api/v1/uploads/presigned-url')
      .set('Authorization', `Bearer ${leaderToken}`)
      .send({
        fileName: 'club-secret.pdf',
        fileType: 'application/pdf',
        category: 'club_chat',
        clubId: SEED_IDS.clubAi,
      });
    expect(presignRes.status).toBe(201);
    const { uploadId, uploadUrl, publicUrl } = presignRes.body.data;
    const putPath = new URL(uploadUrl).pathname + new URL(uploadUrl).search;

    const putRes = await request(app)
      .put(putPath)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n'));
    expect(putRes.status).toBe(200);

    // Ensure Sarah is an active member of clubCyber (a different club)
    await db.query(
      `INSERT INTO club_members (club_id, user_id, member_role, status)
       VALUES ($1, $2, 'MEMBER', 'ACTIVE')
       ON CONFLICT (club_id, user_id) DO UPDATE SET status = 'ACTIVE'`,
      [SEED_IDS.clubCyber, sarahId]
    );

    // Sarah tries to reference Leader's clubAi uploadId inside clubCyber chat
    const idorRes = await request(app)
      .post(`/api/v1/chats/club/${SEED_IDS.clubCyber}/messages`)
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        content: 'Stealing club file',
        attachments: [
          {
            type: 'DOCUMENT',
            url: publicUrl,
            name: 'club-secret.pdf',
            mimeType: 'application/pdf',
            uploadId,
          },
        ],
      });
    expect(idorRes.status).toBe(403);
  });

  it('3. Enforces server-generated visitorToken on anonymous support sessions', async () => {
    const createRes = await request(app).post('/api/v1/support/sessions').send({
      visitorName: 'Prospective Student',
    });
    expect(createRes.status).toBe(200);
    const { session, visitorToken } = createRes.body.data;
    expect(session.sessionId).toBeTruthy();
    expect(typeof visitorToken).toBe('string');
    expect(visitorToken.length).toBeGreaterThanOrEqual(8);

    // Resuming or sending without visitorToken must be rejected (403)
    const resumeNoToken = await request(app).post('/api/v1/support/sessions').send({
      sessionId: session.sessionId,
    });
    expect(resumeNoToken.status).toBe(403);

    const streamNoToken = await request(app).get(
      `/api/v1/support/sessions/${session.sessionId}/stream`
    );
    expect(streamNoToken.status).toBe(403);

    // Resuming with valid visitorToken succeeds (200)
    const resumeOk = await request(app).post('/api/v1/support/sessions').send({
      sessionId: session.sessionId,
      visitorToken,
    });
    expect(resumeOk.status).toBe(200);
    expect(resumeOk.body.data.session.sessionId).toBe(session.sessionId);
  });

  it('4. Enforces requireCanWrite and watchlist quarantine on PATCH /posts/:postId and POST /events', async () => {
    // Admin creates a QUARANTINE watchlist rule
    const wlRes = await request(app)
      .post('/api/v1/admin/watchlist')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pattern: 'bannedword42',
        matchType: 'KEYWORD',
        actionMode: 'QUARANTINE',
        reasonLabel: 'PROHIBITED_TEST_TERM',
      });
    expect(wlRes.status).toBe(201);

    // Sarah creates a clean post
    const createPost = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        postType: 'GENERAL',
        content: 'Clean initial campus update',
      });
    expect(createPost.status).toBe(201);
    const postId = createPost.body.data.postId;

    // Editing the post with the watchlist keyword quarantines it
    const editQuarantine = await request(app)
      .patch(`/api/v1/posts/${postId}`)
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({ content: 'Updated text containing bannedword42' });
    expect(editQuarantine.status).toBe(200);

    // Watchlist QUARANTINE places edited post back into moderation queue ('PENDING')
    const statusRow = await db.query<{ moderation_status: string }>(
      'SELECT moderation_status FROM posts WHERE post_id = $1',
      [postId]
    );
    expect(statusRow.rows[0]?.moderation_status).toBe('PENDING');

    // Mute Sarah via admin sanction
    const muteRes = await request(app)
      .post(`/api/v1/admin/users/${sarahId}/sanction`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        actionType: 'MUTE',
        durationMinutes: 15,
        reason: 'Regression test mute enforcement',
      });
    expect(muteRes.status).toBe(200);

    const mutedEdit = await request(app)
      .patch(`/api/v1/posts/${postId}`)
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({ content: 'Attempting edit while muted' });
    expect(mutedEdit.status).toBe(403);

    const start = new Date(Date.now() + 86400000).toISOString();
    const end = new Date(Date.now() + 90000000).toISOString();
    const mutedEvent = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        title: 'Muted User Event',
        description: 'Should fail while muted',
        location: 'Hall A',
        startTime: start,
        endTime: end,
      });
    expect(mutedEvent.status).toBe(403);

    // Restore Sarah posting privileges for subsequent tests
    const restoreRes = await request(app)
      .post(`/api/v1/admin/users/${sarahId}/restore-posting`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(restoreRes.status).toBe(200);
  });

  it('5. Enforces upload MIME/extension matching and magic-byte verification', async () => {
    // Mismatched extension vs MIME type -> 422
    const mismatchRes = await request(app)
      .post('/api/v1/uploads/presigned-url')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        fileName: 'lecture.pdf',
        fileType: 'image/png',
        category: 'attachment',
      });
    expect(mismatchRes.status).toBe(422);

    // Valid PNG presign followed by invalid magic bytes -> 422
    const pngPresign = await request(app)
      .post('/api/v1/uploads/presigned-url')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        fileName: 'diagram.png',
        fileType: 'image/png',
        category: 'attachment',
      });
    expect(pngPresign.status).toBe(201);
    const pngPutUrl =
      new URL(pngPresign.body.data.uploadUrl).pathname +
      new URL(pngPresign.body.data.uploadUrl).search;

    const badPngPut = await request(app)
      .put(pngPutUrl)
      .set('Content-Type', 'image/png')
      .send(Buffer.from('<html>not actually a png</html>'));
    expect(badPngPut.status).toBe(422);

    // Valid PNG magic bytes -> 200
    const goodPngPut = await request(app)
      .put(pngPutUrl)
      .set('Content-Type', 'image/png')
      .send(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]));
    expect(goodPngPut.status).toBe(200);

    // Valid PDF presign + %PDF-1.4 header -> 200
    const pdfPresign = await request(app)
      .post('/api/v1/uploads/presigned-url')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        fileName: 'syllabus.pdf',
        fileType: 'application/pdf',
        category: 'attachment',
      });
    expect(pdfPresign.status).toBe(201);
    const pdfPutUrl =
      new URL(pdfPresign.body.data.uploadUrl).pathname +
      new URL(pdfPresign.body.data.uploadUrl).search;

    const goodPdfPut = await request(app)
      .put(pdfPutUrl)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n'));
    expect(goodPdfPut.status).toBe(200);
  });

  it('6. Enforces CLASS_GROUP membership visibility on GET /api/v1/posts/:postId', async () => {
    // Leader creates a post in classGroupCs401 (enroll Leader if needed; keep student unenrolled)
    await db.query(
      `INSERT INTO class_group_members (group_id, user_id)
       VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [SEED_IDS.classGroupCs401, SEED_IDS.userLeader]
    );
    await db.query(
      `DELETE FROM class_group_members WHERE group_id = $1 AND user_id = $2`,
      [SEED_IDS.classGroupCs401, studentId]
    );

    const created = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${leaderToken}`)
      .send({
        postType: 'ACADEMIC',
        classGroupId: SEED_IDS.classGroupCs401,
        content: 'Private CS401 exam review notes',
      });
    expect(created.status).toBe(201);
    const groupPostId = created.body.data.postId;

    // Unenrolled student receives 403
    const outsiderRes = await request(app)
      .get(`/api/v1/posts/${groupPostId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(outsiderRes.status).toBe(403);

    // Enrolled Leader receives 200
    const memberRes = await request(app)
      .get(`/api/v1/posts/${groupPostId}`)
      .set('Authorization', `Bearer ${leaderToken}`);
    expect(memberRes.status).toBe(200);
    expect(memberRes.body.data.postId).toBe(groupPostId);
  });

  it('7. Excludes quarantined comments from commentsCount across feed, profile, and bookmarks', async () => {
    const createPost = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        postType: 'GENERAL',
        content: 'Post for comment count regression verification',
      });
    expect(createPost.status).toBe(201);
    const targetPostId = createPost.body.data.postId;

    const bookmarkRes = await request(app)
      .post(`/api/v1/bookmarks/${targetPostId}`)
      .set('Authorization', `Bearer ${sarahToken}`);
    expect([200, 201]).toContain(bookmarkRes.status);

    const cleanComment = await request(app)
      .post(`/api/v1/posts/${targetPostId}/comments`)
      .set('Authorization', `Bearer ${leaderToken}`)
      .send({ content: 'Helpful visible reply!' });
    expect(cleanComment.status).toBe(201);

    const quarantinedComment = await request(app)
      .post(`/api/v1/posts/${targetPostId}/comments`)
      .set('Authorization', `Bearer ${leaderToken}`)
      .send({ content: 'Quarantined reply bannedword42' });
    expect(quarantinedComment.status).toBe(201);

    const feedRes = await request(app)
      .get('/api/v1/posts?feedType=general&limit=50')
      .set('Authorization', `Bearer ${sarahToken}`);
    expect(feedRes.status).toBe(200);
    const feedPost = feedRes.body.data.find(
      (p: { postId: string }) => p.postId === targetPostId
    );
    expect(feedPost?.stats?.commentsCount).toBe(1);

    const profileRes = await request(app)
      .get(`/api/v1/profiles/${sarahId}/posts?limit=50`)
      .set('Authorization', `Bearer ${sarahToken}`);
    expect(profileRes.status).toBe(200);
    const profilePost = (profileRes.body.data || []).find(
      (p: { postId: string }) => p.postId === targetPostId
    );
    expect(profilePost?.stats?.commentsCount).toBe(1);

    const bmListRes = await request(app)
      .get('/api/v1/bookmarks')
      .set('Authorization', `Bearer ${sarahToken}`);
    expect(bmListRes.status).toBe(200);
    const bmPost = bmListRes.body.data.find(
      (p: { postId: string }) => p.postId === targetPostId
    );
    expect(bmPost?.stats?.commentsCount).toBe(1);
  });

  it('8. Excludes quarantined and deleted chat attachments from GET /clubs/:clubId/files for non-admins', async () => {
    await db.query(
      `INSERT INTO club_members (club_id, user_id, member_role, status)
       VALUES ($1, $2, 'MEMBER', 'ACTIVE')
       ON CONFLICT (club_id, user_id) DO UPDATE SET status = 'ACTIVE'`,
      [SEED_IDS.clubAi, sarahId]
    );

    const makeChatAttachment = async (name: string) => {
      const pre = await request(app)
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({
          fileName: name,
          fileType: 'application/pdf',
          category: 'club_chat',
          clubId: SEED_IDS.clubAi,
        });
      expect(pre.status).toBe(201);
      const { uploadId, uploadUrl, publicUrl } = pre.body.data;
      const putUrl = new URL(uploadUrl).pathname + new URL(uploadUrl).search;
      const put = await request(app)
        .put(putUrl)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n'));
      expect(put.status).toBe(200);
      const msg = await request(app)
        .post(`/api/v1/chats/club/${SEED_IDS.clubAi}/messages`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({
          content: `File ${name}`,
          attachments: [
            {
              type: 'DOCUMENT',
              url: publicUrl,
              name,
              mimeType: 'application/pdf',
              uploadId,
            },
          ],
        });
      expect(msg.status).toBe(201);
      return msg.body.data.messageId as string;
    };

    const visibleMsgId = await makeChatAttachment('visible-handout.pdf');
    const quarantinedMsgId = await makeChatAttachment('quarantined-handout.pdf');
    const deletedMsgId = await makeChatAttachment('deleted-handout.pdf');

    await db.query(
      'UPDATE chat_messages SET is_quarantined = TRUE WHERE message_id = $1',
      [quarantinedMsgId]
    );
    await db.query(
      'UPDATE chat_messages SET is_deleted = TRUE WHERE message_id = $1',
      [deletedMsgId]
    );

    const filesRes = await request(app)
      .get(`/api/v1/clubs/${SEED_IDS.clubAi}/files?limit=100`)
      .set('Authorization', `Bearer ${sarahToken}`);
    expect(filesRes.status).toBe(200);
    const names = (filesRes.body.data as Array<{ fileName: string; messageId?: string }>).map(
      (f) => f.fileName
    );
    expect(names).toContain('visible-handout.pdf');
    expect(names).not.toContain('quarantined-handout.pdf');
    expect(names).not.toContain('deleted-handout.pdf');
    expect(visibleMsgId).toBeTruthy();
  });

  it('9. Writes exactly one admin_audit_logs row on direct sanction (no duplicate)', async () => {
    const beforeCountRes = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM admin_audit_logs WHERE target_id = $1',
      [studentId]
    );
    const beforeCount = Number(beforeCountRes.rows[0]?.count ?? 0);

    const sanctionRes = await request(app)
      .post(`/api/v1/admin/users/${studentId}/sanction`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        actionType: 'WARNING',
        reason: 'Audit log deduplication verification',
      });
    expect(sanctionRes.status).toBe(200);

    const afterCountRes = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM admin_audit_logs WHERE target_id = $1',
      [studentId]
    );
    const afterCount = Number(afterCountRes.rows[0]?.count ?? 0);
    expect(afterCount - beforeCount).toBe(1);
  });

  it('10. Includes moderation restriction fields in POST /api/v1/auth/login response', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      universityEmail: 'student@student.um.edu.sa',
      password: 'StrongPassword123!',
    });
    expect(loginRes.status).toBe(200);
    const user = loginRes.body.data.user;
    expect(user).toHaveProperty('mutedUntil');
    expect(user).toHaveProperty('isPostingRestricted');
    expect(user).toHaveProperty('warningsCount');
    expect(typeof user.warningsCount).toBe('number');
  });

  it('11. Serves /widget.js with ETag cache header and returns 304 on matching If-None-Match', async () => {
    const first = await request(app).get('/widget.js');
    expect(first.status).toBe(200);
    const etag = first.headers['etag'];
    expect(etag).toBeTruthy();
    expect(first.headers['cache-control']).toContain('max-age=300');

    const second = await request(app)
      .get('/widget.js')
      .set('If-None-Match', etag);
    expect(second.status).toBe(304);
  });

  it('12. Enforces trg_guard_posts_moderation_status trigger against non-admin authenticated tampering', async () => {
    const trgRes = await db.query<{ tgname: string }>(
      `SELECT t.tgname
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       WHERE c.relname = 'posts' AND t.tgname = 'trg_guard_posts_moderation_status' AND NOT t.tgisinternal`
    );
    expect(trgRes.rows.length).toBe(1);

    await db
      .withTransaction(async (client) => {
        const tempPostRes = await client.query<{ post_id: string }>(
          `INSERT INTO posts (author_id, post_type, content, moderation_status)
           VALUES ($1, 'GENERAL', 'Trigger guard verification post', 'PENDING')
           RETURNING post_id`,
          [sarahId]
        );
        const tempPostId = tempPostRes.rows[0].post_id;

        await client.query(`
          DO $$
          BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
              CREATE ROLE authenticated NOLOGIN;
            END IF;
          END $$;
        `);
        await client.query(`GRANT USAGE ON SCHEMA public TO authenticated`);
        await client.query(`GRANT SELECT, UPDATE ON public.posts TO authenticated`);
        await client.query(`SET LOCAL ROLE authenticated`);
        await client.query(`SET LOCAL request.jwt.claim.sub = '${sarahId}'`);
        await client.query(`SET LOCAL app.current_user_id = '${sarahId}'`);
        await client.query(`SET LOCAL app.current_user_role = 'STUDENT'`);
        await client.query(`SAVEPOINT test_guard`);

        let caught: Error | null = null;
        try {
          await client.query(
            `UPDATE posts SET moderation_status = 'APPROVED' WHERE post_id = $1`,
            [tempPostId]
          );
        } catch (err) {
          caught = err as Error;
          await client.query(`ROLLBACK TO SAVEPOINT test_guard`);
        }

        await client.query(`RESET ROLE`);
        expect(caught?.message || '').toMatch(
          /Only administrators can modify post moderation_status/i
        );
        throw new Error('ROLLBACK_TEST_TX');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_TEST_TX') throw err;
      });
  });

  it('13. Enforces ADMIN-only audited inline chat message deletion via DELETE /chats/:roomType/:roomId/messages/:messageId', async () => {
    const sendRes = await request(app)
      .post(`/api/v1/chats/club/${SEED_IDS.clubAi}/messages`)
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({ content: 'Inline moderator removal test message' });
    expect(sendRes.status).toBe(201);
    const messageId = sendRes.body.data.messageId as string;

    // Regular student cannot inline-delete as admin (403)
    const studentTry = await request(app)
      .delete(`/api/v1/chats/club/${SEED_IDS.clubAi}/messages/${messageId}`)
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({ reason: 'Unauthorized attempt' });
    expect(studentTry.status).toBe(403);

    // Admin inline-delete succeeds (200), soft-deletes row, and logs audit entry
    const adminDel = await request(app)
      .delete(`/api/v1/chats/club/${SEED_IDS.clubAi}/messages/${messageId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Spam cleanup from live club chat' });
    expect(adminDel.status).toBe(200);
    expect(adminDel.body.data.deleted).toBe(true);

    const dbMsg = await db.query<{ is_deleted: boolean }>(
      'SELECT is_deleted FROM chat_messages WHERE message_id = $1',
      [messageId]
    );
    expect(dbMsg.rows[0]?.is_deleted).toBe(true);

    const auditRow = await db.query<{ action_type: string; action_details: string }>(
      `SELECT action_type, action_details
       FROM admin_audit_logs
       WHERE target_id = $1 AND action_type = 'ADMIN_DELETE_CHAT_MESSAGE'`,
      [messageId]
    );
    expect(auditRow.rows.length).toBe(1);
    expect(auditRow.rows[0]?.action_details).toBe('Spam cleanup from live club chat');
  });
});
