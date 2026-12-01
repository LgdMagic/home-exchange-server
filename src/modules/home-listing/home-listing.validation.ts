import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { nightsBetween } from './beijing-date.js';
import { HomeListingErrorCode } from './home-listing.error.js';

const HOME_TYPES = ['ENTIRE_PLACE', 'PRIVATE_ROOM', 'SHARED_SPACE'] as const;
const AMENITIES = [
  'WIFI',
  'KITCHEN',
  'WASHING_MACHINE',
  'AIR_CONDITIONING',
  'PARKING',
  'TV',
  'HEATING',
  'HOT_WATER',
] as const;
const PROHIBITIONS = ['NO_SMOKING', 'NO_PETS', 'NO_PARTIES'] as const;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type HomeListingTypeCode = (typeof HOME_TYPES)[number];
export type HomeAmenityCode = (typeof AMENITIES)[number];
export type HomeProhibitionCode = (typeof PROHIBITIONS)[number];

export interface HomeListingInput {
  name?: unknown;
  placeName?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  addressLine?: unknown;
  homeType?: unknown;
  areaSquareMeters?: unknown;
  bedroomCount?: unknown;
  bedCount?: unknown;
  guestCapacity?: unknown;
  photoIds?: unknown;
  amenities?: unknown;
  checkInTime?: unknown;
  checkOutTime?: unknown;
  minNights?: unknown;
  maxNights?: unknown;
  prohibitions?: unknown;
  cleaningNotes?: unknown;
  stayRanges?: unknown;
}

export interface NormalizedStayRange {
  startDate: string;
  endDate: string;
  nights: number;
}

export interface NormalizedHomeListing {
  name: string;
  placeName: string | null;
  latitude: number;
  longitude: number;
  addressLine: string;
  homeType: HomeListingTypeCode;
  areaSquareMeters: number | null;
  bedroomCount: number;
  bedCount: number;
  guestCapacity: number;
  photoIds: string[];
  amenities: HomeAmenityCode[];
  checkInTime: string;
  checkOutTime: string;
  minNights: number;
  maxNights: number;
  prohibitions: HomeProhibitionCode[];
  cleaningNotes: string;
  stayRanges: NormalizedStayRange[];
}

function fail(
  code: number,
  message: string,
  httpStatus: HttpStatus = HttpStatus.BAD_REQUEST,
): never {
  throw new BusinessException(code, message, httpStatus);
}

function isCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  return new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
}

function errorText(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) {
    return [error.message, errorText(error.cause)].filter(Boolean).join('\n');
  }
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    return [record.message, record.code, record.constraint]
      .filter((value): value is string => typeof value === 'string')
      .join('\n');
  }
  return '';
}

export function isStayRangeExclusionViolation(error: unknown): boolean {
  const text = errorText(error);
  return (
    text.includes('23P01') || text.includes('home_listing_stay_ranges_no_overlap')
  );
}

