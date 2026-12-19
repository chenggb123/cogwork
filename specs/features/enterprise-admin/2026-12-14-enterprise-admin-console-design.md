# 企业管理端（管理后台 + 自建服务端）设计文档

## 1. 概述

### 1.1 问题/背景

LobsterAI 是 MIT 开源的桌面 Agent，仓库只包含客户端（Electron 桌面端、iOS、Android）、内置 DSH 运行时装配层与两个自研 Cordis Bundle。企业形态所需的一切服务端能力——登录换票、额度、模型代理、商店目录、分享/部署、手机远控——都由未开源的 `lobsterai-server` + Portal 提供，客户端只是消费方：

- 企业身份/额度：`src/main/enterpriseAccount/`、`src/renderer/features/enterpriseAccount/` 只做展示与提示，管理动作（调整额度、购买积分包、进入企业管理）一律 `shell.openExternal` 打开网页。
- 商店/目录：技能商店、套件商店、专家广场、MCP 连接器市场、模型目录，全部是「一个 URL + 固定响应信封」，URL 集中在 `src/main/libs/endpoints.ts`。
- 客户端指向服务端：`getServerApiBaseUrl()` 在打包后恒为有道域名，`LOBSTER_SERVER_BASE_URL` 仅对未打包的 loopback 开发场景生效。

因此「基于本项目做一套企业管理端」= **补一个自建服务端 + 一个独立管理台，并让客户端可被企业配置重定向**。本方案按此边界设计，并满足两条硬约束：

1. **客户端现有功能全部保留**：商店浏览/安装/升级、专家建 Agent、连接器 OAuth、模型选择与额度提示、设置页、定时任务、IM 渠道等行为不变。
2. **DSH 上游升级无缝**：不新增 `scripts/dsh-patches/<version>` 补丁、不改 `vendor/dsh-runtime/`、不动 `dsh-bundles/lobsterai-host/cordis.patch.yml` 的遥测禁用守护；企业能力全部落在 DSH 之上。

### 1.2 目标

| 目标 | 说明 |
|---|---|
| G1 | 平台可私有化：客户端可指向企业自有服务端，SSO 接入企业微信 |
| G2 | 六个管理模块：技能（含套件）、连接器、专家、统一模型、设备注册、认证账号 |
| G3 | 目录内容由管理台运营，客户端商店/专家广场/连接器市场/模型选择器原样可用 |
| G4 | 支持 air-gapped 部署（离线包 + 本地目录源） |
| G5 | DSH 升级只需改版本号并跑仓库既有校验命令，企业改造零冲突 |
| G6 | 本期不做手机远控（`/api/remote/v2/*` 不实现，UI 用 `ui['settings.remoteDevices']=hide` 隐藏） |

### 1.3 参考产品（WorkBuddy 企业控制台）

对标 `https://www.workbuddy.cn/docs/enterprise/225463328430268416`（WorkBuddy Managed Agents 快速入门）与企业控制台管理指南，其信息架构为：

- **AI 资源管理**：技能管理、连接器管理、专家管理、模型管理（另有分类管理）
- **账号与席位**：账号管理（企业微信集成、企业管理员、席位管理、企业管理、飞书集成）、成员黑名单、席位变配
- **安全与运营**：安全管理（IP 白名单、安全中心、客户端安全、AI 安全审计）、日志管理（对话日志）、研效度量
- **能力编排**：Playbook、自定义指令、知识库
- **企业设置**：可见范围设置、基础设置、推送与下发

其策略模型值得直接借用：

| 设计点 | WorkBuddy 做法 | 本项目落地 |
|---|---|---|
| 双层策略 | 「下发策略」（成员能用什么）+「成员自定义」（成员能否自建）两套独立开关 | 服务端 `policy` 表 + `enterprise.json` 的 `ui`/`sync` |
| 策略类型 | 限定（白名单，未列入即不可用）/ 屏蔽（黑名单）/ 默认允许 | 同一套语义，落在服务端并下发到客户端 |
| 优先级 | 屏蔽 > 限定 > 默认允许 | 相同 |
| 分类体系 | 一级分类固定四个（内置 / 企业技能 / SkillHub / 套件），二级分类自建；上传前必须先建分类 | 一级分类沿用客户端现有分区，二级分类由管理台维护 |
| 上架流程 | 上传 → 安全扫描 → 设置下发策略 → 列表可见范围 | 上传 → SHA256/扫描 → 灰度 → 全量 → 回滚 |
| 席位 | 席位管理独立于成员，含黑名单与批量释放 | 成员/席位分表，离职即释放席位并吊销令牌 |

