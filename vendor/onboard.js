// 遮词 · 新手引导（聚光灯逐步版）
//
// 触发：未写过 cizhe.onboard.v1 标记，且本机词库为空。
// 强制：?onboard=1 重看，?onboard=0 关闭；预览参数（preview/seed/demo）下一律不启动。
// 规则：除「配 AI」外每一步都能跳过；「配 AI」必须真的配置成功才继续。
// 完成状态靠现有 DOM 判定（#apiStatusDot 的 is-configured、#accountSignedIn 的 hidden），不侵入主逻辑。
(() => {
  "use strict";

  const FLAG_KEY = "cizhe.onboard.v1";
  const WORDS_KEY = "cizhe.words.v1";
  const STYLE_ID = "cz-tour-style";

  const params = new URLSearchParams(location.search);
  if (params.get("onboard") === "0") return;
  if (["preview", "seed", "demo"].some((key) => params.has(key))) return;
  const forced = params.get("onboard") === "1";

  function wordCount() {
    try {
      const list = JSON.parse(localStorage.getItem(WORDS_KEY) || "[]");
      if (!Array.isArray(list)) return 0;
      return list.filter((word) => word && word.status !== "deleted").length;
    } catch {
      return 0;
    }
  }

  function signedIn() {
    const el = document.querySelector("#accountSignedIn");
    return Boolean(el && !el.hidden);
  }

  if (!forced) {
    if (localStorage.getItem(FLAG_KEY)) return;
    if (wordCount() > 0) {
      localStorage.setItem(FLAG_KEY, "done");
      return;
    }
  }

  const STEPS = [
    {
      id: "demo",
      target: "#loadDemoButton",
      title: "先放 4 张示例卡",
      body: "不用准备素材，点一下这 4 个词就进词库了，正好用来看效果。以后加自己的词走「导入单词」。",
      mode: "click",
      allowSkip: true,
      available: () => wordCount() === 0
    },
    {
      id: "mask",
      target: "#maskModeControl",
      title: "换个遮挡方式",
      body: "自测就靠这里：只遮中文、只遮英文，或者全遮。点任意一个就继续。",
      mode: "click",
      allowSkip: true,
      available: () => true
    },
    {
      id: "api",
      target: "#apiSettingsButton",
      title: "配好 AI",
      body: "释义、识别校对、翻译都靠它。点高亮处填入 DeepSeek 的 API Key，保存后会自动继续。",
      mode: "wait",
      allowSkip: false,
      primary: "去配置",
      extraHtml: '<a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener">还没有 key？去 DeepSeek 领一个 →</a>',
      wait: () => Boolean(document.querySelector("#apiStatusDot.is-configured")),
      available: () => true
    },
    {
      id: "account",
      target: "#accountButton",
      title: "登录后换设备也能接着用",
      body: "不登录也能用，数据只留在这台设备。登录后自动同步，手机和电脑接着读同一批词。",
      mode: "wait",
      allowSkip: true,
      primary: "去登录",
      wait: () => signedIn(),
      available: () => !signedIn()
    }
  ];

  const CSS = `
  .cz-tour { position: fixed; inset: 0; z-index: 999990; pointer-events: none; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
  .cz-tour[hidden] { display: none; }
  .cz-tour-blocker { position: fixed; background: rgba(30, 28, 24, 0.62); pointer-events: auto; }
  .cz-tour.is-suppressed .cz-tour-blocker,
  .cz-tour.is-suppressed .cz-tour-ring,
  .cz-tour.is-suppressed .cz-tour-bubble { display: none; }
  .cz-tour-ring { position: fixed; border: 2px solid #2e5f4d; border-radius: 14px; box-shadow: 0 0 0 5px rgba(46, 95, 77, 0.22); pointer-events: none; transition: all 0.16s ease; }
  .cz-tour-bubble { position: fixed; width: min(326px, calc(100vw - 28px)); padding: 18px 18px 14px; border-radius: 16px; background: #fffdf8; color: #25231f; box-shadow: 0 22px 60px rgba(30, 26, 20, 0.28); pointer-events: auto; }
  .cz-tour-bubble.is-shaking { animation: cz-shake 0.32s ease; }
  @keyframes cz-shake { 25% { transform: translateX(-5px); } 50% { transform: translateX(5px); } 75% { transform: translateX(-3px); } }
  .cz-tour-kicker { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; color: #a49d91; font-size: 11px; letter-spacing: 0.16em; }
  .cz-tour-kicker b { color: #2e5f4d; font-weight: 600; letter-spacing: 0.04em; }
  .cz-tour h3 { margin: 0 0 6px; font-family: "Iowan Old Style", Baskerville, Georgia, serif; font-size: 19px; font-weight: 600; line-height: 1.35; }
  .cz-tour p { margin: 0; color: #746f65; font-size: 13.5px; line-height: 1.7; }
  .cz-tour-extra { margin-top: 8px; font-size: 12.5px; }
  .cz-tour-extra a { color: #2e5f4d; text-decoration: none; }
  .cz-tour-extra a:hover { text-decoration: underline; }
  .cz-tour-actions { display: flex; align-items: center; gap: 10px; margin-top: 14px; }
  .cz-tour-primary { flex: 1; padding: 11px 16px; border: 0; border-radius: 10px; background: #2e5f4d; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; }
  .cz-tour-primary:hover { background: #224738; }
  .cz-tour-skip { padding: 10px 12px; border: 1px solid rgba(55, 50, 42, 0.18); border-radius: 10px; background: transparent; color: #746f65; font-size: 13px; cursor: pointer; }
  .cz-tour-skip:hover { border-color: #746f65; color: #25231f; }
  .cz-tour-hint { margin-top: 10px; color: #a49d91; font-size: 12px; text-align: center; }
  .cz-tour-exit { position: fixed; right: 14px; bottom: 14px; padding: 7px 12px; border: 0; border-radius: 999px; background: rgba(255, 253, 248, 0.16); color: rgba(255, 253, 248, 0.78); font-size: 12px; cursor: pointer; pointer-events: auto; }
  .cz-tour-exit:hover { background: rgba(255, 253, 248, 0.28); color: #fffdf8; }
  @media (max-width: 420px) { .cz-tour-bubble { padding: 16px 15px 12px; } .cz-tour h3 { font-size: 17px; } }
  `;

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function build() {
    const root = document.createElement("div");
    root.className = "cz-tour";
    root.innerHTML = [
      '<div class="cz-tour-blocker" data-side="top"></div>',
      '<div class="cz-tour-blocker" data-side="left"></div>',
      '<div class="cz-tour-blocker" data-side="right"></div>',
      '<div class="cz-tour-blocker" data-side="bottom"></div>',
      '<div class="cz-tour-ring" hidden></div>',
      '<div class="cz-tour-bubble" role="dialog" aria-live="polite">',
      '  <div class="cz-tour-kicker"><span>新手引导</span><b class="cz-tour-count"></b></div>',
      '  <h3 class="cz-tour-title"></h3>',
      '  <p class="cz-tour-body"></p>',
      '  <div class="cz-tour-extra" hidden></div>',
      '  <div class="cz-tour-actions">',
      '    <button class="cz-tour-primary" type="button" hidden></button>',
      '    <button class="cz-tour-skip" type="button">跳过</button>',
      '  </div>',
      '  <p class="cz-tour-hint"></p>',
      '</div>',
      '<button class="cz-tour-exit" type="button">退出引导</button>'
    ].join("");
    document.body.appendChild(root);
    return root;
  }

  const ui = {};
  let root = null;
  let current = null;
  let stepIndex = -1;
  let planned = [];
  let timer = null;
  let dialogSeen = false;

  function blockers() {
    return root.querySelectorAll(".cz-tour-blocker");
  }

  function hideTour() {
    if (!root) return;
    root.hidden = true;
    document.removeEventListener("click", onDocumentClick, true);
  }

  function finish(reason) {
    localStorage.setItem(FLAG_KEY, reason === "quit" ? "quit" : "done");
    if (timer) window.clearInterval(timer);
    timer = null;
    document.removeEventListener("click", onDocumentClick, true);
    if (!root) return;
    if (reason === "done") {
      ui.bubble.innerHTML = '<div class="cz-tour-kicker"><span>新手引导</span><b>完成</b></div>'
        + '<h3>可以开始用了</h3>'
        + '<p>想再看一遍，教程页底部有「重看新手引导」。</p>';
      window.setTimeout(() => { root.hidden = true; root.remove(); root = null; }, 2200);
      return;
    }
    root.remove();
    root = null;
  }

  function targetOf(step) {
    return step && step.target ? document.querySelector(step.target) : null;
  }

  function setBlockers(rect) {
    const pad = 6;
    const top = Math.max(0, rect.top - pad);
    const left = Math.max(0, rect.left - pad);
    const right = Math.max(0, window.innerWidth - rect.right - pad);
    const bottom = Math.max(0, window.innerHeight - rect.bottom - pad);
    const nodes = blockers();
    const map = { top: [0, 0, window.innerWidth, top], left: [0, top, left, rect.height + pad * 2], right: [window.innerWidth - right, top, right, rect.height + pad * 2], bottom: [0, window.innerHeight - bottom, window.innerWidth, bottom] };
    nodes.forEach((node) => {
      const box = map[node.dataset.side];
      node.style.left = `${box[0]}px`;
      node.style.top = `${box[1]}px`;
      node.style.width = `${Math.max(0, box[2])}px`;
      node.style.height = `${Math.max(0, box[3])}px`;
    });
  }

  function setRing(rect) {
    const ring = root.querySelector(".cz-tour-ring");
    ring.hidden = false;
    ring.style.left = `${rect.left - 4}px`;
    ring.style.top = `${rect.top - 4}px`;
    ring.style.width = `${rect.width + 8}px`;
    ring.style.height = `${rect.height + 8}px`;
  }

  function placeBubble(rect) {
    const bubble = ui.bubble;
    const gap = 16;
    const height = bubble.offsetHeight || 210;
    const width = bubble.offsetWidth || 326;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.min(Math.max(12, left), window.innerWidth - width - 12);
    let top = rect.bottom + gap;
    if (top + height > window.innerHeight - 12) {
      top = Math.max(12, rect.top - gap - height);
    }
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
  }

  function shake() {
    ui.bubble.classList.remove("is-shaking");
    void ui.bubble.offsetWidth;
    ui.bubble.classList.add("is-shaking");
    window.setTimeout(() => ui.bubble.classList.remove("is-shaking"), 360);
  }

  function onDocumentClick(event) {
    if (!current || current.mode !== "click") return;
    const target = targetOf(current);
    if (!target) return;
    if (!target.contains(event.target)) return;
    window.setTimeout(() => advance(), 140);
  }

  function track() {
    if (!current || !root || root.hidden) return;
    const target = targetOf(current);
    if (!target) return;
    const openDialog = document.querySelector("dialog[open]");
    if (openDialog) {
      dialogSeen = true;
      root.classList.add("is-suppressed");
      return;
    }
    if (root.classList.contains("is-suppressed")) {
      root.classList.remove("is-suppressed");
    }
    const rect = target.getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    setBlockers(rect);
    setRing(rect);
    placeBubble(rect);
  }

  function advance() {
    if (!current) return;
    stepIndex += 1;
    showStep();
  }

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const style = window.getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  }

  function showStep(attempt) {
    const tries = attempt || 0;
    while (stepIndex < planned.length) {
      current = planned[stepIndex];
      const target = targetOf(current);
      if (isVisible(target)) break;
      // 目标还没渲染出来（比如刚导入完词、卡片区刚挂载），先等一小会儿再看
      if (tries < 6) {
        window.setTimeout(() => showStep(tries + 1), 160);
        return;
      }
      stepIndex += 1;
    }
    if (stepIndex >= planned.length) {
      finish("done");
      return;
    }
    const target = targetOf(current);
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    dialogSeen = false;
    root.classList.remove("is-suppressed");
    ui.count.textContent = `${stepIndex + 1}/${planned.length}`;
    ui.title.textContent = current.title;
    ui.body.textContent = current.body;
    ui.extra.hidden = !current.extraHtml;
    ui.extra.innerHTML = current.extraHtml || "";
    ui.primary.hidden = current.mode !== "wait";
    ui.primary.textContent = current.primary || "继续";
    ui.skip.hidden = !current.allowSkip;
    ui.hint.textContent = current.mode === "click" ? "点高亮处继续" : "完成后自动继续";
    window.setTimeout(track, 260);
  }

  function bind() {
    root.querySelector(".cz-tour-exit").addEventListener("click", () => finish("quit"));
    ui.skip.addEventListener("click", () => {
      if (!current || !current.allowSkip) return;
      advance();
    });
    ui.primary.addEventListener("click", () => {
      const target = targetOf(current);
      if (target) target.click();
    });
    blockers().forEach((node) => {
      node.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        shake();
      });
    });
    document.addEventListener("click", onDocumentClick, true);
  }

  function start() {
    planned = STEPS.filter((step) => {
      try {
        return step.available();
      } catch {
        return false;
      }
    });
    if (!planned.length) {
      finish("done");
      return;
    }
    injectStyle();
    root = build();
    ui.bubble = root.querySelector(".cz-tour-bubble");
    ui.count = root.querySelector(".cz-tour-count");
    ui.title = root.querySelector(".cz-tour-title");
    ui.body = root.querySelector(".cz-tour-body");
    ui.extra = root.querySelector(".cz-tour-extra");
    ui.primary = root.querySelector(".cz-tour-primary");
    ui.skip = root.querySelector(".cz-tour-skip");
    ui.hint = root.querySelector(".cz-tour-hint");
    bind();
    stepIndex = 0;
    showStep();
    timer = window.setInterval(() => {
      track();
      if (current && current.mode === "wait" && !root.hidden) {
        let done = false;
        try {
          done = current.wait();
        } catch {
          done = false;
        }
        if (done) advance();
      }
    }, 220);
    window.addEventListener("resize", track);
    window.addEventListener("scroll", track, true);
  }

  // 等主界面渲染完成（首页初始 renderAll 是同步的，这里只兜住慢设备）
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
})();
