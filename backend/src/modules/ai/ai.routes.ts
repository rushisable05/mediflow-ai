import { Router, Request, Response, NextFunction } from 'express';
import { StaffRole } from '@prisma/client';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';
import { publicApiRateLimiter } from '../../middleware/rateLimit';
import { validateBody } from '../../middleware/validate';
import { runAppointmentAssistant, summarizePatientHistory } from './ai.service';

const router = Router();

const chatSchema = z.object({
  message: z.string().trim().min(1).max(1000),
});

const summarizeHistorySchema = z.object({
  patientId: z.string().uuid(),
});

router.post(
  '/public/chat',
  publicApiRateLimiter,
  validateBody(chatSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { message } = req.body as z.infer<typeof chatSchema>;
      const result = await runAppointmentAssistant(message);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/doctor/summarize-history',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  doubleCsrfProtection,
  validateBody(summarizeHistorySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { patientId } = req.body as z.infer<typeof summarizeHistorySchema>;
      const result = await summarizePatientHistory(patientId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