/** 发布和再交共用。today 是北京时间日历日。照片是否属于本人由调用方再查。 */
export function normalizeHomeListing(
  input: HomeListingInput,
  today: string,
): NormalizedHomeListing {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) {
    fail(CommonErrorCode.VALIDATION_ERROR, '请填写房源名称');
  }
  if (name.length > 80) {
    fail(CommonErrorCode.VALIDATION_ERROR, '房源名称不能超过 80 个字');
  }

  let placeName: string | null = null;
  if (input.placeName !== undefined && input.placeName !== null) {
    if (typeof input.placeName !== 'string') {
      fail(CommonErrorCode.VALIDATION_ERROR, '地点名称不正确');
    }
    const trimmed = input.placeName.trim();
    if (trimmed.length > 100) {
      fail(CommonErrorCode.VALIDATION_ERROR, '地点名称不能超过 100 个字');
    }
    placeName = trimmed.length > 0 ? trimmed : null;
  }

  if (
    typeof input.latitude !== 'number' ||
    typeof input.longitude !== 'number' ||
    !Number.isFinite(input.latitude) ||
    !Number.isFinite(input.longitude) ||
    input.latitude < -90 ||
    input.latitude > 90 ||
    input.longitude < -180 ||
    input.longitude > 180
  ) {
    fail(HomeListingErrorCode.PLACE_REQUIRED, '请先完成地址定位');
  }

  const addressLine =
    typeof input.addressLine === 'string' ? input.addressLine.trim() : '';
  if (!addressLine) {
    fail(HomeListingErrorCode.ADDRESS_REQUIRED, '请填写详细地址');
  }
  if (addressLine.length > 200) {
    fail(CommonErrorCode.VALIDATION_ERROR, '详细地址不能超过 200 个字');
  }

  if (
    typeof input.homeType !== 'string' ||
    !HOME_TYPES.includes(input.homeType as HomeListingTypeCode)
  ) {
    fail(HomeListingErrorCode.TYPE_REQUIRED, '请选择房源类型');
  }

  let areaSquareMeters: number | null = null;
  if (input.areaSquareMeters !== undefined && input.areaSquareMeters !== null) {
    if (
      typeof input.areaSquareMeters !== 'number' ||
      !Number.isFinite(input.areaSquareMeters) ||
      input.areaSquareMeters <= 0
    ) {
      fail(HomeListingErrorCode.AREA_INVALID, '面积须大于 0');
    }
    areaSquareMeters = input.areaSquareMeters;
  }

  if (
    !Number.isInteger(input.bedroomCount) ||
    !Number.isInteger(input.bedCount) ||
    !Number.isInteger(input.guestCapacity) ||
    (input.bedroomCount as number) < 0 ||
    (input.bedCount as number) < 0 ||
    (input.guestCapacity as number) < 1
  ) {
    fail(HomeListingErrorCode.CAPACITY_INVALID, '卧室、床位或容纳人数不正确');
  }

  if (
    typeof input.checkInTime !== 'string' ||
    typeof input.checkOutTime !== 'string' ||
    !TIME_PATTERN.test(input.checkInTime) ||
    !TIME_PATTERN.test(input.checkOutTime)
  ) {
    fail(HomeListingErrorCode.TIME_INVALID, '入住或退房时间不正确');
  }

  if (!Number.isInteger(input.minNights) || (input.minNights as number) < 1) {
    fail(HomeListingErrorCode.NIGHTS_INVALID, '最少交换天数不能小于 1');
  }
  if (
    !Number.isInteger(input.maxNights) ||
    (input.maxNights as number) < (input.minNights as number)
  ) {
    fail(HomeListingErrorCode.NIGHTS_INVALID, '最多晚数不能小于最少晚数');
  }

  if (!Array.isArray(input.photoIds)) {
    fail(CommonErrorCode.VALIDATION_ERROR, '照片不正确');
  }
  if (input.photoIds.length < 5) {
    fail(HomeListingErrorCode.PHOTOS_REQUIRED, '请至少上传 5 张照片');
  }
  if (input.photoIds.length > 10) {
    fail(HomeListingErrorCode.PHOTO_LIMIT, '最多上传 10 张照片');
  }
  const photoIds = input.photoIds.map((id) => (typeof id === 'string' ? id : ''));
  if (
    new Set(photoIds).size !== photoIds.length ||
    photoIds.some((id) => !UUID_PATTERN.test(id))
  ) {
    fail(
      HomeListingErrorCode.PHOTO_NOT_FOUND,
      '照片不存在',
      HttpStatus.NOT_FOUND,
    );
  }

  const amenities = uniqueEnum(input.amenities, AMENITIES, '设施不正确');
  const prohibitions = uniqueEnum(input.prohibitions, PROHIBITIONS, '禁止项不正确');

  if (typeof input.cleaningNotes !== 'string') {
    fail(CommonErrorCode.VALIDATION_ERROR, '请填写清洁说明');
  }
  if (input.cleaningNotes.length > 1000) {
    fail(CommonErrorCode.VALIDATION_ERROR, '清洁说明不能超过 1000 个字');
  }

  return {
    name,
    placeName,
    latitude: input.latitude,
    longitude: input.longitude,
    addressLine,
    homeType: input.homeType as HomeListingTypeCode,
    areaSquareMeters,
    bedroomCount: input.bedroomCount as number,
    bedCount: input.bedCount as number,
    guestCapacity: input.guestCapacity as number,
    photoIds,
    amenities,
    checkInTime: input.checkInTime,
    checkOutTime: input.checkOutTime,
    minNights: input.minNights as number,
    maxNights: input.maxNights as number,
    prohibitions,
    cleaningNotes: input.cleaningNotes,
    stayRanges: normalizeStayRanges(input.stayRanges, today),
  };
}

function uniqueEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  message: string,
): T[] {
  if (!Array.isArray(value)) {
    fail(CommonErrorCode.VALIDATION_ERROR, message);
  }
  const result: T[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !allowed.includes(item as T)) {
      fail(CommonErrorCode.VALIDATION_ERROR, message);
    }
    if (!result.includes(item as T)) result.push(item as T);
  }
  return result;
}

export function normalizeStayRanges(
  value: unknown,
  today: string,
): NormalizedStayRange[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail(HomeListingErrorCode.STAY_RANGE_REQUIRED, '请先添加可交换日期');
  }

  const ranges: NormalizedStayRange[] = value.map((item) => {
    if (!item || typeof item !== 'object') {
      fail(HomeListingErrorCode.STAY_RANGE_ORDER, '结束日要晚于开始日');
    }
    const row = item as { startDate?: unknown; endDate?: unknown; nights?: unknown };
    if (typeof row.startDate !== 'string' || typeof row.endDate !== 'string') {
      fail(HomeListingErrorCode.STAY_RANGE_ORDER, '结束日要晚于开始日');
    }
    if (!isCalendarDate(row.startDate) || !isCalendarDate(row.endDate)) {
      fail(HomeListingErrorCode.STAY_RANGE_ORDER, '结束日要晚于开始日');
    }
    if (row.startDate < today || row.endDate < today) {
      fail(HomeListingErrorCode.STAY_RANGE_PAST, '不能选择过去的日期');
    }
    if (row.endDate <= row.startDate) {
      fail(HomeListingErrorCode.STAY_RANGE_ORDER, '结束日要晚于开始日');
    }
    const nights = nightsBetween(row.startDate, row.endDate);
    if (row.nights !== nights) {
      fail(HomeListingErrorCode.STAY_RANGE_ORDER, '结束日要晚于开始日');
    }
    return { startDate: row.startDate, endDate: row.endDate, nights };
  });

  const sorted = [...ranges].sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index].startDate < sorted[index - 1].endDate) {
      fail(HomeListingErrorCode.STAY_RANGE_OVERLAP, '日期段重叠');
    }
  }
  return ranges;
}

export function assertApplicationDates(input: {
  checkInDate: unknown;
  checkOutDate: unknown;
  today: string;
  minNights: number;
  maxNights: number;
  stayRanges: Array<{ startDate: string; endDate: string }>;
}): { checkInDate: string; checkOutDate: string; nights: number } {
  const checkInDate = input.checkInDate;
  const checkOutDate = input.checkOutDate;
  if (
    typeof checkInDate !== 'string' ||
    typeof checkOutDate !== 'string' ||
    !isCalendarDate(checkInDate) ||
    !isCalendarDate(checkOutDate)
  ) {
    fail(HomeListingErrorCode.APPLICATION_DATE_INVALID, '只能选择可交换日期内的日期');
  }
  if (checkInDate < input.today || checkOutDate < input.today) {
    fail(HomeListingErrorCode.APPLICATION_DATE_PAST, '不能选择过去的日期');
  }
  if (checkOutDate <= checkInDate) {
    fail(HomeListingErrorCode.APPLICATION_DATE_INVALID, '只能选择可交换日期内的日期');
  }
  const nights = nightsBetween(checkInDate, checkOutDate);
  if (nights < input.minNights || nights > input.maxNights) {
    fail(HomeListingErrorCode.APPLICATION_DATE_INVALID, '只能选择可交换日期内的日期');
  }
  const inside = input.stayRanges.some(
    (range) => range.startDate <= checkInDate && checkOutDate <= range.endDate,
  );
  if (!inside) {
    fail(HomeListingErrorCode.APPLICATION_DATE_INVALID, '只能选择可交换日期内的日期');
  }
  return { checkInDate, checkOutDate, nights };
}
