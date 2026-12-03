import { Controller, Get } from '@nestjs/common';
import { HomeFeedService } from './home-feed.service.js';
import type { HomeFeedContent } from './home-feed.content.js';

/**
 * 首页展示内容。不需要登录（Consumer=Client）。
 * 详细契约见 docs/api/F005-home-feed.md。
 */
@Controller('customer/home-feed')
export class HomeFeedController {
  constructor(private readonly homeFeedService: HomeFeedService) {}

  @Get()
  get(): Promise<HomeFeedContent> {
    return this.homeFeedService.getPublished();
  }
}
