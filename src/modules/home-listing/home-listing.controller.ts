import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentAccountId } from '../../common/decorators/current-account-id.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { SubmitHomeListingDto } from './dto/submit-home-listing.dto.js';
import { HomeListingService } from './home-listing.service.js';

@Controller('customer')
@UseGuards(JwtAuthGuard)
export class HomeListingController {
  constructor(private readonly homeListingService: HomeListingService) {}

  @Post('home-listing-photos')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  uploadPhoto(
    @CurrentAccountId() accountId: string,
    @UploadedFile() file: { buffer?: Buffer } | undefined,
  ): Promise<{ photoId: string }> {
    return this.homeListingService.uploadPhoto(accountId, file?.buffer ?? Buffer.alloc(0));
  }

  @Delete('home-listing-photos/:photoId')
  deletePhoto(
    @CurrentAccountId() accountId: string,
    @Param('photoId') photoId: string,
  ): Promise<{ deleted: true }> {
    return this.homeListingService.deletePhoto(accountId, photoId);
  }

  @Post('home-listings')
  @HttpCode(HttpStatus.OK)
  submit(
    @CurrentAccountId() accountId: string,
    @Body() body: SubmitHomeListingDto,
  ): Promise<{ id: string; status: string }> {
    return this.homeListingService.submit(accountId, body);
  }

  @Get('home-listings')
  listOwn(@CurrentAccountId() accountId: string) {
    return this.homeListingService.listOwn(accountId);
  }

  @Get('home-listings/:id')
  getOwn(@CurrentAccountId() accountId: string, @Param('id') id: string) {
    return this.homeListingService.getOwn(accountId, id);
  }

  @Put('home-listings/:id')
  resubmit(
    @CurrentAccountId() accountId: string,
    @Param('id') id: string,
    @Body() body: SubmitHomeListingDto,
  ) {
    return this.homeListingService.resubmit(accountId, id, body);
  }
}
