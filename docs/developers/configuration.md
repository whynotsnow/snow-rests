# 配置说明

项目主要配置位于 `src/config/`，兼容导出入口位于 `src/config.ts`，类型定义位于 `src/types/config.ts`。

## 配置归属

本仓库是独立维护的个人项目，`src/config/` 中的值是站点私有配置，不是任何上游项目的通用默认值。

`src/config.ts` 只作为兼容入口使用，继续导出旧有配置名称，保证现有 `@/config`、`../config` 等导入路径不需要改动。新增或调整配置时，应修改 `src/config/` 下最接近的模块，而不是把新配置重新堆回 `src/config.ts`。

修改配置时：

- 注释应靠近对应配置项。
- 配置结构变化需要同步更新 `src/types/config.ts`。
- 影响使用、内容或部署的配置变化需要更新文档。
- 不要把密钥、Token、Cookie 写入配置文件。

## 配置文件结构

| 文件 | 说明 |
| --- | --- |
| `src/config.ts` | 兼容导出入口，只转发 `src/config/index.ts`。 |
| `src/config/index.ts` | 聚合导出所有配置模块。 |
| `src/config/site.ts` | 站点核心配置 `siteConfig`、`SITE_LANG`、`SITE_TIMEZONE`。 |
| `src/config/navbar.ts` | 顶部导航 `navBarConfig`。 |
| `src/config/profile.ts` | 个人资料 `profileConfig`。 |
| `src/config/wallpaper.ts` | 全屏壁纸 `wallConfig`。 |
| `src/services/layout/presets.ts` | 页面布局 `PageLayoutPolicy` 预设。 |
| `src/config/music.ts` | 音乐播放器 `musicPlayerConfig`。 |
| `src/config/effects.ts` | 站点特效 `effectsConfig`，并兼容导出 `sakuraConfig`。 |
| `src/config/comments.ts` | 评论系统 `commentConfig`。 |
| `src/config/analytics.ts` | 统计脚本、GTM、Clarity、Umami 配置。 |
| `src/config/category-slugs.ts` | 分类 slug 映射。 |

分类 slug、alias、展示资产和迁移边界的完整维护流程见 [分类管理](./category-management.md)。

## 重要配置组

| 配置 | 说明 |
| --- | --- |
| `siteConfig` | 站点信息、语言、特色页面、横幅和主题等。 |
| `effectsConfig` | Waves、Sakura 等站点视觉特效。 |
| `wallConfig` | 全屏壁纸资源与效果行为。 |
| `navBarConfig` | 顶部导航链接。 |
| `profileConfig` | 首页作者资料模块内容。 |
| `licenseConfig` | 默认内容协议展示。 |
| `commentConfig` | 评论系统配置。 |
| `pageLayoutPolicies` | 页面 Shell Strategy 与由配置确定的桌面布局。 |
| `expressiveCodeConfig` | 代码块渲染行为。 |

## 字体配置

字体属于 Build 与 Design 基础设施，不再由 `siteConfig` 配置。字体源、字重、字符集策略、Locale 适用范围和 Astro CSS Variable 统一声明在 `scripts/fonts/config.mjs`；原始 TTF 使用小写 ASCII 文件名存放在 `scripts/fonts/source/`，不能放回 `src/assets/` 或 `public/`。

`pnpm font:prepare` 根据当前准备完成的 Content、`src` UI 文本和固定 safelist 生成缓存于 `.font-build/` 的 WOFF2 子集。Astro Font API 再将这些产物发布为带内容 Hash 的 `/_astro/fonts/*.woff2`，并生成 `@font-face` 与 CSS Variable。当前 `--font-latin` 和 `--font-cjk` 分别提供 Zen Maru Gothic 与 Lolita V2 品牌字子集。`--font-reading` 提供 Noto Sans SC 阅读字子集，覆盖站点用到的简体中文、拉丁字母、数字和标点，保留 400–700 可变字重。浏览器按实际使用请求阅读字，缺字由系统字体回退。语义字体角色见 [Design System](design-system.md)。

