import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../../generated/prisma/client.js';
import {
  HomeAmenity,
  HomeListingStatus,
  HomeListingType,
  HomeProhibition,
  ListingApplicationStatus,
  RealNameVerificationStatus,
} from '../../generated/prisma/enums.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { pageArgs } from '../../common/pagination.js';
import { isUuid } from '../../common/uuid.js';
import { ProfileErrorCode } from '../customer-profile/constants/profile-error-code.js';
import { detectIdCardImageType } from '../customer-profile/id-card-photo.util.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { beijingToday, formatStoredDate, toPgDate } from './beijing-date.js';
import { HomeListingErrorCode } from './home-listing.error.js';
import { HomeListingPhotoStorage } from './home-listing-photo.storage.js';
import {
  toListingDetail,
  type ListingDetailView,
} from './listing.presenter.js';
import {
  assertApplicationDates,
  isStayRangeExclusionViolation,
  normalizeHomeListing,
  type HomeListingInput,
  type NormalizedHomeListing,
} from './home-listing.validation.js';

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const STALE_PHOTO_MS = 24 * 60 * 60 * 1000;

const listingDetailInclude = {
  photos: true,
  stayRanges: true,
} satisfies Prisma.HomeListingInclude;

@Injectable()
export class HomeListingService {
  private readonly logger = new Logger(HomeListingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly photoStorage: HomeListingPhotoStorage,
  ) {}

  async uploadPhoto(
    accountId: string,
    bytes: Buffer,
  ): Promise<{ photoId: string }> {
    await this.assertCanPublish(accountId);
    await this.cleanupStalePhotos(accountId);

    if (bytes.length > MAX_PHOTO_BYTES) {
      throw new BusinessException(
        HomeListingErrorCode.PHOTO_INVALID,
        '单张照片不能超过 10MB',
      );
    }
    const contentType = detectIdCardImageType(bytes);
    if (!contentType) {
      throw new BusinessException(
        HomeListingErrorCode.PHOTO_INVALID,
        '只支持 JPG 或 PNG',
      );
    }

    const photoId = randomUUID();
    const storageKey = this.photoStorage.storageKey(accountId, photoId);
    await this.photoStorage.write(storageKey, bytes, contentType);
    try {
      await this.prisma.homeListingPhoto.create({
        data: {
          id: photoId,
          accountId,
          storageKey,
          contentType,
          byteSize: bytes.length,
        },
      });
    } catch (error) {
      await this.photoStorage.delete(storageKey).catch(() => undefined);
      throw error;
    }
    return { photoId };
  }

  async deletePhoto(
    accountId: string,
    photoId: string,
  ): Promise<{ deleted: true }> {
    await this.assertCanPublish(accountId);
    const photo = isUuid(photoId)
      ? await this.prisma.homeListingPhoto.findUnique({ where: { id: photoId } })
      : null;
    if (!photo || photo.accountId !== accountId || photo.listingId) {
      throw new BusinessException(
        HomeListingErrorCode.PHOTO_NOT_FOUND,
        '照片不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    await this.prisma.homeListingPhoto.delete({ where: { id: photoId } });
    await this.photoStorage.delete(photo.storageKey).catch((error: unknown) => {
      this.logger.warn(`Failed to delete home listing photo object: ${String(error)}`);
    });
    return { deleted: true };
  }

  async submit(
    accountId: string,
    input: HomeListingInput,
  ): Promise<{ id: string; status: HomeListingStatus }> {
    await this.assertCanPublish(accountId);
    const normalized = normalizeHomeListing(input, beijingToday());
    await this.cleanupStalePhotos(accountId, normalized.photoIds);
    try {
      const listing = await this.prisma.$transaction((tx) =>
        this.createListing(tx, accountId, normalized),
      );
      return { id: listing.id, status: listing.status };
    } catch (error) {
      this.rethrowStayRangeConflict(error);
    }
  }

  async listOwn(accountId: string): Promise<{
    list: Array<{
      id: string;
      name: string;
      homeType: HomeListingType;
      status: HomeListingStatus;
      rejectionReason: string | null;
      coverUrl: string | null;
      createdAt: Date;
    }>;
  }> {
    const rows = await this.prisma.homeListing.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      include: { photos: { where: { position: 0 }, take: 1 } },
    });
    return {
      list: rows.map((row) => ({
        id: row.id,
        name: row.name,
        homeType: row.homeType,
        status: row.status,
        rejectionReason:
          row.status === HomeListingStatus.REJECTED ? row.rejectionReason : null,
        coverUrl: row.photos[0]
          ? this.photoStorage.signedReadUrl(row.photos[0].storageKey)
          : null,
        createdAt: row.createdAt,
      })),
    };
  }

