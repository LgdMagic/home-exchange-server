import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { AdminHomeFeedController } from './admin-home-feed.controller.js';
import { HomeFeedController } from './home-feed.controller.js';
import { HomeFeedService } from './home-feed.service.js';

@Module({
  imports: [AdminModule],
  controllers: [HomeFeedController, AdminHomeFeedController],
  providers: [HomeFeedService],
})
export class HomeFeedModule {}