新增 Locale 时，在字体包配置中补充 `locales`、`unicodeRange` 和对应字符集策略。只 Preload 当前首屏必需且体积较小的 Latin 字体；其他语言字体应依赖 `unicode-range` 按实际字符加载，或在用户准备切换语言时 Prefetch，不能默认 Preload 全部语言包。

## 页面模块与布局

项目不再提供通用 Widget registry、placement preset 或跨端点 resolver。业务模块由页面显式拥有：首页通过 `MainGridLayout` 的 `support` slot 传入一份 Profile；归档页在主内容流中组合 Calendar 与 Timeline，并通过 `support` slot 放置本站标签、月份和文章统计发现卡；分类与 Tag 浏览由分类页持有；站点统计的全局摘要由 Footer service 和 Footer component 持有；文章 TOC 属于 post detail feature。

`shellStrategy` 选择页面级响应式几何：当前页面统一使用 `container-content` 的 Page Shell Container Query。`pageLayoutPolicies` 只声明页面语义策略和由配置确定的 Desktop Layout；`content` 用于普通无侧栏内容页，`listing` 用于首页与分类列表，`post` 用于文章详情。不再提供用户侧 Desktop Layout Preference，也不描述业务模块 inventory。新增模块时应在所属页面或 layout 中显式组合，不要向配置层添加通用 placement 描述。

## 网站通知

网站通知由 Navbar 右侧的 Activity Center 统一展示。Activity Center 是站点基础设施，始终渲染；没有任何通知内容时只保留阅读状态与空通知状态，不再通过配置项控制是否挂载。面板中只显示通知标题和摘要，点击通知后打开弹窗阅读完整 Markdown 正文；文章页上的外圈仍只显示当前阅读进度。Activity Center 不承载 Theme、Settings 等操作型工具。

通知文件位于 `src/content/notifications/*.md`。Frontmatter 字段：

- 通知文件名：通知的稳定版本 ID，例如 `site-building-2026-07.md` 对应 `site-building-2026-07`；用户已读状态以 `site-notice:read:<id>` 保存，忽略状态以 `site-notice:dismissed:<id>` 保存，确认状态以 `site-notice:acknowledged:<id>` 保存。发布需要重新展示的新通知时应修改文件名。
- `title`：面板和弹窗标题，应短句概括通知内容。
- `summary`：Activity Center 列表摘要，建议一行内可读。
- `status`：支持 `info`、`success`、`warning`、`danger`，视觉由 Design Semantic status token 提供。
- `level`：支持 `normal`、`important`、`urgent`、`critical`。`important` 和 `urgent` 未读时会在每个浏览器会话中自动展开一次 Activity Center；`critical` 未确认时会在每个浏览器会话中自动打开一次弹窗。
- `pinned`：是否置顶并自动打开详情；当前内容约定最多只有一条。`pinned` 表达展示策略，`level` 表达严重程度。
- `dismissible`：是否允许用户忽略通知。未配置时 `critical` 默认为 `false`，其他等级默认为 `true`。
- `requiresAck`：是否必须通过“我知道了”确认；未配置时 `critical` 默认为 `true`，其他等级默认为 `false`。确认会同时写入已读状态。
- `action`：可选操作链接，包含 `label`、`href` 和 `external`；配置存在即显示，不需要额外 enable 字段。
- `visibility.scope`：`all` 表示全部页面，`home` 仅首页，`content` 表示非首页。
- `visibility.include`、`visibility.exclude`：可进一步按路径控制。路径默认精确匹配，以 `*` 结尾时匹配该路径及其子路径，例如 `/posts/*`。

通知正文使用 Markdown 编写，由 Astro 在构建期渲染后交给弹窗展示。通知弹窗适合短段落、列表、链接和少量代码；长篇说明应通过 `action` 链接到正式文章或 `spec` 页面。

通知状态语义：

- “已读”表示用户打开过详情，不再计入未读 Badge。
- “确认”表示用户明确点击“我知道了”，主要用于 `critical` 或需要确认的置顶通知。
- “忽略”表示用户不再希望在列表中看到该通知。
- 用户手动关闭自动展开的 Activity Center 后，本浏览器会话不会再次自动展开；用户点击“稍后再看”关闭自动弹窗后，本浏览器会话不会再次自动弹出。

