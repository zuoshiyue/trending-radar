/* 热榜雷达 · 主题词典 + 通用工具
 * 语言色板取自 GitHub Linguist 常用色，未收录的按中性灰处理。
 */
window.TR = window.TR || {};

TR.LANG_COLORS = {
  "JavaScript": "#f1e05a", "TypeScript": "#3178c6", "Python": "#3572A5",
  "Go": "#00ADD8", "Rust": "#dea584", "Java": "#b07219", "C++": "#f34b7d",
  "C": "#555555", "C#": "#178600", "Ruby": "#701516", "PHP": "#4F5D95",
  "Swift": "#F05138", "Kotlin": "#A97BFF", "Scala": "#c22d40", "Dart": "#00B4AB",
  "Shell": "#89e051", "HTML": "#e34c26", "CSS": "#563d7c", "Vue": "#41b883",
  "Svelte": "#ff3e00", "Lua": "#000080", "Perl": "#0298c3", "Elixir": "#6e4a7e",
  "Haskell": "#5e5086", "Clojure": "#db5855", "Erlang": "#B83998", "Julia": "#a270ba",
  "R": "#198CE7", "Zig": "#ec915c", "Nim": "#ffc200", "OCaml": "#ef7a08",
  "F#": "#b845fc", "Solidity": "#AA6746", "Jupyter Notebook": "#DA5B0B",
  "Dockerfile": "#384d54", "Makefile": "#427819", "Objective-C": "#438eff",
  "Groovy": "#4298b8", "PowerShell": "#012456", "TeX": "#3D6117", "Vim Script": "#199f4b",
  "Emacs Lisp": "#c065db", "Scheme": "#1e4aec", "HCL": "#844FBA", "Puppet": "#302B6D",
  "Blade": "#f7523f", "SCSS": "#c6538c", "Less": "#1d365d", "CoffeeScript": "#244776",
  "GLSL": "#5686a5", "WebAssembly": "#04133b", "V": "#4f87c4", "Nix": "#7e7eff",
  "Astro": "#ff5a03", "MDX": "#fcb32c", "QML": "#44a51c", "Starlark": "#76d275",
  "Liquid": "#67b8de", "Handlebars": "#f7931e", "EJS": "#a91e50", "Twig": "#c1d026",
  "PLpgSQL": "#336790", "TSQL": "#e38c00", "GDScript": "#355570", "Assembly": "#6E4C13",
  "Batchfile": "#C1F12E", "Roff": "#ecdebe", "SVG": "#ff9900", "TeX ": "#3D6117"
};

TR.DEFAULT_LANG_COLOR = "#8b949e";

TR.TOPIC_RULES = [
  { key: "ai-agent", label: "AI 智能体", icon: "🤖",
    words: ["agent", "agentic", "agents", "llm", "gpt", "claude", "mcp", "copilot", "assistant", "autonomous", "langchain", "crew", "openai", "anthropic", "gemini", "chatbot", "assistant", "prompt"] },
  { key: "model-train", label: "大模型训练", icon: "🧠",
    words: ["training", "train", "inference", "transformer", "diffusion", "finetune", "finetuning", "rlhf", "embedding", "tokenizer", "quantization", "gguf", "vllm", "ollama", "model", "pytorch", "tensorflow"] },
  { key: "ai-media", label: "AI 生成内容", icon: "🎨",
    words: ["stable-diffusion", "comfyui", "whisper", "tts", "speech", "voice", "image-generation", "video-generation", "lora", "midjourney", "clip"] },
  { key: "devtool", label: "开发工具箱", icon: "🛠",
    words: ["cli", "sdk", "toolkit", "ide", "editor", "extension", "plugin", "linter", "formatter", "debugger", "devtool", "boilerplate", "scaffold", "toolchain", "build-tool", "package-manager", "monorepo"] },
  { key: "fullstack", label: "全栈框架", icon: "🌐",
    words: ["react", "nextjs", "next", "vue", "svelte", "nuxt", "astro", "remix", "framework", "fullstack", "express", "fastify", "nestjs", "django", "flask", "spring-boot", "rails", "laravel", "tailwind", "vite", "bundler"] },
  { key: "selfhost", label: "自托管全家桶", icon: "🏠",
    words: ["self-hosted", "selfhosted", "homelab", "docker", "kubernetes", "compose", "server", "deploy", "nginx", "proxy", "vpn", "media-server", "plex", "jellyfin", "home-assistant", "password-manager", "note-taking"] },
  { key: "frontend", label: "前端视觉", icon: "🎭",
    words: ["css", "animation", "svg", "canvas", "webgl", "threejs", "three", "game", "ui-kit", "design-system", "motion", "shader", "wallpaper", "icon", "font"] },
  { key: "security", label: "安全与审计", icon: "🛡",
    words: ["security", "cve", "vulnerability", "exploit", "malware", "forensics", "pentest", "audit", "encryption", "auth", "csrf", "xss", "ransomware", "backdoor", "privacy", "red-team", "scanner"] },
  { key: "data", label: "数据与检索", icon: "🗄",
    words: ["database", "sql", "nosql", "postgres", "mysql", "sqlite", "redis", "mongodb", "duckdb", "clickhouse", "kafka", "vector", "search-engine", "crawler", "scraper", "dataset", "etl", "analytics"] },
  { key: "automation", label: "自动化效率", icon: "⚡",
    words: ["automation", "automate", "bot", "scheduler", "cron", "workflow", "productivity", "scraper", "monitor", "notify", "email", "pdf", "office", "download", "spreadsheet", "backup", "sync"] },
  { key: "desktop", label: "桌面客户端", icon: "🖥",
    words: ["desktop", "electron", "tauri", "gui", "tray", "window-manager", "menubar", "wayland", "launcher", "clipboard", "hotkey", "automation-mac"] },
  { key: "learn", label: "学习资料", icon: "📚",
    words: ["tutorial", "learn", "course", "book", "roadmap", "interview", "cheatsheet", "awesome", "handbook", "guide", "notes", "教程", "学习", "面试", "书籍", "入门", "源码解析"] }
];

