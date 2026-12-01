import { SetMetadata } from '@nestjs/common';
import type { AdminMenu } from '../../generated/prisma/enums.js';

export const ADMIN_MENU = 'adminMenu';

export const RequireAdminMenu = (menu: AdminMenu) => SetMetadata(ADMIN_MENU, menu);
