# Deal Radar · 每日优惠情报

把社区、软件站和游戏网站的优惠聚合成一个可搜索、筛选和排序的静态页面。支持 11 个来源；GitHub Actions 定时抓取并将页面和最新 JSON 一起部署到 Pages。可选启用 AI 评分。

界面跟随系统切换深色模式，支持手机布局和键盘操作。Pages 页面保留最新优惠、搜索、来源与类别筛选；有评分时可选择「AI 价值优先」排序。本地服务版另有收藏、已领标记和通知设置。

## GitHub Pages 静态部署

仓库自带 GitHub Actions 工作流，会在推送到 `main`、手动触发时部署到 GitHub Pages，并每 2 小时重新抓取优惠。页面和同目录的 `data.json` 一起发布；访问页面不需要运行本地服务或数据库。每次构建使用临时 SQLite 数据库，只发布最近 7 天、未到期的最多 300 条优惠。所有来源均失败时，工作流会停止，保留 Pages 上一次成功发布的内容。

首次使用时，在仓库 **Settings → Pages → Build and deployment** 中将 **Source** 设为 **GitHub Actions**。可在 **Actions** 页面手动运行 `Build and deploy Deal Radar to Pages`。Actions 的 Pages 构建归档只保留 1 天，线上站点始终由最近一次成功部署替换。

优惠采集无需配置密钥。若要减少 Jina 限流，可在 **Settings → Secrets and variables → Actions** 添加 `JINA_API_KEY`；若要启用 AI 评分，可添加 `OPENROUTER_API_KEY`。未添加时仍会部署，分类使用规则结果，AI 评分为空。

本地生成完整静态站点：

```bash
bun install --frozen-lockfile
bun run pages:build
```

生成结果位于 `site/`，可用任意静态 HTTP 服务预览。构建过程不读取现有 `data/` 数据库，不保存历史快照，也不会发送通知。来源短暂失败时，该来源的条目可能在本轮快照中缺席；Actions 定时任务也可能延迟。站点与 JSON 公开可访问，密钥仅在 Actions 采集步骤使用。

## 本地运行（可选）

安装 Bun ≥ 1.3，然后执行：

```bash
git clone https://github.com/ice-a/deal-radar.git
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
| 通知 | 添加飞书机器人和 Bark 接收端，每种渠道可添加多个 |
| 夜间静默 | 默认北京时间 23:00–08:00，可关闭 |

「更多设置」集中放置 Jina Key、按来源选择通知、X 账号和自定义 AI 决策接口。默认 AI 只需一个 OpenRouter Key；已有自定义接口继续保留。

### 配置飞书机器人和 Bark

1. 打开「设置 → 通知」，选择推送渠道，为接收端填写一个便于识别的名称。
2. 根据渠道填写地址。飞书使用群聊自定义机器人的 Webhook，启用签名校验时同时填写签名密钥。Bark 使用以设备密钥结尾的地址，例如 `https://api.day.app/设备密钥`。如果复制的是 App 中的示例地址，去掉设备密钥后面的标题、正文和参数。自建 Bark 使用自己的服务地址。
3. 点击「添加接收端」，然后在该接收端点击「发送测试通知」。重复以上步骤即可添加更多飞书机器人或 Bark 设备。

自动通知会发给所有已配置的接收端。飞书通知中的每条优惠都有原文链接。点击 Bark 通知会打开列表中第一条优惠。接收端可单独移除。

通知地址和签名密钥保存在服务端 SQLite 中。设置接口只返回接收端名称和渠道等列表信息。AI 和抓取密钥以配置状态和末 4 位显示。

### 部署环境变量

`.env.example` 提供以下两项，生产环境仅访问密码必填。

| 变量 | 用途 |
| --- | --- |
| `ACCESS_PASSWORD` | 访问密码，12～1024 个字符；只从环境读取 |
| `APP_ORIGIN` | 可选的页面来源；反向代理会转发来源时自动识别，否则填写如 `https://deals.example.com` |

