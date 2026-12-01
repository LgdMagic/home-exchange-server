import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminAuthGuard } from '../admin/admin-auth.guard.js';
import { AdminMenuGuard } from '../admin/admin-menu.guard.js';
import { RequireAdminMenu } from '../admin/require-admin-menu.decorator.js';
import { AdminListingQueryDto } from './dto/admin-listing.query.js';
import { RejectListingDto } from './dto/reject-listing.dto.js';
import { AdminListingService } from './admin-listing.service.js';

@Controller('admin/listings')
@UseGuards(AdminAuthGuard, AdminMenuGuard)
@RequireAdminMenu('LISTINGS')
export class AdminListingController {
  constructor(private readonly adminListingService: AdminListingService) {}

  @Get()
  list(@Query() query: AdminListingQueryDto) {
    return this.adminListingService.list(query);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.adminListingService.get(id);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  approve(@Param('id') id: string) {
    return this.adminListingService.approve(id);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(@Param('id') id: string, @Body() body: RejectListingDto) {
    return this.adminListingService.reject(id, body.reason);
  }

  @Post(':id/unlist')
  @HttpCode(HttpStatus.OK)
  unlist(@Param('id') id: string) {
    return this.adminListingService.unlist(id);
  }

  @Post(':id/relist')
  @HttpCode(HttpStatus.OK)
  relist(@Param('id') id: string) {
    return this.adminListingService.relist(id);
  }
}
