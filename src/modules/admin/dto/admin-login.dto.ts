import { Allow } from 'class-validator';

export class AdminLoginDto {
  @Allow() loginName?: unknown;
  @Allow() password?: unknown;
}
