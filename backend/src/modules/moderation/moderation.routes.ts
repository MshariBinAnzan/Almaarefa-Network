import { Router } from 'express';
import { authenticate, authorize } from '../../middlewares/auth.js';
import { reportsRouter } from './moderation-student-reports.routes.js';
import { adminReportsRouter } from './moderation-reports.routes.js';
import { adminReportActionsRouter } from './moderation-report-actions.routes.js';
import { adminDeletedPostsRouter } from './moderation-deleted-posts.routes.js';
import { adminChatReportsRouter } from './moderation-chat.routes.js';
import { adminUsersRouter } from './moderation-users.routes.js';
import { adminGovernanceRouter } from './moderation-governance.routes.js';

export { reportsRouter };

export const adminRouter = Router();

adminRouter.use(authenticate, authorize('ADMIN'));
adminRouter.use(adminReportsRouter);
adminRouter.use(adminReportActionsRouter);
adminRouter.use(adminDeletedPostsRouter);
adminRouter.use(adminChatReportsRouter);
adminRouter.use(adminUsersRouter);
adminRouter.use(adminGovernanceRouter);
