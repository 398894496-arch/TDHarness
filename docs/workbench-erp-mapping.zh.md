# 工作台：数据放在哪、怎么对应（company-workbench-v1）

工作台占 TDH 中间那块：ERP 标签和案例标签。菜单、页面和字段的叫法照旧系统（Yo!Wed）一比一。代码是通用的，婚庆的叫法都在站点配置 `runtime/workbench.json` 里；样例配置在 `scripts/fixtures/workbench/wedding.json`。

## 一、为什么这样分

| 数据 | 放在哪 | 理由 |
|---|---|---|
| 客资 | ERPNext **线索**（Lead） | 现成单据，来源、电话、负责人都有。 |
| 机会 | ERPNext **商机**（Opportunity） | 现成单据，以后接报价、销售订单、财务都顺。 |
| 仓库物品 | ERPNext **物料**（Item） | 现成单据：类别对物料组，照片对物料图片，以后能做出入库。 |
| 案例 | ERPNext 自建单据 **TDH Case**，图片放在子表 **TDH Case Image** | ERPNext 里没有现成的。 |
| 酒店（案例页「酒店」栏） | ERPNext 自建单据 **TDH Hotel**，厅放在子表 **TDH Hotel Hall**，照片放在子表 **TDH Hotel Photo** | 酒店有自己的资料（外观、每个厅的尺寸和桌数、实拍），不是婚礼案例（company-workbench-hotels-v1）。 |
| **订单 / 场次** | **TDH 档期**，即服务器 `runtime/schedule-data.json`，不放 ERPNext | 见下。 |

订单不进 ERPNext 销售订单，原因有三：

1. 用户要求「只能有一个数据源」。「今天」页的档期已经管着场次、十个阶段、时限、谁能看、专属文件夹和提醒，有 121 项证明。工作台的「订单管理」「日历看板」直接读写这一份。在这里推进一步，「今天」页马上看到，反过来也一样。
2. 如果在 ERPNext 再存一份销售订单，就得双向同步，也会出现两边不一致的时候。
3. 档期不依赖 ERPNext。ERPNext 在 WSL 的 Docker 里，停了的时候「今天」页照样能用。

代价是：ERPNext 自带的销售报表看不到场次。以后开财务（收款、合同金额）时，在「签单」那一步给场次配一张销售订单，用场次的 `ext.opportunity` 和商机的 `tdh_booking` 互相指着。这两个字段现在已经有了。

## 二、谁能看、谁能改

- **ERP 标签**（用户 2026-12-03：「ERP界面 直接就改成yowed界面」）：打开就是工作台首页，每次都是。ERPNext 原页面只在工作台齿轮菜单「打开 ERPNext（管理员）」里，员工看不到。

都按 TDH 花名册算，每次请求现查：

- **管理员**（花名册里 role 是 admin）：看全部。
- **其他人**：
  - 机会和客资：只看自己跟进、接待或添加的；
  - 订单：只看分给自己的场次（档期的 `sees` 规则）。
  - 联系方式只给看得到这条记录的人。
- **仓库物品、案例**：全公司都能看，只有管理员能改。
- **员工自己能做的**：
  - 新建机会或客资，自己就是跟进人；
  - 写沟通记录；
  - 标流失，会先进「流失待审核」，管理员确认后才算「已流失」；
  - 机会生成订单；
  - 推进自己场次的阶段。
- **只有管理员能做的**：改跟进人、接待人和状态。

为什么不用每个人自己的 ERPNext 账号：员工在 ERPNext 里还没有角色，而「谁看什么」本来就是 TDH 花名册说了算。

所以读写 ERPNext 都用工作台自己的账号 `tdh-workbench@tdh-service.local`：

- 角色：Sales Manager/User、Stock Manager/User、Item Manager、Projects Manager/User；
- 密钥只存在 `runtime/workbench-erp.json`；
- 不在员工的邮箱域里，花名册同步不会把它停掉。

谁改了什么，记在两个地方：

- 单据上的 `tdh_by`；
- `runtime/workbench-audit.jsonl`，只记字段名，不记电话。

## 三、字段对应

ERPNext 的自定义字段都以 `tdh_` 开头，统一放在单据最下面一个叫「TDH」的分节里，标签照站点配置。

### 客资 → 线索（Lead）

