#!/usr/bin/env node
/**
 * 热榜雷达 · 中文解析说明生成
 *
 * 把项目的英文描述（描述为空时退回 README 首段）翻译成中文，写回
 * data/trending.json：
 *   descriptionZh —— 中文说明，卡片主描述
 *   descriptionEn —— 英文原文，卡片小字副描述（原文本来就是中文时为空）
 *
 * 结果缓存在 data/translations.json：原文没变就不重复翻译，省调用也保证
 * 同一个项目的中文说明稳定不跳变。
 *
 * 免费翻译源按顺序回退（谁先通用谁）：
 *   1. Google gtx      —— 质量最好，无调用配额限制
 *   2. MyMemory        —— 免 key，日额度有限，限流较严
 *   3. LibreTranslate  —— 公共实例，随时可能挂
 *
 * 用法：
 *   node scripts/translate-trending.mjs
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const SNAPSHOT = resolve(ROOT, "data", "trending.json");
const CACHE = resolve(ROOT, "data", "translations.json");

const CHUNK = 420;          // 单次请求的最大字符数（MyMemory 上限约 500）
const MAX_CACHE = 400;       // 翻译缓存与词典最多保留多少条
const TRANSLATE_VERSION = "v2";   // 换翻译引擎/改提示时 +1，缓存会自动失效重译
const GOOGLE = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=";
const MYMEMORY = "https://api.mymemory.translated.net/get?langpair=en|zh-CN&q=";
const LIBRE = [
  "https://translate.disroot.org/translate",
  "https://translate.argosopentech.com/translate",
  "https://libretranslate.esmailelbob.xyz/translate",
  "https://translate.plausibility.cloud/translate"
];
const SEARCH_API = "https://api.github.com/search/repositories";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = "Mozilla/5.0 (compatible; trending-radar-bot/1.0)";
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const CJK = /[\u4e00-\u9fa5\u3040-\u30ff]/;

/* ---------------- 文本处理 ---------------- */

function hash(text) {
  return createHash("sha1").update(TRANSLATE_VERSION + "|" + text).digest("hex").slice(0, 12);
}