  async getOwn(accountId: string, listingId: string): Promise<ListingDetailView> {
    const listing = await this.findOwned(accountId, listingId);
    return toListingDetail(listing, (key) => this.photoStorage.signedReadUrl(key));
  }

  async resubmit(
    accountId: string,
    listingId: string,
    input: HomeListingInput,
  ): Promise<{ id: string; status: HomeListingStatus }> {
    const existing = await this.findOwned(accountId, listingId);
    if (existing.status !== HomeListingStatus.REJECTED) {
      throw new BusinessException(
        HomeListingErrorCode.RESUBMIT_NOT_ALLOWED,
        '只有已拒绝的房源可以修改再交',
        HttpStatus.CONFLICT,
      );
    }
    await this.assertCanPublish(accountId);
    const normalized = normalizeHomeListing(input, beijingToday());
    await this.cleanupStalePhotos(accountId, normalized.photoIds);
    try {
      const removedKeys = await this.prisma.$transaction((tx) =>
        this.replaceRejectedListing(tx, accountId, listingId, normalized),
      );
      await this.deleteStoredPhotos(removedKeys);
      return { id: listingId, status: HomeListingStatus.UNDER_REVIEW };
    } catch (error) {
      this.rethrowStayRangeConflict(error);
    }
  }

  async listExchange(query: { page?: number; pageSize?: number }): Promise<{
    list: Array<{
      id: string;
      name: string;
      placeName: string | null;
      addressLine: string;
      latitude: number;
      longitude: number;
      homeType: HomeListingType;
      guestCapacity: number;
      minNights: number;
      maxNights: number;
      coverUrl: string | null;
    }>;
    total: number;
    page: number;
    pageSize: number;
  }> {
    const page = pageArgs(query.page, query.pageSize);
    const where = { status: HomeListingStatus.ONLINE };
    const [total, rows] = await Promise.all([
      this.prisma.homeListing.count({ where }),
      this.prisma.homeListing.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: page.skip,
        take: page.take,
        include: { photos: { where: { position: 0 }, take: 1 } },
      }),
    ]);
    return {
      list: rows.map((row) => ({
        id: row.id,
        name: row.name,
        placeName: row.placeName,
        addressLine: row.addressLine,
        latitude: row.latitude.toNumber(),
        longitude: row.longitude.toNumber(),
        homeType: row.homeType,
        guestCapacity: row.guestCapacity,
        minNights: row.minNights,
        maxNights: row.maxNights,
        coverUrl: row.photos[0]
          ? this.photoStorage.signedReadUrl(row.photos[0].storageKey)
          : null,
      })),
      total,
      page: page.page,
      pageSize: page.pageSize,
    };
  }

  async getExchange(listingId: string): Promise<ListingDetailView> {
    if (!isUuid(listingId)) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_FOUND,
        '房源不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    const listing = await this.prisma.homeListing.findFirst({
      where: { id: listingId, status: HomeListingStatus.ONLINE },
      include: listingDetailInclude,
    });
    if (!listing) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_FOUND,
        '房源不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    return toListingDetail(listing, (key) => this.photoStorage.signedReadUrl(key));
  }

  async apply(
    accountId: string,
    listingId: string,
    input: { checkInDate?: unknown; checkOutDate?: unknown },
  ): Promise<{ id: string; status: ListingApplicationStatus }> {
    await this.assertCanPublish(accountId);
    if (!isUuid(listingId)) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_FOUND,
        '房源不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    const listing = await this.prisma.homeListing.findUnique({
      where: { id: listingId },
      include: { stayRanges: true },
    });
    if (!listing) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_FOUND,
        '房源不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    if (listing.status !== HomeListingStatus.ONLINE) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_OPEN,
        '房源不是已上线，不能申请',
        HttpStatus.CONFLICT,
      );
    }
    if (listing.accountId === accountId) {
      throw new BusinessException(
        HomeListingErrorCode.APPLICATION_OWN,
        '不能申请自己的房源',
        HttpStatus.FORBIDDEN,
      );
    }
    const dates = assertApplicationDates({
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      today: beijingToday(),
      minNights: listing.minNights,
      maxNights: listing.maxNights,
      stayRanges: listing.stayRanges.map((range) => ({
        startDate: formatStoredDate(range.startDate),
        endDate: formatStoredDate(range.endDate),
      })),
    });
    const created = await this.prisma.listingApplication.create({
      data: {
        listingId,
        guestAccountId: accountId,
        checkInDate: toPgDate(dates.checkInDate),
        checkOutDate: toPgDate(dates.checkOutDate),
        nights: dates.nights,
        status: ListingApplicationStatus.PENDING,
      },
    });
    return { id: created.id, status: created.status };
  }

  private async assertCanPublish(accountId: string): Promise<void> {
    const realName = await this.prisma.accountRealNameVerification.findUnique({
      where: { accountId },
      select: { status: true },
    });
    if (realName?.status !== RealNameVerificationStatus.VERIFIED) {
      throw new BusinessException(
        HomeListingErrorCode.REAL_NAME_REQUIRED,
        '请先完成实名认证',
        HttpStatus.FORBIDDEN,
      );
    }
    const profile = await this.prisma.customerProfile.findUnique({
      where: { accountId },
      select: { profileCompletedAt: true },
    });
    if (!profile?.profileCompletedAt) {
      throw new BusinessException(
        ProfileErrorCode.PROFILE_NOT_COMPLETE,
        '请先完成个人资料编辑',
        HttpStatus.FORBIDDEN,
      );
    }
  }

  private async findOwned(accountId: string, listingId: string) {
    if (!isUuid(listingId)) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_FOUND,
        '房源不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    const listing = await this.prisma.homeListing.findUnique({
      where: { id: listingId },
      include: listingDetailInclude,
    });
    if (!listing || listing.accountId !== accountId) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_FOUND,
        '房源不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    return listing;
  }

  private async createListing(
    tx: Prisma.TransactionClient,
    accountId: string,
    normalized: NormalizedHomeListing,
  ) {
    await this.lockPhotos(tx, accountId, normalized.photoIds);
    await this.assertPhotosAvailable(tx, accountId, normalized.photoIds, null);
    const listing = await tx.homeListing.create({
      data: {
        accountId,
        status: HomeListingStatus.UNDER_REVIEW,
        ...this.listingFields(normalized),
        stayRanges: {
          create: normalized.stayRanges.map((range) => ({
            startDate: toPgDate(range.startDate),
            endDate: toPgDate(range.endDate),
            nights: range.nights,
          })),
        },
      },
    });
    await this.assignPhotos(tx, accountId, listing.id, normalized.photoIds, null);
    return listing;
  }

  private async replaceRejectedListing(
    tx: Prisma.TransactionClient,
    accountId: string,
    listingId: string,
    normalized: NormalizedHomeListing,
  ): Promise<string[]> {
    await this.lockPhotos(tx, accountId, normalized.photoIds, listingId);
    await this.assertPhotosAvailable(tx, accountId, normalized.photoIds, listingId);
    const claimed = await tx.homeListing.updateMany({
      where: { id: listingId, accountId, status: HomeListingStatus.REJECTED },
      data: {
        ...this.listingFields(normalized),
        status: HomeListingStatus.UNDER_REVIEW,
        rejectionReason: null,
      },
    });
    if (claimed.count !== 1) {
      const row = await tx.homeListing.findUnique({
        where: { id: listingId },
        select: { accountId: true },
      });
      if (!row || row.accountId !== accountId) {
        throw new BusinessException(
          HomeListingErrorCode.NOT_FOUND,
          '房源不存在',
          HttpStatus.NOT_FOUND,
        );
      }
      throw new BusinessException(
        HomeListingErrorCode.RESUBMIT_NOT_ALLOWED,
        '只有已拒绝的房源可以修改再交',
        HttpStatus.CONFLICT,
      );
    }
    const existingPhotos = await tx.homeListingPhoto.findMany({
      where: { listingId },
    });
    await tx.homeListingPhoto.updateMany({
      where: { listingId },
      data: { listingId: null, position: null },
    });
    await this.assignPhotos(tx, accountId, listingId, normalized.photoIds, null);
    const removed = existingPhotos.filter(
      (photo) => !normalized.photoIds.includes(photo.id),
    );
    if (removed.length > 0) {
      await tx.homeListingPhoto.deleteMany({
        where: { id: { in: removed.map((photo) => photo.id) } },
      });
    }
    await tx.homeListingStayRange.deleteMany({ where: { listingId } });
    await tx.homeListingStayRange.createMany({
      data: normalized.stayRanges.map((range) => ({
        listingId,
        startDate: toPgDate(range.startDate),
        endDate: toPgDate(range.endDate),
        nights: range.nights,
      })),
    });
    return removed.map((photo) => photo.storageKey);
  }

  private listingFields(normalized: NormalizedHomeListing) {
    return {
      name: normalized.name,
      placeName: normalized.placeName,
      latitude: new Prisma.Decimal(normalized.latitude),
      longitude: new Prisma.Decimal(normalized.longitude),
      addressLine: normalized.addressLine,
      homeType: normalized.homeType as HomeListingType,
      areaSquareMeters:
        normalized.areaSquareMeters === null
          ? null
          : new Prisma.Decimal(normalized.areaSquareMeters),
      bedroomCount: normalized.bedroomCount,
      bedCount: normalized.bedCount,
      guestCapacity: normalized.guestCapacity,
      checkInTime: normalized.checkInTime,
      checkOutTime: normalized.checkOutTime,
      minNights: normalized.minNights,
      maxNights: normalized.maxNights,
      cleaningNotes: normalized.cleaningNotes,
      amenities: normalized.amenities as HomeAmenity[],
      prohibitions: normalized.prohibitions as HomeProhibition[],
    };
  }

  private async lockPhotos(
    tx: Prisma.TransactionClient,
    accountId: string,
    photoIds: string[],
    listingId?: string,
  ): Promise<void> {
    if (listingId) {
      await tx.$queryRaw`
        SELECT "id" FROM "home_listing_photos"
        WHERE "account_id" = ${accountId}
          AND ("id" IN (${Prisma.join(photoIds)}) OR "listing_id" = ${listingId})
        FOR UPDATE
      `;
      return;
    }
    await tx.$queryRaw`
      SELECT "id" FROM "home_listing_photos"
      WHERE "account_id" = ${accountId}
        AND "id" IN (${Prisma.join(photoIds)})
      FOR UPDATE
    `;
  }

  private async assertPhotosAvailable(
    tx: Prisma.TransactionClient,
    accountId: string,
    photoIds: string[],
    allowedListingId: string | null,
  ): Promise<void> {
    const photos = await tx.homeListingPhoto.findMany({
      where: { id: { in: photoIds }, accountId },
    });
    if (photos.length !== photoIds.length) {
      throw new BusinessException(
        HomeListingErrorCode.PHOTO_NOT_FOUND,
        '照片不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    for (const photo of photos) {
      if (photo.listingId && photo.listingId !== allowedListingId) {
        throw new BusinessException(
          HomeListingErrorCode.PHOTO_NOT_FOUND,
          '照片不存在',
          HttpStatus.NOT_FOUND,
        );
      }
    }
  }

  private async assignPhotos(
    tx: Prisma.TransactionClient,
    accountId: string,
    listingId: string,
    photoIds: string[],
    allowedListingId: string | null,
  ): Promise<void> {
    for (let position = 0; position < photoIds.length; position += 1) {
      const updated = await tx.homeListingPhoto.updateMany({
        where: {
          id: photoIds[position],
          accountId,
          OR: allowedListingId
            ? [{ listingId: null }, { listingId: allowedListingId }]
            : [{ listingId: null }],
        },
        data: { listingId, position },
      });
      if (updated.count !== 1) {
        throw new BusinessException(
          HomeListingErrorCode.PHOTO_NOT_FOUND,
          '照片不存在',
          HttpStatus.NOT_FOUND,
        );
      }
    }
  }

  private async cleanupStalePhotos(
    accountId: string,
    keepIds: string[] = [],
  ): Promise<void> {
    try {
      const stale = await this.prisma.homeListingPhoto.findMany({
        where: {
          accountId,
          listingId: null,
          createdAt: { lt: new Date(Date.now() - STALE_PHOTO_MS) },
          ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}),
        },
      });
      for (const photo of stale) {
        await this.prisma.homeListingPhoto.delete({ where: { id: photo.id } });
        await this.photoStorage.delete(photo.storageKey);
      }
    } catch (error) {
      this.logger.warn(`Skipped stale home listing photo cleanup: ${String(error)}`);
    }
  }

  private async deleteStoredPhotos(storageKeys: string[]): Promise<void> {
    for (const storageKey of storageKeys) {
      await this.photoStorage.delete(storageKey).catch((error: unknown) => {
        this.logger.warn(`Failed to delete replaced home listing photo: ${String(error)}`);
      });
    }
  }

  private rethrowStayRangeConflict(error: unknown): never {
    if (error instanceof BusinessException) throw error;
    if (isStayRangeExclusionViolation(error)) {
      throw new BusinessException(
        HomeListingErrorCode.STAY_RANGE_OVERLAP,
        '日期段重叠',
      );
    }
    throw error;
  }
}
