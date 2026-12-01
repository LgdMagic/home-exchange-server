import { IsBoolean, IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class LoginWithSmsCodeDto {
  @IsString()
  @IsNotEmpty()
  countryCode!: string;

  @IsString()
  @Matches(/^\d{4,15}$/, { message: 'phoneNumber 必须是 4-15 位数字（不含区号）' })
  phoneNumber!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'code 必须是 6 位数字' })
  code!: string;

  @IsBoolean()
  agreedToTerms!: boolean;

  /** wx.login 返回的 code，用来换当前小程序用户的 openid。 */
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  wechatLoginCode!: string;
}
