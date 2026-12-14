# Snow Rests JSON 数据集对接

本文说明 Snow Rests 如何在 Astro 构建时读取 Snow Base 管理的 JSON 数据集。Snow Base 负责保存、版本化、授权和分发 JSON；它不读取文章正文、不负责数据刷新时机，也不触发 Snow Rests 构建。

## 使用边界

- 文章标题、正文、分类、标签、归档与 canonical URL 仍由 Snow Rests 内容管线生成。
- 文章数据集只存文章页面附加的 JSON，例如构建时使用的统计快照；不复制文章本身。
- `datasetType` 表示数据进入 Snow Base 的方式（内部管理或外部来源拉取），不是读取权限。Snow Rests 可以读取两种类型。
- `accessPolicy` 决定读取权限。公开数据可匿名读取；私有数据需要带 `json-datasets:read` scope 的 Snow OAuth Service Client。
- Snow Rests 只调用 Snow Base Public API，不直接访问 Snow Base 的 Platform D1，也不直接请求外部来源地址。
- Snow Base 数据变更不会自动更新已部署页面。管理员提交数据后，需要重新运行 Snow Rests 构建和部署。

## 数据映射

Snow Base 资源映射使用三个字段：

| 字段           | Snow Rests 用法                                                            |
| -------------- | -------------------------------------------------------------------------- |
| `resourceKind` | 逐文章固定为 `article`。                                                   |
| `resourceKey`  | 文章稳定 canonical path，例如 `/posts/example/`；不含域名、query 或 hash。 |
| `slotKey`      | 由消费方约定的附加数据名称，例如 `umami-stats`。                           |

Snow Rests 与 Twikoo 使用同一类路径身份。域名变更不改变关联；文章路径确需变更时，管理员需要显式迁移 Snow Base 映射。Snow Rests 从当前已发布的 ContentStore 生成 key 清单，不能从草稿生成映射请求。

Snow Base 不解释 slot 内部的 JSON 结构。Snow Rests 应在自己的构建服务中按 slot 校验数据格式，并将内容附加到相应页面。站点级数据（例如音乐播放列表）应映射到站点资源或放进管理员明确配置的接口聚合，不要伪装成文章数据。

音乐聚合的 `music-playlist` 成员使用 Meting 曲目数组。构建会将曲目转换为播放器所需的 `id`、名称、作者、封面、媒体地址和可选时长；若上游没有提供 `id`，Snow Rests 会基于媒体 URL 生成确定性 ID，并在快照中保存归一后的列表。重复媒体 URL 会加序号以保证 Svelte 列表键唯一。上游已有的曲目 ID 会保留；缺少曲名或媒体 URL、字段类型错误等情况仍会拒绝整次更新并保留上次有效快照。

## 构建时配置

Snow Rests 使用以下环境变量：

| 变量                                       | 用途                                                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `SNOW_BASE_JSON_DATASETS_BASE_URL`         | API 根地址，包含 `/api/v1/json-datasets`，例如 `https://api.whynotsnow.com/api/v1/json-datasets`。                |
| `SNOW_BASE_JSON_DATASETS_TOKEN`            | Snow Rests Production candidate workflow 在执行 Astro/Vercel 构建前，从 Snow Base OAuth Client Credentials 临时换取的约 15 分钟 access token；不持久存入 Vercel，也不得进入客户端变量、静态产物或日志。 |
| `SNOW_RESTS_JSON_DATASETS_REQUIRED`        | 设为 `true` 时严格启用集成，并要求 API 地址、read-scope token 和站点 bundle key 均已配置；设为 `false` 或留空时保留兼容模式。 |
| `SNOW_RESTS_SITE_DATASET_BUNDLE`           | 可选接口聚合 key。设置后构建会额外读取这个管理员配置的聚合。                                                      |
| `SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST` | 逗号分隔的数据集 ID 白名单。私有数据若要写入公开静态 HTML/JSON，必须同时列入此处。                                |
| `SNOW_BASE_JSON_DATASETS_CLIENT_ID` / `SNOW_BASE_JSON_DATASETS_CLIENT_SECRET` | 仅供本地构建包装脚本读取的 OAuth Client 凭证。放在被 Git 忽略的 `.env.local`；每次构建只申请 `json-datasets:read` 短期 token，Client Secret 不传入 Astro 子进程。 |

公开数据集可不带 token 读取。拿到私有数据的读取凭证不等于允许向访客发布；静态构建会检查每个私有数据集 ID 是否在发布白名单中，不满足时构建失败。

Production 发布白名单同时配置在 Vercel Production 环境和 GitHub Actions 仓库变量 `SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST` 中：前者供候选产物构建读取，后者供 push CI 校验跟踪的 release 快照。两处都应与当前公开静态快照中的私有数据集保持一致；新增、移除或更换私有数据集时需同步更新，避免 CI 漏检或误拒绝。

