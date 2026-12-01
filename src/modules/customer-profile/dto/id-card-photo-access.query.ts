import { IsOptional, IsUUID } from 'class-validator';

export class IdCardPhotoAccessQueryDto {
  /** 不传则查看当前登录账号。传入别人的 id 时按未上传处理，不签发地址。 */
  @IsOptional()
  @IsUUID()
  accountId?: string;
}
