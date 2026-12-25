export const ADMIN_LOGIN_NAME = /^[A-Za-z0-9._-]{3,32}$/;
export const ADMIN_MENU_CODES = [
  'MEMBERS',
  'LISTINGS',
  'SETTINGS',
  'HOME_FEED',
  'CITIES',
  'EXPLORE_FEED',
] as const;
export type AdminMenuCode = (typeof ADMIN_MENU_CODES)[number];
export const BCRYPT_COST = 12;