| 旧系统列 | ERPNext 字段 |
|---|---|
| 客户姓名 | `first_name` |
| 联系方式 | `mobile_no`（不像电话号码的值放进 `tdh_note`） |
| 来源 | `utm_source`（来源表里没有的会自动补建） |
| 状态（待分配 / 待跟进 / 已生成机会 / 流失待审核 / 已流失） | `tdh_state`；ERPNext 自己的 `status` 跟着映射：Lead / Open / Opportunity / Do Not Contact |
| 跟进人 | `tdh_followers`（花名册账号，逗号分隔）；花名册里对不上的名字放 `tdh_followers_text` |
| 类型、最近跟进情况、访问信息、备注、桌数、预算、来源备注、店铺 | `tdh_kind`、`tdh_last_note`、`tdh_visit`、`tdh_note`、`tdh_tables`、`tdh_budget`、`tdh_source_note`、`tdh_store` |
| 下次跟进时间、最近跟进时间、添加日期、流失时间 | `tdh_next_contact`、`tdh_last_contact`、`tdh_added_at`、`tdh_lost_at` |
| 跟进次数、添加人、流失原因 | `tdh_contacts`、`tdh_added_by`、`tdh_lost_reason` |
| 是否已生成机会 / 订单 | `tdh_opportunity` / `tdh_order`（生成后写入对方的单号） |
| （列表归属） | `tdh_list`：`lead` 是客资；`party` 是机会的往来方，不出现在客资列表里 |
| （新加）群名、流失结果、最近跟进人 | `tdh_group_name`（微信群的备注名）、`tdh_lost_result`（签了别家、取消了……）、`tdh_last_by`（最近一次写跟进的账号）（company-workbench-crm-v1） |

### 机会 → 商机（Opportunity）

ERPNext 规定商机必须挂一个往来方，所以每条机会都配一条自己的线索当往来方（`tdh_list=party`）。客资生成机会时，往来方就是那条客资本身。

| 旧系统列 | ERPNext 字段 |
|---|---|
| 机会标题 | `title` |
| 来源 | `utm_source` |
| 订单状态（跟进中 / 待跟进 / 待分配 / 生成订单 / 流失待审核 / 已流失） | `tdh_state`；`status` 跟着映射：Open / Converted / Lost |
| 宴会日期、时段 | `tdh_event_date`、`tdh_slot`（旧表写成「2026-11-16（晚上）」，导入时拆开） |
| 宴会场地 | `tdh_venue` |
| 跟进人、接待人 | `tdh_followers` / `tdh_followers_text`、`tdh_receptionist` / `tdh_receptionist_text` |
| 下次跟进时间、最后跟进时间 | `tdh_next_contact`、`tdh_last_contact` |
| 客户姓名、联系方式、类型、预算 | `tdh_customer`、`tdh_phone`、`tdh_kind`、`tdh_budget`（去掉「(预算)」） |
| 订单分类、标签、沟通次数 | `tdh_category`（「已到店」）、`tdh_tags`、`tdh_contacts` |
| 添加日期、生成订单时间、流失时间、流失原因 | `tdh_added_at`、`tdh_converted_at`、`tdh_lost_at`、`tdh_lost_reason` |
| 店铺、来源备注、添加人 | `tdh_store`、`tdh_source_note`、`tdh_added_by` |
| （新加）计划到店时间 | `tdh_visit_at`。用于「今天要到店」「近 7 天要到店」两个预设筛选 |
| （新加）生成的订单 | `tdh_booking`（档期场次的 id） |
| （新加，新增机会的表单）宴会厅、新郎称呼、新郎电话、新娘称呼、新娘电话、策划师、宴会桌数、场景、新郎行业、新娘行业、其他联系方式、来宾说明 | `tdh_hall`、`tdh_groom`、`tdh_groom_phone`、`tdh_bride`、`tdh_bride_phone`、`tdh_planner`、`tdh_tables`、`tdh_scene`、`tdh_groom_job`、`tdh_bride_job`、`tdh_other_contact`、`tdh_guests_note`；电话类只给看得到这条的人 |
| 沟通记录 | ERPNext 的**评论**（Comment），内容开头带写的人的账号。客资生成的机会，详情里连客资时写的跟进一起显示（标「客资时」） |
| （新加）群名、流失结果、最近跟进情况、最近跟进人 | `tdh_group_name`、`tdh_lost_result`、`tdh_last_note`（Small Text，每次写跟进时更新成这次的内容）、`tdh_last_by` |

### 订单 → 档期场次（不在 ERPNext）

