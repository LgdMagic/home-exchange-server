import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ObjectStorageService } from '../../common/storage/object-storage.service.js';

const KEY_PATTERN =
  /^home-listings\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/i;

@Injectable()
export class HomeListingPhotoStorage {
  private readonly logger = new Logger(HomeListingPhotoStorage.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly objectStorage: ObjectStorageService,
  ) {}

  storageKey(accountId: string, photoId: string): string {
    return `home-listings/${accountId}/${photoId}`;
  }

  signedReadUrl(storageKey: string): string | null {
    if (!this.objectStorage.enabled) return null;
    return this.objectStorage.signedGetUrl(storageKey, 600);
  }

  async write(storageKey: string, bytes: Buffer, contentType: string): Promise<void> {
    this.assertKey(storageKey);
    if (this.objectStorage.enabled) {
      await this.objectStorage.put(storageKey, bytes, contentType);
      return;
    }
    const filePath = this.localPath(storageKey);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, bytes);
  }

  async delete(storageKey: string): Promise<void> {
    this.assertKey(storageKey);
    if (this.objectStorage.enabled) {
      await this.objectStorage.delete(storageKey);
      return;
    }
    await rm(this.localPath(storageKey), { force: true });
  }

  private assertKey(storageKey: string): void {
    if (!KEY_PATTERN.test(storageKey)) {
      this.logger.warn('Rejected a home listing photo key that is not a uuid path');
      throw new Error('Refusing to touch a home listing photo outside its key prefix');
    }
  }

  private localPath(storageKey: string): string {
    const root =
      this.configService.get<string>('storage.homeListingPhotoDir') ??
      path.join('storage', 'home-listing-photos');
    const relative = storageKey.slice('home-listings/'.length);
    return path.join(path.resolve(root), relative);
  }
}
