import { Router } from 'express';
import { getSharedAnalysis } from '../controllers/shareController';

const router = Router();

router.get('/:token', getSharedAnalysis);

export default router;
