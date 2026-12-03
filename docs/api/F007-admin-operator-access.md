# F007 Admin Operator Access API

OpenSpec Change：`add-admin-console`（`openspec/changes/add-admin-console/`）
对应能力：`admin-operator-access`

运营账号和会员账号分开。Access Token 的 payload 是 `{ sub, scope: "admin", sv }`，没有 refresh token。有效期是 `JWT_ADMIN_ACCESS_TOKEN_TTL`，默认 1 天。会员 access token 仍是 `JWT_ACCESS_TOKEN_TTL`（默认 15 分钟）。`sv` 必须等于库里的 `sessionVersion`。会员 token 不能调管理接口，运营 token 不能调会员接口，都是 401。

菜单权限码：`MEMBERS`、`LISTINGS`、`SETTINGS`、`HOME_FEED`（首页运营）。

初始账号由 `ADMIN_BOOTSTRAP_USERNAME` / `ADMIN_BOOTSTRAP_PASSWORD` 在第一次启动时创建，四个菜单都有。已有初始账号在首页运营上线时补上 `HOME_FEED`。之后重启不覆盖密码和菜单。

## POST /admin/auth/login

### Request

```json
{ "loginName": "bootstrap", "password": "secret" }
```

登录名和密码都会去掉首尾空格。

### Response

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "accessToken": "jwt",
    "id": "uuid",
    "loginName": "bootstrap",
    "menus": ["MEMBERS", "LISTINGS", "SETTINGS", "HOME_FEED"],
    "isBootstrap": true
  }
}
```

### Errors

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 24001 | 401 | 登录名不存在或密码错误。禁用账号如果密码也不对，仍是这个码 |
| 24002 | 403 | 密码正确，但账号已禁用 |

## GET /admin/auth/me

需要运营 access token。返回 `id`、`loginName`、`menus`、`isBootstrap`。`sv` 不一致是 401。账号已禁用且 `sv` 仍匹配时是 `24002`。

## 运营账号

全部需要 `SETTINGS`。没有权限是 `24003`，HTTP 403。列表一次返回全部，不分页，不含密码。

| Method | Path | 作用 |
| ------ | ---- | ---- |
| GET | /admin/operators | 列表 |
| POST | /admin/operators | 创建。body：`loginName`、`password`、`menus` |
| PUT | /admin/operators/:id/menus | 替换菜单。body：`menus` |
| PUT | /admin/operators/:id/password | 重置密码。body：`password`。`sessionVersion` 加 1 |
| POST | /admin/operators/:id/disable | 禁用，并让旧 token 失效 |
| POST | /admin/operators/:id/enable | 启用。不恢复旧 token，需要重新登录 |

登录名去掉空格后为 3–32 位，只允许字母、数字、`.`、`_`、`-`。密码去掉空格后非空，最长 72。`menus` 至少一项。

### Errors

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 10400 | 400 | 登录名格式不对，或密码为空、超过 72 |
| 24004 | 409 | 登录名已存在 |
| 24005 | 400 | 菜单为空 |
| 24006 | 409 | 禁用自己 |
| 24007 | 409 | 禁用初始账号 |
| 24008 | 409 | 取消自己的 `SETTINGS` |
| 24009 | 409 | 取消初始账号的 `SETTINGS` |
| 24010 | 404 | 运营账号不存在 |

没有删除接口。