## SettingsPanel 相关配置

统一设置面板从 Navbar 迁入右下角 Floating Tools。Tools 收起时保留主入口与按滚动状态出现的 Back to Top，展开后提供 Theme、Music、Floating TOC（当前页面存在标题时）和 Settings 入口。Settings 打开后 Tools Rail 自动收起；桌面端面板根据入口所在的 viewport 侧动态对齐，并把完整高度限制在 Safe Area 内，移动端使用底部 Sheet。设置面板继续使用现有配置作为默认值来源，并通过 `switchable` 字段决定是否展示对应配置项；文章列表 Layout 切换不再出现在 SettingsPanel 中。

- 文章 Feed 固定使用 `grid` 优先的 Post List View，不再提供 `siteConfig.postListLayout` 配置、List/Grid 切换入口或 `localStorage.postListLayout` 用户偏好同步。历史浏览器里残留的 `postListLayout` 值不会再覆盖 Feed 布局。
- 首页、分类页和文章详情页使用 Container Query：Banner 始终铺满 viewport，Navbar 与 Main Shell 共享 `1280px` 外部最大宽度。首页在 `1200px` 以上使用最大 `992px` 的三列 Feed + Profile support，在 `880px–1199px` 使用最大 `656px` 的双列 Feed + Profile support，低于 `880px` 时把同一个 Profile DOM 放到 Main 前方；Feed 低于 `608px` 后退为单列。分类 Hub 和具体分类页提供 Category support，文章详情页提供 Post support；带 support 的页面在 `880px` 以上进入主内容 + 右栏布局。断点针对实际容器，不直接对应 viewport 宽度。
- 页面 Shell 不再支持 `siteConfig.pageScaling` 根字号缩放；Card、Sidebar 或 Typography 尺寸必须通过 Design Semantic token、Feature-local token 或对应 Container Query 表达。
- `siteConfig.toc.scrollOffset`：控制文章 TOC 点击定位与滚动 active 高亮共用的顶部偏移，单位为 px。未配置时运行时会优先读取页面布局变量 `--main-content-offset`，使 TOC 与 fixed Navbar 保持一致；读取失败时回退为 `0`。不要分别为点击滚动和 active 判断设置不同偏移。
- `siteConfig.wallpaperMode.defaultMode`：支持 `banner`、`full-banner`、`full-wall`、`none`。`banner` 表示横幅模式；`full-banner` 表示全屏横幅；`full-wall` 显示全屏壁纸图层，并通过 CSS 变量控制壁纸和卡片透明效果；`none` 隐藏壁纸。
- Banner 与部分 Feature-local 表现仍可使用 viewport 断点：`0–479px` 小屏手机、`480–767px` 大屏手机、`768–1279px` 平板、`>=1280px` 桌面。页面内容布局以 `page-shell` 与 `post-feed` Container Query 为准。
- 普通 Banner 使用 `--banner-block-size` 同步控制横幅高度与正文起始位置；低高度横屏约为 `60vh` 以优先正文。首页 Fullscreen Banner 始终为 `100dvh`，非首页移动端隐藏 Banner。
- `siteConfig.banner.carousel.switchable`：控制横幅轮播设置入口。当前入口只保留 UI 状态预览，不会写入运行时配置。
- `effectsConfig.waves.switchable`：控制 waves 特效设置入口。用户设置会写入 `localStorage.wavesEnabled` 并实时显示/隐藏 Banner 底部承载的 waves。
- `siteConfig.banner.homeText.switchable`：控制首页 banner 文案设置入口。用户设置会写入 `localStorage.bannerTitleEnabled` 并实时显示/隐藏首页文案。`homeText.subtitle` 在 `typewriter.enable=true` 时交给 Typewriter 轮播；关闭 Typewriter 时渲染第一条副标题作为静态文案。
- `wallConfig.enable` 和 `wallConfig.switchable`：控制全屏壁纸资源与壁纸模式切换入口。
- `wallConfig.effects`：提供全屏壁纸的默认 `opacity`、`blur`、`cardOpacity`，以及各滑块的 `switchable` 配置。用户设置会分别写入 `localStorage.wallOpacity`、`localStorage.wallBlur`、`localStorage.wallCardOpacity`。
- 横幅模式与全屏横幅共用 `siteConfig.banner.carousel`，差异只来自 Banner 几何与页面 Shell 表现；`wallConfig.carousel` 只作用于 `full-wall` 模式的 `[data-wallpaper]` 全屏壁纸图层。
- `effectsConfig.sakura.switchable`：控制樱花特效设置入口。兼容导出的 `sakuraConfig` 仍指向同一配置。用户设置会写入 `localStorage.sakuraEnabled` 并通过 `sakura-manager` 启停运行时。
- `musicPlayerConfig.enable` 仅提供音乐播放器 UI 的默认页面挂载状态；即使设为 `false`，Floating Tools 的 Music 入口仍然存在并可重新显示播放器，访客选择写入 `localStorage.music-player-mounted`。播放器自身继续拥有播放、Default、Mini、Expanded 与 Playlist 状态，Floating Tools 只通过 Feature-local Event Contract 控制模块 UI 是否展示，不直接操作 Audio 或内部面板状态。
- Music Player 默认以右下角圆形封面出现，点击后进入 Mini，Mini 再进入 Expanded；播放与非播放状态使用同一套 UI 交互。Default 封面使用不改变外轮廓尺寸的轻微上浮 Hover，并允许阴影与过渡内容越过状态容器，避免固定宽度裁切封面或留下半圆阴影。Default ↔ Mini 使用同一组裁切、缩放与旋转插值反向播放，确保往返动画互为镜像；Mini ↔ Expanded 的两个 Surface 共用同一时长、easing、clip-path、blur 与 transform 轨迹。Floating Tools 的 FLIP 位移由同一个 easing 函数生成关键帧，并使用播放器传出的 transition 起始时间校正事件延迟，因此展开与回落都会沿同一条 `420ms` 时间轴运行。所有状态过渡均在 `prefers-reduced-motion` 下取消时长。
- Display Settings 首次定位不参与动画，只过渡 `opacity`、轻微纵向 `transform` 与 Surface 属性，避免从旧坐标横向飞入。