## 2. 用户场景

### 场景 1：新员工入职
**Given** 企业已接入企业微信与自建服务端
**When** 员工首次启动客户端并点击登录，浏览器跳转企业微信扫码
**Then** 服务端签发 `authCode`，客户端换取 token 与企业上下文，60 秒内拿到模型白名单、技能可见范围与个人月度额度

### 场景 2：技能上架与灰度
**Given** 管理员拿到研发团队自研技能 zip
**When** 在「AI 资源管理 → 技能」上传并选择研发部灰度
**Then** 研发部成员的客户端技能商店出现该技能；其他部门看不到；扫描未通过时无法上架

### 场景 3：统一模型治理
**Given** 企业只允许走自建网关的两个模型
**When** 管理员在「模型」里把其他模型设为屏蔽，并给财务部配置限定策略
**Then** 财务部成员的模型选择器只剩白名单模型；越权模型在服务端代理层被拒绝

### 场景 4：额度耗尽
**Given** 成员月度额度用完
**When** 成员发起任务
**Then** 客户端按既有错误码（`41606/41607/41608`）展示阻断文案；普通成员可「申请提高额度」，超管可「调整额度」/「购买团队积分包」

### 场景 5：设备与离职
**Given** 成员离职
**When** 管理员在成员列表点击离职
**Then** 席位释放、令牌吊销、绑定设备解绑，审计留痕；该设备下次心跳返回未授权

### 场景 6：air-gapped 部署
**Given** 客户内网无外网
**When** 客户端只配置内网服务端与内网目录 URL
**Then** 商店、专家、连接器、模型全部来自内网；外部上报与更新检查被 `ui`/`disableUpdate` 关闭

### 场景 7：DSH 升级
**Given** 上游 `@deepseek-ai/dsh` 升到新版本
**When** 改 `package.json` 的 `dsh.version` 并执行 `dsh:runtime:host` → `dsh:runtime:verify` → `dsh:upgrade-check` → `dsh:e2e`
**Then** 全部通过，企业功能零回归（因为企业改造未触碰 DSH 面）

## 3. 功能需求

### FR-1：客户端可被企业配置重定向（本期已实现）

- enterprise manifest 新增 `server.baseUrl` 与 `catalogs.{skills,kits,experts,mcp}`。
- 校验：绝对 http(s)、无凭据、无 hash；`server.baseUrl` 额外不允许 query，允许路径前缀（反代部署）。
- 生效范围：`getServerApiBaseUrl()`、`getSkillStoreUrl()`、`getKitStoreUrl()`、`getExpertStoreUrl()`、`getMcpMarketplaceUrl()`。
- 优先级：开发期 loopback 覆盖 > 企业 `server.baseUrl` > 有道默认。
- 非法值不生效且写警告日志；配置文件移除后自动回退默认。
- iOS / Android 后续复用同一语义（`auth-public` / `LoginProviding` 已预留接缝）。

### FR-2：认证账号管理（企业微信 SSO）

- 浏览器 SSO：`GET {server.baseUrl}/login`，企业微信扫码或网页授权，回调 loopback `?code=`。
- `POST /api/auth/exchange`：`{authCode}` → `{accessToken, refreshToken, user, quota}`，并联动企业上下文。
- `POST /api/auth/refresh`：刷新令牌；吊销后返回终态失败。
- 成员生命周期：邀请、离职、超管移交、部门调整、成员黑名单。
- 席位：席位池、分配、释放、批量释放、席位变配与导出。
- 会话：令牌吊销 + 单点登出；登录事件审计（IP、UA、设备、时间、结果）。
- 管理端可见：登录审计、在线会话、异常登录告警。

### FR-3：技能商店（含套件）

