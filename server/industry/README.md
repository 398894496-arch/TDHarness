# 工厂行业（industry/manufacturing）

这个分支 = `main`（所有客户共用的底座）+ 工厂行业自己的功能。工厂的东西只放在这个目录里：`main` 没有 `server/industry/`，所以 `main` 合进来时不会撞车。这里只放行业的东西，不放任何一家公司的资料（公司名、ERP 里的公司、知识库、logo、名单只在那家服务器上），`scripts/prove-base-neutral.py` 卡住。

| 文件 | 作用 |
| --- | --- |
| `chat-assist-market.json` | 聊天里 TDH 助手答「行情」：问到这些词（原料、钢板问价）就向工厂扩展包的 `/market` 取基准价来答（`server/chat_assist.py` 的 `company-chat-market-industry-v1`）。哪台服务器要自己的词，放 `D:\dsh\runtime\chat-assist-market.json`，它优先 |