/** README → 纯文本首段：去掉徽章、图片、HTML、代码块、标题符号 */
function readmeLead(readme) {
  const text = String(readme || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^[#>*+\-]+\s*/gm, "")
    .replace(/\|.*$/gm, " ")
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  return text.length > 300 ? text.slice(0, 300).replace(/\s+\S*$/, "") : text;
}

/**
 * 拆出待翻译的英文原文。
 * 描述本身可能已经是中英混排（如「中文 | English」），这时只取英文那半，
 * 中文那半直接当译文用，不用再翻一遍。
 */
function pickSource(repo) {
  const desc = String(repo.description || "").replace(/\s+/g, " ").trim();
  if (desc) {
    if (!CJK.test(desc)) return { en: desc, from: "description" };
    const segs = desc.split(/\s*[|｜·]\s*/).map((s) => s.trim()).filter(Boolean);
    const zhSegs = segs.filter((s) => CJK.test(s));
    const enSegs = segs.filter((s) => !CJK.test(s));
    if (zhSegs.length) {
      return { zh: zhSegs.join(" · "), en: enSegs.join(" · "), from: "native" };
    }
    return { en: desc, from: "description" };
  }
  const lead = readmeLead(repo.readme);
  if (lead) {
    if (!CJK.test(lead)) return { en: lead, from: "readme" };
    return { zh: lead, en: "", from: "readme-native" };
  }
  return { en: "", from: "" };
}

/** 按句子切块，避免超出单次请求长度 */
function chunk(text) {
  const parts = [];
  let buf = "";
  for (const seg of text.split(/(?<=[.!?;:,。！？；])\s*/)) {
    if ((buf + seg).length > CHUNK && buf) {
      parts.push(buf.trim());
      buf = "";
    }
    buf += seg;
    while (buf.length > CHUNK) {
      parts.push(buf.slice(0, CHUNK));
      buf = buf.slice(CHUNK);
    }
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts.filter(Boolean);
}

/* ---------------- 翻译源 ---------------- */

function badResult(text) {
  const t = String(text || "").trim();
  if (!t) return true;
  return /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE/i.test(t);
}

async function viaGoogle(text) {
  const res = await fetch(GOOGLE + encodeURIComponent(text), {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(9000)
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const raw = await res.json();
  const out = Array.isArray(raw) && Array.isArray(raw[0])
    ? raw[0].map((seg) => (seg && seg[0]) || "").join("")
    : "";
  if (!out.trim()) throw new Error("空结果");
  return out.trim();
}

async function viaMyMemory(text) {
  const res = await fetch(MYMEMORY + encodeURIComponent(text), {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(12000)
  });
  if (res.status === 429) throw new Error("限流 429");
  if (!res.ok) throw new Error("HTTP " + res.status);
  const raw = await res.json();
  const out = raw && raw.responseData ? raw.responseData.translatedText : "";
  if (badResult(out)) throw new Error("返回异常：" + String(out).slice(0, 40));
  return String(out).trim();
}

async function viaLibre(text) {
  let lastErr = null;
  for (const base of LIBRE) {
    try {
      const res = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": UA },
        body: JSON.stringify({ q: text, source: "en", target: "zh", format: "text" }),
        signal: AbortSignal.timeout(12000)
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const raw = await res.json();
      const out = raw && raw.translatedText;
      if (out && out.trim()) return String(out).trim();
      throw new Error("空结果");
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("LibreTranslate 不可用");
}

const PROVIDERS = [
  { name: "google", run: viaGoogle, gap: 120 },
  { name: "mymemory", run: viaMyMemory, gap: 1500 },
  { name: "libre", run: viaLibre, gap: 600 }
];

// 某个源连续失败几次就先跳过它，别在坏源上耗时间；过一阵自动恢复
const failures = Object.create(null);
const SKIP_AFTER = 3;
const COOLDOWN = 10 * 60 * 1000;

function providerUsable(name) {
  const st = failures[name];
  if (!st) return true;
  if (st.count < SKIP_AFTER) return true;
  if (Date.now() >= st.until) {
    st.count = 0;
    st.until = 0;
    return true;
  }
  return false;
}

function noteFailure(name) {
  const st = failures[name] || (failures[name] = { count: 0, until: 0 });
  st.count++;
  if (st.count >= SKIP_AFTER) st.until = Date.now() + COOLDOWN;
}

async function translateText(text) {
  const parts = chunk(text);
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    let done = false;
    let lastErr = null;
    for (const p of PROVIDERS) {
      if (!providerUsable(p.name)) continue;
      try {
        // MyMemory 对频率敏感，请求之间留够间隔
        if (p.gap > 300) await sleep(p.gap);
        const zh = await p.run(parts[i]);
        failures[p.name] = { count: 0, until: 0 };
        out.push(zh);
        done = true;
        break;
      } catch (err) {
        noteFailure(p.name);
        lastErr = err;
      }
    }
    if (!done) throw lastErr || new Error("所有翻译源都不可用");
    if (i < parts.length - 1) await sleep(250);
  }
  return out.join("").replace(/\s+/g, " ").trim();
}

/* ---------------- 实时视图（新星速览 / 持续高热） ---------------- */

function isoAgo(days) {
  const dt = new Date(Date.now() - days * 86400000);
  return dt.toISOString().slice(0, 10);
}

/** 页面上的「新星速览」「持续高热」是浏览器实时查的，这里提前把同样的查询跑一遍，
 *  把项目收进翻译词典，页面拿到实时数据时就能直接配上中文说明。 */
function liveQueries() {
  const out = [];
  const spans = [["daily", 2, 8], ["weekly", 8, 20], ["monthly", 31, 50]];
  for (const [win, span, floor] of spans) {
    out.push({ label: "rising-" + win, q: "created:>" + isoAgo(span) + " stars:>" + floor });
  }
  const pushes = [["daily", 7, 1500], ["weekly", 30, 3000], ["monthly", 90, 5000]];
  for (const [win, days, low] of pushes) {
    out.push({ label: "sustained-" + win, q: "pushed:>" + isoAgo(days) + " stars:>" + low });
  }
  return out;
}

async function fetchLiveRepos() {
  const headers = { "User-Agent": UA, "Accept": "application/vnd.github+json" };
  if (TOKEN) headers.Authorization = "Bearer " + TOKEN;
  const found = new Map();
  for (const item of liveQueries()) {
    const url = SEARCH_API + "?q=" + encodeURIComponent(item.q) + "&sort=stars&order=desc&per_page=30";
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
      if (!res.ok) {
        console.error("  ! " + item.label + " 查询失败 HTTP " + res.status);
        continue;
      }
      const json = await res.json();
      for (const it of json.items || []) {
        if (!it || !it.full_name) continue;
        if (!found.has(it.full_name)) {
          found.set(it.full_name, { fullName: it.full_name, description: it.description || "" });
        }
      }
    } catch (err) {
      console.error("  ! " + item.label + " 查询失败：" + (err && err.message ? err.message : err));
    }
    await sleep(400);
  }
  return found;
}

/* ---------------- 主流程 ---------------- */

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return fallback;
  }
}

const stats = { translated: 0, reused: 0, native: 0, failed: 0 };
const cache = {};   // fullName -> { key, zh, en, from, at }

/**
 * 给一个项目产出中文说明。
 * 原文没变且缓存里有 → 直接复用；否则走翻译源，成功后写回缓存。
 */
async function resolveEntry(fullName, desc, readme) {
  const picked = pickSource({ description: desc || "", readme: readme || "" });
  if (!picked.en && !picked.zh) return { zh: "", en: "", from: "" };
  if (picked.zh && !picked.en) {
    stats.native++;
    return { zh: picked.zh, en: "", from: picked.from };
  }
  const key = hash(picked.en);
  const hit = cache[fullName];
  if (hit && hit.key === key && hit.zh) {
    stats.reused++;
    return { zh: hit.zh, en: picked.en, from: hit.from || picked.from };
  }
  try {
    const zh = await translateText(picked.en);
    if (!zh || zh.length < 2) throw new Error("译文过短");
    cache[fullName] = { key, zh, en: picked.en, from: picked.from, at: new Date().toISOString() };
    stats.translated++;
    return { zh, en: picked.en, from: picked.from };
  } catch (err) {
    stats.failed++;
    console.error("  ✗ " + fullName + "：" + (err && err.message ? err.message : err));
    return { zh: "", en: picked.en, from: picked.from };
  }
}

async function main() {
  const snapshot = await readJson(SNAPSHOT, null);
  if (!snapshot || !snapshot.windows) {
    console.error("✗ 读不到 data/trending.json，先跑 fetch-trending.mjs");
    process.exit(1);
  }
  Object.assign(cache, await readJson(CACHE, {}));

  // 收集所有窗口里的项目（同一仓库只翻一次）
  const repos = new Map();
  for (const list of Object.values(snapshot.windows || {})) {
    for (const repo of list || []) repos.set(repo.fullName, repo);
  }

  console.log("▶ 共 " + repos.size + " 个项目需要中文解析说明");
  const result = new Map();   // fullName -> { zh, en, from }

  for (const [fullName, repo] of repos) {
    const entry = await resolveEntry(fullName, repo.description, repo.readme);
    result.set(fullName, entry);
    if (entry.zh && entry.from !== "native" && entry.from !== "readme-native") {
      console.log("  ✓ " + fullName + " → " + entry.zh.slice(0, 36));
    }
    await sleep(250);
  }

  // 顺带把「新星速览 / 持续高热」这两个实时视图的项目也翻译好，
  // 页面实时拿到列表时可以直接从词典里取中文说明。
  console.log("▶ 拉取实时视图（新星速览 / 持续高热）项目…");
  const live = await fetchLiveRepos();
  console.log("  · 实时视图共 " + live.size + " 个项目");
  for (const [fullName, item] of live) {
    if (cache[fullName] && cache[fullName].zh) continue;   // 词典里已经有了
    await resolveEntry(fullName, item.description, "");
    await sleep(120);
  }

  // 把结果写回每个窗口里的每一条记录（同一仓库可能同时在多个窗口）
  for (const list of Object.values(snapshot.windows || {})) {
    for (const repo of list || []) {
      const hit = result.get(repo.fullName);
      if (!hit) continue;
      repo.descriptionZh = hit.zh;
      repo.descriptionEn = hit.en;
      repo.descriptionZhFrom = hit.from;
    }
  }

  // 缓存与词典都按时间倒序截断，避免长期运行后无限膨胀
  const entries = Object.entries(cache)
    .filter(([, item]) => item && item.zh)
    .sort((a, b) => String(b[1].at || "").localeCompare(String(a[1].at || "")));
  const kept = entries.slice(0, MAX_CACHE);
  for (const [name] of entries.slice(MAX_CACHE)) delete cache[name];

  // 把整张翻译词典随快照一起下发，页面实时列表也能取到中文说明
  snapshot.translations = {};
  for (const [name, item] of kept) {
    snapshot.translations[name] = { zh: item.zh, en: item.en || "", from: item.from || "" };
  }
  snapshot.translatedAt = new Date().toISOString();
  await mkdir(dirname(SNAPSHOT), { recursive: true });
  await writeFile(SNAPSHOT, JSON.stringify(snapshot, null, 2) + "\n", "utf8");
  await writeFile(CACHE, JSON.stringify(cache, null, 2) + "\n", "utf8");

  console.log("✓ 中文解析说明完成：新增 " + stats.translated + "，复用 " + stats.reused + "，原生中文 " + stats.native + "，失败 " + stats.failed);
  console.log("  · 词典条目 " + Object.keys(snapshot.translations).length + " 条");
  if (stats.failed) {
    console.log("  （失败的条目卡片会退回显示英文原描述，不影响页面）");
  }
}

main().catch((err) => {
  console.error("✗ 失败：" + (err && err.message ? err.message : err));
  process.exit(1);
});
