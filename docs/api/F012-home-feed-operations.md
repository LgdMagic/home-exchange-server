# F012 Home Feed Operations API

OpenSpec Change：`add-home-feed-operations`（`openspec/changes/add-home-feed-operations/`）
对应能力：`home-feed-operations`

运营替换首页展示内容。公开接口仍是 [F005](F005-home-feed.md) 的 `GET /customer/home-feed`，字段不变。

模块标题、按钮和首次交换引导不在请求和响应里。人数、天气、相对时间是运营写的文案。

## 权限

`GET`、`PUT`、`POST /admin/home-feed/images` 都需要运营 access token，并且菜单含 `HOME_FEED`。

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 10401 | 401 | 没有运营 token，或拿了会员 token |
| 24003 | 403 | 已登录，但没有 `HOME_FEED`。线上内容不变 |

## GET /admin/home-feed

### Response

`data.published`：库里还没有保存过是 `false`。`data.content` 的形状与 F005 的 `data` 相同。没保存过时 `content` 是示例（大理、青岛、成都、Luna、京都、大理女设计师）。

## PUT /admin/home-feed

Body 就是内容对象本身，不是包在 `content` 里。整份替换，不接受只改一个字段。

成功时 `data` 是刚保存的内容，公开接口立刻返回同一份，灵感顺序保持提交顺序。

### 内容规则

- 今日推荐：封面、地点、描述、1–6 个标签、天气文案、Living Tip 标题和正文都要有。
- 生活灵感正好 2 条，顺序即展示顺序。
- 故事：封面、头像、会员名、生活说明、引言、相对时间。
- 周末计划：封面、地点、关注文案、已发起文案、推荐生活时间。
- Belong：封面、标题，以及早晨、下午、晚上三段，顺序固定。
- 地点、会员名、周末地点、Belong 标题 1–40 字。标签每项 1–20 字。描述、Living Tip 正文、引言、Belong 段落 1–300 字。其余文案 1–80 字。空文本不能保存。
- `imageKey` / `avatarKey` 只能是小程序本地图片名（`^[a-z0-9-]{1,64}$`），或本环境 CDN 下、路径含 `/home-feed/` 的地址。其他 http(s) 地址不能保存。

### Errors

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 24301 | 400 | 内容不完整或图片地址不合格。`message` 指出缺哪一块，例如「请补上今日推荐封面」「生活灵感需要两条」。线上内容不变 |
| 10400 | 400 | JSON 类型不对，例如某段不是对象、灵感不是数组 |

## POST /admin/home-feed/images

`multipart/form-data`，字段名 `file`。只认文件头为 JPG 或 PNG，最大 5MB。

成功：

```json
{ "code": 0, "message": "success", "data": { "imageKey": "https://cdn.example/home-feed/<uuid>.jpg" } }
```

上传成功不会自动改线上内容，要再 `PUT` 才会出现在首页。

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 24302 | 400 | 不是 5MB 以内的 JPG 或 PNG |
| 50000 | 500 | 对象存储或 CDN 没配好。文案「对象存储未配置」 |
