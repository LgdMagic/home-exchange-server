import { Allow } from 'class-validator';

export class CreateAdminOperatorDto {
  @Allow() loginName?: unknown;
  @Allow() password?: unknown;
  @Allow() menus?: unknown;
}

export class ReplaceAdminMenusDto {
  @Allow() menus?: unknown;
}

export class ResetAdminPasswordDto {
  @Allow() password?: unknown;
}
