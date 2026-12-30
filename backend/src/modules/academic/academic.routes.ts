import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../../config/db.js';
import {
  authenticate,
  authorize,
  optionalAuthenticate,
  requireCanWrite,
} from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import {
  parsePaginationParams,
  sendCreated,
  sendPaginated,
  sendSuccess,
} from '../../utils/response.js';
import { ClassGroupStatus } from '../../../../shared/types/index.js';
import {
  MASTER_COURSE_CATALOG,
  cleanCourseCode,
  normalizeCourseCode,
  resolveDepartmentCodeForCourseCode,
} from './course-catalog.js';

export const departmentsRouter = Router();
export const coursesRouter = Router();
export const classGroupsRouter = Router();

const createDepartmentSchema = z.object({
  name: z.string().trim().min(2).max(150),
  code: z.string().trim().min(2).max(20).toUpperCase(),
  description: z.string().max(1000).optional().nullable(),
});

const createCourseSchema = z.object({
  departmentId: z.string().uuid('Department ID must be a valid UUID'),
  courseCode: z.string().trim().min(2).max(50).toUpperCase(),
  courseName: z.string().trim().min(2).max(150),
  creditHours: z.number().int().min(1).max(12).default(3),
});

const createClassGroupSchema = z
  .object({
    courseId: z.string().uuid('Course ID must be a valid UUID').optional(),
    courseCode: z.string().trim().min(2).max(50).optional(),
    courseName: z.string().trim().min(2).max(150).optional(),
    title: z.string().trim().min(2).max(150),
    semester: z.string().trim().min(2).max(50),
    academicYear: z.number().int().min(2020).max(2100),
    description: z.string().max(2000).optional().nullable(),
  })
  .refine((d) => Boolean(d.courseId || d.courseCode), {
    message: 'Either courseId or courseCode is required.',
    path: ['courseId'],
  });

const createCourseGroupRequestSchema = z.object({
  courseCode: z
    .string({ required_error: 'Course code is required' })
    .trim()
    .min(2, 'Course code must be at least 2 characters')
    .max(50, 'Course code cannot exceed 50 characters')
    .regex(
      /^[A-Za-z0-9][A-Za-z0-9\s-]{1,49}$/,
      'Course code may only contain letters, numbers, spaces, and hyphens'
    ),
  courseName: z
    .string({ required_error: 'Course name is required' })
    .trim()
    .min(2, 'Course name must be at least 2 characters')
    .max(150, 'Course name cannot exceed 150 characters'),
  isCustomCourse: z.boolean().default(false),
  description: z.string().trim().max(1000).optional().nullable(),
});

// ============================================================================
// DEPARTMENTS (/api/v1/departments)
// ============================================================================

departmentsRouter.get(
  '/',
  optionalAuthenticate,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await db.query<{
        department_id: string;
        name: string;
        code: string;
        description: string | null;
        created_at: Date | string;
      }>(
        `SELECT department_id, name, code, description, created_at
         FROM departments
         ORDER BY name ASC`
      );

      const departments = result.rows.map((d) => ({
        departmentId: d.department_id,
        name: d.name,
        code: d.code,
        description: d.description,
        createdAt: new Date(d.created_at).toISOString(),
      }));

      return sendSuccess(res, departments);
    } catch (err) {
      next(err);
    }
  }
);

