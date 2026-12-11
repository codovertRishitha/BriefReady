import { Router } from 'express';
import { getMe, login, logout, register } from '../controllers/authController';
import { requireAuth } from '../middleware/auth';
import { createAuthRateLimiter } from '../middleware/rateLimit';
import { validateBody } from '../middleware/validate';
import { loginSchema, registerSchema } from '../schemas/authSchemas';

const router = Router();
const authRateLimit = createAuthRateLimiter();

router.post('/register', authRateLimit, validateBody(registerSchema), register);
router.post('/login', authRateLimit, validateBody(loginSchema), login);
router.post('/logout', logout);
router.get('/me', requireAuth, getMe);

export default router;
