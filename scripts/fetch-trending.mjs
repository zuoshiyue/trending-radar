#!/usr/bin/env node
/**
 * 热榜雷达 · 数据快照生成脚本
 *
 * 抓取 https://github.com/trending 的日榜 / 周榜 / 月榜，
 * 再用 GitHub REST API 补全 topics、license、homepage 等元数据，
 * 写出 data/trending.json（静态站点直接读取该文件）。
 *
 * 用法：
 *   node scripts/fetch-trending.mjs
 *   GITHUB_TOKEN=xxx node scripts/fetch-trending.mjs
 */

import { writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, "..", "data", "trending.json");
const WINDOWS = ["daily", "weekly", "monthly"];
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const README_LIMIT = 3000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stripTags(s) {
  return String(s || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sliceAfterTag(text, startMark, endMark, from = 0) {
  const s = text.indexOf(startMark, from);
  if (s < 0) return null;
  const gt = text.indexOf(">", s + startMark.length);
  if (gt < 0) return null;
  const bodyStart = gt + 1;
  const e = text.indexOf(endMark, bodyStart);
  if (e < 0) return null;
  return text.slice(bodyStart, e);
}

function parseCount(raw) {
  const digits = String(raw || "").replace(/[^0-9,]/g, "").replace(/,/g, "");
  const n = parseInt(digits, 10);
  return isNaN(n) ? 0 : n;
}

function parseRepoRow(row) {
  // 仓库路径：<h2 ...><a href="/owner/repo"
  const h2 = row.indexOf("<h2");
  if (h2 < 0) return null;
  const hrefIdx = row.indexOf('href="/', h2);
  if (hrefIdx < 0) return null;
  const pathStart = hrefIdx + 7;
  const pathEnd = row.indexOf('"', pathStart);
  const fullName = row.slice(pathStart, pathEnd).trim();
  if (!fullName || fullName.indexOf("/") < 0) return null;

  const descRaw = sliceAfterTag(row, '<p class="col-9', "</p>");
  const desc = descRaw ? stripTags(descRaw) : "";

  const langMark = 'itemprop="programmingLanguage">';
  const li = row.indexOf(langMark);
  let language = "";
  if (li >= 0) {
    const lend = row.indexOf("<", li + langMark.length);
    language = stripTags(row.slice(li + langMark.length, lend));
  }

  let languageColor = "";
  const colorIdx = row.indexOf("background-color: #");
  if (colorIdx >= 0) languageColor = row.slice(colorIdx + 19, colorIdx + 25);

  const starIdx = row.indexOf("/stargazers");
  let stars = 0;
  if (starIdx >= 0) {
    const gt = row.indexOf(">", starIdx);
    const end = row.indexOf("</a>", gt);
    stars = parseCount(stripTags(row.slice(gt + 1, end)));
  }

  let forks = 0;
  const forkIdx = Math.max(row.indexOf("/forks"), row.indexOf("/network/members"));
  if (forkIdx >= 0) {
    const gt = row.indexOf(">", forkIdx);
    const end = row.indexOf("</a>", gt);
    forks = parseCount(stripTags(row.slice(gt + 1, end)));
  }

  let periodStars = 0;
  const periodIdx = row.indexOf("float-sm-right");
  if (periodIdx >= 0) {
    const gt = row.indexOf(">", periodIdx);
    const end = row.indexOf("</span>", gt);
    const txt = stripTags(row.slice(gt + 1, end));
    periodStars = parseCount(txt);
  }

  return {
    fullName,
    owner: fullName.split("/")[0],
    name: fullName.split("/")[1],
    description: desc,
    language,
    languageColor: languageColor ? "#" + languageColor : "",
    stars,
    forks,
    periodStars
  };
}

async function scrapeWindow(since) {
  const url = "https://github.com/trending?since=" + since;
  let res = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" } });
      if (res.ok) break;
      lastErr = new Error("HTTP " + res.status);
      res = null;
    } catch (err) {
      lastErr = err;
    }
    await sleep(1500 * (attempt + 1));
  }
  if (!res) throw new Error("trending " + since + " 抓取失败：" + (lastErr ? lastErr.message : "未知错误"));
  const html = await res.text();
  const rows = html.split('<article class="Box-row').slice(1);
  const out = [];
  for (const row of rows) {
    const parsed = parseRepoRow(row);
    if (parsed) out.push(parsed);
  }
  console.log("  · " + since + " 抓取到 " + out.length + " 个项目");
  return out;
}

