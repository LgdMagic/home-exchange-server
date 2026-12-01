import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { PageQueryDto } from '../../../common/dto/page.query.js';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' ? undefined : value;

export class AdminListingQueryDto extends PageQueryDto {
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsIn(['UNDER_REVIEW', 'ONLINE', 'UNLISTED', 'REJECTED'])
  status?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  name?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsIn(['ENTIRE_PLACE', 'PRIVATE_ROOM', 'SHARED_SPACE'])
  homeType?: string;
}
