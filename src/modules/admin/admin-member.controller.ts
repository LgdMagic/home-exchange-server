import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { AdminMemberService } from './admin-member.service.js';
import { AdminMenuGuard } from './admin-menu.guard.js';
import { AdminMemberQueryDto } from './dto/admin-member.query.js';
import { RequireAdminMenu } from './require-admin-menu.decorator.js';

@Controller('admin/members')
@UseGuards(AdminAuthGuard, AdminMenuGuard)
@RequireAdminMenu('MEMBERS')
export class AdminMemberController {
  constructor(private readonly adminMemberService: AdminMemberService) {}

  @Get()
  list(@Query() query: AdminMemberQueryDto) {
    return this.adminMemberService.list(query);
  }

  @Get(':accountId')
  get(@Param('accountId') accountId: string) {
    return this.adminMemberService.get(accountId);
  }
}
