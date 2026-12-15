import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { app } from '../src/app.js';
import { db } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { seedDatabase, SEED_IDS } from '../src/database/seed.js';

describe('Almaarefa Network Backend API — Complete Integration Test Suite', () => {
  let tempUploadDir = '';
  let originalUploadDir = '';
  let studentAccessToken = '';
  let studentRefreshToken = '';
  let registeredUserId = '';
  let adminAccessToken = '';
  let leaderAccessToken = '';
  let sarahAccessToken = '';

  let createdClubRequestId = '';
  let approvedClubId = '';
  let clubJoinRequestId = '';
  let createdEventId = '';
  let createdPostId = '';
  let createdCommentId = '';
  let createdReportId = '';
  let registeredDevOtp = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    originalUploadDir = env.uploadStorageDir;
    tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'almaarefa-uploads-'));
    env.uploadStorageDir = tempUploadDir;
    await db.resetForTests();
    await seedDatabase();
  });

  afterAll(async () => {
    await db.close();
    env.uploadStorageDir = originalUploadDir;
    if (tempUploadDir && fs.existsSync(tempUploadDir)) {
      fs.rmSync(tempUploadDir, { recursive: true, force: true });
    }
  });

  // ==========================================================================
  // 1. HEALTH & INFRASTRUCTURE
  // ==========================================================================
  describe('1. Health & Standard Error Envelopes', () => {
    it('GET /api/v1/health returns 200 OK with service status', async () => {
      const res = await request(app).get('/api/v1/health');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('healthy');
    });

    it('Unknown route returns 404 Not Found in standard error envelope', async () => {
      const res = await request(app).get('/api/v1/non-existent-endpoint');
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: expect.stringContaining('does not exist'),
        },
      });
    });
  });

  // ==========================================================================
  // 2. AUTHENTICATION & ACCOUNT MANAGEMENT
  // ==========================================================================
  describe('2. Authentication & Account Management (/api/v1/auth)', () => {
    it('Rejects registration with non-Almaarefa University email (@gmail.com) with 422 VALIDATION_FAILED', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        universityEmail: 'outsider@gmail.com',
        password: 'StrongPassword123!',
        fullName: 'External User',
        studentId: '202120999',
        departmentId: SEED_IDS.deptCs,
      });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: 'universityEmail',
            issue: 'Email must belong to @student.um.edu.sa domain',
          }),
        ])
      );
    });

    it('Registers a new student with @student.um.edu.sa email and requires Email OTP verification', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        universityEmail: 's123456@student.um.edu.sa',
        password: 'StrongPassword123!',
        fullName: 'Turki Al-Harbi',
        studentId: '202120234',
        departmentId: SEED_IDS.deptCs,
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        universityEmail: 's123456@student.um.edu.sa',
        role: 'STUDENT',
        emailVerified: false,
        isVerified: false,
        requiresOtpVerification: true,
        profile: {
          fullName: 'Turki Al-Harbi',
          studentId: '202120234',
          username: 's123456',
        },
      });
      registeredUserId = res.body.data.userId;
      registeredDevOtp = res.body.data.devOtpCode;
      expect(registeredUserId).toBeTruthy();
      expect(registeredDevOtp).toBeTruthy();

      // Cannot log in before verifying Email OTP
      const blockedLogin = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 's123456@student.um.edu.sa',
        password: 'StrongPassword123!',
      });
      expect(blockedLogin.status).toBe(403);
      expect(blockedLogin.body.error.code).toBe('EMAIL_NOT_CONFIRMED');

      // Resend OTP works and produces a fresh code
      const resendRes = await request(app).post('/api/v1/auth/resend-otp').send({
        universityEmail: 's123456@student.um.edu.sa',
      });
      expect(resendRes.status).toBe(200);
      expect(resendRes.body.data.sent).toBe(true);
      registeredDevOtp = resendRes.body.data.devOtpCode;

      // Verify Email OTP activates and verifies student
      const verifyRes = await request(app).post('/api/v1/auth/verify-otp').send({
        universityEmail: 's123456@student.um.edu.sa',
        token: registeredDevOtp,
      });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.accessToken).toBeTruthy();
      expect(verifyRes.body.data.user).toMatchObject({
        userId: registeredUserId,
        emailVerified: true,
        isVerified: true,
      });
    });

    it('Rejects duplicate email or studentId with 409 Conflict', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        universityEmail: 's123456@student.um.edu.sa',
        password: 'StrongPassword123!',
        fullName: 'Turki Duplicate',
        studentId: '202120888',
        departmentId: SEED_IDS.deptCs,
      });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('Rejects invalid login password with 401 INVALID_CREDENTIALS', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 's123456@student.um.edu.sa',
        password: 'WrongPassword999!',
      });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('Logs in registered student and seeded accounts (Admin, Club Leader, Sarah) returning JWT tokens', async () => {
      const studentRes = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 's123456@student.um.edu.sa',
        password: 'StrongPassword123!',
      });

      expect(studentRes.status).toBe(200);
      expect(studentRes.body.success).toBe(true);
      expect(studentRes.body.data.accessToken).toBeTruthy();
      expect(studentRes.body.data.refreshToken).toBeTruthy();
      expect(studentRes.body.data.expiresIn).toBe(3600);
      expect(studentRes.body.data.user).toMatchObject({
        userId: registeredUserId,
        email: 's123456@student.um.edu.sa',
        role: 'STUDENT',
        isVerified: true,
        profile: {
          fullName: 'Turki Al-Harbi',
          username: 's123456',
          departmentName: 'Computer Science',
        },
      });

      studentAccessToken = studentRes.body.data.accessToken;
      studentRefreshToken = studentRes.body.data.refreshToken;

      const adminRes = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 'admin@student.um.edu.sa',
        password: 'AdminPassword123!',
      });
      expect(adminRes.status).toBe(200);
      adminAccessToken = adminRes.body.data.accessToken;

      const leaderRes = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 'leader@student.um.edu.sa',
        password: 'LeaderPassword123!',
      });
      expect(leaderRes.status).toBe(200);
      leaderAccessToken = leaderRes.body.data.accessToken;

      const sarahRes = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 'sarah@student.um.edu.sa',
        password: 'StrongPassword123!',
      });
      expect(sarahRes.status).toBe(200);
      sarahAccessToken = sarahRes.body.data.accessToken;
    });

    it('Refreshes access token via POST /api/v1/auth/refresh-token', async () => {
      const res = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken: studentRefreshToken });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeTruthy();
      expect(res.body.data.expiresIn).toBe(3600);
    });

    it('Fetches current user context via GET /api/v1/auth/me', async () => {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.userId).toBe(registeredUserId);
      expect(res.body.data.profile.fullName).toBe('Turki Al-Harbi');
    });

    it('Supports Forgot Password & Reset Password flow (/forgot-password & /reset-password)', async () => {
      const forgotRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ universityEmail: 's123456@student.um.edu.sa' });
      expect(forgotRes.status).toBe(200);
      expect(forgotRes.body.data.sent).toBe(true);
      const resetToken = forgotRes.body.data.devResetToken;
      expect(resetToken).toBeTruthy();

      const resetRes = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({
          token: resetToken,
          newPassword: 'UpdatedPassword123!',
        });
      expect(resetRes.status).toBe(200);
      expect(resetRes.body.data.passwordUpdated).toBe(true);

      // Login with new password succeeds; old password fails
      const oldLogin = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 's123456@student.um.edu.sa',
        password: 'StrongPassword123!',
      });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 's123456@student.um.edu.sa',
        password: 'UpdatedPassword123!',
      });
      expect(newLogin.status).toBe(200);
      studentAccessToken = newLogin.body.data.accessToken;
      studentRefreshToken = newLogin.body.data.refreshToken;

      // Restore original password for downstream tests
      const forgot2 = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ universityEmail: 's123456@student.um.edu.sa' });
      await request(app).post('/api/v1/auth/reset-password').send({
        token: forgot2.body.data.devResetToken,
        newPassword: 'StrongPassword123!',
      });
      const restoredLogin = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 's123456@student.um.edu.sa',
        password: 'StrongPassword123!',
      });
      studentAccessToken = restoredLogin.body.data.accessToken;
      studentRefreshToken = restoredLogin.body.data.refreshToken;
    });
  });

  // ==========================================================================
  // 3. STUDENT PROFILE, FOLLOW GRAPH, SEARCH & REMOVAL OF MANUAL VERIFICATION
  // ==========================================================================
  describe('3. Student Profile, Search & Follow System (/api/v1/profiles)', () => {
    it('Removes manual Student ID verification endpoints (/api/v1/verification/* returns 404)', async () => {
      const res = await request(app)
        .get('/api/v1/verification/status')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(res.status).toBe(404);
    });

    it('Fetches public student profile with live stats via GET /api/v1/profiles/:userId', async () => {
      const res = await request(app)
        .get(`/api/v1/profiles/${registeredUserId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        userId: registeredUserId,
        fullName: 'Turki Al-Harbi',
        username: 's123456',
        department: {
          departmentId: SEED_IDS.deptCs,
          name: 'Computer Science',
          code: 'CS',
        },
        isVerified: true,
        isSelf: true,
        stats: {
          postsCount: 0,
          followersCount: 0,
          followingCount: 0,
        },
      });
    });

    it('Updates student profile via PATCH /api/v1/profiles/me', async () => {
      const res = await request(app)
        .patch('/api/v1/profiles/me')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          fullName: 'Turki K. Al-Harbi',
          bio: 'Senior Computer Science student passionate about AI and mobile dev.',
          avatarUrl: 'https://storage.almaarefa.edu/avatars/user-123.png',
          username: 'turki_cs',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        userId: registeredUserId,
        fullName: 'Turki K. Al-Harbi',
        username: 'turki_cs',
        bio: 'Senior Computer Science student passionate about AI and mobile dev.',
        avatarUrl: 'https://storage.almaarefa.edu/avatars/user-123.png',
      });
    });

    it('Searches student profiles live via GET /api/v1/profiles/search', async () => {
      const res = await request(app)
        .get('/api/v1/profiles/search?q=Sarah')
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            fullName: 'Sarah Al-Ghamdi',
            username: 'sarah_g',
          }),
        ])
      );
    });

    it('Follows and unfollows another student and rejects self-follow', async () => {
      const selfFollow = await request(app)
        .post(`/api/v1/profiles/${registeredUserId}/follow`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(selfFollow.status).toBe(400);

      const sarahProfileBefore = await request(app)
        .get(`/api/v1/profiles/${SEED_IDS.userSarah}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      const initialFollowers = sarahProfileBefore.body.data.stats.followersCount;

      const followRes = await request(app)
        .post(`/api/v1/profiles/${SEED_IDS.userSarah}/follow`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(followRes.status).toBe(200);
      expect(followRes.body.data.isFollowing).toBe(true);
      expect(followRes.body.data.followersCount).toBe(initialFollowers + 1);

      const myProfileAfter = await request(app)
        .get(`/api/v1/profiles/${registeredUserId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(myProfileAfter.body.data.stats.followingCount).toBe(1);

      const unfollowRes = await request(app)
        .delete(`/api/v1/profiles/${SEED_IDS.userSarah}/follow`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(unfollowRes.status).toBe(200);
      expect(unfollowRes.body.data.isFollowing).toBe(false);
      expect(unfollowRes.body.data.followersCount).toBe(initialFollowers);
    });
  });

  // ==========================================================================
  // 4. ACADEMIC STRUCTURE & CLASS GROUPS
  // ==========================================================================
  describe('4. Academic Structure & Class Groups (/api/v1/departments, /api/v1/courses, /api/v1/class-groups)', () => {
    it('Lists academic departments via GET /api/v1/departments', async () => {
      const res = await request(app).get('/api/v1/departments');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(4);
      expect(res.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            departmentId: SEED_IDS.deptCs,
            name: 'Computer Science',
            code: 'CS',
          }),
        ])
      );
    });

    it('Lists courses filtered by departmentId via GET /api/v1/courses', async () => {
      const res = await request(app)
        .get(`/api/v1/courses?departmentId=${SEED_IDS.deptCs}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            courseCode: 'CS312',
            courseName: 'Database Systems',
          }),
        ])
      );
    });

    it('Lists paginated class groups and allows student to join & view members', async () => {
      const listRes = await request(app)
        .get('/api/v1/class-groups?semester=Fall%202026&page=1&limit=10')
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.success).toBe(true);
      expect(listRes.body.meta).toMatchObject({
        page: 1,
        limit: 10,
      });

      const joinRes = await request(app)
        .post(`/api/v1/class-groups/${SEED_IDS.classGroupCs312}/join`)
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(joinRes.status).toBe(200);
      expect(joinRes.body.success).toBe(true);
      expect(joinRes.body.message).toBe('Successfully joined class group.');

      const membersRes = await request(app)
        .get(`/api/v1/class-groups/${SEED_IDS.classGroupCs312}/members`)
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(membersRes.status).toBe(200);
      expect(membersRes.body.data.length).toBeGreaterThanOrEqual(3);
    });
  });

  // ==========================================================================
  // 5. STUDENT CLUBS & CAMPUS EVENTS
  // ==========================================================================
  describe('5. Student Clubs & Campus Events (/api/v1/clubs, /api/v1/events)', () => {
    it('Lists active clubs via GET /api/v1/clubs', async () => {
      const res = await request(app)
        .get('/api/v1/clubs?category=Technology')
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            clubId: SEED_IDS.clubAi,
            name: 'AI & Robotics Club',
            category: 'Technology',
          }),
        ])
      );
    });

    it('Submits a new club creation proposal and Admin approves it', async () => {
      const reqRes = await request(app)
        .post('/api/v1/clubs/request')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          proposedName: 'Google Developer Student Club (GDSC)',
          category: 'Technology',
          description:
            'Empowering students through technology and hands-on workshops.',
          proposalFileUrl:
            'https://storage.almaarefa.edu/proposals/gdsc-proposal.pdf',
        });

      expect(reqRes.status).toBe(201);
      expect(reqRes.body.data.status).toBe('PENDING');
      createdClubRequestId = reqRes.body.data.requestId;

      const approveRes = await request(app)
        .patch(`/api/v1/admin/club-requests/${createdClubRequestId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          status: 'APPROVED',
          reviewNote: 'Approved for Fall 2026 semester.',
        });

      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.status).toBe('APPROVED');
      expect(approveRes.body.data.createdClubId).toBeTruthy();
      approvedClubId = approveRes.body.data.createdClubId;
    });

    it('Student requests to join a club and Club Leader approves membership', async () => {
      const joinRes = await request(app)
        .post(`/api/v1/clubs/${SEED_IDS.clubAi}/join`)
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(joinRes.status).toBe(201);
      expect(joinRes.body.data.status).toBe('PENDING');
      clubJoinRequestId = joinRes.body.data.requestId;

      const approveJoinRes = await request(app)
        .patch(
          `/api/v1/clubs/${SEED_IDS.clubAi}/join-requests/${clubJoinRequestId}`
        )
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({
          status: 'APPROVED',
          reviewNote: 'Welcome to the AI & Robotics Club!',
        });

      expect(approveJoinRes.status).toBe(200);
      expect(approveJoinRes.body.data.status).toBe('APPROVED');
    });

    it('Publishes a campus event, fetches calendar feed, and toggles student Going status', async () => {
      const createEvRes = await request(app)
        .post('/api/v1/events')
        .set('Authorization', `Bearer ${leaderAccessToken}`)
        .send({
          clubId: SEED_IDS.clubAi,
          title: 'Campus Hackathon 2026 Kickoff',
          description: 'Annual 24-hour coding competition for Almaarefa students.',
          location: 'Main Innovation Lab',
          startTime: '2026-11-25T09:00:00.000Z',
          endTime: '2026-11-25T17:00:00.000Z',
        });

      expect(createEvRes.status).toBe(201);
      createdEventId = createEvRes.body.data.eventId;

      const goingRes = await request(app)
        .post(`/api/v1/events/${createdEventId}/going`)
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(goingRes.status).toBe(200);
      expect(goingRes.body.data).toMatchObject({
        eventId: createdEventId,
        isGoing: true,
        goingCount: 1,
      });

      const eventsRes = await request(app)
        .get('/api/v1/events?from=2026-11-01T00:00:00.000Z&to=2026-12-01T00:00:00.000Z')
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(eventsRes.status).toBe(200);
      expect(eventsRes.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            eventId: SEED_IDS.eventAiWorkshop,
            title: 'Introduction to AI & Deep Learning Workshop',
            club: {
              clubId: SEED_IDS.clubAi,
              name: 'AI & Robotics Club',
              logoUrl: 'https://storage.almaarefa.edu/clubs/ai.png',
            },
          }),
          expect.objectContaining({
            eventId: createdEventId,
            title: 'Campus Hackathon 2026 Kickoff',
            isGoing: true,
            goingCount: 1,
          }),
        ])
      );
    });
  });

  // ==========================================================================
  // 6. POSTS, ACADEMIC COLLABORATION, COMMENTS & REACTIONS
  // ==========================================================================
  describe('6. Posts, Academic Collaboration & Comments (/api/v1/posts)', () => {
    it('Creates a post in a class group with document attachment via POST /api/v1/posts', async () => {
      const res = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          postType: 'ACADEMIC',
          clubId: null,
          classGroupId: SEED_IDS.classGroupCs312,
          content: 'Here is the summary notes for Lecture 4 on Normalization (3NF & BCNF).',
          attachments: [
            {
              type: 'DOCUMENT',
              url: 'https://storage.almaarefa.edu/files/lecture4-summary.pdf',
              name: 'Lecture4_Summary.pdf',
              sizeBytes: 204850,
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        author: {
          userId: registeredUserId,
          fullName: 'Turki K. Al-Harbi',
          username: 'turki_cs',
          isVerified: true,
        },
        classGroupId: SEED_IDS.classGroupCs312,
        postType: 'ACADEMIC',
        content:
          'Here is the summary notes for Lecture 4 on Normalization (3NF & BCNF).',
        attachments: [
          {
            type: 'DOCUMENT',
            url: 'https://storage.almaarefa.edu/files/lecture4-summary.pdf',
            name: 'Lecture4_Summary.pdf',
            sizeBytes: 204850,
          },
        ],
        stats: {
          likesCount: 0,
          commentsCount: 0,
          hasLiked: false,
        },
        moderationStatus: 'APPROVED',
      });

      createdPostId = res.body.data.postId;
    });

    it('Fetches class_group feed and supports in-course keyword search via GET /api/v1/posts', async () => {
      const feedRes = await request(app)
        .get(
          `/api/v1/posts?feedType=class_group&targetId=${SEED_IDS.classGroupCs312}&page=1&limit=10`
        )
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(feedRes.status).toBe(200);
      expect(feedRes.body.data.length).toBeGreaterThanOrEqual(2);
      expect(feedRes.body.meta).toMatchObject({
        page: 1,
        limit: 10,
      });

      // In-Course Search
      const searchRes = await request(app)
        .get(
          `/api/v1/posts?feedType=class_group&targetId=${SEED_IDS.classGroupCs312}&search=Normalization`
        )
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(searchRes.status).toBe(200);
      expect(searchRes.body.data.length).toBe(1);
      expect(searchRes.body.data[0].postId).toBe(createdPostId);
    });

    it('Adds a comment via POST /api/v1/posts/:postId/comments and increments commentsCount', async () => {
      const commentRes = await request(app)
        .post(`/api/v1/posts/${createdPostId}/comments`)
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          content: 'Thank you so much! Really helpful for the upcoming quiz.',
        });

      expect(commentRes.status).toBe(201);
      expect(commentRes.body.data.content).toBe(
        'Thank you so much! Really helpful for the upcoming quiz.'
      );
      createdCommentId = commentRes.body.data.commentId;
      expect(createdCommentId).toBeTruthy();

      const postRes = await request(app)
        .get(`/api/v1/posts/${createdPostId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(postRes.body.data.stats.commentsCount).toBe(1);
    });

    it('Reacts to a post via POST /api/v1/posts/:postId/reactions', async () => {
      const reactRes = await request(app)
        .post(`/api/v1/posts/${createdPostId}/reactions`)
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          reactionType: 'LIKE',
        });

      expect(reactRes.status).toBe(200);
      expect(reactRes.body.data).toMatchObject({
        postId: createdPostId,
        reactionType: 'LIKE',
        hasLiked: true,
        likesCount: 1,
      });
    });
  });

  // ==========================================================================
  // 7. CONTENT MODERATION, REPORTING & AUDIT LOGS
  // ==========================================================================
  describe('7. Content Moderation & Reporting (/api/v1/reports, /api/v1/admin)', () => {
    it('Blocks non-admin users from accessing /api/v1/admin/reports with 403 FORBIDDEN', async () => {
      const res = await request(app)
        .get('/api/v1/admin/reports')
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('Flags a post via POST /api/v1/reports and Admin deletes it via POST /api/v1/admin/moderation/action', async () => {
      // Create a spam post to report
      const spamPostRes = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          postType: 'GENERAL',
          content: 'Buy cheap commercial products at spam-link.example.com!',
        });
      const spamPostId = spamPostRes.body.data.postId;

      // Student reports the post
      const reportRes = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({
          postId: spamPostId,
          reason: 'SPAM',
          description: 'Unauthorized commercial advertising link posted.',
        });

      expect(reportRes.status).toBe(201);
      expect(reportRes.body.data.status).toBe('PENDING');
      createdReportId = reportRes.body.data.reportId;

      // Admin lists pending reports
      const adminReportsRes = await request(app)
        .get('/api/v1/admin/reports?status=PENDING')
        .set('Authorization', `Bearer ${adminAccessToken}`);

      expect(adminReportsRes.status).toBe(200);
      expect(adminReportsRes.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            reportId: createdReportId,
            postId: spamPostId,
            reason: 'SPAM',
          }),
        ])
      );

      // Admin executes DELETE_POST moderation action
      const actionRes = await request(app)
        .post('/api/v1/admin/moderation/action')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          reportId: createdReportId,
          postId: spamPostId,
          actionType: 'DELETE_POST',
          reason: 'Violated campus community academic standards.',
          suspendUser: false,
        });

      expect(actionRes.status).toBe(200);
      expect(actionRes.body.data.actionType).toBe('DELETE_POST');

      // Verify deleted post is no longer accessible
      const deletedCheck = await request(app)
        .get(`/api/v1/posts/${spamPostId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(deletedCheck.status).toBe(404);

      // Verify audit log was recorded
      const auditRes = await request(app)
        .get('/api/v1/admin/audit-logs')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(auditRes.status).toBe(200);
      expect(auditRes.body.data.length).toBeGreaterThanOrEqual(2);
    });
  });

  // ==========================================================================
  // 8. FILE UPLOADS & NOTIFICATIONS
  // ==========================================================================
  describe('8. Presigned File Uploads & Smart Notifications (/api/v1/uploads, /api/v1/notifications)', () => {
    it('Rejects unsafe executable file extensions on POST /api/v1/uploads/presigned-url', async () => {
      const res = await request(app)
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          fileName: 'malware.exe',
          fileType: 'application/octet-stream',
          category: 'attachment',
        });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('Generates a presigned upload ticket for a PDF and accepts binary PUT upload', async () => {
      const ticketRes = await request(app)
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          fileName: 'lecture-slides.pdf',
          fileType: 'application/octet-stream',
          category: 'attachment',
          sizeBytes: 1024,
        });

      expect(ticketRes.status).toBe(201);
      expect(ticketRes.body.data.uploadId).toBeTruthy();
      expect(ticketRes.body.data.uploadUrl).toContain('/api/v1/uploads/put/');
      expect(ticketRes.body.data.publicUrl).toContain('/uploads/attachment/');
      expect(ticketRes.body.data.fileType).toBe('application/pdf');

      const signedPutUrl = new URL(ticketRes.body.data.uploadUrl);

      const putRes = await request(app)
        .put(`${signedPutUrl.pathname}${signedPutUrl.search}`)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.from('%PDF-1.4 sample-pdf-content'));

      expect(putRes.status).toBe(200);
      expect(putRes.body.data.sizeBytes).toBeGreaterThan(0);

      // Reusing the same uploadId is blocked (409)
      const dupPutRes = await request(app)
        .put(`${signedPutUrl.pathname}${signedPutUrl.search}`)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.from('overwrite-attempt'));
      expect(dupPutRes.status).toBe(409);
    });

    it('Retrieves student notifications and updates notification preferences', async () => {
      const notifRes = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(notifRes.status).toBe(200);
      expect(notifRes.body.data.length).toBeGreaterThanOrEqual(1);

      const prefsRes = await request(app)
        .patch('/api/v1/notifications/preferences')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          emailNotifications: true,
          pushNotifications: false,
          threadReplies: true,
        });

      expect(prefsRes.status).toBe(200);
      expect(prefsRes.body.data.pushNotifications).toBe(false);

      const markAllRes = await request(app)
        .patch('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(markAllRes.status).toBe(200);
      expect(markAllRes.body.data.markedAllRead).toBe(true);
    });
  });

  // ==========================================================================
  // 9. ADVANCED EDGE CASES, RBAC, CLUB FEEDBACK & ACCOUNT GOVERNANCE
  // ==========================================================================
  describe('9. Edge Cases, Club Feedback, Ownership & Account Governance', () => {
    it('Submits anonymous club feedback and hides student identity when viewed by Club Leader', async () => {
      const fbRes = await request(app)
        .post(`/api/v1/clubs/${SEED_IDS.clubAi}/feedback`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          rating: 5,
          comment: 'Awesome workshop! Would love more PyTorch hands-on labs.',
          isAnonymous: true,
        });

      expect(fbRes.status).toBe(201);
      expect(fbRes.body.data.isAnonymous).toBe(true);

      const listFbRes = await request(app)
        .get(`/api/v1/clubs/${SEED_IDS.clubAi}/feedback`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);

      expect(listFbRes.status).toBe(200);
      expect(listFbRes.body.data[0].author).toBeNull();
      expect(listFbRes.body.data[0].rating).toBe(5);
    });

    it('Prevents a user from editing another student post (403) and allows comment deletion', async () => {
      const forbiddenEdit = await request(app)
        .patch(`/api/v1/posts/${createdPostId}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`)
        .send({ content: 'Unauthorized edit attempt' });

      expect(forbiddenEdit.status).toBe(403);

      const delComment = await request(app)
        .delete(`/api/v1/posts/${createdPostId}/comments/${createdCommentId}`)
        .set('Authorization', `Bearer ${sarahAccessToken}`);

      expect(delComment.status).toBe(200);
      expect(delComment.body.data.deleted).toBe(true);
    });

    it('Admin suspends and reactivates user account & retrieves platform stats', async () => {
      const statsRes = await request(app)
        .get('/api/v1/admin/stats')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(statsRes.status).toBe(200);
      expect(statsRes.body.data.totalUsers).toBeGreaterThanOrEqual(5);

      // Suspend student account
      const suspendRes = await request(app)
        .patch(`/api/v1/admin/users/${registeredUserId}/status`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ isActive: false, reason: 'Temporary policy review' });
      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.data.isActive).toBe(false);

      // Suspended user cannot access protected endpoints
      const blockedMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(blockedMe.status).toBe(403);
      expect(blockedMe.body.error.code).toBe('ACCOUNT_SUSPENDED');

      // Reactivate student account
      const reactivateRes = await request(app)
        .patch(`/api/v1/admin/users/${registeredUserId}/status`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ isActive: true, reason: 'Review complete' });
      expect(reactivateRes.status).toBe(200);
      expect(reactivateRes.body.data.isActive).toBe(true);

      // Access is restored
      const restoredMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(restoredMe.status).toBe(200);
    });

    it('Logs out user and revokes refresh token', async () => {
      const loginAgain = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 's123456@student.um.edu.sa',
        password: 'StrongPassword123!',
      });
      const freshAccess = loginAgain.body.data.accessToken;
      const freshRefresh = loginAgain.body.data.refreshToken;

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${freshAccess}`)
        .send({ refreshToken: freshRefresh });
      expect(logoutRes.status).toBe(200);

      const refreshAfterLogout = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken: freshRefresh });
      expect(refreshAfterLogout.status).toBe(401);
      expect(refreshAfterLogout.body.error.code).toBe('INVALID_REFRESH_TOKEN');
    });
  });

  // ==========================================================================
  // 10. AUDIT SECURITY & CORRECTNESS FIXES
  // ==========================================================================
  describe('10. Audit Security & Correctness Fixes', () => {
    it('GET /api/v1 returns 200 service status instead of 404', async () => {
      const res = await request(app).get('/api/v1');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('running');
    });

    it('Rejects presigned PUT with missing signature (401) or mismatched Content-Type (422)', async () => {
      const ticketRes = await request(app)
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          fileName: 'notes.pdf',
          fileType: 'application/pdf',
          category: 'attachment',
          sizeBytes: 1024,
        });
      expect(ticketRes.status).toBe(201);

      const signedPut = new URL(ticketRes.body.data.uploadUrl);

      const unsignedRes = await request(app)
        .put(signedPut.pathname)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.from('%PDF-1.4 test'));
      expect(unsignedRes.status).toBe(401);

      const wrongMimeRes = await request(app)
        .put(`${signedPut.pathname}${signedPut.search}`)
        .set('Content-Type', 'image/png')
        .send(Buffer.from('not-a-pdf'));
      expect(wrongMimeRes.status).toBe(422);
    });

    it('Enforces general feed visibility and post group/club membership checks', async () => {
      const generalFeed = await request(app)
        .get('/api/v1/posts?feedType=general')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(generalFeed.status).toBe(200);
      const leakedPrivate = generalFeed.body.data.some(
        (p: any) => p.classGroupId !== null || p.clubId !== null
      );
      expect(leakedPrivate).toBe(false);

      // Student is not a member of CS401 class group
      const nonMemberPost = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          postType: 'ACADEMIC',
          classGroupId: SEED_IDS.classGroupCs401,
          content: 'Trying to post without joining group',
        });
      expect(nonMemberPost.status).toBe(403);

      // Cannot set both clubId and classGroupId
      const bothTargets = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          postType: 'ACADEMIC',
          clubId: SEED_IDS.clubAi,
          classGroupId: SEED_IDS.classGroupCs312,
          content: 'Conflicting targets',
        });
      expect(bothTargets.status).toBe(422);
    });

    it('Validates moderation reportId matching and blocks admin self-suspension/self-deletion', async () => {
      const mismatchedAction = await request(app)
        .post('/api/v1/admin/moderation/action')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({
          reportId: createdReportId,
          postId: createdPostId,
          actionType: 'DISMISS_REPORT',
          reason: 'Mismatched report check',
        });
      expect(mismatchedAction.status).toBe(422);

      const selfSuspend = await request(app)
        .patch(`/api/v1/admin/users/${SEED_IDS.userAdmin}/status`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ isActive: false });
      expect(selfSuspend.status).toBe(409);

      const selfDelete = await request(app)
        .delete(`/api/v1/admin/users/${SEED_IDS.userAdmin}`)
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(selfDelete.status).toBe(409);
    });

    it('Returns 422 on invalid academicYear and 404 on unknown event/club sub-resources', async () => {
      const badYear = await request(app)
        .get('/api/v1/class-groups?academicYear=abc')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(badYear.status).toBe(422);

      const unknownGoingDel = await request(app)
        .delete('/api/v1/events/00000000-0000-4000-8000-000000000999/going')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(unknownGoingDel.status).toBe(404);

      const unknownClubReqs = await request(app)
        .get('/api/v1/clubs/00000000-0000-4000-8000-000000000999/join-requests')
        .set('Authorization', `Bearer ${adminAccessToken}`);
      expect(unknownClubReqs.status).toBe(404);
    });

    it('Rotates local refresh tokens and supports logout with refreshToken alone', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 'student@student.um.edu.sa',
        password: 'StrongPassword123!',
      });
      expect(loginRes.status).toBe(200);
      const oldRefresh = loginRes.body.data.refreshToken;

      const rotateRes = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken: oldRefresh });
      expect(rotateRes.status).toBe(200);
      const newRefresh = rotateRes.body.data.refreshToken;
      expect(newRefresh).toBeTruthy();
      expect(newRefresh).not.toBe(oldRefresh);

      // Old refresh token is now revoked
      const reuseOldRes = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken: oldRefresh });
      expect(reuseOldRes.status).toBe(401);

      // Logout works without Authorization header when refreshToken is provided
      const logoutNoHeader = await request(app)
        .post('/api/v1/auth/logout')
        .send({ refreshToken: newRefresh });
      expect(logoutNoHeader.status).toBe(200);

      const afterLogoutRefresh = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken: newRefresh });
      expect(afterLogoutRefresh.status).toBe(401);
    });

    it('Prevents sole active club leader from leaving their club with 409 Conflict', async () => {
      const res = await request(app)
        .delete(`/api/v1/clubs/${SEED_IDS.clubAi}/leave`)
        .set('Authorization', `Bearer ${leaderAccessToken}`);

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('CONFLICT');
    });
  });

  // ==========================================================================
  // 11. ROW-LEVEL SECURITY (RLS) POLICIES, FEED ALL-MODE & AUTH VALIDATION
  // ==========================================================================
  describe('11. RLS Policies, Feed All-Mode & Auth Validation', () => {
    it('Enables RLS and creates policies on all 24 domain tables via migration 005', async () => {
      const migrationCheck = await db.query<{ filename: string }>(
        `SELECT filename FROM _schema_migrations WHERE filename = '005_rls_policies.sql'`
      );
      expect(migrationCheck.rowCount).toBe(1);

      const tablesRes = await db.query<{ tablename: string; rowsecurity: boolean }>(
        `SELECT tablename, rowsecurity
         FROM pg_tables
         WHERE schemaname = 'public' AND tablename <> '_schema_migrations'`
      );
      expect(tablesRes.rowCount).toBeGreaterThanOrEqual(24);
      for (const row of tablesRes.rows) {
        expect(row.rowsecurity).toBe(true);
      }

      const policiesRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM pg_policies WHERE schemaname = 'public'`
      );
      expect(Number(policiesRes.rows[0]?.count ?? 0)).toBeGreaterThanOrEqual(50);
    });

    it('Resolves auth.uid() and public.is_admin() correctly from JWT session claims', async () => {
      const adminUserRes = await db.query<{ user_id: string }>(
        `SELECT user_id FROM users WHERE LOWER(university_email) = 'admin@student.um.edu.sa'`
      );
      const sarahUserRes = await db.query<{ user_id: string }>(
        `SELECT user_id FROM users WHERE LOWER(university_email) = 'sarah@student.um.edu.sa'`
      );
      const adminUid = adminUserRes.rows[0].user_id;
      const sarahUid = sarahUserRes.rows[0].user_id;

      const adminCheck = await db.withTransaction(async (tx) => {
        await tx.query(
          `SELECT set_config('request.jwt.claim.sub', $1, true)`,
          [adminUid]
        );
        return tx.query<{ uid: string; is_admin: boolean }>(
          `SELECT auth.uid()::text AS uid, public.is_admin() AS is_admin`
        );
      });
      expect(adminCheck.rows[0].uid).toBe(adminUid);
      expect(adminCheck.rows[0].is_admin).toBe(true);

      const sarahCheck = await db.withTransaction(async (tx) => {
        await tx.query(
          `SELECT set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', '', true)`,
          [JSON.stringify({ sub: sarahUid })]
        );
        return tx.query<{ uid: string; is_admin: boolean }>(
          `SELECT auth.uid()::text AS uid, public.is_admin() AS is_admin`
        );
      });
      expect(sarahCheck.rows[0].uid).toBe(sarahUid);
      expect(sarahCheck.rows[0].is_admin).toBe(false);
    });

    it('Returns public + joined-group posts with departmentName on GET /api/v1/posts?feedType=all', async () => {
      const res = await request(app)
        .get('/api/v1/posts?feedType=all&page=1&limit=20')
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(2);
      expect(res.body.data[0].author.departmentName).toBeTruthy();

      const invalidFeed = await request(app)
        .get('/api/v1/posts?feedType=unknown')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(invalidFeed.status).toBe(422);
    });

    it('Rejects unauthenticated protected requests (401) and validates logout body with Zod', async () => {
      const noAuth = await request(app).get('/api/v1/posts');
      expect(noAuth.status).toBe(401);

      const badLogout = await request(app)
        .post('/api/v1/auth/logout')
        .send({ refreshToken: '' });
      expect(badLogout.status).toBe(422);
      expect(badLogout.body.error.code).toBe('VALIDATION_FAILED');
    });
  });

  // ==========================================================================
  // 12. REPORT-BEFORE-DELETE, POST OWNERSHIP, BOOKMARKS, CHAT & FLEXIBLE EVENTS
  // ==========================================================================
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

      // General campus event (no clubId required)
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

      // Course-linked event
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

      // Both appear in GET /api/v1/events
      const allEvs = await request(app)
        .get('/api/v1/events')
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(allEvs.status).toBe(200);
      expect(allEvs.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ title: 'Finals Study Group' }),
          expect.objectContaining({
            title: 'CS312 Lab Review',
            classGroupId: SEED_IDS.classGroupCs312,
          }),
        ])
      );
    });
  });

  // ==========================================================================
  // 13. COURSE GROUP FILES SHORTCUT & PROFILE POSTS FEED
  // ==========================================================================
  describe('13. Course Group Files Shortcut & User Profile Posts', () => {
    it('Lists aggregated PDFs/files for a course group via GET /api/v1/class-groups/:groupId/files', async () => {
      const filesRes = await request(app)
        .get(`/api/v1/class-groups/${SEED_IDS.classGroupCs312}/files?type=pdf`)
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(filesRes.status).toBe(200);
      expect(filesRes.body.success).toBe(true);
      expect(filesRes.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            fileName: 'Lecture4_Summary.pdf',
            mimeType: 'application/pdf',
            attachmentType: 'DOCUMENT',
          }),
          expect.objectContaining({
            fileName: 'CS312_Syllabus.pdf',
            mimeType: 'application/pdf',
          }),
        ])
      );

      const searchFilesRes = await request(app)
        .get(`/api/v1/class-groups/${SEED_IDS.classGroupCs312}/files?search=Lecture4`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(searchFilesRes.status).toBe(200);
      expect(searchFilesRes.body.data.length).toBe(1);
      expect(searchFilesRes.body.data[0].fileName).toBe('Lecture4_Summary.pdf');

      const groupRes = await request(app)
        .get(`/api/v1/class-groups/${SEED_IDS.classGroupCs312}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(groupRes.status).toBe(200);
      expect(groupRes.body.data.filesCount).toBeGreaterThanOrEqual(2);
    });

    it('Returns a user own posts and accurate post count on GET /api/v1/profiles/:userId/posts', async () => {
      const postsRes = await request(app)
        .get(`/api/v1/profiles/${registeredUserId}/posts`)
        .set('Authorization', `Bearer ${studentAccessToken}`);

      expect(postsRes.status).toBe(200);
      expect(postsRes.body.success).toBe(true);
      expect(postsRes.body.data.length).toBeGreaterThanOrEqual(1);
      expect(
        postsRes.body.data.every((p: any) => p.author.userId === registeredUserId)
      ).toBe(true);

      const profileRes = await request(app)
        .get(`/api/v1/profiles/${registeredUserId}`)
        .set('Authorization', `Bearer ${studentAccessToken}`);
      expect(profileRes.status).toBe(200);
      expect(profileRes.body.data.stats.postsCount).toBe(
        postsRes.body.meta.totalCount
      );
    });
  });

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
});
