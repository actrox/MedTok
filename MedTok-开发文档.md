# MedTok 开发文档

> 版本：v0.1（MVP 设计稿）  
> 日期：2026-12-25  
> 暂定名：**MedTok**（发布前查重，可改）  
> 一句话：把 MedMask、MedDrill、CaseTok 合并成一个“像刷 GitTok 一样刷”的医学生学习 App：**刷图、判读、病例**，一屏一个，全部本地。  
> 形态：Next.js 16 静态导出 + PWA + 可选 Capacitor Android；**无后端、无登录、无遥测**。  
> 参考：本工作区 GitTok 的工程与界面（暗色舞台、手机壳、顶部 feed tabs、全屏卡片流、底部 sheet、本地缓存）；只借“壳”，不接 GitHub 业务。  
> 定位：**医学教育辅助工具，不是医疗器械**；不提供诊断、处方或患者个体化治疗建议。

## 0. 一页结论

| 项目 | 决定 |
| --- | --- |
| 产品 | 一个软件，三个部分：**刷图 / 判读 / 病例**（三块共用一个 App 壳和本地库） |
| 刷图 | MedMask：用户把自己的解剖、病理、影像、心电图等图片做成遮挡卡，FSRS 复习 |
| 判读 | MedDrill：一屏一题，先从 **ABG（动脉血气）判读**开始，由算法生成题目 |
| 病例 | CaseTok：5–10 分钟一个病例，逐步做临床决策，给评分、解析与依据 |
| 交互参考 | GitTok：桌面 stage + 手机壳、顶部 tabs、全屏 `scroll-snap` 卡片流、底部 sheets |
| 技术栈 | Next.js 16（`output: "export"`）+ React 19 + TypeScript + Dexie + ts-fsrs + Zod |
| 本地数据 | IndexedDB（Dexie）：图片、卡片、判读模板、病例、复习记录、病例会话、设置；数据库名 `medtok` |
| 内容 | 用户自建图片；内置/打包的判读模板；经过审核的病例包；可选 CC BY 示例图 |
| AI | **MVP 运行时不使用 AI**；AI 只用于制作期草稿，医学内容必须人工审核。后续如需 AI 解释，BYOK、默认关闭、不送患者数据 |
| 无服务器 | 没有 API 路由、数据库服务器、账号系统；不请求 GitHub / PubMed / 任何外部 API |
| 成本 | 托管 0 元；无内容 marketplace 费用；主要成本是内容审核和制作时间 |
| MVP 完成定义 | 三个模块都能跑通：建一张遮挡卡并复习、完成一组 ABG 判读、完成一个病例；关掉浏览器后进度还在；能导出/导入备份 |

## 1. 产品定位

### 1.1 目标用户

- 临床医学、口腔、护理等专业的本科医学生，尤其是进入**病理、诊断学、内科学、外科学**阶段的同学；
- 正在准备**执业医师、考研西综、OSCE/实践技能**或海外考试的医学生；
- 见习/实习阶段，需要反复练习“看图、看化验、做临床决策”的规培生、住院医师；
- 不想要账号、不想把学习资料上传云端、愿意自己整理学习卡片的人。

### 1.2 为什么是这三件套

| 阶段 | 痛点 | 对应模块 |
| --- | --- | --- |
| 基础/病理/影像 | 解剖结构、病理切片、影像征象记不住；Anki 图像遮挡在手机上制作麻烦 | **刷图（MedMask）** |
| 诊断学/内外科 | ABG、电解质、肾功能等判读慢、容易套错公式 | **判读（MedDrill）** |
| 见习/实习/考试 | 病例题会背答案，但不会按“下一步做什么”推理 | **病例（CaseTok）** |

合并之后的好处：

- 一个 App 覆盖“记忆 → 判读 → 决策”三种学习方式；
- 共用一套本地数据库、FSRS 调度、卡库、统计、备份、无服务器部署；
- 首页用 GitTok 式的全屏卡片流，减少“打开一堆学习 App”的切换成本；
- 用户的时间、进度、图片都不离开设备。

### 1.3 与 GitTok 的关系

**相同：**

- Next.js 16 静态导出，`out/` 部署到 GitHub Pages / Cloudflare Pages / Netlify；
- 桌面端 `stage` + 中间 `phone-shell` + 两侧信息栏；
- 顶部 `feed-tabs` 切换栏目、`feed-scroll` 全屏上下滑动；
- 底部 `sheet` 做卡库、设置、搜索；
- 本地数据、无登录、可选 Capacitor Android；
- 同一套 CSS 变量和暗色视觉语言。

**不同：**

| GitTok | MedTok |
| --- | --- |
| 推荐/日榜/周榜/月榜/新榜 | 刷图 / 判读 / 病例 |
| GitHub 项目卡片 | 图片遮挡卡 / 判读题 / 病例封面 |
| GitHub Search API、Star/Fork、README、翻译、评论 | 全部不接；没有网络请求，没有社交 |
| Token / Keystore | 不需要 key；数据全在本地 |
| 无限榜单流 | **按 FSRS/每日新卡刷完即结束**，避免无目的刷（M1 可加“自由加练”） |
| 本地缓存 + GitHub 实时数据 | 本地数据库 + 用户自建/导入内容 |

> 复用 GitTok 的壳，但不要复用它的 GitHub API、登录、评论、翻译、Token 代码。

### 1.4 非目标（MVP 不做）

- 不做诊断、治疗、处方、用药剂量建议；不接入患者数据；
- 不做账号、云同步、排行榜、多人 PK、教师后台、在线课堂；
- 不做 AI 自动诊断、AI 病人聊天、AI 生成医学事实直接上架；
- 不做公开题库爬取、Anki 卡组打包分发、UWorld/医考帮等版权内容；
- 不做 PDF 导入、DICOM、3D 解剖、ECG 自动分析；
- 不做视频/直播（以后可在“刷图”里放静态图或预制讲解，但不是 MVP）；
- 不做社交分享排行榜（本地导出/截图足够）。

### 1.5 设计原则

1. **先回忆，再看答案**：默认遮住答案；不以“看完”冒充“学会”。
2. **内容可核对**：每条判读/病例要能追到来源；标注审核人和版本。
3. **本地优先**：无网络也能复习；数据可导出；不把图片/笔记上传到任何服务器。
4. **医学安全优先于增长**：宁可少做功能，不做 AI 诊断、不收集患者信息。
5. **碎片化但不无目的**：一屏一个单元、刷完结束；用 FSRS/每日目标，而不是无限下滑。
6. **GitTok 的壳 + 学习的里子**：保持全屏卡片的爽感，但每个动作都服务于回忆/决策。

## 2. 整体体验

### 2.1 桌面端与移动端

沿用 GitTok 的 `stage` 结构：

```text
桌面：
┌───────────────┬───────────────────┬───────────────┐
│ MedTok 品牌     │  phone-shell      │ 今日计划       │
│ 三件套说明      │  顶栏             │ 刷图 12 张      │
│ 键盘提示        │  刷图/判读/病例    │ 判读 6 题       │
│                │  全屏卡片流        │ 病例 1 个       │
│                │                  │ 本地数据徽标    │
└───────────────┴───────────────────┴───────────────┘

移动端：
全屏顶部：品牌 + 卡库 + 统计 + 设置
第二行：  刷图 / 判读 / 病例（带到期数）
主体：    一屏一卡，上下滑
```

- 桌面端保留 GitTok 的 `stage` 两侧信息栏和手机壳；视觉上同样有暗色背景、噪点/光晕、巨大品牌字。
- 移动端进入全屏，隐藏两侧信息栏，只保留 `app-topbar` + `feed-tabs` + `feed-area`。
- 视觉语言：沿用 GitTok 的 `--bg`、`--ink`、`--coral`、`--amber`、`--line`；新增模块色：
  - 刷图：薄荷青 `--mask: #6fe3c4`
  - 判读：琥珀 `--drill: #ffbf5b`
  - 病例：珊瑚 `--case: #ff6b57`
- 顶栏右侧：`卡库`、`统计`、`设置`（不再有登录、搜索 GitHub、GitHub 分类）。
- 品牌旁的小徽标：`STATIC` 改为 `LOCAL` / `NO SERVER`。
- 不做底部导航；沿用 GitTok 的顶部 tabs + 顶部动作按钮 + sheets。

### 2.2 顶部模块 tabs

