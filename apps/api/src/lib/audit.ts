import type { Request } from 'express';
import { newId } from './ids.js';
import { run } from '../db/index.js';

export function recordAudit(
  req: Request,
  action: string,
  entity: string,
  entityId: string | null,
  details: Record<string, unknown> = {}
): void {
  run(
    `INSERT INTO audit_logs (id, actor_id, actor_email, action, entity, entity_id, details, ip, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      req.user?.id ?? null,
      req.user?.email ?? null,
      action,
      entity,
      entityId,
      JSON.stringify(details),
      req.clientIp ?? null,
      new Date().toISOString()
    ]
  );
}