| 旧系统列 | 场次 |
|---|---|
| 宴会日期 | `date` |
| 新娘、新郎（都没写就拆「客户姓名」） | `fields.bride`、`fields.groom` |
| 宴会场地 | `fields.venue` |
| 新郎电话、新娘电话 | `fields.phone`，写成「新郎 …… / 新娘 ……」；这是联系方式，只给这场的人和管理员看 |
| 宴会桌数 | `fields.guests` |
| 岗位人员（「销售:甲；策划:乙」） | `team`，岗位对档期的分工：销售→主负责、策划→策划、设计→设计、执行/搭建/撤场→执行、统筹→秘书、督导→顾问；对不上花名册的人留在 `ext.posts` |
| 订单状态（旧流程） | `ext.legacy_status`；已过的场次放在「完成」 |
| 服务状态「已流失」 | 场次归档（`archived`），流失原因写进 `archive_reason` |
| 标签、订单类型、合同金额（多是预算）、来源、来源说明、宴会厅、策划师（备注）、城市、负责人员、添加人、添加日期、最近 / 下次跟进时间、沟通次数、转订单时间、流失时间、流失原因 | `ext.*`。工作台显示这些字段，「今天」页不显示 |
| 订单 ID | `src = "yowed:<订单ID>"`，用来认出重复导入 |

导入的历史订单**不建专属文件夹**。文件夹只在档期新建场次、或者给场次派人的时候才建。

### 仓库物品 → 物料（Item）

| 旧系统列 | ERPNext 字段 |
|---|---|
| 物品编码 | `item_code`（就是单据名） |
| 物品名称 | `item_name` |
| 类别1 | `item_group`。都挂在根物料组「仓库物品」下面；名字里的「/」换成全角「／」 |
| 单位 | `stock_uom`（计量单位表里没有的会补建） |
| 备注 | `description` |
| 主图 | `image`（原图，私有文件） |
| （新加）小图 | `tdh_thumb`：360 像素的缩略图，也是私有文件，给网格用 |
| 类别2、数量、单价、使用价、耗材 / 非耗材、是否上架、所属店铺、长宽高、尺寸单位、规格、标签、是否置顶 | `tdh_cat2`、`tdh_qty`、`tdh_price`、`tdh_use_price`、`tdh_consumable`、`tdh_listed`、`tdh_store`、`tdh_length` / `tdh_width` / `tdh_height`、`tdh_size_unit`、`tdh_spec`、`tdh_tags`、`tdh_pinned` |
| 分类树里的位置 | `tdh_path`，例如「珠海仓库/花艺/粉色」，左侧分类树按它画 |
| 颜色 | `tdh_color`：类别1 或类别2 是颜色词（配置里的 `item_colors`）时填进去 |

数量暂时只是一个字段，没有走 ERPNext 的库存。旧系统也没在用出入库：闲置率 100%，流水是 0。

### 案例 → TDH Case

字段：`title` 名称、`kind` 类型、`hotel` 酒店、`price` 价格、`price_note` 价格说明、`description` 案例说明、`venue_note` 场地说明、`tags` 标签（多个，逗号分隔）、`colors` 颜色（多个，逗号分隔）、`story` 故事、`video` 视频链接（多个换行分隔）、`music` 音乐、`cover` 封面、`cover_thumb` 封面小图、`published` 日期、`images` 图片子表（`image`、`thumb`、`caption`、`src`）。

- `tags`、`colors`、`price_note`、`video`、`music` 是多行文字（Small Text），不受 140 字的限制（company-workbench-cases-v2）。
- 第一版建的 TDH Case 没有 `video`、`music`，标签、颜色是 Data。`setup`（安装脚本会跑）发现旧单据时就地补齐：缺的字段加在图片子表前面，Data 改成 Small Text；别的字段、顺序和已有记录不动，第二次跑什么都不改。图片子表补 `src`。

### 案例的导入（`--only case`，company-workbench-cases-v3）

旧系统的案例导出是一个 JSON（`{"meta", "dicts", "cases"}`），图片另外下载到 `<photos>/<案例 id>/<链接里的文件名>`。站点配置 `import.case`：

