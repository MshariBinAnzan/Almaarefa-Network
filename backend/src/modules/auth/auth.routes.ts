import { Router } from 'express';
import { authSessionRouter } from './auth-session.routes.js';
import { authRecoveryRouter } from './auth-recovery.routes.js';
import { authAccountRouter } from './auth-account.routes.js';

const router = Router();

router.use(authSessionRouter);
router.use(authRecoveryRouter);
router.use(authAccountRouter);

export default router;