- `刷图`：图片遮挡卡复习流。
- `判读`：ABG 判读题复习流。
- `病例`：病例复习/新病例流。
- tab 上显示小号到期数；数量为 0 时变淡。
- 默认进入上次使用的 tab；首次进入默认 `刷图`。
- 不提供“综合推荐”：三个模块的节奏差异大（图卡 1 分钟、病例 10 分钟），混刷会打断；右上角/侧栏有“今日计划”做统一概览。
- 未来若加“综合”，必须允许用户设置每类数量；MVP 不做。

### 2.3 刷图（MedMask）

**入口**：tab → 图片卡流；首屏无内容时可“从相册选图 / 拍照”。

**建卡流程**

1. 选择图片来源：相册 / 拍照（`input[type=file]` + `capture`，Capacitor 可选 Camera 插件）。
2. 自动压缩并转成 WebP/JPEG（最长边 2048 px，质量 0.85）；拒绝 SVG；去除 EXIF。
3. 全屏图片编辑器：
   - 画框 / 画椭圆遮住要考的结构或图片上的标签；
   - 为每个遮罩填写答案标签；可加备注；
   - 撤销 / 删除 / 形状切换 / 调整大小；
   - 添加标题、prompt、tags、难度。
4. 保存：写 `images` + `imageCards` + `reviewItems`；首张卡立即进入本次流。

**复习卡**

- 图片 fit 显示；遮罩显示为深色块，角标数字。
- 用户先回忆，再：
  - 点单个遮罩 → 显示该遮罩的标签；或
  - 点“显示全部答案” → 所有标签显示在下方列表/遮罩旁。
- 全部/部分揭示后出现自评：Again / Hard / Good / Easy。
- 评价后更新 FSRS、写 `reviews`，自动下一张。
- 图片卡没有“自动判对错”：`correct` 记为 `null`，以自评和下次复习为准。
- 图片可点开大图查看（sheet 或全屏 viewer）；MVP 不在 feed 中做复杂 pinch/pan，以免和上下滑冲突。
- 来源信息：自建卡显示“自建”；示例卡显示来源、许可、审核信息。
- 右上角“编辑”可改标题/遮罩/标签；改内容不重置 FSRS，但可在编辑页手动“重置进度”。
- 删除卡片：同时删除其 reviewItem 与相关 reviews；图片若不再被引用则删除。

**安全与隐私**

- 导入前必须显示提示：**不要放入患者可识别信息**；临床图片请先脱敏。
- 图片只进本机 IndexedDB；不上传、不做远程 OCR、不调用 AI。
- 图片限制：单文件 ≤ 10 MB；解析后最长边 ≤ 4096 px；超时/失败给可读提示。
- 拒绝 SVG（可能有脚本）；只接受 PNG/JPEG/WebP。

### 2.4 判读（MedDrill）

**MVP 只做 ABG（动脉血气）**，但架构按"判读模板"设计，后续扩展电解质、肾功能、CBC、肝功能、CSF、尿液等。

**模板 vs 题目**

- **模板（DrillTemplate）** = 一个可重复复习的技能/题型，例如“高 AG 代谢性酸中毒”“急性呼吸性酸中毒”“白蛋白校正 AG”；它是 FSRS 的调度单元。
- **题目实例（DrillInstance）** = 每次到达复习时，由该模板的生成器随机生成的一道题；不单独排期，只保存在作答记录里。
- 这样既能每天看到新数值，又不会让 FSRS 被“同一题换数字”淹没。

**一屏一题**

- 顶部：模板标题 / 分类 / 难度 / 到期状态。
- 检验值卡片：pH、PaCO₂、HCO₃⁻、PaO₂、FiO₂、Na⁺、Cl⁻、白蛋白等（按模板需要）。
- 问题；4 个选项。
- 选择后：对错反馈 → “逐步解析”（pH → 原发失衡 → 代偿 → AG → 白蛋白校正等）→ 参考来源。
- 自评：根据对错预选 Again / Good，用户可改（例如蒙对改 Hard）。
- 评价后更新模板的 FSRS、写 `reviews`，自动下一题。
- “判读”模块的每日新模板默认 8；到期模板优先；新模板按用户开启的模板集合抽取。
- 队列结束页可提示“还可以在 M1 的‘加练’里继续生成”；MVP 不做自由无限刷，避免没有复习价值。

**内容审核**

- 模板由代码实现；每个模板带 `reviewedBy`、`reviewedAt`、`references`。
- v1 只生成**单一原发失衡/单一模板明确的情境**；混合性、复杂代偿先不做，或单独列为高级模板。
- 所有公式、参考范围、选项生成都进单元测试；必须由临床老师审核后启用。
- 不生成治疗建议；只问“判读/分类/下一步检查”中的判读部分；不做患者个体化建议。

**后续扩展**

- 电解质、肾功能、CBC、肝功能、CSF、尿液分析；
- 心电图：需要开放许可的 ECG 数据或用户自建（届时可放入刷图模块，而不是硬编码生成）；
- “自由加练”：从已启用模板随机生成，不更新 FSRS，只记录本地练习；M1 再做。

### 2.5 病例（CaseTok）

**入口**：tab → 病例流（到期 + 新病例）；卡片显示专科、主诉、预计时间、难度、审核徽标。

**病例播放器**（不放在 feed 内部滚动，使用全屏覆盖层）

1. 顶部：进度（第 n 步 / 总步数）、退出、计时（可选）。
2. 当前节点：
   - `info`：病史、查体、化验/影像结果；点“继续”；
   - `decision`：选择下一步检查/处置/诊断；选后显示反馈与结果；
   - `ending`：总结、分数、目标达成、依据、回顾路径。
3. 评分：
   - 每个 `decision` 的选项有分值；避免只按“选对/选错”二值；
   - 关键安全点/不必要检查可扣分；理由写在 `feedback`；
   - 总分 = 各步之和；`maxScore` 由病例定义；
   - 结果页展示“哪些目标达成、哪些步骤错了、参考来源”。
4. 结束后：
   - 写入 `caseSessions` 完成状态；
   - 更新 `reviewItems` 的 FSRS（case 级别）；`reviews.detail` 指向 session；
   - 自评参考：高分默认 Good、低分默认 Again，可手动调整；
   - 自动进入下个病例或结束页。
5. 中途退出：
   - 会话保存在 `caseSessions`（`in_progress`），再次进入可恢复；
   - 未完成不更新 FSRS，不计入每日新卡；
   - 提供“放弃本次病例”。

**内容形态**

- 纯文本 + 选项 + 结果 + 解析；不做自由文本问诊、不做 AI 病人（MVP）。
- 病例为**虚构/合成**，不来自真实患者；必须有免责声明。
- 来源与审核：`author`、`reviewedBy`、`reviewedAt`、`references`、`version`；界面显示“已审核 / 示例 / 未审核”。
- 病例包（CasePack）通过 JSON 文件导入；教师可离线发给学生；无需服务器。
- 每日新病例默认 1；病例复习间隔由 FSRS 排；病例较长，不应在“综合流”中强行插入。

**评分公平性**

- 允许合理的替代路径，不要只有唯一“作者想的那条路”；branch 要真正影响结果。
- 选项 feedback 说明为什么错，而不只是“错”。
- 评分标准/目标在内容里显式定义；病例作者和审核者都应能看懂。
- 不用“时间快慢”做主要评分（除非明确是 OSCE 计时训练，那属于另一模块）。

### 2.6 卡库、统计、设置

**卡库（sheet）**

- 三个子 tab：图片卡 / 判读模板 / 病例。
- 搜索：标题、标签、专科；按状态筛选（新 / 学习中 / 复习中 / 暂停 / 标记）。
- 图片卡：缩略图、标签、到期；可编辑 / 暂停 / 删除 / 创建。
- 判读模板：标题、审核状态、到期、启用开关；不可编辑医学内容（版本随代码/包更新）。
- 病例：标题、专科、版本、审核、到期；可开始/重玩/导入病例包。
- “新加一题/新加一卡”入口。
- 卡库不显示患者信息；没有分享/排行榜。

**统计（sheet）**

- 今日到期 / 已复习 / 各模块数量 / 连续天数；
- 未来 7 天到期预测（简单按 reviewItems.due 统计）；
- 自评记得率、判读首答正确率、病例平均分；
- 按标签/专科的薄弱项（词云或条形图即可）；
- 不展示“总卡片数=掌握”这种误导指标；
- 本地计算，无埋点。

