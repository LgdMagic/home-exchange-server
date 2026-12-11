import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { PageQueryDto } from '../../common/dto/page.query.js';
import { CityService } from './city.service.js';
import { AdminCityQueryDto } from './dto/admin-city.query.js';
import { UpdateCityDto } from './dto/update-city.dto.js';

@Controller('admin/cities')
@UseGuards(AdminAuthGuard, AdminMenuGuard)
@RequireAdminMenu('CITIES')
export class AdminCityController {
  constructor(private readonly cityService: CityService) {}

  @Get()
  list(@Query() query: AdminCityQueryDto) {
    return this.cityService.listCities(query);
  }

  @Get(':cityId/listings')
  listListings(@Param('cityId') cityId: string, @Query() query: PageQueryDto) {
    return this.cityService.listCityListings(cityId, query);
  }

  @Get(':cityId')
  get(@Param('cityId') cityId: string) {
    return this.cityService.getCity(cityId);
  }

  @Put(':cityId')
  @HttpCode(HttpStatus.OK)
  save(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('cityId') cityId: string,
    @Body() body: UpdateCityDto,
  ) {
    return this.cityService.saveCity(admin.id, cityId, body);
  }

  @Post('images')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  upload(@UploadedFile() file: { buffer?: Buffer } | undefined) {
    return this.cityService.uploadCover(file?.buffer ?? Buffer.alloc(0));
  }
}
