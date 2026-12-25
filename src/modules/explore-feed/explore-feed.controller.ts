import { Controller, Get } from '@nestjs/common';
import { ExploreFeedService } from './explore-feed.service.js';
import type { ExploreFeedView } from './explore-feed.types.js';

/**
 * 探索页展示内容。不需要登录（Consumer=Client）。
 * 详细契约见 docs/api/F014-explore-feed.md。
 */
@Controller('customer/explore-feed')
export class ExploreFeedController {
  constructor(private readonly exploreFeedService: ExploreFeedService) {}

  @Get()
  get(): Promise<ExploreFeedView> {
    return this.exploreFeedService.getPublished();
  }
}