- 上传技能 zip，服务端计算 SHA256 并做安全扫描（口径对齐 `src/main/libs/skillSecurity/skillSecurityScanner.ts`），未通过不可上架。
- 元数据：中英双语 `name`/`description`、`icon`、`tags`、`displayName`、来源（作者/仓库）、版本。
- 策略：下发（限定/屏蔽）与「成员自定义技能」开关，优先级 屏蔽 > 限定 > 允许。
- 分类：二级分类由管理台维护，上传前必须先有分类（与 WorkBuddy 一致）。
- 灰度：按部门/成员名单逐步放量，可回滚到上一版本。
- 对外目录：`GET /catalog/skills` 返回 `{data:{value:{marketplace,marketTags,localSkill}}}`；zip 必须 HTTPS 且以 `.zip` 结尾。
- 可信直通：客户端 `src/main/skills/marketplaceTrust.ts` 目前把可信域名硬编码为有道/网易 CDN；企业域名属"不可信源"，仍可安装但会走安全扫描。若需可信快速路径，需把域名白名单改为可配置（见 FR-9 补丁预算）。

### FR-4：连接器商店（MCP）

- 连接器注册：`stdio`（本地进程）与远程（`Streamable HTTP`/`SSE`）、OAuth 元数据、图标、说明、风险等级、可用工具清单。
- 企业统一 OAuth client 托管，成员不持有长期密钥（对齐 WorkBuddy「凭证管理」思路）。
- 可见范围：全员/部门/名单；下架后新授权立即禁止，已授权给宽限期。
- 健康检查：定时连通性探测与失败告警。
- 对外目录：`GET /catalog/mcp` 返回 `{data:{value}}`；OAuth 回调 `/api/connectors/{provider}/oauth/sessions`。

### FR-5：专家管理

- 专家 = 客户端 `PresetAgent`（`src/shared/agent/presets.ts:21`）：`name/nameEn`、`icon`、`description/descriptionEn`、`identity`、`systemPrompt`、`skillIds`、`hostCapabilities`、`category`、`tags`、`starterPrompts`。
- 形态：专家 / 专家团（对应客户端多 Agent 与子 Agent 委派）。
- 绑定技能时校验引用（引用的技能必须已上架且可见，避免成员拿到空技能专家）。
- 列表字段对齐 WorkBuddy：专家、形态、类型（企业自建/内置市场）、职业、分类、归属、版本、状态、可见范围、启用。
- 对外目录：`/catalog/experts/manifest.json` → `{schemaVersion,version,catalogUrl,sha256}`，再取 catalog。**必须直出 200、不跟随 302、sha256 正确、< 4MB**（`src/main/libs/expertStore.ts` 不跟随重定向）。

### FR-6：统一模型管理

- Provider：OpenAI / Anthropic / Gemini / 自建 / 本地（vLLM、Ollama、LM Studio），含 `baseUrl` 与密钥 Vault。
- 模型目录字段严格对齐 `LobsterProviderModelConfig`（`src/main/libs/dsh/dshProviderSync.ts:56`）：`apiFormat`、`baseUrl`、`supportsImage`、`supportsThinking`、`contextWindow(s)`、`contextWindowDefault`、`maxTokens`、`reasoning`、`thinkingConfig`、`requestCapabilities`。
- 虚拟模型路由：`/api/models/{id}/resolve` 实现别名 → 真实后端，支持按部门/权重多目标与降级。
- 策略：限定/屏蔽 + 作用范围 + 「成员自定义模型」开关（允许所有 / 限定 / 屏蔽 / 禁止所有）。
- 对外契约：`GET /api/models/available`、`GET /api/models/{id}/resolve`、`POST /api/proxy/v1/chat/completions`、`POST /api/proxy/v1/messages`。
- 客户端零改动（这是六个模块里唯一不需要补丁的）。

### FR-7：设备注册信息

- 不做手机远控，因此不实现 `/api/remote/v2/*`；改为轻量企业设备注册：
  - `POST /api/enterprise/devices/heartbeat`，客户端启动 + 每 5 分钟上报 `installationId`、主机名、平台、架构、客户端版本、DSH 版本、已装插件/技能摘要；管理员批量更新请求会随心跳返回目标版本，客户端收到后立即检查并下载更新。
  - 服务端返回 `{status, policyVersion}`，`status=revoked` 时客户端清理企业态。
- 管理端：设备清单（成员、主机名、平台、版本、最后在线、状态）、版本分布、单设备解绑、异常告警（长期未更新、未知版本、越权登录）。
- 客户端补丁：新增 `src/main/enterpriseDevice/`（约 150 行），复用 `installation_uuid`（`main.ts:2827`）。

