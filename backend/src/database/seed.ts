import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from '../config/db.js';
import {
  getSupabaseAdminClient,
  isSupabaseAuthEnabled,
} from '../config/supabase.js';
import { notificationsService } from '../modules/notifications/notifications.service.js';
import { supportDb } from '../modules/support/support-db.service.js';
import { chunkText } from '../modules/support/rag-engine.service.js';
import { UserRole } from '../../../shared/types/index.js';

export const SEED_IDS = {
  deptCs: '4a7b53e8-5d22-4e08-9df5-bc65476d05ea',
  deptIs: '5b8c64f9-6e33-4f19-8ef6-cd76587e16fb',
  deptMed: '6c9d75a0-7f44-4a20-9fa7-de87698f27ac',
  deptPharm: '7d0e86b1-8a55-4b31-8ab8-ef98709a38bd',
  courseCs312: '11223344-5566-4777-8888-99aabbccddee',
  courseCs401: '22334455-6677-4888-9999-aabbccddeeff',
  courseIs210: '33445566-7788-4999-aaaa-bbccddeeff00',
  classGroupCs312: '762f033a-d68a-4db3-a9d9-06395b2d5fc2',
  classGroupCs401: '873a144b-e79b-4ec4-b0ea-17406c3e6ad3',
  userAdmin: '10000000-0000-4000-8000-000000000001',
  userLeader: '10000000-0000-4000-8000-000000000002',
  userSarah: '10000000-0000-4000-8000-000000000003',
  userDemoStudent: '10000000-0000-4000-8000-000000000004',
  clubAi: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
  clubCyber: 'a12efc5e-4c8e-4cbe-8cee-3c1e8c4edc7e',
  eventAiWorkshop: 'f512762a-ecff-4b31-90a8-b67dbec14331',
  postAcademicCs312: 'd2a0d922-1264-42b7-a3cf-73fc34dcbeea',
  postCampusWelcome: 'e3b1e033-2375-43c8-b4d0-84ad45edcf01',
  postClubAiEvent: 'f4c2f144-3486-44d9-c5e1-95be56fed002',
};

interface DemoUserSeed {
  key: 'admin' | 'leader' | 'sarah' | 'student';
  fallbackId: string;
  email: string;
  password: string;
  role: UserRole;
  fullName: string;
  username: string;
  studentId: string;
}

const DEMO_USERS: DemoUserSeed[] = [
  {
    key: 'admin',
    fallbackId: SEED_IDS.userAdmin,
    email: 'admin@student.um.edu.sa',
    password: 'AdminPassword123!',
    role: 'ADMIN',
    fullName: 'Campus System Administrator',
    username: 'admin_um',
    studentId: 'ADMIN-001',
  },
  {
    key: 'leader',
    fallbackId: SEED_IDS.userLeader,
    email: 'leader@student.um.edu.sa',
    password: 'LeaderPassword123!',
    role: 'CLUB_LEADER',
    fullName: 'Faisal Al-Otaibi',
    username: 'faisal_ai',
    studentId: '202010111',
  },
  {
    key: 'sarah',
    fallbackId: SEED_IDS.userSarah,
    email: 'sarah@student.um.edu.sa',
    password: 'StrongPassword123!',
    role: 'STUDENT',
    fullName: 'Sarah Al-Ghamdi',
    username: 'sarah_g',
    studentId: '202110555',
  },
  {
    key: 'student',
    fallbackId: SEED_IDS.userDemoStudent,
    email: 'student@student.um.edu.sa',
    password: 'StrongPassword123!',
    role: 'STUDENT',
    fullName: 'Mohammed Al-Qahtani',
    username: 'mohammed_cs',
    studentId: '202210888',
  },
];