反向代理传递 `X-Forwarded-Host` 和 `X-Forwarded-Proto` 时会自动校验浏览器来源，并为 HTTPS 登录 Cookie 启用 Secure；不需要 SSH 隧道。若反向代理没有传递这两个请求头，请在 `APP_ORIGIN` 填写浏览器地址栏中的页面来源。旧的显式 Cookie 配置仍然生效；若 `.env` 中有过时的 `AUTH_COOKIE_SECURE=false`，请移除以启用自动判断。

### 从旧版本升级

保留现有 `data/` 和 `.env`。旧环境变量中的 AI、Jina、通知时段与 X 账号只补齐数据库中尚不存在的设置。旧 Jev 配置也会按此规则导入。确认导入后可从 `.env` 删除这些功能配置。

启动新版时会自动迁移通知配置表。启动后，在设置页添加飞书或 Bark 接收端。旧的 `XIZHI_KEY`、`PUSHDEER_ENDPOINT` 和 `PUSHDEER_KEY` 可从 `.env` 移除。新版会跳过旧版已经成功推送的优惠。

`PORT`（3000）、`HOST`（0.0.0.0）、`DATA_DIR`（./data）和 `REFRESH_INTERVAL_MINUTES`（120，0 关闭）仍保留为本地运行的覆盖项。采集并发固定为 3 路，旧 `FETCH_CONCURRENCY` 不再使用。

## 来源与通知

来源包括 V2EX、NodeSeek、LINUX DO、小众软件、果核剥壳、异次元软件世界、LowEndBox、LowEndTalk、VPS GO、GamerPower 和 X 博主监听。单个来源失败不影响其余来源，可展开首页底部「来源状态」查看错误。

- 采集去重并清理超过 7 天的普通条目；收藏和已领状态不会被刷新覆盖。
- 默认隐藏交易和讨论帖，可通过类别筛选单独查看；收藏不受默认类别隐藏规则影响。
- GamerPower 仅收录进行中的游戏本体赠送，不含 DLC 和道具。
- LINUX DO 和 X 使用 Jina 等通道，受到第三方限流影响，必要时在「更多设置」填写 Jina Key。
- 每个接收端每轮最多收到 8 条优惠。候选范围是近 24 小时首次发现、未领取、未过期且未成功发给该接收端的优惠。有 AI 评分时要求展示分至少 60，无评分时使用关键词规则。交易、讨论、自荐、中转和代充类内容会被排除。
- 自动通知失败时，仅失败的接收端会在后续刷新中重试仍符合条件的优惠。测试通知可在静默时段发送。

## 开发与维护

```bash
bun run dev         # 开发服务
bun run pages:build # 采集优惠并构建 Pages 静态站点
bun run typecheck   # 类型检查
bun run test        # 回归检查
bun run build       # 构建前后端
bun run start       # 构建前端并生产启动
```

前端使用 React 19 与 TanStack Query，服务端为 Bun、SQLite 和 Drizzle。`client/src/App.tsx` 是主界面，`server/src/actions.ts` 负责采集和筛选待推送优惠，`server/src/notifications.ts` 向飞书和 Bark 发送通知，`server/src/ai.ts` 负责评分与回退。`standalone/` 提供 HTTP、认证和本地 SDK，`drizzle/` 存放按顺序执行的数据库迁移。

项目保留 Muse Space 适配层：托管运行时需将 `@hatch/space-sdk` 换成平台提供的 SDK、使用平台访问控制并按顺序应用所有迁移；定时任务见 `space.json`。本地运行无需修改 SDK。

问题反馈见 [GitHub Issues](../../issues) 与 [贡献说明](CONTRIBUTING.md)。代码以 [MIT License](LICENSE) 开源。各来源内容版权归原站所有，请遵守原站使用条款。
