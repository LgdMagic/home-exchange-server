import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { AdminCityController } from './admin-city.controller.js';
import { CityService } from './city.service.js';
import { ExploreCitiesController } from './explore-cities.controller.js';

@Module({
  imports: [AdminModule],
  controllers: [AdminCityController, ExploreCitiesController],
  providers: [CityService],
})
export class CityModule {}
