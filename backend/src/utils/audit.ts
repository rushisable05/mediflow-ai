import { Prisma, StaffRole } from '@prisma/client';
import { Request } from 'express';
import { prisma } from '../config/prisma';

interface AuditInput {
  actorUserId?: string | null;
  actorRole?: StaffRole | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  req?: Request;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        actorRole: input.actorRole ?? null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        ipAddress: input.req?.ip ?? null,
        userAgent: input.req?.get('user-agent') ?? null,
        metadata: (input.metadata as Prisma.InputJsonValue) ?? Prisma.JsonNull,
      },
    });
  } catch (err) {
    console.error('[AuditLog Error]', (err as Error).message);
  }
}