### FR-8：策略中心与 air-gapped

- 在线通道（需补丁）：`GET /api/enterprise/policy`，返回与 `--config` 包同构的 managed 字段。
- 离线通道（已支持）：管理台生成 `enterprise.json` + 资源包，由 MDM/脚本分发到 `userData/enterprise-config/`。
- 已支持的 managed 面：`ui.{login,skills,sites,'settings.remoteDevices','settings.cloudSync','settings.<tab>'}`（`hide/disable/readonly`）、`disableUpdate`、`disableDefenderExclusion`、`autoAcceptPrivacy`、`sync.{openclaw,skills,agents,mcp,plugins}`。
- air-gapped：技能/套件/专家提供离线包导出与导入；连接器市场支持本地文件源（客户端已有 `LOBSTERAI_MCP_MARKETPLACE_FILE` 先例，可推广为 `catalogs.mcp` 指向内网静态 JSON）。

### FR-9：DSH 无缝升级约束

红线（CI 门禁）：

```bash
git diff --name-only origin/main...HEAD \
  | grep -E '^(vendor/dsh-runtime/|scripts/dsh-patches/|dsh-bundles/[^/]+/cordis\.patch\.yml)' \
  && { echo "ERROR: 改动触及 DSH 面，需例外审批"; exit 1; } || true
```

补丁预算（目标 ≤ 5 处、≤ 600 行）：

| # | 文件 | 内容 | 状态 |
|---|---|---|---|
| 1 | `src/main/libs/endpoints.ts` + 新增 `enterpriseEndpoints.ts` | baseUrl 与 4 个目录 URL 企业配置化 | 已实现 |
| 2 | `src/main/libs/enterpriseConfigSync.ts` | manifest 增加 `server` / `catalogs` 并校验落库 | 已实现 |
| 3 | `src/main/skills/marketplaceTrust.ts` | 可信域名改为可配置（manifest `trustedSkillDomains`，宿默认域名始终保留） | 已实现 |
| 4 | 新增 `src/main/libs/enterprisePolicy.ts` | 启动拉策略并写 managed 字段 | 待做 |
| 4 | `src/main/libs/{endpoints,enterpriseEndpoints,enterpriseConfigSync}.ts` | manifest `update.{feedUrl,manualFeedUrl}` 接管更新检查 | 已实现 |
| 5 | 新增 `src/main/enterpriseDevice/` | 设备心跳上报（启动 + 每 5 分钟，支持管理员下发批量更新；被吊销即清理本地会话） | 已实现（审计上报仍待做） |

不触碰清单：`scripts/dsh-patches/<version>/**`、`vendor/dsh-runtime/**`、`dsh-bundles/lobsterai-host/cordis.patch.yml` 的 `DSH_REQUIRED_DISABLED_TELEMETRY_IDS`、`src/main/libs/dsh/dshRuntimeAdapter.ts`（大文件，若必须改动先按 AGENTS.md 提抽取）、`dshProviderSync.ts` 语义。

## 4. 实现方案

### 4.1 分层

```
客户端（fork，MIT）
  ├── src/main/libs/enterpriseEndpoints.ts   纯逻辑：URL 归一化、优先级解析（已实现）
  ├── src/main/libs/endpoints.ts             端点 getter 读取企业覆盖（已实现）
  ├── src/main/libs/enterpriseConfigSync.ts  manifest 校验 + 落库 + 刷新（已实现）
  ├── src/main/main.ts                       启动与清理时刷新企业端点（已实现）
  ├── src/main/libs/enterprisePolicy.ts      策略拉取（待做）
  └── src/main/enterpriseDevice/ + enterpriseAudit/（待做）

Enterprise Server（自建，独立仓库）
  ├── auth       /login（企业微信 SSO）、/api/auth/exchange、/api/auth/refresh
  ├── identity   OIDC/SAML + 企业微信通讯录同步（SCIM 可后置）
  ├── quota      /api/user/quota、/api/enterprise/context、/api/enterprise/{id}/quota-requests
  ├── model      /api/models/available、/api/models/{id}/resolve、/api/proxy/v1/*
  ├── catalog    /catalog/skills、/catalog/kits、/catalog/experts/*、/catalog/mcp
  ├── usage      /api/usage/llm-traces、/api/usage/session-metadata
  ├── policy     /api/enterprise/policy
  ├── device     /api/enterprise/devices/heartbeat
  └── audit      /api/enterprise/audit

Admin Console（独立 Web，走 admin API，不直接读业务库）
  账号与席位 / AI 资源管理（技能·套件·连接器·专家·模型）/ 分类管理 /
  设备 / 用量与研效度量 / 审计与日志 / 策略中心（生成 enterprise.json）/ 设置
```

