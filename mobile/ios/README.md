# TDH 手机版（iOS）第一版

员工手机上的 TDH：登录、公司聊天（含语音消息和一对一通话）、TDH 助手对话。SwiftUI，iOS 17 起，只做 iPhone 竖屏。

## 有什么

| 页 | 做法 |
|---|---|
| 登录 | 和电脑端同一套接口：手机验证码（`/company/login/sms-code`、`/sms`）、账号密码（`/company/login`）、这台手机 30 天免登录（`/resume`，退出时 `/forget`）。钥匙串里只存设备 id 和免登录令牌；网关令牌只在内存里；服务器给电脑端的共享盘账号不保存。 |
| 聊天 | 电脑端同一个聊天页（Tinode）。App 内的本机中继 `ChatRelay`（127.0.0.1，固定端口 17811–17814，被占就随机）：页面和 Tinode 接口经它转到公司服务器；用网关令牌换聊天令牌后放进页面存储（页面拿不到网关令牌）；页面改用长轮询；语音转文字（`/tdh/voice`）和通话纪要的录音片段（`/tdh/call`）由它带着登录转给服务器。只接受 Host 为本机、只服务带本次启动钥匙的页面。 |
| 助手 | 公司网关 `/gw/v1/chat/completions` 流式对话，模型和推理强度取站点默认（`/gw/v1/company-models`）。对话只在内存里。读写公司文件、ERP、邮件仍在电脑端做。 |
| 我 | 账号、部门、当前连的服务器、退出登录。 |

公司服务器的证书不是手机自己信任的：所有 HTTPS 请求都在代码里校验，证书链必须到公司根证书、名字必须是站点主机名（`Net.swift` 的 `PinnedTrust`）。

## 多家公司（扫码绑定，company-phone-bind-v1）

一个 App 可以绑几家公司，每家是独立的一格（`TDH/Cells.swift`）：记住登录、设备 id、聊天和历史缓存、网页视图存储都按公司 id 分开；每格自己的 `Link`（URLSession），所有 HTTPS / WebSocket / 工作台中转只认这一格的根证书和主机名，请求只能发到这一格自己的地址。界面和切换在 `TDH/Companies.swift`：只绑一家和原来一样；多家时每页左上角显示公司 logo 和名字，可切换（先断开上一家的聊天、推送、中转）；设置 → 公司 可添加、移除。

绑定：扫公司的「手机绑定」二维码（电脑版「我 → 绑定手机 App」，或下载页），也可以粘贴或点开 `tdh://bind?d=…` 链接。码里只有指纹，App 去服务器取证书逐个核对，对不上就拒绝（服务器端见 `docs/SERVER.md` 的 Phones 一节）。

`TDH/Site.json`（`make-site.sh` 生成，**不进仓库**）现在只用于老用户升级：用过单公司旧版的手机（钥匙串里有它的设备 id 或记住登录），升级后这份配置自动变成第一格，登录不掉；只搬一次。新装的手机不会自动出现这家，扫自己公司的码。所以上架包要一直带着原来那家的 `Site.json`。

```bash
./make-site.sh TDH tdharness.local 8443 company-ca.crt tdharness.local 10.66.0.2
```

证明：`scripts/prove-phone-cells.sh`（`Cells.swift` 用 swiftc 和探针一起编，对着真的 TLS 服务器跑）。

## 编译和在模拟器里跑

```bash
xcodebuild -project TDH.xcodeproj -scheme TDH -destination 'generic/platform=iOS Simulator' -derivedDataPath build build
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/TDH.app
xcrun simctl launch booted cn.tdharness.mobile
```

调试版（只有 Debug 编译）可以用启动参数免点屏幕检查：`-tdhTestUser 账号 -tdhTestPass 密码`、`-tdhTestPhone 手机号 [-tdhTestCode 验证码]`、`-tdhSignOut YES`、`-tdhTab 0|1|2`、`-tdhAsk "问题"`、`-tdhChatProbe YES`（不登录，只起中继）、`-tdhBindLink 'tdh://bind?d=…'`（像扫码一样绑一家）、`-tdhSwitchTo <公司id>`、`-tdhOldDevice id -tdhOldRemember token`（模拟旧版钥匙串，看升级搬家）。只对本机测试服务用测试账号。

## 还没有的（下一步）

- **在外面用**：手机不装隧道，出了公司网要青岛服务器开一个只放行登录、聊天、助手的公网入口（IP + 公司根证书，不备案），再把地址加进 `Site.json`。
- **通话穿透**：服务器现在只给 STUN（`iceServers`），手机走 4G 和公司电脑之间可能打不通，要在青岛加 TURN。
- **推送**：App 不在前台时收不到新消息和来电提醒（要 APNs + 服务器端发推送）。
- **TestFlight**：要在 Xcode 里登录开发者账号（`PRODUCT_BUNDLE_IDENTIFIER = cn.tdharness.mobile`，可改）后归档上传。
- 截图、聊天里下载文件到手机（`/tdh/shot`、`/tdh/save`）暂不支持。
