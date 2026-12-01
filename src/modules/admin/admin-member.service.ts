import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { IdCardPhotoSide, RealNameVerificationStatus } from '../../generated/prisma/enums.js';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { PiiEncryptionService } from '../../common/crypto/pii-encryption.service.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { pageArgs } from '../../common/pagination.js';
import { ObjectStorageService } from '../../common/storage/object-storage.service.js';
import { isUuid } from '../../common/uuid.js';
import { maskPhoneNumber, maskRealName } from '../customer-profile/mask.util.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminErrorCode } from './admin.error.js';

@Injectable()
export class AdminMemberService {
  private readonly logger = new Logger(AdminMemberService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly piiEncryption: PiiEncryptionService,
    private readonly objectStorage: ObjectStorageService,
  ) {}

  async list(query: {
    page?: number;
    pageSize?: number;
    phone?: string;
    nickname?: string;
    realNameVerified?: boolean;
    profileCompleted?: boolean;
  }) {
    const page = pageArgs(query.page, query.pageSize);
    const where = this.where(query);
    const [total, rows] = await Promise.all([
      this.prisma.account.count({ where }),
      this.prisma.account.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: page.skip,
        take: page.take,
        select: {
          id: true,
          nickname: true,
          countryCode: true,
          phoneNumber: true,
          realNameVerification: { select: { realName: true, status: true } },
          profile: { select: { profileCompletedAt: true } },
        },
      }),
    ]);

    return {
      list: rows.map((row) => ({
        accountId: row.id,
        nickname: row.nickname,
        countryCode: row.countryCode,
        phoneNumber: maskPhoneNumber(row.phoneNumber),
        realName: row.realNameVerification
          ? maskRealName(row.realNameVerification.realName)
          : null,
        realNameVerified:
          row.realNameVerification?.status === RealNameVerificationStatus.VERIFIED,
        profileCompleted: Boolean(row.profile?.profileCompletedAt),
      })),
      total,
      page: page.page,
      pageSize: page.pageSize,
    };
  }

  async get(accountId: string) {
    if (!isUuid(accountId)) {
      throw new BusinessException(
        AdminErrorCode.MEMBER_NOT_FOUND,
        '会员不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
      include: {
        realNameVerification: true,
        realNameIdCardPhotos: true,
        profile: true,
      },
    });
    if (!account) {
      throw new BusinessException(
        AdminErrorCode.MEMBER_NOT_FOUND,
        '会员不存在',
        HttpStatus.NOT_FOUND,
      );
    }

    const verification = account.realNameVerification;
    let idCardNumber: string | null = null;
    if (verification) {
      try {
        idCardNumber = this.piiEncryption.decrypt(verification.idCardNumberEncrypted);
      } catch {
        this.logger.error(`Failed to decrypt the id card number for account ${account.id}`);
        throw new BusinessException(
          CommonErrorCode.INTERNAL_ERROR,
          'Internal server error',
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }
    }

    const profile = account.profile;
    return {
      accountId: account.id,
      countryCode: account.countryCode,
      phoneNumber: account.phoneNumber,
      nickname: account.nickname,
      avatarUrl: account.avatarUrl,
      profileCompleted: Boolean(profile?.profileCompletedAt),
      realName: verification
        ? {
            realName: verification.realName,
            idCardNumber,
            birthDate: verification.birthDate,
            status: verification.status,
            frontUrl: this.photoUrl(account.id, account.realNameIdCardPhotos, IdCardPhotoSide.FRONT),
            backUrl: this.photoUrl(account.id, account.realNameIdCardPhotos, IdCardPhotoSide.BACK),
          }
        : null,
      profile: profile
        ? {
            gender: profile.gender,
            city: profile.city,
            occupation: profile.occupation,
            bio: profile.bio,
            sleepSchedule: profile.sleepSchedule,
            atmospherePreference: profile.atmospherePreference,
            drinking: profile.drinking,
            smoking: profile.smoking,
            hasPets: profile.hasPets,
            petAttitude: profile.petAttitude,
            lifestyleTidiness: profile.lifestyleTidiness,
            interests: profile.interests,
            homeTypes: profile.homeTypes,
            spaceFeatures: profile.spaceFeatures,
            livingNeeds: profile.livingNeeds,
            travelCompanions: profile.travelCompanions,
            travelStyles: profile.travelStyles,
            cityExplorationStyles: profile.cityExplorationStyles,
            travelFrequency: profile.travelFrequency,
            languages: profile.languages,
            currentStep: profile.currentStep,
            basicInfoCompletedAt: profile.basicInfoCompletedAt,
            lifestyleCompletedAt: profile.lifestyleCompletedAt,
            accommodationTravelCompletedAt: profile.accommodationTravelCompletedAt,
            profileCompletedAt: profile.profileCompletedAt,
          }
        : null,
    };
  }

  private where(query: {
    phone?: string;
    nickname?: string;
    realNameVerified?: boolean;
    profileCompleted?: boolean;
  }): Prisma.AccountWhereInput {
    const filters: Prisma.AccountWhereInput[] = [];
    const phone = query.phone?.trim();
    if (phone) filters.push({ phoneNumber: { contains: phone } });
    const nickname = query.nickname?.trim();
    if (nickname) {
      filters.push({ nickname: { contains: nickname, mode: 'insensitive' } });
    }
    if (query.realNameVerified === true) {
      filters.push({
        realNameVerification: { is: { status: RealNameVerificationStatus.VERIFIED } },
      });
    }
    if (query.realNameVerified === false) {
      filters.push({
        NOT: {
          realNameVerification: { is: { status: RealNameVerificationStatus.VERIFIED } },
        },
      });
    }
    if (query.profileCompleted === true) {
      filters.push({ profile: { is: { profileCompletedAt: { not: null } } } });
    }
    if (query.profileCompleted === false) {
      filters.push({
        OR: [
          { profile: { is: null } },
          { profile: { is: { profileCompletedAt: null } } },
        ],
      });
    }
    return filters.length > 0 ? { AND: filters } : {};
  }

  private photoUrl(
    accountId: string,
    photos: Array<{ side: IdCardPhotoSide }>,
    side: IdCardPhotoSide,
  ): string | null {
    if (!photos.some((photo) => photo.side === side) || !this.objectStorage.enabled) {
      return null;
    }
    return this.objectStorage.signedGetUrl(`id-cards/${accountId}/${side}`, 600);
  }
}
