export type Role =
  | 'customer'
  | 'super_admin'
  | 'admin'
  | 'inventory_manager'
  | 'content_manager'
  | 'order_manager';

export type Permission =
  | 'overview:read'
  | 'catalog:read'
  | 'catalog:write'
  | 'inventory:write'
  | 'orders:read'
  | 'orders:write'
  | 'content:write'
  | 'reviews:moderate'
  | 'bespoke:read'
  | 'bespoke:write'
  | 'settings:write'
  | 'users:manage'
  | 'audit:read'
  | 'tryon:admin'
  | 'engine:write';

export const STAFF_ROLES: Role[] = [
  'super_admin',
  'admin',
  'inventory_manager',
  'content_manager',
  'order_manager'
];

const ALL_PERMISSIONS: Permission[] = [
  'overview:read',
  'catalog:read',
  'catalog:write',
  'inventory:write',
  'orders:read',
  'orders:write',
  'content:write',
  'reviews:moderate',
  'bespoke:read',
  'bespoke:write',
  'settings:write',
  'users:manage',
  'audit:read',
  'tryon:admin',
  'engine:write'
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  customer: [],
  super_admin: ALL_PERMISSIONS,
  admin: ALL_PERMISSIONS.filter((p) => p !== 'users:manage'),
  inventory_manager: ['overview:read', 'catalog:read', 'catalog:write', 'inventory:write', 'orders:read'],
  content_manager: ['overview:read', 'catalog:read', 'content:write', 'reviews:moderate'],
  order_manager: [
    'overview:read',
    'catalog:read',
    'orders:read',
    'orders:write',
    'bespoke:read',
    'bespoke:write'
  ]
};

export function can(role: Role | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isStaff(role: Role | undefined): boolean {
  return !!role && STAFF_ROLES.includes(role);
}
