import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { publicApiRateLimiter } from '../../middleware/rateLimit';
import { validateBody } from '../../middleware/validate';
import { runAppointmentAssistant } from './ai.service';

const router = Router();

const chatSchema = z.object({
  message: z.string().trim().min(1).max(1000),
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

export default router;