**设置（sheet）**

- 每日新卡上限：刷图 20、判读 8、病例 1（可调）。
- 默认进入的 tab；图片压缩质量/最长边；是否显示间隔预览。
- 数据：导出备份（ZIP）、导入备份、导入病例包、查看存储占用、请求持久化存储、清空数据。
- 内容：示例内容开关、来源/许可说明、审核说明、免责声明。
- AI（未来）：默认关闭；如加，BYOK；明确不发送图片/患者信息。
- 关于：版本、开源许可、GitTok 参考声明、反馈方式（本地记录/邮件）。

### 2.7 首次使用与空状态

- 首次打开：简短说明“医学学习辅助，不是诊断工具；数据只在本机”，然后进入刷图/判读/病例三个入口。
- 自带轻量示例（如果内容包已审核）：3 张示例图卡、8 个 ABG 模板、1 个示例病例，避免首屏空白。
- 空状态：
  - 刷图无卡：引导“从相册选图 / 拍照建卡”；
  - 判读无到期：引导“今天完成，或去卡库查看模板”；
  - 病例无内容：引导“导入病例包”或“查看示例病例”；
  - 队列刷完：显示“今天完成”+ 今日统计；不无限循环。
- 所有模块都支持“跳过”：跳过不改 FSRS、不写 review；只从本次会话移除。

## 3. 信息架构与路由

- Next.js App Router 单页 `app/page.tsx` 挂载 `<MedTokApp />`；主视图用 state 切换，避免路由刷新丢滚动位置（与 GitTok 一致）。
- 主要状态：
  - `activeTab`: `image | drill | case`
  - `sheet`: `library | stats | settings | search | null`
  - `overlay`: `maskEditor | imageViewer | casePlayer | drillBatch? | null`
  - 数据来自 Dexie `useLiveQuery`；会话状态（当前卡片、是否揭示、是否跳过）放内存。
- 不做复杂路由；后续可加 query 参数（`?tab=image`）用于分享/书签，但不存进度。
- 无登录页、无账号设置、无网络状态错误页；只需要“本地数据为空”“内容导入失败”等状态页。
- 浏览器历史：打开 overlay 时压入 history state，返回键关闭 overlay（移动端体验）；不改变数据。

## 4. 数据模型

### 4.1 统一调度：ReviewItem

三个模块共用一套复习调度，避免三套 FSRS 逻辑：

```ts
export type ReviewKind = "image" | "drill" | "case";
export type Rating = 1 | 2 | 3 | 4; // Again / Hard / Good / Easy

export interface FsrsState {
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: 0 | 1 | 2 | 3; // New / Learning / Review / Relearning
  lastReview?: number;
}

export interface ReviewItem {
  id: string;            // `${kind}:${refId}`，例如 "image:uuid"、"drill:abg-high-ag"、"case:cap-001"
  kind: ReviewKind;
  refId: string;         // 指向 images 卡 / drillTemplates / cases 的 id
  due: number;           // epoch ms
  srs: FsrsState;
  suspended?: boolean;
  flagged?: boolean;
  createdAt: number;
  lastShownAt?: number;
}
```

- 新内容导入 / 创建时同时创建 `ReviewItem`；内容删除时级联删除。
- `srs.state === 0` 表示新卡；到期卡按 `due <= now` 判断。
- 图片卡、判读模板、病例的 FSRS 都在这里；各自的内容表不重复存调度字段。
- 每日新卡数从 `reviews.wasNew` 统计，不依赖 `ReviewItem` 当前状态。

### 4.2 刷图：图片与遮罩

```ts
export interface MedImage {
  id: string;
  blob: Blob;                 // 压缩后的图片；本地存储
  mime: string;               // image/webp / image/jpeg / image/png
  width: number;
  height: number;
  originalName?: string;
  source: "user" | "starter";
  license?: string;           // starter 必填，例如 "CC BY 4.0"
  attribution?: string;       // starter 必填，例如 "OpenStax Anatomy and Physiology 2e"
  createdAt: number;
}

export interface MaskRegion {
  id: string;
  shape: "rect" | "ellipse";
  x: number;                  // 0..1（相对图片）
  y: number;
  w: number;
  h: number;
  label: string;              // 揭示后显示的答案
  note?: string;
}

export interface ImageCard {
  id: string;
  imageId: string;
  title: string;
  prompt: string;             // 默认："说出被遮住的结构"
  masks: MaskRegion[];        // 至少 1 个
  tags: string[];
  difficulty: 1 | 2 | 3;
  source: "user" | "starter";
  createdAt: number;
  editedAt?: number;
}
```

- 约束：mask 坐标在 0–1，`w/h > 0.005`；最多 30 个遮罩；标签非空；图片必须是 raster，拒绝 SVG。
- 一张图原则上对应一张卡；MVP 不做“同图多卡”。
- 图片卡的内容是否审核：用户自建卡标记 `自建`；starter 卡在 `MedImage.license/attribution` 里记录来源。
- 删除卡：级联删除 reviewItem/reviews；图片若无其他卡引用则删除。

### 4.3 判读：模板与生成器

```ts
export interface DrillTemplate {
  id: string;                 // 例如 "abg-high-ag"
  title: string;              // "高 AG 代谢性酸中毒"
  category: "abg";
  generatorId: string;        // 例如 "abg-high-ag.v1"
  generatorVersion: number;
  level: 1 | 2 | 3;
  tags: string[];
  references: string[];
  reviewedBy?: string;
  reviewedAt?: string;
  version: number;
  enabled: boolean;
}

export interface DrillInstance {
  id: string;
  templateId: string;
  generatorVersion: number;
  seed: string;               // 可复现的随机种子（存进 review.detail）
  prompt: string;             // 场景/主诉（可选）
  fields: { label: string; value: string }[]; // 检验值
  question: string;
  options: string[];          // 4 个
  answerIndex: number;
  explanation: string;        // 分步解析（Markdown，渲染前 sanitize）
  references: string[];
}
```

- `DrillTemplate` 是**调度单元**；`DrillInstance` 每次按需生成，不持久化（但 `reviews.detail` 里保存当时实例，便于回看）。
- 生成器必须可复现：`seed` → 伪随机数（如 mulberry32）；相同模板+seed 产生相同题目。
- v1 只允许一个明确答案；选项去重；`answerIndex` 0–3；选项数量统一为 4。
- 模板与代码版本绑定：`generatorVersion` 增加时，旧 review.detail 仍可读；新题用新版本。
- 每道题 / 每个公式都有 `references`；审核人写入 `reviewedBy/reviewedAt`。
- 模板启用/停用：设置或卡库中切换；停用后不再进队，但在途 review 不受影响。

### 4.4 病例：定义、会话、调度

```ts
export interface CaseChoice {
  id: string;
  label: string;
  next: string;              // 目标节点 id
  score?: number;            // 可正可负
  objectiveId?: string;      // 对应 objectives 中的 id
  feedback?: string;         // 选完后显示
}

export interface CaseNode {
  id: string;
  type: "info" | "decision" | "ending";
  title?: string;
  body: string;              // Markdown，sanitize
  data?: { label: string; value: string }[]; // 生命体征/化验
  choices?: CaseChoice[];    // 仅 decision
  next?: string;             // info 节点的下一步
  explanation?: string;      // 结果/解析
}

export interface CaseDef {
  id: string;
  title: string;
  specialty: string;
  difficulty: 1 | 2 | 3;
  tags: string[];
  estimatedMinutes: number;
  version: number;
  author: string;
  reviewedBy?: string;
  reviewedAt?: string;
  references: string[];
  disclaimer: string;        // 例如 "虚构教学病例，不用于临床决策"
  objectives: { id: string; title: string }[];
  startNodeId: string;
  nodes: CaseNode[];
  maxScore: number;
  source: "starter" | "pack";
  createdAt: number;
}

export interface CaseSession {
  id: string;
  caseId: string;
  caseVersion: number;
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
  status: "in_progress" | "completed" | "abandoned";
  currentNodeId: string;
  path: { nodeId: string; choiceId?: string }[];
  score: number;
  maxScore: number;
  objectiveScores: Record<string, number>;
}
```