## 逐文章批量读取

Snow Rests 对文章键按最多 500 个一批调用通用资源快照接口。响应必须为 `schemaVersion: 1`；不支持的版本会使构建失败：

```http
POST {SNOW_BASE_JSON_DATASETS_BASE_URL}/resources:snapshot
Authorization: Bearer <service-access-token>
Content-Type: application/json
Accept: application/json
```

请求体：

```json
{
  "resources": [
    {
      "kind": "article",
      "keys": ["/posts/example/", "/posts/another/"]
    }
  ]
}
```

成功响应的关键结构：

```json
{
  "schemaVersion": 1,
  "complete": true,
  "nextCursor": null,
  "queryDigest": "sha256:<64 lowercase hex characters>",
  "snapshotDigest": "sha256:<64 lowercase hex characters>",
  "resources": {
    "article": {
      "/posts/example/": {
        "umami-stats": [
          {
            "entryKey": "umami-stats",
            "articleKey": "/posts/example/",
            "resourceKind": "article",
            "datasetId": "<stable Snow Base dataset ID>",
            "revision": 2,
            "digest": "sha256:<64 lowercase hex characters>",
            "accessPolicy": "private",
            "value": { "pageviews": 120, "visitors": 48, "visits": 63 }
          }
        ]
      },
      "/posts/another/": {}
    }
  }
}
```

每个已请求 key 都必须出现在响应中；没有映射的文章对应空对象。一个 slot 可有多个数据集，因此其值是数组。消费端应校验 `complete === true`、`nextCursor === null`、`queryDigest` 与本批请求匹配、响应 key 集合完整，以及每个成员的 ID、正整数 revision、摘要和 JSON 值。一次最多 500 个 key、20 种资源类型、2,000 条结果和 8 MiB 响应体；超过限制会整批返回错误，不会返回部分结果。更大的文章集合应按稳定顺序分批请求，并在全部批次成功后再使用结果。

私有成员对匿名读取表现为 404，避免泄露资源存在性。请求失败、响应不完整或摘要不匹配时，不能把部分结果当作成功构建。

## 接口聚合读取

站点级接口聚合只包含 Admin 明确选中的数据集，不会自动收集所有数据集。配置 `SNOW_RESTS_SITE_DATASET_BUNDLE` 后读取：

```http
GET {SNOW_BASE_JSON_DATASETS_BASE_URL}/site-bundles/{bundleKey}
Authorization: Bearer <service-access-token>
Accept: application/json
```

响应中的 `bundleKey` 必须与请求的 key 一致；`items` 按管理员配置的 member key 索引，每项包含 `datasetId`、`revision`、`digest`、`accessPolicy` 和原始 `value`。单个聚合最多 50 个成员。若组合包含私有成员，必须使用具备读取 scope 的 Service Client；匿名调用不能通过聚合间接读取私有值。

Snow Rests 当前构建校验要求聚合成员具有正整数 revision。因此，给 Snow Rests 使用的聚合应配置必需成员；暂不将带合成 revision `0` 的 optional fallback 作为 Snow Rests 构建输入。

逐文章资源快照与接口聚合用途不同：文章快照按 Snow Rests 提供的 key 集合返回所有已映射附加数据；接口聚合只返回预先选定的站点级成员。不要依赖接口聚合代替遍历所有文章数据。

## 单数据集读取与缓存校验

需要单独读取时可使用：

```http
GET {SNOW_BASE_JSON_DATASETS_BASE_URL}/{datasetId}
GET {SNOW_BASE_JSON_DATASETS_BASE_URL}/{datasetId}/versions/{revision}
```

第一个路径返回当前 revision，第二个返回指定不可变历史版本；响应正文就是原始 JSON。响应包含 `ETag`、`X-JSON-Dataset-Id`、`X-JSON-Dataset-Revision` 和 `X-JSON-Dataset-Digest`。可以发送 `If-None-Match` 获取 `304 Not Modified`。历史版本只读，Snow Base 不提供回滚写入操作。

## 构建快照与失败处理

Snow Rests 在 Astro 构建阶段读取数据，校验通过后将数据和 dataset ID/revision/digest provenance 写入本地构建快照，并把文章附加值序列化进对应静态页面。站点组合数据可导出到静态 `/api/json-datasets.json`；文章登记清单 `/api/article-datasets.json` 只提供标题和 canonical path，供 Admin 搜索映射使用。

