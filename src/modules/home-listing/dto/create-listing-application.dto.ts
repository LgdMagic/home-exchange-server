import { Allow } from 'class-validator';

export class CreateListingApplicationDto {
  @Allow() checkInDate?: unknown;
  @Allow() checkOutDate?: unknown;
}