| 键 | 意思 |
|---|---|
| `file`、`rows`、`id` | JSON 文件、案例列表的键、案例 id 的键（每条记成 `src = yowed:<id>`） |
| `columns` | 旧键 → 字段：`title`、`kind`（类型 `{name}`）、`tags`（标签 `[{name}]`）、`colors`（颜色 `[{name, hex}]`）、`hotel`、`price`、`price_note`、`description`、`venue_note`、`story`（故事纯文字）、`music`、`published`（创建日期）。对象取 `name`，数组用逗号连起来 |
| `images` + `image_url` | 图片列表和原图链接的键（按旧系统的顺序）；`story_images` 故事里的图接在后面 |
| `cover` | 封面依次试的键（`coverOriginal`、`cover`）；封面不在图片列表里时也是一个文件 |
| `videos` + `video_url` | 视频只存链接（换行分隔），详情里显示成「打开视频」 |
| `dicts` + `dict_keys` | 筛选的字典：类型 `orderTypes`、标签 `labels`、颜色 `colors`（带色值），写进 `runtime/workbench-case-dicts.json` |
| `photos` | 图片下载到哪 |

- **图片不进 ERPNext 的文件表**：导入把每张图复制到公司盘的案例图库 `<公司盘>/_cases/<案例名>_<id 前 8 位>/<文件名>`（站点配置 `case_library`，默认 `_cases`；复制而不是硬链接，所以继承公司盘的权限：员工只读、管理员能改），小图（640px JPEG）放在 `_cases/_small/<同一个文件夹>/`。单据和图片子表里只存 `lib:<相对路径>`；ERPNext 只把 `/files/…` 和 http 链接挂成附件，`lib:` 不会进它的 File 表。人员服务的取图接口按 `lib:` 从图库读文件，路径出了图库一律拒绝。
- **小图要 Pillow**：用有 Pillow 的 Python 跑导入（服务器上是 `D:\dsh\ocr-venv\Scripts\python.exe`）。没有 Pillow 也能导，只是没有小图，网格直接显示原图；以后用有 Pillow 的 Python 再跑一次就补上。
- **可以边下边导**：还没下载完的图记为「等下载」，不报错；再跑一次时按旧系统的顺序插到该在的位置，已经复制过的不再复制，文件夹不变。封面只在还是导入设的（空的或 `lib:`）时才跟着换，管理员自己换的封面不动。
- 别的规则照旧：重复跑只补空字段，不改后来动过的；标签、颜色去重后用逗号存；价格写成文字的放进价格说明；`undo --only case --yes` 只删导入的案例（图库里的文件留着，再导会复用）。
- 每 20 个案例在 stderr 打一行进度（`CASE_PROGRESS`）。

**横图、竖图（company-workbench-cases-v4）**：
- 图片子表加「宽」「高」（Int）：导入时按图片本身读（转过的 EXIF 方向算进去，要 Pillow），读不到就用导出里的 `width`/`height`。以前导进来、没有宽高的，下次跑 `--only case` 补上（下载目录删了也行，读图库里的那份）。报告里 `sized` 是这次补了几张。
- 封面（列表卡片是横的）：旧系统的封面是横图就用它；是竖图就换成这个案例里第一张横图；整个案例没有横图才用旧封面（卡片居中裁）。只在封面还是导入设的（空或 `lib:`）时才改，管理员自己换的不动。以后下好了更靠前的横图，下次跑会换成它。
- 详情：图片按各自比例排成等高的行（两端对齐，拼满一行换行，间距一样，不裁），宽高来自导入，图片没加载完版面也不跳；760 宽一行大约 2–4 张（目标行高 270px）。点图开素材库的大图查看器：放大、缩小、拖动、左右切换，侧边有交给助手、转发、下载，写着第几张、原图尺寸。

**筛选的取值**：案例页的类型、标签、颜色 = 字典里的值（按旧系统的顺序）+ 案例里实际出现、字典没有的值（用得多的在前）。没有字典时用站点配置里的 `case_kinds` / `case_tags` / `case_colors`（婚庆的配置里已经不写死）。颜色的色值取字典的。

案例列表一页 50 个，往下滚接着加载；「我的收藏」和「排序」由服务器按全部案例算。

### 客户跟进（一张表）和按人统计（company-workbench-crm-v1）

销售管理打开先是「客户跟进」：**客资里还没生成机会的 + 全部机会**，一台客一行，不管来源。这不是新单据，是把线索和商机合起来算出来的（`/crm_list`）。

| 进度 | 怎么算 |
|---|---|
| 待分配 | 没有跟进人（花名册账号和旧系统名字都没有） |
| 待跟进 | 有跟进人，还没跟进过（`tdh_contacts` 是 0） |
| 跟进中 | 跟进过 |
| 已到店 | 机会的 `tdh_category` 是站点配置的 `visited`（「已到店」） |
| 已签单 | 机会已生成订单（`tdh_booking`）或状态是「生成订单」 |
| 已流失 | 状态是「已流失」或「流失待审核」；行上显示流失原因 |

