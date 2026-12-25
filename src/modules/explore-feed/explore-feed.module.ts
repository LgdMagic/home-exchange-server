import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { HomeListingModule } from '../home-listing/home-listing.module.js';
import { AdminExploreFeedController } from './admin-explore-feed.controller.js';
import { ExploreFeedController } from './explore-feed.controller.js';
import { ExploreFeedService } from './explore-feed.service.js';

@Module({
  imports: [AdminModule, HomeListingModule],
  controllers: [ExploreFeedController, AdminExploreFeedController],
  providers: [ExploreFeedService],
})
export class ExploreFeedModule {}
