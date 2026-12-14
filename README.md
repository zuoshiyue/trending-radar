# 热榜雷达 Trending Radar

把 GitHub Trending 变成一份能刷的中文情报速报：真实趋势榜、实时新星速览、持续高热榜、话题归类与 README 速读。

站点是纯静态页面，直接由 GitHub Actions 部署到 GitHub Pages，无需服务器。

## 功能

| 模块 | 说明 |
| --- | --- |
| 🔥 趋势榜 | 抓取 [github.com/trending](https://github.com/trending) 的日榜 / 周榜 / 月榜，常驻调度每 15 分钟更新快照 |
| ⚡ 新星速览 | 调用 GitHub Search API 实时查询近 24 小时 / 近 7 天 / 近 30 天新建的高星仓库 |
| 🔁 持续高热 | 查询近期仍在更新、且星标量极高的"老项目回潮" |
| 🗂 中文话题 | 自动把项目归入 AI 智能体、大模型训练、自托管、安全审计等 12 个中文话题 |
| 📖 README 速读 | 右侧抽屉直接渲染仓库 README（已过滤原始 HTML 与不安全链接） |
| ⭐ 本地收藏 | 收藏保存在浏览器 localStorage，刷新不丢 |

## 目录结构

```
.
├── index.html               # 单页站点
├── assets/
│   ├── css/style.css        # 全部样式（深色 / 浅色双主题）
│   ├── js/topics.js         # 语言色板、中文话题词典、工具函数
│   ├── js/app.js            # 数据加载、筛选排序、抽屉、渲染
│   └── vendor/marked.min.js # README 渲染（已本地化，不依赖 CDN）
├── data/trending.json       # 趋势榜快照（由 CI 生成）
├── scripts/
│   ├── fetch-trending.mjs   # 抓取 Trending + REST API 补全元数据
│   └── build.mjs            # 汇总 _site/ 供 Pages 发布
└── .github/workflows/
    ├── pages.yml             # 抓取快照并发布到 GitHub Pages
    └── keepalive.yml         # 常驻调度，每 15 分钟触发一次 pages.yml
```

## 本地开发

```bash
npm run dev     # 启动本地静态服务器（默认 4321 端口）
npm run data    # 手动刷新趋势榜快照
npm run build   # 产出 _site/
```

刷新快照需要 GitHub API 配额，建议带上 token：

```bash
GITHUB_TOKEN=ghp_xxx npm run data
```

## 数据来源

- 趋势榜：<https://github.com/trending>（页面结构变化时需同步更新 `scripts/fetch-trending.mjs` 的解析规则）
- 新星速览 / 持续高热：<https://docs.github.com/en/rest/search/search>（未登录每分钟 10 次请求，前端做了 10 分钟本地缓存）

## License

MIT
