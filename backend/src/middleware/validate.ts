import { Request, Response, NextFunction } from 'express';
import { ZodSchema } from 'zod';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors as Record<string, string[] | undefined>;
      const firstEntry = Object.entries(fieldErrors).find(([, msgs]) => msgs && msgs.length > 0);
      const summary = firstEntry
        ? `${firstEntry[0]}: ${firstEntry[1]![0]}`
        : 'Please check all required fields.';

      res.status(400).json({
        error: `Validation failed (${summary})`,
        details: fieldErrors,
      });
      return;
    }
    req.body = result.data;
    next();
  };
}
