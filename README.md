# 热榜雷达 · Trending Radar

> 把 GitHub Trending 变成一份能刷的中文情报速报：真实趋势榜、实时新星、持续高热、话题归类与 README 速读。

🔗 在线站点：<https://zuoshiyue.github.io/trending-radar/> · 源码：<https://github.com/zuoshiyue/trending-radar>

## ✨ 核心能力

- 抓取 [github.com/trending](https://github.com/trending) 的日榜 / 周榜 / 月榜，常驻调度每 15 分钟更新快照
- 调用 GitHub Search API 实时查询近 24 小时 / 7 天 / 30 天新建的高星仓库
- 查询近期仍在更新、且星标量极高的「老项目回潮」
- CI 自动把英文描述翻成中文，中文在上、英文原文小字在下
- 自动归入 AI 智能体、大模型训练、自托管、安全审计等 12 个中文话题
- 右侧抽屉直接渲染仓库 README（已过滤原始 HTML 与不安全链接）
- 收藏保存在浏览器 localStorage，刷新不丢

## 🧩 功能一览

| 模块 | 说明 |
| --- | --- |
| 🔥 趋势榜 | 日榜 / 周榜 / 月榜，常驻调度每 15 分钟更新快照 |
| ⚡ 新星速览 | GitHub Search API 实时查近 24 小时 / 7 天 / 30 天新建的高星仓库 |
| 🔁 持续高热 | 查询近期仍在更新、且星标量极高的「老项目回潮」 |
| 🇨🇳 中文解析 | 每张项目卡片都带一句中文说明，中文在上、英文原文小字在下 |
| 🗂 中文话题 | 自动归入 12 个中文话题 |
| 📖 README 速读 | 右侧抽屉渲染仓库 README，过滤原始 HTML 与不安全链接 |
| ⭐ 本地收藏 | 收藏保存在浏览器 localStorage |

### 中文解析说明

卡片上的中文说明由 `scripts/translate-trending.mjs` 在 CI 里生成：

1. 取项目的英文描述；描述为空时退回 README 首段（去掉徽章、图片、代码块）。
2. 原文本来就是中文的，直接用，不重复翻译；中英混排（如「中文 | English」）会拆开，中文当译文、英文当副标题。
3. 其余走免费翻译源，按顺序回退：`Google gtx` → `MyMemory` → `LibreTranslate` 公共实例；某个源连续失败 3 次会先跳过它，10 分钟后自动恢复。
4. 结果按「原文哈希」缓存在 `data/translations.json`，描述没变就不重复翻译；整张词典随快照下发，所以「新星速览 / 持续高热」这些实时列表也能配上中文说明。
5. 翻译失败不影响页面，卡片会退回显示英文原描述。

## 🚀 快速开始

```bash
npm run dev     # 启动本地静态服务器（默认 4321 端口）
npm run data    # 手动刷新趋势榜快照并生成中文解析说明
npm run build   # 产出 _site/
```

刷新快照需要 GitHub API 配额，建议带上 token：

```bash
GITHUB_TOKEN=ghp_xxx npm run data
```

## 🏗 项目结构

```
.
├── index.html               # 单页站点
├── assets/
│   ├── css/style.css        # 全部样式（深色 / 浅色双主题）
│   ├── js/topics.js         # 语言色板、中文话题词典、工具函数
│   ├── js/app.js            # 数据加载、筛选排序、抽屉、渲染
│   └── vendor/marked.min.js # README 渲染（已本地化，不依赖 CDN）
├── data/
│   ├── trending.json        # 趋势榜快照 + 中文解析说明 + 翻译词典（由 CI 生成）
│   └── translations.json    # 翻译缓存（原文没变就不重复翻译）
├── scripts/
│   ├── fetch-trending.mjs   # 抓取 Trending + REST API 补全元数据
│   ├── translate-trending.mjs # 生成中文解析说明（多源免费翻译回退）
│   └── build.mjs            # 汇总 _site/ 供 Pages 发布
└── .github/workflows/
    ├── pages.yml             # 抓取快照并发布到 GitHub Pages
    └── keepalive.yml         # 常驻调度，每 15 分钟触发一次 pages.yml
```

## 🔧 数据源

| 用途 | 来源 |
| --- | --- |
| 趋势榜 | <https://github.com/trending>（页面结构变化时需同步更新 `scripts/fetch-trending.mjs` 的解析规则） |
| 新星速览 / 持续高热 | <https://docs.github.com/en/rest/search/search>（未登录每分钟 10 次请求，前端做了 10 分钟本地缓存） |
| 中文翻译 | Google gtx / MyMemory / LibreTranslate 公共实例（均为免 key 的免费接口） |

## 📦 部署

纯静态页面，push 到 `main` 后由 GitHub Actions 自动抓取快照并发布到 GitHub Pages。`keepalive.yml` 常驻调度每 15 分钟触发一次刷新。无需服务器。

## 🛠 技术约束

- 纯静态 HTML / CSS / JS，无构建步骤、无 CDN 依赖（marked 已本地化）。
- 刷新快照消耗 GitHub API 配额，本地手动刷新建议带 `GITHUB_TOKEN`。
- Trending 页面结构变化时需同步更新抓取脚本的解析规则。

## 📄 License

MIT