## 特色页面

`siteConfig.featurePages` 控制可选页面是否启用。顶部导航根据 `src/config/navbar.ts` 中的 `featureOrder` 和对应页面开关派生特色页面链接。

需要调整自动生成的导航项时，不要重新维护一份完整 `links` 列表，优先修改 `src/config/navbar.ts` 中的 `navBarAutoConfig`：

- `baseLinks`：始终显示的基础链接，例如 Home、Posts 和 Archive。
- `featureOrder`：特色页面出现在导航中的顺序。
- `featureItems`：定义参与 Navbar 的特色页面导航项。需要覆盖 `name`、`url`、`icon` 或 `children` 时，可以使用完整链接对象。相册页由 `siteConfig.featurePages.albums` 控制，其访问入口独立于 Navbar。
- `extraLinks`：不受 `featurePages` 控制的自定义链接，例如 About。

当前可选页面：

- `anime`
- `diary`
- `friends`
- `projects`
- `skills`
- `timeline`
- `albums`
- `devices`

番剧数据源由 `src/config/site.ts` 中的 `siteConfig.anime.mode` 控制，可选 `local`、`bangumi` 或 `bilibili`。当前配置使用 `local`，构建不会请求外部服务；选择 `bangumi` 或 `bilibili` 时必须同时配置对应用户 ID，否则数据更新和构建会失败。更新脚本在无法读取该配置时保留上游的 `bangumi` fallback。

