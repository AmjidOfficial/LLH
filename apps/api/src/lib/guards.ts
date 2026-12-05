import type { NextFunction, Request, Response } from 'express';
import { forbidden, unauthorized } from './errors.js';
import { can, isStaff, type Permission } from './rbac.js';

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) throw unauthorized();
  next();
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) throw unauthorized();
    if (!can(req.user.role, permission)) throw forbidden();
    next();
  };
}

export function requireStaff(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) throw unauthorized();
  if (!isStaff(req.user.role)) throw forbidden('This area is for atelier staff.');
  next();
}

export function isAdminRole(role: string | undefined): boolean {
  return role === 'super_admin' || role === 'admin';
}
