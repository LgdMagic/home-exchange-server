import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, UseGuards } from '@nestjs/common';
import { AdminAuthGuard } from './admin-auth.guard.js';
import type { AdminPrincipal } from './admin-auth.types.js';
import { AdminMenuGuard } from './admin-menu.guard.js';
import { AdminOperatorService } from './admin-operator.service.js';
import { CurrentAdmin } from './current-admin.decorator.js';
import {
  CreateAdminOperatorDto,
  ReplaceAdminMenusDto,
  ResetAdminPasswordDto,
} from './dto/admin-operator.dto.js';
import { RequireAdminMenu } from './require-admin-menu.decorator.js';

@Controller('admin/operators')
@UseGuards(AdminAuthGuard, AdminMenuGuard)
@RequireAdminMenu('SETTINGS')
export class AdminOperatorController {
  constructor(private readonly adminOperatorService: AdminOperatorService) {}

  @Get()
  list() {
    return this.adminOperatorService.list();
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  create(@Body() body: CreateAdminOperatorDto) {
    return this.adminOperatorService.create(body);
  }

  @Put(':id/menus')
  replaceMenus(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('id') id: string,
    @Body() body: ReplaceAdminMenusDto,
  ) {
    return this.adminOperatorService.replaceMenus(admin, id, body.menus);
  }

  @Put(':id/password')
  resetPassword(@Param('id') id: string, @Body() body: ResetAdminPasswordDto) {
    return this.adminOperatorService.resetPassword(id, body.password);
  }

  @Post(':id/disable')
  @HttpCode(HttpStatus.OK)
  disable(@CurrentAdmin() admin: AdminPrincipal, @Param('id') id: string) {
    return this.adminOperatorService.disable(admin, id);
  }

  @Post(':id/enable')
  @HttpCode(HttpStatus.OK)
  enable(@Param('id') id: string) {
    return this.adminOperatorService.enable(id);
  }
}
