import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { app } from '../src/app.js';
import { db } from '../src/config/db.js';
import { seedDatabase } from '../src/database/seed.js';
import { supportDb } from '../src/modules/support/support-db.service.js';

describe('Almaarefa AI Support — Technical Support, RAG & Admin HITL', () => {
  let adminAccessToken = '';
  let studentAccessToken = '';
  let studentUserId = '';
  let ingestedDocId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await db.resetForTests();
    await seedDatabase();

    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      universityEmail: 'admin@student.um.edu.sa',
      password: 'AdminPassword123!',
    });
    expect(adminLogin.status).toBe(200);
    adminAccessToken = adminLogin.body.data.accessToken;

    const studentLogin = await request(app).post('/api/v1/auth/login').send({
      universityEmail: 'sarah@student.um.edu.sa',
      password: 'StrongPassword123!',
    });
    expect(studentLogin.status).toBe(200);
    studentAccessToken = studentLogin.body.data.accessToken;
    studentUserId = studentLogin.body.data.user.userId;
  });

  afterAll(async () => {
    await db.close();
  });

  it('Serves /widget.js with JavaScript content-type and ETag 304 support', async () => {
    const res = await request(app).get('/widget.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/javascript');
    expect(res.headers.etag).toBeTruthy();
    expect(res.text).toContain('Almaarefa Technical Support');

    const cachedRes = await request(app)
      .get('/widget.js')
      .set('If-None-Match', res.headers.etag);
    expect(cachedRes.status).toBe(304);
  });

  it('Seeds default Campus Support FAQ and retrieves relevant chunks via RAG search', async () => {
    const docsRes = await request(app)
      .get('/api/v1/admin/support/kb/documents')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.data.documents.length).toBeGreaterThanOrEqual(1);
    expect(docsRes.body.data.stats.chunkCount).toBeGreaterThan(0);

    const searchRes = await request(app)
      .post('/api/v1/admin/support/kb/search')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ query: 'How do I verify my @student.um.edu.sa email OTP?', topK: 3 });
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.results.length).toBeGreaterThan(0);
    expect(searchRes.body.data.results[0].score).toBeGreaterThan(0);
  });

  it('Restricts Admin support & KB endpoints to ADMIN role and supports KB ingest/delete', async () => {
    const forbiddenRes = await request(app)
      .get('/api/v1/admin/support/kb/documents')
      .set('Authorization', `Bearer ${studentAccessToken}`);
    expect(forbiddenRes.status).toBe(403);

    const textIngest = await request(app)
      .post('/api/v1/admin/support/kb/ingest/text')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        title: 'Lab Hours Policy',
        sourceType: 'markdown',
        content:
          '# Computer Lab Hours\nThe College of Computing labs are open Sunday through Thursday from 08:00 to 18:00.',
      });
    expect(textIngest.status).toBe(201);
    ingestedDocId = textIngest.body.data.document.documentId;

    const fileIngest = await request(app)
      .post('/api/v1/admin/support/kb/ingest/file')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        fileName: 'parking-guide.md',
        content:
          '## Student Parking\nStudent parking permits are issued by Campus Security in Building C.',
      });
    expect(fileIngest.status).toBe(201);
    const fileDocId = fileIngest.body.data.document.documentId;

    const delDoc = await request(app)
      .delete(`/api/v1/admin/support/kb/documents/${fileDocId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(delDoc.status).toBe(200);
    expect(delDoc.body.data.deleted).toBe(true);
  });

  it('Enforces visitor_token IDOR protection for unauthenticated sessions', async () => {
    const sid = `visitor-${crypto.randomUUID()}`;
    const validToken = crypto.randomUUID();
    const wrongToken = crypto.randomUUID();

    const initRes = await request(app).post('/api/v1/support/sessions').send({
      sessionId: sid,
      visitorToken: validToken,
      visitorName: 'Prospective Student',
    });
    expect(initRes.status).toBe(200);
    expect(initRes.body.data.session.state).toBe('BOT_ACTIVE');

    const idorRes = await request(app)
      .post(`/api/v1/support/sessions/${sid}/messages`)
      .send({
        visitorToken: wrongToken,
        content: 'Trying to hijack session',
      });
    expect(idorRes.status).toBe(403);
    expect(idorRes.body.error.code).toBe('INVALID_SESSION_TOKEN');
  });

  it('Handles student KB answers, escalation, Admin takeover, atomic HITL guard, copilot suggest, and release', async () => {
    // Restrict student posting to verify restricted students can still use Technical Support!
    const restrictRes = await request(app)
      .post(`/api/v1/admin/users/${studentUserId}/sanction`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        actionType: 'RESTRICT_POSTING',
        reason: 'Test read-only student support access',
      });
    expect(restrictRes.status).toBe(200);

    const sessionId = crypto.randomUUID();
    const visitorToken = crypto.randomUUID();

    const initRes = await request(app)
      .post('/api/v1/support/sessions')
      .set('Authorization', `Bearer ${studentAccessToken}`)
      .send({ sessionId, visitorToken });
    expect(initRes.status).toBe(200);
    expect(initRes.body.data.session.userId).toBe(studentUserId);
    expect(initRes.body.data.session.visitorName).toBe('Sarah Al-Ghamdi');
    expect(initRes.body.data.session.visitorEmail).toBe(
      'sarah@student.um.edu.sa'
    );

    // 1. Greeting stays BOT_ACTIVE
    const greetRes = await request(app)
      .post(`/api/v1/support/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${studentAccessToken}`)
      .send({ visitorToken, content: 'Hello!' });
    expect(greetRes.status).toBe(201);
    expect(greetRes.body.data.session.state).toBe('BOT_ACTIVE');

    // 2. KB question gets grounded reply with source citations
    const kbMsgRes = await request(app)
      .post(`/api/v1/support/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${studentAccessToken}`)
      .send({
        visitorToken,
        content: 'What are the Computer Lab Hours?',
      });
    expect(kbMsgRes.status).toBe(201);
    expect(kbMsgRes.body.data.session.state).toBe('BOT_ACTIVE');

    const detailAfterKb = await request(app)
      .get(`/api/v1/admin/support/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(detailAfterKb.status).toBe(200);
    const botReplies = detailAfterKb.body.data.messages.filter(
      (m: { sender: string }) => m.sender === 'bot'
    );
    expect(botReplies.length).toBeGreaterThanOrEqual(2);
    const labReply = botReplies[botReplies.length - 1];
    expect(labReply.content).toContain('08:00');
    expect(Array.isArray(labReply.metadata.sources)).toBe(true);
    expect(labReply.metadata.sources.length).toBeGreaterThan(0);

    // 3. Explicit human request transitions to WAITING_FOR_HUMAN and increments admin stats
    const escalateMsg = await request(app)
      .post(`/api/v1/support/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${studentAccessToken}`)
      .send({
        visitorToken,
        content: 'I want to talk to a human agent',
      });
    expect(escalateMsg.status).toBe(201);
    expect(escalateMsg.body.data.session.state).toBe('WAITING_FOR_HUMAN');

    const statsWaiting = await request(app)
      .get('/api/v1/admin/stats')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(statsWaiting.status).toBe(200);
    expect(statsWaiting.body.data.waitingSupportCount).toBeGreaterThanOrEqual(1);

    // 4. Admin takes over chat as Campus System Administrator
    const takeoverRes = await request(app)
      .post(`/api/v1/admin/support/sessions/${sessionId}/takeover`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(takeoverRes.status).toBe(200);
    expect(takeoverRes.body.data.session.state).toBe('HUMAN_ACTIVE');
    expect(takeoverRes.body.data.session.assignedAgent).toBe(
      'Campus System Administrator'
    );

    const statsActive = await request(app)
      .get('/api/v1/admin/stats')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(statsActive.status).toBe(200);
    expect(statsActive.body.data.waitingSupportCount).toBe(0);
    expect(statsActive.body.data.activeSupportCount).toBeGreaterThanOrEqual(1);

    // 5. Atomic HITL race-condition guard refuses bot writes while HUMAN_ACTIVE
    const blockedBotMsg = await supportDb.addBotMessageIfActive(sessionId, {
      content: 'Stale AI reply that must be discarded',
    });
    expect(blockedBotMsg).toBeNull();

    // 6. Admin generates AI Copilot draft and sends reply
    const suggestRes = await request(app)
      .post(`/api/v1/admin/support/sessions/${sessionId}/suggest`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(suggestRes.status).toBe(200);
    expect(typeof suggestRes.body.data.draft).toBe('string');

    const replyRes = await request(app)
      .post(`/api/v1/admin/support/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ content: 'Hello Sarah, I am reviewing your account now.' });
    expect(replyRes.status).toBe(201);
    expect(replyRes.body.data.message.sender).toBe('agent');
    expect(replyRes.body.data.message.metadata.agentName).toBe(
      'Campus System Administrator'
    );

    // 7. Admin releases session back to BOT_ACTIVE and deletes session
    const releaseRes = await request(app)
      .post(`/api/v1/admin/support/sessions/${sessionId}/release`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(releaseRes.status).toBe(200);
    expect(releaseRes.body.data.session.state).toBe('BOT_ACTIVE');

    const delRes = await request(app)
      .delete(`/api/v1/admin/support/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deleted).toBe(true);

    // Restore student posting restriction
    await request(app)
      .post(`/api/v1/admin/users/${studentUserId}/restore-posting`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ reason: 'Test cleanup' });

    if (ingestedDocId) {
      await request(app)
        .delete(`/api/v1/admin/support/kb/documents/${ingestedDocId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
    }
  });

  it('Handles Arabic casual greetings, triage-prefixed messages, and explicit Arabic escalation accurately', async () => {
    const sessionId = crypto.randomUUID();
    const visitorToken = crypto.randomUUID();

    const initRes = await request(app)
      .post('/api/v1/support/sessions')
      .set('Authorization', `Bearer ${studentAccessToken}`)
      .send({ sessionId, visitorToken });
    expect(initRes.status).toBe(200);

    // 1. Arabic casual greetings stay BOT_ACTIVE and reply in Arabic
    for (const greeting of ['هلا', 'أهلاً', 'ابي مساعده']) {
      const gRes = await request(app)
        .post(`/api/v1/support/sessions/${sessionId}/messages`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ visitorToken, content: greeting });
      expect(gRes.status).toBe(201);
      expect(gRes.body.data.session.state).toBe('BOT_ACTIVE');
    }

    const detailAfterGreetings = await request(app)
      .get(`/api/v1/admin/support/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    const greetingBotReplies = detailAfterGreetings.body.data.messages.filter(
      (m: { sender: string }) => m.sender === 'bot'
    );
    expect(greetingBotReplies.length).toBe(3);
    for (const reply of greetingBotReplies) {
      expect(/[\u0600-\u06FF]/.test(reply.content)).toBe(true);
    }

    // 2. Triage-prefixed non-human message does NOT falsely trigger human escalation
    const triageRes = await request(app)
      .post(`/api/v1/support/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${studentAccessToken}`)
      .send({
        visitorToken,
        content:
          '[Report a Technical Issue — Page / Display Bug]\nCourse Files upload limit',
      });
    expect(triageRes.status).toBe(201);
    expect(triageRes.body.data.session.state).toBe('BOT_ACTIVE');

    // 3. Explicit Arabic human request transitions to WAITING_FOR_HUMAN
    const escRes = await request(app)
      .post(`/api/v1/support/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${studentAccessToken}`)
      .send({
        visitorToken,
        content: 'اريد التحدث مع موظف',
      });
    expect(escRes.status).toBe(201);
    expect(escRes.body.data.session.state).toBe('WAITING_FOR_HUMAN');

    // Clean up test session
    await request(app)
      .delete(`/api/v1/admin/support/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
  });
});