- 病例本身不再重复存 FSRS；由 `ReviewItem`（id = `case:<caseId>`）管理。
- 完成病例才更新 FSRS；in_progress 会话可恢复，不写 review。
- 病例内容更新时用 `version` 标识；旧会话保留 `caseVersion`，重玩时使用最新定义。
- CasePack 导入后应校验：节点 id 唯一、next/choice.next 存在、从起点可达、至少一个 ending、无不可达死循环、`maxScore` 合法。

### 4.5 复习记录

```ts
export type ReviewDetail =
  | { kind: "image"; revealedMaskIds: string[]; totalMasks: number }
  | {
      kind: "drill";
      templateId: string;
      seed: string;
      generatorVersion: number;
      prompt: string;
      fields: { label: string; value: string }[];
      question: string;
      options: string[];
      selectedIndex: number;
      answerIndex: number;
      explanation: string;
    }
  | { kind: "case"; sessionId: string; score: number; maxScore: number };

export interface Review {
  id: string;
  reviewItemId: string;
  kind: ReviewKind;
  refId: string;
  at: number;
  rating: Rating;
  correct: boolean | null;  // image: null；drill: 自动；case: null（看 score）
  wasNew: boolean;          // 评价前 reviewItem.srs.state === 0
  elapsedMs: number;
  detail?: ReviewDetail;
}
```

- 所有模块共享 reviews 表；统计按 `kind`、`at`、`refId` 聚合。
- 判读题的实例快照保存到 detail；文本较长但可控（约 1–3 KB/次），便于回看错题。
- 病例详情只存 sessionId/score；完整路径在 `caseSessions`。
- 图片遮罩的 `revealedMaskIds` 可统计“偷看”行为；MVP 不做惩罚，只记录。

### 4.6 设置

```ts
export interface Settings {
  dailyNew: { image: number; drill: number; case: number }; // 默认 { image: 20, drill: 8, case: 1 }
  defaultTab: ReviewKind;     // 默认 "image"
  imageMaxEdge: number;       // 默认 2048
  imageQuality: number;       // 默认 0.85
  fsrsRetention: number;      // 默认 0.9
  onboardingDone: boolean;
  showIntervals: boolean;     // 评分按钮上显示间隔预览
}
```

- 设置存 `kv` 表（key/value）；备份时随数据一起导出。
- 不保存 API key（MVP 无 AI）；未来 BYOK 的 key 也不写进数据库/备份。

### 4.7 Dexie schema

```ts
class MedTokDB extends Dexie {
  reviewItems!: Table<ReviewItem, string>;
  images!: Table<MedImage, string>;
  imageCards!: Table<ImageCard, string>;
  drillTemplates!: Table<DrillTemplate, string>;
  cases!: Table<CaseDef, string>;
  reviews!: Table<Review, string>;
  caseSessions!: Table<CaseSession, string>;
  kv!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super("medtok");
    this.version(1).stores({
      reviewItems: "id, kind, refId, due, suspended, flagged, createdAt",
      images: "id, createdAt, source",
      imageCards: "id, imageId, createdAt, source",
      drillTemplates: "id, category, generatorId, enabled",
      cases: "id, specialty, createdAt, source",
      reviews: "id, reviewItemId, kind, refId, at",
      caseSessions: "id, caseId, status, startedAt",
      kv: "key",
    });
  }
}
```

- 所有跨表写入放在 `db.transaction("rw", ...)` 中。
- 列表/统计数据用 `useLiveQuery` 或一次性内存缓存；不要让每张卡片都开一个独立查询。
- 数据库版本升级前写迁移脚本；备份文件带 `schemaVersion`。

### 4.8 备份与导入

**备份 ZIP（用户数据）**

```text
medtok-backup-2026-12-25.zip
  manifest.json     // app/version/exportedAt/schemaVersion
  data.json         // reviewItems, imageCards, drillTemplates, cases, reviews, caseSessions, settings
  images/<id>.<ext> // 图片二进制
```

- 不含任何 API key（MVP 没有）；不含 starter 内容时可在导入时重新播种，但为简单可一并导出。
- 导出时提示：备份可能含个人图片/学习记录；妥善保管。
- 导入：Zod 校验；合并或替换（二次确认）；图片按 id 去重；记录损坏条目数量。
- 导入后重建 `reviewItems`（若缺失）并校验引用；缺少图片的卡片标记失效。
- 旧版本备份：按 schemaVersion 做迁移；不支持更老版本时明确提示。

**病例包（内容）**

```ts
export interface CasePack {
  schemaVersion: 1;
  packId: string;
  title: string;
  author: string;
  license?: string;
  reviewedBy?: string;
  cases: CaseDef[];
}
```

- 导入：校验 → 已有 case id 跳过或提示 → 新病例写入 → 创建 reviewItem（new）→ 显示数量与审核状态。
- 病例包不包含用户数据；可被教师离线分发；不需要服务器。
- 未审核（无 `reviewedBy`）的包显示“未审核，谨慎使用”；用户仍可本地学习，但不给“已审核”徽标。
- Starter 病例/图片包同机制；starter 内容可随 app 更新，但已导入的用户副本不改写。

### 4.9 Starter 内容

- 刷图：3–5 张公开许可的示例图（例如 OpenStax Anatomy and Physiology 2e，CC BY 4.0；逐张记录 attribution/license），带已审核遮罩。
- 判读：8 个 ABG 模板（见 §6.2），全部有 `reviewedBy`、`reviewedAt`、`references`。
- 病例：1 个临床老师审核过的虚构示例病例（不要用真实患者；不要用未经许可的病例报告）。
- starter 内容通过 app 版本或独立静态包提供；不联网拉取。
- 用户可以停用/删除 starter 项；删除后可重新导入。

## 5. 学习调度（FSRS）

### 5.1 共享实现

- 用 `ts-fsrs`；新卡 `createEmptyCard(now)`；评分时 `fsrs.repeat(card, now)[rating].card`。
- `FsrsState` 与 ts-fsrs 字段一一对应；日期用 epoch ms，读写时转换。
- 评分按钮显示间隔预览（可关闭）：例如“<10 分钟 / 1 天 / 4 天”。
- 默认目标保留率 0.9；设置里可调（高级；不要一开始暴露太多）。
- 评分映射：
  - `Again`：完全没想起来/答错；
  - `Hard`：想起但很费劲/蒙对；
  - `Good`：正常想起/答对；
  - `Easy`：非常轻松。

### 5.2 队列

按模块构建队列：

```text
到期 = reviewItems(kind) 中 srs.state !== New 且 due <= now 且未 suspend/flag
新卡 = reviewItems(kind) 中 srs.state === New 且未 suspend/flag
队列 = 到期（按 due 升序）+ 新卡（随机，受每日新卡剩余额度限制）
```

- 每日新卡数 = 今天本地零点后 `reviews` 中 `wasNew=true` 且对应 kind 的数量。
- 刷图：默认新卡 20；判读：默认新模板 8；病例：默认新病例 1。
- “跳过”不写 review、不改 FSRS；只从本次会话移除；刷新后可再出现。
- 队列刷完显示结束页；不自动重新生成（判读可后续提供“加练”，但不改变 FSRS）。
- 到期数量显示在 tabs/侧栏；可从卡库直接查看全部。

### 5.3 各模块的评分来源

| 模块 | 正确答案来源 | 评分来源 | correct 字段 |
| --- | --- | --- | --- |
| 刷图 | 用户自己的遮罩标签 | 用户自评 | `null` |
| 判读 | 生成器 `answerIndex` | 自动对错 + 用户可改 | `true/false` |
| 病例 | 病例 rubric | 总分 + 用户自评 | `null`（分数在 detail） |

- 判读：答错默认 Again、答对默认 Good；允许用户因“蒙对”改 Hard。
- 病例：根据 score/maxScore 给建议（例如 ≥80% Good），用户可改；不要一刀切。
- 刷图：完全靠自评；提示用户诚实。

### 5.4 指标

- “自评记得率” = (Good + Easy) / 总复习；分模块显示。
- “判读首答正确率” = 判读 correct / 判读作答数。
- “病例平均分” = 完成病例的 score / maxScore；按专科/标签可看。
- 连续天数：本地日期至少完成一次 review。
- 不展示“总卡片数 = 掌握”；不把“刷了多少”当学习效果。
- 到期预测：按 reviewItems.due 的日期分布，未来 7 天。

## 6. 三个模块的实现细节

### 6.1 MedMask（刷图）

**图片导入与压缩**

