import { Router } from 'express';
import { createDemoSession, resetDemoSession } from '../controllers/demoController';
import { requireAuth } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';

const router = Router();

const demoSessionRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  message: 'Too many demo session requests. Please wait a few minutes.',
});

router.post('/session', demoSessionRateLimit, createDemoSession);
router.post('/reset', requireAuth, resetDemoSession);

export default router;
