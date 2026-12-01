import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class LoginWithWechatPhoneDto {
  /** wx.getPhoneNumber 回调中返回的 code，一次性、短时效，由服务端换取真实手机号 */
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsBoolean()
  agreedToTerms!: boolean;

  /** wx.login 返回的 code，用来换当前小程序用户的 openid。不是手机号授权 code。 */
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  wechatLoginCode!: string;
}
