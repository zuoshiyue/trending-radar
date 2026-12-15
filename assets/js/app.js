/* 热榜雷达 · 应用主逻辑 */
(function () {
  "use strict";

  var API_SEARCH = "https://api.github.com/search/repositories";
  var SNAPSHOT_URL = "data/trending.json";
  var CACHE_PREFIX = "tr.live.";
  var CACHE_TTL = 10 * 60 * 1000;
  var FAV_KEY = "tr.favs";

  var state = {
    translations: {},
    view: "trending",
    window: "daily",
    lang: "all",
    topic: "all",
    sort: "hot",
    query: "",
    repos: [],
    snapshot: null,
    favs: [],
    loading: false,
    error: "",
    note: ""
  };

  var el = {};
  var WINDOW_LABELS = {
    trending: { daily: "日榜", weekly: "周榜", monthly: "月榜" },
    rising: { daily: "24 小时", weekly: "近 7 天", monthly: "近 30 天" },
    sustained: { daily: "近 7 天活跃", weekly: "近 30 天活跃", monthly: "近 90 天活跃" }
  };

  /* ---------------- 基础工具 ---------------- */

  function $(id) { return document.getElementById(id); }
  function esc(s) { return TR.esc(s); }

  function toast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.hidden = false;
    requestAnimationFrame(function () { el.toast.classList.add("is-show"); });
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      el.toast.classList.remove("is-show");
      setTimeout(function () { el.toast.hidden = true; }, 320);
    }, 2200);
  }

  function safeLocal(fn, fallback) {
    try { return fn(); } catch (e) { return fallback; }
  }

  function isoAgo(ms) {
    return new Date(Date.now() - ms).toISOString();
  }

  function daysAgo(d) {
    var dt = new Date();
    dt.setDate(dt.getDate() - d);
    return dt.toISOString().slice(0, 10);
  }

  /* ---------------- 数据读取 ---------------- */

  function loadSnapshot(force) {
    state.loading = true;
    state.error = "";
    renderGrid([]);
    paintState();
    var opts = force ? { cache: "no-store" } : { cache: "no-cache" };
    fetch(SNAPSHOT_URL, opts)
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (json) {
        state.snapshot = json;
        state.translations = (json && json.translations) || {};
        state.loading = false;
        if (!state.snapshot || !state.snapshot.windows) throw new Error("快照格式异常");
        var list = state.snapshot.windows[state.window] || [];
        state.repos = list.slice();
        state.note = "快照生成于 " + TR.timeAgo(state.snapshot.generatedAt) + "（" + fmtClock(state.snapshot.generatedAt) + "）";
        render();
      })
      .catch(function (err) {
        state.loading = false;
        state.error = "趋势榜快照暂时拿不到（" + err.message + "）。新星速览与持续高热仍可实时使用。";
        state.repos = [];
        render();
      });
  }

  function fmtClock(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return iso;
    var d = new Date(t);
    function p(n) { return n < 10 ? "0" + n : "" + n; }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function buildLiveQuery() {
    var q = [];
    if (state.view === "rising") {
      var span = state.window === "daily" ? 2 : (state.window === "weekly" ? 8 : 31);
      var floor = state.window === "daily" ? 8 : (state.window === "weekly" ? 20 : 50);
      q.push("created:>" + isoAgo(span * 86400000));
      q.push("stars:>" + floor);
    } else {
      var days = state.window === "daily" ? 7 : (state.window === "weekly" ? 30 : 90);
      var low = state.window === "daily" ? 1500 : (state.window === "weekly" ? 3000 : 5000);
      q.push("pushed:>" + daysAgo(days));
      q.push("stars:>" + low);
    }
    if (state.lang !== "all") q.push("language:" + state.lang);
    return q.join(" ");
  }

  function loadLive(force) {
    var query = buildLiveQuery();
    var cacheKey = CACHE_PREFIX + query;
    if (!force) {
      var cached = safeLocal(function () {
        var raw = localStorage.getItem(cacheKey);
        if (!raw) return null;
        var obj = JSON.parse(raw);
        if (!obj || !obj.ts || Date.now() - obj.ts > CACHE_TTL) return null;
        return obj;
      }, null);
      if (cached) {
        state.repos = cached.items;
        state.note = "实时查询结果（缓存于 " + TR.timeAgo(new Date(cached.ts).toISOString()) + "）";
        render();
        return;
      }
    }
    state.loading = true;
    state.error = "";
    renderGrid([]);
    paintState();
    var url = API_SEARCH + "?q=" + encodeURIComponent(query) + "&sort=stars&order=desc&per_page=30";
    fetch(url, { headers: { "Accept": "application/vnd.github+json" } })
      .then(function (r) {
        if (r.status === 403 || r.status === 429) {
          return r.json().then(function (j) {
            throw new Error("GitHub API 速率限制：" + (j.message || "请求过于频繁"));
          });
        }
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (json) {
        var items = (json.items || []).map(normalizeApi);
        state.repos = items;
        state.loading = false;
        state.note = "GitHub Search API 实时返回 " + items.length + " 个仓库";
        safeLocal(function () {
          localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), items: items }));
        });
        render();
      })
      .catch(function (err) {
        state.loading = false;
        state.error = "实时查询失败：" + err.message + "。稍后重试或切换到趋势榜。";
        state.repos = [];
        render();
      });
  }

  function normalizeApi(it) {
    var owner = it.owner || {};
    var zh = state.translations[it.full_name] || {};
    return {
      fullName: it.full_name,
      descriptionZh: zh.zh || "",
      descriptionEn: zh.en || "",
      owner: (it.owner && it.owner.login) || "",
      name: it.name,
      description: it.description || "",
      language: it.language || "",
      languageColor: TR.langColor(it.language),
      stars: it.stargazers_count || 0,
      forks: it.forks_count || 0,
      openIssues: it.open_issues_count || 0,
      watchers: it.subscribers_count || 0,
      topics: it.topics || [],
      license: (it.license && (it.license.spdx_id || it.license.name)) || "",
      homepage: it.homepage || "",
      defaultBranch: it.default_branch || "main",
      avatarUrl: owner.avatar_url || "",
      pushedAt: it.pushed_at || "",
      createdAt: it.created_at || "",
      htmlUrl: it.html_url || "",
      periodStars: 0,
      rank: 0
    };
  }

  /* ---------------- 排序与筛选 ---------------- */

  function hotScore(repo) {
    var s = Math.log((repo.stars || 0) + 1) / Math.log(10);
    var g = Math.log((repo.periodStars || 0) + 1) / Math.log(10);
    var fresh = 0;
    if (repo.pushedAt) {
      var days = (Date.now() - Date.parse(repo.pushedAt)) / 86400000;
      fresh = days < 7 ? 2 : (days < 30 ? 1.2 : (days < 120 ? 0.6 : 0.2));
    }
    return s * 10 + g * 16 + fresh * 4;
  }

  function filterList() {
    var q = state.query.trim().toLowerCase();
    var out = [];
    for (var i = 0; i < state.repos.length; i++) {
      var r = state.repos[i];
      if (state.lang !== "all" && (r.language || "") !== state.lang) continue;
      if (state.topic !== "all") {
        var hits = TR.classify(r);
        var found = false;
        for (var j = 0; j < hits.length; j++) if (hits[j].key === state.topic) { found = true; break; }
        if (!found) continue;
      }
      if (q) {
        var hay = (r.fullName + " " + (r.description || "") + " " + (r.descriptionZh || "") + " " + (r.topics || []).join(" ") + " " + (r.language || "")).toLowerCase();
        if (hay.indexOf(q) < 0) continue;
      }
      out.push(r);
    }
    return out;
  }

  function sortList(list) {
    var arr = list.slice();
    if (state.sort === "stars") {
      arr.sort(function (a, b) { return (b.stars || 0) - (a.stars || 0); });
    } else if (state.sort === "growth") {
      arr.sort(function (a, b) { return (b.periodStars || 0) - (a.periodStars || 0); });
    } else if (state.sort === "new") {
      arr.sort(function (a, b) {
        var ta = Date.parse(a.pushedAt || a.createdAt || 0) || 0;
        var tb = Date.parse(b.pushedAt || b.createdAt || 0) || 0;
        return tb - ta;
      });
    } else {
      arr.sort(function (a, b) { return hotScore(b) - hotScore(a); });
    }
    return arr;
  }

  /* ---------------- 渲染 ---------------- */

  function cardHtml(repo, index) {
    var topics = TR.classify(repo);
    var tagHtml = "";
    var limit = Math.min(topics.length, 2);
    for (var i = 0; i < limit; i++) {
      tagHtml += '<span class="tag zh">' + topics[i].icon + " " + esc(topics[i].label) + "</span>";
    }
    var native = repo.topics || [];
    if (native.length) {
      tagHtml += '<span class="tag">' + esc(native[0]) + "</span>";
      if (native.length > 1) tagHtml += '<span class="tag more">+' + (native.length - 1) + "</span>";
    }
    var rankCls = index === 0 ? "top1" : (index === 1 ? "top2" : (index === 2 ? "top3" : ""));
    var growth = repo.periodStars
      ? '<span class="meta-i growth">▲ +' + TR.fmtFull(repo.periodStars) + "</span>"
      : '<span class="meta-i">更新 ' + TR.timeAgo(repo.pushedAt) + "</span>";
    var meta = '<span class="meta-i"><i class="lang-dot" style="background:' + (repo.languageColor || TR.langColor(repo.language)) + '"></i>' + esc(repo.language || "多语言") + "</span>" +
      '<span class="meta-i">★ ' + TR.fmtNum(repo.stars) + "</span>" +
      '<span class="meta-i">⑂ ' + TR.fmtNum(repo.forks) + "</span>" +
      growth;
    var score = hotScore(repo);
    var zh = repo.descriptionZh || "";
    var en = repo.descriptionEn || "";
    var star = isFav(repo.fullName) ? " is-on" : "";
    var starGlyph = isFav(repo.fullName) ? "★" : "☆";
    return '<article class="card" data-repo="' + esc(repo.fullName) + '" style="animation-delay:' + Math.min(index * 35, 420) + 'ms">' +
      '<div class="card-top">' +
        '<span class="rank-num ' + rankCls + '">' + (index + 1) + "</span>" +
        '<a class="card-title" href="' + esc(repo.htmlUrl || ("https://github.com/" + repo.fullName)) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">' +
          '<span class="card-owner">' + esc(repo.owner) + '</span><span class="card-slash">/</span><span class="card-name">' + esc(repo.name) + "</span>" +
        "</a>" +
        '<button class="fav-btn' + star + '" data-fav="' + esc(repo.fullName) + '" title="收藏到本地" aria-label="收藏">' + starGlyph + "</button>" +
      "</div>" +
      '<p class="card-desc' + (zh ? " card-desc-zh" : "") + '">' + esc(zh || repo.description || "这个项目还没有写描述，去 GitHub 看看吧。") + "</p>" +
      (zh && en ? '<p class="card-desc-en">' + esc(en) + "</p>" : "") +
      '<div class="tags">' + tagHtml + "</div>" +
      '<div class="card-meta">' + meta + "</div>" +
      '<div class="card-foot"><div class="heat-track"><div class="heat-fill" style="width:' + Math.round(Math.min(100, score * 1.6)) + '%"></div></div>' +
        '<span class="heat-num">热度 ' + score.toFixed(1) + "</span></div>" +
      "</article>";
  }

  function renderGrid(list) {
    if (!el.grid) return;
    if (state.loading) {
      var sk = "";
      for (var s = 0; s < 6; s++) sk += '<div class="skel"></div>';
      el.grid.innerHTML = sk;
      return;
    }
    if (!list.length) {
      el.grid.innerHTML = "";
      return;
    }
    var html = "";
    for (var i = 0; i < list.length; i++) html += cardHtml(list[i], i);
    el.grid.innerHTML = html;
  }

  function paintState() {
    if (!el.stateBox) return;
    if (state.loading) {
      el.stateBox.hidden = false;
      el.stateIco.textContent = "🛰";
      el.stateTitle.textContent = "正在拉取数据…";
      el.stateDesc.textContent = state.view === "trending" ? "读取 GitHub Trending 快照" : "查询 GitHub Search API";
      el.stateRetry.hidden = true;
    } else if (state.error) {
      el.stateBox.hidden = false;
      el.stateIco.textContent = "⚠️";
      el.stateTitle.textContent = "数据没能拿到";
      el.stateDesc.textContent = state.error;
      el.stateRetry.hidden = false;
    } else {
      el.stateBox.hidden = true;
    }
  }

  function renderTopics(list) {
    if (!el.topicList) return;
    var counts = {};
    var order = [];
    for (var i = 0; i < list.length; i++) {
      var hits = TR.classify(list[i]);
      for (var j = 0; j < hits.length; j++) {
        var k = hits[j].key;
        if (!counts[k]) { counts[k] = 0; order.push(k); }
        counts[k]++;
      }
    }
    order.sort(function (a, b) { return counts[b] - counts[a]; });
    var max = order.length ? counts[order[0]] : 1;
    var html = '<button class="topic-item' + (state.topic === "all" ? " is-active" : "") + '" data-topic="all"><span class="topic-ico">✳️</span><span class="topic-name">全部话题</span><span class="topic-num">' + list.length + "</span></button>";
    for (var m = 0; m < order.length; m++) {
      var rule = TR.topicByKey(order[m]);
      if (!rule) continue;
      var pct = Math.round((counts[order[m]] / max) * 100);
      html += '<button class="topic-item' + (state.topic === order[m] ? " is-active" : "") + '" data-topic="' + order[m] + '">' +
        '<span class="topic-ico">' + rule.icon + "</span>" +
        '<span class="topic-name">' + esc(rule.label) + "</span>" +
        '<span class="topic-num">' + counts[order[m]] + "</span>" +
        "</button>";
    }
    el.topicList.innerHTML = html;
    if (el.topicCount) el.topicCount.textContent = order.length + " 个";
  }

  function renderChart(list) {
    if (!el.rankChart) return;
    var arr = list.slice().sort(function (a, b) { return (b.stars || 0) - (a.stars || 0); }).slice(0, 10);
    if (!arr.length) { el.rankChart.innerHTML = '<p class="fav-empty">暂无数据</p>'; return; }
    var max = arr[0].stars || 1;
    var html = "";
    for (var i = 0; i < arr.length; i++) {
      var pct = Math.max(4, Math.round((arr[i].stars / max) * 100));
      html += '<div class="rank-row" data-repo="' + esc(arr[i].fullName) + '">' +
        '<span class="rank-num">' + (i + 1) + "</span>" +
        '<span class="rank-name">' + esc(arr[i].owner + "/" + arr[i].name) + "</span>" +
        '<span class="rank-val">★ ' + TR.fmtNum(arr[i].stars) + "</span>" +
        '<div class="rank-track"><div class="rank-fill" style="width:' + pct + '%"></div></div>' +
        "</div>";
    }
    el.rankChart.innerHTML = html;
  }

  function renderFavs() {
    if (!el.favList) return;
    if (el.favCount) el.favCount.textContent = state.favs.length;
    if (!state.favs.length) {
      el.favList.innerHTML = '<p class="fav-empty">还没有收藏。点卡片右上角的 ☆ 把项目留在这里，刷新页面也不会丢。</p>';
      return;
    }
    var html = "";
    for (var i = 0; i < state.favs.length; i++) {
      var full = state.favs[i];
      var parts = full.split("/");
      html += '<div class="fav-item" data-repo="' + esc(full) + '"><span>⭐</span><span>' + esc(parts[0] + "/" + parts[1]) + "</span></div>";
    }
    el.favList.innerHTML = html;
  }

  function animateCount(node, to) {
    var start = 0;
    var dur = 700;
    var t0 = performance.now();
    function step(t) {
      var p = Math.min(1, (t - t0) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      node.textContent = TR.fmtNum(Math.round(start + (to - start) * eased));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function renderStats(list) {
    if (!el.statGrid) return;
    var nodes = el.statGrid.querySelectorAll(".stat-num");
    var stars = 0;
    var langs = {};
    var topicKeys = {};
    for (var i = 0; i < list.length; i++) {
      stars += list[i].stars || 0;
      if (list[i].language) langs[list[i].language] = 1;
      var hits = TR.classify(list[i]);
      for (var j = 0; j < hits.length; j++) topicKeys[hits[j].key] = 1;
    }
    var vals = [list.length, stars, Object.keys(langs).length, Object.keys(topicKeys).length];
    for (var k = 0; k < nodes.length; k++) {
      var target = Number(nodes[k].getAttribute("data-count")) || 0;
      if (target !== vals[k]) {
        nodes[k].setAttribute("data-count", vals[k]);
        animateCount(nodes[k], vals[k]);
      }
    }
  }

  function renderLangs(list) {
    if (!el.langSelect) return;
    var counts = {};
    for (var i = 0; i < list.length; i++) {
      var l = list[i].language;
      if (!l) continue;
      counts[l] = (counts[l] || 0) + 1;
    }
    var names = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    var opts = '<option value="all">全部 (' + list.length + ")</option>";
    for (var j = 0; j < names.length; j++) {
      opts += '<option value="' + esc(names[j]) + '">' + esc(names[j]) + " (" + counts[names[j]] + ")</option>";
    }
    var prev = state.lang;
    el.langSelect.innerHTML = opts;
    var exists = false;
    for (var k = 0; k < names.length; k++) if (names[k] === prev) exists = true;
    state.lang = exists ? prev : "all";
    el.langSelect.value = state.lang;
  }

  function render() {
    var filtered = filterList();
    var list = sortList(filtered);
    renderGrid(list);
    renderTopics(state.repos);
    renderChart(state.repos);
    renderFavs();
    renderStats(list);
    renderLangs(state.repos);
    paintState();
    if (el.resultCount) {
      el.resultCount.textContent = list.length + " 个项目" + (state.query ? "（关键词：" + state.query + "）" : "");
    }
    if (el.updatedChip) {
      if (state.view === "trending" && state.snapshot) {
        el.updatedChip.textContent = "快照更新于 " + fmtClock(state.snapshot.generatedAt);
      } else if (!state.loading && !state.error) {
        el.updatedChip.textContent = "实时数据 · " + fmtClock(new Date().toISOString());
      } else {
        el.updatedChip.textContent = "数据加载中…";
      }
    }
    if (el.footnote) {
      var lines = [];
      if (state.note) lines.push(state.note);
      if (state.view === "trending") {
        lines.push("趋势榜 = GitHub 官方 Trending 页面抓取快照，每 2 小时由 CI 自动更新；");
        lines.push("新星速览 / 持续高热 = GitHub Search API 实时查询，未登录时每分钟 10 次配额，已做本地缓存。");
      } else {
        lines.push("查询式：" + buildLiveQuery() + "（未登录 API 限速，本地缓存 10 分钟）");
      }
      el.footnote.innerHTML = lines.map(esc).join("<br>");
    }
  }

  /* ---------------- 收藏 ---------------- */

  function loadFavs() {
    state.favs = safeLocal(function () {
      var raw = localStorage.getItem(FAV_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    }, []);
  }

  function saveFavs() {
    safeLocal(function () { localStorage.setItem(FAV_KEY, JSON.stringify(state.favs)); });
  }

  function isFav(full) { return state.favs.indexOf(full) >= 0; }

  function toggleFav(full) {
    var idx = state.favs.indexOf(full);
    if (idx >= 0) {
      state.favs.splice(idx, 1);
      toast("已取消收藏");
    } else {
      state.favs.unshift(full);
      toast("已收藏到「我的收藏」");
    }
    saveFavs();
    render();
  }

  /* ---------------- 详情抽屉 ---------------- */

  function openDetail(full) {
    var repo = null;
    for (var i = 0; i < state.repos.length; i++) if (state.repos[i].fullName === full) { repo = state.repos[i]; break; }
    if (!repo) {
      var parts = full.split("/");
      repo = { fullName: full, owner: parts[0], name: parts[1], description: "", language: "", stars: 0, forks: 0, topics: [], defaultBranch: "main", htmlUrl: "https://github.com/" + full };
    }
    var topics = TR.classify(repo);
    var zhTags = "";
    for (var t = 0; t < topics.length; t++) zhTags += '<span class="tag zh">' + topics[t].icon + " " + esc(topics[t].label) + "</span>";
    var nativeTags = "";
    var native = repo.topics || [];
    for (var n = 0; n < native.length && n < 8; n++) nativeTags += '<span class="tag">' + esc(native[n]) + "</span>";

    var links = '<a class="d-link" href="' + esc(repo.htmlUrl || ("https://github.com/" + repo.fullName)) + '" target="_blank" rel="noopener">代码仓库 ↗</a>' +
      '<a class="d-link" href="' + esc(repo.htmlUrl || ("https://github.com/" + repo.fullName)) + '/issues" target="_blank" rel="noopener">Issues (' + TR.fmtNum(repo.openIssues || 0) + ')</a>' +
      '<a class="d-link" href="' + esc(repo.htmlUrl || ("https://github.com/" + repo.fullName)) + '/stargazers" target="_blank" rel="noopener">Star 历史</a>';
    if (repo.homepage) links += '<a class="d-link" href="' + esc(repo.homepage) + '" target="_blank" rel="noopener">在线演示 ↗</a>';

    var html = '<div class="d-head">' +
        '<div class="d-title">' +
          '<div class="d-repo"><span class="owner">' + esc(repo.owner) + "</span>/" + esc(repo.name) + "</div>" +
          '<div class="d-sub">' + esc(repo.language || "多语言项目") + " · 最后提交 " + TR.timeAgo(repo.pushedAt) + (repo.license ? " · " + esc(repo.license) : "") + "</div>" +
        "</div>" +
        '<button class="d-close" id="drawerClose" aria-label="关闭">✕</button>' +
      "</div>" +
      '<div class="d-actions">' +
        '<button class="d-btn primary" id="drawerStar">☆ ' + (isFav(repo.fullName) ? "已收藏" : "收藏") + "</button>" +
        '<a class="d-btn" href="' + esc(repo.htmlUrl || ("https://github.com/" + repo.fullName)) + '" target="_blank" rel="noopener">在 GitHub 打开 ↗</a>' +
      "</div>" +
      '<p class="d-desc' + (repo.descriptionZh ? " d-desc-zh" : "") + '">' + esc(repo.descriptionZh || repo.description || "作者还没写描述。") + "</p>" +
      (repo.descriptionZh && repo.descriptionEn ? '<p class="d-desc-en">' + esc(repo.descriptionEn) + "</p>" : "") +
      '<div class="d-stats">' +
        '<div class="d-stat"><b>' + TR.fmtNum(repo.stars) + "</b><span>Stars</span></div>" +
        '<div class="d-stat"><b>' + TR.fmtNum(repo.forks) + "</b><span>Forks</span></div>" +
        '<div class="d-stat"><b>' + TR.fmtNum(repo.openIssues || 0) + "</b><span>议题</span></div>" +
        '<div class="d-stat"><b>' + (repo.periodStars ? "+" + TR.fmtNum(repo.periodStars) : TR.fmtNum(repo.watchers || 0)) + "</b><span>" + (repo.periodStars ? "本榜新增" : "关注者") + "</span></div>" +
      "</div>" +
      '<div class="d-sec-title">中文话题</div><div class="d-tags d-topics">' + (zhTags || '<span class="tag">暂无归类</span>') + "</div>" +
      (nativeTags ? '<div class="d-sec-title">原生 Topics</div><div class="d-topics">' + nativeTags + "</div>" : "") +
      '<div class="d-sec-title">相关链接</div><div class="d-links">' + links + "</div>" +
      '<div class="d-sec-title">README 速读</div>' +
      '<div class="readme" id="readmeBox"><div class="rm-loading"><span class="spinner"></span>正在抓取 README…</div></div>';

    el.drawerInner.innerHTML = html;
    el.drawer.classList.add("is-open");
    el.drawer.setAttribute("aria-hidden", "false");
    el.scrim.hidden = false;
    document.body.style.overflow = "hidden";
    var close = $("drawerClose");
    if (close) close.addEventListener("click", closeDrawer);
    var starBtn = $("drawerStar");
    if (starBtn) starBtn.addEventListener("click", function () {
      toggleFav(repo.fullName);
      starBtn.textContent = isFav(repo.fullName) ? "★ 已收藏" : "☆ 收藏";
    });
    loadReadme(repo);
  }

  function closeDrawer() {
    el.drawer.classList.remove("is-open");
    el.drawer.setAttribute("aria-hidden", "true");
    el.scrim.hidden = true;
    document.body.style.overflow = "";
  }

  function safeMarkdown(md) {
    try {
      var renderer = new marked.Renderer();
      renderer.html = function () { return ""; };
      renderer.link = function (href, title, text) {
        var ok = href && (href.indexOf("http://") === 0 || href.indexOf("https://") === 0 || href.indexOf("#") === 0 || href.indexOf("/") === 0 || href.indexOf("mailto:") === 0);
        if (!ok) return text;
        return '<a href="' + TR.esc(href) + '" target="_blank" rel="noopener noreferrer">' + text + "</a>";
      };
      renderer.image = function (href, title, text) {
        if (!href || href.indexOf("http") !== 0) return text;
        return '<img src="' + TR.esc(href) + '" alt="' + TR.esc(text || "") + '" loading="lazy">';
      };
      marked.use({ renderer: renderer });
      return marked.parse(md, { breaks: false, gfm: true });
    } catch (e) {
      return "<pre>" + TR.esc(md) + "</pre>";
    }
  }

  function loadReadme(repo) {
    var box = $("readmeBox");
    if (!box) return;
    // 快照里自带 README 摘要时直接渲染，无需跨域请求
    if (repo.readme && repo.readme.trim()) {
      box.innerHTML = safeMarkdown(repo.readme);
      return;
    }
    var branch = repo.defaultBranch || "main";
    var candidates = [
      { url: "https://api.github.com/repos/" + repo.fullName + "/readme", raw: true },
      { url: "https://raw.githubusercontent.com/" + repo.fullName + "/" + branch + "/README.md" },
      { url: "https://raw.githubusercontent.com/" + repo.fullName + "/main/README.md" },
      { url: "https://raw.githubusercontent.com/" + repo.fullName + "/master/README.md" }
    ];
    var idx = 0;
    function attempt() {
      if (idx >= candidates.length) {
        box.innerHTML = '<p class="fav-empty">README 暂时读不到（可能是网络限制，或仓库没有 README.md）。</p>';
        return;
      }
      var c = candidates[idx++];
      var opts = c.raw ? { headers: { "Accept": "application/vnd.github.raw" } } : {};
      fetch(c.url, opts)
        .then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.text();
        })
        .then(function (md) {
          if (!md || !md.trim()) throw new Error("empty");
          box.innerHTML = safeMarkdown(md);
        })
        .catch(function () { attempt(); });
    }
    attempt();
  }

  /* ---------------- 主题 ---------------- */

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    safeLocal(function () { localStorage.setItem("tr.theme", theme); });
  }

  /* ---------------- 事件 ---------------- */

  function setView(view) {
    state.view = view;
    var tabs = document.querySelectorAll(".tab");
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute("data-view") === view;
      tabs[i].classList.toggle("is-active", on);
      tabs[i].setAttribute("aria-selected", on ? "true" : "false");
    }
    var labels = WINDOW_LABELS[view];
    var btns = document.querySelectorAll(".seg-btn");
    var keys = ["daily", "weekly", "monthly"];
    for (var j = 0; j < btns.length; j++) {
      var k = btns[j].getAttribute("data-window");
      btns[j].textContent = labels[k] || k;
      btns[j].classList.toggle("is-active", k === state.window);
    }
    if (view === "trending") {
      if (!state.snapshot) { loadSnapshot(false); }
      else {
        state.repos = (state.snapshot.windows[state.window] || []).slice();
        state.note = "快照生成于 " + TR.timeAgo(state.snapshot.generatedAt) + "（" + fmtClock(state.snapshot.generatedAt) + "）";
        render();
      }
    } else {
      loadLive(false);
    }
  }

  function bindEvents() {
    document.addEventListener("click", function (ev) {
      var tab = ev.target.closest ? ev.target.closest(".tab") : null;
      if (tab) { setView(tab.getAttribute("data-view")); return; }

      var seg = ev.target.closest ? ev.target.closest(".seg-btn") : null;
      if (seg) {
        state.window = seg.getAttribute("data-window");
        var btns = document.querySelectorAll(".seg-btn");
        for (var i = 0; i < btns.length; i++) btns[i].classList.toggle("is-active", btns[i] === seg);
        if (state.view === "trending" && state.snapshot) {
          state.repos = (state.snapshot.windows[state.window] || []).slice();
          state.note = "快照生成于 " + TR.timeAgo(state.snapshot.generatedAt);
          render();
        } else if (state.view !== "trending") {
          loadLive(false);
        } else {
          loadSnapshot(false);
        }
        return;
      }

      var favBtn = ev.target.closest ? ev.target.closest(".fav-btn") : null;
      if (favBtn) {
        ev.stopPropagation();
        toggleFav(favBtn.getAttribute("data-fav"));
        return;
      }

      var topicBtn = ev.target.closest ? ev.target.closest(".topic-item") : null;
      if (topicBtn) {
        var t = topicBtn.getAttribute("data-topic");
        state.topic = state.topic === t && t !== "all" ? "all" : t;
        render();
        return;
      }

      var card = ev.target.closest ? ev.target.closest(".card") : null;
      if (card) { openDetail(card.getAttribute("data-repo")); return; }

      var rankRow = ev.target.closest ? ev.target.closest(".rank-row") : null;
      if (rankRow) { openDetail(rankRow.getAttribute("data-repo")); return; }

      var favItem = ev.target.closest ? ev.target.closest(".fav-item") : null;
      if (favItem) { openDetail(favItem.getAttribute("data-repo")); return; }

      if (ev.target === el.scrim) closeDrawer();
    });

    if (el.langSelect) {
      el.langSelect.addEventListener("change", function () {
        state.lang = el.langSelect.value;
        render();
      });
    }
    if (el.sortSelect) {
      el.sortSelect.addEventListener("change", function () {
        state.sort = el.sortSelect.value;
        render();
      });
    }
    if (el.searchInput) {
      var timer = null;
      el.searchInput.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          state.query = el.searchInput.value;
          render();
        }, 130);
      });
    }
    if (el.themeBtn) {
      el.themeBtn.addEventListener("click", function () {
        var cur = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        applyTheme(cur);
      });
    }
    if (el.refreshBtn) {
      el.refreshBtn.addEventListener("click", function () {
        el.refreshBtn.classList.add("is-spinning");
        setTimeout(function () { el.refreshBtn.classList.remove("is-spinning"); }, 900);
        if (state.view === "trending") loadSnapshot(true);
        else loadLive(true);
      });
    }
    if (el.stateRetry) {
      el.stateRetry.addEventListener("click", function () {
        if (state.view === "trending") loadSnapshot(true);
        else loadLive(true);
      });
    }

    document.addEventListener("keydown", function (ev) {
      var tag = (ev.target && ev.target.tagName) || "";
      var typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (ev.key === "/" && !typing) {
        ev.preventDefault();
        if (el.searchInput) el.searchInput.focus();
        return;
      }
      if (ev.key === "Escape") { closeDrawer(); return; }
      if (typing) return;
      if (ev.key === "t" || ev.key === "T") {
        var cur = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        applyTheme(cur);
      } else if (ev.key === "r" || ev.key === "R") {
        if (el.refreshBtn) el.refreshBtn.click();
      }
    });
  }

  function cacheEls() {
    el.grid = $("grid");
    el.stateBox = $("stateBox");
    el.stateIco = $("stateIco");
    el.stateTitle = $("stateTitle");
    el.stateDesc = $("stateDesc");
    el.stateRetry = $("stateRetry");
    el.resultCount = $("resultCount");
    el.footnote = $("footnote");
    el.topicList = $("topicList");
    el.topicCount = $("topicCount");
    el.rankChart = $("rankChart");
    el.favList = $("favList");
    el.favCount = $("favCount");
    el.statGrid = $("statGrid");
    el.langSelect = $("langSelect");
    el.sortSelect = $("sortSelect");
    el.searchInput = $("searchInput");
    el.themeBtn = $("themeBtn");
    el.refreshBtn = $("refreshBtn");
    el.drawer = $("drawer");
    el.drawerInner = $("drawerInner");
    el.scrim = $("scrim");
    el.toast = $("toast");
    el.updatedChip = $("updatedChip");
  }

  function init() {
    cacheEls();
    loadFavs();
    bindEvents();
    setView("trending");
    loadSnapshot(false);
    var snapshot = safeLocal(function () { return localStorage.getItem("tr.seen"); }, "");
    if (!snapshot) safeLocal(function () { localStorage.setItem("tr.seen", "1"); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
