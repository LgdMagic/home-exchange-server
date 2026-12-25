import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client.js';
import { HomeListingStatus } from '../../generated/prisma/enums.js';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { pageArgs } from '../../common/pagination.js';
import { ObjectStorageService } from '../../common/storage/object-storage.service.js';
import { isUuid } from '../../common/uuid.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { detectIdCardImageType } from '../customer-profile/id-card-photo.util.js';
import { HomeListingPhotoStorage } from '../home-listing/home-listing-photo.storage.js';
import { EXPLORE_FEED_COPY as COPY } from './explore-feed.copy.js';
import { ExploreFeedErrorCode } from './explore-feed.error.js';
import type {
  AdminExploreFeedView,
  AdminExploreHome,
  ExploreCityCard,
  ExploreDiscoverCard,
  ExploreFeedView,
  ExploreLivingInCityCard,
  ExploreStoryCard,
  ExploreWeekendCard,
  ExploreWomenSafeCard,
  StoredExploreFeed,
  StoredExploreWeekend,
} from './explore-feed.types.js';

const PUBLISHED_ID = 'published';
const CITY_ID_PATTERN = /^[0-9]{6}$/;
const WEEKEND_COPY_MAX = 80;
const STORY_TITLE_MAX = 80;
const STORY_MEMBER_MAX = 40;
const STORY_CITY_MAX = 40;
const STORY_QUOTE_MAX = 300;
const MAX_HOMES = 2;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_PREFIX = 'explore-feed/';

type ListingCoverRow = {
  id: string;
  name: string;
  cityId: string | null;
  cityName: string | null;
  placeName: string | null;
  status: HomeListingStatus;
  photos: Array<{ storageKey: string }>;
  account?: { nickname: string | null };
};

const EMPTY_WEEKEND: ExploreWeekendCard = {
  visible: false,
  title: COPY.weekend.title,
  readStory: COPY.weekend.readStory,
  text1: null,
  text2: null,
  departureCity: null,
  arrivalCity: null,
  livingDays: null,
};

@Injectable()
export class ExploreFeedService {
  private readonly logger = new Logger(ExploreFeedService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly photoStorage: HomeListingPhotoStorage,
    private readonly objectStorage: ObjectStorageService,
    private readonly configService: ConfigService,
  ) {}

  async getPublished(): Promise<ExploreFeedView> {
    const stored = await this.loadStored();
    const [wantedCities, womenSafeHomes] = await Promise.all([
      this.listWantedCities(),
      this.listWomenSafeHomes(),
    ]);
    const weekend = stored?.weekend
      ? await this.buildWeekend(stored.weekend)
      : EMPTY_WEEKEND;
    const discoverItems = stored
      ? await this.listDiscoverHomes(stored.listingIds)
      : [];

    return {
      header: COPY.header,
      wantedCities: {
        visible: wantedCities.length > 0,
        title: COPY.wantedCities.title,
        lead: COPY.wantedCities.lead,
        showAll: true,
        items: wantedCities,
      },
      livingInCity: {
        visible: true,
        title: COPY.livingInCity.title,
        en: COPY.livingInCity.en,
        lead: COPY.livingInCity.lead,
        readStory: COPY.livingInCity.readStory,
        item: stored?.livingInCity ?? null,
      },
      stories: {
        visible: true,
        title: COPY.stories.title,
        en: COPY.stories.en,
        lead: COPY.stories.lead,
        readStory: COPY.stories.readStory,
        stiry: stored?.stiry ?? null,
        weekend: stored?.weekend ? weekend : null,
      },
      weekend,
      womenSafeHomes: {
        visible: womenSafeHomes.length > 0,
        title: COPY.womenSafeHomes.title,
        lead: COPY.womenSafeHomes.lead,
        showAll: true,
        items: womenSafeHomes,
      },
      discoverHomes: {
        visible: discoverItems.length > 0,
        title: COPY.discoverHomes.title,
        lead: COPY.discoverHomes.lead,
        showAll: true,
        items: discoverItems,
      },
    };
  }

