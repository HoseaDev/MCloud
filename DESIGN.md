# Design System — SoloCloud

> 一句话灵魂：**"像家一样安心、清爽、安静的私有云。"**
> 每一个设计决策都为这件事服务。这是后续 UI 重写（React 前端）的唯一设计依据。

## Product Context
- **What this is:** 个人自托管云存储系统 —— 文件管理、笔记、"随心记录"（类聊天的时间流个人记录）、多云存储后端。
- **Who it's for:** 单人自用。不是团队/企业协作工具。
- **Space/industry:** 个人云存储。同类参考：Dropbox、iCloud、Notion、pCloud。
- **Project type:** Web app（Flask JSON API 后端 + 计划中的 React SPA 前端）。
- **关键洞察（EUREKA）:** 所有云存储对手都在为"团队和采购决策者"做设计（企业蓝、用户数、安全徽章）。SoloCloud 是明确的单人、自托管、私有云，应该像一个**安静的私人房间**，而非云产品发布页。"随心记录"是近乎私人日志的差异化功能，整套设计因此偏暖、偏安静、偏个人。

## Aesthetic Direction
- **Direction:** 暖调极简 / 安静（Warm Minimal · Calm）。
- **Decoration level:** 极简偏克制 —— 柔和阴影 + 暖色表面，几乎不用多余图形，靠字体和留白主导。
- **Mood:** 安静、克制、有温度。打开就像回到自己的私人空间，不被打扰、一切顺手。
- **Reference sites:** https://www.dropbox.com（文件网格 + 单一强调色）、iCloud（极致安静与留白）、https://www.notion.com（左侧栏 App chrome）。

## Typography
- **Display/Hero:** Fraunces（暖、有个性的现代衬线）— 给私人空间感与"日志"气质，是跳出"企业云"套路的关键。**仅用于标题/Hero，不进正文与数据。**
- **Body:** Geist — 干净现代，可读性高，UI 默认字体。
- **UI/Labels:** 同 Body（Geist）。
- **Data/Tables:** Geist + `font-variant-numeric: tabular-nums`（文件大小、日期、空间用量必须等宽对齐）。
- **Code/路径/分享 token:** JetBrains Mono。
- **Loading:** Google Fonts —
  `https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=Geist:wght@400;450;500;600&family=JetBrains+Mono:wght@400;500&display=swap`
- **Scale (rem, 1rem=16px):** xs 12 / sm 13.5 / base 15 / lg 18 / xl 21 / 2xl 26 / 3xl 30 / hero 38–40。标题字重 600，正文 400–450。

## Color
- **Approach:** 克制（restrained）—— 暖中性画布 + 单一强调色。绿色只用于主要动作，越克制越高级。
- **Primary (Accent):** `#2F6B57` 深常青绿 — 主按钮、激活态、链接。按下态 `#25563F`，浅强调底 `#E8F0EB`。
- **Canvas:** `#FAF8F4`（暖白，页面底色）。
- **Surface:** `#FFFFFF` / 次级表面 `#F4F1EB`。
- **Ink (正文):** `#1C1B19`（暖近黑）。**Muted:** `#6B675F`。**Line/描边:** `#E9E4DA`。
- **Semantic:** success `#2F6B57`（同强调） / warning `#B5803A` / error `#B04A3F` / info `#3A5B7A`。
- **Dark mode:** Canvas `#16150F`、Surface `#201E16` / `#2A2820`、Ink `#F2EEE4`、Muted `#A39E91`、Line `#322F26`；强调色提亮降饱和 → `#5BAB8E`，按下/链接 `#74C2A5`，浅强调底 `#21342C`。

## Spacing
- **Base unit:** 8px。
- **Density:** 舒适（comfortable）—— 留白充足但不浪费，文件网格保持效率。
- **Scale:** 2xs(2) xs(4) sm(8) md(16) lg(24) xl(32) 2xl(48) 3xl(64)。

## Layout
- **Approach:** 混合（hybrid）—— App 部分严格网格（左侧栏 + 文件网格），克制对齐。
- **Grid:** 文件网格 4 列（≥900px）/ 2 列（≤900px，侧栏收起）。侧栏宽 230px。
- **Max content width:** App 全宽；营销/预览类内容 1180px 居中。
- **Border radius:** sm 8px（按钮/输入）、md 14px（卡片）、lg 20px（大容器/App 外框）、full 999px（药丸/进度条）。
- **Shadow:** 静态 `0 1px 2px rgba(28,27,25,.04), 0 6px 20px rgba(28,27,25,.06)`；悬停上浮 `0 2px 4px rgba(28,27,25,.06), 0 14px 36px rgba(28,27,25,.10)`。

## Motion
- **Approach:** 克制（intentional）—— 文件卡片悬停轻微上浮（translateY(-3px) + 阴影）、柔和淡入，无滚动编排。
- **Easing:** enter `ease-out` / exit `ease-in` / move `ease-in-out`。
- **Duration:** micro 50–100ms / short 150–250ms / medium 250–400ms。

## Anti-patterns（明确禁止）
- 不用云存储行业通用的"企业蓝"做强调色。
- Fraunces 衬线**只进标题**，绝不进正文或数据表。
- 不用紫色渐变、3 列图标圆圈网格、渐变按钮、纯白冷灰底、Inter/system-ui 作为正文字体。

## Decisions Log
| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-06-16 | 初始设计系统创建 | 由 /design-consultation 基于产品上下文 + 对 Dropbox/Notion/iCloud 的实地研究生成。核心：单人私有云 → 暖调极简、常青绿、Fraunces 标题。 |