- 支持 PNG/JPEG/WebP；拒绝 SVG；最大 10 MB；解码失败给提示。
- 用 `createImageBitmap` + canvas 缩放到最长边 `imageMaxEdge`，用 `canvas.toBlob("image/webp", quality)`；WebP 不支持时退化 JPEG。
- 重新编码会去掉 EXIF（包括 GPS/设备）；不保留原图，避免隐私残留（如需要保留原图可做高级选项，但默认不保留）。
- 存为 `Blob`；显示时 `URL.createObjectURL`，卸载时 `revokeObjectURL`。
- 检查 `navigator.storage.estimate()`；接近配额时提示导出/清理。

**遮罩编辑**

- 支持 `rect` / `ellipse`；矩形拖拽创建，椭圆以相同 bounding box 创建；MVP 不做自由画笔。
- 遮罩坐标归一化到 0–1，响应式显示；选中的遮罩可移动/缩放/删除；撤销栈最多 20 步。
- 标签必填；同一张图可多个遮罩；每个遮罩一个答案；允许标签重复（例如左右两侧同名结构），但提示用户确认。
- 遮罩编辑器的“保存”只写内容，不触碰 FSRS；新建时创建 reviewItem。

**复习交互**

- 遮罩按编号显示；点击遮挡块揭示对应标签，或“显示全部答案”。
- 标签较长时，在下方列表展示；避免遮住图片。
- 用户可随看随揭示；评分在揭示后出现；但未揭示前不显示评分（强制先回忆）。
- 不自动判定；不提供“我记得”动画奖励。
- 图片卡可收藏/暂停；暂停后不进队，但仍可浏览。

**图片查看**

- feed 中按 `contain` 自适应；不裁切关键结构。
- 点图片打开查看器（全屏，支持双指缩放/拖动；查看器内不触发 feed 翻页）。
- 大尺寸文本标签（如神经/血管标注）可放大阅读。
- 查看器关闭后回到原卡片位置。

**来源与审核**

- starter 图卡显示来源/许可/审核人；自建卡显示“自建”。
- 用户自建卡不经过专业审核；UI 明确“标签由你填写，准确性由你负责”。
- 图片内容合规：禁止可识别患者影像；不要上传他人受版权保护的教材图进行再分发；个人学习用途需自行判断。

### 6.2 MedDrill（判读）— ABG v1

**目标**：训练“看到血气，能快速说出原发失衡、代偿是否合适、AG 是否升高及其意义”。

**v1 模板（建议 8–10 个，MVP 至少 8 个；均由临床老师审核）**

1. 高 AG 代谢性酸中毒（代偿适当）
2. 正常 AG 代谢性酸中毒（代偿适当）
3. 代谢性酸中毒（代偿不足/过度 → 需要识别）
4. 代谢性碱中毒
5. 急性呼吸性酸中毒
6. 慢性呼吸性酸中毒
7. 急性呼吸性碱中毒
8. 慢性呼吸性碱中毒
9. 白蛋白校正 AG（可并入 AG 模板，可选）
10. A-a 梯度 / 氧合（可选，v1 可不做）

**每个模板包含**

- 参数化生成：随机但一致的血气值；
- 题干预设：给出 pH、PaCO₂、HCO₃⁻、PaO₂、FiO₂、Na⁺、Cl⁻、白蛋白（按模板）；
- 问题：原发失衡 / 代偿是否适当 / AG 分类；
- 4 个选项；唯一正确答案；
- 分步解析：pH → 原发 → 代偿 → AG/校正 → 解释；
- 参考来源；审核人/日期；版本。

**生成器约束（必须写测试）**

- 选项 4 个、去重、`answerIndex` 0–3；
- 数值在生理/考试合理范围；pH 7.05–7.55；PaCO₂ 15–70；HCO₃⁻ 5–40；PaO₂ 40–500；Na/Cl/白蛋白合理；
- 模板对应单一原发失衡；代偿是否适当由公式计算并留有“临界区”保护；
- 不生成“可能多个答案”的题；不生成混合性（除非后续专门模板并审核）；
- 参考范围/公式写入 `lib/drills/abg/formulas.ts`，带版本号与审核记录；
- 每个 seed 可复现；给定 seed 的生成结果应稳定（用于复现和测试）；
- 生成失败（超出范围/无法构造一致值）时重试或换 seed；不要展示无效题。

**界面**

- 检验值用紧凑表格；手机一屏可见。
- 选择后锁定；展示正确答案 + 解析；可展开“逐步推导”。
- 解析中用文字解释，不直接给患者治疗建议；仅判读。
- 评分按钮：按答对/答错预选；用户可改。
- 记录：`reviews.detail` 保存本题快照；卡库“错题”可查看（M1；MVP 可只存记录）。

**内容参考**

- 公式与参考范围必须由临床老师审核并注明来源；版本化。
- 教育用途；不能用于患者诊疗。
- 不生成儿童/高原/妊娠等特殊生理场景（除非有专门审核模板）。

### 6.3 CaseTok（病例）

**病例结构**

- `info` 节点承载病史、查体、检验/影像文字结果；自动“继续”或手动；
- `decision` 节点承载“下一步做什么”的选择；选项跳转到结果节点/下一决策；
- `ending` 结束并汇总；
- 可选 `explanation`/`feedback` 让每一步都可学习；
- 目标是可玩、可复现、可评分，不做“唯一正确作者路径”。

**评分**

- 每个 choice 有 `score`（可正可负）；可按 `objectiveId` 归因；
- `maxScore` 由病例定义；结果页显示百分比、目标明细、错步回顾；
- 允许“部分正确”；可选选项之间避免明显道德/文化争议；
- 不按时间计分；不做排行榜；
- 结果建议评分（Good/Again）仅供 FSRS；用户可调整。

**病例会话**

- 开始：创建 `CaseSession`（in_progress），保存 currentNodeId；
- 每步：更新 path/currentNodeId/score/objectiveScores；防刷新丢失；
- 完成：状态 completed，写 review；更新 reviewItem；
- 退出：保留 in_progress，可恢复；也可标记 abandoned；
- 同一病例重玩：新 session；旧 session 保留；
- 如果病例版本更新：新 session 使用新版本；旧 session 保留旧 caseVersion。

**病例包**

- 病例以 JSON 存储；MVP 无应用内病例编辑器（教师可在外部编辑 JSON；后续加编辑器）。
- 导入校验：字段、节点、跳转、可达性、无循环、至少一个 ending、maxScore；校验失败指出路径或字段。
- 病例包可附 `reviewedBy`；无审核则标“未审核”。
- 病例包不包含患者数据；病例须为虚构/合成。

**病例模块的 feed**

- 卡片封面：标题、专科、主诉、预计时间、难度、审核徽标；
- 点击“开始病例”进入全屏播放器；
- 完成后关闭回 feed，下一张；
- 到期病例 + 新病例（每日上限 1）；无病例时引导导入/看示例。

### 6.4 跨模块联动（MVP 可选）

- 统一标签：例如 `acid-base`、`cardiology`、`anatomy`；统计可按 tag。
- 病例里的目标可指向标签；判读模板也有 tag；统计可显示“酸碱失衡”薄弱。
- “病例中遇到 ABG”可提供跳转判读模板的按钮（M1）；MVP 不做复杂目标图谱。
- 统一 `reviewItems` 已让“到期/统计”跨模块工作。

## 7. 内容、医疗安全与合规

### 7.1 内容来源

- **自建图片**：用户相册/拍照；用户对版权和隐私负责；App 不自动上传。
- **Starter 图片**：只使用明确开放许可的图（例如 OpenStax Anatomy and Physiology 2e，CC BY 4.0）；每张记录 source/license/attribution；不要用教材截图。
- **判读模板**：代码生成 + 标准公式；写 references；临床审核。
- **病例**：原创虚构或明确许可的病例；作者/审核人/版本/references；不要用可识别患者。
- **禁止**：爬取版权题库、打包 Anki 医学卡组、复制教科书/指南原文大段内容、使用真实患者资料或未授权影像。

### 7.2 审核与版本

- 每个判读模板和病例显示 `reviewedBy`、`reviewedAt`；未审核内容用“未审核/示例”标签。
- 内容 `version` 增加时旧记录仍可读；显示版本号。
- 审核是内容上线前的硬门槛：**ABG 公式和病例评分必须由临床老师/规培医生签字**。
- 发现错误：卡片/病例可本地 `flag`；版本更新后修正；MVP 没有远端反馈，导出/邮件反馈即可。
- 参考范围因实验室/地区而异；在内容说明中注明默认范围和“以你所在机构为准”，但不提供患者诊疗建议。
- 不做“AI 诊断/治疗建议”；不生成“带药名+剂量”的个体化处方；不接入医院系统。

