import { Allow } from 'class-validator';

export class RejectListingDto {
  @Allow() reason?: unknown;
}