async function resolveSupabaseSeedUserIds(): Promise<Record<DemoUserSeed['key'], string>> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    throw new Error(
      'SUPABASE_SECRET_KEY is required in backend/.env to seed demo accounts into Supabase Auth.'
    );
  }

  const { data: listData, error: listErr } = await admin.auth.admin.listUsers({
    perPage: 1000,
  });
  if (listErr) {
    throw new Error(`Failed to list Supabase Auth users: ${listErr.message}`);
  }

  const byEmail = new Map<string, string>();
  for (const u of listData.users ?? []) {
    if (u.email) {
      byEmail.set(u.email.toLowerCase(), u.id);
    }
  }

  const resolved: Record<string, string> = {};
  for (const demo of DEMO_USERS) {
    const existingId = byEmail.get(demo.email.toLowerCase());
    if (existingId) {
      resolved[demo.key] = existingId;
      continue;
    }

    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email: demo.email,
        password: demo.password,
        email_confirm: true,
        user_metadata: {
          full_name: demo.fullName,
          username: demo.username,
          student_id: demo.studentId,
        },
        app_metadata: {
          role: demo.role,
        },
      });

    if (createErr || !created.user) {
      throw new Error(
        `Failed to create Supabase Auth seed user ${demo.email}: ${createErr?.message || 'Unknown error'}`
      );
    }
    resolved[demo.key] = created.user.id;
  }

  return resolved as Record<DemoUserSeed['key'], string>;
}

const DEFAULT_KB_TITLE = 'Almaarefa Network — Campus Support FAQ';