### 7.3 隐私

- 无账号、无遥测、无分析 SDK；MVP 不请求任何外部 API。
- 图片/病例/复习记录只在本机；提醒用户设备丢失/共享设备的风险。
- 导入图片：不得包含可识别患者信息；脱敏后再用；提示并记录“用户确认”。
- 备份 ZIP 含图片/记录；导出前警告；不要发到公共群。
- 外链只作为参考资料文本；不自动加载远程图片/字体；不使用 CDN。
- 数据不加密（MVP）；如需敏感内容，可后续提供本地口令加密；不要承诺“加密安全”。

### 7.4 医疗安全边界

- 页面底部/关于页明确：**仅供医学教育，不用于诊断、治疗或患者个体化决策；不能替代临床带教与指南**。
- 不提供症状自查、分诊、用药建议、处方、就医建议。
- 病例选项避免“唯一正确医生行为”的绝对化；给反馈与依据；保持“教学病例”性质。
- 若未来加入“AI 患者/语音问诊”，必须先做临床审核、隐私评估与安全边界；MVP 不做。
- 面向中国发布时，注意医疗广告/互联网医疗/医疗器械相关边界；本产品保持教育工具定位。

## 8. AI 策略

- **MVP 运行时不调用任何模型**：无 key、无网络、无 CORS、无供应商依赖。
- 制作期可用 AI 帮助：
  - 起草病例分支/选项/解释；
  - 生成 ABG 题目的文本排版；
  - 给图片遮挡卡起标题/标签草稿。
- 但：**医学内容必须由临床老师审核后才可发布**；AI 生成内容要标注；不得把 AI 输出当权威来源。
- 后续可选（非 MVP）：BYOK 的“解释这题/为什么错”；默认关闭；发送的只是当前题面（不发送图片/患者数据）；需告知用户；不用于诊断；有 CORS 限制。
- 不打包 prompt / key；不写入备份；不记录日志。
- AI 生成的图片（解剖示意图）风险高；MVP 不使用；如需，必须审核并标注。

## 9. 技术架构

### 9.1 技术栈

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 框架 | Next.js 16，`output: "export"` | 与 GitTok 一致；无 API 路由 |
| UI | React 19 + TypeScript | 复用 GitTok 的组件模式 |
| 本地库 | Dexie（IndexedDB） | 事务、查询、Blob |
| 调度 | ts-fsrs | 统一复习 |
| 校验 | Zod | 备份/病例包/设置 |
| 图片 | Canvas + `createImageBitmap` + WebP | 压缩、去 EXIF、遮罩 |
| 病例/解析 | Markdown 渲染 + sanitize | 不用 raw HTML |
| 备份 | JSZip | 导出/导入 ZIP |
| 测试 | Vitest + Playwright | 单元 + E2E，无网络 |
| 部署 | GitHub Pages / Cloudflare Pages / Vercel（静态） | 无后端 |
| Android | Capacitor（可选） | 文件/相机原生适配；MVP 可只用 H5 |

建议依赖：

```bash
npm i dexie dexie-react-hooks ts-fsrs zod jszip react-markdown remark-gfm rehype-sanitize
npm i -D vitest @playwright/test
# 可选 Android：@capacitor/core @capacitor/android
```

### 9.2 目录结构（建议）

```text
medtok/
  app/
    layout.tsx
    page.tsx
    globals.css              # 从 GitTok 的 stage/shell/feed/sheet 样式改造
  components/
    MedTokApp.tsx            # 平台壳、tabs、overlay 状态
    FeedTabs.tsx
    ImageCard.tsx            # 遮罩卡（含 reveal 状态）
    DrillCard.tsx            # 判读题
    CaseCard.tsx             # 病例封面
    CasePlayer.tsx           # 病例播放器
    MaskEditor.tsx           # 遮罩编辑
    ImageViewer.tsx
    LibrarySheet.tsx
    StatsSheet.tsx
    SettingsSheet.tsx
    StateScreens.tsx
    icons.tsx
  lib/
    db.ts
    schema.ts                # 类型 + Zod
    fsrs.ts
    queue.ts
    backup.ts
    image.ts                 # 导入、压缩、EXIF 去除、mask 工具
    drills/
      index.ts               # 模板注册
      generators.ts
      abg.ts                 # ABG 生成器与公式
      generators.test.ts
    cases/
      engine.ts              # 病例状态机/校验
      pack.ts                # 病例包导入
    starter/
      seed.ts                # 示例内容
    constants.ts
  public/
    data/
      starter/               # 示例图片、starter manifest
  tests/
    unit/
    e2e/
  package.json
  next.config.ts
```

### 9.3 复用 GitTok 的工程与样式

- `app/globals.css`：复制 `.stage`、`.phone-shell`、`.app-topbar`、`.feed-tabs`、`.feed-area`、`.feed-scroll`、`.sheet`、`.state-screen` 等；移除 GitHub 专用模块（README、comments、login、repo card 相关）；替换品牌字/装饰词为 `MEDTOK`。
- `components/GitTokApp.tsx`：参考其 stage 布局、tab 状态、sheet 开关与 `useStoredState` 之外的本地状态管理；把 feed 数据从 GitHub 换成 Dexie 队列。
- `components/RepoCard.tsx`：只参考卡片壳、元信息布局、CTA；不复制 Star/Fork/评论/翻译逻辑。
- `components/icons.tsx`：可复用图标，新增图片/听诊器/病例/统计等图标。
- `lib/backup.ts`：参考备份/导入的校验思路，但 MedTok 用 ZIP 以保存图片。
- `next.config.ts`：沿用静态导出、`basePath`、`trailingSlash`、`images.unoptimized`。
- **不要复用**：`lib/github-client.ts`、`lib/readme.ts`、`lib/translate.ts`、`lib/comments.ts`、`lib/secure-token.ts`、`components/LoginSheet.tsx`、`components/CommentsSheet.tsx`、`components/SearchSheet.tsx`（GitHub 搜索）。
- GitTok 为 MIT 许可；复制样式/代码时保留版权与许可声明。

### 9.4 无服务器与离线

- 没有 API 路由；`next build` 输出 `out/`；没有数据库服务器。
- 内容：starter 随包/静态文件；判读模板在代码里；病例/图片可导入。
- 运行时无网络请求；不调用 GitHub/PubMed/任何第三方。
- PWA（可选）：service worker 缓存 app shell 与 starter；IndexedDB 本地数据；无服务器推送。
- Android（可选）：Capacitor；图片选择/相机可用 `input` 或 Capacitor Camera；文件导入/导出用 Filesystem/Share 插件；不需要 Token 插件。
- 若部署在子路径：沿用 GitTok 的 `NEXT_PUBLIC_BASE_PATH` 方式。
- 关闭浏览器/更新 app 不丢 IndexedDB；但浏览器清理会丢；设置里提醒导出。

### 9.5 敏感内容与输入安全

- 病例包/备份是外部输入：Zod 校验；限制文件大小/节点数/字符串长度；禁止 HTML/脚本；Markdown 渲染用 sanitize。
- 图片不接受 SVG；canvas 重新编码；不执行图片元数据。
- 不使用 `dangerouslySetInnerHTML`（除非经过严格 sanitize 的渲染管线）。
- 导入失败不破坏现有数据；事务写入。
- 不把病例包里的文本当代码执行；不加载远程 URL。
- 全站无外部字体/图片/CDN；CSP 可选。
- 隐私：无日志/遥测；错误只在本地显示。

### 9.6 性能与存储

- 图片压缩到 2048 px/WebP；DB 上限取决于浏览器（通常数百 MB 到 GB）；设置里显示 estimate。
- 缩略图：卡库列表使用较小尺寸（可在入库时生成 256px 缩略图，或按需渲染）；MVP 可先用原图 CSS 缩放。
- Feed 只渲染当前/相邻卡片；`scroll-snap`；避免一次加载全部图片。
- 病例节点为纯文本；解析大病例包不阻塞主线程（太大时用 `startTransition` 或 Web Worker，M1）。
- 索引：reviewItems(kind/due)、reviews(at/kind)、cases(id)；队列查询在几千条内应很快。
- 备份时先读数据再生成 ZIP；大备份提示等待/分块。

