import { Allow } from 'class-validator';

/** 字段规则在服务里校验，这样才能返回 23003 这类业务错误码，而不是一律 10400。 */
export class SubmitHomeListingDto {
  @Allow() name?: unknown;
  @Allow() placeName?: unknown;
  @Allow() latitude?: unknown;
  @Allow() longitude?: unknown;
  @Allow() addressLine?: unknown;
  @Allow() homeType?: unknown;
  @Allow() areaSquareMeters?: unknown;
  @Allow() bedroomCount?: unknown;
  @Allow() bedCount?: unknown;
  @Allow() guestCapacity?: unknown;
  @Allow() photoIds?: unknown;
  @Allow() amenities?: unknown;
  @Allow() checkInTime?: unknown;
  @Allow() checkOutTime?: unknown;
  @Allow() minNights?: unknown;
  @Allow() maxNights?: unknown;
  @Allow() prohibitions?: unknown;
  @Allow() cleaningNotes?: unknown;
  @Allow() stayRanges?: unknown;
}
