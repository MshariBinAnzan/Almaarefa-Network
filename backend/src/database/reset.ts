import fs from 'fs';
import { db } from '../config/db.js';
import { env } from '../config/env.js';
import { seedDatabase } from './seed.js';

async function run() {
  try {
    if (env.nodeEnv === 'production') {
      throw new Error('Refusing to run db:reset in production environment.');
    }

    await db.close();

    const isExternalPg =
      env.dbMode === 'pg' ||
      (env.dbMode === 'auto' &&
        Boolean(env.databaseUrl) &&
        !env.databaseUrl.startsWith('pglite://') &&
        !env.databaseUrl.startsWith('memory://'));

    if (!isExternalPg) {
      if (fs.existsSync(env.pgliteDataDir)) {
        fs.rmSync(env.pgliteDataDir, { recursive: true, force: true });
      }
      await db.init();
    } else {
      await db.init();
      await db.exec(`
        DROP TABLE IF EXISTS
          support_kb_chunks,
          support_kb_documents,
          support_messages,
          support_sessions,
          moderation_watchlist,
          system_event_logs,
          support_appeals,
          user_sanctions,
          chat_reports,
          auth_otps,
          club_files,
          course_group_files,
          user_followers,
          chat_messages,
          post_bookmarks,
          upload_tickets,
          notification_preferences,
          notifications,
          club_feedback,
          event_rsvps,
          campus_events,
          post_reactions,
          post_comments,
          refresh_tokens,
          admin_audit_logs,
          post_moderation_actions,
          post_reports,
          posts,
          club_join_requests,
          club_members,
          clubs,
          club_creation_requests,
          class_group_members,
          class_group,
          student_verification_requests,
          profiles,
          users,
          courses,
          departments,
          _schema_migrations
        CASCADE;
      `);
    }

    await db.runMigrations();
    await seedDatabase();
    console.log(
      `Database reset, migrated, and seeded successfully (mode: ${db.getMode()}).`
    );
    await db.close();
  } catch (err) {
    console.error('Database reset failed:', err);
    await db.close();
    process.exit(1);
  }
}

run();
