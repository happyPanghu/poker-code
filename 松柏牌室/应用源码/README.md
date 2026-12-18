# ai好友桌 · React Native 德州扑克练习版

[当前 Android 安装包](verification/PineTable-practice.apk) · [本版自动测试输出](verification/automated-tests.txt) · [11 月 24 日七人桌实录](verification/72-android-room-play.mp4)

使用独立账号，通过好友桌创建或加入联机牌局。底部导航为大厅、好友桌、生涯、我的。客户端只使用简体中文。联机服务使用 Node.js 24 和 WebSocket。好友 H5 支持 MySQL 8.4，练习版使用加密 SQLite 快照。MySQL 初始化和启动步骤见[运行说明](../38_运行与服务端.md)。

## 在这台 Windows 电脑运行

在项目文件夹打开 PowerShell，执行下面的命令。脚本使用已经安装的 Android SDK 和 Poker_API35 模拟器，启动房间服务并建立端口转发。默认优先打开项目的独立 APK。加上 `-UseExpo` 可使用开发模式。

```powershell
.\scripts\start-android.ps1
```

首次进入好友桌后，可从右上角钱包或“我的”登录或注册，在建房或加入房间时激活测试会员。一名已激活测试会员的玩家就能建房。发牌时，桌上至少要有两名已准备且仍有筹码的玩家。测试第二个账号可以使用另一台 Android 设备，通过 USB 连到同一台电脑并启用调试，再用 `adb devices` 查找序列号，执行 `.\scripts\start-android.ps1 -Serial <设备序列号>`。模拟器、真机均需安装与服务端公钥匹配的客户端。

## 从源代码运行

需要 Node.js 24 及 npm。先开服务端，它会生成密钥并在项目根目录写入客户端使用的地址与公钥。再开 Expo。收款、真实购买凭据、实名身份平台及正式发行均需单独接入。

```powershell
npm ci
npm run server
```

另开一个终端执行以下命令。Expo Go 需匹配 SDK 58。Android 模拟器通过 ADB 将 8081 和 4731 反向转发到电脑。

```powershell
npm start
```

## 开一桌

1. 新账号获得 1,000 练习币。每个账号可以激活一次测试会员。默认带入 1,000，可改为 400–1,000，钱包剩余部分可用于道具。
2. 房主创建房间，将邀请链接发给朋友。朋友在“加入房间”主动粘贴并确认房规。也可按可搜索的房间名查找，或让房主、管理员按玩家 ID 发送邀请。
3. 两人各点“准备”，房主点“发牌”。操作区提供弃牌、过牌或跟注、加注到指定总额、全下。联机行动栏固定在屏幕底部，轮到自己时可以直接操作。
4. 房主在“成员与房规”管理成员、指定管理员、暂停、恢复或关停。中途移除保留本手结算资格。退桌后剩余筹码回钱包。“我的 → 练习钱包”可查流水，“生涯”可查最近 50 手牌谱。
5. 点击“我的”可模拟领币、赠送和领取，款项均为测试数据。普通桌私牌只发本人，摊牌时按规则公开。可选道具桌允许手后征求对方逐次同意，再消耗 10 练习币查看，下一手开始清除授权。

### 如何观战

用练习会员账号加入房间，带入 400–1,000 练习币，然后保持未准备。等其他至少两人准备、房主发牌后，就能看到公共牌、底池和公开行动。观战账号占一个座位，本手不领底牌、不下盲注。退桌时，桌上的余额回到该账号钱包。

## 局域网或远端设备联机

同一台电脑上的模拟器可以通过 127.0.0.1 和 ADB 反向转发联机。其他手机需要可访问的服务器、与主机名匹配且由设备信任的 TLS 证书。将下列变量设为自己的地址和证书文件后启动服务。手机在登录页“连接设置”填写同一个 WSS 地址。服务端只有配置证书才能监听非回环地址。生成客户端时预置的服务端公钥必须匹配，私钥只保存在服务端。

```powershell
$env:POKER_HOST='0.0.0.0'
$env:POKER_PORT='4731'
$env:POKER_CLIENT_URL='wss://YOUR_HOST:4731/table'
$env:POKER_TLS_CERT='C:\\certs\\fullchain.pem'
$env:POKER_TLS_KEY='C:\\certs\\privkey.pem'
npm run server
```

## 代码和验证

| 目录 | 内容 |
|---|---|
| src/app | Expo Router 页面、登录、会话恢复、邀请链接、会员练习入口 |
| src/online | 房间、大厅、账户、权限、加密连接、简体中文界面 |
| src/poker | 牌型、行动合法性、轮转、底池、边池与分配 |
| server | 注册、鉴权、房主与管理员权限、隐私过滤、账户流水、时钟与持久化 |
| tests | 引擎、角色、钱包、授权、断线恢复、加密消息和数据库重启测试 |
| verification | 模拟器截图与测试交付物 |
| scripts | 启动脚本与 Android 网络配置插件 |

```powershell
npm test
npm run typecheck
npm run lint
npx expo export --platform android --platform ios
```

服务端是单进程设计，适用于小范围练习。Windows 的默认数据目录是 `%LOCALAPPDATA%\PineTablePractice\room-data`，其他平台默认是 `.local/practice/`，也可通过 `POKER_DATA` 指定。停止服务后一起备份数据目录内的数据库、日志文件和两把密钥。不要把该目录或会话令牌打包给客户端。客户端使用操作系统安全存储保存本机凭据。系统界面与设备持有人仍可看到已授权显示的内容。

## 构建

在目标 SDK 配好的机器上，`npx expo prebuild --platform android` 生成原生项目。在 Windows 可使用 `android\gradlew.bat -p android :app:assembleRelease` 构建内部测试包。测试密钥用于设备安装。公开发行需配置发行方签名和商店渠道。在 macOS 可用 Xcode 和 `npx expo run:ios` 运行对应的 iOS 工程，或用项目的 EAS simulator / preview 配置构建。云端构建还需提供 EXPO_PUBLIC_POKER_URL 与 EXPO_PUBLIC_POKER_KEY，使用自有构建账号。生产公钥轮换需要同步更新客户端。

产品的历史决策和上线核验见桌面“德州扑克App_MVP方案”目录。
