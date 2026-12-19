# 企业资源模板与本地实例设计文档

## 1. 概述

### 1.1 背景

企业广场目前承担“配置下发 + 目录展示”两种职责：

- 管理端 `catalog_skills / catalog_kits / catalog_connectors / catalog_experts` 是可变的目录行；
- 桌面端通过 `enterpriseConfigSync` 兼容旧的企业配置包复制流程，同时从 `/catalog/*`
  拉取目录；
- 技能版本来自 `SKILL.md` frontmatter，连接器配置保存在本地
  `mcp_servers`，智能体保存在本地 `agents`；本地实例没有统一的来源模板、
  来源版本、本地修改标记和回滚记录。

这套结构会带来四个问题：企业无法追踪一个已发布版本的不可变快照；
客户端无法区分“广场模板”和“本地副本”；企业策略（最低版本、禁用版本、
是否允许本地修改）没有统一下发位置；连接器缺少明确的凭据归属声明。

### 1.2 目标

1. 企业广场只发布不可变模板版本；管理端管模板与策略，不管员工本地实例。
2. 桌面端安装后生成“本地实例”，记录来源模板、来源版本、本地版本、校验和、
   是否本地修改、更新与回滚状态。
3. 个人自建连接器和个人授权默认完全本地保存、本地执行；企业/平台授权
   由服务端 Gateway 执行，桌面端只持有短期凭证。
4. 智能体广场只放只读模板；安装后生成本地智能体副本，员工可本地修改，
   不回写广场。
5. 不修改 DSH 核心，只通过现有适配器、host bundle 和标准技能/配置目录接入。

### 1.3 非目标

- 管理端不查看或修改员工本地智能体、本地技能内容和个人连接器凭证。
- 不把员工本地修改同步回企业广场。
- 不在本阶段引入新的 DSH 核心补丁。

## 2. 现状调研结论

### 2.1 服务端（`cogwork-server`）

- 目录数据位于单表格：
  `catalog_skills / catalog_kits / catalog_connectors / catalog_experts`，
  使用 `version` 与 `status` 字段，没有不可变版本历史表。
- 已有基础能力可以直接复用：
  - 资源包扫描：`src/resources/packageScanner.ts`、`packageScanJobs.ts`；
  - 资源包签名：`packageSignature.ts`、`packageSigningKeyStore.ts`；
  - 外部更新源：`src/resources/externalUpdates.ts`（迁移 `107`）；
  - 安装策略：`093_skill_installation_policy.sql`、`094_kit_installation_policy.sql`；
  - 连接器 Gateway 与 Token：`src/connectors/gatewayTokens.ts`、
    `src/routes/connectorGateway.ts`；
  - OAuth 托管：`src/connectors/oauthTokenBroker.ts`、`src/routes/adminConnectorOAuthBroker.ts`；
  - 可见范围：`resource_visibility_rules`、`resource_visibility_modes`、迁移 `102/105`。
- 已落地的第一阶段扩展（迁移 `108_template_version_history.sql`）：
  - `catalog_template_versions` 保存发布内容快照、SHA-256、发布人与撤回信息；
  - 目录表新增 `min_client_version`、`blocked_versions`、`allow_local_modify`；
  - 连接器新增 `credential_owner`（`member | enterprise | platform | none`）与
    `auth_modes`。

### 2.2 桌面端（`lobsterai`）

- 企业目录地址由 `src/main/libs/endpoints.ts` 统一生成，指向
  `/catalog/skills`、`/catalog/kits`、`/catalog/mcp`、`/catalog/experts/manifest.json`。
- `src/main/libs/enterpriseConfigSync.ts` 仍保留旧配置包复制逻辑
  （`syncSkills` 支持 merge/overwrite）。新流程必须改为模板安装，
  旧逻辑只做兼容读取和一次性迁移。
- 技能由 `src/main/skills/skillManager.ts` 管理，文件落在用户目录的
  `SKILLs/`，版本读取自 frontmatter；目前没有统一本地实例记录。
