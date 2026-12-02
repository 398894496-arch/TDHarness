# 烟台（第一家客户）

山东壹通达高分子材料有限公司、烟台腾达聚氨酯有限公司：聚氨酯筛板工厂，装了工厂行业扩展包（`TDH-Mfg-Api`，端口 4190：报价、排产、财务对账、原料行情）。

| 文件 | 放到 | 作用 |
| --- | --- | --- |
| `company/_skills/company-erpnext-site/SKILL.md` | `D:\dsh\company\_skills\company-erpnext-site\` | 这家 ERPNext 里的两家公司、默认公司、内部客户和内部供应商、出口单选哪家、ERPNext 网址。原来写在底座的 `company-erpnext`、`company-erpnext-data` 里（2026.12.02.5 起底座那两份是通用的） |
| `runtime/chat-assist-market.json` | `D:\dsh\runtime\` | 聊天里 TDH 助手答「行情」（TDI、MDI、PTMEG、莫卡、钢板……问价）：从扩展包的 `/market` 取生意社基准价。没有这个文件就不答（2026.12.02.5 起默认关）；词和原来一字不差 |

这台服务器升到 2026.12.02.5 或以后时，同一次把这两个文件放上去（见 [`../README.md`](../README.md)），行为和升级前一样。