const DEFAULT_CAMPUS_SUPPORT_FAQ = `# Almaarefa Network — Official Campus Technical Support & Student Guide

## 1. About Almaarefa Network / عن منصة شبكة المعرفة
- Almaarefa Network (شبكة المعرفة) is the official, private digital campus community platform built exclusively for **Almaarefa University (جامعة المعرفة)** students, club leaders, and administrators.
- Main sections available from the navigation bar include:
  - **Campus Feed (المنشورات / الصفحة الرئيسية)**: Academic and general campus announcements, posts, comments, likes, and moderation reporting.
  - **Course Groups (مجموعات المقررات)**: Official semester course communities with live chat and shared study file libraries.
  - **Student Clubs (الأندية الطلابية)**: Official university clubs with announcements, private Club Chat, protected files, and club creation proposals.
  - **Events Calendar (تقويم الفعاليات)**: Upcoming university and club events with locations, times, and RSVP tracking.
  - **Chat & Messages (المحادثات)**: Real-time course group chat and private club chat rooms.
  - **Notifications (الإشعارات)**: Updates about replies, club requests, events, and moderation actions.
  - **My Profile & Bookmarks (الملف الشخصي والمحفوظات)**: Academic major, bio, saved posts, language toggle (Arabic/English), and light/dark theme settings.

## 2. University Email Registration & OTP Verification / التسجيل ورمز التحقق
- Almaarefa Network is restricted exclusively to verified Almaarefa University members with an official **@student.um.edu.sa** email address. Personal emails (Gmail, Outlook, etc.) are not accepted.
- During registration, enter your Student ID (الرقم الجامعي) and select one of the 14 supported Academic Majors (التخصصات الأكاديمية), then verify your email using the **6-digit OTP verification code** sent to your university inbox.
- If your verification code does not arrive or expires:
  1. Check your university inbox **Spam / Junk** folder.
  2. Click **Resend OTP code (إعادة إرسال الرمز)** on the verification screen and wait a minute before checking again.
  3. Confirm you spelled your **@student.um.edu.sa** address correctly.

## 3. Sign-In & Password Reset / تسجيل الدخول واستعادة كلمة المرور
- Sign in with your official **@student.um.edu.sa** email address and password.
- If your account is not yet verified, signing in automatically opens the 6-digit OTP verification step.
- Click **Forgot password? (نسيت كلمة المرور؟)** on the Sign In page and enter your **@student.um.edu.sa** email to receive a password recovery link.
- New passwords must be at least **8 characters long** and include both letters and numbers.
- If you see an invalid email or password error, double-check Caps Lock, verify there are no extra spaces, or reset your password via Forgot password?.

## 4. Official Course Groups, Course Chat & Study Files / مجموعات المقررات والملفات
- Open **Course Groups (مجموعات المقررات)** from the main navigation to browse official semester course communities and click **Join Course (انضمام للمقرر)** to participate in academic discussions and live course chat.
- Inside a joined course group, students can upload and download study files, lecture slides, and PDFs (up to **25 MB** per file) under the **Course Files (ملفات المقرر)** library.
- Troubleshooting common group issues (حل مشاكل المجموعات / القروبات):
  1. Make sure you have clicked **Join Course** first — posting, chatting, and uploading files are only available to enrolled members.
  2. Check that any uploaded file is **25 MB or smaller**.
  3. Check if your account has a temporary **Timeout (Mute)** or **Read-Only Posting Restriction**, which lets you view groups but blocks sending new posts or messages.
  4. If messages, posts, or groups fail to load or appear stuck, refresh the page, check your internet connection, or sign out and sign back in.
  5. If the issue persists after these steps, share the specific course name, what you tried, and any error message shown so Support can investigate.

## 5. Student Clubs, Private Club Files & Club Proposals / الأندية الطلابية
- Visit **Student Clubs (الأندية الطلابية)** to follow official campus clubs or submit a membership request.
- Following a club lets you see its public posts; becoming an active member requires approval from the club leader.
- Active club members can collaborate in private **Club Chat** rooms and download protected club resources.
- Students who wish to establish a new official club can submit a **Club Creation Proposal (مقترح إنشاء نادٍ)** for review by the Campus Administration.
- If you cannot access Club Chat or club files, verify that your membership status is **Active** (not pending approval).

## 6. Campus Events Calendar & RSVPs / تقويم الفعاليات
- Open **Events Calendar (تقويم الفعاليات)** to view all upcoming university and club events, locations, and times.
- Click **Going (سأحضر)** to RSVP and track events you plan to attend.

## 7. Profile, Major Changes, Language & Theme / الملف الشخصي واللغة والمظهر
- Students can update their bio, avatar, and **Academic Major (التخصص الأكاديمي)** from **My Profile (الملف الشخصي)**, subject to the semester cooldown rule for major changes.
- Switch between **Arabic (العربية)** and **English**, and between **Light / Dark mode**, from the platform header/settings controls.
- Use **Bookmarks** to save helpful posts and study resources for quick access later.
- Notification preferences can be reviewed and customized in your account settings.

## 8. Community Guidelines, Restrictions & Appeals / إرشادات المجتمع والقيود والطعون
- Students can report inappropriate posts, comments, or chat messages using the **Report (إبلاغ)** action.
- Accounts with temporary **Timeouts (Mutes / كتم مؤقت)** or **Read-Only Posting Restrictions (تقييد النشر)** can still view enrolled courses, clubs, and announcements, and can reach Technical Support here to ask questions or submit a reinstatement appeal (طعن أو طلب رفع القيد).
- Only Campus Administrators can manually review moderation decisions, lift active restrictions, or reactivate suspended accounts.

## 9. Technical Troubleshooting & Live Admin Support / حل المشاكل التقنية والدعم المباشر
- Before escalating a technical issue, try these quick checks:
  1. Refresh the browser tab (or hard-refresh to clear stale assets).
  2. Sign out and sign back in to refresh your session token.
  3. Confirm which page/section you are on (Feed, Course Groups, Clubs, Chat, Events, Profile) and note any exact error message displayed.
- For account-specific actions that require human authority—such as lifting a posting restriction, reviewing a moderation appeal, unlocking a suspended account, checking private administrative data, or investigating a confirmed bug after basic troubleshooting—click **Talk to a human (التحدث مع مشرف بشري)** or ask to speak with an administrator to connect directly with a Campus Technical Support Administrator.`;

