# 腾讯云新加坡 Ubuntu 部署（1 核 1 GiB）

适用于单人使用。应用使用 Bun 单进程和 SQLite，前端在镜像构建时编译。默认只在服务器的 `127.0.0.1:3000` 监听映射端口，通过 SSH 隧道访问；有域名时可启用 Caddy HTTPS。

应用容器内存上限为 512 MiB，Caddy 上限为 128 MiB。这个限制用于给系统保留资源，不代表已经在腾讯云 1 GiB 实机上完成压力测试。X / Jina 抓取仍受第三方限流影响。

## 1. 准备系统和 Docker

先通过腾讯云控制台确认 SSH 可连接。以下命令在 Ubuntu 服务器执行。

```bash
free -h
df -h /
```

需要 Git、OpenSSL、Docker Engine 和 Docker Compose v2。Docker 安装方式见 [Docker 的 Ubuntu 官方安装说明](https://docs.docker.com/engine/install/ubuntu/)。不要同时混装多个 Docker 软件源。

```bash
sudo apt-get update
sudo apt-get install -y git openssl
sudo docker version
sudo docker compose version
```

如果要在这台机器上构建镜像，而且尚未配置 swap，可在确认磁盘空间充足、`/swapfile` 不存在后创建 1 GiB swap：

```bash
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

swap 只能缓解构建时的内存不足，不能增加 CPU 性能。也可以在其他装有 Docker 的机器上构建 `linux/amd64` 或与服务器架构相符的镜像，再传到服务器；不要直接复制 Windows 的 `node_modules`。

## 2. 拉取代码并填写环境变量

```bash
git clone https://github.com/yuqtai/deal-radar.git
cd deal-radar
cp .env.example .env
chmod 600 .env
openssl rand -hex 24
nano .env
```

仓库地址应使用包含本次修改的仓库和分支。若修改尚未推送，先把当前项目代码传到服务器，再执行配置步骤。

以下示例适用于「PushDeer 已部署，Deal Radar 通过 SSH 隧道访问」的情况。把生成的随机字符串填入 `ACCESS_PASSWORD`，再填写自己的 PushDeer 地址和 PushKey：

```dotenv
ACCESS_PASSWORD=替换为刚才生成的随机字符串
AUTH_COOKIE_SECURE=false
APP_ORIGIN=
FETCH_CONCURRENCY=2
REFRESH_INTERVAL_MINUTES=120
PUSH_QUIET_HOURS=23-8
PUSHDEER_ENDPOINT=https://push.example.com/message/push
PUSHDEER_KEY=替换成自己的PushKey
XIZHI_KEY=
```

密码只能从环境变量读取，生产环境要求至少 12 个字符，最多 1024 个字符。密码不会写入数据库或发送到前端。PushDeer 用户将示例地址替换为自己的服务地址，并填写 PushKey；不用 PushDeer 时两项都留空。AI 和其他推送 Key 按需填写，可留空。

PushDeer 和应用若部署在不同 Docker 容器中，`127.0.0.1` 指向当前容器，不能用来访问另一个容器。可使用应用容器能够访问的 HTTPS 域名，或在共享 Docker 网络中使用 PushDeer 服务名和内部端口。无需把 PushKey 发到聊天中。

### 已部署 PushDeer 时需要填写什么

不需要重新部署 PushDeer；在 Deal Radar 的 `.env` 中配置与现有服务的连接即可。

| 变量 | 是否必填 | 填写说明 |
| --- | --- | --- |
| `ACCESS_PASSWORD` | 生产环境必填 | Deal Radar 的页面登录密码，12～1024 个字符，与 PushKey 无关 |
| `PUSHDEER_ENDPOINT` | 使用 PushDeer 时必填 | 自建 PushDeer 的 API 根地址或完整 `/message/push` 地址；不能附带 `?pushkey=...` 等查询参数 |
| `PUSHDEER_KEY` | 使用 PushDeer 时必填 | 在连接同一个自建服务的 PushDeer 客户端中创建的 PushKey |
| `FETCH_CONCURRENCY` | 可选 | 来源采集并发数，1 核 1 GiB 先设为 `2` |
| `REFRESH_INTERVAL_MINUTES` | 可选 | 自动刷新间隔，默认 `120` 分钟；设为 `0` 关闭 |
| `PUSH_QUIET_HOURS` | 可选 | 自动通知的北京时间静默时段，默认 `23-8`；设为 `off` 关闭静默 |
| `XIZHI_KEY` | 使用 PushDeer 时不需要 | 可留空，PushDeer 配置存在时不会使用息知 |

`PUSHDEER_ENDPOINT` 属于推送服务；`APP_ORIGIN` 和 `DOMAIN` 属于 Deal Radar 页面，不能把这两组地址混填。SSH 隧道访问时使用 `AUTH_COOKIE_SECURE=false`、`APP_ORIGIN=`；启用本项目提供的 Caddy HTTPS 配置时，按第 5 节填写 `DOMAIN`，附加配置会自动设置页面来源和 Secure Cookie。

PushDeer 的地址和 Key 都只从环境变量读取，不写入数据库；修改后需要重新创建应用容器。两项中任意一项非空就会选择 PushDeer，缺少另一项或发送失败时会报错，不会自动切换到息知。要改回息知，需要同时清空这两项并配置息知 Key。

### 可选的 AI 和 Jina 配置

```dotenv
# 开启 AI 评分和分类；不需要时留空
OPENROUTER_API_KEY=

# LINUX DO / X 抓取被限流时按需填写
JINA_API_KEY=
```

这两项不影响页面密码验证和 PushDeer 接入。不配置 AI Key 时仍可采集和使用规则分类；部分来源能否抓取取决于第三方服务的响应和限流情况。

## 3. 启动服务

容器使用非 root 的 `bun` 用户（UID / GID 为 1000）。准备数据目录；从旧版本升级时，先备份，再调整现有目录的所有者。

```bash
sudo mkdir -p data
sudo chown -R 1000:1000 data
sudo chmod 700 data
sudo docker compose up -d --build
sudo docker compose ps
curl -f http://127.0.0.1:3000/healthz
```

健康检查应返回 `ok`。查看启动或抓取错误：

```bash
sudo docker compose logs --tail=100 deals
sudo docker stats --no-stream
```

运行日志会轮转，应用日志最多保留 2 个 5 MiB 文件。数据库和设置保存在 `./data/`，重建容器不会清除。

## 4. 无域名时通过 SSH 隧道访问

在自己的电脑上执行，把地址和用户替换为实际值：

```bash
ssh -N -L 3000:127.0.0.1:3000 ubuntu@服务器公网IP
```

保持隧道终端运行，然后用浏览器打开 `http://localhost:3000`。页面会先要求输入密码。腾讯云安全组只需向自己的公网 IP 开放 SSH 端口；不需要向公网开放 3000。

若本地 3000 已被占用，可使用 `-L 3001:127.0.0.1:3000`，并打开 `http://localhost:3001`。使用隧道时 `APP_ORIGIN` 留空。

## 5. 有域名时启用 HTTPS

将域名 A 记录指向服务器公网 IP。在腾讯云安全组和 Ubuntu 防火墙中允许 TCP 80 / 443，同时保留 SSH 访问。端口不能被其他 Web 服务占用。

在 `.env` 中填写：

```dotenv
DOMAIN=deals.example.com
```

启用附加 Compose 文件：

```bash
sudo docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --build
sudo docker compose -f docker-compose.yml -f docker-compose.https.yml logs --tail=100 caddy
```

用实际域名访问 `https://deals.example.com`。Caddy 自动申请证书，附加配置会为应用设置 `APP_ORIGIN=https://你的域名` 和 `AUTH_COOKIE_SECURE=true`。DNS、端口或证书签发失败时，先查看 Caddy 日志。

启用 HTTPS 后，升级、查看状态和停止服务都应继续携带这两个 `-f` 参数。由于启用了 Secure Cookie 和固定来源校验，不能再用 HTTP 隧道登录；要恢复隧道模式，用基础 Compose 文件重建应用容器。

## 6. 验证访问保护、推送和渠道

1. 用浏览器无痕窗口打开页面，确认先显示密码输入页。
2. 输入正确密码，确认可以进入主页面；错误密码应被拒绝。
3. 点「立即刷新」，确认来源栏显示 11 个渠道及各自的状态。单个渠道失败不影响其他渠道。
4. 打开「设置」，确认提示当前使用 PushDeer，PushKey 已配置。
5. 点「测试推送」，在连接同一自建服务、已注册设备的 PushDeer 客户端中确认收到消息。测试推送不受自动通知的静默时段限制。
6. 点「退出」，确认再次访问时需要重新输入密码。
7. 检查 CPU / 内存占用，再根据机器余量调整 `FETCH_CONCURRENCY`，范围为 1～8。

PushDeer 测试失败时，按页面提示检查：

| 提示或现象 | 检查项 |
| --- | --- |
| 需要同时填写地址和 Key | 两项必须配置在 Deal Radar 的 `.env` 中，填写后重新创建应用容器 |
| HTTP 错误或请求失败 | 地址是否指向 PushDeer API、应用容器能否访问、反向代理是否拦截、是否错误使用了 `127.0.0.1` |
| 未返回设备投递结果或投递未成功 | PushDeer 客户端是否连接同一自建服务、是否已注册设备，以及推送网关日志是否有错误 |
| 测试成功，但自动通知没有消息 | 是否已执行采集、是否有达标的新优惠、是否关闭了对应来源推送，以及当前是否处于静默时段；已成功通知的条目不会重复发送 |

接口返回成功表示推送网关已接受，仍需在客户端确认收到通知。不要在日志、截图或问题反馈中附上真实 PushKey。

新增渠道为 LowEndBox、LowEndTalk 优惠、VPS GO 和 GamerPower 免费游戏。GamerPower 只收录仍在进行的游戏本体赠送，不收录 DLC、游戏内道具或已结束活动；领取页面会标明平台和限制。该接口未声明日期时区，项目按 UTC 解析发布时间，不根据含糊的结束时间推算倒计时。

登录状态有效期为 7 天。退出后该会话立即失效；重启服务、修改密码后重建容器都会使全部旧会话失效。登录失败累计 10 次后，连接来源需冷却 15 分钟。限流使用直接连接地址；经过 Caddy 时，访问者共享该代理的限流额度，不信任客户端自报的转发 IP。

## 7. 备份与升级

先短暂停止应用，再备份数据库，避免只复制 SQLite 主文件时遗漏 WAL 数据。备份含 AI / 推送 Key，应按密钥文件保管。

```bash
sudo docker compose stop deals
sudo tar -czf "deal-radar-data-$(date +%Y%m%d-%H%M%S).tar.gz" data
sudo docker compose start deals
```

确认备份完成后更新代码并重建：

```bash
git pull --ff-only
sudo docker compose up -d --build --force-recreate
sudo docker compose ps
```

如果启用了 HTTPS，上述 Docker Compose 命令都使用 `sudo docker compose -f docker-compose.yml -f docker-compose.https.yml ...`。

已经部署 Deal Radar、现在新增 PushDeer 配置时，应先更新到包含 PushDeer 接入的代码，再编辑现有 `.env`；不要用 `cp .env.example .env` 覆盖已有密码或 Key。只添加环境变量而不更新旧镜像，不会启用新功能。

仅修改 `.env` 时，基础部署使用：

```bash
sudo docker compose up -d --force-recreate deals
```

HTTPS 部署更新代码并应用配置时使用：

```bash
git pull --ff-only
sudo docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --build --force-recreate
sudo docker compose -f docker-compose.yml -f docker-compose.https.yml ps
```

HTTPS 部署如果只修改 `.env`，可保留两个 `-f` 参数，改用 `up -d --force-recreate deals`。单独执行 `restart` 不会重新读取容器环境变量。直接使用 Bun 启动时，重启进程即可。应用更新后，重新执行第 6 节的「测试推送」。

不要删除 `data/`。证书保存在 Docker 的 `caddy-data` / `caddy-config` 卷中，不要在普通升级时使用 `down -v`。