/* ---------- 小工具 ---------- */

TR.esc = function (s) {
  return String(s === undefined || s === null ? "" : s)
    .split("&").join("&amp;")
    .split("<").join("&lt;")
    .split(">").join("&gt;")
    .split('"').join("&quot;")
    .split("'").join("&#39;");
};

TR.fmtNum = function (n) {
  n = Number(n);
  if (!isFinite(n) || n <= 0) return "0";
  if (n >= 1000000) {
    var m = (n / 1000000).toFixed(1);
    if (m.slice(-2) === ".0") m = m.slice(0, m.length - 2);
    return m + "M";
  }
  if (n >= 1000) {
    var k = (n / 1000).toFixed(1);
    if (k.slice(-2) === ".0") k = k.slice(0, k.length - 2);
    return k + "k";
  }
  return String(Math.round(n));
};

TR.fmtFull = function (n) {
  n = Number(n) || 0;
  var s = String(Math.round(n));
  var out = "";
  while (s.length > 3) {
    out = "," + s.slice(s.length - 3) + out;
    s = s.slice(0, s.length - 3);
  }
  return s + out;
};

TR.timeAgo = function (iso) {
  if (!iso) return "—";
  var t = Date.parse(iso);
  if (isNaN(t)) return "—";
  var diff = Math.floor((Date.now() - t) / 1000);
  if (diff < 60) return "刚刚";
  if (diff < 3600) return Math.floor(diff / 60) + " 分钟前";
  if (diff < 86400) return Math.floor(diff / 3600) + " 小时前";
  if (diff < 2592000) return Math.floor(diff / 86400) + " 天前";
  if (diff < 31536000) return Math.floor(diff / 2592000) + " 个月前";
  return Math.floor(diff / 31536000) + " 年前";
};

TR.langColor = function (lang) {
  if (!lang) return TR.DEFAULT_LANG_COLOR;
  return TR.LANG_COLORS[lang] || TR.DEFAULT_LANG_COLOR;
};

/* 把一段文本切成词元（保留字母数字与 # + . -） */
TR.tokenize = function (text) {
  var out = [];
  var cur = "";
  var allowed = "abcdefghijklmnopqrstuvwxyz0123456789#+.-";
  var low = String(text || "").toLowerCase();
  for (var i = 0; i < low.length; i++) {
    var ch = low.charAt(i);
    if (allowed.indexOf(ch) >= 0) {
      cur += ch;
    } else {
      if (cur) { out.push(cur); cur = ""; }
    }
  }
  if (cur) out.push(cur);
  return out;
};

/* 规则命中判断：短词要求整词，长词允许前缀/子串 */
TR.matchRule = function (tokens, lowText, word) {
  var w = String(word).toLowerCase();
  if (w.indexOf(" ") >= 0) return lowText.indexOf(w) >= 0;
  if (w.indexOf("-") >= 0) return lowText.indexOf(w) >= 0;
  if (w.length <= 3) {
    for (var i = 0; i < tokens.length; i++) if (tokens[i] === w) return true;
    return false;
  }
  for (var j = 0; j < tokens.length; j++) {
    if (tokens[j] === w) return true;
    if (tokens[j].length > w.length && tokens[j].slice(0, w.length) === w) return true;
  }
  return false;
};

/* 给一个仓库归类，返回命中的中文话题 */
TR.classify = function (repo) {
  var parts = [repo.name || "", repo.description || "", (repo.topics || []).join(" ")];
  var lowText = parts.join(" ").toLowerCase();
  var tokens = TR.tokenize(lowText);
  var hits = [];
  for (var i = 0; i < TR.TOPIC_RULES.length; i++) {
    var rule = TR.TOPIC_RULES[i];
    for (var j = 0; j < rule.words.length; j++) {
      if (TR.matchRule(tokens, lowText, rule.words[j])) {
        hits.push(rule);
        break;
      }
    }
  }
  return hits;
};

TR.topicByKey = function (key) {
  for (var i = 0; i < TR.TOPIC_RULES.length; i++) if (TR.TOPIC_RULES[i].key === key) return TR.TOPIC_RULES[i];
  return null;
};