日记页面默认读取 `src/data/diary.ts` 的静态数据。`siteConfig.diaryApiUrl` 留空时不会请求外部服务；填入公开 Memos API 地址时，浏览器会在 `/diary/` 页面加载后拉取 `PUBLIC` 且 `NORMAL` 的 Memos，并用这些动态条目替换静态列表。Memos 图片附件只接受 `image/*` 类型，展示顺序为 `pinned` 优先、再按创建时间倒序。该配置不要填写需要认证的私有 API 或包含 Token 的 URL。

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `ENABLE_CONTENT_SYNC` | 是否启用外部内容准备；未设置时默认为 `false`。 |
| `CONTENT_REPO_URL` | 外部内容仓库地址，启用时必需。 |
| `CONTENT_REPO_COMMIT_SHA` | 要构建的完整 40 位 commit SHA，启用时必需。 |
| `CONTENT_DIR` | staging、release、current 指针和本地备份的状态目录，默认 `./content`。 |
| `GTM_ID` | Google Tag Manager 容器 ID。 |
| `CLARITY_PROJECT_ID` | Microsoft Clarity 项目 ID。 |
| `UMAMI_SHARE_URL` | Umami 网站只读分享链接。该链接授权访客读取分享范围内的统计数据，因此其公开范围应与页面展示的指标一致；未设置时使用项目默认分享链接。Umami Cloud 链接中的区域路径（例如 `/analytics/us`）会自动用于 Share API 请求；配置值需对应有效且已启用的分享链接。 |
| `SNOW_BASE_JSON_DATASETS_BASE_URL` | 构建期 Snow Base JSON 数据集 API 根地址，例如 `https://api.whynotsnow.com/api/v1/json-datasets`。配置后文章数据会按最多 500 个稳定内容条目 ID 一批读取。请求失败会中止新构建。 |
| `SNOW_BASE_JSON_DATASETS_TOKEN` | 可选的 Snow OAuth Service Client access token，仅由构建进程读取。不要使用 `PUBLIC_` 前缀。 |
| `SNOW_BASE_JSON_DATASETS_CLIENT_ID` / `SNOW_BASE_JSON_DATASETS_CLIENT_SECRET` | 本地构建专用 OAuth Client 凭证。放在被忽略的 `.env.local`；构建包装脚本仅请求 `json-datasets:read` 短期 token，Secret 不传入 Astro 子进程。 |
| `SNOW_RESTS_JSON_DATASETS_REQUIRED` | 设为 `true` 后要求 API 地址、读取 token 和站点 bundle key 均已配置，缺少时构建失败；未启用时保留无数据集兼容模式。 |
| `SNOW_RESTS_SITE_DATASET_BUNDLE` | 可选的站点级数据集组合 key。设置后每次构建只请求该明确配置的组合。 |
| `SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST` | 允许写入公开静态 HTML 的私有数据集 ID，逗号分隔。私有数据必须显式加入；服务 token 本身不会被写入产物。 |
| `MONGODB_URI` | Twikoo MongoDB 连接字符串。 |
| `BILI_SESSDATA` | 可选 Bilibili 凭证。 |

完整接口契约、响应校验、PRE 配置和 LKG 回退规则见 [Snow Base JSON 数据集对接](./snow-base-json-dataset-integration.md)。

一般本地值放在 `.env`；Snow Base OAuth Client 凭证放在被 Git 忽略的 `.env.local`。生产值放在 Vercel 或对应部署平台的环境变量中；生产 Candidate 使用 CI 临时签发的短期 token，不使用本地 Client 凭证。

## URL

浏览器与构建阶段共用的纯 URL 工具位于 `src/utils/url.ts`，分页 URL 展示算法位于 `src/utils/pagination.ts`。分类与标签规范化由 `src/services/core/taxonomy.ts` 负责，文章 canonical URL 由 `src/services/core/post-routes.ts` 负责；包含 Astro Content 或 Node API 的图片解析只允许放在 `src/services/core/content-assets.ts`。

新增代码不要硬编码分类、标签、文章 URL，也不要让客户端模块导入构建期工具。分类链接应使用分类页 `/categories/{slug}/`；Tag 链接应带所属分类上下文，例如 `/categories/{slug}/?tag={tagSlug}`。文章详情页使用 `/posts/{slug}/`，可选 `alias` 会生成 `/posts/{alias}/`。
