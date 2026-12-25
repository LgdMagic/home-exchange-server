import { Controller, Get, Query } from '@nestjs/common';
import { CityService } from './city.service.js';
import { ExploreCitiesQueryDto } from './dto/explore-cities.query.js';
import type { ExploreCitiesView } from './explore-cities.types.js';

/**
 * 探索「全部城市」列表。不需要登录。
 * 详细契约见 docs/api/F016-explore-cities.md。
 */
@Controller('customer/explore-cities')
export class ExploreCitiesController {
  constructor(private readonly cityService: CityService) {}

  @Get()
  list(@Query() query: ExploreCitiesQueryDto): Promise<ExploreCitiesView> {
    return this.cityService.listExploreCities(query.name);
  }
}
