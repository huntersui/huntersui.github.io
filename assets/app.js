// suihengte.com v2 — 奢华欢迎页 / 密码门 / 加密资讯区
// 资讯数据以 AES-GCM-256 密文存放（assets/vault.json），密码经
// PBKDF2-HMAC-SHA256（600k 迭代）派生密钥，浏览器端 WebCrypto 解密后渲染。
// 公开页面不含任何资讯明文。零依赖。
(function () {
  "use strict";

  var AAD = "suihengte-vault-v1";
  var REMEMBER_KEY = "sui-vault-key";
  var REMEMBER_DAYS = 30;
  var FIT_LABEL = { high: "Muse 适配度高", medium: "Muse 适配度中", low: "Muse 适配度低" };
  var EDITION_ORDER = ["morning", "midday", "evening"];

  /* ================= 纯函数：转义与渲染 ================= */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function safeUrl(u) {
    return /^https?:\/\//i.test(String(u || "")) ? String(u) : "";
  }
  function countItems(day) {
    var s = day.sections, n = 0;
    EDITION_ORDER.forEach(function (k) {
      var e = s.global.editions[k];
      if (e && e.items) n += e.items.length;
    });
    n += (s.ai.items || []).length + (s.github.items || []).length;
    return n;
  }
  function sectionCount(day, key) {
    if (key === "global") {
      var n = 0;
      EDITION_ORDER.forEach(function (k) {
        var e = day.sections.global.editions[k];
        if (e && e.items) n += e.items.length;
      });
      return n;
    }
    return (day.sections[key].items || []).length;
  }
  function fmtNum(n) { return Number(n).toLocaleString("en-US"); }

  function renderItem(item, sectionKey, anchor) {
    var out = ['<li class="item" id="' + esc(anchor) + '">'];
    out.push('<div class="item-rank">' + esc(item.rank == null ? "" : item.rank) + "</div>");
    out.push('<div class="item-body">');
    var badges = item.isUpdate ? ' <span class="badge badge-update">最新进展</span>' : "";
    if (item.category) out.push('<p class="item-cat">' + esc(item.category) + badges + "</p>");
    var url = safeUrl(item.url);
    var cls = sectionKey === "github" ? ' class="item-title mono"' : ' class="item-title"';
    if (url) {
      out.push("<h3" + cls + '><a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' +
        esc(item.title) + "</a></h3>");
    } else {
      out.push("<h3" + cls + ">" + esc(item.title) + "</h3>");
    }
    if (item.summary) out.push('<p class="item-summary">' + esc(item.summary) + "</p>");
    if (item.whyHot) out.push('<p class="item-extra"><span class="extra-label">为什么热：</span>' + esc(item.whyHot) + "</p>");
    if (item.museUse) out.push('<p class="item-extra"><span class="extra-label">怎么用：</span>' + esc(item.museUse) + "</p>");
    var meta = [];
    if (item.source) meta.push('<span class="src">' + esc(item.source) + "</span>");
    if (item.views) meta.push("<span>阅读 " + esc(item.views) + "</span>");
    if (sectionKey === "github") {
      if (item.language) meta.push("<span>" + esc(item.language) + "</span>");
      var stars = [];
      if (item.starsToday != null) stars.push("今日 <b>+" + fmtNum(item.starsToday) + "</b> 星");
      if (item.starsTotal != null) stars.push("总星标 " + fmtNum(item.starsTotal));
      if (stars.length) meta.push('<span class="stars">' + stars.join(" · ") + "</span>");
      if (FIT_LABEL[item.museFit]) {
        meta.push('<span class="badge badge-fit-' + esc(item.museFit) + '">' + FIT_LABEL[item.museFit] + "</span>");
      }
    }
    if (url) meta.push('<a class="ext" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">原文 ↗</a>');
    if (meta.length) out.push('<p class="item-meta">' + meta.join("") + "</p>");
    out.push("</div></li>");
    return out.join("");
  }
  function renderItems(items, sectionKey, prefix) {
    return '<ol class="items">' + items.map(function (it, i) {
      return renderItem(it, sectionKey, prefix + "-" + (it.rank == null ? i + 1 : it.rank));
    }).join("") + "</ol>";
  }
  function renderPending(label, scheduledAt, window_) {
    return '<div class="pending"><strong>' + esc(label) + "待更新</strong><p>预计今天 " +
      esc(scheduledAt) + " 生成" + (window_ ? "（" + esc(window_) + "）" : "") +
      "，生成后会自动出现在这里。</p></div>";
  }
  function renderHighlights(list, label) {
    if (!list || !list.length) return "";
    var lis = list.slice(0, 3).map(function (h, i) {
      return '<li><span class="hl-num">' + (i + 1) + '</span><span class="hl-text">' + esc(h) + "</span></li>";
    }).join("");
    return '<section class="highlights"><p class="section-label">' + esc(label) + "</p><ol>" + lis + "</ol></section>";
  }

  function renderHero(day, isToday) {
    var p = day.date.split("-");
    return '<div class="hero"><p class="hero-kicker">' +
      (isToday ? "今日资讯 · Daily Digest" : "往期资讯 · Archive") + "</p>" +
      '<h1 class="hero-date">' + Number(p[1]) + "月" + Number(p[2]) + "日" +
      '<span class="weekday">' + esc(day.weekday || "") + "</span></h1>" +
      '<p class="hero-meta">' + p[0] + " 年 · 共 <strong>" + countItems(day) + " 条</strong>精选 · 最后更新 <strong>" +
      esc(day.updatedAt || "") + '</strong></p><div class="hero-rule"></div></div>';
  }

  function renderDayBody(day) {
    var s = day.sections, out = [];
    var tl = [];
    EDITION_ORDER.forEach(function (k) {
      var e = s.global.editions[k] || {};
      if (e.status === "published") {
        tl.push('<li><span class="dot"></span><span class="t-name">全球' + esc(e.label) +
          '</span><span class="t-time">' + esc(e.generatedAt || "") + " 已更新</span></li>");
      } else {
        tl.push('<li><span class="dot pending"></span><span class="t-name">全球' + esc(e.label || k) +
          '</span><span class="t-time">' + esc(e.scheduledAt || "") + " 待更新</span></li>");
      }
    });
    ["ai", "github"].forEach(function (k) {
      var sec = s[k];
      if (sec.status === "published") {
        tl.push('<li><span class="dot"></span><span class="t-name">' + esc(sec.label) +
          '</span><span class="t-time">' + esc(sec.generatedAt || "") + " 已更新</span></li>");
      } else {
        tl.push('<li><span class="dot pending"></span><span class="t-name">' + esc(sec.label) +
          '</span><span class="t-time">' + esc(sec.scheduledAt || "") + " 待更新</span></li>");
      }
    });
    out.push('<ul class="timeline">' + tl.join("") + "</ul>");
    out.push(renderHighlights(day.highlights, "今日要点 · Highlights"));

    var tabs = [["all", "全部", countItems(day)]];
    ["global", "ai", "github"].forEach(function (k) {
      tabs.push([k, s[k].label, sectionCount(day, k)]);
    });
    out.push('<div class="tabs" role="tablist" aria-label="资讯板块">' + tabs.map(function (t) {
      return '<button type="button" class="tab" data-filter="' + t[0] + '" aria-selected="' +
        (t[0] === "all" ? "true" : "false") + '">' + esc(t[1]) +
        '<span class="tab-count">' + t[2] + "</span></button>";
    }).join("") + "</div>");

    var g = s.global;
    out.push('<section class="section" data-section="global">');
    out.push('<div class="section-head"><h2 class="section-title">全球资讯</h2>' +
      '<span class="section-sub">早 / 午 / 晚三期，按时段切分</span></div>');
    EDITION_ORDER.forEach(function (k) {
      var e = g.editions[k];
      if (!e) return;
      out.push('<div class="edition-head"><h3 class="edition-name">' + esc(e.label) + "</h3>");
      if (e.window) out.push('<span class="edition-window">' + esc(e.window) + "</span>");
      if (e.status === "published") {
        out.push('<span class="badge badge-pending">' + esc(e.generatedAt || "") + " 更新 · " +
          (e.items || []).length + " 条</span>");
      }
      out.push("</div>");
      out.push(e.status === "published"
        ? renderItems(e.items || [], "global", "global-" + k)
        : renderPending(e.label, e.scheduledAt || "", e.window || ""));
    });
    out.push("</section>");

    [["ai", "每日精选 AI 要闻"], ["github", "热门与极速上升的插件 / 工具"]].forEach(function (pair) {
      var k = pair[0], sec = s[k];
      out.push('<section class="section" data-section="' + k + '">');
      out.push('<div class="section-head"><h2 class="section-title">' + esc(sec.label) +
        '</h2><span class="section-sub">' + esc(pair[1]) + "</span>");
      if (sec.status === "published") {
        out.push('<span class="badge badge-pending">' + esc(sec.generatedAt || "") + " 更新 · " +
          (sec.items || []).length + " 条</span>");
      }
      out.push("</div>");
      if (sec.highlights && sec.highlights.length) {
        out.push(renderHighlights(sec.highlights, "本期要点"));
      }
      out.push(sec.status === "published"
        ? renderItems(sec.items || [], k, k)
        : renderPending(sec.label, sec.scheduledAt || "", ""));
      out.push("</section>");
    });
    return out.join("");
  }

  function buildSearchIndex(days) {
    var index = [];
    days.forEach(function (day) {
      var s = day.sections;
      EDITION_ORDER.forEach(function (k) {
        var e = s.global.editions[k] || {};
        (e.items || []).forEach(function (it) {
          index.push({ title: it.title, summary: it.summary || "", category: it.category || "",
            date: day.date, section: "全球" + e.label, anchor: "global-" + k + "-" + it.rank });
        });
      });
      ["ai", "github"].forEach(function (k) {
        (s[k].items || []).forEach(function (it) {
          index.push({ title: it.title, summary: it.summary || "", category: it.category || "",
            date: day.date, section: s[k].label, anchor: k + "-" + it.rank });
        });
      });
    });
    return index;
  }
  function searchIndex(index, q) {
    q = String(q || "").trim().toLowerCase();
    if (!q) return [];
    return index.filter(function (it) {
      return (it.title + " " + it.summary + " " + it.category).toLowerCase().indexOf(q) !== -1;
    }).slice(0, 60);
  }

  function renderArchive(days, index) {
    var cards = days.map(function (day) {
      var hl = (day.highlights || []).slice(0, 3).map(function (h) {
        return "<li>" + esc(h) + "</li>";
      }).join("");
      return '<li><a class="day-card" href="#/day/' + day.date + '">' +
        '<span class="day-card-date">' + day.date +
        '<span class="weekday">' + esc(day.weekday || "") + "</span></span>" +
        '<div class="day-card-meta">共 ' + countItems(day) + " 条 · 全球 " + sectionCount(day, "global") +
        " · AI " + sectionCount(day, "ai") + " · GitHub " + sectionCount(day, "github") + "</div>" +
        '<ul class="day-card-hl">' + hl + "</ul></a></li>";
    }).join("");
    return '<div class="hero"><p class="hero-kicker">归档 · Archive</p>' +
      '<h1 class="hero-date">往期资讯</h1>' +
      '<p class="hero-meta">共 <strong>' + days.length + " 天</strong> · <strong>" + index.length +
      ' 条</strong>资讯可搜索</p><div class="hero-rule"></div></div>' +
      '<div class="search-box"><label for="archive-search">搜索资讯 · Search</label>' +
      '<input class="search-input" id="archive-search" type="search" ' +
      'placeholder="输入关键词，跨日期搜索全部资讯" autocomplete="off">' +
      '<p class="search-hint" id="search-hint">输入关键词可跨日期搜索全部资讯标题。</p></div>' +
      '<div id="search-results" hidden></div>' +
      '<ul class="day-list" id="day-list">' + cards + "</ul>";
  }

  /* ================= 加密 / 解密（WebCrypto） ================= */
  function b64ToBytes(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function bytesToB64(bytes) {
    var bin = "";
    bytes.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  function subtle() {
    var c = (typeof crypto !== "undefined" && crypto.subtle) ? crypto : null;
    if (!c) throw new Error("当前环境不支持 WebCrypto，请用 https 或现代浏览器打开。");
    return c.subtle;
  }
  // 密码 -> 32 字节原始密钥材料（PBKDF2-HMAC-SHA256）
  function deriveKeyBytes(password, vault) {
    var enc = new TextEncoder();
    return subtle().importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"])
      .then(function (base) {
        return subtle().deriveBits(
          { name: "PBKDF2", hash: "SHA-256", salt: b64ToBytes(vault.salt), iterations: vault.iterations },
          base, 256);
      })
      .then(function (bits) { return new Uint8Array(bits); });
  }
  function decryptWithKeyBytes(vault, keyBytes) {
    var enc = new TextEncoder();
    return subtle().importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"])
      .then(function (key) {
        return subtle().decrypt(
          { name: "AES-GCM", iv: b64ToBytes(vault.iv), additionalData: enc.encode(AAD) },
          key, b64ToBytes(vault.ciphertext));
      })
      .then(function (plain) { return JSON.parse(new TextDecoder().decode(plain)); });
  }
  function unlockWithPassword(vault, password) {
    return deriveKeyBytes(password, vault).then(function (keyBytes) {
      return decryptWithKeyBytes(vault, keyBytes).then(function (payload) {
        return { payload: payload, keyBytes: keyBytes };
      });
    });
  }

  var api = {
    esc: esc, countItems: countItems, sectionCount: sectionCount,
    renderDayBody: renderDayBody, renderHero: renderHero, renderArchive: renderArchive,
    buildSearchIndex: buildSearchIndex, searchIndex: searchIndex,
    deriveKeyBytes: deriveKeyBytes, decryptWithKeyBytes: decryptWithKeyBytes,
    unlockWithPassword: unlockWithPassword, bytesToB64: bytesToB64, b64ToBytes: b64ToBytes
  };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; }
  if (typeof document === "undefined") return;

  /* ================= 浏览器端：视图与交互 ================= */
  var state = { vault: null, payload: null, days: [], index: [], pendingAnchor: null };
  var $ = function (id) { return document.getElementById(id); };
  var welcomeEl = $("welcome"), gateEl = $("gate"), appEl = $("app");

  function show(view) {
    welcomeEl.hidden = view !== "welcome";
    gateEl.hidden = view !== "gate";
    appEl.hidden = view !== "app";
    document.body.style.overflow = view === "app" ? "" : "hidden";
    window.scrollTo(0, 0);
  }

  /* 主题（阅读区） */
  var root = document.documentElement;
  function syncThemeBtn() {
    var btn = $("theme-btn");
    if (!btn) return;
    var dark = root.getAttribute("data-theme") === "dark";
    btn.textContent = dark ? "☀" : "☾";
    btn.setAttribute("aria-label", dark ? "切换到浅色模式" : "切换到深色模式");
    btn.setAttribute("aria-pressed", dark ? "true" : "false");
  }

  /* 记住此设备：保存派生密钥材料（非密码本身），30 天过期。
     风险：能打开这个浏览器配置的人即可进入；仅建议在个人设备勾选。 */
  function rememberKey(keyBytes) {
    try {
      localStorage.setItem(REMEMBER_KEY, JSON.stringify({
        k: bytesToB64(keyBytes), exp: Date.now() + REMEMBER_DAYS * 864e5
      }));
    } catch (e) {}
  }
  function recalledKey() {
    try {
      var raw = localStorage.getItem(REMEMBER_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (!obj.k || Date.now() > obj.exp) { localStorage.removeItem(REMEMBER_KEY); return null; }
      return b64ToBytes(obj.k);
    } catch (e) { return null; }
  }
  function forgetKey() { try { localStorage.removeItem(REMEMBER_KEY); } catch (e) {} }

  function loadVault() {
    if (state.vault) return Promise.resolve(state.vault);
    if (typeof window !== "undefined" && window.__VAULT__) {
      state.vault = window.__VAULT__;
      return Promise.resolve(state.vault);
    }
    /* 密文存放在秘密 Gist，每日自动更新；网站打开时取最新版。
       取不到时回退到站内 assets/vault.json（上次推送的版本）。 */
    var gistUrl = "https://gist.githubusercontent.com/huntersui/" +
      "6df86fdada1db7ac1ff8bc1bc4f002e4/raw/vault.json?t=" +
      Math.floor(Date.now() / 60000);
    function tryFetch(url) {
      return fetch(url, { cache: "no-store" }).then(function (r) {
        if (!r.ok) throw new Error("vault load failed");
        return r.json();
      });
    }
    return tryFetch(gistUrl)
      .catch(function () { return tryFetch("assets/vault.json"); })
      .then(function (v) { state.vault = v; return v; });
  }

  function enterApp(payload) {
    state.payload = payload;
    state.days = payload.days.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    state.index = buildSearchIndex(state.days);
    show("app");
    route();
  }
  function lock() {
    state.payload = null; state.days = []; state.index = [];
    forgetKey();
    $("app-main").innerHTML = "";
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    show("welcome");
  }

  /* 路由：#/today  #/archive  #/day/YYYY-MM-DD */
  function route() {
    if (!state.payload) return;
    var hash = location.hash || "#/today";
    var main = $("app-main");
    var navToday = $("nav-today"), navArchive = $("nav-archive");
    navToday.removeAttribute("aria-current");
    navArchive.removeAttribute("aria-current");
    var m = hash.match(/^#\/day\/(\d{4}-\d{2}-\d{2})$/);
    if (hash === "#/archive") {
      navArchive.setAttribute("aria-current", "page");
      main.innerHTML = renderArchive(state.days, state.index);
      bindSearch();
    } else if (m) {
      var idx = state.days.findIndex(function (d) { return d.date === m[1]; });
      if (idx === -1) { location.hash = "#/today"; return; }
      main.innerHTML = renderHero(state.days[idx], idx === 0) +
        renderDayBody(state.days[idx]) + dayNav(idx);
      bindTabs();
    } else {
      navToday.setAttribute("aria-current", "page");
      main.innerHTML = renderHero(state.days[0], true) + renderDayBody(state.days[0]);
      bindTabs();
    }
    if (state.pendingAnchor) {
      var target = document.getElementById(state.pendingAnchor);
      state.pendingAnchor = null;
      if (target) { target.scrollIntoView({ block: "center" }); return; }
    }
    window.scrollTo(0, 0);
  }
  function dayNav(idx) {
    var out = ['<nav class="day-nav" aria-label="日期导航">'];
    if (idx + 1 < state.days.length) {
      out.push('<a href="#/day/' + state.days[idx + 1].date + '">← ' + state.days[idx + 1].date + "</a>");
    } else out.push("<span></span>");
    out.push('<a href="#/archive">全部归档</a>');
    if (idx > 0) {
      out.push('<a href="#/day/' + state.days[idx - 1].date + '">' + state.days[idx - 1].date + " →</a>");
    } else out.push("<span></span>");
    out.push("</nav>");
    return out.join("");
  }
  function bindTabs() {
    var tabs = Array.prototype.slice.call(document.querySelectorAll(".tab[data-filter]"));
    var sections = Array.prototype.slice.call(document.querySelectorAll(".section[data-section]"));
    tabs.forEach(function (t) {
      t.addEventListener("click", function () {
        var name = t.getAttribute("data-filter");
        tabs.forEach(function (x) {
          x.setAttribute("aria-selected", x === t ? "true" : "false");
        });
        sections.forEach(function (s) {
          s.hidden = !(name === "all" || s.getAttribute("data-section") === name);
        });
      });
    });
  }
  function bindSearch() {
    var input = $("archive-search"), dayList = $("day-list"),
        box = $("search-results"), hint = $("search-hint");
    if (!input) return;
    input.addEventListener("input", function () {
      var q = input.value.trim();
      if (!q) {
        dayList.hidden = false; box.hidden = true; box.innerHTML = "";
        hint.textContent = "输入关键词可跨日期搜索全部资讯标题。";
        return;
      }
      var hits = searchIndex(state.index, q);
      dayList.hidden = true; box.hidden = false;
      if (!hits.length) {
        box.innerHTML = '<p class="no-results">没有找到包含「' + esc(q) + '」的资讯，换个关键词试试。</p>';
        hint.textContent = "共 0 条结果。";
        return;
      }
      hint.textContent = "共 " + hits.length + " 条结果（最多显示 60 条）。";
      box.innerHTML = '<ul class="results">' + hits.map(function (it) {
        return '<li class="result"><a href="#/day/' + it.date + '" data-anchor="' + esc(it.anchor) + '">' +
          esc(it.title) + '</a><div class="result-meta">' + it.date + " · " + esc(it.section) +
          (it.category ? " · " + esc(it.category) : "") + "</div></li>";
      }).join("") + "</ul>";
      Array.prototype.forEach.call(box.querySelectorAll("a[data-anchor]"), function (a) {
        a.addEventListener("click", function () {
          state.pendingAnchor = a.getAttribute("data-anchor");
        });
      });
    });
  }

  /* 欢迎页日期 */
  (function fillWelcomeDate() {
    var el = $("welcome-date");
    if (!el) return;
    var now = new Date();
    var months = ["January", "February", "March", "April", "May", "June", "July",
      "August", "September", "October", "November", "December"];
    var weeks = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    el.textContent = now.getFullYear() + " 年 " + (now.getMonth() + 1) + " 月 " + now.getDate() +
      " 日 · " + weeks[now.getDay()] + "  ·  " + months[now.getMonth()] + " " + now.getDate();
  })();

  /* 每日一句：按日期轮换 */
  (function fillWelcomeQuote() {
    var el = $("welcome-quote");
    if (!el) return;
    var quotes = [
      "把每一个平凡的日子，过成值得纪念的样子。",
      "心有山海，静而无边。",
      "慢慢来，比较快。",
      "生活明朗，万物可爱，人间值得，未来可期。",
      "愿你眼里有光，心中有爱，一路春暖花开。",
      "不负时光，不负自己。",
      "所有的失去，都会以另一种方式归来。",
      "把烦恼留在昨天，把希望带进今天。",
      "山高路远，看世界，也找自己。",
      "日子是自己的，快乐也是。",
      "温柔半两，从容一生。",
      "愿所有的美好，都恰逢其时。",
      "心若向阳，无畏悲伤。",
      "岁月静好，安然若素。",
      "努力的意义，是让自己有更多选择。",
      "把生活调成自己喜欢的频道。",
      "清晨的阳光，总会照进每一个角落。",
      "不慌不忙，坚定而有力量。",
      "热爱可抵岁月漫长。",
      "愿你走过山水万程，仍与理想重逢。",
      "平凡的日子里，也藏着闪闪发光的瞬间。",
      "以欢喜之心，慢度日常。",
      "风起时，自有答案。",
      "把每一次相遇，都当作久别重逢。",
      "心安之处，便是归途。",
      "愿生活待你温柔，也愿你始终温柔待生活。",
      "向光而行，不负韶华。",
      "小日子里的小确幸，最动人。",
      "保持热爱，奔赴下一场山海。",
      "愿你历尽千帆，归来仍是少年。",
      "今天也要开开心心，认认真真地生活。"
    ];
    var now = new Date();
    var start = new Date(now.getFullYear(), 0, 0);
    var dayOfYear = Math.floor((now - start) / 86400000);
    el.textContent = quotes[dayOfYear % quotes.length];
  })();

  /* 进入流程 */
  var enterBtn = $("enter-btn"), gateForm = $("gate-form"),
      gateInput = $("gate-password"), gateError = $("gate-error"),
      gateBtn = $("gate-btn"), rememberBox = $("gate-remember");

  function gateFail(msg) {
    gateError.textContent = msg;
    gateError.hidden = false;
    var card = $("gate-card");
    card.classList.remove("shake");
    void card.offsetWidth;
    card.classList.add("shake");
    gateInput.select();
  }

  enterBtn.addEventListener("click", function () {
    var key = recalledKey();
    if (!key) { show("gate"); gateInput.focus(); return; }
    enterBtn.disabled = true;
    loadVault()
      .then(function (vault) { return decryptWithKeyBytes(vault, key); })
      .then(function (payload) { enterBtn.disabled = false; enterApp(payload); })
      .catch(function () {
        enterBtn.disabled = false;
        forgetKey();
        show("gate");
        gateFail("记住的凭证已失效（可能已更换密码），请重新输入密码。");
        gateInput.focus();
      });
  });

  gateForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var password = gateInput.value;
    if (!password) { gateFail("请输入密码。"); return; }
    gateBtn.disabled = true;
    gateBtn.textContent = "验 证 中 …";
    gateError.hidden = true;
    loadVault()
      .then(function (vault) { return unlockWithPassword(vault, password); })
      .then(function (res) {
        gateBtn.disabled = false;
        gateBtn.textContent = "进 入 资 讯";
        gateInput.value = "";
        if (rememberBox.checked) rememberKey(res.keyBytes); else forgetKey();
        enterApp(res.payload);
      })
      .catch(function () {
        gateBtn.disabled = false;
        gateBtn.textContent = "进 入 资 讯";
        gateFail("密码不正确，请再试一次。");
      });
  });
  $("gate-back").addEventListener("click", function () { show("welcome"); });
  $("lock-btn").addEventListener("click", lock);
  $("theme-btn").addEventListener("click", function () {
    var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("sui-theme", next); } catch (e) {}
    syncThemeBtn();
  });
  window.addEventListener("hashchange", route);
  syncThemeBtn();
  show("welcome");
})();
