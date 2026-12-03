import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AdminAuthGuard } from '../admin/admin-auth.guard.js';
import { AdminMenuGuard } from '../admin/admin-menu.guard.js';
import { CurrentAdmin } from '../admin/current-admin.decorator.js';
import type { AdminPrincipal } from '../admin/admin-auth.types.js';
import { RequireAdminMenu } from '../admin/require-admin-menu.decorator.js';
import { HomeFeedService } from './home-feed.service.js';

@Controller('admin/home-feed')
@UseGuards(AdminAuthGuard, AdminMenuGuard)
@RequireAdminMenu('HOME_FEED')
export class AdminHomeFeedController {
  constructor(private readonly homeFeedService: HomeFeedService) {}

  @Get()
  get() {
    return this.homeFeedService.getForAdmin();
  }

  @Put()
  @HttpCode(HttpStatus.OK)
  publish(@CurrentAdmin() admin: AdminPrincipal, @Body() body: unknown) {
    return this.homeFeedService.publish(admin.id, body);
  }

  @Post('images')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  upload(@UploadedFile() file: { buffer?: Buffer } | undefined) {
    return this.homeFeedService.uploadImage(file?.buffer ?? Buffer.alloc(0));
  }
}
