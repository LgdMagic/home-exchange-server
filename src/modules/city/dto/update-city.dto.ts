import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * 整份替换城市的封面图、描述和精选标记。
 * coverImageKey / description 允许 null（表示清除），featured 必填。
 */
export class UpdateCityDto {
  @IsOptional()
  @IsString()
  @MaxLength(512)
  coverImageKey?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsBoolean()
  featured!: boolean;
}