- 权限照旧：员工只看到自己跟进、接待或添加的；管理员看全部，可以按同事筛，也可以只看「没人跟的」。
- 「按人统计」（`/team`）：每个同事一行，在跟几个客户（分到每一步）、超期几个、本月签单、在手几场订单（档期里他被分到、还没完成、没归档的场次）、近 7 天改过几场订单（档期的改动记录）。点一行列出他**全部**客户和订单。员工只看到自己这一行。
- 按人统计只列花名册上的在职同事。旧系统的跟进人名字对不上花名册的（存在 `tdh_followers_text`，BIGDAY 12-04 核对过：大多是前同事）合成一行「不在花名册（前同事）」，排在最后。这一行只算现在没有在职同事跟着的客户（待改派），下面列出是哪几个旧名字、各几个。这些客户不算「没人跟」。「客户跟进」的跟进人筛选里也只有一项「不在花名册（前同事）」（`who: "~"`）。
  - 在 `runtime\workbench-aliases.json` 写 `{"旧系统里的名字": "账号"}`，再跑一次导入（`--only lead,opp`）：能对上的名字从 `tdh_followers_text` 挪进 `tdh_followers`，加在已有的跟进人后面，客户只算在这个人名下一次。对不上的名字照旧留着。
  - 管理员在页面上改了跟进人（或接待人）时，就是重新定了整个名单：旧名字一并清掉；只改别的字段、跟进人没变时旧名字保留。
- 助手问「每个同事在跟哪些单、各几单」时读 `/team`，按人逐条列全（技能 `company-workbench` 里写明不许只挑最急的几条）。
- 叫法从站点配置来：`labels` 的 `crm.when`（表头「日期 · 地点」）、`crm.unit`（「个客户」）、`crm.one`。
- 标流失只有一个手写的「流失原因」，不给选项（BIGDAY 12-04：「流失的选项其实就不用写了，直接写流失原因，然后大家打字上去就好」）。`tdh_lost_result` 字段还在，只显示以前写过的。

### 物品照片（company-workbench-crm-v1）

新增物品时直接选照片，保存后传上去；物品详情里管理员可以「换照片」。照片在电脑上先缩到最长边 2560 像素（JPEG），另做一张 640 像素的小图，一起发给服务器（`/item_photo`，只收 JPG、PNG、WebP、GIF，12 MB 以内）。服务器传进 ERPNext：原图写 `image`，小图写 `tdh_thumb`，都是私有文件。

### 酒店 → TDH Hotel（company-workbench-hotels-v1）

| 字段 | 意思 |
|---|---|
| `title`、`area`、`address`、`coop` | 酒店名称、区域、地址、合作情况（选项是站点配置的 `hotel_coops`，默认 合作中 / 可合作 / 未合作） |
| `kinds`、`contact`、`contact_phone`、`price_note`、`note` | 场地类型、对接人、对接电话、场地费用、说明 |
| `cover`、`cover_thumb` | 列表上的主图（第一张「酒店外观」照片，可以在「整理照片」里换） |
| `halls_text`、`tables_max` | 保存时算出来的「宴会厅一览」（「一号厅 20-30 桌 · 二号厅 12 桌」）和最多能坐几桌，给列表和「能坐几桌以上」筛选用 |
| 子表 `halls`（TDH Hotel Hall） | 每个厅一行：`hall` 厅名、`length`/`width`/`height` 长宽层高（米）、`area` 面积、`tables_min`/`tables_max` 桌数、`shape` 柱子 / 形状、`note` |
| 子表 `photos`（TDH Hotel Photo） | 每张照片一行：`hall`（空 = 酒店外观）、`image` 原图、`thumb` 小图、`width`/`height`、`caption` |

- 填法（给管理员）：一家酒店填一份表——上面是酒店的基本情况，下面一行一个厅；保存后在酒店详情里按「酒店外观」和每个厅分别「传照片」，一次可以选多张。厅改名时它的照片跟着走。
- 所有人能看、按区域 / 合作情况 / 能坐几桌筛；只有管理员能新增、改、传照片、删。
- 照片走 ERPNext 的私有文件，页面经 `/company/workbench/img?k=hotel` 取（`名字~第几张` 是某一张，只写名字是主图）。
- 详情下面列出「酒店」一栏写了这家酒店的案例。

