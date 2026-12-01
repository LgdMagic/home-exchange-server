import type { AdminMenu, AdminOperatorStatus } from '../../generated/prisma/enums.js';

export interface AdminPrincipal {
  id: string;
  loginName: string;
  menus: AdminMenu[];
  isBootstrap: boolean;
  sessionVersion: number;
  status: AdminOperatorStatus;
}

export interface AdminSessionView {
  id: string;
  loginName: string;
  menus: AdminMenu[];
  isBootstrap: boolean;
}

export function toAdminSession(admin: AdminPrincipal): AdminSessionView {
  return {
    id: admin.id,
    loginName: admin.loginName,
    menus: admin.menus,
    isBootstrap: admin.isBootstrap,
  };
}