### 4.2 企业配置格式（本期实现）

```json
{
  "version": "2026-12-14.1",
  "name": "corp-lobster",
  "server": { "baseUrl": "https://lobster.corp.example.com" },
  "trustedSkillDomains": ["cdn.corp.example.com"],
  "update": { "feedUrl": "https://lobster.corp.example.com/updates/latest" },
  "catalogs": {
    "skills": "https://cdn.corp.example.com/catalog/skills.json",
    "kits": "https://cdn.corp.example.com/catalog/kits.json",
    "experts": "https://cdn.corp.example.com/catalog/experts/manifest.json",
    "mcp": "https://cdn.corp.example.com/catalog/mcp.json"
  },
  "ui": {
    "login": "hide",
    "skills": "readonly",
    "settings.remoteDevices": "hide",
    "settings.cloudSync": "hide"
  },
  "disableUpdate": true,
  "autoAcceptPrivacy": true,
  "sync": { "openclaw": true, "skills": "merge", "agents": false, "mcp": "merge" }
}
```

校验与生效规则：

- `server.baseUrl`：绝对 http(s)、无凭据、无 query、无 hash，允许路径前缀；末尾斜杠被去除。
- `catalogs.*`：绝对 http(s)、无凭据、无 hash，允许 query。
- `trustedSkillDomains`：裸小写主机名数组（无 scheme/端口/路径/通配符），命中者其 HTTPS `.zip` 技能包可跳过客户端静态扫描；官方默认域名不会被替换掉。
- 任一项非法：丢弃该项、`console.warn` 说明，其余项照常生效，未覆盖项继续使用默认端点。
- 落库：`store.set('enterprise_config', manifest)` 只存校验后的值；随后 `refreshEnterpriseEndpoints(store)` 立即生效（热更新也走同一路径）。
- 启动顺序：`initStore()` → `refreshEndpointsTestMode` → `refreshEnterpriseEndpoints`（读上一次持久化值）→ enterprise config sync（覆盖并再次刷新）→ 无配置包时删除 `enterprise_config` 并再刷新。

### 4.3 目录契约（客户端既有解析逻辑，服务端照抄信封）

| 目录 | 客户端解析位置 | 信封 | 安装/生效 |
|---|---|---|---|
| 技能 | `src/renderer/services/skill.ts` (`data.value.marketplace`) | `{data:{value:{marketplace,marketTags,localSkill}}}` | `skills:download` → 扫描 → 安装 |
| 套件 | `src/renderer/services/kit.ts` (`data.value.kits`) | 同上，`value.kits[]` 含 `skills.bundle` | `kits:install` |
| 专家 | `src/main/libs/expertStore.ts` | manifest + catalog（sha256 校验、不跟随 302） | 一键建 Agent |
| 连接器 | `src/main/ipcHandlers/mcp/handlers.ts:824` | `{data:{value}}` | 添加 → OAuth → 工具筛选 |
| 模型 | `startupCacheWarmup.ts`、`modelPresets.ts` | `{code:0,message,data}` | DSH provider 同步 |

## 5. 边界情况

| 场景 | 处理方式 |
|---|---|
| manifest 里 `catalogs.skills` 非法 | 丢弃该项 + 警告，技能商店回退有道默认 |
| 企业服务端不可达 | 各端点失败按既有降级路径处理（商店离线兜底、专家用缓存目录、额度用缓存值），不阻塞启动 |
| 企业域名不在可信 CDN 白名单 | 技能仍可安装，但走安全扫描；需可信直通时改白名单（补丁 3） |
| 专家 manifest 302 跳转 | 客户端拉取失败 → 走缓存；服务端必须直出 200 |
| 配置包被移除 | 启动时删除 `enterprise_config` 并刷新端点，回退默认 |
| 开发期同时配置 loopback 覆盖与企业 baseUrl | loopback 覆盖优先，便于本地联调 |
| 企业只配目录不配服务端 | 支持：商店来自企业，登录/额度/模型仍走默认服务端 |
| 企业只配服务端不配目录 | 支持：商店仍来自默认目录，模型/额度来自企业服务端 |
| 令牌吊销后仍有心跳 | 心跳返回 `revoked`，客户端清理企业态并提示重新登录 |
| air-gapped 且证书自签 | 需在客户端信任链中预置企业 CA（打包期处理），文档标注 |

