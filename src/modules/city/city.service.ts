import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ObjectStorageService } from '../../common/storage/object-storage.service.js';
import { pageArgs } from '../../common/pagination.js';
import { detectIdCardImageType } from '../customer-profile/id-card-photo.util.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CityErrorCode } from './city.error.js';
import { EXPLORE_CITIES_COPY as COPY } from './explore-cities.copy.js';
import type { ExploreCitiesView, ExploreCityCard } from './explore-cities.types.js';
import type { UpdateCityDto } from './dto/update-city.dto.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const CITY_ID_PATTERN = /^[0-9]{6}$/;
const EXPLORE_CITY_NAME_MAX = 40;

export interface CityView {
  cityId: string;
  cityName: string | null;
  listingCount: number;
  coverImageKey: string | null;
  description: string | null;
  featured: boolean;
}

interface CityAggregateRow {
  cityId: string;
  cityName: string | null;
  listingCount: number;
  coverImageKey: string | null;
  description: string | null;
  featured: boolean;
}

@Injectable()
export class CityService {
  private readonly logger = new Logger(CityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly objectStorage: ObjectStorageService,
    private readonly configService: ConfigService,
  ) {}

  async listCities(query: {
    page?: number;
    pageSize?: number;
    cityName?: string;
  }): Promise<{ list: CityView[]; total: number; page: number; pageSize: number }> {
    const page = pageArgs(query.page, query.pageSize);
    const name = query.cityName?.trim();
    const { rows, total } = await this.queryCityList(name, page.skip, page.take);
    return { list: rows, total, page: page.page, pageSize: page.pageSize };
  }

  async getCity(cityId: string): Promise<CityView> {
    this.assertCityId(cityId);
    const agg = await this.aggregateCity(cityId);
    if (!agg) throw this.notFound();
    const config = await this.prisma.city.findUnique({ where: { cityId } });
    return {
      cityId,
      cityName: agg.cityName,
      listingCount: agg.listingCount,
      coverImageKey: config?.coverImageKey ?? null,
      description: config?.description ?? null,
      featured: config?.featured ?? false,
    };
  }

  async saveCity(
    operatorId: string,
    cityId: string,
    body: UpdateCityDto,
  ): Promise<CityView> {
    this.assertCityId(cityId);
    const coverImageKey = this.normalizeCoverImageKey(body.coverImageKey);
    const description = this.normalizeDescription(body.description);
    const featured = body.featured;

    const exists = await this.prisma.homeListing.findFirst({
      where: { cityId },
      select: { id: true },
    });
    if (!exists) throw this.notFound();

    const previous = await this.prisma.city.findUnique({ where: { cityId } });
    await this.prisma.city.upsert({
      where: { cityId },
      create: {
        cityId,
        coverImageKey,
        description,
        featured,
        updatedById: operatorId,
      },
      update: {
        coverImageKey,
        description,
        featured,
        updatedById: operatorId,
      },
    });
    if (previous?.coverImageKey && previous.coverImageKey !== coverImageKey) {
      await this.deleteCover(previous.coverImageKey);
    }
    return this.getCity(cityId);
  }

  async listExploreCities(name?: string): Promise<ExploreCitiesView> {
    const keyword = this.normalizeExploreCityName(name);
    const rows = await this.queryExploreCities(keyword);
    const cards = rows.map(toExploreCityCard);
    const searching = keyword !== undefined;
    const featuredItems = searching
      ? []
      : cards.filter((_, index) => rows[index]?.featured === true);
    const restItems = searching
      ? cards
      : cards.filter((_, index) => rows[index]?.featured !== true);
    const hasAny = cards.length > 0;

    return {
      searchPlaceholder: COPY.searchPlaceholder,
      featured: {
        visible: !searching && featuredItems.length > 0,
        title: COPY.featured.title,
        lead: COPY.featured.lead,
        en: COPY.featured.en,
        season: COPY.featured.season,
        find: COPY.featured.find,
        items: featuredItems,
      },
      cities: {
        visible: searching ? hasAny : hasAny || featuredItems.length > 0,
        title: COPY.cities.title,
        more: COPY.cities.more,
        items: restItems,
      },
    };
  }

