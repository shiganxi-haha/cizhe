/* 遮词 64 · 划词翻译内核（首页与阅读器共用）
   只管三件事：什么时候弹（触发）、弹在哪（定位）、点了「生词卡」之后交给宿主做什么。
   查词来源（本机词表 / MyMemory / AI）和词库写入都由宿主注入，内核不碰存储。 */
(() => {
  "use strict";

  const MAX_CHARS = 80;   // 一个词或短语最多 80 个字符
  const MAX_WORDS = 6;    // 最多 6 个词（拖选整句不算划词）
  const GAP = 10;         // 浮层与选区之间留的缝
  const EDGE = 8;         // 贴边最小距离
  // 一个词由字母/数字开头，内部允许撇号、连字符、点（e.g. 里的点不单独成词也能接住）
  const WORD_RE = /^[\p{L}\p{N}][\p{L}\p{N}'’.\-]*$/u;
  const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;
  const BLOCK_SELECTOR = "p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, dd, dt, figcaption,"
    + " .context-text, .example-text, .meaning-text, .candidate-text, [data-block-id], [data-sentence]";
  const SOURCE_LABELS = { local: "本机词表", online: "联网 · MyMemory", builtin: "内置释义", cache: "已查过", ai: "AI" };
  const LABELS = {
    add: "＋ 生词卡",
    adding: "正在加入…",
    added: "已加入生词卡 ✓",
    merged: "已补上这句原句 ✓",
    restored: "已移回生词卡 ✓",
    inLibrary: "已在生词卡",
    restore: "移回生词卡",
    rejoin: "重新加入",
    go: "去生词卡 ›",
    loading: "查询中…",
    miss: "没有查到中文释义",
    limited: "联网查询额度用完了，稍后再试",
    removed: "这个词曾被删除，点「重新加入」放回生词卡",
    failed: "没存上，请再试一次",
    close: "关闭划词翻译"
  };

  // ---- 纯函数：选词清洗、上下文截句、浮层定位（可单独测试）-----------------

  function normalizeTerm(raw) {
    return String(raw ?? "")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  }

  // 只接受英文词或短语：至少一个拉丁字母、不含中文、1–6 个词、不超过 80 字符。
  // 返回清洗后的词；不合格返回空串。
  function validTerm(raw) {
    const term = normalizeTerm(raw);
    if (!term || term.length > MAX_CHARS) return "";
    if (!/[A-Za-z]/.test(term) || CJK_RE.test(term)) return "";
    const words = term.split(" ");
    if (!words.length || words.length > MAX_WORDS) return "";
    if (!words.every((word) => WORD_RE.test(word))) return "";
    return term;
  }

  // 从一段原文里截出选区所在的句子（最多 max 字符），给生词卡的原句用。
  function contextAround(rawText, start, length, max = 240) {
    const text = String(rawText || "");
    if (!text) return "";
    const s = Math.max(0, Math.min(Number(start) || 0, text.length));
    const len = Math.max(1, Number(length) || 1);
    let left = s;
    while (left > 0 && !/[.!?;。！？\n]/.test(text[left - 1])) left -= 1;
    let right = Math.min(text.length, s + len);
    while (right < text.length && !/[.!?。！？\n]/.test(text[right])) right += 1;
    if (right < text.length && /[.!?。！？]/.test(text[right])) right += 1;
    let out = text.slice(left, right).replace(/\s+/g, " ").trim();
    if (out.length > max) {
      // 太长就围着选区截，尽量落在词边界上
      const rel = Math.max(0, s - left);
      const span = Math.max(max, len + 60);
      let a = Math.max(0, Math.min(rel - Math.floor((span - len) / 2), Math.max(0, out.length - span)));
      let b = Math.min(out.length, a + span);
      if (a > 0) {
        const cut = out.indexOf(" ", a);
        if (cut > 0 && cut < rel) a = cut + 1;
      }
      if (b < out.length) {
        const cut = out.lastIndexOf(" ", b);
        if (cut > rel + len) b = cut;
      }
      out = out.slice(a, b).trim();
    }
    return out;
  }

  // 浮层相对视口的位置：默认贴在选区下方；下面放不下就翻到上方；左右贴边夹住。
  // rect / 返回值都是视口坐标（position: fixed）。
  function placePopover(rect, size, viewport) {
    const width = Math.max(1, size.width || 0);
    const height = Math.max(1, size.height || 0);
    const vw = viewport.width, vh = viewport.height;
    const below = rect.bottom + GAP;
    let placement = "below";
    let top = below;
    if (below + height > vh - EDGE && rect.top - GAP - height >= EDGE) {
      placement = "above";
      top = rect.top - GAP - height;
    }
    top = Math.max(EDGE, Math.min(top, Math.max(EDGE, vh - EDGE - height)));
    const center = rect.left + rect.width / 2;
    const left = Math.max(EDGE, Math.min(center - width / 2, Math.max(EDGE, vw - EDGE - width)));
    return {
      top: Math.round(top),
      left: Math.round(left),
      placement,
      arrowX: Math.round(Math.max(16, Math.min(width - 16, center - left)))
    };
  }

  function blockOf(node) {
    const el = node && node.nodeType === 1 ? node : node && node.parentElement;
    return (el && el.closest && el.closest(BLOCK_SELECTOR)) || null;
  }

  // 宿主没提供 locate 时，用选区所在块级元素推一句上下文。
  function defaultContext(range, term) {
    const block = blockOf(range.startContainer);
    if (!block || !block.contains(range.startContainer)) return "";
    try {
      const pre = range.cloneRange();
      pre.selectNodeContents(block);
      pre.setEnd(range.startContainer, range.startOffset);
      const start = pre.toString().length;
      const selected = range.toString().replace(/\s+/g, " ").trim();
      return contextAround(block.textContent || "", start, selected.length || term.length);
    } catch (_error) {
      return "";
    }
  }

  function anchorRect(range) {
    let rect = range.getBoundingClientRect();
    if ((!rect || (!rect.width && !rect.height)) && range.getClientRects) {
      const list = range.getClientRects();
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const item = list[i];
        if (item.width || item.height) { rect = item; break; }
      }
    }
    return rect && (rect.width || rect.height) ? rect : null;
  }

  function normalizeLookup(res) {
    if (!res) return null;
    if (typeof res === "string") return { text: res.trim(), source: "" };
    return {
      text: String(res.text || "").trim(),
      source: String(res.source || ""),
      limited: Boolean(res.limited)
    };
  }

  function normalizeExisting(res) {
    if (!res) return null;
    if (typeof res === "string") return { status: res };
    if (res.status) return { status: String(res.status) };
    return res.known ? { status: "active" } : null;
  }

  function sameRange(a, b) {
    if (!a || !b) return false;
    return a.startContainer === b.startContainer && a.startOffset === b.startOffset
      && a.endContainer === b.endContainer && a.endOffset === b.endOffset;
  }

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // ---- 挂载：一个页面只留一个实例 -------------------------------------------

  let instance = null;

  function mount(host = {}) {
    if (instance) instance.destroy();
    const doc = document;
    const root = host.root || doc.body;
    const labels = { ...LABELS, ...(host.labels || {}) };
    const container = host.container || doc.body;

    // 浮层 DOM（静态模板，内容一律走 textContent，不拼 HTML）
    const pop = doc.createElement("div");
    pop.className = "czsel-pop";
    pop.hidden = true;
    pop.dataset.phase = "";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "划词翻译");
    pop.innerHTML = '<span class="czsel-arrow" aria-hidden="true"></span>'
      + '<div class="czsel-head"><strong class="czsel-term"></strong>'
      + '<button type="button" class="czsel-close" aria-label="' + labels.close + '">×</button></div>'
      + '<div class="czsel-body"><p class="czsel-meaning"></p><span class="czsel-source" hidden></span></div>'
      + '<div class="czsel-actions"><button type="button" class="czsel-add"></button>'
      + '<button type="button" class="czsel-go" hidden></button></div>';
    const termEl = pop.querySelector(".czsel-term");
    const meaningEl = pop.querySelector(".czsel-meaning");
    const sourceEl = pop.querySelector(".czsel-source");
    const addBtn = pop.querySelector(".czsel-add");
    const goBtn = pop.querySelector(".czsel-go");
    const closeBtn = pop.querySelector(".czsel-close");
    container.appendChild(pop);

    let seq = 0;          // 每次开浮层 +1；异步回来的旧结果对不上号就丢掉
    let current = null;   // { token, term, info, range, rect, meaning, pending, existing }
    let hold = false;     // 用户正在跟浮层打交道（点按钮时选区可能塌掉，不能跟着关）
    let adding = false;
    let timer = 0;
    let settleTimer = 0;

    function sourceLabel(source) {
      const map = { ...SOURCE_LABELS, ...(host.sourceLabels || {}) };
      return map[source] || "";
    }

    function setGo(visible) {
      goBtn.hidden = !visible;
      if (visible) goBtn.textContent = labels.go;
    }

    function setBody(phase, hit) {
      pop.dataset.phase = phase;
      meaningEl.classList.toggle("is-loading", phase === "loading");
      meaningEl.classList.toggle("is-miss", phase === "miss");
      if (phase === "loading") {
        meaningEl.textContent = labels.loading;
        sourceEl.textContent = "";
        sourceEl.hidden = true;
        return;
      }
      if (phase === "result") {
        meaningEl.textContent = hit.text;
        sourceEl.textContent = sourceLabel(hit.source);
        sourceEl.hidden = !sourceEl.textContent;
        return;
      }
      meaningEl.textContent = labels.miss;
      const note = hit && hit.limited
        ? labels.limited
        : typeof host.missNote === "function"
          ? host.missNote(current ? current.info : null)
          : (host.missNote || "");
      sourceEl.textContent = note || "";
      sourceEl.hidden = !note;
    }

    function reflectButton(existing) {
      const status = existing && existing.status;
      if (status === "active") {
        addBtn.disabled = true;
        addBtn.textContent = labels.inLibrary;
        setGo(true);
      } else if (status === "known") {
        addBtn.disabled = false;
        addBtn.textContent = labels.restore;
        setGo(false);
      } else if (status === "deleted") {
        addBtn.disabled = false;
        addBtn.textContent = labels.rejoin;
        setGo(false);
      } else {
        addBtn.disabled = false;
        addBtn.textContent = labels.add;
        setGo(false);
      }
    }

    function position() {
      if (!current || pop.hidden) return;
      const rect = anchorRect(current.range) || current.rect;
      if (!rect) return;
      const spot = placePopover(rect, { width: pop.offsetWidth, height: pop.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight });
      pop.style.top = spot.top + "px";
      pop.style.left = spot.left + "px";
      pop.dataset.placement = spot.placement;
      pop.style.setProperty("--czsel-arrow-x", spot.arrowX + "px");
    }

    function hide() {
      seq += 1;
      current = null;
      hold = false;
      adding = false;
      if (pop) {
        pop.hidden = true;
        pop.dataset.phase = "";
      }
    }

    function open(info) {
      seq += 1;
      const token = seq;
      let located = null;
      try { located = host.locate ? host.locate(info.range, info.term) : null; } catch (_error) { located = null; }
      let context = located && typeof located.context === "string" ? located.context : "";
      if (!context) {
        try { context = defaultContext(info.range, info.term); } catch (_error) { context = ""; }
      }
      const ctxInfo = {
        term: info.term,
        context,
        source: "",
        meta: (located && located.meta) || {}
      };
      // source 可以是字符串，也可以是函数（阅读器的来源里带当前文档名，每次现取）
      ctxInfo.source = typeof host.source === "function" ? String(host.source(ctxInfo) || "") : String(host.source || "");
      let existing = null;
      try { existing = host.exists ? normalizeExisting(host.exists(info.term, ctxInfo)) : null; } catch (_error) { existing = null; }
      current = {
        token, term: info.term, info: ctxInfo, range: info.range, rect: info.rect,
        meaning: "", existing, pending: null
      };

      termEl.textContent = info.term;
      sourceEl.hidden = true;
      setBody("loading");
      reflectButton(existing);
      pop.hidden = false;
      position();

      const pending = Promise.resolve()
        .then(() => host.lookup ? host.lookup(info.term, ctxInfo) : null)
        .then(normalizeLookup)
        .catch(() => null);
      current.pending = pending;
      pending.then((hit) => {
        if (!current || current.token !== token) return;
        if (hit && hit.text) {
          current.meaning = hit.text;
          setBody("result", hit);
        } else {
          setBody("miss", hit);
        }
        position();
      });
    }

    async function onAdd() {
      if (!current || adding) return;
      const token = current.token;
      const info = current.info;
      const term = current.term;
      adding = true;
      addBtn.disabled = true;
      addBtn.textContent = labels.adding;
      // 查询还没回来就点了「生词卡」：等它一小会儿，把释义一起带上；等不到就先收下，稍后补
      let hit = null;
      try { hit = current.pending ? await Promise.race([current.pending, delay(2200)]) : null; } catch (_error) { hit = null; }
      const meaning = (current && current.meaning) || (hit && hit.text) || "";
      let res = null;
      try {
        res = host.add
          ? await host.add({ term, meaning, context: info.context || "", source: info.source || "", meta: info.meta || {} }, info)
          : null;
      } catch (_error) { res = null; }
      adding = false;
      if (!current || current.token !== token) return;   // 浮层已关或换了词
      if (res && res.added) {
        current.meaning = current.meaning || meaning;
        addBtn.disabled = true;
        addBtn.textContent = res.merged ? labels.merged : res.restored ? labels.restored : labels.added;
        setGo(true);
        if (!current.meaning && res.word && res.word.meaning) {
          current.meaning = res.word.meaning;
          setBody("result", { text: res.word.meaning, source: "builtin" });
        }
        if (res.note) {
          sourceEl.hidden = false;
          sourceEl.textContent = res.note;
        }
        position();
        return;
      }
      const reason = res && res.reason;
      if (reason === "known") {
        addBtn.disabled = true;
        addBtn.textContent = labels.inLibrary;
        setGo(true);
        return;
      }
      if (reason === "removed") {
        addBtn.disabled = false;
        addBtn.textContent = labels.rejoin;
        sourceEl.hidden = false;
        sourceEl.textContent = labels.removed;
        position();
        return;
      }
      addBtn.disabled = false;
      addBtn.textContent = labels.add;
      sourceEl.hidden = false;
      sourceEl.textContent = labels.failed;
      position();
    }

    function readSelection() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
      const range = sel.getRangeAt(0);
      const term = validTerm(sel.toString());
      if (!term) return null;
      const node = range.commonAncestorContainer;
      const el = node.nodeType === 1 ? node : node.parentElement;
      if (!el || !root.contains(el) || pop.contains(el)) return null;
      if (host.ignore && host.ignore(el, range)) return null;
      const rect = anchorRect(range);
      if (!rect) return null;
      return { term, range: range.cloneRange(), rect };
    }

    function settle() {
      if (hold) return;
      const info = readSelection();
      if (!info) { if (current) hide(); return; }
      if (current && !pop.hidden
        && current.term.toLowerCase() === info.term.toLowerCase()
        && sameRange(current.range, info.range)) {
        position();
        return;
      }
      open(info);
    }

    function onPointerUp(event) {
      if (pop.contains(event.target)) return;
      clearTimeout(timer);
      timer = setTimeout(() => { if (!hold) settle(); }, 30);
    }

    function onSelectionSettled() {
      if (hold) return;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => { if (!hold) settle(); }, 260);
    }

    function onDocPointerDown(event) {
      if (pop.contains(event.target)) { hold = true; return; }
      if (hold || !pop.hidden) { hold = false; hide(); }
    }

    function onKeyDown(event) {
      if (event.key === "Escape" && !pop.hidden) hide();
    }

    function onViewportChange() {
      if (!pop.hidden) hide();
    }

    // 浮层上的 mousedown 不让默认动作：按钮拿到焦点时选区不会被点掉
    function onPopMouseDown(event) { event.preventDefault(); }
    function onGoClick() {
      const term = current ? current.term : "";
      const info = current ? current.info : null;
      hide();
      if (term && host.onOpen) { try { host.onOpen(term, info); } catch (_error) { /* 宿主跳转失败不影响页面 */ } }
    }

    pop.addEventListener("mousedown", onPopMouseDown);
    addBtn.addEventListener("click", onAdd);
    goBtn.addEventListener("click", onGoClick);
    closeBtn.addEventListener("click", hide);
    doc.addEventListener("mouseup", onPointerUp, true);
    doc.addEventListener("touchend", onPointerUp, true);
    doc.addEventListener("selectionchange", onSelectionSettled);
    doc.addEventListener("pointerdown", onDocPointerDown, true);
    doc.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);

    instance = {
      pop,
      close: hide,
      destroy() {
        clearTimeout(timer);
        clearTimeout(settleTimer);
        doc.removeEventListener("mouseup", onPointerUp, true);
        doc.removeEventListener("touchend", onPointerUp, true);
        doc.removeEventListener("selectionchange", onSelectionSettled);
        doc.removeEventListener("pointerdown", onDocPointerDown, true);
        doc.removeEventListener("keydown", onKeyDown, true);
        window.removeEventListener("scroll", onViewportChange, true);
        window.removeEventListener("resize", onViewportChange);
        pop.remove();
        if (instance && instance.pop === pop) instance = null;
      }
    };
    return instance;
  }

  window.CizheSelection = Object.freeze({
    mount,
    version: "1",
    // 纯函数暴露出来给单测；页面代码不要依赖下划线里的东西
    _pure: Object.freeze({ normalizeTerm, validTerm, contextAround, placePopover })
  });
})();
