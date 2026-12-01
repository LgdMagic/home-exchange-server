import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { PageQueryDto } from '../../../common/dto/page.query.js';

function optionalBoolean({ value }: { value: unknown }): unknown {
  if (value === undefined || value === '') return undefined;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return value;
}

function emptyToUndefined({ value }: { value: unknown }): unknown {
  return value === '' ? undefined : value;
}

export class AdminMemberQueryDto extends PageQueryDto {
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  phone?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  nickname?: string;

  @Transform(optionalBoolean)
  @IsOptional()
  @IsBoolean()
  realNameVerified?: boolean;

  @Transform(optionalBoolean)
  @IsOptional()
  @IsBoolean()
  profileCompleted?: boolean;
}
