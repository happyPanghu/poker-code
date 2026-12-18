# AI 对战独立服务

小程序在「我的」点微信登录后调用 wx.login。客户端向阿里云的 POST /trainer/v1/auth/wechat 发送一次性 code。服务端固定 AppID 为 wx28e6cff609d5b944，使用服务端密钥调用微信 code2Session。按 AppID 和 OpenID 确定唯一 trainer_uid，返回短期会话和随机账号编号。微信密钥、OpenID 和 session_key 不下发，不记录请求正文或微信请求 URL。接口不接收客户端传入的身份。

GET /trainer/v1/auth/me 校验当前会话。POST /trainer/v1/auth/logout 撤销当前会话。二者通过 Authorization Bearer 传入凭证。用户主动退出后，下次启动保持游客模式。登录失败可重试，保留原有本机记录。好友桌钱包、登录态和数据表保持独立。

本机档案按账号存储。未登录时使用原有游客档案。首次登录可自行选择导入本机游客档案。本机旧历史不上传，在线对局由服务端保存最新牌局、近期行动摘要、解锁进度、结算记录和周榜资料。完整复盘列表仍限本机。

## 牌局、围观和排行榜

- POST `/trainer/v1/game` 使用会话凭证。支持 sync、start、act、extend、again、privacy、join、withdraw 和 province。修改需要最新版本，行动还检查手牌编号与行动序号。服务器洗牌、驱动 AI、处理超时。结算写入与进度、周榜更新在同一事务内完成。
- GET `/trainer/v1/rooms?page=0` 可按 level 过滤，每页 20 桌。GET `/trainer/v1/board?page=0` 每页 50 人，最多 500 人。公开读取无需登录。携带有效凭证可额外返回本人名次。
- WebSocket `/trainer/v1/live` 在握手时校验 Authorization。host 接收本人快照，watch 接收公开快照。观众只可发送三类 cheer，按账号限流。私有牌、剩余牌库和决策记录不会发给观众。
- 当前只运行单进程。在线名单和计时任务在内存中，重启时从 MySQL 恢复未完的手牌。部署多副本前需协调计时和连接状态。当前按请求读取当周数据并排序，上线前按预计人数压测。客户端刷新频率为房间 10 秒、周榜 60 秒。
- 定位可选。服务端设置 TRAINER_MAP_KEY_FILE 指向只读腾讯位置服务密钥文件，小程序构建设置 TRAINER_LOCATION=1。在用户明确授权后通过腾讯位置服务识别省份。不在对战库记录坐标，禁记请求体和带密钥的 URL。未启用时可手动选择或隐藏省份。

## 阿里云部署约定

- 陪练是独立产品。部署方案为在现有阿里云机器上单独运行陪练 MySQL 实例，使用独立的端口、数据卷、备份和密钥。仅向本机或陪练内网开放。部署前核对资源余量，不能复用好友桌连接、账号、表、备份目录或登录凭证。
- 首次初始化由管理员在全新的陪练实例按顺序执行 `schema.sql` 和 `game.sql`，单独创建 `trainer_auth` 用户并设置独立密码，再按实际服务来源地址调整 `grants.sql` 中的主机绑定后授权。测试容器用的 % 仅用于隔离测试。已有独立登录库升级时仅追加 game.sql 和对应授权。只授予五张表的必要权限，不授予建表、删表和跨库权限。表结构变更单独执行，业务服务永不自动建表。
- 连接配置固定使用数据库 `poker_trainer` 和用户 `trainer_auth`。服务在连接前检查配置，启动监听前核对 MySQL 返回的实际库名、授权账号和表可读性。校验不通过直接退出。会话凭证只存 SHA-256 摘要，两小时后失效。完整复盘列表只保存在本机。
- 使用 Node 22.23。示例根目录为 /opt/trainer，保留 server/trainer、apps/trainer-mini/src 下的纯 TS 依赖，以及 松柏牌室/应用源码/src 中由 shared.ts 引用的 poker 和 online 规则的相对路径。不需要上传本地头像、客户端配置或预览数据。在此目录运行 `npm ci --omit=dev --ignore-scripts`。确保服务账户可以读取两个不进仓库的配置文件。示例 systemd 服务约定 `/etc/trainer/mysql.json` 仅包含 host、port（整数）、database、user、password 和可选的 ssl，`/etc/trainer/wechat.secret` 为当前小程序的 AppSecret 原文。仅允许服务账户及管理员读取。密钥不能写到客户端、构建日志或聊天。
- 以 `TRAINER_MYSQL_CONFIG` 和 `TRAINER_WECHAT_SECRET_FILE` 指定这两个文件路径后执行 `npm start`。默认监听 127.0.0.1 的 4732 端口。若使用容器，需在同一网络命名空间内转发。systemd 和 Nginx 示例需要按现网部署方式调整。代理 /trainer/v1/ 及其 WebSocket，按示例在 http 块定义登录限流区，不修改好友桌路由。不要记录授权头、请求体或微信接口的完整查询串。
- 将已完成配置的 HTTPS 域名加入该小程序的 request 合法域名，并添加对应 WSS 到 socket 合法域名。到 apps/trainer-mini 目录，设置 `TRAINER_API_ORIGIN` 为该 HTTPS 源地址（不含路径和结尾斜线），再运行 `npm run build`。不指定地址则禁用真实换码，不会默认发送到未备案域名。仅本机开发者工具联调可用 `npm run build:loopback` 构建本机接口版，不可用于手机或发布。
- 验收时检查同一微信两次登录的账号编号一致、不同账号档案隔离、退出后旧凭证无法使用、断网时游客进度不丢失。不要把历史和训练权益的同步视为登录默认附带的能力。

## 自动化验证

`npm test` 使用微信模拟回包。开发机执行 `bash tests/mysql.sh` 会以本地已有 mysql:8.4 镜像临时启动隔离的回环测试库，覆盖错误配置、错误连接、跨库读写拒绝、禁止建表、HTTP 登录、并发首次注册、会话撤销和过期。测试结束即移除测试容器。不得使用正式数据库运行测试。
