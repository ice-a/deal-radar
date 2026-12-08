# Deal Radar · 每日优惠情报

把分散在社区、软件站和游戏网站的优惠放在一起看。支持 11 个来源、搜索筛选、收藏和已领标记；AI 评分和消息通知按需开启。

界面采用系统字体、分组背景和蓝色主操作，跟随系统切换深色模式，支持手机布局、键盘操作和页面缩放。首页只保留「最新优惠 / 我的收藏」，原独立排行榜合并为「AI 价值优先」排序。

## 快速开始

安装 Bun ≥ 1.3，然后执行：

```bash
git clone https://github.com/yuqtai/deal-radar.git
cd deal-radar
bun install
cp .env.example .env
# 编辑 .env，只需填写至少 12 位 ACCESS_PASSWORD
bun run start
```

打开 <http://localhost:3000>，输入访问密码。首次打开会更新一轮，此后每 2 小时自动更新，也可以点击「更新优惠」。来源响应和 AI 评分可能需要一些时间。

不配置任何第三方 Key，也能采集、浏览、筛选、收藏和标记已领，分类使用关键词规则。

打开「设置 → 指定帖子监控」，填写完整的帖子 URL 并保存。首页会显示最近一次修改，可点击「检查修改」或等待定时刷新。LINUX DO 帖子按主题标题和首帖正文判断修改。原站提供编辑时间时，页面显示原站时间，否则显示检测时间。其他站点通过公开 HTML 检查。点击「恢复全部来源」即可恢复 11 个来源。

## 设置

打开右上角「设置」，按需填写并保存，立即生效：

| 设置 | 用途 |
| --- | --- |
| OpenRouter Key | 自动评分与分类，使用默认模型和失败回退 |
| 息知 Key | 开启微信通知，可粘贴完整推送地址 |
| 夜间静默 | 默认北京时间 23:00–08:00，可关闭 |

「更多设置」集中放置 Jina Key、按来源选择通知、X 账号和自定义 AI 决策接口。默认 AI 只需一个 OpenRouter Key；已有自定义接口继续保留。连接验证和测试通知也在设置中。

密钥仅保存在服务端 SQLite 中，接口只返回配置状态与末 4 位。配置错误时原设置保留；输入框清空不会自行删除密钥，需要点击「移除」。

### 部署环境变量

`.env.example` 只保留以下 4 项，生产环境仅访问密码必填：

| 变量 | 用途 |
| --- | --- |
| `ACCESS_PASSWORD` | 访问密码，12～1024 个字符；只从环境读取 |
| `APP_ORIGIN` | 可选的页面来源；反向代理会转发来源时自动识别，否则填写如 `https://deals.example.com` |
| `PUSHDEER_ENDPOINT` | 可选自建 PushDeer API 根地址或完整 `/message/push` 地址 |
| `PUSHDEER_KEY` | 自建 PushDeer PushKey，与地址成对配置 |

反向代理传递 `X-Forwarded-Host` 和 `X-Forwarded-Proto` 时会自动校验浏览器来源，并为 HTTPS 登录 Cookie 启用 Secure；不需要 SSH 隧道。若反向代理没有传递这两个请求头，请在 `APP_ORIGIN` 填写浏览器地址栏中的页面来源。旧的显式 Cookie 配置仍然生效；若 `.env` 中有过时的 `AUTH_COOKIE_SECURE=false`，请移除以启用自动判断。

自建 PushDeer 两项中任意一项非空即选择该通道，配置不完整或发送失败会报错，不会自动切换到息知或将密钥发送给其他服务。页面的「发送测试通知」与自动通知使用同一通道。

### 从旧版本升级

保留现有 `data/` 和 `.env`。旧环境变量中的 AI、息知、Jina、通知时段与 X 账号只补齐数据库中尚不存在的设置；之后以页面保存的值为准，重启不会覆盖修改或恢复已移除的密钥。旧 Jev 配置也会按此规则导入。确认导入成功后可从 `.env` 删除这些功能配置。

`PORT`（3000）、`HOST`（0.0.0.0）、`DATA_DIR`（./data）和 `REFRESH_INTERVAL_MINUTES`（120，0 关闭）仍保留为本地运行的覆盖项。采集并发固定为 3 路，旧 `FETCH_CONCURRENCY` 不再使用。

## 来源与通知

来源包括 V2EX、NodeSeek、LINUX DO、小众软件、果核剥壳、异次元软件世界、LowEndBox、LowEndTalk、VPS GO、GamerPower 和 X 博主监听。单个来源失败不影响其余来源，可展开首页底部「来源状态」查看错误。

- 采集去重并清理超过 7 天的普通条目；收藏和已领状态不会被刷新覆盖。
- 默认隐藏交易和讨论帖，可通过类别筛选单独查看；收藏不受默认类别隐藏规则影响。
- GamerPower 仅收录进行中的游戏本体赠送，不含 DLC 和道具。
- LINUX DO 和 X 使用 Jina 等通道，受到第三方限流影响，必要时在「更多设置」填写 Jina Key。
- 通知筛选近 24 小时未领、未过期且未推送的优惠，每轮最多 8 条；有 AI 分时要求展示分至少 30，无 AI 时使用关键词规则。交易、讨论、自荐、中转和代充类内容排除。
- 通知失败会在后续更新中补发，静默时段内不发送；测试通知不受静默限制。

## 开发与维护

```bash
bun run dev         # 开发服务
bun run typecheck   # 类型检查
bun run test        # 回归检查
bun run build       # 构建前后端
bun run start       # 构建前端并生产启动
```

前端使用 React 19 与 TanStack Query，服务端为 Bun、SQLite 和 Drizzle。`client/src/App.tsx` 是主界面，`server/src/actions.ts` 负责采集和通知，`server/src/ai.ts` 负责评分与回退，`standalone/` 提供 HTTP、认证和本地 SDK，`drizzle/` 是按序自动应用的迁移。

项目保留 Muse Space 适配层：托管运行时需将 `@hatch/space-sdk` 换成平台提供的 SDK、使用平台访问控制并按顺序应用所有迁移；定时任务见 `space.json`。本地运行无需修改 SDK。

问题反馈见 [GitHub Issues](../../issues) 与 [贡献说明](CONTRIBUTING.md)。代码以 [MIT License](LICENSE) 开源。各来源内容版权归原站所有，请遵守原站使用条款。
