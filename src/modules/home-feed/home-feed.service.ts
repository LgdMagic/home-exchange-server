import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client.js';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ObjectStorageService } from '../../common/storage/object-storage.service.js';
import { detectIdCardImageType } from '../customer-profile/id-card-photo.util.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  homeFeedImageRefs,
  normalizeHomeFeed,
  type HomeFeedContent,
} from './home-feed.content.js';
import { HomeFeedErrorCode } from './home-feed.error.js';
import { HOME_FEED_SAMPLE } from './home-feed.sample.js';

const PUBLISHED_ID = 'published';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

@Injectable()
export class HomeFeedService {
  private readonly logger = new Logger(HomeFeedService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly objectStorage: ObjectStorageService,
    private readonly configService: ConfigService,
  ) {}

  async getPublished(): Promise<HomeFeedContent> {
    const row = await this.prisma.homeFeedConfig.findUnique({
      where: { id: PUBLISHED_ID },
    });
    if (!row) return HOME_FEED_SAMPLE as unknown as HomeFeedContent;
    return row.content as unknown as HomeFeedContent;
  }

  async getForAdmin(): Promise<{ published: boolean; content: HomeFeedContent }> {
    const row = await this.prisma.homeFeedConfig.findUnique({
      where: { id: PUBLISHED_ID },
    });
    if (!row) {
      return { published: false, content: HOME_FEED_SAMPLE as unknown as HomeFeedContent };
    }
    return { published: true, content: row.content as unknown as HomeFeedContent };
  }

  async publish(operatorId: string, body: unknown): Promise<HomeFeedContent> {
    const content = normalizeHomeFeed(body, this.cdnBaseUrl());
    const previous = await this.prisma.homeFeedConfig.findUnique({
      where: { id: PUBLISHED_ID },
    });
    await this.prisma.homeFeedConfig.upsert({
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
      await this.deleteUnused(previous.content as unknown as HomeFeedContent, content);
    }
    return content;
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
        HomeFeedErrorCode.IMAGE_INVALID,
        '图片需为 5MB 以内的 JPG 或 PNG',
        HttpStatus.BAD_REQUEST,
      );
    }
    const contentType = detectIdCardImageType(bytes);
    if (!contentType) {
      throw new BusinessException(
        HomeFeedErrorCode.IMAGE_INVALID,
        '图片需为 5MB 以内的 JPG 或 PNG',
        HttpStatus.BAD_REQUEST,
      );
    }
    const extension = contentType === 'image/png' ? '.png' : '.jpg';
    const key = `home-feed/${randomUUID()}${extension}`;
    await this.objectStorage.put(key, bytes, contentType);
    return { imageKey: this.objectStorage.publicUrl(key) };
  }

  private cdnBaseUrl(): string {
    return (this.configService.get<string>('storage.cos.cdnBaseUrl') ?? '').replace(/\/$/, '');
  }

  private async deleteUnused(previous: HomeFeedContent, next: HomeFeedContent): Promise<void> {
    const kept = new Set(homeFeedImageRefs(next));
    const base = `${this.cdnBaseUrl()}/home-feed/`;
    for (const ref of homeFeedImageRefs(previous)) {
      if (kept.has(ref) || !base || !ref.startsWith(base)) continue;
      const key = ref.slice(this.cdnBaseUrl().length + 1);
      try {
        await this.objectStorage.delete(key);
      } catch (error) {
        this.logger.warn(`Failed to delete replaced home feed image ${key}: ${String(error)}`);
      }
    }
  }
}