文章 UV/PV 统计使用 Astro Svelte `client:load` island。项目当前是 `output: "static"`：构建阶段根据本地 last-known-good 数据集生成文章页面，并把校验后的统计对象作为 island 初始 props。Svelte island 的服务端渲染会把数值直接写入构建产物 HTML，浏览器拿到文档时即可显示快照，不需要等待 hydration 才获得首屏值。这是构建时 SSG/prerender，不是请求到达时的动态 SSR。`client:load` 负责文档加载后立即 hydration；它本身不会获取 Snow Base 数据，也不会让数据在浏览器里自动出现。

Hydration 后 island 按文章 canonical path 调用现有 Umami 客户端进行一次后台 revalidate。构建快照是首屏数据来源：校验后的值作为 island 初始 props，在 hydration 之前就已由 Astro/Svelte 写入静态 HTML；有构建快照时，浏览器 `localStorage` 不参与首屏渲染，也不会覆盖该 props。Hydration 后，island 会把当前初始值写入 `localStorage`，后续成功的运行时响应也会更新缓存；只有初始 props 缺失时，才会从 `localStorage` 读取回退值。因此硬刷新且没有构建快照时，静态 HTML 先显示本地化的“统计加载中...”文案，hydration 后可恢复上次成功值并继续请求更新数据。请求等待时保留当前显示；没有构建快照和浏览器缓存的首次访问在请求成功后直接显示新值，请求失败、超时或响应无效后显示不可用。旧路由请求迟到时不覆盖当前页面。只有当前页面已有值且收到有效、不同的新值时，才滚动更新发生变化的数字：旧数字向上退出，新数字从下方进入；文章浏览量、访客数和访问次数标签、分隔符以及没有变化的数字保持不动。动画时长 360ms，并遵守 `prefers-reduced-motion`。严格构建模式若缺少初始快照，静态 HTML 同样先显示加载文案，运行时请求失败后再显示不可用。当前保留 10 分钟成功 freshness TTL、60 秒失败冷却、同 path 请求去重和 8 秒客户端超时，不做轮询。首次加载、Swup 内容替换后新 island 挂载、`page-view` 和浏览器 bfcache `pageshow` 会触发或恢复刷新；刷新结果只更新统计 island，不替换完整页面。

音乐列表继续使用自己的静态 props 和 `client:idle`；文章搜索、分类索引和日历数据仍由 Snow Rests 从 ContentStore 在构建时派生。运行时重新验证只用于确实需要显示构建后新数据的 Umami 统计：文章统计以文章 `umami-stats` 为初始 props，公共页脚全站统计以站点接口聚合中 member key 为 `umami-stats` 的数据作为初始 props。页脚 Svelte `client:load` island 在有构建快照时由 Astro SSR 将三个数值直接写入静态 HTML；没有快照时静态 HTML 显示本地化“统计加载中...”文案。hydration 后先恢复最近成功的 `localStorage` 值（若有），再通过 Umami `getSiteStats()` 静默请求最新值；等待或失败时保留当前显示，成功且数值变化时只滚动变化的数字。站点统计使用独立缓存键和 freshness 状态，不做轮询；Swup `page-view` 与 bfcache 恢复时按同一新鲜度策略重新评估。

候选快照先写入 `.astro/build-dataset-candidate-{local|release}.json`，只有 Astro 构建成功后才提升到所选目标。`SNOW_RESTS_DATASET_SNAPSHOT_TARGET` 只接受 `local` 或 `release`，默认 `local`。本地 `pnpm dev`、`pnpm build`、`pnpm build:astro` 和 `pnpm build:dev-content` 使用 local 目标；CI 与 Vercel 构建显式选择 release。local 目标优先读 `src/data/build-dataset-snapshot.local.json`；文件不存在时只读回退到被跟踪的 `src/data/build-dataset-snapshot.json`，不会把 fallback 写回 release。local build 的候选只会更新 local 文件。release 目标忽略 local override，只从跟踪的 release 文件读取和回退；只有显式 release 构建可以更新该文件。

没有配置远程数据源时，构建会读取所选目标的快照：只有数据通过结构校验且包含已生成记录时才启用快照模式；空的仓库模板继续保持兼容模式。远程来源暂时不可用时，local 目标先使用 local last-known-good，不存在时才只读回退到 release baseline；release 目标只使用 release last-known-good。鉴权失败、私有数据未列入发布白名单、JSON 或响应校验失败等情况应停止构建。不得发布半份快照；缺少文章快照时，静态 HTML 用本地化 loading 文案作为首次渲染兜底，再由运行时请求更新状态。

本地执行 `pnpm build`、`pnpm build:astro` 或 `pnpm build:dev-content` 时，统一入口会读取 `.env.local` 中的 Snow Base 构建配置。若提供 Client ID/Secret 且未提供现成 access token，入口会从数据集 API URL 推导 API origin，使用现有 OAuth helper 请求仅含 `json-datasets:read` scope 的短期 token，再将 token 传给构建子进程；Client Secret 不进入子进程、不打印到日志，也不会写入快照。CI 已有的短期 token 会直接沿用。未配置本地 Client 凭证时保留旧的兼容行为；启用严格模式后，缺少 token 等必需项仍会明确失败。

