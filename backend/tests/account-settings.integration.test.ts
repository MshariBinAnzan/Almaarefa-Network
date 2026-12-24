import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { db } from '../src/config/db.js';
import { seedDatabase } from '../src/database/seed.js';

describe('Profile Settings & Account Management Integration Suite', () => {
  let adminToken = '';
  let sarahToken = '';
  let sarahRefreshToken = '';
  let studentToken = '';
  let studentRefreshToken = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await db.resetForTests();
    await seedDatabase();

    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      universityEmail: 'admin@student.um.edu.sa',
      password: 'AdminPassword123!',
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;

    const sarahLogin = await request(app).post('/api/v1/auth/login').send({
      universityEmail: 'sarah@student.um.edu.sa',
      password: 'StrongPassword123!',
    });
    expect(sarahLogin.status).toBe(200);
    sarahToken = sarahLogin.body.data.accessToken;
    sarahRefreshToken = sarahLogin.body.data.refreshToken;

    const studentLogin = await request(app).post('/api/v1/auth/login').send({
      universityEmail: 'student@student.um.edu.sa',
      password: 'StrongPassword123!',
    });
    expect(studentLogin.status).toBe(200);
    studentToken = studentLogin.body.data.accessToken;
    studentRefreshToken = studentLogin.body.data.refreshToken;
  });

  afterAll(async () => {
    await db.close();
  });

  describe('PATCH /api/v1/profiles/me', () => {
    it('updates fullName, username, bio, and academicYear for the authenticated user', async () => {
      const res = await request(app)
        .patch('/api/v1/profiles/me')
        .set('Authorization', `Bearer ${sarahToken}`)
        .send({
          fullName: 'Sarah Al-Mansoor Updated',
          username: 'sarah_updated_2026',
          bio: 'Senior CS student interested in distributed systems.',
          academicYear: 4,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.fullName).toBe('Sarah Al-Mansoor Updated');
      expect(res.body.data.username).toBe('sarah_updated_2026');
      expect(res.body.data.bio).toBe(
        'Senior CS student interested in distributed systems.'
      );
      expect(res.body.data.academicYear).toBe(4);
    });

    it('rejects duplicate usernames with 409 Conflict', async () => {
      const res = await request(app)
        .patch('/api/v1/profiles/me')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ username: 'sarah_updated_2026' });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/auth/change-password', () => {
    it('rejects an incorrect current password with 400 INVALID_CURRENT_PASSWORD', async () => {
      const res = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${sarahToken}`)
        .send({
          currentPassword: 'WrongPassword123!',
          newPassword: 'NewStrongPassword123!',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_CURRENT_PASSWORD');
    });

    it('rejects weak or identical new passwords with 422 ValidationError', async () => {
      const weakRes = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${sarahToken}`)
        .send({
          currentPassword: 'StrongPassword123!',
          newPassword: 'short',
        });
      expect(weakRes.status).toBe(422);

      const sameRes = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${sarahToken}`)
        .send({
          currentPassword: 'StrongPassword123!',
          newPassword: 'StrongPassword123!',
        });
      expect(sameRes.status).toBe(422);
    });

    it('updates password, revokes prior refresh tokens, returns fresh tokens, and allows login with new password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${sarahToken}`)
        .send({
          currentPassword: 'StrongPassword123!',
          newPassword: 'NewSarahPassword456!',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.passwordUpdated).toBe(true);
      expect(typeof res.body.data.accessToken).toBe('string');
      expect(typeof res.body.data.refreshToken).toBe('string');

      const oldRefreshRes = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken: sarahRefreshToken });
      expect(oldRefreshRes.status).toBe(401);

      const newRefreshRes = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken: res.body.data.refreshToken });
      expect(newRefreshRes.status).toBe(200);

      const oldLoginRes = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 'sarah@student.um.edu.sa',
        password: 'StrongPassword123!',
      });
      expect(oldLoginRes.status).toBe(401);

      const newLoginRes = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 'sarah@student.um.edu.sa',
        password: 'NewSarahPassword456!',
      });
      expect(newLoginRes.status).toBe(200);
      sarahToken = newLoginRes.body.data.accessToken;
      sarahRefreshToken = newLoginRes.body.data.refreshToken;
    });
  });

  describe('POST /api/v1/auth/logout-all', () => {
    it('revokes all active refresh tokens for the user across sessions', async () => {
      const secondLogin = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 'sarah@student.um.edu.sa',
        password: 'NewSarahPassword456!',
      });
      expect(secondLogin.status).toBe(200);
      const secondRefreshToken = secondLogin.body.data.refreshToken;

      const logoutAllRes = await request(app)
        .post('/api/v1/auth/logout-all')
        .set('Authorization', `Bearer ${sarahToken}`)
        .send({});
      expect(logoutAllRes.status).toBe(200);
      expect(logoutAllRes.body.data.loggedOutAll).toBe(true);

      const refresh1 = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken: sarahRefreshToken });
      expect(refresh1.status).toBe(401);

      const refresh2 = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken: secondRefreshToken });
      expect(refresh2.status).toBe(401);
    });
  });

  describe('POST /api/v1/auth/deactivate-account', () => {
    it('blocks administrators from self-deactivating with 403', async () => {
      const res = await request(app)
        .post('/api/v1/auth/deactivate-account')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ password: 'AdminPassword123!' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ADMIN_SELF_DEACTIVATE_FORBIDDEN');
    });

    it('rejects wrong password with 400 INVALID_CURRENT_PASSWORD', async () => {
      const res = await request(app)
        .post('/api/v1/auth/deactivate-account')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ password: 'IncorrectPassword999!' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_CURRENT_PASSWORD');
    });

    it('deactivates a student account, revokes refresh tokens, and blocks subsequent auth', async () => {
      const res = await request(app)
        .post('/api/v1/auth/deactivate-account')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ password: 'StrongPassword123!' });

      expect(res.status).toBe(200);
      expect(res.body.data.deactivated).toBe(true);

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${studentToken}`);
      expect(meRes.status).toBe(403);

      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh-token')
        .send({ refreshToken: studentRefreshToken });
      expect(refreshRes.status).toBe(401);

      const loginRes = await request(app).post('/api/v1/auth/login').send({
        universityEmail: 'student@student.um.edu.sa',
        password: 'StrongPassword123!',
      });
      expect(loginRes.status).toBe(403);
    });
  });
});