  async listCityListings(
    cityId: string,
    query: { page?: number; pageSize?: number },
  ): Promise<{
    list: Array<{
      id: string;
      name: string;
      homeType: string;
      status: string;
      createdAt: Date;
    }>;
    total: number;
    page: number;
    pageSize: number;
  }> {
    this.assertCityId(cityId);
    const agg = await this.aggregateCity(cityId);
    if (!agg) throw this.notFound();

    const page = pageArgs(query.page, query.pageSize);
    const [total, rows] = await Promise.all([
      this.prisma.homeListing.count({ where: { cityId } }),
      this.prisma.homeListing.findMany({
        where: { cityId },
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

  async uploadCover(bytes: Buffer): Promise<{ imageKey: string }> {
    const cdnBaseUrl = this.cdnBaseUrl();
    if (!this.objectStorage.enabled || !cdnBaseUrl) {
      throw new BusinessException(
        CommonErrorCode.INTERNAL_ERROR,
        '对象存储未配置',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
    if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
      throw this.coverImageInvalid();
    }
    const contentType = detectIdCardImageType(bytes);
    if (!contentType) {
      throw this.coverImageInvalid();
    }
    const extension = contentType === 'image/png' ? '.png' : '.jpg';
    const key = `cities/${randomUUID()}${extension}`;
    await this.objectStorage.put(key, bytes, contentType);
    return { imageKey: this.objectStorage.publicUrl(key) };
  }

  private normalizeExploreCityName(name?: string): string | undefined {
    if (name == null) return undefined;
    if (typeof name !== 'string') {
      throw new BusinessException(
        CommonErrorCode.VALIDATION_ERROR,
        '搜索关键词必须是字符串',
        HttpStatus.BAD_REQUEST,
      );
    }
    const trimmed = name.trim();
    if (!trimmed) return undefined;
    if (trimmed.length > EXPLORE_CITY_NAME_MAX) {
      throw new BusinessException(
        CommonErrorCode.VALIDATION_ERROR,
        '搜索关键词不能超过 40 字',
        HttpStatus.BAD_REQUEST,
      );
    }
    return trimmed;
  }

  private async queryExploreCities(keyword?: string): Promise<CityAggregateRow[]> {
    if (keyword) {
      const pattern = `%${escapeLikePattern(keyword)}%`;
      return this.prisma.$queryRaw<CityAggregateRow[]>`
        SELECT
          l.city_id AS "cityId",
          MAX(l.city_name) AS "cityName",
          COUNT(*)::int AS "listingCount",
          c.cover_image_key AS "coverImageKey",
          c.description AS "description",
          COALESCE(c.featured, false) AS "featured"
        FROM home_listings l
        LEFT JOIN cities c ON c.city_id = l.city_id
        WHERE l.status = 'ONLINE'::"HomeListingStatus"
          AND l.city_id IS NOT NULL
          AND l.city_name ILIKE ${pattern} ESCAPE '\\'
        GROUP BY l.city_id, c.cover_image_key, c.description, c.featured
        ORDER BY COUNT(*) DESC, MAX(l.city_name) ASC
      `;
    }

    return this.prisma.$queryRaw<CityAggregateRow[]>`
      SELECT
        l.city_id AS "cityId",
        MAX(l.city_name) AS "cityName",
        COUNT(*)::int AS "listingCount",
        c.cover_image_key AS "coverImageKey",
        c.description AS "description",
        COALESCE(c.featured, false) AS "featured"
      FROM home_listings l
      LEFT JOIN cities c ON c.city_id = l.city_id
      WHERE l.status = 'ONLINE'::"HomeListingStatus"
        AND l.city_id IS NOT NULL
      GROUP BY l.city_id, c.cover_image_key, c.description, c.featured
      ORDER BY COUNT(*) DESC, MAX(l.city_name) ASC
    `;
  }

  private async queryCityList(
    name: string | undefined,
    skip: number,
    take: number,
  ): Promise<{ rows: CityAggregateRow[]; total: number }> {
    if (name) {
      const pattern = `%${name}%`;
      const rows = await this.prisma.$queryRaw<CityAggregateRow[]>`
        SELECT
          l.city_id AS "cityId",
          MAX(l.city_name) AS "cityName",
          COUNT(*)::int AS "listingCount",
          c.cover_image_key AS "coverImageKey",
          c.description AS "description",
          COALESCE(c.featured, false) AS "featured"
        FROM home_listings l
        LEFT JOIN cities c ON c.city_id = l.city_id
        WHERE l.city_id IS NOT NULL AND l.city_name ILIKE ${pattern}
        GROUP BY l.city_id, c.cover_image_key, c.description, c.featured
        ORDER BY COUNT(*) DESC, l.city_id ASC
        LIMIT ${take} OFFSET ${skip}
      `;
      const count = await this.prisma.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS "total"
        FROM (
          SELECT l.city_id FROM home_listings l
          WHERE l.city_id IS NOT NULL AND l.city_name ILIKE ${pattern}
          GROUP BY l.city_id
        ) t
      `;
      return { rows, total: Number(count[0]?.total ?? 0) };
    }

    const rows = await this.prisma.$queryRaw<CityAggregateRow[]>`
      SELECT
        l.city_id AS "cityId",
        MAX(l.city_name) AS "cityName",
        COUNT(*)::int AS "listingCount",
        c.cover_image_key AS "coverImageKey",
        c.description AS "description",
        COALESCE(c.featured, false) AS "featured"
      FROM home_listings l
      LEFT JOIN cities c ON c.city_id = l.city_id
      WHERE l.city_id IS NOT NULL
      GROUP BY l.city_id, c.cover_image_key, c.description, c.featured
      ORDER BY COUNT(*) DESC, l.city_id ASC
      LIMIT ${take} OFFSET ${skip}
    `;
    const count = await this.prisma.$queryRaw<Array<{ total: number }>>`
      SELECT COUNT(*)::int AS "total"
      FROM (
        SELECT l.city_id FROM home_listings l
        WHERE l.city_id IS NOT NULL
        GROUP BY l.city_id
      ) t
    `;
    return { rows, total: Number(count[0]?.total ?? 0) };
  }

  private async aggregateCity(
    cityId: string,
  ): Promise<{ cityName: string | null; listingCount: number } | null> {
    const rows = await this.prisma.$queryRaw<
      Array<{ cityName: string | null; listingCount: number }>
    >`
      SELECT MAX(l.city_name) AS "cityName", COUNT(*)::int AS "listingCount"
      FROM home_listings l
      WHERE l.city_id = ${cityId}
      GROUP BY l.city_id
    `;
    return rows[0] ?? null;
  }

  private normalizeCoverImageKey(value: unknown): string | null {
    if (value == null) return null;
    if (typeof value !== 'string') throw this.coverImageKeyInvalid();
    const trimmed = value.trim();
    if (!trimmed) return null;
    const base = this.cdnBaseUrl();
    if (
      base &&
      trimmed.startsWith(`${base}/cities/`) &&
      !trimmed.includes('..')
    ) {
      return trimmed;
    }
    throw this.coverImageKeyInvalid();
  }

  private normalizeDescription(value: unknown): string | null {
    if (value == null) return null;
    if (typeof value !== 'string') {
      throw new BusinessException(
        CommonErrorCode.VALIDATION_ERROR,
        '描述必须是字符串',
        HttpStatus.BAD_REQUEST,
      );
    }
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (trimmed.length > 1000) {
      throw new BusinessException(
        CommonErrorCode.VALIDATION_ERROR,
        '描述不能超过 1000 字',
        HttpStatus.BAD_REQUEST,
      );
    }
    return trimmed;
  }

  private assertCityId(cityId: string): void {
    if (!CITY_ID_PATTERN.test(cityId)) throw this.notFound();
  }

  private cdnBaseUrl(): string {
    return (
      this.configService.get<string>('storage.cos.cdnBaseUrl') ?? ''
    ).replace(/\/$/, '');
  }

  private async deleteCover(key: string): Promise<void> {
    const base = `${this.cdnBaseUrl()}/cities/`;
    if (!base || !key.startsWith(base)) return;
    const storageKey = key.slice(this.cdnBaseUrl().length + 1);
    try {
      await this.objectStorage.delete(storageKey);
    } catch (error) {
      this.logger.warn(
        `Failed to delete replaced city cover ${storageKey}: ${String(error)}`,
      );
    }
  }

  private notFound(): BusinessException {
    return new BusinessException(
      CityErrorCode.CITY_NOT_FOUND,
      '城市不存在',
      HttpStatus.NOT_FOUND,
    );
  }

  private coverImageInvalid(): BusinessException {
    return new BusinessException(
      CityErrorCode.COVER_IMAGE_INVALID,
      '封面需为 5MB 以内的 JPG 或 PNG',
      HttpStatus.BAD_REQUEST,
    );
  }

  private coverImageKeyInvalid(): BusinessException {
    return new BusinessException(
      CityErrorCode.COVER_IMAGE_KEY_INVALID,
      '封面地址不正确',
      HttpStatus.BAD_REQUEST,
    );
  }
}

function toExploreCityCard(row: CityAggregateRow): ExploreCityCard {
  return {
    cityId: row.cityId,
    cityName: row.cityName,
    coverImageKey: row.coverImageKey,
    description: row.description,
  };
}

function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}
