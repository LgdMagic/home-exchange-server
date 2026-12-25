import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  HomeListingStatus,
  HomeListingType,
} from '../../generated/prisma/enums.js';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { pageArgs } from '../../common/pagination.js';
import { isUuid } from '../../common/uuid.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { HomeListingErrorCode } from './home-listing.error.js';
import { HomeListingPhotoStorage } from './home-listing-photo.storage.js';
import {
  toListingDetail,
  type ListingDetailView,
} from './listing.presenter.js';

const detailInclude = {
  photos: true,
  stayRanges: true,
} satisfies Prisma.HomeListingInclude;

@Injectable()
export class AdminListingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly photoStorage: HomeListingPhotoStorage,
  ) {}

  async list(query: {
    page?: number;
    pageSize?: number;
    status?: string;
    name?: string;
    homeType?: string;
  }): Promise<{
    list: Array<{
      id: string;
      name: string;
      homeType: HomeListingType;
      status: HomeListingStatus;
      createdAt: Date;
    }>;
    total: number;
    page: number;
    pageSize: number;
  }> {
    const page = pageArgs(query.page, query.pageSize);
    const where: Prisma.HomeListingWhereInput = {};
    if (query.status) where.status = query.status as HomeListingStatus;
    if (query.homeType) where.homeType = query.homeType as HomeListingType;
    const name = query.name?.trim();
    if (name) where.name = { contains: name, mode: 'insensitive' };
    const [total, rows] = await Promise.all([
      this.prisma.homeListing.count({ where }),
      this.prisma.homeListing.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: page.skip,
        take: page.take,
        select: {
          id: true,
          name: true,
          homeType: true,
          status: true,
          createdAt: true,
        },
      }),
    ]);
    return { list: rows, total, page: page.page, pageSize: page.pageSize };
  }

  async get(listingId: string): Promise<ListingDetailView> {
    const listing = await this.find(listingId);
    return toListingDetail(listing, (key) => this.photoStorage.signedReadUrl(key));
  }

  async approve(listingId: string): Promise<{ id: string; status: HomeListingStatus }> {
    return this.transition(listingId, HomeListingStatus.UNDER_REVIEW, HomeListingStatus.ONLINE, {
      rejectionReason: null,
      onlineAt: new Date(),
    });
  }

  async reject(
    listingId: string,
    reason: unknown,
  ): Promise<{ id: string; status: HomeListingStatus }> {
    const text = typeof reason === 'string' ? reason.trim() : '';
    if (!text) {
      throw new BusinessException(
        HomeListingErrorCode.REJECT_REASON_REQUIRED,
        '请填写拒绝原因',
      );
    }
    if (text.length > 500) {
      throw new BusinessException(
        CommonErrorCode.VALIDATION_ERROR,
        '拒绝原因不能超过 500 个字',
      );
    }
    return this.transition(listingId, HomeListingStatus.UNDER_REVIEW, HomeListingStatus.REJECTED, {
      rejectionReason: text,
    });
  }

  async unlist(listingId: string): Promise<{ id: string; status: HomeListingStatus }> {
    return this.transition(listingId, HomeListingStatus.ONLINE, HomeListingStatus.UNLISTED);
  }

  async relist(listingId: string): Promise<{ id: string; status: HomeListingStatus }> {
    return this.transition(listingId, HomeListingStatus.UNLISTED, HomeListingStatus.ONLINE, {
      onlineAt: new Date(),
    });
  }

  private async transition(
    listingId: string,
    from: HomeListingStatus,
    to: HomeListingStatus,
    extra: { rejectionReason?: string | null; onlineAt?: Date } = {},
  ): Promise<{ id: string; status: HomeListingStatus }> {
    if (!isUuid(listingId)) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_FOUND,
        '房源不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    const updated = await this.prisma.homeListing.updateMany({
      where: { id: listingId, status: from },
      data: { status: to, ...extra },
    });
    if (updated.count === 1) return { id: listingId, status: to };
    const exists = await this.prisma.homeListing.findUnique({
      where: { id: listingId },
      select: { id: true },
    });
    if (!exists) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_FOUND,
        '房源不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    throw new BusinessException(
      HomeListingErrorCode.STATUS_CONFLICT,
      '当前状态不允许该操作',
      HttpStatus.CONFLICT,
    );
  }

  private async find(listingId: string) {
    if (!isUuid(listingId)) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_FOUND,
        '房源不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    const listing = await this.prisma.homeListing.findUnique({
      where: { id: listingId },
      include: detailInclude,
    });
    if (!listing) {
      throw new BusinessException(
        HomeListingErrorCode.NOT_FOUND,
        '房源不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    return listing;
  }
}
