import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { addCalendarDays } from './beijing-date.js';
import { HomeListingErrorCode } from './home-listing.error.js';
import {
  isStayRangeExclusionViolation,
  normalizeHomeListing,
  type HomeListingInput,
} from './home-listing.validation.js';

const PHOTO_IDS = [
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000004',
  '00000000-0000-4000-8000-000000000005',
];

function listing(today: string, patch: Partial<HomeListingInput> = {}): HomeListingInput {
  const end = addCalendarDays(today, 3);
  return {
    name: ' 西湖边 ',
    placeName: ' 西湖 ',
    latitude: 30.25,
    longitude: 120.15,
    addressLine: ' 杭州市西湖区 ',
    homeType: 'ENTIRE_PLACE',
    areaSquareMeters: 80,
    bedroomCount: 2,
    bedCount: 3,
    guestCapacity: 4,
    photoIds: PHOTO_IDS,
    amenities: [],
    checkInTime: '14:00',
    checkOutTime: '12:00',
    minNights: 1,
    maxNights: 14,
    prohibitions: [],
    cleaningNotes: '',
    stayRanges: [{ startDate: today, endDate: end, nights: 3 }],
    ...patch,
  };
}

function codeOf(input: HomeListingInput): number {
  try {
    normalizeHomeListing(input, '2026-11-27');
  } catch (error) {
    if (error instanceof BusinessException) return error.code;
    throw error;
  }
  throw new Error('expected a business error');
}

describe('normalizeHomeListing', () => {
  const today = '2026-11-27';

  it('trims text, drops a blank place name, and keeps an empty cleaning note', () => {
    const result = normalizeHomeListing(
      listing(today, { placeName: '   ', amenities: ['WIFI', 'WIFI'], cleaningNotes: '' }),
      today,
    );

    expect(result.name).toBe('西湖边');
    expect(result.placeName).toBeNull();
    expect(result.addressLine).toBe('杭州市西湖区');
    expect(result.amenities).toEqual(['WIFI']);
    expect(result.cleaningNotes).toBe('');
    expect(result.stayRanges).toEqual([
      { startDate: today, endDate: '2026-11-30', nights: 3 },
    ]);
  });

  it('allows a range that starts today and a following range that starts on the previous end date', () => {
    const result = normalizeHomeListing(
      listing(today, {
        stayRanges: [
          { startDate: today, endDate: addCalendarDays(today, 2), nights: 2 },
          { startDate: addCalendarDays(today, 2), endDate: addCalendarDays(today, 5), nights: 3 },
        ],
      }),
      today,
    );

    expect(result.stayRanges).toHaveLength(2);
  });

  it('maps field errors onto the listing codes', () => {
    expect(codeOf(listing(today, { name: '  ' }))).toBe(CommonErrorCode.VALIDATION_ERROR);
    expect(codeOf(listing(today, { latitude: 120 }))).toBe(HomeListingErrorCode.PLACE_REQUIRED);
    expect(codeOf(listing(today, { addressLine: ' ' }))).toBe(HomeListingErrorCode.ADDRESS_REQUIRED);
    expect(codeOf(listing(today, { homeType: 'TENT' }))).toBe(HomeListingErrorCode.TYPE_REQUIRED);
    expect(codeOf(listing(today, { areaSquareMeters: 0 }))).toBe(HomeListingErrorCode.AREA_INVALID);
    expect(codeOf(listing(today, { guestCapacity: 0 }))).toBe(HomeListingErrorCode.CAPACITY_INVALID);
    expect(codeOf(listing(today, { checkInTime: '25:00' }))).toBe(HomeListingErrorCode.TIME_INVALID);
    expect(codeOf(listing(today, { minNights: 0 }))).toBe(HomeListingErrorCode.NIGHTS_INVALID);
    expect(codeOf(listing(today, { maxNights: 1, minNights: 3 }))).toBe(
      HomeListingErrorCode.NIGHTS_INVALID,
    );
    expect(codeOf(listing(today, { photoIds: PHOTO_IDS.slice(0, 4) }))).toBe(
      HomeListingErrorCode.PHOTOS_REQUIRED,
    );
    expect(
      codeOf(
        listing(today, {
          photoIds: Array.from(
            { length: 11 },
            (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
          ),
        }),
      ),
    ).toBe(HomeListingErrorCode.PHOTO_LIMIT);
    expect(codeOf(listing(today, { stayRanges: [] }))).toBe(
      HomeListingErrorCode.STAY_RANGE_REQUIRED,
    );
    expect(
      codeOf(
        listing(today, {
          stayRanges: [{ startDate: today, endDate: today, nights: 0 }],
        }),
      ),
    ).toBe(HomeListingErrorCode.STAY_RANGE_ORDER);
    expect(
      codeOf(
        listing(today, {
          stayRanges: [
            { startDate: '2026-11-26', endDate: '2026-11-28', nights: 2 },
          ],
        }),
      ),
    ).toBe(HomeListingErrorCode.STAY_RANGE_PAST);
    expect(
      codeOf(
        listing(today, {
          stayRanges: [
            { startDate: today, endDate: addCalendarDays(today, 4), nights: 4 },
            { startDate: addCalendarDays(today, 1), endDate: addCalendarDays(today, 3), nights: 2 },
          ],
        }),
      ),
    ).toBe(HomeListingErrorCode.STAY_RANGE_OVERLAP);
    expect(codeOf(listing(today, { amenities: ['POOL'] }))).toBe(CommonErrorCode.VALIDATION_ERROR);
  });

  it('recognizes a postgres exclusion violation', () => {
    expect(isStayRangeExclusionViolation(new Error('conflicting key value violates exclusion constraint "home_listing_stay_ranges_no_overlap"'))).toBe(true);
    expect(isStayRangeExclusionViolation(new Error('23P01'))).toBe(true);
    expect(isStayRangeExclusionViolation(new Error('unique'))).toBe(false);
  });

  it('uses 400 for overlap and 404 for a missing photo id', () => {
    expect(() => normalizeHomeListing(listing(today, { stayRanges: [] }), today)).toThrow(
      BusinessException,
    );
    try {
      normalizeHomeListing(listing(today, { photoIds: ['not-a-uuid', ...PHOTO_IDS.slice(0, 4)] }), today);
      throw new Error('expected a missing photo to be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(BusinessException);
      expect((error as BusinessException).code).toBe(HomeListingErrorCode.PHOTO_NOT_FOUND);
      expect((error as BusinessException).getStatus()).toBe(HttpStatus.NOT_FOUND);
    }
  });
});