  async getForAdmin(): Promise<AdminExploreFeedView> {
    const stored = await this.loadStored();
    if (!stored) {
      return {
        published: false,
        homes: [],
        livingInCity: null,
        stiry: null,
        weekend: null,
      };
    }
    const homes = await this.resolveAdminHomes(stored.listingIds);
    const weekend = stored.weekend
      ? await this.resolveAdminWeekend(stored.weekend)
      : null;
    return {
      published: true,
      homes,
      livingInCity: stored.livingInCity,
      stiry: stored.stiry,
      weekend,
    };
  }

  async publish(operatorId: string, body: unknown): Promise<AdminExploreFeedView> {
    const content = await this.normalize(body);
    const previous = await this.prisma.exploreFeedConfig.findUnique({
      where: { id: PUBLISHED_ID },
    });
    await this.prisma.exploreFeedConfig.upsert({
      where: { id: PUBLISHED_ID },
      create: {
        id: PUBLISHED_ID,
        content: content as unknown as Prisma.InputJsonValue,
        updatedById: operatorId,
      },
      update: {
        content: content as unknown as Prisma.InputJsonValue,
        updatedById: operatorId,
      },
    });
    if (previous) {
      await this.deleteUnused(this.readStored(previous.content), content);
    }
    return this.getForAdmin();
  }