async function fetchRepoMeta(fullName) {
  const headers = { "User-Agent": "trending-radar-bot", "Accept": "application/vnd.github+json" };
  if (TOKEN) headers.Authorization = "Bearer " + TOKEN;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch("https://api.github.com/repos/" + fullName, { headers });
      if (res.status === 404) return null;
      if (res.status === 403 || res.status === 429) {
        await sleep(4000 * (attempt + 1));
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      await sleep(1500);
    }
  }
  return null;
}

async function fetchReadme(fullName) {
  const headers = { "User-Agent": "trending-radar-bot", "Accept": "application/vnd.github.raw" };
  if (TOKEN) headers.Authorization = "Bearer " + TOKEN;
  try {
    const res = await fetch("https://api.github.com/repos/" + fullName + "/readme", { headers });
    if (!res.ok) return "";
    const text = await res.text();
    if (!text) return "";
    const clean = text
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (clean.length <= README_LIMIT) return clean;
    const cut = clean.slice(0, README_LIMIT);
    const lastBreak = cut.lastIndexOf("\n");
    return cut.slice(0, lastBreak > 400 ? lastBreak : README_LIMIT);
  } catch (err) {
    return "";
  }
}

async function enrich(repos) {
  const results = new Map();
  const queue = repos.slice();
  const workers = 6;
  async function worker() {
    while (queue.length) {
      const repo = queue.shift();
      if (results.has(repo.fullName)) continue;
      const meta = await fetchRepoMeta(repo.fullName);
      results.set(repo.fullName, meta);
      await sleep(120);
    }
  }
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}

async function main() {
  console.log("▶ 开始抓取 GitHub Trending…");
  const windows = {};
  for (const w of WINDOWS) {
    try {
      windows[w] = await scrapeWindow(w);
    } catch (err) {
      console.error("✗ " + w + " 抓取失败：" + err.message);
    }
  }
  const total = Object.values(windows).reduce((n, arr) => n + arr.length, 0);
  if (!total) {
    console.error("✗ 所有窗口均抓取失败，保留旧快照");
    process.exit(1);
  }

  const unique = [];
  const seen = new Set();
  for (const w of WINDOWS) {
    for (const r of windows[w] || []) {
      if (!seen.has(r.fullName)) {
        seen.add(r.fullName);
        unique.push(r);
      }
    }
  }
  console.log("▶ 补全 " + unique.length + " 个仓库的元数据…");
  const meta = await enrich(unique);
  console.log("▶ 抓取 README 摘要…");
  const readmes = new Map();
  const rq = unique.slice();
  async function readmeWorker() {
    while (rq.length) {
      const repo = rq.shift();
      readmes.set(repo.fullName, await fetchReadme(repo.fullName));
      await sleep(80);
    }
  }
  await Promise.all(Array.from({ length: 4 }, readmeWorker));

  const enriched = {};
  for (const r of unique) {
    const m = meta.get(r.fullName);
    enriched[r.fullName] = {
      ...r,
      topics: (m && m.topics) || [],
      license: (m && m.license && (m.license.spdx_id || m.license.name)) || "",
      homepage: (m && m.homepage) || "",
      defaultBranch: (m && m.default_branch) || "main",
      avatarUrl: (m && m.owner && m.owner.avatar_url) || "",
      openIssues: (m && m.open_issues_count) || 0,
      watchers: (m && m.subscribers_count) || 0,
      pushedAt: (m && m.pushed_at) || "",
      createdAt: (m && m.created_at) || "",
      htmlUrl: "https://github.com/" + r.fullName,
      readme: readmes.get(r.fullName) || ""
    };
  }

  const out = {
    generatedAt: new Date().toISOString(),
    source: "https://github.com/trending",
    windows: {}
  };
  for (const w of WINDOWS) {
    out.windows[w] = (windows[w] || []).map((r, i) => {
      const e = enriched[r.fullName];
      return { rank: i + 1, ...e };
    });
  }

  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log("✓ 已写入 " + OUT + "（" + total + " 条）");
}

main().catch((err) => {
  console.error("✗ 失败：" + err.message);
  process.exit(1);
});
