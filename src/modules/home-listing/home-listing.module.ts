import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { AdminListingController } from './admin-listing.controller.js';
import { AdminListingService } from './admin-listing.service.js';
import { ExchangeListingController } from './exchange-listing.controller.js';
import { HomeListingController } from './home-listing.controller.js';
import { HomeListingPhotoStorage } from './home-listing-photo.storage.js';
import { HomeListingService } from './home-listing.service.js';

@Module({
  imports: [AdminModule],
  controllers: [
    HomeListingController,
    ExchangeListingController,
    AdminListingController,
  ],
  providers: [HomeListingService, AdminListingService, HomeListingPhotoStorage],
  exports: [HomeListingPhotoStorage],
})
export class HomeListingModule {}
