# 客户层 / Site layers

底座（`server/`、`desk/`、`mobile/`、`scripts/`）是所有客户共用的：桌面、工作台、聊天、知识库机制、任务卡、通用技能、装机发版脚本。底座里不写任何一家的名字、所在城市、行业词和业务数据，CI 的 `scripts/prove-base-neutral.py` 卡住（`company-base-neutral-v1`）。

每家自己的东西放在这里，一家一个目录（`sites/<代号>/`）。目录结构照着那家服务器的 `D:\dsh`：

| 这里 | 放到那家服务器 | 是什么 |
| --- | --- | --- |
| `sites/<代号>/company/_skills/<技能>/SKILL.md` | `D:\dsh\company\_skills\<技能>\SKILL.md` | 这家自己的技能（行业技能、这家的 ERP 说明）；同名的会整个盖掉底座带的那份，所以这家自己的用新名字 |
| `sites/<代号>/runtime/<文件>` | `D:\dsh\runtime\<文件>` | 这家开的行业功能和它的配置（只有管理员能写） |

装到那家服务器（管理员，在仓库的 clone 里）：

```powershell
robocopy sites\<代号> D:\dsh /E /XF README.md
powershell -ExecutionPolicy Bypass -File server\publish-site-update.ps1 -BumpMark
```

第二行把公司盘 `_skills` 里的技能打进客户端包；`runtime` 里的配置，服务下一轮就读到。只放这家目录里有的文件，不删那家服务器上别的东西。

公司说明（公司盘根目录的 `AGENTS.md`）、知识库、品牌图（`D:\dsh\runtime\brand\`）、花名册这些本来就只在那家服务器上，不进仓库。

报 bug 的注释可以写是哪家报的，只用代号和日期：`(BIGDAY, 2026-12-02: 「原话」)`。

## 现有的

- [`yantai/`](yantai/)：第一家客户（烟台，工厂）。

---

The base is every company's and names none of them (`scripts/prove-base-neutral.py`). A site's own skills and switches live in `sites/<site>/`, laid out like that server's `D:\dsh`, and are copied over it with `robocopy sites\<site> D:\dsh /E /XF README.md`.