## 10. 非功能需求

- **移动优先**：`100dvh`、safe-area、触控目标 ≥ 44px；顶部 tabs 不换行；视频/图片不溢出。
- **可访问性**：按钮语义、`aria-selected`、键盘（↑↓ 切卡、1–4 选项、空格揭示）；颜色对比；`prefers-reduced-motion`；图片 alt/题面可读。
- **离线**：MVP 运行时完全离线可用（starter 内容 + 本地数据）；导入病例包是唯一外部输入。
- **数据完整性**：事务；导入校验；损坏备份不影响现有数据；schema version。
- **隐私**：无账号、无网络、无遥测；明确提示患者数据/版权。
- **性能**：首屏只加载当前模块；图片懒加载；Feed 滚动顺滑；无大依赖阻塞。
- **可维护性**：判读生成器、公式、病例 schema 版本化；内容审核字段。
- **国际化**：中文优先；文案集中；未来可加英文；医学缩写保留原文。
- **可测试性**：不依赖真实网络；用 fixture 病例/图片/seed；Playwright 可 mock? no network; fake-indexeddb for unit tests optional.

## 11. 开发计划与验收

### 11.1 阶段（1 名开发者 + AI 辅助，粗估）

| 阶段 | 内容 | 估时 |
| --- | --- | --- |
| P0 | 从 GitTok 复刻/改造壳；Dexie schema；统一 reviewItems/队列/FSRS；三 tab + 空态 + 卡库/统计/设置；备份 | 1.5–2 天 |
| P1 | MedMask：图片导入/压缩/EXIF；遮罩编辑器；图片卡 feed/review；starter 图片 | 2–3 天 |
| P2 | MedDrill：ABG 模板注册、8 个生成器、公式/测试、UI；临床审核 | 2–3 天 |
| P3 | CaseTok：病例 schema/engine/评分/会话恢复；1 个审核病例；病例包导入 | 2–3 天 |
| P4 | E2E、a11y、PWA、视觉打磨、部署；Android 可选 | 1–2 天 |

> 内容审核和病例编写的时间另算；**没有临床审核，P2/P3 不应发布**。

### 11.2 建议顺序

1. **先把共享壳、DB、队列和 FSRS 跑通**，用占位卡证明三模块可插拔。
2. 先做 **MedMask**（无医学内容风险、用户自建内容、最能体现差异化）。
3. 再做 **MedDrill ABG**（算法生成，但必须审核）。
4. 最后做 **CaseTok**（内容成本最高；等有审核病例再做）。
5. 都通了之后再做 PWA/Android、打磨视觉。

### 11.3 验收清单

- [ ] 首屏是 GitTok 风格的 stage + 手机壳 + 三个 tabs；移动端全屏可用。
- [ ] 顶栏有卡库/统计/设置；无登录、无 GitHub、无搜索外部数据。
- [ ] 从相册/相机导入图片 → 画遮罩 → 保存 → 出现在刷图流 → 复习 → 自评 → 刷新后仍在。
- [ ] 遮罩坐标、标签、shape 正确；图片压缩/去 EXIF；拒绝 SVG。
- [ ] ABG 模板生成 4 个唯一选项；答案/解析正确；刷新后 FSRS 进度保留。
- [ ] 病例能逐步播放、选择、评分、完成；中断后可恢复；完成后进 FSRS。
- [ ] 三个模块的队列、每日新卡上限、跳过、暂停、删除正确。
- [ ] 卡库/统计/设置可用；到期/已复习/准确率数字正确。
- [ ] 导出 ZIP 再导入，图片/卡片/病例/复习记录/设置能恢复。
- [ ] 病例包/备份校验失败不破坏现有数据。
- [ ] 运行时无任何外部网络请求；无 API key；无患者数据。
- [ ] 医学内容显示审核徽标/免责声明；未审核内容有提示。
- [ ] 键盘/移动端/对比度/减少动画通过基础检查。
- [ ] 单元测试（FSRS/队列/ABG 生成器/病例引擎/备份）和 E2E 通过。
- [ ] 静态构建可部署到 GitHub Pages（子路径）或 Cloudflare Pages。
- [ ] Android（若做）可安装、可导入图片、本地数据正常。

## 12. 测试计划

### 12.1 单元测试（Vitest）

- FSRS：新卡、四种评分、序列化/反序列化、due 更新。
- 队列：到期优先、新卡上限、跳过、暂停/标记、kind 隔离。
- ReviewItem：创建/级联删除、幂等 seed。
- 图片：mask 归一化/边界、shape 渲染、压缩尺寸/EXIF（用 Canvas mock 或浏览器测试）。
- ABG 生成器：
  - 范围与一致性；单原发模板；代偿公式；AG/白蛋白校正；
  - 选项唯一、answerIndex、seed 复现；
  - 不允许生成超出范围/无法判定的题（property-based test）。
- 病例引擎：节点跳转、可达性、ending、评分、目标归因、无死循环、session 恢复。
- 备份：ZIP 结构、Zod 校验、损坏文件、旧 schema、导入合并。
- 设置：默认值、边界（每日新卡 0–50、图片尺寸等）。

### 12.2 E2E（Playwright）

- 首次打开 → 三个 tabs；starter 内容可见。
- 建图卡：上传 fixture 图片 → 画两个遮罩 → 保存 → 复习 → 显示标签 → 评分 → 下一张。
- 判读：开始 ABG → 选答案 → 看解析 → 评分 → 下一题；答错后的记录。
- 病例：开始 → 走两条不同分支 → 评分不同；退出 → 恢复；完成 → 回 feed。
- 数据持久化：刷新后卡片/记录/进度仍在。
- 备份导出/导入到空库；损坏文件不崩。
- 卡库搜索/筛选/暂停/删除；统计数字。
- 断网（离线）仍可复习；无外部请求断言。
- 移动视口；键盘操作；屏幕阅读器基础语义（如可自动化）。

### 12.3 医学内容审核

- ABG 每个模板：临床老师逐项核对公式、参考范围、选项、解析；签署审核记录。
- 病例：临床老师核对诊断/检查/处置选项、评分、归因、免责声明；确认是虚构病例。
- 图片 starter：核对许可、attribution、图像标签；不要使用可识别患者。
- 每次内容版本更新重新审核；测试不替代审核。

## 13. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 医学内容错误 | 学错、误导 | 内容审核硬门槛；引用来源；版本化；报告入口；宁可少做 |
| ABG 生成器出现歧义/超出范围 | 判读不确定 | 模板受限；属性测试；临床审核；不生成混合/特殊人群（v1） |
| 病例评分过于主观 | 用户不服 | 明确 rubric；合理替代路径；反馈解释；审核；不做唯一答案 |
| 患者隐私泄露 | 严重 | 严禁可识别影像；本地存储；导入警告；去 EXIF；不接入网络/AI |
| 版权/许可 | 下架/纠纷 | 用户自建；开放许可 starter；不打包题库/教材/Anki；保留 attribution |
| 无服务器 = 无同步/无找回 | 数据丢失 | 导出 ZIP 备份；persist()；设备迁移说明；不承诺云同步 |
| 三个模块范围过大 | 做不完 | P0 壳 + P1 图 + P2 判读 + P3 病例；可先发 P1/P2 |
| 浏览器 IndexedDB 配额 | 图片存不下 | 压缩；显示 estimate；导出/清理；只存必要图片 |
| AI 幻觉 | 学错 | MVP 无运行时 AI；制作期 AI 内容必须审核、标注 |
| GitTok 视觉/工程复用混乱 | 带来不需要的 GitHub 逻辑 | 只复用壳/样式/部署；业务代码新建；清理依赖 |
| 用户已有 Anki | 不愿迁移 | 后续提供导入/导出或 .apkg（不在 MVP）；先做差异化图像遮挡 |
| 没有临床合作伙伴 | 内容难上线 | 先做 MedMask（用户自建）；判读/病例找老师审核后再发布 |
| 监管边界 | 被认定为医疗建议 | 教育工具定位；不做诊断/治疗/处方；法律咨询后再扩展 |
| 名称重名 | 发布受阻 | 暂定名；查重/商标检索 |
| “刷”导致只求快 | 学习效果差 | 先回忆再揭示；FSRS；不无限刷；统计记得率而非数量 |

