# MedTok

[在线使用](https://actrox.github.io/MedTok/) · [下载 Android APK](https://github.com/actrox/MedTok/releases/latest) · [设计与开发说明](./MedTok-开发文档.md)

## 0.1.1 更新

病例包中的审核人作为作者声明保留。导入提示、病例封面、列表和播放器统一标明未核验，包括旧版已导入的数据。仅供医学学习。

[下载 MedTok-0.1.1.apk](https://github.com/actrox/MedTok/releases/download/v0.1.1/MedTok-0.1.1.apk) · [历史版本](https://github.com/actrox/MedTok/releases)

本次 APK 使用上一版的原生容器、当前网页构建产物和原发布证书。安装前可在 Release 核对 SHA-256。仓库不包含签名材料。自行构建时可用环境变量 `TOK_SIGNING_PROPERTIES` 指向源码目录之外的签名配置，密钥库路径相对于配置文件。



> 把医学学习刷成条件反射：**刷图、判读、病例**，一屏一个。  
> Next.js 静态导出 + PWA + 可选 Capacitor Android；无后端、无登录、无遥测；所有图片、卡片、病例与复习记录都留在本机。

![MedTok 桌面端](shots/feature-home.png)

MedTok 是 [`./MedTok-开发文档.md`](./MedTok-开发文档.md) 的 v0.1 MVP 实现，与同工作区的 GitTok / CodeTok / FlashTok 并存，独立构建、独立数据库（IndexedDB `medtok`）。  
**仅供医学教育，不是医疗器械，不用于诊断、治疗或患者个体化决策。**

## 当前状态

- 版本 `0.1.1`（Android versionCode 2）
- 单元测试：**98** 个通过（Vitest）
- E2E：**10** 个通过（Playwright，桌面 + 移动；无外部网络请求断言）
- 静态构建：`npm run build` 输出 `out/`，并生成带预缓存的 `out/sw.js`
- Android：`MedTok-0.1.1.apk` 已打包，使用与 GitTok 相同的发布签名（keystore 别名 `liar`）
  - 签名证书：`CN=liar`，SHA-256 `BD:D1:4D:60:FB:5B:6C:E6:20:FC:F1:0C:9C:09:BE:2D:FF:E6:2E:4F:97:CA:39:41:33:1B:0A:47:75:34:A2:1E`
  - 包名 `com.medtok.app`，minSdk 26，targetSdk 37

## 功能

### 刷图 · MedMask
- 从相册或相机导入 PNG / JPEG / WebP；拒绝 SVG；单文件 ≤ 10 MB。
- 使用 `createImageBitmap` + Canvas 缩放到最长边（默认 2048 px）、WebP/JPEG 重编码，默认不保留原图并去除 EXIF/GPS；支持 `image` 回退。
- 全屏遮罩编辑器：矩形 / 椭圆、拖拽创建、移动、右下角缩放手柄、删除、撤销栈、标签与备注、标题/提示语/标签/难度；最多 30 个遮罩。
- 复习流：先回忆，点击单个遮罩或“显示全部答案”；揭示后才出现 Again / Hard / Good / Easy 自评，不自动判分。
- 大图查看器：滚轮 / 双指 / 双击缩放、拖动平移。
- 自定义图片卡支持编辑、暂停、标记、删除；删除时清理遮罩、复习项和记录，图片无引用时一并删除。
- 导入前强制显示患者隐私提示；图片只写入本机 IndexedDB。

### 判读 · MedDrill
- v1 实现 8 个 ABG 模板：高 AG / 正常 AG 代谢性酸中毒、代偿不足/过度、代谢性碱中毒、急性与慢性呼吸性酸/碱中毒。
- 每个模板由 `seed` 可复现地生成血气值（mulberry32），四个唯一选项，答案位置随机；生成器检查 pH/PaCO₂/HCO₃⁻ 范围、Winter 公式、AG、白蛋白校正 AG、急慢性代偿幅度，拒绝临界/歧义题。
- 选择后锁定、显示对错与正确选项，逐步解析按 Markdown 安全渲染，附参考来源与模板/生成器版本。
- 评分默认按对错预选（可改），写入统一 FSRS；每日新模板默认 8。
- **ABG 公式、参考范围和题目仍需临床老师审核，界面标记为“示例 · 待临床审核”。**
- 只做判读，不生成治疗建议或患者个体化建议。

### 病例 · CaseTok
- 一个虚构 CAP 示例病例：初始影像 → 严重程度评估 → 住院处置；3 个决策节点、3 个学习目标、满分 15 分。
- `info` / `decision` / `ending` 节点、选项分值、目标归因、反馈、路径回顾、评分与自评；病例结束时才写入 FSRS。
- 全屏病例播放器支持逐步保存、退出后刷新恢复、放弃会话；同一病例的多个 `in_progress` 会话会被安全处理。
- 病例包（JSON）导入：结构 + 图结构校验（重复 id、缺失跳转、循环、不可达、缺 ending、`maxScore` 小于可达最高分等）；任何坏病例都不写入。
- 包级审核人只作为文件声明继承，所有导入病例均未核验。
- 病例内容为虚构教学材料，不来自真实患者；不提供具体药物与剂量。

### 统一调度与数据
- 三个模块共用 `reviewItems`、`reviews` 与 FSRS；新卡每日上限默认 刷图 20 / 判读 8 / 病例 1。
- 队列规则：到期优先（due 升序），新卡受每日剩余额度限制；支持跳过（只影响本次会话）、暂停、标记问题和删除。
- `Reviews` 保存判读题目快照、图片揭示遮罩、病例 session 关联等复习详情。
- 卡库支持三个子标签、标题/标签/专科搜索、状态筛选；判读模板不可编辑医学内容，可启停或从缺省复习项恢复。
- 统计：今日待学/已复习、各模块到期与新卡、连续天数、记得率、判读正确率、病例平均分、未来 7 天到期预测、易错标签与专科表现。不显示“总卡片数 = 掌握”。
- 设置：每日上限、默认入口、间隔预览、FSRS 目标保留率、图片压缩边长/质量、存储估算、持久化请求、示例内容恢复、清空数据。
- 备份 ZIP：`manifest.json` + `data.json` + `images/<id>.<ext>`；导入支持合并与替换，Zod 校验、图片去重、缺失图片标记、重建缺失复习项、校验失败不破坏现有数据。
- 运行时**不调用任何 AI / 外部 API**，没有账号、遥测或分析 SDK。

### PWA 与 Android
- PWA manifest、192/512/apple 图标；构建后生成带版本缓存的服务端预缓存列表（42 个文件随当前导出变化），离线可重开应用壳并继续本地复习。
- Capacitor 9 Android 工程：`com.medtok.app`；启动图标和启动屏为 MedTok 深色品牌资产。
- 原生导出：备份 ZIP 与病例包模板优先写入 app cache 并通过系统分享面板保存/分享（WebView 的 blob 下载不可靠）；Web 端仍走浏览器下载。
- 文件导入走系统文件选择器；Android 返回键会按最上层弹层调用同一套 Escape 关闭逻辑（含编辑器脏数据确认），没有弹层时才退出应用。
- 应用版本、SystemBars 深色样式、edge-to-edge 与 `adjustResize` 已配置。

## 界面

| 图片遮挡与自评 | 病例结果 |
| --- | --- |
| ![图片遮挡与自评](shots/feature-image.png) | ![病例结果](shots/feature-case-result.png) |

| 判读 · ABG | 病例封面 |
| --- | --- |
| ![判读](shots/feature-drill.png) | ![病例封面](shots/feature-case.png) |

| 卡库 | 统计 |
| --- | --- |
| ![卡库](shots/feature-library.png) | ![统计](shots/feature-stats.png) |

| 设置 | 遮罩编辑器 |
| --- | --- |
| ![设置](shots/feature-settings.png) | ![遮罩编辑器](shots/feature-editor.png) |

<img src="shots/feature-mobile.png" alt="移动端" width="300" />

首次使用说明与完整免责声明：

![首次使用](shots/feature-onboarding.png)

## 快速开始

要求 Node.js 24+。

```bash
cd medtok
npm install
npm run dev          # http://localhost:3000
```

静态构建与预览：

```bash
npm run build        # next build + 生成 out/sw.js
npm run preview      # http://127.0.0.1:4174
```

> Web 版在首次成功加载后可由 Service Worker 离线打开应用壳；数据始终保存在本机 IndexedDB。APK 的本地资源随包提供，不依赖该 Service Worker。`out/.nojekyll` 会随构建生成，可直接部署到 GitHub Pages；子路径部署时设置 `NEXT_PUBLIC_BASE_PATH`。

### 测试

```bash
npm test             # Vitest：98 个单元/集成测试
npm run test:e2e     # Playwright：10 个桌面 + 移动 E2E
npm run typecheck
```

E2E 默认使用 Firefox；可用 `MEDTOK_E2E_BROWSER=chromium npm run test:e2e` 切换。测试通过 `page.on("request")` 断言所有 HTTP 请求都发往同一本地源。

### 示例内容与素材

```bash
npm run starter:build   # 重新生成 3 张原创示意图、manifest、内置卡片定义和 E2E 上传测试图
npm run android:assets  # 重新生成 Android 图标、自适应前景和启动屏
```

- 3 张原创示意图（神经元、心脏腔室、长骨）为 CC BY 4.0，attribution “MedTok 原创示意图”；存储在图片元数据中并在卡片底部显示。
- 8 个 ABG 模板由代码实现，带公式、参考来源、单元测试，但没有 `reviewedBy` 签字字段；UI 显示“示例 · 待临床审核”。
- 示例病例为虚构 CAP，界面显示“示例 · 待临床审核”和免责声明。
- 以上三者都应在正式用于教学/发布前由临床老师审核；不是医疗器械。

### 病例包

病例包是 JSON 文件，结构见 `emptyCasePackTemplate()`（`lib/cases/pack.ts`）和界面里“下载病例包模板”。导入后病例会标记为 `source: "pack"`，未填写审核人的会显示“未审核”。

## Android APK

环境：JDK 21、Android SDK Platform 37 / Build-Tools 37。项目 `android/local.properties` 在当前环境指向 `/opt/android-sdk`。

```bash
npm run android:sync   # 构建网页并 npx cap sync android
npm run android:apk    # 上述同步后构建 release APK
```

输出：

```text
android/app/build/outputs/apk/release/app-release.apk
```

本次交付副本：`MedTok-0.1.1.apk`  
SHA-256：`65fed66609d63606c497e3044fc8902e1759e966020f3ebcfe05c7d316200ce5`（也会随附 `.sha256` 文件）

签名：
- `android/keystore.properties` 指向 `android/keystore/medtok-release.keystore`，别名 `liar`，与 GitTok 使用同一把发布签名密钥（同一证书）。
- 密钥库与 `keystore.properties` 已被 `.gitignore` 排除，不要提交或公开。
- 没有密钥时会得到未签名 release 包，不能直接覆盖安装更新。

开发容器是 ARM64 时，AGP 自带的 x86_64 `aapt2` 无法执行；`scripts/build-android.mjs` 会自动改用 `/opt/gradle/gradle-9.8.2` 和 `/opt/android-arm-tools/aapt2`。普通机器/CI 回退到项目 Gradle wrapper。

### Android 原生适配说明
- 导出备份/病例包模板：`lib/download.ts` 检测 `Capacitor.isNativePlatform()`，写入 `Directory.Cache` 后通过 `@capacitor/share` 的系统分享面板保存。Web 分支仍使用 `<a download>`。
- 返回键：`@capacitor/app` 的 `backButton` 监听向窗口派发 `Escape`，由 `useModalLayer` 栈关闭最上层弹层；栈为空才 `exitApp()`。这与网页上的 Esc 行为一致。
- 相机/相册：使用 HTML `input[type=file]` / `capture` + WebView 的文件选择；不额外申请存储权限。某些系统相机/WebView 组合下拍照入口由系统决定。
- 权限：APK manifest 只声明 `INTERNET`（WebView 本地 scheme 需要）与 Capacitor 自动生成的动态接收器权限；没有存储、相机、位置、通知权限。

## 数据与安全设计

- IndexedDB 数据库名 `medtok`，表：`reviewItems`、`images`、`imageCards`、`drillTemplates`、`cases`、`reviews`、`caseSessions`、`kv`。
- 所有导出外部文件（ZIP、病例包）用 Zod 校验；病例图另做可达性/循环/终点/最高分校验；Markdown 经 `rehype-sanitize` 渲染，不渲染原始 HTML，不加载远程资源。
- 图片导入验证 MIME/大小、拒绝 SVG；画布重编码去除 EXIF/GPS。
- 备份 ZIP 含图片与学习记录，导出前/设置中有提醒；不包含任何密钥（MVP 没有）。
- 无运行时 AI、无网络请求、无远程字体/CDN。

## 已知限制 / 未做（MVP 范围）

- **没有临床审核签字**：ABG 模板、示例病例、示例图片按“示例/待审核”呈现；正式发布前需要临床老师逐项核对。
- 判读只实现了 ABG 8 个模板；电解质、肾功能、CBC、肝功能、CSF、尿液分析未做。
- 病例没有应用内编辑器，作者需在外部编辑 JSON 病例包。
- 没有 Anki `.apkg` 导入/导出，也没有账号、云同步、排行榜或多人功能。
- Web 端 overlay 的浏览器前进/后退历史集成未实现（Android 返回键已处理）；Esc 可逐层关闭弹层。
- 没有 BYOK AI 解释；MVP 不调用模型。
- 拍照入口依赖系统 WebView 对 `capture` 的支持；相册/文件选择在所有测试环境中已验证。
- 示例内容之外的医学正确性必须由使用者/审核者负责；本应用不能替代教材、指南、临床带教或医师判断。

## 目录结构

```text
medtok/
  app/                  layout, page, globals.css
  components/           三个模块的卡片、编辑器、播放器、sheets、PWA registrar
  lib/
    db.ts schema.ts     本地数据与 Zod 模型
    fsrs.ts queue.ts    统一调度与队列
    drills/             ABG 公式、8 个生成器与测试
    cases/              病例状态机、校验、病例包导入
    data/               种子、备份 ZIP、清空
    starter/            示例内容与生成图
  scripts/              starter/icon/sw/android 构建脚本与截图脚本
  public/data/starter/  示例图像与 manifest
  android/              Capacitor Android 工程（签名文件不入库）
  tests/e2e/            Playwright（桌面 + 移动）
```

## 许可与致谢

- MedTok 代码：MIT License，见 [`LICENSE`](LICENSE)。
- 界面壳、stage/phone-shell/tabs/feed/sheet 交互模式与部分视觉 token 参考 **GitTok**（MIT，Copyright (c) 2026 liar）；MedTok 没有复用 GitTok 的 GitHub API、账号/Token、评论、搜索或翻译代码。
- 详细声明见 [`NOTICE.md`](NOTICE.md)。
- 主要依赖：Next.js、React、Dexie、ts-fsrs、Zod、JSZip、react-markdown、remark-gfm、rehype-sanitize、Capacitor。

> **医学安全声明**：MedTok 仅供医学教育，不用于诊断、治疗或患者个体化决策；不能替代临床带教与指南。参考范围因实验室而异，请以所在机构为准。示例内容尚未完成临床老师签字。