async function ensureDefaultSupportKnowledgeBase(): Promise<void> {
  supportDb.invalidateCache();
  const trimmedFaq = DEFAULT_CAMPUS_SUPPORT_FAQ.trim();
  const expectedHash = crypto
    .createHash('sha256')
    .update(trimmedFaq, 'utf8')
    .digest('hex');

  const existingDefault = await db.runAsSystem(() =>
    db.query<{ document_id: string; content_hash: string }>(
      `SELECT document_id, content_hash
       FROM support_kb_documents
       WHERE title = $1 AND created_by IS NULL`,
      [DEFAULT_KB_TITLE]
    )
  );

  if (existingDefault.rowCount > 0) {
    const row = existingDefault.rows[0];
    if (row.content_hash === expectedHash) {
      return;
    }
    for (const oldRow of existingDefault.rows) {
      await supportDb.deleteDocument(oldRow.document_id);
    }
  } else {
    const existingKb = await db.runAsSystem(() =>
      db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM support_kb_documents`
      )
    );
    if (Number(existingKb.rows[0]?.count ?? 0) > 0) {
      return;
    }
  }

  const chunks = chunkText(trimmedFaq, 500, 100);
  if (chunks.length > 0) {
    await supportDb.createDocumentWithChunks({
      title: DEFAULT_KB_TITLE,
      sourceType: 'markdown',
      rawContent: trimmedFaq,
      chunkTexts: chunks,
      embeddings: null,
      embeddingModel: 'lexical-bm25',
      createdBy: null,
    });
  }
}

export async function seedDatabase(): Promise<void> {
  await db.init();
  await db.runMigrations();
  supportDb.invalidateCache();

  const useSupabaseAuth = isSupabaseAuthEnabled();

  const existingSeeded = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM users
     WHERE LOWER(university_email) = 'admin@student.um.edu.sa'`
  );
  if (Number(existingSeeded.rows[0]?.count ?? 0) > 0) {
    await ensureDefaultSupportKnowledgeBase();
    return;
  }

  const userIds = useSupabaseAuth
    ? await resolveSupabaseSeedUserIds()
    : {
        admin: SEED_IDS.userAdmin,
        leader: SEED_IDS.userLeader,
        sarah: SEED_IDS.userSarah,
        student: SEED_IDS.userDemoStudent,
      };

  const adminPass = useSupabaseAuth
    ? null
    : await bcrypt.hash('AdminPassword123!', 10);
  const leaderPass = useSupabaseAuth
    ? null
    : await bcrypt.hash('LeaderPassword123!', 10);
  const studentPass = useSupabaseAuth
    ? null
    : await bcrypt.hash('StrongPassword123!', 10);

  await db.withTransaction(async (tx) => {
    // 1. Academic Departments (ensure seeded UUIDs & exact major names)
    await tx.query(
      `INSERT INTO departments (department_id, name, code, description)
       VALUES
         ($1, 'Computer Science', 'CS', 'Department of Computer Science and Artificial Intelligence at Almaarefa University'),
         ($2, 'Information Systems', 'IS', 'Department of Information Systems and Data Analytics at Almaarefa University'),
         ($3, 'Medicine & Surgery (MBBS)', 'MED', 'College of Medicine at Almaarefa University'),
         ($4, 'Doctor of Pharmacy (Pharm.D)', 'PHARM', 'College of Pharmacy at Almaarefa University')
       ON CONFLICT (code) DO UPDATE
         SET name = EXCLUDED.name,
             description = EXCLUDED.description`,
      [
        SEED_IDS.deptCs,
        SEED_IDS.deptIs,
        SEED_IDS.deptMed,
        SEED_IDS.deptPharm,
      ]
    );

    const deptRows = await tx.query<{ department_id: string; code: string }>(
      `SELECT department_id, code FROM departments WHERE code IN ('CS', 'IS')`
    );
    const csDeptId =
      deptRows.rows.find((d) => d.code === 'CS')?.department_id ??
      SEED_IDS.deptCs;
    const isDeptId =
      deptRows.rows.find((d) => d.code === 'IS')?.department_id ??
      SEED_IDS.deptIs;

    // 2. Courses
    await tx.query(
      `INSERT INTO courses (course_id, department_id, course_code, course_name, credit_hours)
       VALUES
         ($1, $4, 'CS312', 'Database Systems', 3),
         ($2, $4, 'CS401', 'Software Engineering & Architecture', 3),
         ($3, $5, 'IS210', 'Systems Analysis and Design', 3)
       ON CONFLICT DO NOTHING`,
      [
        SEED_IDS.courseCs312,
        SEED_IDS.courseCs401,
        SEED_IDS.courseIs210,
        csDeptId,
        isDeptId,
      ]
    );

    const courseRows = await tx.query<{
      course_id: string;
      course_code: string;
    }>(
      `SELECT course_id, course_code FROM courses WHERE course_code IN ('CS312', 'CS401')`
    );
    const cs312CourseId =
      courseRows.rows.find((c) => c.course_code === 'CS312')?.course_id ??
      SEED_IDS.courseCs312;
    const cs401CourseId =
      courseRows.rows.find((c) => c.course_code === 'CS401')?.course_id ??
      SEED_IDS.courseCs401;

    // 3. Users & Profiles
    await tx.query(
      `INSERT INTO users (user_id, university_email, password_hash, role, email_verified, is_verified, is_active)
       VALUES
         ($1, 'admin@student.um.edu.sa', $5, 'ADMIN', TRUE, TRUE, TRUE),
         ($2, 'leader@student.um.edu.sa', $6, 'CLUB_LEADER', TRUE, TRUE, TRUE),
         ($3, 'sarah@student.um.edu.sa', $7, 'STUDENT', TRUE, TRUE, TRUE),
         ($4, 'student@student.um.edu.sa', $7, 'STUDENT', TRUE, TRUE, TRUE)
       ON CONFLICT DO NOTHING`,
      [
        userIds.admin,
        userIds.leader,
        userIds.sarah,
        userIds.student,
        adminPass,
        leaderPass,
        studentPass,
      ]
    );

    const userRows = await tx.query<{
      user_id: string;
      university_email: string;
    }>(
      `SELECT user_id, LOWER(university_email) AS university_email
       FROM users
       WHERE LOWER(university_email) IN (
         'admin@student.um.edu.sa',
         'leader@student.um.edu.sa',
         'sarah@student.um.edu.sa',
         'student@student.um.edu.sa'
       )`
    );
    const userByEmail = new Map(
      userRows.rows.map((u) => [u.university_email, u.user_id])
    );
    const resolvedUserIds = {
      admin: userByEmail.get('admin@student.um.edu.sa') ?? userIds.admin,
      leader: userByEmail.get('leader@student.um.edu.sa') ?? userIds.leader,
      sarah: userByEmail.get('sarah@student.um.edu.sa') ?? userIds.sarah,
      student: userByEmail.get('student@student.um.edu.sa') ?? userIds.student,
    };

    await tx.query(
      `INSERT INTO profiles (user_id, department_id, student_id, full_name, username, avatar_url, bio, academic_year)
       VALUES
         ($1, $5, 'ADMIN-001', 'Campus System Administrator', 'admin_um', NULL, 'Almaarefa Network Platform Governance & Support', 4),
         ($2, $5, '202010111', 'Faisal Al-Otaibi', 'faisal_ai', NULL, 'President of AI & Robotics Club at Almaarefa University.', 4),
         ($3, $5, '202110555', 'Sarah Al-Ghamdi', 'sarah_g', NULL, 'Senior Computer Science student passionate about databases and backend systems.', 4),
         ($4, $5, '202210888', 'Mohammed Al-Qahtani', 'mohammed_cs', NULL, 'Computer Science student at Almaarefa University.', 3)
       ON CONFLICT DO NOTHING`,
      [
        resolvedUserIds.admin,
        resolvedUserIds.leader,
        resolvedUserIds.sarah,
        resolvedUserIds.student,
        csDeptId,
      ]
    );

    for (const uid of [
      resolvedUserIds.admin,
      resolvedUserIds.leader,
      resolvedUserIds.sarah,
      resolvedUserIds.student,
    ]) {
      await notificationsService.ensurePreferences(uid, tx);
    }

    // 4. Class Groups & Memberships
    await tx.query(
      `INSERT INTO class_group (group_id, course_id, created_by, title, semester, academic_year, description, status)
       VALUES
         ($1, $3, $5, 'CS312 - Database Systems (Fall 2026)', 'Fall 2026', 2026, 'Official course community for CS312 Database Systems. Share lecture summaries, SQL labs, and past exam discussions.', 'ACTIVE'),
         ($2, $4, $5, 'CS401 - Software Engineering (Fall 2026)', 'Fall 2026', 2026, 'Official discussion group for Software Engineering & Architecture.', 'ACTIVE')
       ON CONFLICT (group_id) DO NOTHING`,
      [
        SEED_IDS.classGroupCs312,
        SEED_IDS.classGroupCs401,
        cs312CourseId,
        cs401CourseId,
        resolvedUserIds.admin,
      ]
    );

    await tx.query(
      `INSERT INTO class_group_members (group_id, user_id, member_role)
       VALUES
         ($1, $2, 'MEMBER'),
         ($1, $3, 'MEMBER')
       ON CONFLICT (group_id, user_id) DO NOTHING`,
      [SEED_IDS.classGroupCs312, resolvedUserIds.sarah, resolvedUserIds.student]
    );

    // 5. Clubs & Memberships
    await tx.query(
      `INSERT INTO clubs (club_id, created_by, name, category, description, logo_url, status)
       VALUES
         ($1, $3, 'AI & Robotics Club', 'Technology', 'Exploring artificial intelligence, machine learning, and robotics projects at Almaarefa University.', 'https://storage.almaarefa.edu/clubs/ai.png', 'ACTIVE'),
         ($2, $3, 'Cybersecurity & Ethical Hacking Club', 'Technology', 'Hands-on CTF training, network defense workshops, and security awareness on campus.', 'https://storage.almaarefa.edu/clubs/cyber.png', 'ACTIVE')
       ON CONFLICT DO NOTHING`,
      [SEED_IDS.clubAi, SEED_IDS.clubCyber, resolvedUserIds.leader]
    );

    const clubRows = await tx.query<{ club_id: string; name: string }>(
      `SELECT club_id, name FROM clubs
       WHERE name IN ('AI & Robotics Club', 'Cybersecurity & Ethical Hacking Club')`
    );
    const clubAiId =
      clubRows.rows.find((c) => c.name === 'AI & Robotics Club')?.club_id ??
      SEED_IDS.clubAi;
    const clubCyberId =
      clubRows.rows.find(
        (c) => c.name === 'Cybersecurity & Ethical Hacking Club'
      )?.club_id ?? SEED_IDS.clubCyber;

    await tx.query(
      `INSERT INTO club_members (club_id, user_id, member_role, status)
       VALUES
         ($1, $2, 'PRESIDENT', 'ACTIVE'),
         ($1, $3, 'MEMBER', 'ACTIVE'),
         ($4, $2, 'PRESIDENT', 'ACTIVE')
       ON CONFLICT (club_id, user_id) DO NOTHING`,
      [clubAiId, resolvedUserIds.leader, resolvedUserIds.sarah, clubCyberId]
    );

    // 6. Campus Events
    await tx.query(
      `INSERT INTO campus_events (event_id, club_id, created_by, title, description, location, start_time, end_time)
       VALUES
         ($1, $2, $3, 'Introduction to AI & Deep Learning Workshop', 'Interactive session covering AI fundamentals for beginners.', 'Auditorium Hall B', '2026-11-20T10:00:00.000Z', '2026-11-20T12:30:00.000Z')
       ON CONFLICT (event_id) DO NOTHING`,
      [SEED_IDS.eventAiWorkshop, clubAiId, resolvedUserIds.leader]
    );

    await tx.query(
      `INSERT INTO event_rsvps (event_id, user_id, status)
       VALUES ($1, $2, 'GOING')
       ON CONFLICT (event_id, user_id) DO NOTHING`,
      [SEED_IDS.eventAiWorkshop, resolvedUserIds.sarah]
    );

    // 7. Sample Post, Comment & Reaction
    const sampleAttachments = JSON.stringify([
      {
        type: 'DOCUMENT',
        url: 'https://storage.almaarefa.edu/files/syllabus.pdf',
        name: 'CS312_Syllabus.pdf',
        sizeBytes: 204850,
      },
    ]);

    const postInserted = await tx.query<{ post_id: string }>(
      `INSERT INTO posts (post_id, author_id, club_id, class_group_id, post_type, visibility, content, attachments, moderation_status)
       VALUES
         ($1, $2, NULL, $3, 'ACADEMIC', 'CLASS_GROUP', 'Does anyone have the past exam papers for Database Systems (CS312)?', $4::jsonb, 'APPROVED')
       ON CONFLICT (post_id) DO NOTHING
       RETURNING post_id`,
      [
        SEED_IDS.postAcademicCs312,
        resolvedUserIds.sarah,
        SEED_IDS.classGroupCs312,
        sampleAttachments,
      ]
    );

    if (postInserted.rowCount > 0) {
      await tx.query(
        `INSERT INTO course_group_files (group_id, post_id, uploaded_by, file_name, file_url, mime_type, attachment_type, size_bytes)
         VALUES ($1, $2, $3, 'CS312_Syllabus.pdf', 'https://storage.almaarefa.edu/files/syllabus.pdf', 'application/pdf', 'DOCUMENT', 204850)`,
        [
          SEED_IDS.classGroupCs312,
          SEED_IDS.postAcademicCs312,
          resolvedUserIds.sarah,
        ]
      );

      await tx.query(
        `INSERT INTO post_comments (post_id, author_id, content)
         VALUES ($1, $2, 'Yes! I uploaded the Midterm 2025 solutions to the group files.')`,
        [SEED_IDS.postAcademicCs312, resolvedUserIds.student]
      );
    }

    await tx.query(
      `INSERT INTO post_reactions (post_id, user_id, reaction_type)
       VALUES ($1, $2, 'LIKE')
       ON CONFLICT (post_id, user_id) DO NOTHING`,
      [SEED_IDS.postAcademicCs312, resolvedUserIds.student]
    );

    await tx.query(
      `INSERT INTO posts (post_id, author_id, club_id, class_group_id, post_type, visibility, content, attachments, moderation_status)
       VALUES
         ($1, $2, NULL, NULL, 'GENERAL', 'PUBLIC', 'Welcome to the semester on Almaarefa Network! Verified @student.um.edu.sa students can collaborate in course groups, share study files, and explore campus events.', '[]'::jsonb, 'APPROVED'),
         ($3, $4, $5, NULL, 'CLUB_EVENT', 'CLUB', 'Registration is now open for the AI & Robotics Club Deep Learning Workshop in Auditorium Hall B. Mark yourself as Going on the Events Calendar!', '[]'::jsonb, 'APPROVED')
       ON CONFLICT (post_id) DO NOTHING`,
      [
        SEED_IDS.postCampusWelcome,
        resolvedUserIds.admin,
        SEED_IDS.postClubAiEvent,
        resolvedUserIds.leader,
        clubAiId,
      ]
    );

    // 8. Seed initial social follower links
    await tx.query(
      `INSERT INTO user_followers (follower_id, following_id)
       VALUES
         ($1, $2),
         ($1, $3),
         ($2, $1)
       ON CONFLICT (follower_id, following_id) DO NOTHING`,
      [resolvedUserIds.student, resolvedUserIds.sarah, resolvedUserIds.leader]
    );
  });

  await ensureDefaultSupportKnowledgeBase();
}

// Allow direct CLI execution (`npm run db:seed`)
const currentFilePath = fileURLToPath(import.meta.url);
if (
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() === currentFilePath.toLowerCase()
) {
  seedDatabase()
    .then(async () => {
      console.log('Database seeded successfully.');
      await db.close();
    })
    .catch(async (err) => {
      console.error('Database seed failed:', err);
      await db.close();
      process.exit(1);
    });
}