## 14. 待确认

1. 目标用户是否以**中国临床本科医学生**为主？重点考试是考研西综、执业医师、OSCE 还是海外考试？
2. 是否有临床老师/规培医生可以做内容审核？ABG 模板和病例没有审核就不能上线。
3. Starter 图片是否采用 OpenStax 等 CC BY 图？需要逐张确认许可与 attribution。
4. ABG v1 具体做哪 8 个模板？是否包含混合性/白蛋白校正/A-a 梯度？
5. 病例 MVP 做几个？1 个示例够不够？病例包是否由老师编写？
6. 是否需要“判读自由加练”（不更新 FSRS）？是否放到 M1？
7. 是否需要 Android APK？Web PWA 是否优先？
8. 未来是否允许 BYOK AI 解释？默认必须关闭；需要先定隐私和安全方案。
9. 是否需要与 Anki 互操作？如果要，先做导入还是导出？
10. App 名定“MedTok”吗？发布前查重。

## 附录 A：ABG 题目示例（示意；需临床审核）

```json
{
  "templateId": "abg-high-ag",
  "seed": "demo-2026-12-25",
  "fields": [
    { "label": "pH", "value": "7.25" },
    { "label": "PaCO₂", "value": "28 mmHg" },
    { "label": "HCO₃⁻", "value": "12 mmol/L" },
    { "label": "PaO₂", "value": "90 mmHg" },
    { "label": "Na⁺", "value": "140 mmol/L" },
    { "label": "Cl⁻", "value": "100 mmol/L" },
    { "label": "白蛋白", "value": "4.0 g/dL" }
  ],
  "question": "最可能的原发酸碱失衡是？",
  "options": [
    "高 AG 代谢性酸中毒",
    "正常 AG 代谢性酸中毒",
    "代谢性碱中毒",
    "呼吸性酸中毒"
  ],
  "answerIndex": 0,
  "explanation": "pH 7.25、HCO₃⁻ 12 提示代谢性酸中毒；AG = 140 − (100 + 12) = 28，为高 AG。PaCO₂ 28 mmHg 与 Winter 公式预计的 1.5×12+8=26 mmHg（±2）相符，提示呼吸代偿适当。",
  "references": ["教材/指南条目，需审核后填写"]
}
```

> 这个示例仅用于说明生成器的字段和解析格式；数值、公式和解释必须由临床老师审核后才能进入 starter 题库。

## 附录 B：病例定义片段（结构示意）

```json
{
  "id": "cap-001",
  "title": "示例病例：胸痛（占位，需审核）",
  "specialty": "心血管内科",
  "difficulty": 2,
  "tags": ["chest-pain", "emergency"],
  "estimatedMinutes": 8,
  "version": 1,
  "author": "待填写",
  "reviewedBy": "待填写",
  "reviewedAt": "待填写",
  "references": ["待填写"],
  "disclaimer": "虚构教学病例，不用于临床决策。",
  "objectives": [
    { "id": "hx", "title": "识别危险信号" },
    { "id": "ecg", "title": "选择下一步检查" }
  ],
  "startNodeId": "start",
  "maxScore": 10,
  "nodes": [
    {
      "id": "start",
      "type": "info",
      "body": "（病例主诉、生命体征与重要病史占位。）",
      "next": "q1"
    },
    {
      "id": "q1",
      "type": "decision",
      "body": "下一步最合适的是？",
      "choices": [
        { "id": "a", "label": "选项 A（占位）", "next": "rA", "score": 5, "objectiveId": "ecg", "feedback": "（反馈）" },
        { "id": "b", "label": "选项 B（占位）", "next": "rB", "score": 0, "objectiveId": "ecg", "feedback": "（反馈）" }
      ]
    },
    {
      "id": "rA",
      "type": "info",
      "body": "（结果占位）",
      "explanation": "（解析占位）",
      "next": "end"
    },
    {
      "id": "rB",
      "type": "info",
      "body": "（结果占位）",
      "next": "end"
    },
    {
      "id": "end",
      "type": "ending",
      "body": "（病例总结、评分说明、参考来源占位）"
    }
  ],
  "source": "starter",
  "createdAt": 0
}
```

> 病例内容需由临床老师审核；这个片段只展示字段和结构，**不是可用的医学病例**。

## 附录 C：图片遮挡卡示例

```json
{
  "imageId": "starter-anatomy-001",
  "title": "（示例）上肢主要神经",
  "prompt": "说出被遮住的结构",
  "masks": [
    { "id": "m1", "shape": "rect", "x": 0.32, "y": 0.41, "w": 0.12, "h": 0.08, "label": "肌皮神经" },
    { "id": "m2", "shape": "ellipse", "x": 0.58, "y": 0.55, "w": 0.1, "h": 0.06, "label": "桡神经" }
  ],
  "tags": ["anatomy", "upper-limb"],
  "difficulty": 2,
  "source": "starter"
}
```

> 示例标签仅为占位；starter 图片必须来自明确许可来源并人工核对。

## 附录 D：GitTok 复用对照表

| GitTok 资产 | MedTok 用法 |
| --- | --- |
| `app/globals.css` 的 `--bg/--ink/--coral/--amber`、`.stage`、`.phone-shell`、`.app-topbar`、`.feed-tabs`、`.feed-area`、`.feed-scroll`、`.sheet` | 复用视觉/布局；改品牌与模块色；新增遮罩/病例样式 |
| `components/GitTokApp.tsx` | 参考 stage 布局、tab/sheet 状态；替换数据源为 Dexie 队列 |
| `components/RepoCard.tsx` | 参考卡片壳与元信息排版；不复制 GitHub actions |
| `components/icons.tsx` | 复用图标；新增医学/遮罩/听诊器/病例图标 |
| `components/LibrarySheet.tsx` | 改造成卡库；加三个子 tab、筛选、导入病例包 |
| `components/LoginSheet.tsx` | 改为设置/备份（无登录、无 token） |
| `lib/backup.ts` | 参考校验/导入导出；MedTok 改为 ZIP |
| `next.config.ts` | 静态导出、basePath、trailingSlash、images.unoptimized |
| `.github/workflows/ci.yml` | 复用 CI 结构（typecheck/test/build/E2E） |
| `lib/github-client.ts`、`readme.ts`、`translate.ts`、`comments.ts`、`secure-token.ts` | **不用于 MedTok** |
| `components/CommentsSheet.tsx`、`SearchSheet.tsx`、`LoginSheet.tsx` 的 GitHub 逻辑 | **不用于 MedTok** |

## 附录 E：ABG 参考公式（工程草稿，必须临床审核）

> 以下只用于生成器的实现讨论；参考范围因实验室而异，正式启用前必须由临床老师审核并在 `references` 中标注来源。

| 规则 | 公式 |
| --- | --- |
| Winter 公式（代谢性酸中毒） | 预计 PaCO₂ = 1.5 × HCO₃⁻ + 8 ± 2 mmHg |
| 代谢性碱中毒代偿 | 预计 PaCO₂ = 0.7 × (HCO₃⁻ − 24) + 40 ± 5 mmHg |
| 急性呼吸性酸中毒 | 每 PaCO₂ ↑ 10 mmHg，HCO₃⁻ ↑ 约 1 mmol/L |
| 慢性呼吸性酸中毒 | 每 PaCO₂ ↑ 10 mmHg，HCO₃⁻ ↑ 约 3.5 mmol/L |
| 急性呼吸性碱中毒 | 每 PaCO₂ ↓ 10 mmHg，HCO₃⁻ ↓ 约 2 mmol/L |
| 慢性呼吸性碱中毒 | 每 PaCO₂ ↓ 10 mmHg，HCO₃⁻ ↓ 约 4–5 mmol/L |
| 阴离子间隙 | AG = Na⁺ − (Cl⁻ + HCO₃⁻) |
| 白蛋白校正 AG | 校正 AG = AG + 2.5 × (4.0 − 白蛋白 g/dL) |
| Delta ratio | (校正 AG − 12) / (24 − HCO₃⁻) |

**实现要求**：
- 所有公式集中在一个带 `version` 的模块；每个模板声明使用哪些规则；
- 生成器必须避免临界/歧义值；无法构造一致值时换 seed 或不出题；
- 单元测试覆盖每个模板的典型/边界值；临床审核后再启用；
- UI 必须显示“仅供学习，不用于患者诊疗”。
