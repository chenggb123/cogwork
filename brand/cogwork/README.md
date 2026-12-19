# Cogwork 标识资产

Cogwork 的图形标来自**福康智擎（Cogengine）标识真源**：齿圈 + 转子 + 核心。
本目录只做派生（尺寸、底色、单色、应用图标与字标组合），**不重绘标识外形**；要改几何请改真源，然后重跑本目录的构建脚本。

- 几何真源：`cogengine-pydantic/docs/logo-kit/svg/`（`cogengine-mark.svg`、`-simplified`、`-mono`、`-white`、`-navy`、`-maskable`）
- 真源规则：见该套件的 `README.md` 与其引用的 `brand-logo.md`

## 目录

| 路径 | 内容 |
|---|---|
| `svg/cogwork-mark.svg` | 完整彩色标（齿圈 + 转子 + 核心），透明底 |
| `svg/cogwork-mark-simplified.svg` | 简化形态（齿圈 + 核心，丢转子），**只用于 ≤24px** |
| `svg/cogwork-mark-mono.svg` | 单色（`currentColor`，内联用） |
| `svg/cogwork-mark-white.svg` | 反白（深底压标） |
| `svg/cogwork-mark-navy.svg` | 深蓝单色（单色印刷，`#16324F`） |
| `svg/cogwork-tray-template.svg` | 托盘模板图（纯黑 + alpha，macOS 菜单栏） |
| `svg/cogwork-app-tile.svg` | 应用图标：满版海军蓝 + 反白标，内容 78% |
| `svg/cogwork-app-tile-small.svg` | 小尺寸应用图标：满版海军蓝 + 反白简化标，内容 86% |
| `svg/cogwork-app-tile-rounded.svg` | UI / 应用统一圆角标：深蓝圆角底 + 反白标，四周留白 28% |
| `svg/cogwork-app-tile-rounded-small.svg` | ≤24px 统一圆角标：深蓝圆角底 + 反白简化标 |
| `svg/cogwork-lockup-light.svg` | 横版组合（深色字，浅底） |
| `svg/cogwork-lockup-dark.svg` | 横版组合（浅色字，深底） |
| `svg/cogwork-lockup-zh-light.svg` / `-dark.svg` | 中英并列组合：Cogwork ｜ 智擎 |
| `png/` | 由脚本生成的交付图（`mark-*`、`app-icon-*`、`lockup-*`、`tray-*`、`preview.png` 一览图） |
| `tools/build.cjs` | 生成脚本：SVG 派生 + PNG + `.ico` / `.icns` 打容器 |

## 怎么选文件

| 场景 | 用哪个 |
|---|---|
| 应用内联、跟随主题色 | `svg/cogwork-mark-mono.svg` |
| 文档 / PPT / 对外材料（透明） | `svg/cogwork-mark.svg` 或 `png/mark-512.png` |
| 深底或深色照片上压标 | `svg/cogwork-mark-white.svg` |
| 浅底文档要白底图 | `png/mark-512.png` 叠白底导出 |
| ≤ 24px（favicon、托盘、小图标） | `svg/cogwork-mark-simplified.svg` |
| 系统应用图标（mac / win / linux） | `svg/cogwork-app-tile-rounded.svg`（16/24 用 `-small`） |
| 横版组合（官网、页头、封面） | `svg/cogwork-lockup-light.svg` / `-dark.svg` |

## 颜色

| 角色 | 值 |
|---|---|
| 品牌海军蓝（底 / 主色） | `#005587` |
| 齿圈渐变 | `#005587` → `#0A6FA8` → `#3AA6D8` |
| 转子 / 核心 | `#EF4B33` → `#B0190F`，核心实色 `#DA291C` |
| 深色底文字 | `#EAF0F8` |

## 已接入的位置

| 文件 | 内容 |
|---|---|
| `public/logo.png` | 1024 圆角品牌标（应用内各处 `<img src="logo.png">`） |
| `public/logo-dark.png` | 1024 圆角品牌标，供旧深色主题规则兼容 |
| `build/icons/png/*.png` | 16…1024，圆角海军蓝应用图标 |
| `build/icons/win/icon.ico` | 16/24/32/48/64/128/256 |
| `build/icons/mac/icon.icns` | 32…1024（含 retina 项） |
| `resources/tray/tray-icon.png` | 48，简化彩标（非 mac） |
| `resources/tray/tray-icon-mac.png` / `@2x` | 22 / 44，**纯黑模板图**（`setTemplateImage(true)`，系统按明暗菜单栏着色） |
| `resources/tray/tray-icon.ico` | 16/24/32/48 |

## 重新生成

```bash
npm i --no-save sharp
node brand/cogwork/tools/build.cjs
```

脚本会断言每个容器的尺寸项齐全，并覆盖上表的全部文件。

## 未做 / 待定

- **字标未字形化**：`cogwork-lockup-*.svg` 里的 “Cogwork” 用 `<text>` + UI 字体栈（Inter → SF Pro Display → Segoe UI）。印刷或对外正式物料请先转曲；真源套件也没有做字标，若要做正式字标建议与 Cogengine 的中英字标一起设计。
- **深色主题已处理**：`.dark img[src$='logo.png']` 用 CSS `content: url('/logo-dark.png')` 换成反白标，覆盖全部既有 `<img src="logo.png">`（含运行时赋值的 `<img>`），无需改组件。
- **macOS 托盘已改为模板图**：纯黑 + alpha，`setTemplateImage(true)`，明暗菜单栏都由系统着色。
- **中文并列**：采用「Cogwork ｜ 智擎」，英文为主字标、智擎作次级标并分离色（`#005587` / 深色版 `#7FB6D9`）。
- **内部标识保留 LobsterAI**：`APP_NAME`、`appId`（`com.lobsterai.app`）、userData 目录、`lobsterai.sqlite`、协议 `lobsterai://`、模型 ID（`lobsterai-server/*`）均未改名，避免孤儿用户数据与断更。对外显示名改为 `Cogwork`（`APP_DISPLAY_NAME` + `electron-builder.json` 的 `productName`/`executableName`）。
