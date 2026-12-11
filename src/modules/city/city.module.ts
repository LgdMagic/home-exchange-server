import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { AdminCityController } from './admin-city.controller.js';
import { CityService } from './city.service.js';

@Module({
  imports: [AdminModule],
  controllers: [AdminCityController],
  providers: [CityService],
})
export class CityModule {}