## 6. 涉及文件

已修改（本期）：

- `src/main/libs/enterpriseEndpoints.ts`（新增）：URL 归一化、manifest 校验、优先级解析
- `src/main/libs/enterpriseEndpoints.test.ts`（新增）：14 个用例
- `src/main/libs/endpoints.ts`：`refreshEnterpriseEndpoints`、`getEnterpriseEndpointOverrides`，baseUrl 与四个目录 getter 读企业覆盖
- `src/main/libs/enterpriseConfigSync.ts`：`EnterpriseManifest.server` / `.catalogs` 类型，校验 + 落库 + 刷新
- `src/main/libs/enterpriseConfigSync.test.ts`：新增 2 个用例（落库路由、清除回退）
- `src/main/main.ts`：启动与配置包移除时刷新企业端点

待修改（后续阶段）：

- `src/main/skills/marketplaceTrust.ts`（可信域名可配置）
- `src/main/libs/enterprisePolicy.ts`、`src/main/enterpriseDevice/`、`src/main/enterpriseAudit/`（新增）
- `src/renderer/services/endpoints.ts`（企业 Portal/管理台入口 URL，配合账号菜单「调整额度/进入企业管理」）
- `apps/ios`（`LoginProviding` 实现）、`apps/android`（`auth-public` 实现）

不改动：`scripts/dsh-patches/**`、`vendor/dsh-runtime/**`、`dsh-bundles/**`、`src/main/libs/dsh/**`。

## 6.1 客户端改动（已落地）

| 文件 | 改动 |
|---|---|
| `src/main/libs/endpoints.ts` | 企业端点覆盖缓存 + 可信域名应用/复位 |
| `src/main/libs/enterpriseEndpoints.ts` | URL 归一化、manifest 校验（含 `trustedSkillDomains`）、优先级解析 |
| `src/main/libs/enterpriseConfigSync.ts` | `server` / `catalogs` / `trustedSkillDomains` 校验后落库并刷新 |
| `src/main/skills/marketplaceTrust.ts` | 可信域名可配置，官方默认常量始终保留 |
| `src/main/enterpriseDevice/deviceReporter.ts` | 设备心跳（单飞、每 tick 重读 auth/配置、吊销回调） |
| `src/main/main.ts` | 启动时启动继电器；吊销时清理企业会话与令牌 |

验证：`npx tsc --noEmit`、`npm run compile:electron`、改动文件 ESLint 全绿；新增 22 个单测；
全量 `npm test` 失败文件集合与改造前一致（均为 Windows 符号链接/临时目录类环境失败）。

## 7. 验收标准

- [x] 企业 manifest 配置 `server.baseUrl` 后，`getServerApiBaseUrl()` 在打包态返回企业地址（开发 loopback 覆盖除外）
- [x] 配置 `catalogs.skills` 后，技能商店 getter 返回企业 URL；未配置的目录保持默认
- [x] 非法 URL 被丢弃且不影响其他项，日志可定位到具体字段
- [x] 配置包移除后端点回退默认
- [x] `npx tsc --noEmit`、`npm run compile:electron` 无错误
- [x] `npx vitest run src/main/libs/enterpriseEndpoints.test.ts src/main/libs/enterpriseConfigSync.test.ts` 全绿
- [x] 改动文件 ESLint（CI 口径）0 error / 0 warning
- [ ] 桌面端手工验证：装企业配置包 → 登录走企业 SSO、技能商店显示企业目录、模型白名单生效（S1 联调阶段）
- [ ] DSH 升级演练：改 `dsh.version` → 3 条校验命令通过，企业功能零回归（S1 联调阶段）
- [ ] iOS/Android 指向企业后端并通过 `apps/{ios,android}/scripts/audit_open_source.sh`（S4）