  async uploadImage(bytes: Buffer): Promise<{ imageKey: string }> {
    const cdnBaseUrl = this.cdnBaseUrl();
    if (!this.objectStorage.enabled || !cdnBaseUrl) {
      throw new BusinessException(
        CommonErrorCode.INTERNAL_ERROR,
        '对象存储未配置',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
    if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
      throw new BusinessException(
        ExploreFeedErrorCode.IMAGE_INVALID,
        '封面需为 5MB 以内的 JPG 或 PNG',
        HttpStatus.BAD_REQUEST,
      );
    }
    const contentType = detectIdCardImageType(bytes);
    if (!contentType) {
      throw new BusinessException(
        ExploreFeedErrorCode.IMAGE_INVALID,
        '封面需为 5MB 以内的 JPG 或 PNG',
        HttpStatus.BAD_REQUEST,
      );
    }
    const extension = contentType === 'image/png' ? '.png' : '.jpg';
    const key = `${IMAGE_PREFIX}${randomUUID()}${extension}`;
    await this.objectStorage.put(key, bytes, contentType);
    return { imageKey: this.objectStorage.publicUrl(key) };
  }

  async listOnlineListings(query: { page?: number; pageSize?: number; name?: string }): Promise<{
    list: Array<{ id: string; name: string; cityName: string | null; status: HomeListingStatus }>;
    total: number;
    page: number;
    pageSize: number;
  }> {
    const page = pageArgs(query.page, query.pageSize);
    const where: Prisma.HomeListingWhereInput = { status: HomeListingStatus.ONLINE };
    const name = query.name?.trim();
    if (name) where.name = { contains: name, mode: 'insensitive' };
    const [total, rows] = await Promise.all([
      this.prisma.homeListing.count({ where }),
      this.prisma.homeListing.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: page.skip,
        take: page.take,
        select: { id: true, name: true, cityName: true, status: true },
      }),
    ]);
    return { list: rows, total, page: page.page, pageSize: page.pageSize };
  }

  async listCities(): Promise<{
    list: Array<{ cityId: string; cityName: string | null }>;
    total: number;
  }> {
    const rows = await this.prisma.$queryRaw<Array<{ cityId: string; cityName: string | null }>>`
      SELECT l.city_id AS "cityId", MAX(l.city_name) AS "cityName"
      FROM home_listings l
      WHERE l.city_id IS NOT NULL
      GROUP BY l.city_id
      ORDER BY MAX(l.city_name) ASC
    `;
    return { list: rows, total: rows.length };
  }

  private async loadStored(): Promise<StoredExploreFeed | null> {
    const row = await this.prisma.exploreFeedConfig.findUnique({
      where: { id: PUBLISHED_ID },
    });
    if (!row) return null;
    return this.readStored(row.content);
  }

  private readStored(content: unknown): StoredExploreFeed | null {
    if (!content || typeof content !== 'object' || Array.isArray(content)) return null;
    const record = content as Record<string, unknown>;
    const listingIds = Array.isArray(record.listingIds)
      ? record.listingIds.filter((id): id is string => typeof id === 'string' && isUuid(id))
      : [];
    return {
      listingIds,
      livingInCity: this.readLivingInCity(record.livingInCity),
      stiry: this.readStory(record.stiry),
      weekend: this.readWeekend(record.weekend),
    };
  }

  private readLivingInCity(value: unknown): ExploreLivingInCityCard | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    const story = {
      imageKey: typeof record.imageKey === 'string' ? record.imageKey.trim() : '',
      title: typeof record.title === 'string' ? record.title.trim() : '',
      cityName: typeof record.cityName === 'string' ? record.cityName.trim() : '',
      quote: typeof record.quote === 'string' ? record.quote.trim() : '',
    };
    if (!story.imageKey && !story.title && !story.cityName && !story.quote) return null;
    return story;
  }

  private readStory(value: unknown): ExploreStoryCard | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    const story = {
      imageKey: typeof record.imageKey === 'string' ? record.imageKey.trim() : '',
      title: typeof record.title === 'string' ? record.title.trim() : '',
      memberName: typeof record.memberName === 'string' ? record.memberName.trim() : '',
      cityName: typeof record.cityName === 'string' ? record.cityName.trim() : '',
      quote: typeof record.quote === 'string' ? record.quote.trim() : '',
    };
    if (!story.imageKey && !story.title && !story.memberName && !story.cityName && !story.quote) {
      return null;
    }
    return story;
  }

  private readWeekend(value: unknown): StoredExploreWeekend | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    if (
      typeof record.text1 !== 'string' ||
      typeof record.text2 !== 'string' ||
      typeof record.departureCityId !== 'string' ||
      typeof record.arrivalCityId !== 'string'
    ) {
      return null;
    }
    const weekend = {
      text1: record.text1.trim(),
      text2: record.text2.trim(),
      departureCityId: record.departureCityId.trim(),
      arrivalCityId: record.arrivalCityId.trim(),
      livingDays:
        typeof record.livingDays === 'number' && Number.isInteger(record.livingDays)
          ? record.livingDays
          : 0,
    };
    if (
      !weekend.text1 ||
      !weekend.text2 ||
      !CITY_ID_PATTERN.test(weekend.departureCityId) ||
      !CITY_ID_PATTERN.test(weekend.arrivalCityId)
    ) {
      return null;
    }
    if (weekend.livingDays < 1) return { ...weekend, livingDays: 0 };
    return weekend;
  }

  private async listWantedCities(): Promise<ExploreCityCard[]> {
    return this.prisma.$queryRaw<ExploreCityCard[]>`
      SELECT
        l.city_id AS "cityId",
        MAX(l.city_name) AS "cityName",
        c.cover_image_key AS "coverImageKey",
        c.description AS "description"
      FROM home_listings l
      LEFT JOIN cities c ON c.city_id = l.city_id
      WHERE l.status = 'ONLINE'::"HomeListingStatus" AND l.city_id IS NOT NULL
      GROUP BY l.city_id, c.cover_image_key, c.description
      ORDER BY COUNT(*) DESC, MAX(l.city_name) ASC
      LIMIT 2
    `;
  }

  private async listWomenSafeHomes(): Promise<ExploreWomenSafeCard[]> {
    const rows = await this.prisma.homeListing.findMany({
      where: { status: HomeListingStatus.ONLINE, womenSafe: true },
      orderBy: [{ onlineAt: { sort: 'desc', nulls: 'last' } }, { name: 'asc' }],
      take: 2,
      include: {
        photos: { where: { position: 0 }, take: 1 },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      cityName: row.cityName,
      coverUrl: this.coverUrl(row),
      hostLabel: COPY.womenSafeHomes.hostLabel,
      homeTypeLabel: COPY.womenSafeHomes.homeTypeLabel,
      badge: COPY.womenSafeHomes.badge,
    }));
  }

  private async listDiscoverHomes(listingIds: string[]): Promise<ExploreDiscoverCard[]> {
    if (listingIds.length === 0) return [];
    const rows = await this.prisma.homeListing.findMany({
      where: { id: { in: listingIds }, status: HomeListingStatus.ONLINE },
      include: {
        photos: { where: { position: 0 }, take: 1 },
        account: { select: { nickname: true } },
      },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const cards: ExploreDiscoverCard[] = [];
    for (const id of listingIds) {
      const row = byId.get(id);
      if (!row) continue;
      cards.push({
        id: row.id,
        name: row.name,
        cityName: row.cityName,
        placeName: row.placeName,
        hostNickname: row.account.nickname,
        coverUrl: this.coverUrl(row),
      });
    }
    return cards;
  }

  private async buildWeekend(weekend: StoredExploreWeekend): Promise<ExploreWeekendCard> {
    const names = await this.cityNames([weekend.departureCityId, weekend.arrivalCityId]);
    return {
      visible: true,
      title: COPY.weekend.title,
      readStory: COPY.weekend.readStory,
      text1: weekend.text1,
      text2: weekend.text2,
      departureCity: {
        cityId: weekend.departureCityId,
        cityName: names.get(weekend.departureCityId) ?? null,
      },
      arrivalCity: {
        cityId: weekend.arrivalCityId,
        cityName: names.get(weekend.arrivalCityId) ?? null,
      },
      livingDays: weekend.livingDays >= 1 ? weekend.livingDays : null,
    };
  }

  private async resolveAdminWeekend(weekend: StoredExploreWeekend) {
    const names = await this.cityNames([weekend.departureCityId, weekend.arrivalCityId]);
    return {
      text1: weekend.text1,
      text2: weekend.text2,
      departureCityId: weekend.departureCityId,
      departureCityName: names.get(weekend.departureCityId) ?? null,
      arrivalCityId: weekend.arrivalCityId,
      arrivalCityName: names.get(weekend.arrivalCityId) ?? null,
      livingDays: weekend.livingDays >= 1 ? weekend.livingDays : null,
    };
  }

  private async resolveAdminHomes(listingIds: string[]): Promise<AdminExploreHome[]> {
    if (listingIds.length === 0) return [];
    const rows = await this.prisma.homeListing.findMany({
      where: { id: { in: listingIds } },
      select: { id: true, name: true, cityName: true, status: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const homes: AdminExploreHome[] = [];
    for (const id of listingIds) {
      const row = byId.get(id);
      if (!row) {
        homes.push({ listingId: id, name: '', cityName: null, status: 'MISSING' });
        continue;
      }
      homes.push({
        listingId: row.id,
        name: row.name,
        cityName: row.cityName,
        status: row.status,
      });
    }
    return homes;
  }

  private async cityNames(cityIds: string[]): Promise<Map<string, string | null>> {
    const unique = [...new Set(cityIds.filter(Boolean))];
    if (unique.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<Array<{ cityId: string; cityName: string | null }>>`
      SELECT l.city_id AS "cityId", MAX(l.city_name) AS "cityName"
      FROM home_listings l
      WHERE l.city_id IN (${Prisma.join(unique)})
      GROUP BY l.city_id
    `;
    return new Map(rows.map((row) => [row.cityId, row.cityName]));
  }

  private async normalize(body: unknown): Promise<StoredExploreFeed> {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw this.typeError();
    }
    const record = body as Record<string, unknown>;
    const listingIds = this.parseListingIds(record.listingIds);
    const livingInCity = this.parseLivingInCity(record.livingInCity);
    const stiry = this.parseStory(
      record.stiry,
      ExploreFeedErrorCode.STORIES_INVALID,
      '请补上 Stiry',
    );
    const weekend = this.parseWeekend(record.weekend);
    if (
      listingIds.length === 0 &&
      !livingInCity &&
      !stiry &&
      !weekend
    ) {
      throw new BusinessException(
        CommonErrorCode.VALIDATION_ERROR,
        '请至少填写一个模块',
      );
    }
    await this.assertOnlineDistinct(listingIds);
    if (weekend) {
      await this.assertKnownCities([weekend.departureCityId, weekend.arrivalCityId]);
    }
    return { listingIds, livingInCity, stiry, weekend };
  }

  private parseListingIds(value: unknown): string[] {
    if (value == null) return [];
    if (!Array.isArray(value) || !value.every((id) => typeof id === 'string')) {
      throw this.typeError();
    }
    const ids = value.map((id) => id.trim()).filter(Boolean);
    if (ids.length === 0) return [];
    if (ids.length > MAX_HOMES || new Set(ids).size !== ids.length || !ids.every(isUuid)) {
      throw new BusinessException(
        ExploreFeedErrorCode.LISTINGS_INVALID,
        '需要 2 套已上线房源',
      );
    }
    return ids;
  }

  private async assertOnlineDistinct(listingIds: string[]): Promise<void> {
    if (listingIds.length === 0) return;
    const rows = await this.prisma.homeListing.findMany({
      where: { id: { in: listingIds }, status: HomeListingStatus.ONLINE },
      select: { id: true },
    });
    if (rows.length !== listingIds.length) {
      throw new BusinessException(
        ExploreFeedErrorCode.LISTINGS_INVALID,
        '需要 2 套已上线房源',
      );
    }
  }

  private parseLivingInCity(value: unknown): ExploreLivingInCityCard | null {
    if (value == null) return null;
    if (typeof value !== 'object' || Array.isArray(value)) throw this.typeError();
    const record = value as Record<string, unknown>;
    const imageKey = typeof record.imageKey === 'string' ? record.imageKey.trim() : '';
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    const cityName = typeof record.cityName === 'string' ? record.cityName.trim() : '';
    const quote = typeof record.quote === 'string' ? record.quote.trim() : '';
    if (!imageKey && !title && !cityName && !quote) return null;
    if (imageKey && !this.isExploreFeedImage(imageKey)) {
      throw new BusinessException(
        ExploreFeedErrorCode.LIVING_IN_CITY_INVALID,
        '请补上当地人的日常',
      );
    }
    if (
      title.length > STORY_TITLE_MAX ||
      cityName.length > STORY_CITY_MAX ||
      quote.length > STORY_QUOTE_MAX
    ) {
      throw new BusinessException(
        ExploreFeedErrorCode.LIVING_IN_CITY_INVALID,
        '请补上当地人的日常',
      );
    }
    return { imageKey, title, cityName, quote };
  }

  private parseStory(
    value: unknown,
    code: ExploreFeedErrorCode,
    message: string,
  ): ExploreStoryCard | null {
    if (value == null) return null;
    if (typeof value !== 'object' || Array.isArray(value)) throw this.typeError();
    const record = value as Record<string, unknown>;
    const imageKey = typeof record.imageKey === 'string' ? record.imageKey.trim() : '';
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    const memberName = typeof record.memberName === 'string' ? record.memberName.trim() : '';
    const cityName = typeof record.cityName === 'string' ? record.cityName.trim() : '';
    const quote = typeof record.quote === 'string' ? record.quote.trim() : '';
    if (!imageKey && !title && !memberName && !cityName && !quote) return null;
    if (imageKey && !this.isExploreFeedImage(imageKey)) {
      throw new BusinessException(code, message);
    }
    if (
      title.length > STORY_TITLE_MAX ||
      memberName.length > STORY_MEMBER_MAX ||
      cityName.length > STORY_CITY_MAX ||
      quote.length > STORY_QUOTE_MAX
    ) {
      throw new BusinessException(code, message);
    }
    return { imageKey, title, memberName, cityName, quote };
  }

  private parseWeekend(value: unknown): StoredExploreWeekend | null {
    if (value == null) return null;
    if (typeof value !== 'object' || Array.isArray(value)) throw this.typeError();
    const record = value as Record<string, unknown>;
    const text1 = typeof record.text1 === 'string' ? record.text1.trim() : '';
    const text2 = typeof record.text2 === 'string' ? record.text2.trim() : '';
    const departureCityId =
      typeof record.departureCityId === 'string' ? record.departureCityId.trim() : '';
    const arrivalCityId =
      typeof record.arrivalCityId === 'string' ? record.arrivalCityId.trim() : '';
    const livingDays = record.livingDays;
    const hasLivingDays = livingDays != null;
    if (!text1 && !text2 && !departureCityId && !arrivalCityId && !hasLivingDays) {
      return null;
    }
    if (!text1 || !text2 || text1.length > WEEKEND_COPY_MAX || text2.length > WEEKEND_COPY_MAX) {
      throw new BusinessException(
        ExploreFeedErrorCode.WEEKEND_COPY_INVALID,
        '请补上文案',
      );
    }
    if (typeof livingDays !== 'number' || !Number.isInteger(livingDays) || livingDays < 1) {
      throw new BusinessException(
        ExploreFeedErrorCode.WEEKEND_COPY_INVALID,
        '请填写 Living Days',
      );
    }
    if (!CITY_ID_PATTERN.test(departureCityId) || !CITY_ID_PATTERN.test(arrivalCityId)) {
      throw new BusinessException(
        ExploreFeedErrorCode.WEEKEND_CITY_INVALID,
        '请选择城市',
      );
    }
    if (departureCityId === arrivalCityId) {
      throw new BusinessException(
        ExploreFeedErrorCode.WEEKEND_CITY_INVALID,
        '两个城市不能相同',
      );
    }
    return { text1, text2, departureCityId, arrivalCityId, livingDays };
  }

  private async assertKnownCities(cityIds: string[]): Promise<void> {
    const unique = [...new Set(cityIds)];
    const rows = await this.prisma.$queryRaw<Array<{ cityId: string }>>`
      SELECT DISTINCT l.city_id AS "cityId"
      FROM home_listings l
      WHERE l.city_id IN (${Prisma.join(unique)})
    `;
    if (rows.length !== unique.length) {
      throw new BusinessException(
        ExploreFeedErrorCode.WEEKEND_CITY_INVALID,
        '请选择城市',
      );
    }
  }

  private isExploreFeedImage(value: string): boolean {
    if (value.includes('..')) return false;
    const base = this.cdnBaseUrl();
    if (base) return value.startsWith(`${base}/${IMAGE_PREFIX}`);
    return /^https:\/\//i.test(value) && value.includes(`/${IMAGE_PREFIX}`);
  }

  private async deleteUnused(
    previous: StoredExploreFeed | null,
    next: StoredExploreFeed,
  ): Promise<void> {
    if (!previous) return;
    const kept = new Set(this.imageRefs(next));
    const base = `${this.cdnBaseUrl()}/${IMAGE_PREFIX}`;
    for (const ref of this.imageRefs(previous)) {
      if (kept.has(ref) || !base || !ref.startsWith(base)) continue;
      const key = ref.slice(this.cdnBaseUrl().length + 1);
      try {
        await this.objectStorage.delete(key);
      } catch (error) {
        this.logger.warn(`Failed to delete replaced explore feed image ${key}: ${String(error)}`);
      }
    }
  }

  private imageRefs(content: StoredExploreFeed): string[] {
    return [content.livingInCity?.imageKey, content.stiry?.imageKey].filter(
      (value): value is string => Boolean(value),
    );
  }

  private coverUrl(row: ListingCoverRow): string | null {
    const key = row.photos[0]?.storageKey;
    return key ? this.photoStorage.signedReadUrl(key) : null;
  }

  private cdnBaseUrl(): string {
    return (this.configService.get<string>('storage.cos.cdnBaseUrl') ?? '').replace(/\/$/, '');
  }

  private typeError(): BusinessException {
    return new BusinessException(CommonErrorCode.VALIDATION_ERROR, '请求参数不正确');
  }
}