- MCP 服务器保存在 SQLite `mcp_servers` 表；本地连接器授权与运行时配置
  已具备，不需要改变个人连接器的默认本地行为。
- 智能体保存在 SQLite `agents` 表，已有 `source`、`preset_id` 等字段，可扩展
  模板来源与本地版本字段。
- DSH 接入点保持为 `src/main/libs/agentEngine/dshRuntimeAdapter.ts` 与
  `dsh-bundles/lobsterai-host/`；方案不需要修改 `vendor/dsh-runtime/` 或新增
  `scripts/dsh-patches/<version>/` 补丁。

## 3. 架构

| 层 | 归属 | 职责 |
|---|---|---|
| 控制面 | 管理端/服务端 | 模板、不可变版本、签名、扫描、可见范围、安装策略、撤回、企业凭据托管、Gateway、审计汇总 |
| 安装面 | 桌面端本地 | 本地实例表、安装/卸载、本地版本、本地修改、回滚、差异展示、离线可用 |
| 执行面 | 桌面端 + 平台 | 智能体循环、文件、CLI、本地 MCP 本地执行；模型、企业连接器、知识库、计量审计走平台 |
| 凭据面 | 按 `credentialOwner` 划分 | `member` 本地密钥链；`enterprise` 企业保险库 + Gateway；`platform` 平台内置；`none` 免授权 |

## 4. 数据模型

### 4.1 服务端不可变版本

```text
catalog_template_versions
- id, org_id, resource_kind(skill|kit|connector|expert), resource_id
- version, snapshot_json, content_sha256
- created_by, created_at
- revoked_at, revoked_by, revoke_reason
```

目录行是“当前发布指针”；每次发布/更新都会记录内容寻址快照。连接器快照
会对 `transport_json` / `oauth_json` 中的密钥字段脱敏，不把明文写入历史。

### 4.2 模板策略

四类目录表均包含：

- `min_client_version`
- `blocked_versions`
- `allow_local_modify`

连接器额外包含：

- `credential_owner`：`member | enterprise | platform | none`，默认 `member`
- `auth_modes`：如 `oauth2`、`api_key`、`app_credentials`、`none`

### 4.3 桌面端本地实例

```text
local_resource_instances
- kind(skill|kit|connector|agent), id
- template_id, template_version, installed_version, available_version
- previous_version, previous_install_path
- local_revision, content_hash, install_path
- local_modified, enabled, status
- credential_owner, auth_mode, credential_ref, gateway_connection_id
- min_client_version, blocked_versions_json, allow_local_modify
- last_checked_at, installed_at, updated_at
```

## 5. 实施阶段

1. **Phase 0（已完成）**：现状盘点与本设计文档。
2. **Phase 1（已完成）**：服务端模板版本历史、策略字段、管理端版本/撤回/策略 API、
   目录契约扩展与回归测试。
3. **Phase 2（核心已完成）**：桌面端本地实例存储、安装/升级/删除/启停接线与 IPC
   查询；更新回滚与本地修改保护已具备。
4. **Phase 3（核心已完成）**：目录策略消费与安装/升级拦截（禁用版本、最低客户端版本、
   禁止本地修改）；旧 `enterpriseConfigSync` 已改为只补缺失、不覆盖本地内容的兼容合并。
5. **Phase 4（核心已完成）**：连接器凭据归属路由落库到本地实例；个人连接器保持
   本地凭据，企业/平台连接器标记为 Gateway 路由；服务端回填 gateway/OAuth broker
   连接器的企业归属。
6. **Phase 5（进行中）**：智能体模板 → 本地副本、修改保护与本地实例记录已接入；
   `agent-creator` 对话创建与 `agent-profile-<id>` 仍需补齐。
7. **Phase 6（待完成）**：策略下发已覆盖版本禁用/最低版本/禁止修改；最小化审计
   与离线策略缓存仍待补齐。
8. **Phase 7（进行中）**：管理后台已拆分独立“智能体”入口并统一“智能体”文案；
   桌面端连接器/技能/智能体卡片已接入本地状态标识，更新/回滚按钮仍需补齐。
