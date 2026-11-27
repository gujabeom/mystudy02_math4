/* 미적분Ⅱ 개념 노트 — 단원마다 7부분: 왜 배우나 · 누가 왜 만들었나 · 어디에 쓰이나 · 개념의 뿌리(인터랙티브 그래프)
 *   · 자주 흔들리는 지점 · 설명해 보기 · 개념 지도.
 * 게시된 사이트: data/content.enc (비밀번호로 암호화한 묶음, scripts/publish_web.py 가 만든다)
 *   암호화 형식은 01_ENG1~3 과 같다: PBKDF2-SHA256 → AES-256-GCM (+gzip).
 * 로컬 미리보기(web/ 폴더): content.enc 가 없으면 data/*.json 평문을 읽는다.
 * 화면:  #/ 홈 · #/u/<단원>/<탭> · #/ask?ref=
 * 글 표기: $인라인 수식$  $$가운데 수식$$ (KaTeX) · **굵게** · ==강조== · __밑줄__
 */
(() => {
  "use strict";
  const EXPLAIN_STORE = "math4.explain.v1";   // { 질문id: { level: ok|half|no, text } }
  const $ = (s, el = document) => el.querySelector(s);
  const view = $("#view");
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 불가 */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tex = (t, display = false) => (window.katex
    ? katex.renderToString(t, { displayMode: display, throwOnError: false, output: "html" })
    : esc(display ? `$$${t}$$` : `$${t}$`));
  // 수식을 먼저 빼 두고(KaTeX), 나머지에 굵게 · 강조 표기를 입힌다
  const fmt = (s) => {
    const math = [];
    const keep = String(s ?? "").replace(/\\\$/g, "\u0001")
      .replace(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g, (m, d, i) => {
        math.push(d !== undefined ? `<span class="mdisp">${tex(d, true)}</span>` : tex(i));
        return `\u0000${math.length - 1}\u0000`;
      });
    return esc(keep)
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/==(.+?)==/g, "<mark>$1</mark>")
      .replace(/__(.+?)__/g, "<u>$1</u>")
      .replace(/\n/g, "<br>")
      .replace(/\u0001/g, "$")
      .replace(/\u0000(\d+)\u0000/g, (m, k) => math[Number(k)]);
  };
  const paras = (arr) => [].concat(arr || []).map((t) => (/^\$\$[\s\S]*\$\$$/.test(t.trim()) ? fmt(t) : `<p>${fmt(t)}</p>`)).join("");
  const feat = (k) => ((window.SITE_CONFIG || {}).features || {})[k] !== false;
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  // ---------- 데이터 ----------
  let index = null;
  let bundle = null;
  const unitCache = new Map();
  async function getJSON(url) {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(`${url} ${r.status}`);
    return r.json();
  }
  async function loadIndex() {
    if (!index) index = bundle ? bundle.index : await getJSON("data/index.json");
    return index;
  }
  async function loadUnit(id) {
    if (bundle) {
      if (!bundle.units[id]) throw new Error(`단원 없음: ${id}`);
      return bundle.units[id];
    }
    if (!unitCache.has(id)) {
      const u = await getJSON(`data/units/${encodeURIComponent(id)}.json`);
      const fast = await getJSON(`data/fast/${encodeURIComponent(id)}.json`).catch(() => null);
      if (fast) u.fast = fast;
      unitCache.set(id, u);
    }
    return unitCache.get(id);
  }
  // 선수 개념 준비 카드 (미적분Ⅰ · 대수) (data/prep.json)
  let prep = null;
  async function loadPrep() {
    if (!prep) prep = bundle ? (bundle.prep || { cards: [] }) : await getJSON("data/prep.json").catch(() => ({ cards: [] }));
    return prep;
  }
  const PREP_STORE = "math4.prep.v1";   // { 카드id: 확인 문제를 다 펼쳐 본 날 }
  const prepSeen = (() => {
    let d = {};
    try { d = JSON.parse(store.get(PREP_STORE) || "{}") || {}; } catch { d = {}; }
    return { get: (id) => d[id], put(id) { d[id] = new Date().toISOString().slice(0, 10); store.set(PREP_STORE, JSON.stringify(d)); } };
  })();
  const allUnits = (idx) => idx.chapters.flatMap((ch) => ch.units.map((u) => ({ ...u, chapter: ch })));

  // ---------- 설명 기록 (이 기기) ----------
  const explained = (() => {
    let d = {};
    try { d = JSON.parse(store.get(EXPLAIN_STORE) || "{}") || {}; } catch { d = {}; }
    return {
      get: (id) => d[id],
      put(id, patch) { d[id] = { ...(d[id] || {}), ...patch }; store.set(EXPLAIN_STORE, JSON.stringify(d)); },
    };
  })();

  // ---------- 잠금 (암호화된 내용) ----------
  const KEY_STORE = "math4.key.v1";
  const b64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  const b64e = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  let enc = null;
  async function deriveKey(password, salt, iter) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter },
      base, { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
  }
  async function decryptWith(key) {
    let buf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(enc.iv) }, key, b64(enc.ct));
    if (enc.z === "gzip") {
      const ds = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
      buf = await new Response(ds).arrayBuffer();
    }
    return JSON.parse(new TextDecoder().decode(buf));
  }
  async function tryStoredKey() {
    const raw = store.get(KEY_STORE);
    if (!raw) return false;
    try {
      const s = JSON.parse(raw);
      if (s.salt !== enc.salt || s.iter !== enc.iter) return false;
      const key = await crypto.subtle.importKey("raw", b64(s.key), "AES-GCM", false, ["decrypt"]);
      bundle = await decryptWith(key);
      return true;
    } catch { store.del(KEY_STORE); return false; }
  }
  function showLock(msg) {
    $("#app").hidden = true;
    $("#lock").hidden = false;
    $("#lockMsg").textContent = msg || "";
    $("#pw").focus();
  }
  async function unlock(e) {
    e.preventDefault();
    const btn = $("#unlockBtn");
    btn.disabled = true; btn.textContent = "여는 중…";
    try {
      const key = await deriveKey($("#pw").value, b64(enc.salt), enc.iter);
      bundle = await decryptWith(key);
      if ($("#remember").checked) {
        const raw = await crypto.subtle.exportKey("raw", key);
        store.set(KEY_STORE, JSON.stringify({ salt: enc.salt, iter: enc.iter, key: b64e(raw) }));
      }
      $("#pw").value = "";
      start();
    } catch {
      showLock("비밀번호가 맞지 않습니다.");
    } finally {
      btn.disabled = false; btn.textContent = "열기";
    }
  }
  function lockNow() { store.del(KEY_STORE); bundle = null; index = null; showLock(""); }

  // ---------- 난이도 기록 · 질문하기 (01_ENG1~3 과 같은 설문지) ----------
  const TEST_MODE = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname) || /[?&]test\b/.test(location.search);
  const DEVICE_STORE = "math4.device";
  let dev = store.get(DEVICE_STORE);
  if (!dev) { dev = Math.random().toString(36).slice(2, 10); store.set(DEVICE_STORE, dev); }
  function sendRating(cat, item, kind, value) {
    const c = (window.SITE_CONFIG || {}).rating;
    if (!c?.url) return;
    // 로컬 미리보기·테스트(localhost, 파일, ?test)에서는 설문지로 보내지 않는다 (실제 기록 시트에 테스트 값이 쌓이지 않게)
    if (TEST_MODE) { console.info("[test] 기록 전송 생략", cat, item, kind, value); return; }
    const f = c.fields;
    const body = new URLSearchParams();
    body.set(f.cat, cat); body.set(f.item, item); body.set(f.kind, kind); body.set(f.value, value); body.set(f.device, dev);
    fetch(c.url, { method: "POST", mode: "no-cors", body }).catch(() => {});
  }
  function feedbackUrl(ref) {
    const f = (window.SITE_CONFIG || {}).feedback || {};
    if (!f.url) return "";
    const q = new URLSearchParams({ usp: "pp_url" });
    if (f.prefill?.category) q.set(f.prefill.category, f.categoryValue || "미적분Ⅱ");
    if (f.prefill?.ref && ref) q.set(f.prefill.ref, ref);
    return `${f.url}?${q}`;
  }
  const rateBar = (cat, item, opts = ["이해됨:이해됐어요", "헷갈림:아직 헷갈려요", "설명 더:설명 더 ＋"]) =>
    `<div class="rate" data-cat="${esc(cat)}" data-item="${esc(item)}"><span class="lbl">이 설명은</span>
      ${opts.map((o) => { const [v, l] = o.split(":"); return `<button type="button" data-v="${esc(v)}">${esc(l)}</button>`; }).join("")}
      <span class="sent" hidden>✓ 전달됨</span></div>`;

  // ---------- 홈 ----------
  function unitProgress(u) {
    const ids = (u.explainIds || []);
    return ids.filter((id) => explained.get(id)?.level === "ok").length;
  }
  async function renderHome(idx) {
    const units = allUnits(idx);
    const ready = units.filter((u) => u.status === "ready");
    // 홈의 진행 막대: 설명해 보기 질문 중 '설명할 수 있다' 개수
    for (const u of ready) {
      const full = await loadUnit(u.id);
      u.explainIds = (full.explain || []).map((e) => e.id);
    }
    const pc = (await loadPrep()).cards || [];
    let due = 0;
    if (feat("fastTrack")) {
      const all = [];
      for (const u of ready) all.push(...srCards((await loadUnit(u.id)).fast));
      due = reviewQueue(all).length;
    }
    view.innerHTML = `
      <section class="hero">
        <h2 style="margin:0">미적분Ⅱ 개념 노트</h2>
        <p class="muted small">문제 풀이 요령이 아니라, 공식이 왜 그렇게 생겼는지를 내 말로 설명할 수 있게 만드는 노트입니다.</p>
      </section>
      <div class="card how small">
        <b>단원마다 7단계</b>
        <ol class="flow">${TABS.map((t) => `<li>${t.icon} ${esc(t.label)}</li>`).join("")}</ol>
        <span class="muted">마지막에 '설명해 보기'에서 친구에게 설명하듯 적어 보고, 모범 설명과 비교합니다.</span>
      </div>
      ${due ? `<a class="card review-cta" href="#/review"><b>⚡ 오늘의 즉시 떠올리기 ${due}장</b><span class="small muted">복습할 차례인 카드 + 새 카드 ${NEW_PER_DAY}장. 하루 5분.</span></a>` : ""}
      ${idx.chapters.map((ch) => `<div class="group-title">${esc(ch.no)}. ${esc(ch.title)}</div>
        ${prepRow(pc.filter((c) => c.chapter === ch.id))}
        <div class="cat-list">${ch.units.map((x) => unitRow(units.find((u) => u.id === x.id))).join("")}</div>`).join("")}`;
  }
  function prepRow(cards) {
    if (!cards.length) return "";
    return `<div class="prep-row"><span class="prep-lbl">준비 단계 · 선수 개념</span>
      ${cards.map((c) => `<a class="prep-chip${prepSeen.get(c.id) ? " done" : ""}" href="#/p/${esc(c.id)}">${prepSeen.get(c.id) ? "✓ " : ""}${esc(c.title)}<small>${esc(c.grade || "")}</small></a>`).join("")}</div>`;
  }
  function unitRow(u) {
    if (u.status !== "ready") {
      return `<div class="cat planned"><div class="cat-head"><span class="cat-title">${esc(u.title)}</span><span class="pill gray">준비 중</span></div>
        <div class="cat-sub">${esc(u.subtitle || "")}</div></div>`;
    }
    const n = u.explainIds.length;
    const done = unitProgress(u);
    return `<a class="cat" href="#/u/${esc(u.id)}">
      <div class="cat-head"><span class="cat-title">${esc(u.title)}</span>${done === n && n ? `<span class="pill good">설명 완료</span>` : ""}</div>
      <div class="cat-sub">${esc(u.subtitle || "")}</div>
      <div class="bar"><span style="width:${n ? Math.round((done / n) * 100) : 0}%"></span></div>
      <div class="cat-sub">개념 ${u.counts.roots} · 흔들리는 지점 ${u.counts.pitfalls} · 설명해 보기 ${done}/${n}</div></a>`;
  }

  // ---------- 단원 ----------
  const TABS = [
    { id: "why", label: "왜 배우나", short: "왜?", icon: "🤔" },
    { id: "history", label: "누가 왜 만들었나", short: "역사", icon: "📜", feat: "history" },
    { id: "uses", label: "지금 어디에 쓰이나", short: "쓰임", icon: "🌍" },
    { id: "roots", label: "개념의 뿌리", short: "개념", icon: "🌱" },
    { id: "pitfalls", label: "자주 흔들리는 지점", short: "함정", icon: "⚠️" },
    { id: "explain", label: "설명해 보기", short: "설명", icon: "🗣️" },
    { id: "map", label: "개념 지도", short: "지도", icon: "🗺️" },
    { id: "fast", label: "빠른 풀이", short: "빠른 풀이", icon: "⚡", feat: "fastTrack" },
  ];
  const tabsFor = (u) => TABS.filter((t) => (t.id !== "history" || u.history) && (t.id !== "fast" || u.fast) && (!t.feat || feat(t.feat)));

  async function renderUnit(id, tab) {
    const idx = await loadIndex();
    const units = allUnits(idx);
    const meta = units.find((x) => x.id === id);
    const u = await loadUnit(id);
    const tabs = tabsFor(u);
    redraw.clear();
    if (!tabs.some((t) => t.id === tab)) tab = tabs[0].id;
    const ti = tabs.findIndex((t) => t.id === tab);
    view.innerHTML = `
      <a class="crumb" href="#/">← 전체 단원</a>
      <div class="cat-top"><div class="muted small">${esc(meta?.chapter.no || "")}. ${esc(meta?.chapter.title || "")}</div>
        <h2>${esc(u.title)}</h2><div class="one-line">${fmt(u.oneLine)}</div></div>
      <div class="tabs" role="tablist">${tabs.map((t, k) => `<button role="tab" aria-selected="${t.id === tab}" data-tab="${t.id}"><span class="tn">${k + 1}</span>${esc(t.short)}</button>`).join("")}</div>
      <h3 class="tab-h">${tabs[ti].icon} ${esc(tabs[ti].label)}</h3>
      <div id="tabBody"></div>
      <div class="pager">
        ${ti > 0 ? `<a class="btn ghost" href="#/u/${esc(id)}/${tabs[ti - 1].id}">← ${esc(tabs[ti - 1].label)}</a>` : "<span></span>"}
        ${ti < tabs.length - 1 ? `<a class="btn" href="#/u/${esc(id)}/${tabs[ti + 1].id}">${esc(tabs[ti + 1].label)} →</a>` : nextUnitBtn(units, id)}
      </div>`;
    view.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { location.hash = `#/u/${id}/${b.dataset.tab}`; }));
    const sel = view.querySelector(".tabs [aria-selected=true]");
    if (sel) sel.scrollIntoView({ block: "nearest", inline: "center" });
    const body = $("#tabBody");
    if (tab === "why") {
      const pcs = ((await loadPrep()).cards || []).filter((c) => (c.units || []).includes(id));
      if (pcs.length) body.insertAdjacentHTML("beforebegin", `<div class="prep-hint small">🧩 먼저 확인할 선수 개념 (미적분Ⅰ · 대수): ${pcs.map((c) => `<a href="#/p/${esc(c.id)}">${esc(c.title)}</a>`).join(" · ")}</div>`);
    }
    ({ why: tabWhy, history: tabHistory, uses: tabUses, roots: tabRoots, pitfalls: tabPitfalls, explain: tabExplain, map: tabMap, fast: tabFast })[tab](u, body);
  }
  function nextUnitBtn(units, id) {
    const i = units.findIndex((x) => x.id === id);
    const n = units.slice(i + 1).find((x) => x.status === "ready");
    return n ? `<a class="btn" href="#/u/${esc(n.id)}">다음 단원: ${esc(n.title)} →</a>` : `<a class="btn" href="#/">전체 단원으로</a>`;
  }

  function tabWhy(u, body) {
    const w = u.why;
    body.innerHTML = `<article class="card hook-card"><div class="hook">${fmt(w.hook)}</div></article>
      <article class="card sec"><div class="body">${paras(w.body)}</div>
      ${w.question ? `<div class="tip">✍️ ${fmt(w.question)}</div>` : ""}</article>`;
  }
  function tabHistory(u, body) {
    const h = u.history;
    body.innerHTML = `${h.people?.length ? `<div class="people">${h.people.map((p) => `<div class="person">
        <div class="p-name">${esc(p.name)}</div><div class="p-years muted small">${esc(p.years || "")}</div>
        <div class="p-role small">${fmt(p.role)}</div></div>`).join("")}</div>` : ""}
      <article class="card sec"><div class="body">${paras(h.story)}</div>
      ${h.takeaway ? `<div class="tip">💡 ${fmt(h.takeaway)}</div>` : ""}</article>`;
  }
  function tabUses(u, body) {
    body.innerHTML = u.uses.map((x) => `<article class="card sec use">
        <h3>${x.icon ? `${x.icon} ` : ""}${fmt(x.title)}</h3><div class="body">${paras(x.body)}</div>
      </article>`).join("");
  }
  function tableHtml(t) {
    return `<div class="tbl-wrap"><table><thead><tr>${t.head.map((h) => `<th>${fmt(h)}</th>`).join("")}</tr></thead>
      <tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${fmt(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  function tabRoots(u, body) {
    body.innerHTML = u.roots.map((r, k) => `<article class="card sec root" id="${esc(r.id)}">
        <div class="note-head"><span class="pill">개념 ${k + 1}</span>${r.tier === "deep" ? `<span class="pill fl">더 깊이</span>` : ""}</div>
        <h3>${fmt(r.heading)}</h3>
        <div class="body">${paras(r.body)}</div>
        ${r.formula ? `<div class="formula">${fmt(r.formula)}</div>` : ""}
        ${r.widget && feat("interactive") ? `<div class="wg" data-wg="${esc(r.widget.type)}" data-cfg="${esc(JSON.stringify(r.widget))}"></div>` : ""}
        ${r.table ? tableHtml(r.table) : ""}
        ${r.after?.length ? `<div class="body">${paras(r.after)}</div>` : ""}
        ${r.check ? `<div class="nsec"><div class="nlabel">⏱ 30초 확인</div><button type="button" class="drill-q">${fmt(r.check.q)}</button><span class="drill-a" hidden>${fmt(r.check.a)}</span></div>` : ""}
        ${r.tip ? `<div class="tip">${fmt(r.tip)}</div>` : ""}
        ${rateBar(u.id, r.id)}
      </article>`).join("");
    body.querySelectorAll(".wg").forEach((el) => {
      const fn = WIDGETS[el.dataset.wg];
      if (fn) { try { fn(el, JSON.parse(el.dataset.cfg)); } catch (e) { el.textContent = `그래프 오류: ${e.message}`; } }
    });
  }
  function tabPitfalls(u, body) {
    body.innerHTML = `<p class="small muted" style="margin:8px 0 0">왼쪽 생각이 왜 그럴듯해 보이는지, 어디서 어긋나는지를 보세요. 틀린 생각에도 이유가 있습니다.</p>`
      + u.pitfalls.map((p) => `<article class="card pit">
        <div class="pit-wrong"><span class="tag tag-no">흔한 생각</span> ${fmt(p.wrong)}</div>
        <div class="pit-right"><span class="tag tag-ok">바로잡기</span> ${fmt(p.right)}</div>
        <div class="body small">${paras(p.why)}</div>
        ${p.fix ? `<div class="tip">🧷 기억법: ${fmt(p.fix)}</div>` : ""}
        ${rateBar(u.id, p.id)}
      </article>`).join("");
  }
  const LEVELS = [["ok", "설명할 수 있다"], ["half", "반쯤"], ["no", "아직 못 하겠다"]];
  function tabExplain(u, body) {
    body.innerHTML = `<p class="small muted" style="margin:8px 0 0">공식을 모르는 친구에게 말로 설명한다고 생각하고 적어 보세요. 다 적은 뒤에 '비교하기'를 누르면 꼭 들어가야 할 내용과 모범 설명이 나옵니다.</p>`
      + u.explain.map((e, k) => {
        const s = explained.get(e.id) || {};
        return `<article class="card ex-q" data-id="${esc(e.id)}">
          <div class="q-meta"><span class="pill">설명 ${k + 1}</span>${e.tier === "deep" ? `<span class="pill fl">더 깊이</span>` : ""}
            ${s.level ? `<span class="pill ${s.level === "ok" ? "good" : s.level === "half" ? "student" : "bad"}">${LEVELS.find((l) => l[0] === s.level)[1]}</span>` : ""}</div>
          <div class="q-text">${fmt(e.q)}</div>
          ${e.hint ? `<details class="hint"><summary>힌트</summary><div class="small">${fmt(e.hint)}</div></details>` : ""}
          <textarea class="w-input" rows="4" placeholder="내 말로 설명해 보기 (수식은 2^0 처럼 써도 됩니다)">${esc(s.text || "")}</textarea>
          <button type="button" class="btn ghost small cmp" style="margin-top:8px">비교하기</button>
          <div class="cmp-body" hidden>
            <div class="nlabel" style="margin-top:12px">꼭 들어가야 할 내용 (내 설명에 있으면 체크)</div>
            <ul class="pts-check">${e.points.map((pt, j) => `<li><label><input type="checkbox" data-j="${j}"> <span>${fmt(pt)}</span></label></li>`).join("")}</ul>
            <div class="nlabel">모범 설명</div>
            <div class="model">${paras(e.model)}</div>
            <div class="self"><span class="small muted">나는 지금</span>${LEVELS.map(([v, l]) => `<button type="button" class="btn ghost small lv${s.level === v ? " on" : ""}" data-v="${v}">${l}</button>`).join("")}</div>
            ${feat("sendExplain") ? `<button type="button" class="linkish send">내 설명을 선생님께 보내기</button><span class="small sent-ok" hidden>✓ 보냈어요</span>` : ""}
          </div>
        </article>`;
      }).join("");
    body.querySelectorAll(".ex-q").forEach((card) => {
      const id = card.dataset.id;
      const ta = $("textarea", card);
      ta.addEventListener("input", () => explained.put(id, { text: ta.value }));
      $(".cmp", card).addEventListener("click", (ev) => { $(".cmp-body", card).hidden = false; ev.target.remove(); });
      card.querySelectorAll(".lv").forEach((b) => b.addEventListener("click", () => {
        explained.put(id, { level: b.dataset.v });
        card.querySelectorAll(".lv").forEach((x) => x.classList.toggle("on", x === b));
        const got = [...card.querySelectorAll(".pts-check input")].filter((c) => c.checked).length;
        sendRating(u.id, id, "설명", `${b.dataset.v} (${got}/${card.querySelectorAll(".pts-check input").length})`);
      }));
      const send = $(".send", card);
      if (send) send.addEventListener("click", () => {
        const t = ta.value.trim();
        if (!t) { ta.focus(); return; }
        sendRating(u.id, id, "설명글", t.slice(0, 1500));
        send.hidden = true; $(".sent-ok", card).hidden = false;
      });
    });
  }
  // 개념 지도: 노드는 HTML(수식 가능), 선은 그 아래 SVG. x 는 가로 % (중심), row 는 줄 번호.
  function tabMap(u, body) {
    const m = u.map;
    const ROW = 92;
    const rows = Math.max(...m.nodes.map((n) => n.row)) + 1;
    const H = rows * ROW;
    const pos = Object.fromEntries(m.nodes.map((n) => [n.id, { x: n.x, y: n.row * ROW + ROW / 2 }]));
    const kinds = { prev: "이미 배운 것", core: "이 단원", next: "앞으로 이어지는 곳" };
    body.innerHTML = `${m.intro ? `<p class="small muted" style="margin:8px 0 0">${fmt(m.intro)}</p>` : ""}
      <div class="legend small">${Object.entries(kinds).map(([k, l]) => `<span><i class="dot ${k}"></i>${l}</span>`).join("")}</div>
      <div class="cmap" style="height:${H}px">
        <svg class="cmap-lines" aria-hidden="true"></svg>
        ${(m.edges || []).filter((e) => e[2]).map(([a, b, l]) => {
          const p = pos[a], q = pos[b];
          return `<span class="cmap-el" style="left:${(p.x + q.x) / 2}%;top:${(p.y + q.y) / 2}px">${fmt(l)}</span>`;
        }).join("")}
        ${m.nodes.map((n) => `<button type="button" class="cnode ${n.kind}" data-n="${esc(n.id)}" style="left:${n.x}%;top:${n.row * ROW + ROW / 2}px">
          <span class="cl">${fmt(n.label)}</span>${n.sub ? `<span class="cs">${fmt(n.sub)}</span>` : ""}</button>`).join("")}
      </div>
      <div id="nodeInfo" class="card small muted">노드를 누르면 설명이 나옵니다.</div>
      ${m.summary ? `<article class="card sec"><div class="nlabel">한 장 요약</div><div class="body">${paras(m.summary)}</div></article>` : ""}`;
    // 선은 실제 픽셀 좌표로 그린다 (화살촉이 찌그러지지 않게). 화면 폭이 바뀌면 다시 그린다.
    const svg = $(".cmap-lines", body);
    const drawLines = () => {
      if (!svg.isConnected) { redraw.delete(drawLines); return; }
      const W = svg.parentElement.clientWidth;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const hl = new Set([...svg.querySelectorAll("line.hl")].map((l) => l.dataset.e));
      svg.innerHTML = `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:var(--muted)"/></marker></defs>`
        + (m.edges || []).map(([a, b]) => {
          const p = pos[a], q = pos[b];
          const x1 = (p.x / 100) * W, x2 = (q.x / 100) * W;
          // 노드 위·아래 가장자리에서 끝나도록 줄인다 (노드 높이 약 54px)
          const s = Math.sign(q.y - p.y) * 28;
          const e = `${a}|${b}`;
          return `<line class="${hl.has(e) ? "hl" : ""}" data-e="${esc(e)}" x1="${x1}" y1="${p.y + s}" x2="${x2}" y2="${q.y - s}" marker-end="url(#ah)"/>`;
        }).join("");
    };
    drawLines();
    redraw.add(drawLines);
    const info = $("#nodeInfo");
    body.querySelectorAll(".cnode").forEach((b) => b.addEventListener("click", () => {
      const n = m.nodes.find((x) => x.id === b.dataset.n);
      body.querySelectorAll(".cnode").forEach((x) => x.classList.toggle("sel", x === b));
      body.querySelectorAll(".cmap-lines line").forEach((ln) => ln.classList.toggle("hl", ln.dataset.e.split("|").includes(n.id)));
      const goto = n.unit && n.unit !== u.id ? `<a class="btn small" style="margin-top:8px" href="#/u/${esc(n.unit)}">${esc(n.unitLabel || "그 단원으로")} →</a>` : "";
      const pv = n.prep ? `<a class="btn ghost small" style="margin-top:8px" href="#/p/${esc(n.prep)}">선수 개념 다시 보기 →</a>` : "";
      const root = n.root ? `<a class="btn ghost small" style="margin-top:8px" href="#/u/${esc(u.id)}/roots" data-scroll="${esc(n.root)}">개념 설명 보기 →</a>` : "";
      info.classList.remove("muted");
      info.innerHTML = `<b>${fmt(n.label)}</b> <span class="pill ${n.kind === "core" ? "" : "gray"}">${kinds[n.kind]}</span><div style="margin-top:6px">${fmt(n.desc || "")}</div>${root} ${pv} ${goto}`;
    }));
  }

  // ---------- 빠른 풀이 ----------
  // 간격 반복 (라이트너 상자): 맞히면 다음 상자(1→2→4→7→15일 뒤), 틀리면 상자 0 (오늘 다시)
  const SR_STORE = "math4.sr.v1";            // { 카드id: { box, due:"YYYY-MM-DD" } }
  const TIMED_STORE = "math4.timed.v1";      // { 문제id: { ok, sec, tag, at, tries } }
  const SR_DAYS = [0, 1, 2, 4, 7, 15];
  const today = () => new Date().toISOString().slice(0, 10);
  const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const jsonStore = (key) => {
    let d = {};
    try { d = JSON.parse(store.get(key) || "{}") || {}; } catch { d = {}; }
    return { get: (id) => d[id], put(id, v) { d[id] = v; store.set(key, JSON.stringify(d)); }, all: () => d };
  };
  const sr = jsonStore(SR_STORE);
  const timed = jsonStore(TIMED_STORE);
  // 즉시 떠올리기 카드 = recall + 첫 수(cue → move)
  const srCards = (f) => !f ? [] : [
    ...(f.recall || []).map((c) => ({ id: c.id, q: c.q, a: c.a, kind: "공식" })),
    ...(f.firstMoves || []).map((c) => ({ id: c.id, q: `이 조건이 보이면 첫 줄은? — ${c.cue}`, a: c.move, kind: "첫 수" })),
  ];
  const srDue = (f) => srCards(f).filter((c) => { const s0 = sr.get(c.id); return !s0 || s0.due <= today(); });
  // 전체 복습은 하루에 새 카드를 NEW_PER_DAY 장까지만 섞는다 (첫날 수백 장이 쏟아지지 않게)
  const NEW_PER_DAY = 15;
  const reviewQueue = (cards) => {
    const seen = cards.filter((c) => sr.get(c.id) && sr.get(c.id).due <= today());
    const fresh = cards.filter((c) => !sr.get(c.id)).slice(0, NEW_PER_DAY);
    return [...seen, ...fresh];
  };
  function srGrade(id, ok) {
    const s0 = sr.get(id) || { box: 0 };
    const box = ok ? Math.min((s0.box || 0) + 1, SR_DAYS.length - 1) : 0;
    sr.put(id, { box, due: addDays(SR_DAYS[box]) });
  }
  // 카드 넘기기 화면 (단원 하나 또는 전체 복습)
  function srDeck(el, cards, onDone) {
    let k = 0, okN = 0;
    const show = () => {
      if (k >= cards.length) {
        el.innerHTML = `<div class="card sr-done"><b>오늘 볼 카드를 다 봤습니다.</b><div class="small muted" style="margin-top:4px">${cards.length}장 중 ${okN}장 바로 떠올림. 모른 카드는 오늘 안에 다시 나옵니다.</div>
          ${cards.length - okN ? `<button type="button" class="btn small" style="margin-top:10px" data-again>모른 카드 다시 보기</button>` : ""}</div>`;
        const ag = el.querySelector("[data-again]");
        if (ag) ag.addEventListener("click", () => srDeck(el, cards.filter((c) => sr.get(c.id)?.box === 0), onDone));
        if (onDone) onDone();
        return;
      }
      const c = cards[k];
      el.innerHTML = `<div class="card sr-card">
        <div class="q-meta"><span class="pill">${esc(c.kind)}</span>${c.unitTitle ? `<span class="pill gray">${esc(c.unitTitle)}</span>` : ""}<span class="small muted" style="margin-left:auto">${k + 1} / ${cards.length}</span></div>
        <div class="sr-q">${fmt(c.q)}</div>
        <button type="button" class="btn ghost" style="width:100%" data-flip>머릿속으로 떠올린 뒤 → 답 보기</button>
        <div class="sr-a" hidden><div class="model">${fmt(c.a)}</div>
          <div class="self"><button type="button" class="btn small" data-ok="1">바로 떠올랐다</button><button type="button" class="btn ghost small" data-ok="0">못 떠올렸다</button></div></div>
      </div>`;
      el.querySelector("[data-flip]").addEventListener("click", (e) => { e.target.remove(); el.querySelector(".sr-a").hidden = false; });
      el.querySelectorAll("[data-ok]").forEach((b) => b.addEventListener("click", () => {
        const ok = b.dataset.ok === "1"; if (ok) okN += 1;
        srGrade(c.id, ok); k += 1; show();
      }));
    };
    show();
  }
  const SLOW_TAGS = ["첫 수 막힘", "계산", "실수", "개념"];
  const FAST_SUB = [["moves", "첫 수"], ["short", "지름길"], ["recall", "즉시 떠올리기"], ["timed", "시간 재기"]];
  let fastSub = "moves", fastUnit = "";
  function tabFast(u, body) {
    const f = u.fast;
    if (u.id !== fastUnit) { fastSub = "moves"; fastUnit = u.id; }
    const dueN = srDue(f).length;
    const tdone = (f.timed || []).filter((t) => timed.get(t.id)).length;
    body.innerHTML = `<p class="small muted" style="margin:8px 0 0">개념을 다 이해한 다음, 시험 시간에 덜 헤매도록 정리한 곳입니다. 많이 푸는 대신 <b>첫 줄을 바로 떠올리는 것</b>을 목표로 합니다.</p>
      <div class="seg fast-seg">${FAST_SUB.map(([k, l]) => `<button type="button" data-sub="${k}" class="${k === fastSub ? "on" : ""}">${l}${k === "recall" && dueN ? ` <span class="badge">${dueN}</span>` : ""}${k === "timed" ? ` <small>${tdone}/${(f.timed || []).length}</small>` : ""}</button>`).join("")}</div>
      <div id="fastBody"></div>`;
    body.querySelectorAll("[data-sub]").forEach((b) => b.addEventListener("click", () => { fastSub = b.dataset.sub; tabFast(u, body); }));
    const fb = $("#fastBody", body);
    if (fastSub === "moves") {
      fb.innerHTML = `<p class="small muted">왼쪽 조건을 보고 첫 줄을 먼저 떠올린 뒤 눌러 확인하세요. 이 카드들은 '즉시 떠올리기'에도 섞여 나옵니다.</p>
        <ol class="moves">${(f.firstMoves || []).map((m) => `<li class="card move">
          <div class="mv-cue">${fmt(m.cue)}</div>
          <button type="button" class="drill-q">첫 줄은?</button>
          <div class="drill-a" hidden><div class="mv-move">→ ${fmt(m.move)}</div>${m.why ? `<div class="small muted">왜: ${fmt(m.why)}</div>` : ""}${m.ex ? `<div class="small mv-ex">예: ${fmt(m.ex)}</div>` : ""}</div>
        </li>`).join("")}</ol>`;
    } else if (fastSub === "short") {
      fb.innerHTML = (f.shortcuts || []).map((c) => `<article class="card sec">
          <div class="note-head"><span class="pill">지름길</span></div>
          <h3>${fmt(c.title)}</h3>
          <div class="body">${paras(c.how)}</div>
          ${c.why ? `<div class="tip">🔎 왜 되나: ${fmt(c.why)}</div>` : ""}
          ${c.ex ? `<div class="nsec"><div class="nlabel">예</div><div class="body">${paras(c.ex)}</div></div>` : ""}
          ${c.warn ? `<div class="notice small" style="margin-top:10px">⚠️ ${fmt(c.warn)}</div>` : ""}
          ${rateBar(u.id, c.id)}
        </article>`).join("");
    } else if (fastSub === "recall") {
      const due = srDue(f);
      fb.innerHTML = `<p class="small muted">맞히면 1일 → 2일 → 4일 → 7일 → 15일 간격으로 다시 나오고, 못 떠올리면 오늘 다시 나옵니다. 이 기기에만 저장됩니다.</p><div id="deck"></div>
        <details class="more"><summary>카드 전체 목록 (${srCards(f).length}장)</summary><ul class="nlist" style="margin-top:8px">${srCards(f).map((c) => `<li>${fmt(c.q)} <span class="muted">→ ${fmt(c.a)}</span></li>`).join("")}</ul></details>`;
      if (due.length) srDeck($("#deck", fb), due, null);
      else $("#deck", fb).innerHTML = `<div class="card small">오늘 볼 카드가 없습니다. 다음 복습일에 다시 나옵니다. 🎉</div>`;
    } else {
      renderTimed(u, fb);
    }
  }
  let tTimer = null;
  function renderTimed(u, fb) {
    const list = u.fast.timed || [];
    const rows = list.map((t) => timed.get(t.id)).filter(Boolean);
    const tags = {};
    rows.forEach((r) => { if (r.tag) tags[r.tag] = (tags[r.tag] || 0) + 1; });
    fb.innerHTML = `<p class="small muted">시작을 누르면 시간이 갑니다. 목표 시간 안에 첫 줄을 쓰고 답을 고르세요. 틀렸거나 느렸다면 이유를 하나 고르세요. 그 이유가 다음에 무엇을 연습할지 알려 줍니다.</p>
      ${Object.keys(tags).length ? `<div class="card small"><b>내 느린 이유</b> ${Object.entries(tags).map(([k, v]) => `<span class="pill gray">${esc(k)} ${v}</span>`).join(" ")}
        <div class="muted" style="margin-top:4px">${tags["첫 수 막힘"] ? "첫 수가 막힌다면 '첫 수' 카드를 즉시 떠올리기로 더 돌리세요. " : ""}${tags["개념"] ? "개념 때문이라면 '개념의 뿌리'와 '설명해 보기'로 돌아가세요. " : ""}${tags["계산"] || tags["실수"] ? "계산·실수는 '지름길'의 검산 방법(특수값 대입)을 써 보세요." : ""}</div></div>` : ""}
      ${list.map((t, i) => {
        const r = timed.get(t.id);
        return `<article class="card tq" data-id="${esc(t.id)}">
          <div class="q-meta"><span class="pill">문제 ${i + 1}</span><span class="pill gray">목표 ${t.sec}초</span>
            ${r ? `<span class="pill ${r.ok ? "good" : "bad"}">${r.ok ? "맞음" : "틀림"} · ${r.sec}초${r.tag ? ` · ${esc(r.tag)}` : ""}</span>` : ""}
            <span class="timer-s" hidden>0초</span></div>
          <div class="q-text">${fmt(t.q)}</div>
          <button type="button" class="btn small t-start">시작</button>
          <div class="t-body" hidden>
            <div class="choices">${t.choices.map((c, j) => `<button type="button" data-j="${j}"><span class="cn">${"①②③④⑤"[j]}</span><span>${fmt(c)}</span></button>`).join("")}</div>
            <div class="explain" hidden></div>
          </div>
        </article>`;
      }).join("")}`;
    fb.querySelectorAll(".tq").forEach((card) => {
      const t = list.find((x) => x.id === card.dataset.id);
      const tm = $(".timer-s", card);
      let t0 = 0;
      $(".t-start", card).addEventListener("click", (e) => {
        e.target.remove(); $(".t-body", card).hidden = false; tm.hidden = false;
        clearInterval(tTimer); t0 = Date.now();
        tTimer = setInterval(() => { const sec = Math.round((Date.now() - t0) / 1000); tm.textContent = `${sec}초`; tm.classList.toggle("over", sec > t.sec); }, 500);
      });
      card.querySelectorAll(".choices button").forEach((b) => b.addEventListener("click", () => {
        clearInterval(tTimer);
        const sec = Math.round((Date.now() - t0) / 1000), j = Number(b.dataset.j), ok = j === t.answer;
        card.querySelectorAll(".choices button").forEach((x, xi) => { x.disabled = true; if (xi === t.answer) x.classList.add("correct"); });
        if (!ok) b.classList.add("picked-wrong");
        const prev = timed.get(t.id);
        const rec = { ok, sec, tag: "", at: today(), tries: (prev?.tries || 0) + 1 };
        timed.put(t.id, rec);
        sendRating(u.id, t.id, "풀이", `${ok ? "정답" : "오답"}:${j + 1} (${sec}초/${t.sec}초)`);
        const slow = !ok || sec > t.sec;
        const ex = $(".explain", card);
        ex.hidden = false;
        ex.innerHTML = `<div class="verdict ${ok ? "ok" : "no"}">${ok ? "정답" : "오답"} · ${sec}초 ${sec > t.sec ? `(목표 ${t.sec}초 초과)` : `(목표 ${t.sec}초 안)`}</div>
          ${t.move ? `<div class="small"><b>첫 줄</b> ${fmt(t.move)}</div>` : ""}
          <div class="body">${paras(t.solution)}</div>
          ${slow ? `<div class="nlabel" style="margin-top:10px">느렸거나 틀린 이유는?</div><div class="self">${SLOW_TAGS.map((g) => `<button type="button" class="btn ghost small" data-tag="${esc(g)}">${esc(g)}</button>`).join("")}</div>` : ""}`;
        ex.querySelectorAll("[data-tag]").forEach((tb) => tb.addEventListener("click", () => {
          timed.put(t.id, { ...rec, tag: tb.dataset.tag });
          sendRating(u.id, t.id, "느린 이유", tb.dataset.tag);
          ex.querySelectorAll("[data-tag]").forEach((x) => { x.classList.toggle("on", x === tb); x.classList.toggle("lv", true); });
        }));
      }));
    });
  }
  async function renderReview() {
    const idx = await loadIndex();
    const cards = [];
    for (const m of allUnits(idx).filter((x) => x.status === "ready")) {
      const u = await loadUnit(m.id);
      srCards(u.fast).forEach((c) => cards.push({ ...c, unitTitle: u.title }));
    }
    const q = reviewQueue(cards);
    view.innerHTML = `<a class="crumb" href="#/">← 전체 단원</a><h2>⚡ 오늘의 즉시 떠올리기</h2>
      <p class="small muted">복습할 차례가 된 카드와, 아직 안 본 새 카드 ${NEW_PER_DAY}장까지를 모았습니다. 하루 5분이면 충분합니다. 단원별로 몰아서 보려면 각 단원의 '빠른 풀이 → 즉시 떠올리기'를 쓰세요.</p><div id="deck"></div>`;
    if (q.length) srDeck($("#deck"), q.sort(() => Math.random() - 0.5), null);
    else $("#deck").innerHTML = `<div class="card small">오늘 볼 카드가 없습니다. 🎉</div>`;
  }

  // ---------- 인터랙티브 그래프 ----------
  // 캔버스 좌표계: 수학 좌표 (x, y) → 화면. 색은 CSS 변수(밝은·어두운 화면)를 따른다.
  function makePlot(el, { xmin, xmax, ymin, ymax, ratio = 0.72, xstep = 1, ystep = 1, xlabels, ylabels }) {
    const cv = document.createElement("canvas");
    cv.className = "plot";
    el.appendChild(cv);
    const P = { xmin, xmax, ymin, ymax, cv };
    const fit = () => {
      const w = Math.min(innerW(cv.parentElement) || 320, 640);
      const h = Math.round(w * ratio);
      const dpr = window.devicePixelRatio || 1;
      cv.width = w * dpr; cv.height = h * dpr; cv.style.width = `${w}px`; cv.style.height = `${h}px`;
      P.w = w; P.h = h; P.ctx = cv.getContext("2d"); P.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    P.X = (x) => ((x - P.xmin) / (P.xmax - P.xmin)) * P.w;
    P.Y = (y) => P.h - ((y - P.ymin) / (P.ymax - P.ymin)) * P.h;
    P.clear = () => {
      const c = P.ctx;
      c.clearRect(0, 0, P.w, P.h);
      c.lineWidth = 1; c.strokeStyle = cssVar("--line"); c.fillStyle = cssVar("--muted"); c.font = "11px Pretendard, sans-serif";
      for (let x = Math.ceil(P.xmin / xstep) * xstep; x <= P.xmax + 1e-9; x += xstep) {
        c.beginPath(); c.moveTo(P.X(x), 0); c.lineTo(P.X(x), P.h); c.stroke();
      }
      for (let y = Math.ceil(P.ymin / ystep) * ystep; y <= P.ymax + 1e-9; y += ystep) {
        c.beginPath(); c.moveTo(0, P.Y(y)); c.lineTo(P.w, P.Y(y)); c.stroke();
      }
      c.strokeStyle = cssVar("--muted"); c.lineWidth = 1.4;
      if (P.ymin <= 0 && P.ymax >= 0) { c.beginPath(); c.moveTo(0, P.Y(0)); c.lineTo(P.w, P.Y(0)); c.stroke(); }
      if (P.xmin <= 0 && P.xmax >= 0) { c.beginPath(); c.moveTo(P.X(0), 0); c.lineTo(P.X(0), P.h); c.stroke(); }
      const y0 = Math.min(Math.max(P.Y(0), 12), P.h - 4);
      const x0 = Math.min(Math.max(P.X(0), 2), P.w - 24);
      (xlabels || []).forEach((x) => c.fillText(String(x), P.X(x) + 2, y0 + (P.Y(0) > P.h - 14 ? -4 : 12)));
      (ylabels || []).forEach((y) => c.fillText(String(y), x0 + 3, P.Y(y) - 3));
    };
    P.fn = (f, color, width = 2.5, from = P.xmin, to = P.xmax) => {
      const c = P.ctx; c.strokeStyle = color; c.lineWidth = width; c.beginPath();
      let pen = false;
      const N = 400;
      for (let i = 0; i <= N; i++) {
        const x = from + ((to - from) * i) / N;
        const y = f(x);
        if (!Number.isFinite(y) || y > P.ymax + (P.ymax - P.ymin) || y < P.ymin - (P.ymax - P.ymin)) { pen = false; continue; }
        pen ? c.lineTo(P.X(x), P.Y(y)) : c.moveTo(P.X(x), P.Y(y));
        pen = true;
      }
      c.stroke();
    };
    P.hline = (y, color, dash = [5, 4]) => { const c = P.ctx; c.save(); c.setLineDash(dash); c.strokeStyle = color; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, P.Y(y)); c.lineTo(P.w, P.Y(y)); c.stroke(); c.restore(); };
    P.vline = (x, color, dash = [5, 4]) => { const c = P.ctx; c.save(); c.setLineDash(dash); c.strokeStyle = color; c.lineWidth = 1.5; c.beginPath(); c.moveTo(P.X(x), 0); c.lineTo(P.X(x), P.h); c.stroke(); c.restore(); };
    P.dot = (x, y, color, r = 5, label) => {
      const c = P.ctx; c.fillStyle = color; c.beginPath(); c.arc(P.X(x), P.Y(y), r, 0, Math.PI * 2); c.fill();
      if (label) { c.font = "600 12px Pretendard, sans-serif"; c.fillText(label, P.X(x) + 7, P.Y(y) - 7); }
    };
    P.text = (s, x, y, color, font = "600 12px Pretendard, sans-serif") => { const c = P.ctx; c.fillStyle = color; c.font = font; c.fillText(s, x, y); };
    return P;
  }
  // 슬라이더 한 줄: 라벨 · 값 표시
  function slider(el, { label, min, max, step, value, show = (v) => v }) {
    const row = document.createElement("label");
    row.className = "sl";
    row.innerHTML = `<span class="sl-l">${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}"><span class="sl-v"></span>`;
    el.appendChild(row);
    const inp = $("input", row), out = $(".sl-v", row);
    const get = () => Number(inp.value);
    const upd = () => { out.innerHTML = show(get()); };
    upd();
    return { get, on(f) { inp.addEventListener("input", () => { upd(); f(); }); }, set(v) { inp.value = v; upd(); } };
  }
  function seg(el, opts, value) {
    const box = document.createElement("div");
    box.className = "seg";
    box.innerHTML = opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" class="${String(v) === String(value) ? "on" : ""}">${fmt(l)}</button>`).join("");
    el.appendChild(box);
    let cur = value, cb = () => {};
    box.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      cur = b.dataset.v; box.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); cb();
    }));
    return { get: () => cur, on(f) { cb = f; } };
  }
  // 패딩을 뺀 안쪽 폭 (캔버스가 상자 밖으로 넘치지 않게)
  const innerW = (el) => { const cs = getComputedStyle(el); return el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };
  const readout = (el) => { const d = document.createElement("div"); d.className = "ro"; el.appendChild(d); return d; };
  const wgHead = (el, title, hint) => { el.insertAdjacentHTML("beforeend", `<div class="wg-h">📈 ${fmt(title)}</div>${hint ? `<div class="wg-hint small muted">${fmt(hint)}</div>` : ""}`); };
  const num = (v, d = 4) => { const s = Number(v).toFixed(d).replace(/\.?0+$/, ""); return s === "-0" ? "0" : s; };
  const frac = (b, n) => (n >= 0 ? String(b ** n) : `\\frac{1}{${b ** -n}}`);
  const redraw = new Set();
  window.addEventListener("resize", () => redraw.forEach((f) => f()));

  // 정수 · 분수 꼴로 짧게 (좌표 표시용)
  const nf = (v) => num(Math.round(v * 100) / 100, 2);
  const signed = (v, d = 2) => (v >= 0 ? `+${num(v, d)}` : `-${num(-v, d)}`);
  // 선분 · 점선 · 화살표 (수학 좌표)
  const seg2 = (P, x1, y1, x2, y2, color, width = 2, dash = []) => {
    const c = P.ctx; c.save(); c.setLineDash(dash); c.strokeStyle = color; c.lineWidth = width;
    c.beginPath(); c.moveTo(P.X(x1), P.Y(y1)); c.lineTo(P.X(x2), P.Y(y2)); c.stroke(); c.restore();
  };
  const circ = (P, a, b, r, color, width = 2.5, fill) => {
    const c = P.ctx; const rx = (r / (P.xmax - P.xmin)) * P.w, ry = (r / (P.ymax - P.ymin)) * P.h;
    c.save(); c.beginPath(); c.ellipse(P.X(a), P.Y(b), rx, ry, 0, 0, Math.PI * 2);
    if (fill) { c.fillStyle = fill; c.fill(); }
    c.strokeStyle = color; c.lineWidth = width; c.stroke(); c.restore();
  };
  // 직선 ax + by + c = 0 을 화면 끝까지
  const lineABC = (P, a, b, c0, color, width = 2.5, dash = []) => {
    if (Math.abs(b) > 1e-9) seg2(P, P.xmin, -(a * P.xmin + c0) / b, P.xmax, -(a * P.xmax + c0) / b, color, width, dash);
    else seg2(P, -c0 / a, P.ymin, -c0 / a, P.ymax, color, width, dash);
  };
  const poly = (P, pts, stroke, fill) => {
    const c = P.ctx; c.save(); c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(P.X(x), P.Y(y)) : c.moveTo(P.X(x), P.Y(y))));
    c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); c.restore();
  };

  // ---------- 미적분 그래프 도우미 ----------
  // f 와 y = base 사이 칠하기 (a → b)
  const fillUnder = (P, f, a, b, color, base = 0) => {
    if (b <= a) return;
    const c = P.ctx; c.save(); c.fillStyle = color; c.beginPath(); c.moveTo(P.X(a), P.Y(base));
    const N = 240;
    for (let i = 0; i <= N; i++) { const x = a + ((b - a) * i) / N; c.lineTo(P.X(x), P.Y(f(x))); }
    c.lineTo(P.X(b), P.Y(base)); c.closePath(); c.fill(); c.restore();
  };
  // 두 곡선 사이 칠하기
  const fillBetween = (P, f, g, a, b, color) => {
    if (b <= a) return;
    const c = P.ctx; c.save(); c.fillStyle = color; c.beginPath();
    const N = 240;
    for (let i = 0; i <= N; i++) { const x = a + ((b - a) * i) / N; i ? c.lineTo(P.X(x), P.Y(f(x))) : c.moveTo(P.X(x), P.Y(f(x))); }
    for (let i = N; i >= 0; i--) { const x = a + ((b - a) * i) / N; c.lineTo(P.X(x), P.Y(g(x))); }
    c.closePath(); c.fill(); c.restore();
  };
  // 빈 점 (구멍): 그 점의 함수값이 없거나 다른 곳에 있다
  const hole = (P, x, y, color, r = 5) => {
    const c = P.ctx; c.save(); c.beginPath(); c.arc(P.X(x), P.Y(y), r, 0, Math.PI * 2);
    c.fillStyle = cssVar("--bg"); c.fill(); c.strokeStyle = color; c.lineWidth = 2; c.stroke(); c.restore();
  };
  // 점 (x0, y0) 을 지나고 기울기 m 인 직선 (화면 끝까지 또는 x0 ± len)
  const tline = (P, x0, y0, m, color, width = 2, len, dash = []) => {
    const a = len ? x0 - len : P.xmin, b = len ? x0 + len : P.xmax;
    seg2(P, a, y0 + m * (a - x0), b, y0 + m * (b - x0), color, width, dash);
  };
  // 수치 적분 (심프슨)
  const integ = (f, a, b, n = 400) => {
    if (a === b) return 0;
    const h = (b - a) / n; let s = f(a) + f(b);
    for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
    return (s * h) / 3;
  };
  // 구간 [a, b] 에서 f(x) = k 인 x 들 (부호가 바뀌는 곳을 이분법으로)
  const solveIn = (f, k, a, b, N = 600) => {
    const out = [];
    let x0 = a, v0 = f(a) - k;
    if (Math.abs(v0) < 1e-9) out.push(a);
    for (let i = 1; i <= N; i++) {
      const x1 = a + ((b - a) * i) / N, v1 = f(x1) - k;
      if (Math.abs(v1) < 1e-9) { out.push(x1); }
      else if (v0 * v1 < 0 && Math.abs(v0) > 1e-9) {
        let lo = x0, hi = x1;
        for (let j = 0; j < 50; j++) { const m = (lo + hi) / 2; ((f(m) - k) * v0 > 0) ? (lo = m) : (hi = m); }
        out.push((lo + hi) / 2);
      }
      x0 = x1; v0 = v1;
    }
    return out.filter((x, i) => !i || Math.abs(x - out[i - 1]) > 1e-6);
  };
  const H_LIST = [1, 0.5, 0.1, 0.01, 0.001];
  const hShow = (i) => `${H_LIST[i]}`;
  const fx = (v, d = 4) => (Number.isFinite(v) ? num(v, d) : v > 0 ? "\\infty" : "-\\infty");

  const WIDGETS = {
    // 함수의 극한: x 가 a 에 다가갈 때 f(x) 가 다가가는 값 (함수값과는 따로)
    "limit-approach"(el, cfg) {
      wgHead(el, cfg.title || "x 가 1 에 다가갈 때", "함수 모양을 고르고, 아래 막대로 x 를 1 에 가까이 가져가 보세요. 주황 점은 왼쪽에서, 초록 점은 오른쪽에서 다가갑니다.");
      const K = {
        hole: { l: "구멍", tex: "f(x)=\\frac{x^2-1}{x-1}", f: (x) => x + 1, fa: null, L: 2, R: 2 },
        redef: { l: "점이 따로", tex: "f(x)=\\begin{cases}x+1 & (x\\neq1)\\\\ 3 & (x=1)\\end{cases}", f: (x) => x + 1, fa: 3, L: 2, R: 2 },
        jump: { l: "끊김", tex: "f(x)=\\begin{cases}x+1 & (x<1)\\\\ x-1 & (x\\ge1)\\end{cases}", f: (x) => (x < 1 ? x + 1 : x - 1), fa: 0, L: 2, R: 0 },
        blow: { l: "치솟음", tex: "f(x)=\\frac{1}{(x-1)^2}", f: (x) => 1 / ((x - 1) ** 2), fa: null, L: Infinity, R: Infinity },
        cont: { l: "이어짐", tex: "f(x)=\\frac12x^2+1", f: (x) => x * x / 2 + 1, fa: 1.5, L: 1.5, R: 1.5 },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "hole");
      const P = makePlot(el, { xmin: -1, xmax: 3, ymin: -1, ymax: 4.5, ratio: 0.85, xstep: 0.5, ystep: 0.5, xlabels: [1, 2], ylabels: [1, 2, 3, 4] });
      const sh = slider(el, { label: "|x−1|", min: 0, max: 4, step: 1, value: 1, show: hShow });
      const box = readout(el);
      const draw = () => {
        const k = K[pick.get()], h = H_LIST[sh.get()], a = 1;
        P.clear();
        P.vline(a, cssVar("--muted"));
        if (pick.get() === "jump") {
          P.fn(k.f, cssVar("--accent"), 3, P.xmin, a - 1e-6); P.fn(k.f, cssVar("--accent"), 3, a, P.xmax);
          hole(P, a, 2, cssVar("--accent")); P.dot(a, 0, cssVar("--accent"), 5);
        } else if (pick.get() === "blow") {
          P.fn(k.f, cssVar("--accent"), 3, P.xmin, a - 0.02); P.fn(k.f, cssVar("--accent"), 3, a + 0.02, P.xmax);
        } else {
          P.fn(k.f, cssVar("--accent"), 3);
          if (pick.get() !== "cont") hole(P, a, 2, cssVar("--accent"));
          if (k.fa !== null) P.dot(a, k.fa, cssVar("--accent"), 5);
        }
        const yl = k.f(a - h), yr = k.f(a + h);
        const clampY = (y) => Math.min(y, P.ymax - 0.15);
        P.dot(a - h, clampY(yl), cssVar("--warn"), 6); P.dot(a + h, clampY(yr), cssVar("--good"), 6);
        if (yl < P.ymax) P.hline(yl, cssVar("--warn"), [2, 4]);
        if (yr < P.ymax) P.hline(yr, cssVar("--good"), [2, 4]);
        const lim = k.L === k.R ? (Number.isFinite(k.L) ? `\\lim_{x\\to1}f(x)=${num(k.L)}` : "\\lim_{x\\to1}f(x)=\\infty\\ (\\text{발산})") : "\\lim_{x\\to1}f(x)\\ \\text{없음}";
        const note = {
          hole: "$x=1$ 에서 분모가 0 이라 **함숫값은 없지만**, 다가가는 값은 2 입니다. 극한은 '그 점'이 아니라 '그 근처'를 봅니다.",
          redef: "함숫값은 $f(1)=3$ 인데 다가가는 값은 2. **극한값과 함숫값은 다를 수 있습니다.**",
          jump: "왼쪽에서는 2, 오른쪽에서는 0 으로 다가갑니다. 좌극한 ≠ 우극한이면 극한은 **없습니다**.",
          blow: "양쪽 모두 한없이 커집니다. 어떤 수에도 다가가지 않으니 '수렴'이 아니라 **양의 무한대로 발산**이라고 씁니다.",
          cont: "다가가는 값과 함숫값이 같습니다: $\\lim_{x\\to1}f(x)=f(1)$. 이것이 다음 단원의 '연속'입니다.",
        }[pick.get()];
        box.innerHTML = `<div class="ro-eq">${tex(k.tex, true)}</div>
          ${tableHtml({ head: ["$x$", "$f(x)$"], rows: [[`$1-${h}=${num(a - h, 3)}$`, `$${fx(yl, 4)}$`], [`$1+${h}=${num(a + h, 3)}$`, `$${fx(yr, 4)}$`], ["$1$", k.fa === null ? "정의되지 않음" : `$${num(k.fa)}$`]] })}
          <div class="ro-eq">${tex(`\\lim_{x\\to1-}f(x)=${fx(k.L)},\\quad \\lim_{x\\to1+}f(x)=${fx(k.R)}`, true)}</div>
          <div class="ro-eq">${tex(lim, true)}</div>
          <div class="small">${fmt(note)}</div>`;
      };
      redraw.add(draw); pick.on(draw); sh.on(draw); draw();
    },
    // x → ∞ 일 때의 극한: 가장 센 항끼리의 싸움
    "limit-inf"(el, cfg) {
      wgHead(el, cfg.title || "x 가 한없이 커질 때", "x 를 10배씩 키워 보세요. 표의 값이 어디로 가는지, 그래프가 어떤 선에 붙는지 보세요.");
      const K = {
        same: { l: "차수 같음", tex: "\\frac{2x+1}{x-1}", f: (x) => (2 * x + 1) / (x - 1), L: 2, ylim: [-1, 6], why: "분자·분모를 $x$ 로 나누면 $\\frac{2+\\frac1x}{1-\\frac1x}\\to\\frac{2}{1}=2$. **최고차항의 계수의 비**입니다." },
        lower: { l: "분모가 셈", tex: "\\frac{3x}{x^2+1}", f: (x) => (3 * x) / (x * x + 1), L: 0, ylim: [-1, 3], why: "분자·분모를 $x^2$ 으로 나누면 $\\frac{\\frac3x}{1+\\frac1{x^2}}\\to\\frac{0}{1}=0$. 분모의 차수가 높으면 0 으로 갑니다." },
        higher: { l: "분자가 셈", tex: "\\frac{x^2+1}{x+1}", f: (x) => (x * x + 1) / (x + 1), L: Infinity, ylim: [-1, 12], why: "분자의 차수가 높으면 한없이 커집니다(발산). $\\frac{x^2+1}{x+1}=x-1+\\frac{2}{x+1}$ 이라 거의 직선 $y=x-1$ 을 따라 올라갑니다." },
        root: { l: "∞ − ∞", tex: "\\sqrt{x^2+x}-x", f: (x) => Math.sqrt(x * x + x) - x, L: 0.5, ylim: [-0.2, 1], why: "그냥 넣으면 $\\infty-\\infty$ 라 알 수 없습니다. 분자 유리화: $\\frac{x}{\\sqrt{x^2+x}+x}=\\frac{1}{\\sqrt{1+\\frac1x}+1}\\to\\frac12$." },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "same");
      const holder = document.createElement("div"); el.appendChild(holder);
      let P = null, cur = "";
      const XS = [1.5, 10, 100, 1000, 10000, 100000];
      const sx = slider(el, { label: "x", min: 0, max: 5, step: 1, value: 1, show: (i) => XS[i].toLocaleString() });
      const box = readout(el);
      const draw = () => {
        const k = K[pick.get()];
        if (cur !== pick.get()) {
          holder.innerHTML = ""; cur = pick.get();
          P = makePlot(holder, { xmin: -1, xmax: 30, ymin: k.ylim[0], ymax: k.ylim[1], ratio: 0.6, xstep: 5, ystep: k.ylim[1] > 5 ? 2 : k.ylim[1] > 2 ? 1 : 0.25, xlabels: [10, 20], ylabels: [] });
        }
        const i = sx.get();
        P.clear();
        if (Number.isFinite(k.L)) { P.hline(k.L, cssVar("--warn")); P.text(`y = ${k.L}`, P.w - 46, P.Y(k.L) - 5, cssVar("--warn")); }
        else P.fn((x) => x - 1, cssVar("--warn"), 1.5, 1, P.xmax);
        P.fn(k.f, cssVar("--accent"), 3, pick.get() === "same" ? 1.25 : 0, P.xmax);
        if (XS[i] <= 30) P.dot(XS[i], Math.min(k.f(XS[i]), P.ymax), cssVar("--bad"), 6);
        else P.text(`x = ${XS[i].toLocaleString()} 은 화면 오른쪽 훨씬 밖 →`, 8, 16, cssVar("--bad"));
        box.innerHTML = `<div class="ro-eq">${tex(`\\lim_{x\\to\\infty}\\left(${k.tex}\\right)=${Number.isFinite(k.L) ? num(k.L) : "\\infty"}`, true)}</div>
          ${tableHtml({ head: ["$x$", "$f(x)$"], rows: XS.slice(0, i + 1).map((x) => [x.toLocaleString(), `$${num(k.f(x), 6)}$`]) })}
          <div class="small">${fmt(k.why)}</div>`;
      };
      redraw.add(() => { cur = ""; draw(); }); pick.on(draw); sx.on(draw); draw();
    },
    // 사잇값 정리: 이어진 함수는 f(a) 와 f(b) 사이의 값을 반드시 지난다
    "ivt"(el, cfg) {
      wgHead(el, cfg.title || "사잇값 정리 실험", "가로선 y = k 를 움직여 보세요. 이어진 함수는 f(0) 과 f(3) 사이의 k 를 반드시 지납니다. '끊긴 함수'로 바꾸면 그렇지 않은 k 가 생깁니다.");
      const pick = seg(el, [["cont", "이어진 함수"], ["jump", "끊긴 함수"]], cfg.pick || "cont");
      const P = makePlot(el, { xmin: -0.5, xmax: 3.5, ymin: -0.8, ymax: 4, ratio: 0.8, xlabels: [1, 2, 3], ylabels: [1, 2, 3] });
      const sk = slider(el, { label: "k", min: -0.5, max: 3.5, step: 0.1, value: 1.8, show: (v) => num(v, 1) });
      const box = readout(el);
      const FC = (x) => x + 0.6 * Math.sin(2.2 * x);
      const FJ = (x) => (x < 2 ? x / 2 : x / 2 + 1.5);
      const draw = () => {
        const j = pick.get() === "jump", f = j ? FJ : FC, k = sk.get(), a = 0, b = 3;
        const fa = f(a), fb = f(b);
        P.clear();
        const c = P.ctx; c.save(); c.fillStyle = cssVar("--good-soft"); c.fillRect(0, P.Y(Math.max(fa, fb)), P.w, P.Y(Math.min(fa, fb)) - P.Y(Math.max(fa, fb))); c.restore();
        if (j) { P.fn(f, cssVar("--accent"), 3, a, 2 - 1e-6); P.fn(f, cssVar("--accent"), 3, 2, b); hole(P, 2, 1, cssVar("--accent")); P.dot(2, 2.5, cssVar("--accent"), 5); }
        else P.fn(f, cssVar("--accent"), 3, a, b);
        P.dot(a, fa, cssVar("--text"), 5, `f(0)=${num(fa, 2)}`); P.dot(b, fb, cssVar("--text"), 5, "");
        P.text(`f(3)=${num(fb, 2)}`, P.X(b) - 62, P.Y(fb) - 8, cssVar("--text"));
        P.hline(k, cssVar("--bad"), []);
        const xs = j ? [...solveIn(f, k, a, 2 - 1e-9), ...solveIn(f, k, 2, b)] : solveIn(f, k, a, b);
        xs.forEach((x) => { P.dot(x, k, cssVar("--bad"), 6); P.vline(x, cssVar("--bad"), [3, 3]); });
        const inside = k > Math.min(fa, fb) && k < Math.max(fa, fb);
        const msg = inside
          ? (xs.length ? `k 가 $f(0)$ 과 $f(3)$ 사이에 있고, 실제로 $f(c)=k$ 인 $c$ 가 **${xs.length}개** 있습니다 (${xs.map((x) => `$c\\approx${num(x, 2)}$`).join(", ")}).`
            : `k 가 $f(0)$ 과 $f(3)$ 사이에 있는데도 $f(c)=k$ 인 $c$ 가 **없습니다**. 함수가 $x=2$ 에서 끊겨 k 를 '건너뛰었기' 때문입니다. 사잇값 정리는 **연속**일 때만 보장됩니다.`)
          : `k 가 $f(0)$ 과 $f(3)$ 사이(초록 띠) 밖입니다. 이때는 정리가 아무것도 약속하지 않습니다${xs.length ? ` (그래도 우연히 ${xs.length}개 있음)` : ""}.`;
        box.innerHTML = `<div class="small">${fmt(msg)}</div>`;
      };
      redraw.add(draw); pick.on(draw); sk.on(draw); draw();
    },
    // 할선 → 접선: 평균변화율의 극한이 미분계수
    "secant-tangent"(el, cfg) {
      wgHead(el, cfg.title || "할선이 접선이 되는 순간", "h 를 줄여 보세요. 점 Q 가 P 쪽으로 미끄러지면서 할선(빨강)의 기울기가 접선(점선)의 기울기에 다가갑니다.");
      const cub = cfg.pick === "x3";
      const f = cub ? (x) => x ** 3 / 3 : (x) => x * x, df = cub ? (x) => x * x : (x) => 2 * x;
      const P = makePlot(el, { xmin: -2, xmax: 3.5, ymin: -1.5, ymax: 7, ratio: 0.95, xlabels: [-1, 1, 2, 3], ylabels: [2, 4, 6] });
      const sa = slider(el, { label: "a", min: -1, max: 2, step: 0.5, value: cfg.a ?? 1, show: (v) => num(v, 1) });
      const sh = slider(el, { label: "h", min: 0, max: 4, step: 1, value: 0, show: hShow });
      const side = seg(el, [["1", "오른쪽 (h > 0)"], ["-1", "왼쪽 (h < 0)"]], "1");
      const box = readout(el);
      const draw = () => {
        const a = sa.get(), h = H_LIST[sh.get()] * Number(side.get());
        const fa = f(a), fb = f(a + h), m = (fb - fa) / h;
        P.clear();
        P.fn(f, cssVar("--accent"), 3);
        tline(P, a, fa, df(a), cssVar("--good"), 2, 0, [6, 4]);
        tline(P, a, fa, m, cssVar("--bad"), 2.2);
        seg2(P, a, fa, a + h, fa, cssVar("--warn"), 1.5, [3, 3]); seg2(P, a + h, fa, a + h, fb, cssVar("--warn"), 1.5, [3, 3]);
        P.dot(a, fa, cssVar("--text"), 5, "P"); P.dot(a + h, fb, cssVar("--bad"), 5, Math.abs(h) > 0.2 ? "Q" : "");
        const ft = cub ? "\\frac{x^3}{3}" : "x^2";
        const gen = cub ? `a^2+ah+\\frac{h^2}{3}` : `2a+h`;
        box.innerHTML = `<div class="ro-eq">${tex(`f(x)=${ft}`)} &nbsp; ${fmt("할선의 기울기 (평균변화율)")}</div>
          <div class="ro-eq">${tex(`\\frac{f(a+h)-f(a)}{h}=${gen}=${num(m, 5)}`, true)}</div>
          <div class="ro-eq">${tex(`f'(${num(a, 1)})=\\lim_{h\\to0}\\frac{f(${num(a, 1)}+h)-f(${num(a, 1)})}{h}=${num(df(a), 4)}`, true)}</div>
          <div class="small">${fmt(`h 가 0 이 되는 순간은 계산할 수 없습니다($\\frac00$). 그래서 h 를 **0 이 아닌 채로** 식을 정리($${gen}$)한 뒤, h → 0 의 극한을 봅니다. 왼쪽에서 다가가도 같은 값이 나와야 미분가능합니다.`)}</div>`;
      };
      redraw.add(draw); sa.on(draw); sh.on(draw); side.on(draw); draw();
    },
    // 미분가능: 확대할수록 직선처럼 보이는가
    "zoom-diff"(el, cfg) {
      wgHead(el, cfg.title || "확대해 보면 보이는 것", "점 (0, f(0)) 를 중심으로 확대해 보세요. 매끄러운 곡선은 확대할수록 직선이 되지만, 뾰족한 점은 아무리 확대해도 뾰족합니다.");
      const K = {
        smooth: { l: "매끄러움", tex: "f(x)=x^2+\\frac12x", f: (x) => x * x + x / 2 },
        corner: { l: "뾰족", tex: "f(x)=|x|", f: (x) => Math.abs(x) },
        jump: { l: "끊김", tex: "f(x)=\\begin{cases}x & (x<0)\\\\ x+1 & (x\\ge0)\\end{cases}", f: (x) => (x < 0 ? x : x + 1) },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "smooth");
      const holder = document.createElement("div"); el.appendChild(holder);
      const WS = [2, 1, 0.3, 0.05, 0.005];
      const sz = slider(el, { label: "확대", min: 0, max: 4, step: 1, value: 0, show: (i) => `×${num(2 / WS[i], 0)}` });
      const box = readout(el);
      const draw = () => {
        const k = K[pick.get()], w = WS[sz.get()], y0 = k.f(0);
        holder.innerHTML = "";
        const P = makePlot(holder, { xmin: -w, xmax: w, ymin: y0 - w, ymax: y0 + w, ratio: 0.8, xstep: w / 2, ystep: w / 2, xlabels: [], ylabels: [] });
        P.clear();
        if (pick.get() === "jump") { P.fn(k.f, cssVar("--accent"), 3, -w, -1e-9); P.fn(k.f, cssVar("--accent"), 3, 0, w); hole(P, 0, 0, cssVar("--accent")); }
        else P.fn(k.f, cssVar("--accent"), 3);
        P.dot(0, y0, cssVar("--bad"), 5);
        const L = (y0 - k.f(-w)) / w, R = (k.f(w) - y0) / w;
        const verdict = pick.get() === "smooth" ? "양쪽 기울기가 $\\frac12$ 로 모입니다 → **미분가능**, $f'(0)=\\frac12$."
          : pick.get() === "corner" ? "왼쪽 기울기 $-1$, 오른쪽 기울기 $1$. 아무리 확대해도 달라서 극한이 없습니다 → **연속이지만 미분가능하지 않음**."
            : "끊긴 곳에서는 왼쪽 기울기가 한없이 커집니다 → **연속이 아니면 미분가능하지도 않습니다**.";
        box.innerHTML = `<div class="ro-eq">${tex(k.tex)}</div>
          <div class="ro-eq">${tex(`\\text{왼쪽: }\\frac{f(0)-f(-${w})}{${w}}=${num(L, 4)}`, true)}${tex(`\\text{오른쪽: }\\frac{f(${w})-f(0)}{${w}}=${num(R, 4)}`, true)}</div>
          <div class="small">${fmt(verdict)}</div>`;
      };
      redraw.add(draw); pick.on(draw); sz.on(draw); draw();
    },
    // 도함수: 위 그래프의 접선 기울기를 아래 그래프의 높이로
    "deriv-graph"(el, cfg) {
      wgHead(el, cfg.title || "f 의 기울기 → f′ 의 높이", "x 를 움직여 보세요. 위 그래프의 접선 기울기가 아래 그래프에 점으로 찍힙니다. 그 점들이 모인 것이 도함수 $f'(x)$ 입니다.");
      const K = {
        x2: { l: "$x^2$", tex: "f(x)=x^2", dtex: "f'(x)=2x", f: (x) => x * x, df: (x) => 2 * x, yl: [-1, 5], dl: [-5, 5] },
        cubic: { l: "$\\frac13x^3-x$", tex: "f(x)=\\frac13x^3-x", dtex: "f'(x)=x^2-1", f: (x) => x ** 3 / 3 - x, df: (x) => x * x - 1, yl: [-2.5, 2.5], dl: [-1.5, 4] },
        cubic2: { l: "$-x^3+3x$", tex: "f(x)=-x^3+3x", dtex: "f'(x)=-3x^2+3", f: (x) => -(x ** 3) + 3 * x, df: (x) => -3 * x * x + 3, yl: [-3, 3], dl: [-6, 4] },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "cubic");
      const holder = document.createElement("div"); el.appendChild(holder);
      const sx = slider(el, { label: "x", min: -2.2, max: 2.2, step: 0.05, value: -1.6, show: (v) => num(v, 2) });
      const box = readout(el);
      let A, B, cur = "";
      const draw = () => {
        const k = K[pick.get()], x = sx.get();
        if (cur !== pick.get()) {
          holder.innerHTML = ""; cur = pick.get();
          A = makePlot(holder, { xmin: -2.5, xmax: 2.5, ymin: k.yl[0], ymax: k.yl[1], ratio: 0.55, xlabels: [-2, -1, 1, 2], ylabels: [] });
          holder.insertAdjacentHTML("beforeend", `<div class="small muted" style="margin:4px 0">아래: ${tex(k.dtex)}</div>`);
          B = makePlot(holder, { xmin: -2.5, xmax: 2.5, ymin: k.dl[0], ymax: k.dl[1], ratio: 0.45, xlabels: [-2, -1, 1, 2], ylabels: [] });
        }
        const m = k.df(x), up = m > 1e-9, dn = m < -1e-9;
        A.clear(); A.fn(k.f, cssVar("--accent"), 3);
        tline(A, x, k.f(x), m, up ? cssVar("--good") : dn ? cssVar("--bad") : cssVar("--warn"), 2.2, 0.9);
        A.dot(x, k.f(x), cssVar("--text"), 5);
        B.clear(); B.fn(k.df, cssVar("--muted"), 1.2, -2.5, 2.5);
        B.fn(k.df, cssVar("--accent"), 3, -2.5, x);
        B.vline(x, cssVar("--muted"), [3, 3]);
        B.dot(x, m, up ? cssVar("--good") : dn ? cssVar("--bad") : cssVar("--warn"), 6);
        box.innerHTML = `<div class="ro-eq">${tex(`${k.tex},\\quad f'(${num(x, 2)})=${num(m, 3)}`)}</div>
          <div class="small">${fmt(up ? "접선이 오른쪽 위로 → $f'(x)>0$ → 이 근처에서 $f$ 는 **증가**." : dn ? "접선이 오른쪽 아래로 → $f'(x)<0$ → 이 근처에서 $f$ 는 **감소**." : "접선이 수평 → $f'(x)=0$. 여기서 증가·감소가 바뀌면 극값입니다.")}</div>
          <div class="small muted">${fmt("위 그래프가 꼭대기·골짜기인 곳에서 아래 그래프는 $x$축을 지납니다.")}</div>`;
      };
      redraw.add(() => { cur = ""; draw(); }); pick.on(draw); sx.on(draw); draw();
    },
    // 평균값 정리: 할선과 평행한 접선이 구간 안 어딘가에 있다
    "mvt"(el, cfg) {
      wgHead(el, cfg.title || "평균값 정리: 평행한 접선 찾기", "c 를 움직여 접선이 할선 AB 와 평행해지는 곳을 찾아보세요.");
      const K = {
        mvt: { l: "평균값 정리", tex: "f(x)=x^3-3x,\\ [-2,\\ 2]", f: (x) => x ** 3 - 3 * x, df: (x) => 3 * x * x - 3, a: -2, b: 2, cs: [-2 / Math.sqrt(3), 2 / Math.sqrt(3)] },
        rolle: { l: "롤의 정리", tex: "f(x)=x^3-3x,\\ [-\\sqrt3,\\ \\sqrt3]", f: (x) => x ** 3 - 3 * x, df: (x) => 3 * x * x - 3, a: -Math.sqrt(3), b: Math.sqrt(3), cs: [-1, 1] },
        quad: { l: "포물선", tex: "f(x)=x^2,\\ [-1,\\ 2]", f: (x) => x * x, df: (x) => 2 * x, a: -1, b: 2, cs: [0.5] },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "mvt");
      const P = makePlot(el, { xmin: -2.5, xmax: 2.5, ymin: -3, ymax: 4, ratio: 0.95, xlabels: [-2, -1, 1, 2], ylabels: [-2, 2] });
      const sc = slider(el, { label: "c", min: 0, max: 1, step: 0.005, value: 0.15, show: () => "" });
      const box = readout(el);
      const draw = () => {
        const k = K[pick.get()], c = k.a + (k.b - k.a) * sc.get();
        const fa = k.f(k.a), fb = k.f(k.b), ms = (fb - fa) / (k.b - k.a), mt = k.df(c);
        const hit = Math.abs(mt - ms) < 0.06 * Math.max(1, Math.abs(ms));
        P.clear();
        P.fn(k.f, cssVar("--accent"), 3);
        tline(P, k.a, fa, ms, cssVar("--warn"), 2);
        tline(P, c, k.f(c), mt, hit ? cssVar("--good") : cssVar("--bad"), hit ? 3 : 2, 0, [6, 4]);
        P.dot(k.a, fa, cssVar("--text"), 5, "A"); P.dot(k.b, fb, cssVar("--text"), 5, "B");
        P.dot(c, k.f(c), hit ? cssVar("--good") : cssVar("--bad"), 6, "C");
        $(".sl-v", sc.row || el).innerHTML = num(c, 3);
        box.innerHTML = `<div class="ro-eq">${tex(k.tex)}</div>
          <div class="ro-eq">${tex(`\\frac{f(b)-f(a)}{b-a}=${num(ms, 3)},\\qquad f'(c)=${num(mt, 3)}`, true)}</div>
          <div class="small">${fmt(hit ? `**찾았다!** 평행한 접선입니다. 정확한 값은 ${k.cs.map((v) => `$c=${num(v, 3)}$`).join(", ")} (모두 열린구간 안).` : "아직 기울기가 다릅니다. c 를 더 움직여 보세요.")}</div>
          <div class="small muted">${fmt(pick.get() === "rolle" ? "롤의 정리: $f(a)=f(b)$ 이면 할선이 수평이라, 수평인 접선($f'(c)=0$)이 구간 안에 있습니다." : "평균 속도가 시속 60km 였다면, 어느 순간에는 속도계가 정확히 60 을 가리켰다는 정리입니다.")}</div>`;
      };
      sc.row = el.querySelectorAll(".sl")[el.querySelectorAll(".sl").length - 1];
      redraw.add(draw); pick.on(draw); sc.on(draw); draw();
    },
    // 삼차함수의 개형: f'(x)=0 의 판별식이 극값을 정한다
    "cubic-shape"(el, cfg) {
      wgHead(el, cfg.title || "삼차함수 개형 만들기", "$f(x)=x^3+ax^2+bx$ 의 a, b 를 바꿔 보세요. 극값이 생기는지는 $f'(x)=0$ 이 서로 다른 두 실근을 갖는지로 정해집니다.");
      const P = makePlot(el, { xmin: -4, xmax: 4, ymin: -6, ymax: 6, ratio: 0.95, xlabels: [-2, 2], ylabels: [-4, 4] });
      const sa = slider(el, { label: "a", min: -4, max: 4, step: 1, value: cfg.a ?? 0 });
      const sb = slider(el, { label: "b", min: -6, max: 6, step: 1, value: cfg.b ?? -3 });
      const box = readout(el);
      const draw = () => {
        const a = sa.get(), b = sb.get(), f = (x) => x ** 3 + a * x * x + b * x, D4 = a * a - 3 * b;
        P.clear(); P.fn(f, cssVar("--accent"), 3);
        let s = "";
        if (D4 > 0) {
          const r = Math.sqrt(D4), x1 = (-a - r) / 3, x2 = (-a + r) / 3;
          P.dot(x1, f(x1), cssVar("--good"), 6, "극대"); P.dot(x2, f(x2), cssVar("--bad"), 6, "극소");
          s = `$f'(x)=0$ 의 두 근 $x\\approx${num(x1, 2)},\\ ${num(x2, 2)}$ 에서 $f'$ 의 부호가 $+\\to-\\to+$ 로 바뀝니다. **극댓값 ${num(f(x1), 2)}, 극솟값 ${num(f(x2), 2)}**.`;
        } else if (D4 === 0) {
          const x1 = -a / 3; P.dot(x1, f(x1), cssVar("--warn"), 6);
          s = `$f'(x)=3(x${signed(-x1, 2)})^2\\ge0$. $x=${num(x1, 2)}$ 에서 접선은 수평이지만 부호가 바뀌지 않아 **극값이 없습니다** (늘 증가).`;
        } else s = "$f'(x)>0$ (판별식 < 0, 위로 볼록한 적 없는 포물선이 $x$축 위). **극값이 없고 늘 증가**합니다.";
        box.innerHTML = `<div class="ro-eq">${tex(`f'(x)=3x^2${a ? signed(2 * a, 0) + "x" : ""}${b ? signed(b, 0) : ""},\\quad \\frac D4=${a}^2-3\\cdot(${b})=${D4}`, true)}</div>
          <div class="small">${fmt(s)}</div>`;
      };
      redraw.add(draw); sa.on(draw); sb.on(draw); draw();
    },
    // 방정식 f(x)=k 의 실근 개수 = 그래프와 가로선의 교점 개수
    "root-count"(el, cfg) {
      wgHead(el, cfg.title || "실근의 개수 = 교점의 개수", "가로선 y = k 를 위아래로 움직여 보세요. 극댓값·극솟값의 높이를 지날 때 개수가 바뀝니다.");
      const K = cfg.pick === "b"
        ? { tex: "x^3-3x^2", f: (x) => x ** 3 - 3 * x * x, mx: [0, 0], mn: [2, -4], yl: [-6, 3] }
        : { tex: "x^3-3x", f: (x) => x ** 3 - 3 * x, mx: [-1, 2], mn: [1, -2], yl: [-4, 4] };
      const P = makePlot(el, { xmin: -3, xmax: 4, ymin: K.yl[0], ymax: K.yl[1], ratio: 0.9, xlabels: [-2, 2], ylabels: [K.mx[1], K.mn[1]].filter(Boolean) });
      const sk = slider(el, { label: "k", min: K.yl[0] + 1, max: K.yl[1] - 0.5, step: 0.5, value: cfg.k ?? 1, show: (v) => num(v, 1) });
      const box = readout(el);
      const draw = () => {
        const k = sk.get();
        P.clear(); P.fn(K.f, cssVar("--accent"), 3);
        P.hline(K.mx[1], cssVar("--good"), [2, 4]); P.hline(K.mn[1], cssVar("--warn"), [2, 4]);
        P.dot(K.mx[0], K.mx[1], cssVar("--good"), 5, `극대 ${K.mx[1]}`); P.dot(K.mn[0], K.mn[1], cssVar("--warn"), 5, `극소 ${K.mn[1]}`);
        P.hline(k, cssVar("--bad"), []);
        const xs = solveIn(K.f, k, -3, 4, 1400);
        const n = k > K.mx[1] || k < K.mn[1] ? 1 : k === K.mx[1] || k === K.mn[1] ? 2 : 3;
        xs.forEach((x) => P.dot(x, k, cssVar("--bad"), 6));
        box.innerHTML = `<div class="ro-eq">${tex(`${K.tex}=${num(k, 1)}`)} &nbsp; → &nbsp; <b>서로 다른 실근 ${n}개</b></div>
          <div class="small">${fmt(n === 3 ? `극솟값 $${K.mn[1]}$ < k < 극댓값 $${K.mx[1]}$: 세 번 만납니다.` : n === 2 ? "극값의 높이와 같으면 그 점에서 **접하므로** 두 개(접점은 중근)." : "극값 범위 밖: 한 번만 만납니다.")}</div>
          <div class="small muted">${fmt("방정식을 '$f(x)=k$' 꼴로 나누어 놓으면, 움직이는 것은 가로선 하나뿐입니다. 그래서 극값만 알면 됩니다.")}</div>`;
      };
      redraw.add(draw); sk.on(draw); draw();
    },
    // 수직선 위의 운동: 위치 x(t), 속도 x'(t), 가속도 x''(t)
    "motion"(el, cfg) {
      wgHead(el, cfg.title || "수직선 위를 움직이는 점", "시각 t 를 움직여 보세요. 위 띠는 수직선 위의 실제 위치, 아래는 위치-시간 그래프입니다. 접선의 기울기가 속도입니다.");
      const x = (t) => t ** 3 - 6 * t * t + 9 * t, v = (t) => 3 * t * t - 12 * t + 9, ac = (t) => 6 * t - 12;
      const L = makePlot(el, { xmin: -1, xmax: 5, ymin: -1, ymax: 1, ratio: 0.16, xlabels: [0, 1, 2, 3, 4], ylabels: [] });
      const P = makePlot(el, { xmin: -0.3, xmax: 4.3, ymin: -1, ymax: 5, ratio: 0.75, xlabels: [1, 2, 3, 4], ylabels: [2, 4] });
      const st = slider(el, { label: "t", min: 0, max: 4, step: 0.05, value: 0.4, show: (v0) => num(v0, 2) });
      const box = readout(el);
      const draw = () => {
        const t = st.get(), p = x(t), vv = v(t), aa = ac(t);
        L.clear();
        const c = L.ctx; c.save(); c.strokeStyle = cssVar("--accent-soft"); c.lineWidth = 6; c.beginPath();
        for (let i = 0; i <= 80; i++) { const s = (t * i) / 80; i ? c.lineTo(L.X(x(s)), L.Y(0)) : c.moveTo(L.X(x(s)), L.Y(0)); } c.stroke(); c.restore();
        L.dot(p, 0, cssVar("--bad"), 7);
        P.clear(); P.fn(x, cssVar("--muted"), 1.2, 0, 4); P.fn(x, cssVar("--accent"), 3, 0, t);
        tline(P, t, p, vv, cssVar("--bad"), 2, 0.6);
        P.dot(t, p, cssVar("--bad"), 5);
        const dir = Math.abs(vv) < 0.08 ? "**멈춤** (운동 방향이 바뀌는 순간)" : vv > 0 ? "오른쪽(+)으로 움직이는 중" : "왼쪽(−)으로 움직이는 중";
        box.innerHTML = `<div class="ro-eq">${tex(`x(t)=t^3-6t^2+9t=${num(p, 2)}`, true)}</div>
          <div class="ro-eq">${tex(`v(t)=x'(t)=3t^2-12t+9=${num(vv, 2)}`, true)}${tex(`a(t)=v'(t)=6t-12=${num(aa, 2)}`, true)}</div>
          <div class="small">${fmt(`${dir}. ${Math.abs(vv) >= 0.08 ? (vv * aa > 0 ? "속도와 가속도의 부호가 같아 **빨라지는 중**." : vv * aa < 0 ? "속도와 가속도의 부호가 달라 **느려지는 중**." : "") : ""} $t=1$, $t=3$ 에서 $v=0$.`)}</div>`;
      };
      redraw.add(draw); st.on(draw); draw();
    },
    // 부정적분: 도함수가 같은 함수들은 위아래로 평행이동한 가족
    "antideriv-family"(el, cfg) {
      const cub = cfg.pick === "3x2";
      wgHead(el, cfg.title || `$${cub ? "3x^2" : "2x"}$ 의 부정적분 가족`, "적분상수 C 를 바꿔 보세요. 모든 곡선이 같은 x 에서 같은 기울기(평행한 접선)를 가집니다. 미분하면 C 는 사라지니까요.");
      const F = cub ? (x) => x ** 3 : (x) => x * x, f = cub ? (x) => 3 * x * x : (x) => 2 * x;
      const P = makePlot(el, { xmin: -3, xmax: 3, ymin: -5, ymax: 7, ratio: 1, xlabels: [-2, -1, 1, 2], ylabels: [-4, -2, 2, 4, 6] });
      const sc = slider(el, { label: "C", min: -3, max: 3, step: 0.5, value: 1, show: (v) => num(v, 1) });
      const sx = slider(el, { label: "x", min: -2, max: 2, step: 0.5, value: 1, show: (v) => num(v, 1) });
      const box = readout(el);
      const draw = () => {
        const C = sc.get(), x0 = sx.get();
        P.clear();
        for (let k = -3; k <= 3; k++) { P.fn((x) => F(x) + k, cssVar("--line"), 1.5); tline(P, x0, F(x0) + k, f(x0), cssVar("--muted"), 1, 0.45); }
        P.fn((x) => F(x) + C, cssVar("--accent"), 3);
        tline(P, x0, F(x0) + C, f(x0), cssVar("--bad"), 2.5, 0.7);
        P.dot(x0, F(x0) + C, cssVar("--bad"), 5);
        P.vline(x0, cssVar("--muted"), [3, 3]);
        const Ft = cub ? "x^3" : "x^2";
        box.innerHTML = `<div class="ro-eq">${tex(`\\int ${cub ? "3x^2" : "2x"}\\,dx=${Ft}+C,\\quad \\text{지금 } C=${num(C, 1)}`, true)}</div>
          <div class="small">${fmt(`$x=${num(x0, 1)}$ 에서 모든 곡선의 접선 기울기가 $${num(f(x0), 2)}$ 로 같습니다. 그래서 '도함수가 ${cub ? "$3x^2$" : "$2x$"}' 라는 정보만으로는 곡선 하나를 고를 수 없고, **지나는 점 하나**가 더 있어야 C 가 정해집니다. 예: $F(1)=${num(F(1) + C, 1)}$ 이면 $C=${num(C, 1)}$.`)}</div>`;
      };
      redraw.add(draw); sc.on(draw); sx.on(draw); draw();
    },
    // 넓이를 직사각형으로 쪼개기 (구분구적법)
    "riemann"(el, cfg) {
      wgHead(el, cfg.title || "직사각형으로 넓이 어림하기", "n 을 키우면 직사각형이 가늘어지고, 넓이의 합이 정확한 값 $\\frac13$ 에 다가갑니다.");
      const f = (x) => x * x;
      const P = makePlot(el, { xmin: -0.08, xmax: 1.12, ymin: -0.08, ymax: 1.12, ratio: 0.9, xstep: 0.25, ystep: 0.25, xlabels: [0.5, 1], ylabels: [0.5, 1] });
      const sn = slider(el, { label: "n", min: 1, max: 50, step: 1, value: cfg.n ?? 4 });
      const mode = seg(el, [["r", "오른쪽 끝 높이"], ["l", "왼쪽 끝 높이"]], "r");
      const box = readout(el);
      const draw = () => {
        const n = sn.get(), r = mode.get() === "r", dx = 1 / n;
        P.clear();
        let S = 0;
        for (let k = 0; k < n; k++) {
          const xk = r ? (k + 1) * dx : k * dx, h = f(xk); S += h * dx;
          poly(P, [[k * dx, 0], [(k + 1) * dx, 0], [(k + 1) * dx, h], [k * dx, h]], cssVar(r ? "--good" : "--warn"), cssVar(r ? "--good-soft" : "--warn-bg"));
        }
        P.fn(f, cssVar("--accent"), 3, 0, 1.1);
        const exact = r ? `\\frac{(n+1)(2n+1)}{6n^2}` : `\\frac{(n-1)(2n-1)}{6n^2}`;
        box.innerHTML = `<div class="ro-eq">${tex(`S_{${n}}=\\sum_{k=${r ? 1 : 0}}^{${r ? "n" : "n-1"}}\\left(\\frac kn\\right)^2\\cdot\\frac1n=${exact}=${num(S, 5)}`, true)}</div>
          <div class="ro-eq">${tex(`\\lim_{n\\to\\infty}S_n=\\frac13\\approx0.33333,\\quad \\text{차이 }${num(Math.abs(S - 1 / 3), 5)}`, true)}</div>
          <div class="small">${fmt(`${r ? "오른쪽 끝 높이를 쓰면 곡선보다 조금 **넘치고**" : "왼쪽 끝 높이를 쓰면 곡선보다 조금 **모자라고**"}, n 이 커질수록 그 차이가 0 이 됩니다. 넘치는 합과 모자라는 합이 같은 값으로 모이는 것, 그 값이 넓이이고 정적분입니다. 합을 계산할 때 대수의 $\\sum k^2=\\frac{n(n+1)(2n+1)}{6}$ 이 쓰입니다.`)}</div>`;
      };
      redraw.add(draw); sn.on(draw); mode.on(draw); draw();
    },
    // 넓이 함수의 순간 변화율 = 높이 (미적분의 기본정리)
    "area-func"(el, cfg) {
      wgHead(el, cfg.title || "넓이가 늘어나는 빠르기", "x 를 오른쪽으로 옮기면 파란 넓이 $S(x)$ 가 늘어납니다. 아주 조금 h 만큼 옮길 때 늘어나는 띠(빨강)는 거의 '높이 $f(x)$ × 폭 h' 인 직사각형입니다.");
      const f = (t) => 0.5 * t * t - t + 1.5, S = (x) => x ** 3 / 6 - x * x / 2 + 1.5 * x;
      const P = makePlot(el, { xmin: -0.3, xmax: 4.2, ymin: -0.3, ymax: 4, ratio: 0.8, xlabels: [1, 2, 3, 4], ylabels: [1, 2, 3] });
      const sx = slider(el, { label: "x", min: 0.2, max: 3, step: 0.05, value: 1.6, show: (v) => num(v, 2) });
      const sh = slider(el, { label: "h", min: 0, max: 3, step: 1, value: 0, show: hShow });
      const box = readout(el);
      const draw = () => {
        const x = sx.get(), h = H_LIST[sh.get()];
        P.clear();
        fillUnder(P, f, 0, x, cssVar("--accent-soft"));
        fillUnder(P, f, x, x + h, cssVar("--bad-soft"));
        seg2(P, x, 0, x, f(x), cssVar("--accent"), 2); seg2(P, x + h, 0, x + h, f(x + h), cssVar("--bad"), 1.5);
        P.fn(f, cssVar("--accent"), 3, 0, 4.2);
        P.dot(x, f(x), cssVar("--text"), 4, `f(x)=${num(f(x), 2)}`);
        const dS = S(x + h) - S(x);
        box.innerHTML = `<div class="ro-eq">${tex(`S(x)=\\int_0^x f(t)\\,dt=${num(S(x), 3)}`, true)}</div>
          <div class="ro-eq">${tex(`\\frac{S(x+h)-S(x)}{h}=\\frac{${num(dS, 5)}}{${h}}=${num(dS / h, 4)}`, true)}${tex(`h\\to0 \\text{ 이면 }\\to\\ f(x)=${num(f(x), 4)}`, true)}</div>
          <div class="small">${fmt("h 를 줄일수록 띠는 직사각형에 가까워져 $\\frac{S(x+h)-S(x)}{h}\\to f(x)$, 곧 $S'(x)=f(x)$. **넓이를 미분하면 높이**입니다. 그래서 넓이를 구하려면 '미분해서 $f$ 가 되는 함수(부정적분)'를 찾으면 됩니다.")}</div>`;
      };
      redraw.add(draw); sx.on(draw); sh.on(draw); draw();
    },
    // 정적분 = 부호 있는 넓이 (또는 속도 → 위치의 변화)
    "signed-area"(el, cfg) {
      const vmode = cfg.mode === "v";
      wgHead(el, cfg.title || (vmode ? "속도 그래프로 위치의 변화와 거리 읽기" : "정적분은 '부호 있는' 넓이"), vmode
        ? "속도 $v(t)$ 가 음수인 동안은 뒤로 갑니다. 위치의 변화는 넓이를 부호대로 더하고, 움직인 거리는 모두 양수로 더합니다."
        : "구간 [a, b] 를 바꿔 보세요. $x$축 위(초록)는 더하고 아래(빨강)는 뺍니다.");
      const f = vmode ? (t) => t * t - 4 * t + 3 : (x) => x * x - 2 * x;
      const F = vmode ? (t) => t ** 3 / 3 - 2 * t * t + 3 * t : (x) => x ** 3 / 3 - x * x;
      const roots = vmode ? [1, 3] : [0, 2];
      const P = makePlot(el, vmode
        ? { xmin: -0.3, xmax: 4.5, ymin: -1.5, ymax: 3.5, ratio: 0.8, xlabels: [1, 2, 3, 4], ylabels: [-1, 1, 2, 3] }
        : { xmin: -1.5, xmax: 3.5, ymin: -1.5, ymax: 3.5, ratio: 0.9, xlabels: [-1, 1, 2, 3], ylabels: [-1, 1, 2, 3] });
      const sa = slider(el, { label: vmode ? "처음 t" : "a", min: vmode ? 0 : -1, max: vmode ? 4 : 3, step: 0.5, value: vmode ? 0 : cfg.a ?? 0, show: (v) => num(v, 1) });
      const sb = slider(el, { label: vmode ? "나중 t" : "b", min: vmode ? 0 : -1, max: vmode ? 4 : 3, step: 0.5, value: vmode ? 4 : cfg.b ?? 3, show: (v) => num(v, 1) });
      const box = readout(el);
      const draw = () => {
        let a = sa.get(), b = sb.get();
        const lo = Math.min(a, b), hi = Math.max(a, b);
        P.clear();
        const pts = [lo, ...roots.filter((r) => r > lo && r < hi), hi];
        let abs = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const m = (pts[i] + pts[i + 1]) / 2, pos = f(m) >= 0;
          fillUnder(P, f, pts[i], pts[i + 1], cssVar(pos ? "--good-soft" : "--bad-soft"));
          abs += Math.abs(F(pts[i + 1]) - F(pts[i]));
        }
        P.fn(f, cssVar("--accent"), 3);
        P.vline(a, cssVar("--muted"), [3, 3]); P.vline(b, cssVar("--muted"), [3, 3]);
        const I = F(b) - F(a);
        const ft = vmode ? "v(t)=t^2-4t+3" : "f(x)=x^2-2x", Ft = vmode ? "\\frac{t^3}{3}-2t^2+3t" : "\\frac{x^3}{3}-x^2", d = vmode ? "dt" : "dx";
        box.innerHTML = `<div class="ro-eq">${tex(ft)}</div>
          <div class="ro-eq">${tex(`\\int_{${num(a, 1)}}^{${num(b, 1)}}${vmode ? "v(t)" : "f(x)"}\\,${d}=\\Big[${Ft}\\Big]_{${num(a, 1)}}^{${num(b, 1)}}=${num(I, 4)}`, true)}</div>
          <div class="ro-eq">${tex(`\\int_{${num(a, 1)}}^{${num(b, 1)}}\\left|${vmode ? "v(t)" : "f(x)"}\\right|${d}=${num(abs, 4)}`, true)}</div>
          <div class="small">${fmt(vmode
            ? `**위치의 변화량** $${num(I, 3)}$ (처음 자리에서 얼마나 떨어졌나), **움직인 거리** $${num(abs, 3)}$ (실제로 걸은 길). $1<t<3$ 에서 뒤로 갔기 때문에 둘이 다릅니다.`
            : `정적분 값 $${num(I, 3)}$ 과 실제 넓이 $${num(abs, 3)}$ 이 ${Math.abs(I - abs) < 1e-9 ? "같습니다 (구간에서 $f\\ge0$)." : "다릅니다. $x$축 아래 부분이 빼졌기 때문입니다. 넓이를 구할 때는 $x$축과 만나는 점에서 구간을 나눕니다."}${a > b ? " ($a>b$ 이면 부호가 바뀝니다: $\\int_a^b=-\\int_b^a$.)" : ""}`)}</div>`;
      };
      redraw.add(draw); sa.on(draw); sb.on(draw); draw();
    },
    // 두 곡선 사이의 넓이: (위 − 아래) 를 적분
    "area-between"(el, cfg) {
      wgHead(el, cfg.title || "포물선과 직선 사이의 넓이", "직선 $y=x+k$ 를 올려 보세요. 두 교점 사이에서 (위 − 아래) 를 적분합니다.");
      const P = makePlot(el, { xmin: -2.5, xmax: 3.2, ymin: -1, ymax: 8, ratio: 1, xlabels: [-2, -1, 1, 2, 3], ylabels: [2, 4, 6] });
      const sk = slider(el, { label: "k", min: 0.5, max: 4, step: 0.25, value: cfg.k ?? 2, show: (v) => num(v, 2) });
      const box = readout(el);
      const draw = () => {
        const k = sk.get(), f = (x) => x * x, g = (x) => x + k;
        const r = Math.sqrt(1 + 4 * k), al = (1 - r) / 2, be = (1 + r) / 2, A = r ** 3 / 6;
        P.clear();
        fillBetween(P, g, f, al, be, cssVar("--accent-soft"));
        P.fn(f, cssVar("--accent"), 3); P.fn(g, cssVar("--bad"), 2.5);
        P.dot(al, f(al), cssVar("--text"), 5); P.dot(be, f(be), cssVar("--text"), 5);
        box.innerHTML = `<div class="ro-eq">${tex(`x^2=x+${num(k, 2)}\\ \\Rightarrow\\ \\alpha=${num(al, 3)},\\ \\beta=${num(be, 3)}`, true)}</div>
          <div class="ro-eq">${tex(`S=\\int_{\\alpha}^{\\beta}\\{(x+${num(k, 2)})-x^2\\}\\,dx=${num(A, 4)}`, true)}</div>
          <div class="small">${fmt(`위에 있는 함수에서 아래에 있는 함수를 빼서 적분하면, 두 곡선이 $x$축 위에 있든 아래에 있든 넓이가 바로 나옵니다. 검산: 포물선과 직선 사이 넓이는 $\\frac{|a|(\\beta-\\alpha)^3}{6}=\\frac{(${num(be - al, 3)})^3}{6}=${num(A, 4)}$.`)}</div>`;
      };
      redraw.add(draw); sk.on(draw); draw();
    },
    // 기울기 · y절편, 그리고 평행 · 수직
    "line-slope"(el, cfg) {
      wgHead(el, cfg.title || "직선의 기울기와 평행 · 수직", "기울기 m 과 y절편 n 을 움직여 보세요. 아래에서 '평행' 또는 '수직'을 고르면 점 (2, 1) 을 지나는 두 번째 직선이 나타납니다.");
      const P = makePlot(el, { xmin: -5, xmax: 5, ymin: -5, ymax: 5, ratio: 1, xlabels: [-4, -2, 2, 4], ylabels: [-4, -2, 2, 4] });
      const sm = slider(el, { label: "기울기 m", min: -3, max: 3, step: 0.5, value: cfg.m ?? 1, show: (v) => num(v, 1) });
      const sn = slider(el, { label: "y절편 n", min: -4, max: 4, step: 1, value: cfg.n ?? 1 });
      const mode = seg(el, [["none", "한 직선만"], ["par", "평행"], ["perp", "수직"]], cfg.mode || "none");
      const box = readout(el);
      const draw = () => {
        const m = sm.get(), n = sn.get(), md = mode.get();
        P.clear();
        P.fn((x) => m * x + n, cssVar("--accent"), 3);
        seg2(P, 0, n, 1, n, cssVar("--warn"), 2, [4, 3]); seg2(P, 1, n, 1, n + m, cssVar("--good"), 2, [4, 3]);
        P.dot(0, n, cssVar("--accent"), 5, `(0, ${n})`);
        let extra = "";
        if (md === "par") {
          P.fn((x) => m * (x - 2) + 1, cssVar("--bad"), 2.5); P.dot(2, 1, cssVar("--bad"), 5);
          extra = `평행: 기울기가 같다 $m_1=m_2=${num(m, 1)}$. 두 번째 직선 $y=${num(m, 1)}(x-2)+1$.`;
        } else if (md === "perp") {
          if (m === 0) { seg2(P, 2, P.ymin, 2, P.ymax, cssVar("--bad"), 2.5); extra = "가로선($m=0$)에 수직인 직선은 세로선 $x=2$ 입니다. 세로선은 기울기를 정할 수 없어 $m_1m_2=-1$ 공식 밖에 있습니다."; }
          else {
            const k = -1 / m; P.fn((x) => k * (x - 2) + 1, cssVar("--bad"), 2.5);
            extra = `수직: $m_1 m_2=-1$, 곧 $m_2=-\\frac{1}{m_1}=${nf(k)}$. 곱이 $${num(m, 1)}\\times(${nf(k)})=-1$.`;
          }
          P.dot(2, 1, cssVar("--bad"), 5);
        }
        box.innerHTML = `<div class="ro-eq">${tex(`y=${m === 0 ? "" : m === 1 ? "x" : m === -1 ? "-x" : `${num(m, 1)}x`}${n ? (m === 0 ? n : signed(n, 0)) : m === 0 ? "0" : ""}`, true)}</div>
          <div class="small">${fmt(`오른쪽으로 1 갈 때 위로 ${num(m, 1)} (기울기). x = 0 에서 y = ${n} (y절편). ${extra}`)}</div>`;
      };
      redraw.add(draw); sm.on(draw); sn.on(draw); mode.on(draw); draw();
    },
    // 유리함수 y = k/(x-p) + q
    "rational-graph"(el, cfg) {
      wgHead(el, cfg.title || "$y=\\frac{k}{x-p}+q$ 움직여 보기", "k 로 모양(얼마나 휘었나, 어느 사분면)을, p · q 로 위치를 정합니다. 점선은 점근선입니다.");
      const P = makePlot(el, { xmin: -6, xmax: 6, ymin: -6, ymax: 6, ratio: 1, xlabels: [-4, -2, 2, 4], ylabels: [-4, -2, 2, 4] });
      const sk = slider(el, { label: "k", min: -4, max: 4, step: 1, value: cfg.k ?? 2, show: (v) => (v === 0 ? "0 (직선)" : v) });
      const sp = cfg.shift === false ? null : slider(el, { label: "p", min: -3, max: 3, step: 1, value: 0 });
      const sq = cfg.shift === false ? null : slider(el, { label: "q", min: -3, max: 3, step: 1, value: 0 });
      const box = readout(el);
      const draw = () => {
        const k = sk.get(), p = sp ? sp.get() : 0, q = sq ? sq.get() : 0;
        P.clear();
        P.vline(p, cssVar("--warn")); P.hline(q, cssVar("--warn"));
        if (k === 0) P.hline(q, cssVar("--bad"), []);
        else { P.fn((x) => k / (x - p) + q, cssVar("--accent"), 3, P.xmin, p - 0.01); P.fn((x) => k / (x - p) + q, cssVar("--accent"), 3, p + 0.01, P.xmax); }
        P.dot(p, q, cssVar("--good"), 4, `(${p}, ${q})`);
        const cst = k - p * q;
        const gen = k === 0 || q === 0 ? "" : `=\\frac{${q === 0 ? "" : q === 1 ? "x" : q === -1 ? "-x" : `${q}x`}${q === 0 ? cst : cst ? signed(cst, 0) : ""}}{x${p ? signed(-p, 0) : ""}}`;
        box.innerHTML = `<div class="ro-eq">${tex(`y=\\frac{${k}}{x${p ? signed(-p, 0) : ""}}${q ? signed(q, 0) : ""}${gen}`, true)}</div>
          <div class="small">${fmt(k === 0 ? "k = 0 이면 분수 부분이 사라져 가로선 $y=q$ 만 남습니다. 그래서 유리함수의 표준형에서는 $k\\neq0$." : `점근선 $x=${p}$, $y=${q}$. 두 점근선의 교점 $(${p}, ${q})$ 에 대해 점대칭입니다. ${k > 0 ? "k > 0: 1·3사분면 쪽(점근선 기준)" : "k < 0: 2·4사분면 쪽(점근선 기준)"}, |k| 가 클수록 점근선에서 멀리 휘어 있습니다.`)}</div>
          <div class="small muted">${fmt(`$x=${p}$ 는 분모를 0 으로 만들어 정의역에서 빠지고, $y=${q}$ 는 $\\frac{k}{x-p}$ 가 0 이 될 수 없어서 치역에서 빠집니다.`)}</div>`;
      };
      redraw.add(draw); [sk, sp, sq].forEach((s) => s && s.on(draw)); draw();
    },
    // ================= 미적분Ⅱ =================
    // 수열의 수렴: 점 aₙ 이 띠 L±ε 안으로 들어가 머무는가
    "seq-plot"(el, cfg) {
      wgHead(el, cfg.title || "수열의 점들이 어디로 모이나", "수열을 고르고 띠의 폭 ε 을 줄여 보세요. 수렴하는 수열은 ε 을 아무리 줄여도 어느 항부터는 모두 띠(초록) 안에 들어옵니다.");
      const K = {
        conv: { l: "$\\frac{2n+1}{n+1}$", tex: "a_n=\\frac{2n+1}{n+1}", a: (n) => (2 * n + 1) / (n + 1), L: 2, y: [0.8, 2.4] },
        alt: { l: "$1+\\frac{(-1)^n}{n}$", tex: "a_n=1+\\frac{(-1)^n}{n}", a: (n) => 1 + (-1) ** n / n, L: 1, y: [-0.2, 2.2] },
        div: { l: "$\\sqrt n$", tex: "a_n=\\sqrt n", a: (n) => Math.sqrt(n), L: Infinity, y: [-0.5, 6] },
        osc: { l: "$(-1)^n$", tex: "a_n=(-1)^n", a: (n) => (-1) ** n, L: NaN, y: [-1.6, 1.6] },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "conv");
      const holder = document.createElement("div"); el.appendChild(holder);
      const EPS = [0.5, 0.2, 0.1, 0.05, 0.02];
      const se = slider(el, { label: "ε", min: 0, max: 4, step: 1, value: 1, show: (i) => EPS[i] });
      const box = readout(el);
      let P = null, cur = "";
      const NMAX = 30;
      const draw = () => {
        const key = pick.get(), k = K[key];
        if (cur !== key) { holder.innerHTML = ""; cur = key; P = makePlot(holder, { xmin: -1, xmax: NMAX + 1, ymin: k.y[0], ymax: k.y[1], ratio: 0.7, xstep: 5, ystep: k.y[1] - k.y[0] > 3 ? 1 : 0.5, xlabels: [10, 20, 30], ylabels: k.y[1] > 3 ? [2, 4] : [1, 2].filter((v) => v < k.y[1]) }); }
        const e = EPS[se.get()], fin = Number.isFinite(k.L);
        P.clear();
        let N = null;
        if (fin) {
          const c = P.ctx; c.save(); c.fillStyle = cssVar("--good-soft"); c.fillRect(0, P.Y(k.L + e), P.w, P.Y(k.L - e) - P.Y(k.L + e)); c.restore();
          P.hline(k.L, cssVar("--good"));
          for (let n = 1; n < 100000; n++) if (Math.abs(k.a(n) - k.L) < e) { N = n; break; }
          if (N && N <= NMAX) P.vline(N, cssVar("--warn"), [3, 3]);
        }
        for (let n = 1; n <= NMAX; n++) {
          const v = k.a(n), inside = fin && N && n >= N;
          P.dot(n, Math.min(v, P.ymax - 0.05), cssVar(inside ? "--good" : "--accent"), 3.5);
        }
        const msg = {
          conv: `$|a_n-2|=\\frac{1}{n+1}$ 이라 $n$ 이 커질수록 2 와의 거리가 0 으로 줄어듭니다. ε = ${e} 이면 **${N}번째 항부터** 모든 항이 띠 안에 있습니다. ε 을 더 줄여도 그런 번호가 늘 있으니 $\\lim_{n\\to\\infty}a_n=2$ (수렴).`,
          alt: `위아래로 번갈아 가면서도 1 과의 거리 $\\frac1n$ 이 0 으로 줄어듭니다. ε = ${e} 이면 **${N}번째 항부터** 모두 띠 안. 번갈아 가도 한 값에 다가가면 수렴입니다: $\\lim a_n=1$.`,
          div: "어떤 수를 정해도 결국 그 수를 넘어 한없이 커집니다. 다가가는 수가 없으니 수렴이 아니라 **양의 무한대로 발산**: $\\lim a_n=\\infty$.",
          osc: "$-1$ 과 $1$ 을 끝없이 번갈아 갑니다. 어떤 값 L 을 골라도 폭 0.5 짜리 띠에 두 값이 함께 들어가지 못합니다. 수렴도, ±∞ 로 발산도 아닌 **진동(발산)**입니다.",
        }[key];
        box.innerHTML = `<div class="ro-eq">${tex(k.tex, true)}</div>${fin ? tableHtml({ head: ["$n$", "$a_n$", "$|a_n-L|$"], rows: [1, 5, 10, 100, 1000].map((n) => [String(n), `$${num(k.a(n), 5)}$`, `$${num(Math.abs(k.a(n) - k.L), 5)}$`]) }) : ""}<div class="small">${fmt(msg)}</div>`;
      };
      redraw.add(() => { cur = ""; draw(); }); pick.on(draw); se.on(draw); draw();
    },
    // 등비수열 rⁿ 의 극한
    "geo-power"(el, cfg) {
      wgHead(el, cfg.title || "$r^n$ 은 어디로 가나", "공비 r 을 움직여 보세요. 점은 $r^0, r^1, r^2, \\dots$ 입니다. 한 값으로 모이는 것은 $-1<r\\le1$ 일 때뿐입니다.");
      const P = makePlot(el, { xmin: -0.5, xmax: 12.5, ymin: -3, ymax: 3, ratio: 0.75, xstep: 1, ystep: 1, xlabels: [5, 10], ylabels: [-2, -1, 1, 2] });
      const sr = slider(el, { label: "r", min: -1.5, max: 1.5, step: 0.05, value: cfg.r ?? 0.8, show: (v) => num(v, 2) });
      const box = readout(el);
      const draw = () => {
        const r = Math.round(sr.get() * 100) / 100;
        P.clear();
        const c = P.ctx; c.save(); c.fillStyle = cssVar("--good-soft"); c.fillRect(0, P.Y(1), P.w, P.Y(-1) - P.Y(1)); c.restore();
        let prev = null;
        for (let n = 0; n <= 12; n++) {
          const v = r ** n, y = Math.max(Math.min(v, P.ymax - 0.1), P.ymin + 0.1);
          if (prev) seg2(P, prev[0], prev[1], n, y, cssVar("--line"), 1.5);
          P.dot(n, y, cssVar(Math.abs(v) > 3 ? "--bad" : "--accent"), 4);
          prev = [n, y];
        }
        const kind = r > 1 ? ["∞ 로 발산", "1 보다 큰 수를 거듭 곱하면 한없이 커집니다."]
          : r === 1 ? ["1 로 수렴", "$1^n=1$. 늘 1 이니 극한도 1."]
          : r > -1 ? ["0 으로 수렴", `$|r|<1$ 이면 곱할 때마다 크기가 $|r|$ 배로 줄어 0 에 다가갑니다${r < 0 ? " (부호는 번갈아 바뀌어도 크기가 0 으로 갑니다)" : ""}.`]
          : r === -1 ? ["진동 (발산)", "$(-1)^n$ 은 $1, -1$ 을 번갈아 갑니다. 다가가는 한 값이 없습니다."]
          : ["진동 (발산)", "부호가 번갈아 바뀌면서 크기는 한없이 커집니다. ±∞ 어느 쪽도 아닌 진동입니다."];
        box.innerHTML = `<div class="ro-eq">${tex(`r=${num(r, 2)}:\\quad \\lim_{n\\to\\infty}r^n\\ \\to\\ \\text{${kind[0]}}`, true)}</div>
          ${tableHtml({ head: ["$n$", "1", "5", "10", "20"], rows: [["$r^n$", ...[1, 5, 10, 20].map((n) => `$${num(r ** n, 4)}$`)]] })}
          <div class="small">${fmt(kind[1] + " 초록 띠는 $-1$ 과 $1$ 사이입니다. 띠 밖의 점이 점점 멀어지면 발산입니다.")}</div>`;
      };
      redraw.add(draw); sr.on(draw); draw();
    },
    // 급수: 항(막대)과 부분합(점)
    "partial-sum"(el, cfg) {
      wgHead(el, cfg.title || "항과 부분합", "막대는 더하는 항 $a_n$, 점은 지금까지의 합(부분합) $S_n$ 입니다. 급수의 값은 부분합이 모이는 곳입니다.");
      const K = {
        geo: { l: "등비 $r^{n-1}$", y: [-1, 4.5] },
        tele: { l: "$\\frac{1}{n(n+1)}$", a: (n) => 1 / (n * (n + 1)), L: 1, y: [-0.1, 1.3] },
        harm: { l: "$\\frac1n$", a: (n) => 1 / n, L: Infinity, y: [-0.2, 4.2] },
        half: { l: "$\\frac{n}{2n+1}$", a: (n) => n / (2 * n + 1), L: Infinity, y: [-0.5, 10.5] },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "geo");
      const holder = document.createElement("div"); el.appendChild(holder);
      const sr = slider(el, { label: "공비 r", min: -1.2, max: 1.2, step: 0.05, value: cfg.r ?? 0.5, show: (v) => num(v, 2) });
      const rRow = el.lastElementChild;
      const sn = slider(el, { label: "n", min: 1, max: 20, step: 1, value: 20 });
      const box = readout(el);
      let P = null, cur = "";
      const draw = () => {
        const key = pick.get(), k = K[key], r = Math.round(sr.get() * 100) / 100, n0 = sn.get();
        rRow.style.display = key === "geo" ? "" : "none";
        if (cur !== key) { holder.innerHTML = ""; cur = key; P = makePlot(holder, { xmin: 0, xmax: 21, ymin: k.y[0], ymax: k.y[1], ratio: 0.7, xstep: 5, ystep: k.y[1] > 5 ? 2 : k.y[1] > 2 ? 1 : 0.25, xlabels: [5, 10, 15, 20], ylabels: k.y[1] > 5 ? [2, 4, 6, 8, 10] : k.y[1] > 2 ? [1, 2, 3, 4] : [0.5, 1] }); }
        const a = key === "geo" ? (n) => r ** (n - 1) : k.a;
        const L = key === "geo" ? (Math.abs(r) < 1 ? 1 / (1 - r) : NaN) : k.L;
        P.clear();
        if (Number.isFinite(L)) { P.hline(L, cssVar("--good")); P.text(`${num(L, 3)}`, 4, P.Y(L) - 5, cssVar("--good")); }
        let S = 0, Sn = 0;
        const cl = (y) => Math.max(Math.min(y, P.ymax - 0.05), P.ymin + 0.05);
        for (let n = 1; n <= 20; n++) {
          const v = a(n); S += v; if (n === n0) Sn = S;
          const on = n <= n0;
          poly(P, [[n - 0.3, 0], [n + 0.3, 0], [n + 0.3, cl(v)], [n - 0.3, cl(v)]], cssVar(on ? "--warn" : "--line"), cssVar(on ? "--warn-bg" : "--bg"));
          if (on) P.dot(n, cl(S), cssVar("--accent"), 4);
        }
        const name = { geo: `\\sum_{n=1}^{\\infty}(${num(r, 2)})^{n-1}`, tele: "\\sum_{n=1}^{\\infty}\\frac{1}{n(n+1)}", harm: "\\sum_{n=1}^{\\infty}\\frac1n", half: "\\sum_{n=1}^{\\infty}\\frac{n}{2n+1}" }[key];
        const msg = {
          geo: Math.abs(r) < 1 ? `$|r|<1$ 이라 $S_n=\\frac{1-r^n}{1-r}\\to\\frac{1}{1-r}=${num(1 / (1 - r), 4)}$ 로 **수렴**합니다. 더하는 양이 공비만큼씩 줄어 '남은 거리'를 일정한 비율로 메워 가기 때문입니다.` : `$|r|\\ge1$ 이면 항 $r^{n-1}$ 이 0 으로 가지 않아 부분합이 한 값에 모이지 않습니다. **발산**.`,
          tele: "$\\frac{1}{n(n+1)}=\\frac1n-\\frac{1}{n+1}$ 이라 더하면 가운데가 지워져 $S_n=1-\\frac{1}{n+1}\\to1$. 부분합 공식을 만든 뒤 극한을 봅니다.",
          harm: "항 $\\frac1n$ 은 0 으로 가는데도 부분합은 아주 천천히, 그러나 한없이 커집니다(발산). **항이 0 으로 간다고 급수가 수렴하는 것은 아닙니다.**",
          half: "항이 $\\frac12$ 에 다가갈 뿐 0 으로 가지 않습니다. 매번 거의 $\\frac12$ 씩 더하니 부분합은 한없이 커집니다. $\\lim a_n\\neq0$ 이면 급수는 **반드시 발산**.",
        }[key];
        box.innerHTML = `<div class="ro-eq">${tex(name, true)}</div>
          <div class="ro-eq">${tex(`a_{${n0}}=${num(a(n0), 6)},\\quad S_{${n0}}=${num(Sn, 5)}`, true)}</div>
          <div class="small">${fmt(msg)}</div>`;
      };
      redraw.add(() => { cur = ""; draw(); }); pick.on(draw); sr.on(draw); sn.on(draw); draw();
    },
    // 도형으로 보는 등비급수: 중점을 이어 만든 정사각형들
    "geo-figure"(el, cfg) {
      wgHead(el, cfg.title || "중점을 이어 만든 정사각형들", "한 변이 2 인 정사각형에서 시작해 각 변의 중점을 이어 새 정사각형을 그립니다. n 을 늘려 넓이의 합을 보세요.");
      const P = makePlot(el, { xmin: -1.25, xmax: 1.25, ymin: -1.25, ymax: 1.25, ratio: 1, xstep: 0.5, ystep: 0.5, xlabels: [], ylabels: [] });
      const sn = slider(el, { label: "n", min: 1, max: 10, step: 1, value: cfg.n ?? 3 });
      const box = readout(el);
      const draw = () => {
        const n = sn.get();
        P.clear();
        let S = 0;
        for (let k = 0; k < n; k++) {
          const R = Math.SQRT2 * Math.SQRT1_2 ** k, th = Math.PI / 4 + (k * Math.PI) / 4;
          const pts = [0, 1, 2, 3].map((j) => [R * Math.cos(th + (j * Math.PI) / 2), R * Math.sin(th + (j * Math.PI) / 2)]);
          poly(P, pts, cssVar("--accent"), cssVar(k % 2 ? "--good-soft" : "--accent-soft"));
          S += 2 * R * R;
        }
        box.innerHTML = `<div class="ro-eq">${tex(`S_{${n}}=4+2+1+\\cdots=\\frac{4\\{1-(\\frac12)^{${n}}\\}}{1-\\frac12}`, true)}${tex(`=${num(S, 5)}`, true)}</div>
          <div class="ro-eq">${tex("\\sum_{n=1}^{\\infty}4\\left(\\frac12\\right)^{n-1}=\\frac{4}{1-\\frac12}=8", true)}</div>
          <div class="small">${fmt("새 정사각형의 넓이는 바로 앞 넓이의 $\\frac12$ (한 변이 $\\frac{1}{\\sqrt2}$ 배). 첫째항 4, 공비 $\\frac12$ 인 등비급수입니다. 그림은 끝없이 작아지지만 넓이의 합은 8 을 넘지 못합니다. 도형 문제에서는 **첫 번째 도형과 '닮음비'만 구하면** 공비가 정해집니다.")}</div>`;
      };
      redraw.add(draw); sn.on(draw); draw();
    },
    // 수 e: (1+x)^{1/x}
    "e-limit"(el, cfg) {
      wgHead(el, cfg.title || "$(1+x)^{\\frac1x}$ 이 다가가는 수", "x 를 0 에 가까이 가져가 보세요. $x=0$ 에서는 정의되지 않지만 2.71828… 로 다가갑니다. 이 수가 $e$ 입니다.");
      const f = (x) => (1 + x) ** (1 / x);
      const P = makePlot(el, { xmin: -0.7, xmax: 2.5, ymin: 0, ymax: 5, ratio: 0.8, xstep: 0.5, ystep: 0.5, xlabels: [-0.5, 1, 2], ylabels: [1, 2, 3, 4] });
      const HS = [0.5, 0.1, 0.01, 0.001, 0.0001];
      const sh = slider(el, { label: "|x|", min: 0, max: 4, step: 1, value: 0, show: (i) => HS[i] });
      const box = readout(el);
      const draw = () => {
        const h = HS[sh.get()];
        P.clear();
        P.hline(Math.E, cssVar("--good")); P.text("e ≈ 2.718", P.w - 70, P.Y(Math.E) - 5, cssVar("--good"));
        P.fn(f, cssVar("--accent"), 3, P.xmin, -1e-4); P.fn(f, cssVar("--accent"), 3, 1e-4, P.xmax);
        hole(P, 0, Math.E, cssVar("--accent"));
        P.dot(-h, f(-h), cssVar("--warn"), 6); P.dot(h, f(h), cssVar("--good"), 6);
        box.innerHTML = `${tableHtml({ head: ["$x$", "$(1+x)^{\\frac1x}$", "$n=\\frac1x$ 일 때 $\\left(1+\\frac1n\\right)^n$"], rows: [[`$${h}$`, `$${num(f(h), 6)}$`, `$n=${num(1 / h, 0)}$`], [`$-${h}$`, `$${num(f(-h), 6)}$`, ""]] })}
          <div class="ro-eq">${tex("e=\\lim_{x\\to0}(1+x)^{\\frac1x}", true)}${tex("=\\lim_{n\\to\\infty}\\left(1+\\frac1n\\right)^n=2.718281828\\cdots", true)}</div>
          <div class="small">${fmt("$1+x$ 는 1 에 다가가고 지수 $\\frac1x$ 는 한없이 커지는 '줄다리기'입니다. 1 쪽이 이기면 1, 지수 쪽이 이기면 ∞ 가 되겠지만, 실제로는 그 사이의 무리수 $e$ 에서 멈춥니다. 오른쪽(초록)은 아래에서, 왼쪽(주황)은 위에서 $e$ 를 향합니다.")}</div>`;
      };
      redraw.add(draw); sh.on(draw); draw();
    },
    // 밑에 따라 (0,1) 에서의 기울기가 달라진다: 기울기 1 인 밑이 e
    "exp-slope"(el, cfg) {
      wgHead(el, cfg.title || "어떤 밑이 '기울기 1' 일까", "밑 a 를 움직여 $y=a^x$ 가 점 (0, 1) 에서 얼마나 가파른지 보세요. 빨간 접선의 기울기가 정확히 1 (점선)이 되는 밑이 $e$ 입니다.");
      const P = makePlot(el, { xmin: -2, xmax: 2, ymin: -0.5, ymax: 4.5, ratio: 0.9, xstep: 0.5, ystep: 0.5, xlabels: [-1, 1], ylabels: [1, 2, 3, 4] });
      const sa = slider(el, { label: "a", min: 1.5, max: 4, step: 0.01, value: cfg.a ?? 2, show: (v) => num(v, 2) });
      const quick = seg(el, [["2", "a = 2"], ["e", "a = e"], ["3", "a = 3"]], "");
      quick.on(() => { sa.set(quick.get() === "e" ? 2.72 : Number(quick.get())); draw(); });
      const box = readout(el);
      const draw = () => {
        let a = sa.get(); if (Math.abs(a - 2.72) < 0.005) a = Math.E;
        const m = Math.log(a);
        P.clear();
        tline(P, 0, 1, 1, cssVar("--good"), 1.5, 0, [6, 4]);
        P.fn((x) => a ** x, cssVar("--accent"), 3);
        tline(P, 0, 1, m, cssVar("--bad"), 2.2);
        P.dot(0, 1, cssVar("--text"), 5);
        const h = 0.0001;
        const isE = a === Math.E;
        box.innerHTML = `<div class="ro-eq">${tex(`\\frac{a^h-1}{h}\\Big|_{h=0.0001}=${num((a ** h - 1) / h, 4)}\\ \\approx\\ \\ln a=${num(m, 4)}`, true)}</div>
          <div class="ro-eq">${tex(`(a^x)'=a^x\\cdot\\lim_{h\\to0}\\frac{a^h-1}{h}=a^x\\ln a`, true)}</div>
          <div class="small">${fmt(isE ? "**기울기가 정확히 1**. 그래서 $(e^x)'=e^x\\cdot1=e^x$: 미분해도 자기 자신. 이것이 $e$ 를 밑으로 쓰는 이유입니다." : `밑 ${num(a, 2)} 에서 (0, 1) 의 기울기는 ${num(m, 3)} ${m < 1 ? "(1 보다 완만)" : "(1 보다 가파름)"}. 2 는 너무 완만하고 3 은 너무 가파릅니다. 그 사이 어딘가(2.718…)에 기울기 1 인 밑이 있습니다.`)}</div>`;
      };
      redraw.add(draw); sa.on(draw); draw();
    },
    // 역함수의 접선: y = eˣ 와 y = ln x 는 y = x 에 대해 대칭, 기울기는 역수
    "inverse-slope"(el, cfg) {
      wgHead(el, cfg.title || "거울에 비친 접선", "$y=\\ln x$ 위의 점을 움직여 보세요. $y=x$ 에 대해 뒤집으면 $y=e^x$ 위의 점이 되고, 접선의 가로·세로가 바뀌어 기울기가 역수가 됩니다.");
      const P = makePlot(el, { xmin: -2, xmax: 4.5, ymin: -2, ymax: 4.5, ratio: 1, xlabels: [-1, 1, 2, 3, 4], ylabels: [-1, 1, 2, 3, 4] });
      const sx = slider(el, { label: "x₀", min: 0.3, max: 4, step: 0.1, value: cfg.x ?? 2, show: (v) => num(v, 1) });
      const box = readout(el);
      const draw = () => {
        const x0 = sx.get(), y0 = Math.log(x0);
        P.clear();
        tline(P, 0, 0, 1, cssVar("--muted"), 1.2, 0, [4, 4]);
        P.fn(Math.exp, cssVar("--accent"), 3); P.fn(Math.log, cssVar("--good"), 3, 0.01, P.xmax);
        tline(P, x0, y0, 1 / x0, cssVar("--good"), 1.8, 1.4);
        tline(P, y0, x0, x0, cssVar("--accent"), 1.8, 1.4 / Math.max(1, x0));
        seg2(P, x0, y0, y0, x0, cssVar("--warn"), 1.5, [3, 3]);
        P.dot(x0, y0, cssVar("--good"), 5, "A"); P.dot(y0, x0, cssVar("--accent"), 5, "B");
        box.innerHTML = `<div class="ro-eq">${tex(`A(${num(x0, 1)},\\ ${num(y0, 3)})\\text{ 에서 }(\\ln x)'=\\frac1{x}=${num(1 / x0, 4)}`, true)}</div>
          <div class="ro-eq">${tex(`B(${num(y0, 3)},\\ ${num(x0, 1)})\\text{ 에서 }(e^x)'=e^{${num(y0, 3)}}=${num(x0, 4)}`, true)}</div>
          <div class="small">${fmt(`두 기울기의 곱 $${num(1 / x0, 4)}\\times${num(x0, 4)}=1$. 그래프를 $y=x$ 에 대해 뒤집으면 '오른쪽으로 1, 위로 m' 이 '위로 1, 오른쪽으로 m' 이 되어 기울기가 $\\frac1m$ 이 됩니다. 이것이 역함수의 미분법이고, $(\\ln x)'=\\frac1x$ 가 나오는 이유입니다.`)}</div>`;
      };
      redraw.add(draw); sx.on(draw); draw();
    },
    // 덧셈정리: 단위원에서 α, β 를 더한 각
    "add-formula"(el, cfg) {
      wgHead(el, cfg.title || "각을 더하면 좌표는 어떻게 되나", "α 와 β 를 움직여 보세요. $\\cos(\\alpha+\\beta)$ 는 $\\cos\\alpha+\\cos\\beta$ 가 아니라 $\\cos\\alpha\\cos\\beta-\\sin\\alpha\\sin\\beta$ 와 같습니다.");
      const P = makePlot(el, { xmin: -1.3, xmax: 1.3, ymin: -1.3, ymax: 1.3, ratio: 1, xstep: 0.5, ystep: 0.5, xlabels: [1], ylabels: [1] });
      const sa = slider(el, { label: "α", min: 0, max: 180, step: 5, value: cfg.a ?? 40, show: (v) => `${v}°` });
      const sb = slider(el, { label: "β", min: 0, max: 180, step: 5, value: cfg.b ?? 30, show: (v) => `${v}°` });
      const box = readout(el);
      const draw = () => {
        const A = (sa.get() * Math.PI) / 180, B = (sb.get() * Math.PI) / 180, S = A + B;
        P.clear();
        circ(P, 0, 0, 1, cssVar("--muted"), 1.5);
        const arc = (t0, t1, r, color) => { const pts = []; for (let i = 0; i <= 40; i++) { const t = t0 + ((t1 - t0) * i) / 40; pts.push([r * Math.cos(t), r * Math.sin(t)]); } for (let i = 0; i < 40; i++) seg2(P, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], color, 2.5); };
        arc(0, A, 0.22, cssVar("--good")); arc(A, S, 0.32, cssVar("--warn"));
        seg2(P, 0, 0, Math.cos(A), Math.sin(A), cssVar("--good"), 2.5);
        seg2(P, 0, 0, Math.cos(S), Math.sin(S), cssVar("--bad"), 2.5);
        seg2(P, Math.cos(S), 0, Math.cos(S), Math.sin(S), cssVar("--bad"), 1.5, [3, 3]);
        P.dot(Math.cos(A), Math.sin(A), cssVar("--good"), 5, "P(α)"); P.dot(Math.cos(S), Math.sin(S), cssVar("--bad"), 5, "Q(α+β)");
        const ca = Math.cos(A), sa_ = Math.sin(A), cb = Math.cos(B), sb_ = Math.sin(B);
        box.innerHTML = `<div class="ro-eq">${tex(`\\cos(\\alpha+\\beta)=${num(Math.cos(S), 4)}`, true)}${tex(`\\cos\\alpha\\cos\\beta-\\sin\\alpha\\sin\\beta=${num(ca * cb - sa_ * sb_, 4)}`, true)}</div>
          <div class="ro-eq">${tex(`\\sin(\\alpha+\\beta)=${num(Math.sin(S), 4)}`, true)}${tex(`\\sin\\alpha\\cos\\beta+\\cos\\alpha\\sin\\beta=${num(sa_ * cb + ca * sb_, 4)}`, true)}</div>
          <div class="small">${fmt(`비교: $\\cos\\alpha+\\cos\\beta=${num(ca + cb, 4)}$, $\\sin\\alpha+\\sin\\beta=${num(sa_ + sb_, 4)}$. 각을 더한다고 좌표가 더해지지 않습니다. 점 P 를 β 만큼 **회전**시키면 Q 가 되고, 회전은 좌표를 '섞어서' 바꿉니다. 그 섞는 규칙이 덧셈정리입니다.`)}</div>`;
      };
      redraw.add(draw); sa.on(draw); sb.on(draw); draw();
    },
    // sin x / x → 1: 세 넓이 비교
    "sin-over-x"(el, cfg) {
      wgHead(el, cfg.title || "$\\frac{\\sin x}{x}$ 가 1 로 가는 이유", "각 x (라디안)를 줄여 보세요. 초록 삼각형 < 부채꼴 < 주황 삼각형 의 넓이가 서로 붙어 갑니다.");
      const P = makePlot(el, { xmin: -0.15, xmax: 1.25, ymin: -0.15, ymax: 1.4, ratio: 1.55 / 1.4, xstep: 0.25, ystep: 0.25, xlabels: [1], ylabels: [1] });
      const sx = slider(el, { label: "x", min: 0.05, max: 0.9, step: 0.01, value: cfg.x ?? 0.7, show: (v) => num(v, 2) });
      const box = readout(el);
      const draw = () => {
        const x = sx.get(), c = Math.cos(x), s = Math.sin(x), t = Math.tan(x);
        P.clear();
        poly(P, [[0, 0], [1, 0], [1, t]], cssVar("--warn"), cssVar("--warn-bg"));
        const sec = [[0, 0]]; for (let i = 0; i <= 40; i++) sec.push([Math.cos((x * i) / 40), Math.sin((x * i) / 40)]);
        poly(P, sec, cssVar("--accent"), cssVar("--accent-soft"));
        poly(P, [[0, 0], [1, 0], [c, s]], cssVar("--good"), cssVar("--good-soft"));
        const arcPts = []; for (let i = 0; i <= 60; i++) { const a = (Math.PI / 2) * i / 60; arcPts.push([Math.cos(a), Math.sin(a)]); }
        for (let i = 0; i < 60; i++) seg2(P, arcPts[i][0], arcPts[i][1], arcPts[i + 1][0], arcPts[i + 1][1], cssVar("--muted"), 1.2);
        P.dot(0, 0, cssVar("--text"), 3, "O"); P.dot(1, 0, cssVar("--text"), 3, "A"); P.dot(c, s, cssVar("--good"), 4, "P"); P.dot(1, t, cssVar("--warn"), 4, "T");
        box.innerHTML = `<div class="ro-eq">${tex(`\\underbrace{\\tfrac12\\sin x}_{${num(s / 2, 4)}}<\\underbrace{\\tfrac12x}_{${num(x / 2, 4)}}<\\underbrace{\\tfrac12\\tan x}_{${num(t / 2, 4)}}`, true)}</div>
          <div class="ro-eq">${tex(`\\cos x=${num(c, 4)}<\\frac{\\sin x}{x}=${num(s / x, 5)}<1`, true)}</div>
          <div class="small">${fmt("세 넓이를 $\\frac12\\sin x$ 로 나누어 뒤집으면 $\\cos x<\\frac{\\sin x}{x}<1$. $x\\to0$ 이면 $\\cos x\\to1$ 이라 가운데도 1 에 끼여 들어갑니다(대소 관계). **각을 라디안으로 재야** 부채꼴 넓이가 $\\frac12x$ 가 되어 이 결과가 나옵니다.")}</div>`;
      };
      redraw.add(draw); sx.on(draw); draw();
    },
    // 접선의 기울기를 따라 그리면 도함수 그래프
    "slope-trace"(el, cfg) {
      wgHead(el, cfg.title || "기울기를 따라 그리면 도함수", "x 를 움직이면 위 그래프의 접선 기울기가 아래 그래프에 점으로 찍힙니다. 찍힌 자취가 도함수입니다.");
      const K = {
        sin: { l: "$\\sin x$", f: Math.sin, d: Math.cos, ft: "\\sin x", dt: "\\cos x", x: [-0.3, 6.6], y: [-1.5, 1.5], dy: [-1.5, 1.5] },
        cos: { l: "$\\cos x$", f: Math.cos, d: (x) => -Math.sin(x), ft: "\\cos x", dt: "-\\sin x", x: [-0.3, 6.6], y: [-1.5, 1.5], dy: [-1.5, 1.5] },
        exp: { l: "$e^x$", f: Math.exp, d: Math.exp, ft: "e^x", dt: "e^x", x: [-2.5, 1.6], y: [-0.5, 5], dy: [-0.5, 5] },
        ln: { l: "$\\ln x$", f: Math.log, d: (x) => 1 / x, ft: "\\ln x", dt: "\\frac1x", x: [-0.2, 5], y: [-2.5, 2], dy: [-0.5, 4] },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "sin");
      const holder = document.createElement("div"); el.appendChild(holder);
      const sx = slider(el, { label: "x 위치", min: 0, max: 100, step: 1, value: 30, show: () => "" });
      const box = readout(el);
      let P = null, Q = null, cur = "";
      const draw = () => {
        const key = pick.get(), k = K[key];
        const lo = key === "ln" ? 0.25 : k.x[0] + 0.1, hi = k.x[1] - 0.1;
        if (cur !== key) {
          holder.innerHTML = ""; cur = key;
          P = makePlot(holder, { xmin: k.x[0], xmax: k.x[1], ymin: k.y[0], ymax: k.y[1], ratio: 0.5, xstep: key === "sin" || key === "cos" ? Math.PI / 2 : 1, ystep: 1, xlabels: [], ylabels: [1] });
          Q = makePlot(holder, { xmin: k.x[0], xmax: k.x[1], ymin: k.dy[0], ymax: k.dy[1], ratio: 0.5, xstep: key === "sin" || key === "cos" ? Math.PI / 2 : 1, ystep: 1, xlabels: [], ylabels: [1] });
        }
        const x = lo + ((hi - lo) * sx.get()) / 100, m = k.d(x);
        P.clear(); Q.clear();
        P.fn(k.f, cssVar("--accent"), 3, key === "ln" ? 0.01 : P.xmin, P.xmax);
        tline(P, x, k.f(x), m, cssVar("--bad"), 2, 0.9);
        P.dot(x, k.f(x), cssVar("--bad"), 5);
        Q.fn(k.d, cssVar("--line"), 2, key === "ln" ? 0.1 : Q.xmin, Q.xmax);
        Q.fn(k.d, cssVar("--good"), 3, key === "ln" ? Math.max(0.1, lo) : lo, x);
        Q.dot(x, Math.min(m, Q.ymax - 0.05), cssVar("--bad"), 5);
        Q.text("아래: 기울기의 자취", 6, 14, cssVar("--muted"));
        const h = 1e-4, num_ = (k.f(x + h) - k.f(x - h)) / (2 * h);
        box.innerHTML = `<div class="ro-eq">${tex(`x=${num(x, 2)}:\\quad \\text{접선 기울기}\\approx${num(num_, 4)}`, true)}${tex(`${k.dt}=${num(m, 4)}`, true)}</div>
          <div class="ro-eq">${tex(`(${k.ft})'=${k.dt}`, true)}</div>
          <div class="small">${fmt({
            sin: "꼭대기($x=\\frac\\pi2$)에서 기울기 0, 원점에서 가장 가파른 1. 자취가 바로 $\\cos x$ 입니다. sin 그래프를 왼쪽으로 $\\frac\\pi2$ 옮긴 모양이죠.",
            cos: "$x=0$ 꼭대기에서 기울기 0, 그다음 내려가니 기울기가 음수. 자취는 $\\sin x$ 를 위아래로 뒤집은 $-\\sin x$ 입니다.",
            exp: "어디서나 기울기 = 높이. 그래서 자취가 원래 그래프와 똑같이 겹칩니다. 미분해도 변하지 않는 함수 $e^x$.",
            ln: "x 가 클수록 완만해지고 기울기는 $\\frac1x$ 로 줄어듭니다. 0 근처에서는 아주 가파릅니다.",
          }[key])}</div>`;
      };
      redraw.add(() => { cur = ""; draw(); }); pick.on(draw); sx.on(draw); draw();
    },
    // 합성함수의 미분: 변화율이 곱해진다
    "chain-rate"(el, cfg) {
      wgHead(el, cfg.title || "변화율이 곱해진다", "x 를 조금(h) 움직이면 안쪽 u 가 변하고, u 가 변해서 y 가 변합니다. 두 변화율의 곱이 전체 변화율입니다.");
      const K = {
        sin2: { l: "$\\sin 2x$", g: (x) => 2 * x, dg: () => 2, f: Math.sin, df: Math.cos, ut: "u=2x", yt: "y=\\sin u", dt: (x) => `\\cos(2x)\\cdot2`, y: [-1.5, 1.5] },
        ex2: { l: "$e^{x^2}$", g: (x) => x * x, dg: (x) => 2 * x, f: Math.exp, df: Math.exp, ut: "u=x^2", yt: "y=e^u", dt: () => "e^{x^2}\\cdot2x", y: [-0.5, 3] },
        pow: { l: "$(x^2+1)^3$", g: (x) => x * x + 1, dg: (x) => 2 * x, f: (u) => u ** 3, df: (u) => 3 * u * u, ut: "u=x^2+1", yt: "y=u^3", dt: () => "3(x^2+1)^2\\cdot2x", y: [-1, 9] },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "sin2");
      const holder = document.createElement("div"); el.appendChild(holder);
      const sx = slider(el, { label: "x", min: -1, max: 1, step: 0.1, value: 0.5, show: (v) => num(v, 1) });
      const sh = slider(el, { label: "h", min: 0, max: 4, step: 1, value: 1, show: hShow });
      const box = readout(el);
      let P = null, cur = "";
      const draw = () => {
        const key = pick.get(), k = K[key];
        if (cur !== key) { holder.innerHTML = ""; cur = key; P = makePlot(holder, { xmin: -1.3, xmax: 1.3, ymin: k.y[0], ymax: k.y[1], ratio: 0.75, xstep: 0.5, ystep: k.y[1] > 4 ? 2 : 0.5, xlabels: [-1, 1], ylabels: k.y[1] > 4 ? [2, 4, 6, 8] : [1] }); }
        const x = sx.get(), h = H_LIST[sh.get()], F = (t) => k.f(k.g(t));
        const du = k.g(x + h) - k.g(x), dy = F(x + h) - F(x), exact = k.df(k.g(x)) * k.dg(x);
        P.clear();
        P.fn(F, cssVar("--accent"), 3);
        tline(P, x, F(x), exact, cssVar("--good"), 1.8, 0, [6, 4]);
        tline(P, x, F(x), dy / h, cssVar("--bad"), 2);
        P.dot(x, F(x), cssVar("--text"), 5); P.dot(x + h, Math.min(F(x + h), P.ymax - 0.05), cssVar("--bad"), 4);
        box.innerHTML = `<div class="ro-eq">${tex(`${k.ut},\\quad ${k.yt}`, true)}</div>
          ${tableHtml({ head: ["$\\frac{\\Delta u}{\\Delta x}$", "$\\frac{\\Delta y}{\\Delta u}$", "곱 $=\\frac{\\Delta y}{\\Delta x}$"], rows: [[`$${num(du / h, 4)}$`, Math.abs(du) > 1e-12 ? `$${num(dy / du, 4)}$` : "—", `$${num(dy / h, 4)}$`]] })}
          <div class="ro-eq">${tex(`h\\to0:\\ \\frac{dy}{dx}=\\frac{dy}{du}\\cdot\\frac{du}{dx}`, true)}${tex(`=${k.dt(x)}=${num(exact, 4)}`, true)}</div>
          <div class="small">${fmt("톱니바퀴처럼 생각하세요. x 가 1 만큼 돌 때 u 가 $\\frac{du}{dx}$ 만큼, u 가 1 만큼 돌 때 y 가 $\\frac{dy}{du}$ 만큼 돌면, x 가 1 돌 때 y 는 두 수의 **곱**만큼 돕니다. 바깥 함수의 미분은 **안쪽을 그대로 둔 채** 계산합니다.")}</div>`;
      };
      redraw.add(() => { cur = ""; draw(); }); pick.on(draw); sx.on(draw); sh.on(draw); draw();
    },
    // 매개변수로 나타낸 곡선: 속도 벡터와 기울기 (cfg.motion: 속력과 움직인 거리)
    "param-curve"(el, cfg) {
      const mo = !!cfg.motion;
      wgHead(el, cfg.title || (mo ? "평면 위를 움직이는 점의 속도와 거리" : "매개변수 t 로 그리는 곡선"), mo
        ? "t 를 움직이면 점이 곡선을 따라갑니다. 화살표는 속도 $(\\frac{dx}{dt},\\frac{dy}{dt})$, 그 길이가 속력. 속력을 더해(적분해) 움직인 거리를 구합니다."
        : "t 를 움직여 보세요. 점의 가로 속도 $\\frac{dx}{dt}$ 와 세로 속도 $\\frac{dy}{dt}$ 의 비가 접선의 기울기 $\\frac{dy}{dx}$ 입니다.");
      const K = {
        circle: { l: "원", X: Math.cos, Y: Math.sin, dX: (t) => -Math.sin(t), dY: Math.cos, tx: "x=\\cos t,\\ y=\\sin t", box: [-2.4, 2.4, -1.5, 1.5] },
        ellipse: { l: "타원", X: (t) => 2 * Math.cos(t), Y: Math.sin, dX: (t) => -2 * Math.sin(t), dY: Math.cos, tx: "x=2\\cos t,\\ y=\\sin t", box: [-2.4, 2.4, -1.5, 1.5] },
        cycloid: { l: "사이클로이드", X: (t) => t - Math.sin(t), Y: (t) => 1 - Math.cos(t), dX: (t) => 1 - Math.cos(t), dY: Math.sin, tx: "x=t-\\sin t,\\ y=1-\\cos t", box: [-0.3, 6.6, -0.4, 2.6] },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || (mo ? "cycloid" : "circle"));
      const holder = document.createElement("div"); el.appendChild(holder);
      const st = slider(el, { label: "t", min: 0, max: 6.28, step: 0.02, value: cfg.t ?? 1, show: (v) => num(v, 2) });
      const box = readout(el);
      let P = null, cur = "";
      const draw = () => {
        const key = pick.get(), k = K[key], b = k.box;
        if (cur !== key) { holder.innerHTML = ""; cur = key; P = makePlot(holder, { xmin: b[0], xmax: b[1], ymin: b[2], ymax: b[3], ratio: (b[3] - b[2]) / (b[1] - b[0]), xstep: 1, ystep: 1, xlabels: [1, 2], ylabels: [1] }); }
        const t = st.get(), x = k.X(t), y = k.Y(t), vx = k.dX(t), vy = k.dY(t), sp = Math.hypot(vx, vy);
        P.clear();
        const path = (t0, t1, color, w) => { const c = P.ctx; c.save(); c.strokeStyle = color; c.lineWidth = w; c.beginPath(); for (let i = 0; i <= 300; i++) { const s = t0 + ((t1 - t0) * i) / 300; i ? c.lineTo(P.X(k.X(s)), P.Y(k.Y(s))) : c.moveTo(P.X(k.X(s)), P.Y(k.Y(s))); } c.stroke(); c.restore(); };
        path(0, 2 * Math.PI, cssVar("--line"), 2); path(0, t, cssVar("--accent"), 3.5);
        if (Math.abs(vx) > 1e-6) tline(P, x, y, vy / vx, cssVar("--muted"), 1.2, 0, [5, 4]); else seg2(P, x, P.ymin, x, P.ymax, cssVar("--muted"), 1.2, [5, 4]);
        const sc = 0.5;
        seg2(P, x, y, x + sc * vx, y + sc * vy, cssVar("--bad"), 2.5);
        seg2(P, x, y, x + sc * vx, y, cssVar("--warn"), 1.5, [3, 3]); seg2(P, x + sc * vx, y, x + sc * vx, y + sc * vy, cssVar("--good"), 1.5, [3, 3]);
        P.dot(x, y, cssVar("--text"), 5);
        const slope = Math.abs(vx) > 1e-6 ? `\\frac{dy}{dx}=\\frac{${num(vy, 3)}}{${num(vx, 3)}}=${num(vy / vx, 3)}` : "\\frac{dx}{dt}=0\\ \\Rightarrow\\ \\text{접선이 세로선}";
        const dist = integ((s) => Math.hypot(k.dX(s), k.dY(s)), 0, t, 400);
        const extra = mo
          ? `<div class="ro-eq">${tex(`\\text{속력}=\\sqrt{\\left(\\tfrac{dx}{dt}\\right)^2+\\left(\\tfrac{dy}{dt}\\right)^2}=${num(sp, 3)}`, true)}</div>
             <div class="ro-eq">${tex(`\\text{움직인 거리}=\\int_0^{${num(t, 2)}}\\sqrt{\\left(\\tfrac{dx}{dt}\\right)^2+\\left(\\tfrac{dy}{dt}\\right)^2}\\,dt`, true)}</div>
             <div class="ro-eq">${tex(`=${num(dist, 3)}`, true)}</div>
             <div class="small">${fmt(key === "cycloid" ? "바퀴에 붙은 점의 자취입니다. 바닥에 닿는 순간($t=0, 2\\pi$) 속력이 0 이 되었다가 꼭대기에서 가장 빠릅니다. 한 바퀴($0\\le t\\le2\\pi$) 동안 움직인 거리는 정확히 8." : key === "circle" ? "속력이 늘 1 이라 움직인 거리 = t. 한 바퀴면 $2\\pi$ (원의 둘레)." : "가로로 길쭉해 양 끝에서는 느리고(세로 성분만), 위아래를 지날 때 빠릅니다.")}</div>`
          : `<div class="small">${fmt(`$t$ 를 없애지 않고도 기울기를 구합니다: $\\frac{dy}{dx}=\\frac{dy/dt}{dx/dt}$ (단 $\\frac{dx}{dt}\\neq0$). 주황 점선이 가로 성분, 초록 점선이 세로 성분, 빨간 화살표가 그 합(속도)입니다.${key === "circle" ? " 원 $x^2+y^2=1$ 을 음함수로 미분하면 $\\frac{dy}{dx}=-\\frac xy$ 로 같은 값이 나옵니다." : ""}`)}</div>`;
        box.innerHTML = `<div class="ro-eq">${tex(k.tx, true)}</div>
          <div class="ro-eq">${tex(`\\frac{dx}{dt}=${num(vx, 3)},\\quad \\frac{dy}{dt}=${num(vy, 3)}`, true)}</div>
          <div class="ro-eq">${tex(slope, true)}</div>${extra}`;
      };
      redraw.add(() => { cur = ""; draw(); }); pick.on(draw); st.on(draw); draw();
    },
    // 오목·볼록과 변곡점: f'' 의 부호
    "concavity"(el, cfg) {
      wgHead(el, cfg.title || "곡선이 휘는 방향과 변곡점", "배경 초록은 $f''>0$ (아래로 볼록), 주황은 $f''<0$ (위로 볼록). x 를 움직여 곡선이 접선의 위에 있는지 아래에 있는지 보세요.");
      const K = {
        cubic: { l: "$x^3-3x$", f: (x) => x ** 3 - 3 * x, d1: (x) => 3 * x * x - 3, d2: (x) => 6 * x, x: [-2.5, 2.5], y: [-3.5, 3.5] },
        gauss: { l: "$e^{-x^2}$", f: (x) => Math.exp(-x * x), d1: (x) => -2 * x * Math.exp(-x * x), d2: (x) => (4 * x * x - 2) * Math.exp(-x * x), x: [-2.5, 2.5], y: [-0.3, 1.3] },
        xex: { l: "$xe^{-x}$", f: (x) => x * Math.exp(-x), d1: (x) => (1 - x) * Math.exp(-x), d2: (x) => (x - 2) * Math.exp(-x), x: [-0.6, 6], y: [-1.2, 0.7] },
        sin: { l: "$\\sin x$", f: Math.sin, d1: Math.cos, d2: (x) => -Math.sin(x), x: [-0.3, 6.6], y: [-1.5, 1.5] },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "cubic");
      const holder = document.createElement("div"); el.appendChild(holder);
      const sx = slider(el, { label: "x 위치", min: 0, max: 100, step: 1, value: 30, show: () => "" });
      const box = readout(el);
      let P = null, cur = "";
      const draw = () => {
        const key = pick.get(), k = K[key];
        if (cur !== key) { holder.innerHTML = ""; cur = key; P = makePlot(holder, { xmin: k.x[0], xmax: k.x[1], ymin: k.y[0], ymax: k.y[1], ratio: 0.75, xstep: 1, ystep: k.y[1] > 2 ? 1 : 0.5, xlabels: [1, 2, 3, 4, 5, 6].filter((v) => v < k.x[1]), ylabels: k.y[1] > 2 ? [-2, 2] : [] }); }
        const x = k.x[0] + 0.1 + ((k.x[1] - k.x[0] - 0.2) * sx.get()) / 100;
        P.clear();
        const c = P.ctx; c.save();
        const N = 200;
        for (let i = 0; i < N; i++) {
          const a = P.xmin + ((P.xmax - P.xmin) * i) / N, b = a + (P.xmax - P.xmin) / N, v = k.d2((a + b) / 2);
          c.fillStyle = cssVar(v > 0 ? "--good-soft" : "--warn-bg"); c.fillRect(P.X(a), 0, P.X(b) - P.X(a) + 1, P.h);
        }
        c.restore();
        P.fn(k.f, cssVar("--accent"), 3);
        const ips = solveIn(k.d2, 0, P.xmin, P.xmax);
        ips.forEach((t) => P.dot(t, k.f(t), cssVar("--bad"), 5));
        tline(P, x, k.f(x), k.d1(x), cssVar("--text"), 1.6, 1.2, [5, 3]);
        P.dot(x, k.f(x), cssVar("--text"), 5);
        const v2 = k.d2(x), up = v2 > 1e-9, dn = v2 < -1e-9;
        box.innerHTML = `<div class="ro-eq">${tex(`f'(${num(x, 2)})=${num(k.d1(x), 3)},\\quad f''(${num(x, 2)})=${num(v2, 3)}`, true)}</div>
          <div class="small">${fmt(up ? "$f''>0$: 기울기 $f'$ 이 **커지는 중**. 곡선이 접선보다 **위**에 있습니다 → **아래로 볼록**." : dn ? "$f''<0$: 기울기 $f'$ 이 **작아지는 중**. 곡선이 접선보다 **아래**에 있습니다 → **위로 볼록**." : "$f''=0$ 인 점. 양쪽에서 $f''$ 의 부호가 바뀌면 변곡점입니다.")}</div>
          <div class="small muted">${fmt(`빨간 점(변곡점): ${ips.map((t) => `$x\\approx${num(t, 3)}$`).join(", ") || "없음"}. 휘는 방향이 바뀌는 곳이며, 그 점에서 접선이 곡선을 **가로지릅니다**.`)}</div>`;
      };
      redraw.add(() => { cur = ""; draw(); }); pick.on(draw); sx.on(draw); draw();
    },
    // 치환적분: x 에서의 넓이 = u 에서의 넓이
    "sub-area"(el, cfg) {
      wgHead(el, cfg.title || "치환하면 넓이는 그대로, 모양만 바뀐다", "a 를 움직여 보세요. 위는 $2x\\cos(x^2)$ 를 $x$ 로, 아래는 $\\cos u$ 를 $u=x^2$ 으로 적분한 것입니다. 두 (부호 있는) 넓이가 늘 같습니다.");
      const f = (x) => 2 * x * Math.cos(x * x), g = Math.cos;
      const P = makePlot(el, { xmin: -0.1, xmax: 1.6, ymin: -2, ymax: 1.6, ratio: 0.6, xstep: 0.5, ystep: 0.5, xlabels: [0.5, 1, 1.5], ylabels: [-1, 1] });
      const Q = makePlot(el, { xmin: -0.1, xmax: 2.4, ymin: -1.2, ymax: 1.2, ratio: 0.45, xstep: 0.5, ystep: 0.5, xlabels: [0.5, 1, 1.5, 2], ylabels: [1] });
      const sa = slider(el, { label: "a", min: 0.1, max: 1.5, step: 0.05, value: cfg.a ?? 1, show: (v) => num(v, 2) });
      const box = readout(el);
      const draw = () => {
        const a = sa.get(), A = a * a;
        P.clear(); Q.clear();
        fillUnder(P, f, 0, a, cssVar("--accent-soft")); P.fn(f, cssVar("--accent"), 3, 0, P.xmax); P.vline(a, cssVar("--muted"), [3, 3]);
        P.text("x 로 보면: y = 2x cos(x²)", 6, 14, cssVar("--muted"));
        fillUnder(Q, g, 0, A, cssVar("--good-soft")); Q.fn(g, cssVar("--good"), 3, 0, Q.xmax); Q.vline(A, cssVar("--muted"), [3, 3]);
        Q.text("u = x² 으로 보면: y = cos u", 6, 14, cssVar("--muted"));
        box.innerHTML = `<div class="ro-eq">${tex(`\\int_0^{${num(a, 2)}}2x\\cos(x^2)\\,dx=${num(integ(f, 0, a), 4)}`, true)}${tex(`\\int_0^{${num(A, 4)}}\\cos u\\,du=\\sin(${num(A, 4)})=${num(Math.sin(A), 4)}`, true)}</div>
          <div class="small">${fmt("$u=x^2$ 이면 $du=2x\\,dx$: $x$ 가 $dx$ 만큼 움직일 때 $u$ 는 $2x$ 배 더 움직입니다. 위 그래프의 '$2x$' 가 바로 그 늘어나는 비율이라, 띠 하나하나의 넓이 $\\cos(x^2)\\cdot2x\\,dx=\\cos u\\,du$ 가 같습니다. **적분 구간도 $u$ 로 바꾼다**($0\\to0$, $a\\to a^2$).")}</div>`;
      };
      redraw.add(draw); sa.on(draw); draw();
    },
    // 부분적분: ∫u dv + ∫v du = [uv]
    "parts-area"(el, cfg) {
      wgHead(el, cfg.title || "부분적분은 직사각형 나누기", "곡선 $y=\\ln x$ ($1\\le x\\le b$) 가 직사각형 $b\\times\\ln b$ 를 두 조각으로 나눕니다. 초록 = $\\int\\ln x\\,dx$, 주황 = 곡선 왼쪽 조각.");
      const P = makePlot(el, { xmin: -0.3, xmax: 5, ymin: -0.3, ymax: 1.9, ratio: 0.6, xstep: 1, ystep: 0.5, xlabels: [1, 2, 3, 4], ylabels: [0.5, 1, 1.5] });
      const sb = slider(el, { label: "b", min: 1.2, max: 4.8, step: 0.1, value: cfg.b ?? 3, show: (v) => num(v, 1) });
      const box = readout(el);
      const draw = () => {
        const b = sb.get(), L = Math.log(b);
        P.clear();
        const left = [[0, 0], [1, 0]]; for (let i = 0; i <= 60; i++) { const x = 1 + ((b - 1) * i) / 60; left.push([x, Math.log(x)]); } left.push([0, L]);
        poly(P, left, cssVar("--warn"), cssVar("--warn-bg"));
        fillUnder(P, Math.log, 1, b, cssVar("--good-soft"));
        P.fn(Math.log, cssVar("--accent"), 3, 0.3, P.xmax);
        seg2(P, 0, L, b, L, cssVar("--text"), 1.5, [4, 3]); seg2(P, b, 0, b, L, cssVar("--text"), 1.5, [4, 3]);
        P.dot(b, L, cssVar("--text"), 4);
        const A1 = b * L - (b - 1);
        box.innerHTML = `<div class="ro-eq">${tex(`\\underbrace{\\int_1^{b}\\ln x\\,dx}_{\\text{초록}}+\\underbrace{\\int_0^{\\ln b}e^{y}\\,dy}_{\\text{주황}}=\\underbrace{b\\ln b}_{\\text{직사각형}}`, true)}</div>
          <div class="ro-eq">${tex(`\\int_1^{${num(b, 1)}}\\ln x\\,dx=${num(b * L, 4)}-${num(b - 1, 4)}=${num(A1, 4)}`, true)}</div>
          <div class="small">${fmt("$u=\\ln x$, $v=x$ 로 보면 초록은 $\\int u\\,dv$, 주황은 $\\int v\\,du$, 직사각형은 $[uv]$. 그래서 $\\int u\\,dv=[uv]-\\int v\\,du$: **구하기 어려운 조각 = 전체 − 구하기 쉬운 조각**. 이것이 부분적분입니다. 결과: $\\int\\ln x\\,dx=x\\ln x-x+C$.")}</div>`;
      };
      redraw.add(draw); sb.on(draw); draw();
    },
    // 구분구적법: 급수를 정적분으로
    "riemann-gen"(el, cfg) {
      wgHead(el, cfg.title || "직사각형 합이 정적분이 되기까지", "함수를 고르고 n 을 키워 보세요. $\\sum f\\!\\left(\\frac kn\\right)\\frac1n$ 이 $\\int_0^1f(x)\\,dx$ 에 다가갑니다.");
      const K = {
        x2: { l: "$x^2$", f: (x) => x * x, ft: "x^2", I: 1 / 3, It: "\\frac13", ym: 1.15 },
        sqrt: { l: "$\\sqrt x$", f: Math.sqrt, ft: "\\sqrt x", I: 2 / 3, It: "\\frac23", ym: 1.15 },
        exp: { l: "$e^x$", f: Math.exp, ft: "e^x", I: Math.E - 1, It: "e-1", ym: 2.9 },
        recip: { l: "$\\frac{1}{1+x}$", f: (x) => 1 / (1 + x), ft: "\\frac{1}{1+x}", I: Math.LN2, It: "\\ln2", ym: 1.15 },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "x2");
      const holder = document.createElement("div"); el.appendChild(holder);
      const sn = slider(el, { label: "n", min: 1, max: 50, step: 1, value: cfg.n ?? 5 });
      const box = readout(el);
      let P = null, cur = "";
      const draw = () => {
        const key = pick.get(), k = K[key];
        if (cur !== key) { holder.innerHTML = ""; cur = key; P = makePlot(holder, { xmin: -0.08, xmax: 1.12, ymin: -0.08, ymax: k.ym, ratio: 0.8, xstep: 0.25, ystep: k.ym > 2 ? 0.5 : 0.25, xlabels: [0.5, 1], ylabels: k.ym > 2 ? [1, 2] : [0.5, 1] }); }
        const n = sn.get(), dx = 1 / n;
        P.clear();
        let S = 0;
        for (let j = 1; j <= n; j++) { const h = k.f(j * dx); S += h * dx; poly(P, [[(j - 1) * dx, 0], [j * dx, 0], [j * dx, h], [(j - 1) * dx, h]], cssVar("--good"), cssVar("--good-soft")); }
        P.fn(k.f, cssVar("--accent"), 3, 0, 1.08);
        box.innerHTML = `<div class="ro-eq">${tex(`\\sum_{k=1}^{${n}}f\\!\\left(\\frac{k}{${n}}\\right)\\cdot\\frac{1}{${n}}=${num(S, 5)}`, true)}</div>
          <div class="ro-eq">${tex(`\\lim_{n\\to\\infty}\\sum_{k=1}^{n}f\\!\\left(\\frac kn\\right)\\frac1n=\\int_0^1${k.ft}\\,dx`, true)}</div>
          <div class="ro-eq">${tex(`=${k.It}\\approx${num(k.I, 5)}`, true)}</div>
          ${tableHtml({ head: ["급수 쪽", "$\\frac kn$", "$\\frac1n$", "$\\lim\\sum_{k=1}^{n}$"], rows: [["정적분 쪽", "$x$", "$dx$", "$\\int_0^1$"]] })}
          <div class="small">${fmt(`차이 $${num(Math.abs(S - k.I), 5)}$. $k$ 번째 직사각형은 폭 $\\frac1n$, 높이 $f\\!\\left(\\frac kn\\right)$. 이 사전을 거꾸로 쓰면 복잡한 극한 $\\lim\\sum$ 를 정적분 하나로 계산할 수 있습니다.`)}</div>`;
      };
      redraw.add(() => { cur = ""; draw(); }); pick.on(draw); sn.on(draw); draw();
    },
    // 입체도형의 부피: 단면의 넓이를 쌓기
    "slice-volume"(el, cfg) {
      wgHead(el, cfg.title || "단면을 쌓아 부피 구하기", "밑면은 $0\\le x\\le4$, $0\\le y\\le\\sqrt x$ 인 영역. $x$축에 수직으로 자른 단면이 정사각형·반원·정삼각형인 입체입니다. 아래는 단면의 넓이 $S(x)$ 와 얇은 판의 부피 합.");
      const K = {
        square: { l: "정사각형", S: (L) => L * L, St: "S(x)=(\\sqrt x)^2=x", V: 8, Vt: "\\int_0^4x\\,dx=8" },
        semi: { l: "반원", S: (L) => (Math.PI * L * L) / 8, St: "S(x)=\\frac{\\pi}{2}\\left(\\frac{\\sqrt x}{2}\\right)^2=\\frac{\\pi}{8}x", V: Math.PI, Vt: "\\int_0^4\\frac{\\pi}{8}x\\,dx=\\pi" },
        tri: { l: "정삼각형", S: (L) => (Math.sqrt(3) / 4) * L * L, St: "S(x)=\\frac{\\sqrt3}{4}(\\sqrt x)^2=\\frac{\\sqrt3}{4}x", V: 2 * Math.sqrt(3), Vt: "\\int_0^4\\frac{\\sqrt3}{4}x\\,dx=2\\sqrt3" },
      };
      const pick = seg(el, Object.entries(K).map(([k, v]) => [k, v.l]), cfg.pick || "square");
      const P = makePlot(el, { xmin: -1.2, xmax: 4.6, ymin: -0.3, ymax: 3.4, ratio: 0.62, xstep: 1, ystep: 1, xlabels: [1, 2, 3, 4], ylabels: [1, 2] });
      const Q = makePlot(el, { xmin: -0.2, xmax: 4.4, ymin: -0.2, ymax: 4.4, ratio: 0.5, xstep: 1, ystep: 1, xlabels: [1, 2, 3, 4], ylabels: [2, 4] });
      const sx = slider(el, { label: "자르는 곳 x", min: 0.2, max: 4, step: 0.1, value: cfg.x ?? 2.5, show: (v) => num(v, 1) });
      const sn = slider(el, { label: "판의 개수 n", min: 1, max: 40, step: 1, value: 8 });
      const box = readout(el);
      const draw = () => {
        const k = K[pick.get()], x = sx.get(), L = Math.sqrt(x), n = sn.get();
        P.clear(); Q.clear();
        fillUnder(P, Math.sqrt, 0, 4, cssVar("--accent-soft")); P.fn(Math.sqrt, cssVar("--accent"), 2.5, 0, 4); seg2(P, 4, 0, 4, 2, cssVar("--accent"), 2);
        // 비스듬히 세운 단면 (높이 방향 z 를 화면의 왼쪽 위로)
        const pr = (yy, z) => [x - 0.45 * z, yy + 0.35 * z];
        let pts;
        if (pick.get() === "square") pts = [pr(0, 0), pr(L, 0), pr(L, L), pr(0, L)];
        else if (pick.get() === "tri") pts = [pr(0, 0), pr(L, 0), pr(L / 2, (Math.sqrt(3) / 2) * L)];
        else { pts = []; for (let i = 0; i <= 40; i++) { const th = (Math.PI * i) / 40; pts.push(pr(L / 2 + (L / 2) * Math.cos(th), (L / 2) * Math.sin(th))); } }
        poly(P, pts, cssVar("--bad"), cssVar("--bad-soft"));
        seg2(P, x, 0, x, L, cssVar("--bad"), 3);
        P.text("밑면 (위에서 본 모양) + 세운 단면", 6, 14, cssVar("--muted"));
        const Sx = (t) => k.S(Math.sqrt(t)), dx = 4 / n;
        let sum = 0;
        for (let j = 1; j <= n; j++) { const h = Sx(j * dx); sum += h * dx; poly(Q, [[(j - 1) * dx, 0], [j * dx, 0], [j * dx, h], [(j - 1) * dx, h]], cssVar("--good"), cssVar("--good-soft")); }
        Q.fn(Sx, cssVar("--bad"), 2.5, 0, 4); Q.dot(x, Sx(x), cssVar("--bad"), 5);
        Q.text("y = S(x): 단면의 넓이", 6, 14, cssVar("--muted"));
        box.innerHTML = `<div class="ro-eq">${tex(`${k.St},\\quad S(${num(x, 1)})=${num(Sx(x), 4)}`, true)}</div>
          <div class="ro-eq">${tex(`\\sum_{k=1}^{${n}}S(x_k)\\,\\Delta x=${num(sum, 4)}\\ \\to\\ V=${k.Vt}\\approx${num(k.V, 4)}`, true)}</div>
          <div class="small">${fmt("두께 $\\Delta x$ 인 얇은 판의 부피는 거의 '단면의 넓이 × 두께'. 판을 얇게 하며 모두 더하면 $V=\\int_a^bS(x)\\,dx$. 부피 문제는 결국 **단면의 넓이 $S(x)$ 를 $x$ 의 식으로 쓰는 일**입니다.")}</div>`;
      };
      redraw.add(draw); pick.on(draw); sx.on(draw); sn.on(draw); draw();
    },
  };

  // ---------- 선수 개념 준비 카드 (미적분Ⅰ · 대수) ----------
  async function renderPrep(id) {
    const idx = await loadIndex();
    const cards = (await loadPrep()).cards || [];
    const c = cards.find((x) => x.id === id);
    if (!c) throw new Error(`준비 카드 없음: ${id}`);
    redraw.clear();
    const ch = idx.chapters.find((x) => x.id === c.chapter);
    const same = cards.filter((x) => x.chapter === c.chapter);
    const k = same.indexOf(c);
    const units = allUnits(idx);
    view.innerHTML = `
      <a class="crumb" href="#/">← 전체 단원</a>
      <div class="cat-top"><div class="muted small">${esc(ch?.no || "")}. ${esc(ch?.title || "")} · 준비 단계 ${k + 1}/${same.length}</div>
        <h2>${esc(c.title)} <span class="pill gray">${esc(c.grade || "")}</span></h2>
        <div class="one-line">${fmt(c.oneLine)}</div></div>
      <article class="card sec root">
        <div class="note-head"><span class="pill">핵심 한 장</span></div>
        <div class="body">${paras(c.core)}</div>
        ${c.formula ? `<div class="formula">${fmt(c.formula)}</div>` : ""}
        ${c.widget && feat("interactive") ? `<div class="wg" data-wg="${esc(c.widget.type)}" data-cfg="${esc(JSON.stringify(c.widget))}"></div>` : ""}
        ${c.table ? tableHtml(c.table) : ""}
        ${c.after?.length ? `<div class="body">${paras(c.after)}</div>` : ""}
      </article>
      <article class="card sec">
        <div class="note-head"><span class="pill">⏱ 3분 확인</span><button type="button" class="linkish" data-open-all>모두 보기</button></div>
        <ol class="drill">${(c.check || []).map((d) => `<li><button type="button" class="drill-q">${fmt(d.q)}</button><span class="drill-a" hidden>${fmt(d.a)}</span></li>`).join("")}</ol>
      </article>
      <article class="card sec grows">
        <div class="note-head"><span class="pill good">미적분Ⅱ에서 이렇게 커진다</span></div>
        <div class="body">${paras(c.grows)}</div>
        <div class="q-actions">${(c.units || []).map((uid) => { const u = units.find((x) => x.id === uid); return u ? (u.status === "ready" ? `<a class="btn small" href="#/u/${esc(uid)}">${esc(u.title)} →</a>` : `<span class="pill gray">${esc(u.title)} (준비 중)</span>`) : ""; }).join("")}</div>
        ${rateBar(c.id, c.id)}
      </article>
      <div class="pager">
        ${k > 0 ? `<a class="btn ghost" href="#/p/${esc(same[k - 1].id)}">← ${esc(same[k - 1].title)}</a>` : "<span></span>"}
        ${k < same.length - 1 ? `<a class="btn" href="#/p/${esc(same[k + 1].id)}">${esc(same[k + 1].title)} →</a>` : (() => { const u = units.find((x) => x.id === (c.units || [])[0]); return u && u.status === "ready" ? `<a class="btn" href="#/u/${esc(u.id)}">${esc(u.title)} 시작 →</a>` : `<a class="btn" href="#/">전체 단원으로</a>`; })()}
      </div>`;
    view.querySelectorAll(".wg").forEach((el) => {
      const fn = WIDGETS[el.dataset.wg];
      if (fn) { try { fn(el, JSON.parse(el.dataset.cfg)); } catch (e) { el.textContent = `그래프 오류: ${e.message}`; } }
    });
    const all = view.querySelector("[data-open-all]");
    const check = () => { if (![...view.querySelectorAll(".drill-a")].some((a) => a.hidden)) prepSeen.put(c.id); };
    all.addEventListener("click", () => {
      view.querySelectorAll(".drill-a").forEach((a) => { a.hidden = false; });
      view.querySelectorAll(".drill-q").forEach((q) => q.classList.add("open"));
      check();
    });
    view.querySelectorAll(".drill-q").forEach((q) => q.addEventListener("click", () => setTimeout(check, 0)));
  }

  // ---------- 질문하기 ----------
  function renderAsk(params) {
    const ref = params.get("ref") || "";
    const url = feedbackUrl(ref);
    view.innerHTML = `<h2>질문하기</h2>
      <div class="card">
        <p>이해가 안 되는 설명, 학교에서 배운 것과 달라 보이는 내용, 설명이 더 필요한 개념을 올려 주세요.</p>
        <ul class="small"><li>교과서·프린트 사진을 올려도 됩니다.</li><li>'어디까지는 이해했고 어디서부터 막혔는지' 적어 주면 그 부분을 보충합니다.</li></ul>
        ${ref ? `<p class="small muted">자동으로 채워지는 정보: <b>${esc(ref)}</b></p>` : ""}
        ${url ? `<a class="btn" style="width:100%" href="${esc(url)}" target="_blank" rel="noopener">올리기 화면 열기</a>`
          : `<div class="notice">아직 올리기 채널이 연결되지 않았습니다 (data/site-config.json).</div>`}
      </div>`;
  }

  // ---------- 공통 클릭 ----------
  document.addEventListener("click", (e) => {
    const q = e.target.closest(".drill-q");
    if (q) { const a = q.nextElementSibling; a.hidden = !a.hidden; q.classList.toggle("open", !a.hidden); return; }
    const b = e.target.closest(".rate button");
    if (b && !b.disabled) {
      const bar = b.closest(".rate");
      sendRating(bar.dataset.cat, bar.dataset.item, /더/.test(b.dataset.v) ? "요청" : "평가", b.dataset.v);
      bar.querySelectorAll("button").forEach((x) => { x.disabled = true; });
      b.classList.add("on");
      bar.querySelector(".sent").hidden = false;
      return;
    }
    const sc = e.target.closest("[data-scroll]");
    if (sc) pendingScroll = sc.dataset.scroll;
  }, true);
  let pendingScroll = "";

  // ---------- 라우터 ----------
  async function route() {
    const raw = location.hash.replace(/^#/, "") || "/";
    const [path, qs] = raw.split("?");
    const parts = path.split("/").filter(Boolean);
    try {
      const idx = await loadIndex();
      $("#builtAt").textContent = idx.updated ? `내용 업데이트 ${idx.updated}` : "";
      if (parts[0] === "u" && parts[1]) await renderUnit(parts[1], parts[2] || "why");
      else if (parts[0] === "p" && parts[1]) await renderPrep(parts[1]);
      else if (parts[0] === "review") await renderReview();
      else if (parts[0] === "ask") renderAsk(new URLSearchParams(qs || ""));
      else await renderHome(idx);
    } catch (err) {
      view.innerHTML = `<p class="notice">내용을 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.<br><span class="small">${esc(err.message)}</span></p>`;
    }
    const target = pendingScroll && document.getElementById(pendingScroll);
    pendingScroll = "";
    if (target) target.scrollIntoView({ block: "start" }); else window.scrollTo(0, 0);
  }
  let started = false;
  function start() {
    window.SITE_CONFIG = bundle ? bundle.config : window.SITE_CONFIG;
    prep = null;
    $("#lock").hidden = true;
    $("#app").hidden = false;
    $("#lockBtn").hidden = !enc;
    if (!started) { window.addEventListener("hashchange", route); started = true; }
    route();
  }
  async function boot() {
    $("#lockForm").addEventListener("submit", unlock);
    $("#lockBtn").addEventListener("click", lockNow);
    const r = await fetch("data/content.enc", { cache: "no-cache" }).catch(() => null);
    if (r && r.ok) {
      enc = await r.json();
      if (await tryStoredKey()) start(); else showLock("");
    } else {
      window.SITE_CONFIG = await getJSON("data/site-config.json").catch(() => ({}));
      start();
    }
  }
  boot();
})();