**Excel 批量录入（company-workbench-hotels-v2）**：酒店多的时候不用一家一家点。

- 入口：案例 → 酒店，工具栏「Excel 导入」或右边竖栏「批量」（只有管理员能用）。
- 「下载录入表」生成 `酒店资料录入表.xlsx`（`/hotel_template`），有三页：
  - 「酒店」：一行一家，列是 酒店名称 *、区域、地址、合作情况（下拉）、场地类型、对接人、对接电话、场地费用、说明；
  - 「宴会厅」：一行一个厅，列是 酒店名称 *、厅名 *、长 / 宽 / 层高（米）、面积（㎡）、最少桌、最多桌、柱子 / 形状、说明；
  - 「填写说明」：怎么填，加一个例子。这一页不会导入。
- 下载的表里已经有系统里现有的酒店和厅，所以它也是一份导出，可以直接改了再传。
- 「选填好的表」先出预览（`/hotel_import`，`dry`）：每家是新增、更新还是没变，改了哪些，没读懂的格子在第几行。确认后才写进 ERPNext。
- 对上的规则：酒店按名称（去掉前后空格，完全一样），厅按它所在酒店里的厅名。
  - 填了的格子才会改；空着的格子不改；不会删任何酒店或厅；照片不动。
  - 同一家酒店的几个厅，酒店名称可以只在第一行写（下面空着或合并单元格），会自动接上。
  - 数字格写了字（比如「四十」）的，那一格不导，在预览里列出来。
  - 也认一页里酒店和厅写在一起的表：有「酒店名称」和「厅名」两列就行。
- 只收 .xlsx（Excel、WPS、Numbers 都能存）。旧的 .xls 会提示先另存为 .xlsx。一次最多 300 家。
- 读写表格用的是 `server/xlsx_lite.py`，只用 Python 自带的库：服务器的 Python 没有 openpyxl。

## 四、导入

```
python server/workbench_import.py setup --runtime D:\dsh\runtime
python server/workbench_import.py run   --runtime D:\dsh\runtime --source <YoWed导出> --company D:\dsh\company --as <管理员账号>
python server/workbench_import.py check --runtime ... --source ...      只数，不写
python server/workbench_import.py undo  --runtime ... --only lead,opp,item,order,case [--yes]
```

- 可以重复跑：
  - 每条记录带 `tdh_src`（场次是 `src`），值是 `yowed:<旧系统 id>`；
  - 重复跑只补还空着的字段，不改别人后来动过的值。
- 先导 Numbers 档期表（`schedule_csv`，走档期自己的导入逻辑），再导旧订单。
  - 判断重复的标准：同一天、同名。旧订单如果和导入前就有的场次重复，以场次为准，跳过旧订单。
  - 旧系统里自己的两张重复订单，因为 id 不一样，都会保留。
- 人名对花名册：
  - 先按花名册的名字或账号对，不分大小写；
  - 再查 `runtime/workbench-aliases.json`，格式是 `{"旧系统里的名字": "账号"}`；
  - 还对不上的，名字原样留着，并列在 `NAMES_NOT_ON_ROSTER` 里。
- 物品缩略图在导入前先做好，放在 `04 仓库物品/缩略图/<照片同名>.jpg`。服务器的 Python 没有 Pillow。

## 五、上线顺序（发版时）

1. 把 `scripts/fixtures/workbench/wedding.json` 放到服务器 `D:\dsh\runtime\workbench.json`（每次配置改了都要重新放：2026.12.04 这一版加了「客户跟进」「按人统计」两个页签、`lost_results`、`hotel_coops` 和 `crm.*` 叫法）。档期配置 `schedule.json` 照档期的交接放好。
2. 跑 `server\workbench\install-workbench.ps1`。它会：
   - 装 Caddy 路由；
   - 建 ERPNext 字段和账号；
   - 重启 4181。
   
   最后打印 `WORKBENCH_INSTALL_OK=1` 就是装好了。在发版脚本 `C:\tdh-setup\upgrade-branch.ps1` 里加一行挂钩，照素材库的 `hook-library.ps1`，以后每次发版都会自动跑。
3. `runtime\brand\tabs.txt` 改成 `workbench,library,cases`（ERP 那格是工作台、素材库、案例），然后发客户端。
4. 跑导入（见第四节），再跑 `secure-folders.ps1 -Apply`：Numbers 表里分了人的场次会建文件夹。