9. **Phase 8**：全量回归、灰度与旧同步路径下线。

## 6. 边界情况

| 场景 | 处理方式 |
|---|---|
| 更新时本地实例已修改 | 展示差异，由员工选择保留、覆盖或新建副本，不静默覆盖 |
| 企业撤回当前版本 | 本地停止启用并提示原因，保留本地数据 |
| 企业设置最低客户端版本 | 低于要求的客户端只展示提示、不执行安装/升级 |
| 个人连接器配置 | 凭证保存在本地，管理端只能看到聚合状态，不能读取密钥 |
| 企业授权连接器 | 服务端保管凭证，客户端仅拿短期绑定 Token |
| 离线 | 已安装的本地资源继续可用；企业网关类能力提示需联网 |
| 旧客户端 | 继续读取旧目录字段，新字段为向后兼容的可选扩展 |

## 7. 2026-12-17 修订落地状态

本阶段把方案收口为“企业受管默认 + 个人/商店双来源 + 安全检测 + 提交审批 + 插件随包发布”：

- **企业受管权限默认值**：`customModelManagement`、`customMcpManagement`、`highRiskSkillInstall`、`pluginInstall` 在服务端和桌面端默认关闭，可由企业/部门/成员规则显式放开；`dshPlugins` 默认启用并可由策略关闭。
- **客户端插件中心收敛**：企业账号下不展示 Settings → 插件管理；主进程同时拒绝动态安装、更新、卸载与启停。`dshPlugins=false` 时隐藏侧栏中随包发布的插件面板。个人模式保留现有插件能力。
- **本地技能实例**：`local_resource_instances` 新增 `origin(builtin|store|personal)`、`forked_from_store_id`、`base_store_version`、`security_status` 及报告存储；旧数据按 `template_id` 自动回填。
- **写时分离**：目录内容哈希变化时，商店技能自动转成个人技能并保留来源商店 ID 与基线版本；本地修订号递增，界面显示 `商店版本+local.N`。更新包含本地修改的商店技能前必须明确确认覆盖。
- **安全状态**：个人技能创建/修改后自动重新扫描，结果落为 `pending/safe/warning/blocked`；高风险技能被拦截并自动停用，侧栏/卡片展示来源与安全标识。
- **提交与审批**：个人技能可排除 `.env`、token、账号配置、依赖和缓存后打成 ZIP 提交；服务端强制复扫、冻结哈希并写入 `skill_submissions`（迁移 109）。更新类提交会在提交时与当前生效商店包比较，冻结文件级 diff（新增/修改/删除/未变化）与能力级 diff 到 `diff_json`（迁移 111），后台审批页直接展示基线版本与变化统计。管理后台新增“技能提交”页面，可审批为原技能的新不可变版本或独立新技能，同步写入 `resource_packages`、目录表与 `catalog_template_versions`；拒绝时保留本地技能并展示原因。
- **不再实现回滚**：按简化决策移除真实文件快照与版本回退要求，更新只保留“确认覆盖本地修改后升级到新版”的单一路径。
- **审批后续联动**：桌面端读取提交状态后，会把本地修订号仍与提交快照一致的个人派生实例自动转回商店实例，并对新近的通过/拒绝结果做去重提示；技能包卡片聚合显示“包含个人修改”。
- **插件级策略**：新增 `dsh_plugin_policies`（迁移 110）与“内置插件”管理页，可按插件 ID 配置启用状态与最低客户端版本；客户端加载插件列表时按策略过滤，版本不足的客户端不会启用对应插件。插件包本身仍随应用发布，不提供服务端分发。

审计与离线能力说明：企业策略上下文已在本地 SQLite 持久化，可离线沿用最近一次下发值；资源用量与安全事件上报器均已具备本地持久化队列、账号隔离、失效清理与指数退避重试（`resourceUsageReporter` / `securityEventReporter` 定向测试覆盖）。

仍待发布流程执行：

- Electron 实机页面的人工视觉走查与签名安装包的灰度发布验证（自动化类型检查、单元/集成、全量回归及生产构建均已通过）。
