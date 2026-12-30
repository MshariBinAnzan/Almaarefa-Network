import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { MASTER_COURSE_CATALOG } from '../src/modules/academic/course-catalog.js';
import {
  createIntegrationTestEnv,
  loginSeededAccounts,
} from './helpers/integration-setup.js';

describe('Course Group Request Feature Integration', () => {
  let envHandle: Awaited<ReturnType<typeof createIntegrationTestEnv>>;
  let adminToken: string;
  let studentToken: string;
  let sarahToken: string;
  let studentUserId: string;

  beforeAll(async () => {
    envHandle = await createIntegrationTestEnv();
    const tokens = await loginSeededAccounts();
    adminToken = tokens.adminAccessToken;
    studentToken = tokens.studentAccessToken;
    sarahToken = tokens.sarahAccessToken;
    studentUserId = tokens.studentUserId;
  });

  afterAll(async () => {
    await envHandle.cleanup();
  });

  it('returns all 68 master courses and filters by prefix/name', async () => {
    expect(MASTER_COURSE_CATALOG).toHaveLength(68);

    const allRes = await request(app)
      .get('/api/v1/class-groups/catalog')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(allRes.status).toBe(200);
    expect(allRes.body.success).toBe(true);
    expect(allRes.body.data).toHaveLength(68);

    const compRes = await request(app)
      .get('/api/v1/class-groups/catalog?search=COMP')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(compRes.status).toBe(200);
    expect(compRes.body.data.length).toBeGreaterThan(10);
    const comp444 = compRes.body.data.find(
      (c: { code: string }) => c.code === 'COMP 444'
    );
    expect(comp444).toBeDefined();
    expect(comp444.name).toBe('Software project manag & quality assur.');
    expect(comp444.existsInSystem).toBe(false);
    expect(comp444.hasPendingRequest).toBe(false);
  });

  it('rejects duplicate requests against existing class groups regardless of spacing/casing', async () => {
    for (const codeVariant of ['CS312', 'CS 312', 'cs-312']) {
      const res = await request(app)
        .post('/api/v1/class-groups/requests')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          courseCode: codeVariant,
          courseName: 'Database Systems',
          isCustomCourse: false,
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('COURSE_GROUP_ALREADY_EXISTS');
    }
  });

  it('validates request payloads and rejects malformed input', async () => {
    const res = await request(app)
      .post('/api/v1/class-groups/requests')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        courseCode: '!',
        courseName: 'A',
      });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  it('allows student to submit a catalog course, blocks duplicate pending requests across users, and supports custom courses', async () => {
    // Student submits COMP 444
    const createRes = await request(app)
      .post('/api/v1/class-groups/requests')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        courseCode: 'COMP 444',
        courseName: 'Software project manag & quality assur.',
        isCustomCourse: false,
        description: 'Section 1 study group',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.status).toBe('PENDING');
    expect(createRes.body.data.normalizedCourseCode).toBe('COMP444');
    const comp444RequestId = createRes.body.data.requestId;

    // Duplicate pending request by another student (spacing/case variation)
    const dupRes = await request(app)
      .post('/api/v1/class-groups/requests')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        courseCode: 'comp444',
        courseName: 'Software Project Management',
        isCustomCourse: true,
      });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('COURSE_GROUP_REQUEST_PENDING');

    // Catalog reflects pending status for COMP 444
    const catRes = await request(app)
      .get('/api/v1/class-groups/catalog?search=COMP444')
      .set('Authorization', `Bearer ${sarahToken}`);

    expect(catRes.status).toBe(200);
    expect(catRes.body.data[0].code).toBe('COMP 444');
    expect(catRes.body.data[0].hasPendingRequest).toBe(true);

    // Custom ("Not listed") course request by Sarah
    const customRes = await request(app)
      .post('/api/v1/class-groups/requests')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        courseCode: 'COMP 499',
        courseName: 'Advanced Cloud Computing',
        isCustomCourse: true,
      });

    expect(customRes.status).toBe(201);
    expect(customRes.body.data.isCustomCourse).toBe(true);
    const customRequestId = customRes.body.data.requestId;

    // GET /requests/me returns only the caller's own submissions
    const myRes = await request(app)
      .get('/api/v1/class-groups/requests/me')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(myRes.status).toBe(200);
    expect(myRes.body.data).toHaveLength(1);
    expect(myRes.body.data[0].requestId).toBe(comp444RequestId);

    // Admin stats include pendingCourseGroupRequests = 2
    const statsRes = await request(app)
      .get('/api/v1/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.pendingCourseGroupRequests).toBe(2);

    // Non-admin cannot access admin review endpoints
    const forbiddenRes = await request(app)
      .patch(`/api/v1/admin/course-group-requests/${comp444RequestId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ status: 'APPROVED' });
    expect(forbiddenRes.status).toBe(403);

    // Admin approves COMP 444
    const approveRes = await request(app)
      .patch(`/api/v1/admin/course-group-requests/${comp444RequestId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED', reviewNote: 'Approved for current term' });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('APPROVED');
    expect(approveRes.body.data.createdGroupId).toBeTruthy();
    const createdGroupId = approveRes.body.data.createdGroupId;

    // Requester is auto-enrolled in the created group
    const membersRes = await request(app)
      .get(`/api/v1/class-groups/${createdGroupId}/members`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(membersRes.status).toBe(200);
    expect(
      membersRes.body.data.some((m: { userId: string }) => m.userId === studentUserId)
    ).toBe(true);

    // Catalog now marks COMP 444 as existing in system
    const catAfter = await request(app)
      .get('/api/v1/class-groups/catalog?search=COMP%20444')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(catAfter.status).toBe(200);
    expect(catAfter.body.data[0].existsInSystem).toBe(true);
    expect(catAfter.body.data[0].existingGroupId).toBe(createdGroupId);
    expect(catAfter.body.data[0].hasPendingRequest).toBe(false);

    // Subsequent request for COMP 444 is now blocked as COURSE_GROUP_ALREADY_EXISTS
    const dupAfterRes = await request(app)
      .post('/api/v1/class-groups/requests')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        courseCode: 'COMP 444',
        courseName: 'Software project manag & quality assur.',
      });
    expect(dupAfterRes.status).toBe(409);
    expect(dupAfterRes.body.error.code).toBe('COURSE_GROUP_ALREADY_EXISTS');

    // Admin rejects custom request; student can then re-submit it
    const rejectRes = await request(app)
      .patch(`/api/v1/admin/course-group-requests/${customRequestId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'REJECTED', reviewNote: 'Please verify syllabus code' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe('REJECTED');

    const resubmitRes = await request(app)
      .post('/api/v1/class-groups/requests')
      .set('Authorization', `Bearer ${sarahToken}`)
      .send({
        courseCode: 'COMP 499',
        courseName: 'Advanced Cloud Computing',
        isCustomCourse: true,
      });
    expect(resubmitRes.status).toBe(201);
  });

  it('allows admin POST /api/v1/class-groups to find-or-create a master catalog course without duplicates', async () => {
    // First group for BUSN 201 (not yet in seeded courses table)
    const firstRes = await request(app)
      .post('/api/v1/class-groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        courseCode: 'BUSN 201',
        courseName: 'Introduction to Business',
        title: 'BUSN 201 - Section A',
        semester: 'Fall',
        academicYear: 2026,
      });
    expect(firstRes.status).toBe(201);
    expect(firstRes.body.data.courseCode).toBe('BUSN 201');
    expect(firstRes.body.data.courseName).toBe('Introduction to Business');
    const busnCourseId = firstRes.body.data.courseId;
    expect(busnCourseId).toBeTruthy();

    // Second group for BUSN 201 in another semester reuses the exact same courseId (no duplicate course created)
    const secondRes = await request(app)
      .post('/api/v1/class-groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        courseCode: 'busn201',
        courseName: 'Introduction to Business',
        title: 'BUSN 201 - Section B',
        semester: 'Spring',
        academicYear: 2026,
      });
    expect(secondRes.status).toBe(201);
    expect(secondRes.body.data.courseId).toBe(busnCourseId);

    // Existing courseId-based creation still works unchanged
    const thirdRes = await request(app)
      .post('/api/v1/class-groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        courseId: busnCourseId,
        title: 'BUSN 201 - Section C',
        semester: 'Summer',
        academicYear: 2027,
      });
    expect(thirdRes.status).toBe(201);
    expect(thirdRes.body.data.courseId).toBe(busnCourseId);

    const coursesRes = await request(app)
      .get('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(coursesRes.status).toBe(200);
    const busnMatches = coursesRes.body.data.filter(
      (c: { courseCode: string }) =>
        c.courseCode.replace(/[^A-Z0-9]/gi, '').toUpperCase() === 'BUSN201'
    );
    expect(busnMatches).toHaveLength(1);
  });
});
