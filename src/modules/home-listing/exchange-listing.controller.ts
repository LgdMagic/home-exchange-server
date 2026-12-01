import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentAccountId } from '../../common/decorators/current-account-id.decorator.js';
import { PageQueryDto } from '../../common/dto/page.query.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { CreateListingApplicationDto } from './dto/create-listing-application.dto.js';
import { HomeListingService } from './home-listing.service.js';

@Controller('customer/exchange/listings')
@UseGuards(JwtAuthGuard)
export class ExchangeListingController {
  constructor(private readonly homeListingService: HomeListingService) {}

  @Get()
  list(@Query() query: PageQueryDto) {
    return this.homeListingService.listExchange(query);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.homeListingService.getExchange(id);
  }

  @Post(':id/applications')
  @HttpCode(HttpStatus.OK)
  apply(
    @CurrentAccountId() accountId: string,
    @Param('id') id: string,
    @Body() body: CreateListingApplicationDto,
  ) {
    return this.homeListingService.apply(accountId, id, body);
  }
}