本地 PRE 示例应写入 `.env.local`，而不是提交到仓库：API 地址使用 PRE 的 `/api/v1/json-datasets` 根路径，bundle key 为 `snow-rests-site`，严格模式设为 `true`。管理员需从 PRE Admin 取得该聚合成员的确切 dataset ID，并确认这些值获准嵌入公开静态页面后，再将 ID 加入 publication allowlist。OAuth Client 只授予 `json-datasets:read`。即使 Admin PRE 保存的是来自 PRO 上游的数据，也应分别记录 Admin/transport 环境和 upstream；不要把 PRO 凭证放入当前 PRE 专用的 `.env.local`。

本地远程只读拉取通过 `pnpm build:astro` 完成：构建会从 ContentStore 获取文章 key 和站点 bundle，校验整批数据，并在 Astro 成功后只更新被忽略的 `src/data/build-dataset-snapshot.local.json`。如要求每次拉取都命中远端，设置严格模式并配置有效的只读 token；远端暂时不可用时按 local LKG 规则回退。此命令会执行 Astro 构建，不会创建或提交 Git commit。

手工模拟时可以复制已有 envelope 到 `src/data/build-dataset-snapshot.local.json` 后编辑 `articles`、`site` 或 `provenance`。修改 payload 后运行 `pnpm dataset:snapshot:seal-local` 重算 `dataVersion`；该命令只重算版本摘要，实际 schema、digest 和 publication allowlist 仍由应用读取时校验。文件及原子写入临时文件均被 Git 忽略。无需保留本地 override 时可删除该文件；本地开发会回退读取仓库 release baseline。

本地模拟默认不读取浏览器 `localStorage`、不调用 Umami，也不轮询，因此手工定义的快照不会被线上数据覆盖。需要验证线上统计的后台刷新时，可使用 `SNOW_RESTS_DATASET_RUNTIME_REVALIDATION=true pnpm dev` 显式打开一次 revalidate；恢复模拟模式后移除该环境变量或设为 `false`。release 构建默认启用原有统计刷新行为。

未来若要让 CI 自动写回快照，建议将快照同步设计成独立 workflow/job：普通 CI 保持只读；只有完成数据读取、schema 校验、allowlist 校验和内容变更比较的写入 job 获得 `contents: write`，优先使用仓库范围受限的 GitHub App。无数据变化时不产生提交；有变化时只提交快照 JSON，并让后续构建针对新 commit SHA 运行，避免部署由旧快照构建的产物。此 workflow 尚未实现，不应扩大现有 CI job 权限。

首次启用 Production 快照时，先在 Snow Base Admin 建立只含 `json-datasets:read` scope 的 Production OAuth Client，再把 Client ID 配入 Snow Rests GitHub `production` Environment variable `SNOW_BASE_JSON_DATASETS_CLIENT_ID`，把一次性签发的 Client Secret 配入同一 Environment secret `SNOW_BASE_JSON_DATASETS_CLIENT_SECRET`。Production candidate workflow 会在每次 Vercel build 前向 Snow Base `/api/v1/oauth/token` 申请约 15 分钟的 access token，并只将其注入当前 runner 的 `SNOW_BASE_JSON_DATASETS_TOKEN` 环境变量。不要将这个短期 access token 写入 Vercel 持久环境变量；到期后后续构建会鉴权失败。Vercel Production 仍需配置 `SNOW_RESTS_JSON_DATASETS_REQUIRED=true`、API 数据集根地址、接口聚合 key 和逐数据集私有发布 allowlist。严格模式缺少任何必需项时，构建会在读取数据前失败，避免静默生成空快照。未启用严格模式时，不配置数据集的本地开发和旧部署保持原有兼容行为。

修改映射、数据集内容、接口聚合或访问策略后，应执行一次新的 Snow Rests 构建与部署。Snow Base 不负责触发这一步，也不向 Snow Rests 发送版本通知。

## 当前 API 与兼容路径

- 推荐的新文章批量接口：`POST /api/v1/json-datasets/resources:snapshot`。
- 旧文章专用接口 `POST /api/v1/json-datasets/articles:batch` 继续保留兼容；新消费代码使用通用资源快照接口。
- 当前接口聚合读取仍使用兼容路径 `GET /api/v1/json-datasets/site-bundles/:key`；Admin 页面名称为“接口聚合”。
- Snow Base 的 JSON 数据集外部读取接口属于 Public API；Go Pages 内部共享数据读取则使用受保护 Admin/API 与 Service Binding，不应复制成 Snow Rests 的跨服务直连模式。