departmentsRouter.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate({ body: createDepartmentSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name, code, description } = req.body;
      const inserted = await db.query<{
        department_id: string;
        name: string;
        code: string;
        description: string | null;
        created_at: Date | string;
      }>(
        `INSERT INTO departments (name, code, description)
         VALUES ($1, $2, $3)
         RETURNING department_id, name, code, description, created_at`,
        [name, code, description ?? null]
      );

      const d = inserted.rows[0];
      return sendCreated(res, {
        departmentId: d.department_id,
        name: d.name,
        code: d.code,
        description: d.description,
        createdAt: new Date(d.created_at).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// COURSES (/api/v1/courses)
// ============================================================================

coursesRouter.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const departmentId = (req.query.departmentId ||
        req.query.department_id) as string | undefined;
      const search = (req.query.search as string | undefined)?.trim();

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (departmentId) {
        params.push(departmentId);
        conditions.push(`c.department_id = $${params.length}`);
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(c.course_code ILIKE $${params.length} OR c.course_name ILIKE $${params.length})`
        );
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const result = await db.query<{
        course_id: string;
        department_id: string;
        department_name: string;
        department_code: string;
        course_code: string;
        course_name: string;
        credit_hours: number;
        created_at: Date | string;
      }>(
        `SELECT c.course_id, c.department_id,
                d.name AS department_name, d.code AS department_code,
                c.course_code, c.course_name, c.credit_hours, c.created_at
         FROM courses c
         INNER JOIN departments d ON d.department_id = c.department_id
         ${whereSql}
         ORDER BY c.course_code ASC`,
        params
      );

      const courses = result.rows.map((c) => ({
        courseId: c.course_id,
        departmentId: c.department_id,
        departmentName: c.department_name,
        departmentCode: c.department_code,
        courseCode: c.course_code,
        courseName: c.course_name,
        creditHours: c.credit_hours,
        createdAt: new Date(c.created_at).toISOString(),
      }));

      return sendSuccess(res, courses);
    } catch (err) {
      next(err);
    }
  }
);

coursesRouter.post(
  '/',
  authenticate,
  authorize('ADMIN', 'FACULTY'),
  validate({ body: createCourseSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { departmentId, courseCode, courseName, creditHours } = req.body;

      const deptCheck = await db.query(
        'SELECT department_id FROM departments WHERE department_id = $1',
        [departmentId]
      );
      if (deptCheck.rowCount === 0) {
        throw new ValidationError('Department does not exist.', [
          { field: 'departmentId', issue: 'Department ID not found' },
        ]);
      }

      const inserted = await db.query<{
        course_id: string;
        department_id: string;
        course_code: string;
        course_name: string;
        credit_hours: number;
        created_at: Date | string;
      }>(
        `INSERT INTO courses (department_id, course_code, course_name, credit_hours)
         VALUES ($1, $2, $3, $4)
         RETURNING course_id, department_id, course_code, course_name, credit_hours, created_at`,
        [departmentId, courseCode, courseName, creditHours]
      );

      const c = inserted.rows[0];
      return sendCreated(res, {
        courseId: c.course_id,
        departmentId: c.department_id,
        courseCode: c.course_code,
        courseName: c.course_name,
        creditHours: c.credit_hours,
        createdAt: new Date(c.created_at).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// CLASS GROUPS (/api/v1/class-groups)
// ============================================================================

classGroupsRouter.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );

      const courseId = (req.query.courseId || req.query.course_id) as
        | string
        | undefined;
      const departmentId = (req.query.departmentId ||
        req.query.department_id) as string | undefined;
      const semester = (req.query.semester as string | undefined)?.trim();
      const academicYearRaw =
        req.query.academicYear || req.query.academic_year;
      const search = (req.query.search as string | undefined)?.trim();
      const joinedOnly =
        String(
          req.query.joinedOnly || req.query.joined_only || ''
        ).toLowerCase() === 'true';

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (courseId) {
        params.push(courseId);
        conditions.push(`cg.course_id = $${params.length}`);
      }

      if (departmentId) {
        params.push(departmentId);
        conditions.push(`c.department_id = $${params.length}`);
      }

      if (semester) {
        params.push(semester);
        conditions.push(`LOWER(cg.semester) = LOWER($${params.length})`);
      }

      if (academicYearRaw !== undefined && academicYearRaw !== '') {
        const parsedYear = Number(academicYearRaw);
        if (
          !Number.isInteger(parsedYear) ||
          parsedYear < 2000 ||
          parsedYear > 2100
        ) {
          throw new ValidationError('Invalid academicYear parameter.', [
            { field: 'academicYear', issue: 'Must be a valid integer year' },
          ]);
        }
        params.push(parsedYear);
        conditions.push(`cg.academic_year = $${params.length}`);
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(cg.title ILIKE $${params.length} OR c.course_code ILIKE $${params.length} OR c.course_name ILIKE $${params.length})`
        );
      }

      if (joinedOnly) {
        params.push(userId);
        conditions.push(
          `EXISTS (SELECT 1 FROM class_group_members cgm WHERE cgm.group_id = cg.group_id AND cgm.user_id = $${params.length})`
        );
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM class_group cg
         INNER JOIN courses c ON c.course_id = cg.course_id
         ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const userIdParamIdx = params.length + 1;
      const limitParamIdx = params.length + 2;
      const offsetParamIdx = params.length + 3;

      const listRes = await db.query<{
        group_id: string;
        course_id: string;
        course_code: string;
        course_name: string;
        title: string;
        semester: string;
        academic_year: number;
        description: string | null;
        status: ClassGroupStatus;
        created_at: Date | string;
        updated_at: Date | string;
        members_count: string;
        files_count: string;
        is_member: boolean;
      }>(
        `SELECT cg.group_id, cg.course_id,
                c.course_code, c.course_name,
                cg.title, cg.semester, cg.academic_year, cg.description, cg.status,
                cg.created_at, cg.updated_at,
                (SELECT COUNT(*)::text FROM class_group_members m WHERE m.group_id = cg.group_id) AS members_count,
                (SELECT COUNT(*)::text
                 FROM course_group_files f
                 INNER JOIN posts p ON p.post_id = f.post_id
                 WHERE f.group_id = cg.group_id AND p.is_deleted = FALSE AND p.moderation_status = 'APPROVED') AS files_count,
                EXISTS (
                  SELECT 1 FROM class_group_members m2
                  WHERE m2.group_id = cg.group_id AND m2.user_id = $${userIdParamIdx}
                ) AS is_member
         FROM class_group cg
         INNER JOIN courses c ON c.course_id = cg.course_id
         ${whereSql}
         ORDER BY c.course_code ASC, cg.created_at DESC
         LIMIT $${limitParamIdx} OFFSET $${offsetParamIdx}`,
        [...params, userId, limit, offset]
      );

      const groups = listRes.rows.map((g) => ({
        groupId: g.group_id,
        courseId: g.course_id,
        courseCode: g.course_code,
        courseName: g.course_name,
        title: g.title,
        semester: g.semester,
        academicYear: g.academic_year,
        description: g.description,
        status: g.status,
        membersCount: Number(g.members_count ?? 0),
        filesCount: Number(g.files_count ?? 0),
        isMember: Boolean(g.is_member),
        createdAt: new Date(g.created_at).toISOString(),
        updatedAt: new Date(g.updated_at).toISOString(),
      }));

      return sendPaginated(res, groups, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/class-groups/catalog
classGroupsRouter.get(
  '/catalog',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const search = (req.query.search as string | undefined)?.trim() || '';
      const searchLower = search.toLowerCase();
      const searchNormalized = normalizeCourseCode(search);

      const { existingGroups, pendingCodes } = await db.runAsSystem(async () => {
        const [groupsRes, pendingRes] = await Promise.all([
          db.query<{
            group_id: string;
            course_code: string;
            course_name: string;
            title: string;
          }>(
            `SELECT cg.group_id, c.course_code, c.course_name, cg.title
             FROM class_group cg
             INNER JOIN courses c ON c.course_id = cg.course_id
             WHERE cg.status = 'ACTIVE'
             ORDER BY cg.created_at DESC`
          ),
          db.query<{ normalized_course_code: string }>(
            `SELECT normalized_course_code
             FROM course_group_requests
             WHERE status = 'PENDING'`
          ),
        ]);

        return {
          existingGroups: groupsRes.rows,
          pendingCodes: new Set(
            pendingRes.rows.map((r) => r.normalized_course_code)
          ),
        };
      });

      const groupByNormalizedCode = new Map<
        string,
        { groupId: string; title: string }
      >();
      for (const g of existingGroups) {
        const key = normalizeCourseCode(g.course_code);
        if (key && !groupByNormalizedCode.has(key)) {
          groupByNormalizedCode.set(key, {
            groupId: g.group_id,
            title: g.title || `${g.course_code} - ${g.course_name}`,
          });
        }
      }

      const filtered = MASTER_COURSE_CATALOG.filter((item) => {
        if (!search) return true;
        return (
          item.code.toLowerCase().includes(searchLower) ||
          item.name.toLowerCase().includes(searchLower) ||
          item.label.toLowerCase().includes(searchLower) ||
          (searchNormalized.length > 0 &&
            item.normalizedCode.includes(searchNormalized))
        );
      });

      const annotated = filtered.map((item) => {
        const existing = groupByNormalizedCode.get(item.normalizedCode);
        return {
          code: item.code,
          name: item.name,
          normalizedCode: item.normalizedCode,
          label: item.label,
          existsInSystem: Boolean(existing),
          existingGroupId: existing?.groupId ?? null,
          existingGroupTitle: existing?.title ?? null,
          hasPendingRequest: !existing && pendingCodes.has(item.normalizedCode),
        };
      });

      return sendSuccess(res, annotated);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/class-groups/requests
classGroupsRouter.post(
  '/requests',
  authenticate,
  requireCanWrite,
  validate({ body: createCourseGroupRequestSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const formattedCode = cleanCourseCode(req.body.courseCode);
      const normalizedCode = normalizeCourseCode(formattedCode);
      const courseName = String(req.body.courseName).trim();
      const isCustomCourse = Boolean(req.body.isCustomCourse);
      const description =
        typeof req.body.description === 'string' && req.body.description.trim()
          ? req.body.description.trim()
          : null;

      if (normalizedCode.length < 2) {
        throw new ValidationError('Course code must contain at least 2 letters or numbers.', [
          {
            field: 'courseCode',
            issue: 'Course code must contain at least 2 alphanumeric characters',
          },
        ]);
      }

      const duplicate = await db.runAsSystem(async () => {
        const existingGroupRes = await db.query<{
          group_id: string;
          course_code: string;
          course_name: string;
          title: string;
        }>(
          `SELECT cg.group_id, c.course_code, c.course_name, cg.title
           FROM class_group cg
           INNER JOIN courses c ON c.course_id = cg.course_id
           WHERE REGEXP_REPLACE(UPPER(c.course_code), '[^A-Z0-9]', '', 'g') = $1
           LIMIT 1`,
          [normalizedCode]
        );
        if (existingGroupRes.rowCount > 0) {
          return { kind: 'GROUP' as const, row: existingGroupRes.rows[0] };
        }

        const existingReqRes = await db.query<{
          request_id: string;
          course_code: string;
          course_name: string;
        }>(
          `SELECT request_id, course_code, course_name
           FROM course_group_requests
           WHERE normalized_course_code = $1 AND status = 'PENDING'
           LIMIT 1`,
          [normalizedCode]
        );
        if (existingReqRes.rowCount > 0) {
          return { kind: 'PENDING' as const, row: existingReqRes.rows[0] };
        }

        return null;
      });

      if (duplicate?.kind === 'GROUP') {
        const ex = duplicate.row;
        throw new ConflictError(
          `The course group "${ex.course_code} - ${ex.course_name}" is already in the system.`,
          [
            {
              field: 'courseCode',
              issue: 'This course group already exists on the platform.',
            },
          ],
          'COURSE_GROUP_ALREADY_EXISTS'
        );
      }

      if (duplicate?.kind === 'PENDING') {
        const ex = duplicate.row;
        throw new ConflictError(
          `A request to add "${ex.course_code} - ${ex.course_name}" is already pending review.`,
          [
            {
              field: 'courseCode',
              issue: 'A pending request for this course group already exists.',
            },
          ],
          'COURSE_GROUP_REQUEST_PENDING'
        );
      }

      let inserted;
      try {
        inserted = await db.query<{
          request_id: string;
          requested_by: string;
          course_code: string;
          normalized_course_code: string;
          course_name: string;
          is_custom_course: boolean;
          description: string | null;
          status: string;
          reviewed_by: string | null;
          review_note: string | null;
          created_group_id: string | null;
          submitted_at: Date | string;
          reviewed_at: Date | string | null;
        }>(
          `INSERT INTO course_group_requests (
             requested_by, course_code, normalized_course_code,
             course_name, is_custom_course, description, status
           )
           VALUES ($1, $2, $3, $4, $5, $6, 'PENDING')
           RETURNING request_id, requested_by, course_code, normalized_course_code,
                     course_name, is_custom_course, description, status,
                     reviewed_by, review_note, created_group_id, submitted_at, reviewed_at`,
          [
            userId,
            formattedCode,
            normalizedCode,
            courseName,
            isCustomCourse,
            description,
          ]
        );
      } catch (insertErr: unknown) {
        const pgErr = insertErr as { code?: string; constraint?: string };
        if (pgErr?.code === '23505') {
          throw new ConflictError(
            `A request to add "${formattedCode} - ${courseName}" is already pending review.`,
            [
              {
                field: 'courseCode',
                issue: 'A pending request for this course group already exists.',
              },
            ],
            'COURSE_GROUP_REQUEST_PENDING'
          );
        }
        throw insertErr;
      }

      const r = inserted.rows[0];
      return sendCreated(
        res,
        {
          requestId: r.request_id,
          requestedBy: r.requested_by,
          courseCode: r.course_code,
          normalizedCourseCode: r.normalized_course_code,
          courseName: r.course_name,
          isCustomCourse: Boolean(r.is_custom_course),
          description: r.description,
          status: r.status,
          reviewedBy: r.reviewed_by,
          reviewNote: r.review_note,
          createdGroupId: r.created_group_id,
          submittedAt: new Date(r.submitted_at).toISOString(),
          reviewedAt: r.reviewed_at
            ? new Date(r.reviewed_at).toISOString()
            : null,
        },
        'Course group request submitted for admin review.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/class-groups/requests/me
classGroupsRouter.get(
  '/requests/me',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await db.query<{
        request_id: string;
        requested_by: string;
        course_code: string;
        normalized_course_code: string;
        course_name: string;
        is_custom_course: boolean;
        description: string | null;
        status: string;
        reviewed_by: string | null;
        review_note: string | null;
        created_group_id: string | null;
        submitted_at: Date | string;
        reviewed_at: Date | string | null;
      }>(
        `SELECT request_id, requested_by, course_code, normalized_course_code,
                course_name, is_custom_course, description, status,
                reviewed_by, review_note, created_group_id, submitted_at, reviewed_at
         FROM course_group_requests
         WHERE requested_by = $1
         ORDER BY submitted_at DESC`,
        [req.user!.userId]
      );

      const items = result.rows.map((r) => ({
        requestId: r.request_id,
        requestedBy: r.requested_by,
        courseCode: r.course_code,
        normalizedCourseCode: r.normalized_course_code,
        courseName: r.course_name,
        isCustomCourse: Boolean(r.is_custom_course),
        description: r.description,
        status: r.status,
        reviewedBy: r.reviewed_by,
        reviewNote: r.review_note,
        createdGroupId: r.created_group_id,
        submittedAt: new Date(r.submitted_at).toISOString(),
        reviewedAt: r.reviewed_at
          ? new Date(r.reviewed_at).toISOString()
          : null,
      }));

      return sendSuccess(res, items);
    } catch (err) {
      next(err);
    }
  }
);

classGroupsRouter.get(
  '/:groupId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { groupId } = req.params;
      const userId = req.user!.userId;

      const resGroup = await db.query<{
        group_id: string;
        course_id: string;
        course_code: string;
        course_name: string;
        title: string;
        semester: string;
        academic_year: number;
        description: string | null;
        status: ClassGroupStatus;
        created_at: Date | string;
        updated_at: Date | string;
        members_count: string;
        files_count: string;
        is_member: boolean;
      }>(
        `SELECT cg.group_id, cg.course_id,
                c.course_code, c.course_name,
                cg.title, cg.semester, cg.academic_year, cg.description, cg.status,
                cg.created_at, cg.updated_at,
                (SELECT COUNT(*)::text FROM class_group_members m WHERE m.group_id = cg.group_id) AS members_count,
                (SELECT COUNT(*)::text
                 FROM course_group_files f
                 INNER JOIN posts p ON p.post_id = f.post_id
                 WHERE f.group_id = cg.group_id AND p.is_deleted = FALSE AND p.moderation_status = 'APPROVED') AS files_count,
                EXISTS (
                  SELECT 1 FROM class_group_members m2
                  WHERE m2.group_id = cg.group_id AND m2.user_id = $2
                ) AS is_member
         FROM class_group cg
         INNER JOIN courses c ON c.course_id = cg.course_id
         WHERE cg.group_id = $1`,
        [groupId, userId]
      );

      if (resGroup.rowCount === 0) {
        throw new NotFoundError('Class group not found.');
      }

      const g = resGroup.rows[0];
      return sendSuccess(res, {
        groupId: g.group_id,
        courseId: g.course_id,
        courseCode: g.course_code,
        courseName: g.course_name,
        title: g.title,
        semester: g.semester,
        academicYear: g.academic_year,
        description: g.description,
        status: g.status,
        membersCount: Number(g.members_count ?? 0),
        filesCount: Number(g.files_count ?? 0),
        isMember: Boolean(g.is_member),
        createdAt: new Date(g.created_at).toISOString(),
        updatedAt: new Date(g.updated_at).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

classGroupsRouter.post(
  '/',
  authenticate,
  authorize('ADMIN', 'FACULTY'),
  validate({ body: createClassGroupSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const {
        courseId: rawCourseId,
        courseCode: rawCourseCode,
        courseName: rawCourseName,
        title,
        semester,
        academicYear,
        description,
      } = req.body;

      const created = await db.withTransaction(async (tx) => {
        let course: {
          course_id: string;
          course_code: string;
          course_name: string;
        };

        if (rawCourseId) {
          const courseRes = await tx.query<{
            course_id: string;
            course_code: string;
            course_name: string;
          }>(
            'SELECT course_id, course_code, course_name FROM courses WHERE course_id = $1',
            [rawCourseId]
          );
          if (courseRes.rowCount === 0) {
            throw new ValidationError('Course does not exist.', [
              { field: 'courseId', issue: 'Course ID not found' },
            ]);
          }
          course = courseRes.rows[0];
        } else {
          const formattedCode = cleanCourseCode(rawCourseCode);
          const normCode = normalizeCourseCode(formattedCode);
          if (normCode.length < 2) {
            throw new ValidationError(
              'Course code must contain at least 2 letters or numbers.',
              [{ field: 'courseCode', issue: 'Invalid course code' }]
            );
          }

          const existingCourse = await tx.query<{
            course_id: string;
            course_code: string;
            course_name: string;
          }>(
            `SELECT course_id, course_code, course_name
             FROM courses
             WHERE REGEXP_REPLACE(UPPER(course_code), '[^A-Z0-9]', '', 'g') = $1
             LIMIT 1`,
            [normCode]
          );

          if (existingCourse.rowCount > 0) {
            course = existingCourse.rows[0];
          } else {
            const catalogMatch = MASTER_COURSE_CATALOG.find(
              (item) => item.normalizedCode === normCode
            );
            const resolvedName =
              (typeof rawCourseName === 'string' && rawCourseName.trim()) ||
              catalogMatch?.name ||
              '';
            if (resolvedName.length < 2) {
              throw new ValidationError(
                'Course name is required when adding a new course.',
                [{ field: 'courseName', issue: 'Course name is required' }]
              );
            }

            const deptCode = resolveDepartmentCodeForCourseCode(formattedCode);
            const mappedDept = await tx.query<{ department_id: string }>(
              'SELECT department_id FROM departments WHERE UPPER(code) = UPPER($1) LIMIT 1',
              [deptCode]
            );
            let resolvedDeptId = mappedDept.rows[0]?.department_id ?? null;
            if (!resolvedDeptId) {
              const fallbackDept = await tx.query<{ department_id: string }>(
                'SELECT department_id FROM departments ORDER BY name ASC LIMIT 1'
              );
              resolvedDeptId = fallbackDept.rows[0]?.department_id ?? null;
            }
            if (!resolvedDeptId) {
              throw new ValidationError(
                'No academic department is available to assign this course.'
              );
            }

            const insertedCourse = await tx.query<{
              course_id: string;
              course_code: string;
              course_name: string;
            }>(
              `INSERT INTO courses (department_id, course_code, course_name, credit_hours)
               VALUES ($1, $2, $3, 3)
               RETURNING course_id, course_code, course_name`,
              [resolvedDeptId, catalogMatch?.code || formattedCode, resolvedName]
            );
            course = insertedCourse.rows[0];
          }
        }

        const inserted = await tx.query<{
          group_id: string;
          course_id: string;
          title: string;
          semester: string;
          academic_year: number;
          description: string | null;
          status: ClassGroupStatus;
          created_at: Date | string;
          updated_at: Date | string;
        }>(
          `INSERT INTO class_group (course_id, created_by, title, semester, academic_year, description, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE')
           RETURNING group_id, course_id, title, semester, academic_year, description, status, created_at, updated_at`,
          [
            course.course_id,
            req.user!.userId,
            title,
            semester,
            academicYear,
            description ?? null,
          ]
        );

        return { g: inserted.rows[0], c: course };
      });

      const { g, c } = created;
      return sendCreated(res, {
        groupId: g.group_id,
        courseId: g.course_id,
        courseCode: c.course_code,
        courseName: c.course_name,
        title: g.title,
        semester: g.semester,
        academicYear: g.academic_year,
        description: g.description,
        status: g.status,
        membersCount: 0,
        isMember: false,
        createdAt: new Date(g.created_at).toISOString(),
        updatedAt: new Date(g.updated_at).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/class-groups/:groupId/join
classGroupsRouter.post(
  '/:groupId/join',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { groupId } = req.params;
      const userId = req.user!.userId;

      const groupCheck = await db.query<{
        group_id: string;
        status: ClassGroupStatus;
      }>('SELECT group_id, status FROM class_group WHERE group_id = $1', [
        groupId,
      ]);

      if (groupCheck.rowCount === 0) {
        throw new NotFoundError('Class group not found.');
      }

      if (groupCheck.rows[0].status !== 'ACTIVE') {
        throw new ConflictError('Cannot join an archived class group.');
      }

      const existing = await db.query<{
        membership_id: string;
        member_role: string;
        joined_at: Date | string;
      }>(
        `SELECT membership_id, member_role, joined_at
         FROM class_group_members
         WHERE group_id = $1 AND user_id = $2`,
        [groupId, userId]
      );

      if (existing.rowCount > 0) {
        const ex = existing.rows[0];
        return sendSuccess(
          res,
          {
            membershipId: ex.membership_id,
            groupId,
            userId,
            memberRole: ex.member_role,
            joinedAt: new Date(ex.joined_at).toISOString(),
          },
          200,
          'Successfully joined class group.'
        );
      }

      const inserted = await db.query<{
        membership_id: string;
        group_id: string;
        user_id: string;
        member_role: string;
        joined_at: Date | string;
      }>(
        `INSERT INTO class_group_members (group_id, user_id, member_role)
         VALUES ($1, $2, 'MEMBER')
         RETURNING membership_id, group_id, user_id, member_role, joined_at`,
        [groupId, userId]
      );

      const m = inserted.rows[0];
      return sendSuccess(
        res,
        {
          membershipId: m.membership_id,
          groupId: m.group_id,
          userId: m.user_id,
          memberRole: m.member_role,
          joinedAt: new Date(m.joined_at).toISOString(),
        },
        200,
        'Successfully joined class group.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// Leave class group (supports both DELETE and POST /api/v1/class-groups/:groupId/leave)
const leaveClassGroupHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { groupId } = req.params;
    const userId = req.user!.userId;

    const deleted = await db.query(
      `DELETE FROM class_group_members
       WHERE group_id = $1 AND user_id = $2
       RETURNING membership_id`,
      [groupId, userId]
    );

    if (deleted.rowCount === 0) {
      throw new NotFoundError('You are not a member of this class group.');
    }

    return sendSuccess(
      res,
      { groupId, left: true },
      200,
      'Successfully left class group.'
    );
  } catch (err) {
    next(err);
  }
};

classGroupsRouter.delete(
  '/:groupId/leave',
  authenticate,
  leaveClassGroupHandler
);
classGroupsRouter.post('/:groupId/leave', authenticate, leaveClassGroupHandler);

// GET /api/v1/class-groups/:groupId/members
classGroupsRouter.get(
  '/:groupId/members',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { groupId } = req.params;
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        30
      );

      const groupCheck = await db.query(
        'SELECT group_id FROM class_group WHERE group_id = $1',
        [groupId]
      );
      if (groupCheck.rowCount === 0) {
        throw new NotFoundError('Class group not found.');
      }

      const countRes = await db.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM class_group_members WHERE group_id = $1',
        [groupId]
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const listRes = await db.query<{
        membership_id: string;
        group_id: string;
        user_id: string;
        member_role: string;
        joined_at: Date | string;
        full_name: string;
        username: string;
        avatar_url: string | null;
        department_code: string | null;
        is_verified: boolean;
      }>(
        `SELECT m.membership_id, m.group_id, m.user_id, m.member_role, m.joined_at,
                p.full_name, p.username, p.avatar_url,
                d.code AS department_code,
                u.is_verified
         FROM class_group_members m
         INNER JOIN users u ON u.user_id = m.user_id
         INNER JOIN profiles p ON p.user_id = m.user_id
         LEFT JOIN departments d ON d.department_id = p.department_id
         WHERE m.group_id = $1
         ORDER BY m.joined_at ASC
         LIMIT $2 OFFSET $3`,
        [groupId, limit, offset]
      );

      const members = listRes.rows.map((m) => ({
        membershipId: m.membership_id,
        groupId: m.group_id,
        userId: m.user_id,
        fullName: m.full_name,
        username: m.username,
        avatarUrl: m.avatar_url,
        departmentCode: m.department_code,
        isVerified: m.is_verified,
        memberRole: m.member_role,
        joinedAt: new Date(m.joined_at).toISOString(),
      }));

      return sendPaginated(res, members, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/class-groups/:groupId/files
classGroupsRouter.get(
  '/:groupId/files',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { groupId } = req.params;
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        30
      );
      const search = (req.query.search as string | undefined)?.trim();
      const type = ((req.query.type as string | undefined) || 'all')
        .trim()
        .toLowerCase();

      const groupCheck = await db.query(
        'SELECT group_id FROM class_group WHERE group_id = $1',
        [groupId]
      );
      if (groupCheck.rowCount === 0) {
        throw new NotFoundError('Class group not found.');
      }

      const conditions: string[] = [
        'f.group_id = $1',
        'p.is_deleted = FALSE',
        "p.moderation_status = 'APPROVED'",
      ];
      const params: unknown[] = [groupId];

      if (type === 'pdf') {
        conditions.push(
          `(f.mime_type = 'application/pdf' OR LOWER(f.file_name) LIKE '%.pdf')`
        );
      } else if (type === 'image') {
        conditions.push(`f.attachment_type = 'IMAGE'`);
      } else if (type === 'document') {
        conditions.push(`f.attachment_type = 'DOCUMENT'`);
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(f.file_name ILIKE $${params.length} OR f.mime_type ILIKE $${params.length} OR pr.full_name ILIKE $${params.length})`
        );
      }

      const whereSql = `WHERE ${conditions.join(' AND ')}`;

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM course_group_files f
         INNER JOIN posts p ON p.post_id = f.post_id
         INNER JOIN profiles pr ON pr.user_id = f.uploaded_by
         ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        file_id: string;
        group_id: string;
        post_id: string;
        file_name: string;
        file_url: string;
        mime_type: string;
        attachment_type: 'IMAGE' | 'DOCUMENT';
        size_bytes: string | number;
        created_at: Date | string;
        uploaded_by: string;
        uploader_full_name: string;
        uploader_username: string;
        uploader_avatar_url: string | null;
        uploader_department_code: string | null;
        post_content: string;
      }>(
        `SELECT f.file_id, f.group_id, f.post_id, f.file_name, f.file_url,
                f.mime_type, f.attachment_type, f.size_bytes, f.created_at,
                f.uploaded_by,
                pr.full_name AS uploader_full_name,
                pr.username AS uploader_username,
                pr.avatar_url AS uploader_avatar_url,
                d.code AS uploader_department_code,
                p.content AS post_content
         FROM course_group_files f
         INNER JOIN posts p ON p.post_id = f.post_id
         INNER JOIN profiles pr ON pr.user_id = f.uploaded_by
         LEFT JOIN departments d ON d.department_id = pr.department_id
         ${whereSql}
         ORDER BY f.created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const files = listRes.rows.map((f) => ({
        fileId: f.file_id,
        groupId: f.group_id,
        postId: f.post_id,
        fileName: f.file_name,
        fileUrl: f.file_url,
        mimeType: f.mime_type,
        attachmentType: f.attachment_type,
        sizeBytes: Number(f.size_bytes ?? 0),
        uploadedAt: new Date(f.created_at).toISOString(),
        uploader: {
          userId: f.uploaded_by,
          fullName: f.uploader_full_name,
          username: f.uploader_username,
          avatarUrl: f.uploader_avatar_url,
          departmentCode: f.uploader_department_code,
        },
        postPreview: (f.post_content || '').slice(0, 140),
      }));

      return sendPaginated(res, files, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

