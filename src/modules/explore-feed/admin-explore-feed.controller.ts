import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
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
import { AdminExploreListingQueryDto } from './dto/admin-explore-listing.query.js';
import { ExploreFeedService } from './explore-feed.service.js';

@Controller('admin/explore-feed')
@UseGuards(AdminAuthGuard, AdminMenuGuard)
@RequireAdminMenu('EXPLORE_FEED')
export class AdminExploreFeedController {
  constructor(private readonly exploreFeedService: ExploreFeedService) {}

  @Get('listings')
  listListings(@Query() query: AdminExploreListingQueryDto) {
    return this.exploreFeedService.listOnlineListings(query);
  }

  @Get('cities')
  listCities() {
    return this.exploreFeedService.listCities();
  }

  @Get()
  get() {
    return this.exploreFeedService.getForAdmin();
  }

  @Put()
  @HttpCode(HttpStatus.OK)
  publish(@CurrentAdmin() admin: AdminPrincipal, @Body() body: unknown) {
    return this.exploreFeedService.publish(admin.id, body);
  }

  @Post('images')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  upload(@UploadedFile() file: { buffer?: Buffer } | undefined) {
    return this.exploreFeedService.uploadImage(file?.buffer ?? Buffer.alloc(0));
  }
}
