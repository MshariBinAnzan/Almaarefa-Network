import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { expect } from 'vitest';
import { app } from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { seedDatabase } from '../../src/database/seed.js';

export async function createIntegrationTestEnv() {
  process.env.NODE_ENV = 'test';
  const originalUploadDir = env.uploadStorageDir;
  const tempUploadDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'almaarefa-uploads-')
  );
  env.uploadStorageDir = tempUploadDir;
  await db.resetForTests();
  await seedDatabase();

  return {
    tempUploadDir,
    async cleanup() {
      await db.close();
      env.uploadStorageDir = originalUploadDir;
      if (tempUploadDir && fs.existsSync(tempUploadDir)) {
        fs.rmSync(tempUploadDir, { recursive: true, force: true });
      }
    },
  };
}

export async function loginSeededAccounts() {
  const login = async (universityEmail: string, password: string) => {
    const res = await request(app).post('/api/v1/auth/login').send({
      universityEmail,
      password,
    });
    expect(res.status).toBe(200);
    return res.body.data as {
      accessToken: string;
      refreshToken: string;
      user: { userId: string };
    };
  };

  const [admin, leader, sarah, student] = await Promise.all([
    login('admin@student.um.edu.sa', 'AdminPassword123!'),
    login('leader@student.um.edu.sa', 'LeaderPassword123!'),
    login('sarah@student.um.edu.sa', 'StrongPassword123!'),
    login('student@student.um.edu.sa', 'StrongPassword123!'),
  ]);

  return {
    adminAccessToken: admin.accessToken,
    leaderAccessToken: leader.accessToken,
    sarahAccessToken: sarah.accessToken,
    studentAccessToken: student.accessToken,
    studentUserId: student.user.userId,
  };
}
