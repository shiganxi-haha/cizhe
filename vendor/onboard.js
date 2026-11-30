// 遮词 · 新手引导（聚光灯逐步版）
//
// 一个引擎，两套步骤：页面在加载本文件之前设置 window.CIZHE_ONBOARD 即可接管
// （见 reader/onboard-steps.js）。没设就用下面的首页步骤。
//   可选字段：flagKey 完成标记键、gate() 已用过就跳过引导、steps 步骤数组、
//            revisit 完成卡里的「重看」指引文案。
// 触发：未写过完成标记，且 gate() 返回 false。
// 强制：?onboard=1 重看，?onboard=0 关闭；预览参数（preview/seed/demo）下一律不启动。
// 规则：除标记 allowSkip: false 的步骤外都能跳过；这类步骤必须真的完成才继续。
// 防误触：跳过要二次确认（「继续看」占住原位）、确认后 450ms 内不可点、连点只推进一步、
//        退出引导要连点两下且在 3 秒内有效。完成状态靠现有 DOM 判定，不侵入主逻辑。
(() => {
  "use strict";

  const CONF = (typeof window !== "undefined" && window.CIZHE_ONBOARD) || {};
  const FLAG_KEY = CONF.flagKey || "cizhe.onboard.v1";
  const REVISIT = CONF.revisit || "教程页底部有「重看新手引导」";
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

  // 老用户不打扰：首页看词库是否为空，阅读器看有没有读过文档（由 CONF.gate 给）
  function startBlocked() {
    let hit = wordCount() > 0;
    if (typeof CONF.gate === "function") {
      try {
        hit = Boolean(CONF.gate());
      } catch {
        hit = false;
      }
    }
    return hit;
  }

  if (!forced) {
    if (localStorage.getItem(FLAG_KEY)) return;
    if (startBlocked()) {
      localStorage.setItem(FLAG_KEY, "done");
      return;
    }
  }

  // 四步固定，不再按「是否已做过」把步骤裁掉——裁掉的后果是重看时只剩一步，
  // 点一下就走到结尾，看起来像「被跳过整个教程」。做过的步骤改成「已完成 + 下一步」。
  function homeSteps() {
    return [
    {
      id: "demo",
      target: "#loadDemoButton",
      title: "先放 4 张示例卡",
      body: "不用准备素材，点一下这 4 个词就进词库了，正好用来看效果。以后加自己的词走「导入单词」。",
      mode: "click",
      allowSkip: true,
      already: () => wordCount() > 0,
      doneTitle: "示例词已经在了",
      doneBody: "词库里已经有词，这一步不用再做，点「下一步」往下看。",
      doneAction: "下一步"
    },
    {
      id: "mask",
      target: "#maskModeControl",
      title: "换个遮挡方式",
      body: "自测就靠这里：只遮中文、只遮英文，或者全遮。点任意一个就继续。",
      mode: "click",
      allowSkip: true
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
      already: () => Boolean(document.querySelector("#apiStatusDot.is-configured")),
      doneTitle: "AI 已经配好了",
      doneBody: "检测到接口已配置，这一步不用再做，点「下一步」往下看。",
      doneAction: "下一步"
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
      already: () => signedIn(),
      doneTitle: "已经登录了",
      doneBody: "当前是登录状态，同步开着，点「完成」收尾。",
      doneAction: "完成"
    }
    ];
  }

  const STEPS = Array.isArray(CONF.steps) && CONF.steps.length ? CONF.steps : homeSteps();

  const CSS = `
  .cz-tour { position: fixed; inset: 0; z-index: 999990; pointer-events: none; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
  .cz-tour[hidden] { display: none; }
  .cz-tour-blocker { position: fixed; background: rgba(30, 28, 24, 0.62); pointer-events: auto; }
  .cz-tour.is-suppressed .cz-tour-blocker,
  .cz-tour.is-suppressed .cz-tour-ring,
  .cz-tour.is-suppressed .cz-tour-bubble { display: none; }
  .cz-tour-ring { position: fixed; border: 2px solid #2e5f4d; border-radius: 14px; box-shadow: 0 0 0 5px rgba(46, 95, 77, 0.22); pointer-events: none; transition: all 0.16s ease; }
  .cz-tour-bubble { position: fixed; box-sizing: border-box; width: min(326px, calc(100vw - 28px)); padding: 18px 18px 16px; border-radius: 16px; background: #fffdf8; color: #25231f; box-shadow: 0 22px 60px rgba(30, 26, 20, 0.28); pointer-events: auto; }
  .cz-tour-bubble.is-shaking { animation: cz-shake 0.32s ease; }
  @keyframes cz-shake { 25% { transform: translateX(-5px); } 50% { transform: translateX(5px); } 75% { transform: translateX(-3px); } }
  .cz-tour-kicker { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; color: #a49d91; font-size: 11px; letter-spacing: 0.16em; }
  .cz-tour-kicker b { color: #2e5f4d; font-weight: 600; letter-spacing: 0.04em; }
  /* 退出收进气泡头部：右下角是拇指热区，放在那儿才容易被顺手按掉 */
  .cz-tour-quit { margin: -6px -4px -6px 0; padding: 5px 7px; border: 0; border-radius: 6px; background: transparent; color: #b3ac9f; font-size: 11px; letter-spacing: 0.04em; cursor: pointer; }
  .cz-tour-quit:hover { background: rgba(55, 50, 42, 0.06); color: #746f65; }
  .cz-tour-quit.is-armed { background: rgba(150, 74, 60, 0.1); color: #964a3c; font-weight: 600; }
  .cz-tour h3 { margin: 0 0 6px; font-family: "Iowan Old Style", Baskerville, Georgia, serif; font-size: 19px; font-weight: 600; line-height: 1.35; }
  .cz-tour p { margin: 0; color: #746f65; font-size: 13.5px; line-height: 1.7; }
  .cz-tour-extra { margin-top: 8px; font-size: 12.5px; }
  .cz-tour-extra a { color: #2e5f4d; text-decoration: none; }
  .cz-tour-extra a:hover { text-decoration: underline; }
  .cz-tour-actions { display: flex; align-items: center; gap: 10px; margin-top: 14px; }
  .cz-tour-primary { flex: 1; padding: 11px 16px; border: 0; border-radius: 10px; background: #2e5f4d; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; }
  .cz-tour-primary:hover { background: #224738; }
  .cz-tour-hint { margin-top: 10px; color: #a49d91; font-size: 12px; text-align: center; }
  /* 跳过是退路，不该和主操作并排抢手：单独一行、小字、虚线下划线 */
  .cz-tour-skiprow { margin-top: 12px; padding-top: 10px; border-top: 1px solid rgba(55, 50, 42, 0.08); display: flex; justify-content: center; }
  .cz-tour-skip { padding: 5px 10px; border: 0; background: transparent; color: #a49d91; font-size: 12px; text-decoration: underline dotted; text-underline-offset: 3px; cursor: pointer; }
  .cz-tour-skip:hover { color: #746f65; }
  /* 二次确认：「继续看」占原来的位置，手快连点只会点回引导本身 */
  /* 二次确认：纵向排列，「继续看」占满原来整整一行，手指连点只会点回引导本身 */
  .cz-tour-confirm { display: flex; flex-direction: column; gap: 8px; width: 100%; }
  /* 显式 display 会盖掉 UA 的 [hidden]，这两处必须自己兜住 */
  .cz-tour-skiprow[hidden], .cz-tour-confirm[hidden] { display: none; }
  .cz-tour-keep { width: 100%; padding: 9px 10px; border: 1px solid rgba(46, 95, 77, 0.28); border-radius: 8px; background: #f3f7f3; color: #2e5f4d; font-size: 13px; font-weight: 600; cursor: pointer; }
  .cz-tour-keep:hover { background: #e6eee8; }
  .cz-tour-goskip { width: 100%; padding: 6px 10px; border: 0; border-radius: 8px; background: transparent; color: #a49d91; font-size: 12px; text-decoration: underline dotted; text-underline-offset: 3px; cursor: pointer; }
  .cz-tour-goskip:disabled { opacity: 0.4; cursor: not-allowed; }
  /* 跳过后回显：让「只跳了一步」这件事可见 */
  .cz-tour-note { margin: 10px 0 0; padding: 6px 9px; border-radius: 7px; background: rgba(55, 50, 42, 0.05); color: #8d8779; font-size: 12px; line-height: 1.5; }
  .cz-tour-note[hidden] { display: none; }
  @media (max-width: 420px) { .cz-tour-bubble { padding: 15px 15px 14px; } .cz-tour h3 { font-size: 17px; } }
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
      '  <div class="cz-tour-kicker"><span>新手引导 · <b class="cz-tour-count"></b></span><button class="cz-tour-quit" type="button">退出引导</button></div>',
      '  <h3 class="cz-tour-title"></h3>',
      '  <p class="cz-tour-body"></p>',
      '  <div class="cz-tour-extra" hidden></div>',
      '  <div class="cz-tour-actions">',
      '    <button class="cz-tour-primary" type="button" hidden></button>',
      '  </div>',
      '  <p class="cz-tour-note" hidden></p>',
      '  <p class="cz-tour-hint"></p>',
      '  <div class="cz-tour-skiprow">',
      '    <button class="cz-tour-skip" type="button">跳过这一步</button>',
      '    <div class="cz-tour-confirm" hidden>',
      '      <button class="cz-tour-keep" type="button">继续看</button>',
      '      <button class="cz-tour-goskip" type="button" disabled>确定跳过这一步</button>',
      '    </div>',
      '  </div>',
      '</div>'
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
  let skipConfirming = false;
  let skipEnableTimer = null;
  let skipResetTimer = null;
  let exitArmed = false;
  let exitTimer = null;

  let skippedNames = [];
  let pendingNote = "";
  let currentMode = "";
  let stepToken = 0;
  let missingSteps = [];
  let centered = false;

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
    if (skipEnableTimer) window.clearTimeout(skipEnableTimer);
    if (skipResetTimer) window.clearTimeout(skipResetTimer);
    if (exitTimer) window.clearTimeout(exitTimer);
    skipEnableTimer = null;
    skipResetTimer = null;
    exitTimer = null;
    document.removeEventListener("click", onDocumentClick, true);
    if (!root) return;
    if (reason === "done") {
      ui.bubble.style.maxHeight = "";
      ui.bubble.style.overflowY = "";
      const bits = [];
      if (skippedNames.length) bits.push(`跳过了「${skippedNames.join("」「")}」这一步`);
      if (missingSteps.length) bits.push(`「${missingSteps.join("」「")}」的入口没找到`);
      const tail = bits.length
        ? `<p>${bits.join("，")}。想补上，${REVISIT}。</p>`
        : `<p>想再看一遍，${REVISIT}。</p>`;
      ui.bubble.innerHTML = '<div class="cz-tour-kicker"><span>新手引导</span><b>完成</b></div>'
        + '<h3>可以开始用了</h3>'
        + tail
        + '<div class="cz-tour-actions"><button class="cz-tour-primary" type="button" data-cz-close="1">知道啦</button></div>';
      const closeBtn = ui.bubble.querySelector("[data-cz-close]");
      if (closeBtn) {
        closeBtn.addEventListener("click", () => {
          if (!root) return;
          root.remove();
          root = null;
        });
      }
      window.setTimeout(() => {
        if (!root) return;
        root.hidden = true;
        root.remove();
        root = null;
      }, 4200);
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

  // 没有目标的「已完成」步骤：整屏压暗、不放洞、气泡居中
  function setFullCover() {
    blockers().forEach((node) => {
      const full = node.dataset.side === "top";
      node.style.left = "0px";
      node.style.top = "0px";
      node.style.width = full ? `${window.innerWidth}px` : "0px";
      node.style.height = full ? `${window.innerHeight}px` : "0px";
    });
  }

  function centerBubble() {
    const bubble = ui.bubble;
    const margin = 12;
    bubble.style.maxHeight = `${Math.max(160, window.innerHeight - margin * 2)}px`;
    bubble.style.overflowY = "auto";
    const height = bubble.offsetHeight || 210;
    const width = bubble.offsetWidth || 326;
    bubble.style.left = `${Math.max(margin, (window.innerWidth - width) / 2)}px`;
    bubble.style.top = `${Math.max(margin, (window.innerHeight - height) / 2)}px`;
  }

  function setRing(rect) {    const ring = root.querySelector(".cz-tour-ring");
    ring.hidden = false;
    ring.style.left = `${rect.left - 4}px`;
    ring.style.top = `${rect.top - 4}px`;
    ring.style.width = `${rect.width + 8}px`;
    ring.style.height = `${rect.height + 8}px`;
  }

  function placeBubble(rect) {
    const bubble = ui.bubble;
    const gap = 14;
    const margin = 12;
    // 每次都重新量：跳过行、确认条都会改高度，用了旧值气泡就会顶出视口
    bubble.style.maxHeight = "";
    let height = bubble.offsetHeight || 210;
    const width = bubble.offsetWidth || 326;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.min(Math.max(margin, left), window.innerWidth - width - margin);

    const below = window.innerHeight - rect.bottom - gap - margin;
    const above = rect.top - gap - margin;
    let top;
    if (height <= below) {
      top = rect.bottom + gap;
    } else if (height <= above) {
      top = rect.top - gap - height;
    } else {
      // 上下都塞不下（矮屏 + 目标在中间）：贴空间大的一侧，超出部分在气泡内滚动
      const preferBelow = below >= above;
      const room = Math.max(120, preferBelow ? below : above);
      bubble.style.maxHeight = `${room}px`;
      bubble.style.overflowY = "auto";
      height = bubble.offsetHeight || height;
      top = preferBelow ? rect.bottom + gap : Math.max(margin, rect.top - gap - height);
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
    if (!current || currentMode !== "click") return;
    const target = targetOf(current);
    if (!target) return;
    if (!target.contains(event.target)) return;
    const at = stepIndex;
    window.setTimeout(() => advance(at), 140);
  }

  function track() {
    if (!current || !root || root.hidden) return;
    const openDialog = document.querySelector("dialog[open]");
    if (openDialog) {
      dialogSeen = true;
      root.classList.add("is-suppressed");
      return;
    }
    if (root.classList.contains("is-suppressed")) {
      root.classList.remove("is-suppressed");
    }
    if (centered) {
      setFullCover();
      root.querySelector(".cz-tour-ring").hidden = true;
      centerBubble();
      return;
    }
    const target = targetOf(current);
    if (!target) return;
    const rect = target.getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    setBlockers(rect);
    setRing(rect);
    placeBubble(rect);
  }

  // from 是发起推进那一刻的步骤序号。手指没停稳会连点两下，若不校验，
  // 第二下会把引导再推一步，四步能被两下点击吃掉——这正是「一路跳过」的来源。
  function advance(from) {
    if (!current) return;
    if (typeof from === "number" && from !== stepIndex) return;
    stepIndex += 1;
    showStep();
  }

  function resetSkipState() {
    if (skipEnableTimer) window.clearTimeout(skipEnableTimer);
    if (skipResetTimer) window.clearTimeout(skipResetTimer);
    skipEnableTimer = null;
    skipResetTimer = null;
    skipConfirming = false;
    ui.confirm.hidden = true;
    ui.goskip.disabled = true;
    const allow = Boolean(current) && currentMode !== "manual" && current.allowSkip;
    ui.skip.hidden = !allow;
    ui.skiprow.hidden = !allow;
  }

  // 跳过要点两次：第一下只把按钮换成「继续看 / 确定跳过」，
  // 且「继续看」占住原来的位置，手快连点只会点回引导本身。
  function enterSkipConfirm() {
    if (!current || currentMode === "manual" || !current.allowSkip || skipConfirming) return;
    skipConfirming = true;
    const at = stepIndex;
    ui.skip.hidden = true;
    ui.confirm.hidden = false;
    ui.goskip.disabled = true;
    // 短锁：确认态刚出现时的双击第二下打不开门
    skipEnableTimer = window.setTimeout(() => {
      if (stepIndex === at) ui.goskip.disabled = false;
    }, 450);
    // 5 秒不理会就退回原样，避免确认态一直挂着被顺手点掉
    skipResetTimer = window.setTimeout(() => {
      if (stepIndex === at) resetSkipState();
    }, 5000);
  }

  function disarmExit() {
    if (exitTimer) window.clearTimeout(exitTimer);
    exitTimer = null;
    exitArmed = false;
    const btn = root && root.querySelector(".cz-tour-quit");
    if (!btn) return;
    btn.classList.remove("is-armed");
    btn.textContent = "退出引导";
  }

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const style = window.getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  }

  function safeCall(fn, fallback) {
    try {
      return fn ? fn() : fallback;
    } catch {
      return fallback;
    }
  }

  // 目标暂时不可见时最多等 12 × 160ms ≈ 2 秒（导入词后卡片区要重排）
  const WAIT_TRIES = 12;

  function showStep(attempt, token) {
    const tries = attempt || 0;
    const mine = token === undefined ? ++stepToken : token;
    // 过期的重试链直接退出：以前两条链并发时，会各自 stepIndex++ 把剩下的步骤一口吃光
    if (mine !== stepToken) return;
    while (stepIndex < planned.length) {
      current = planned[stepIndex];
      // 已完成的步骤照常展示（「已完成 + 下一步」），不依赖目标元素是否存在——
      // 比如词库里已有词时，「先放示例卡」那个按钮本来就没了。
      if (safeCall(current.already, false)) break;
      const target = targetOf(current);
      if (isVisible(target)) break;
      if (tries < WAIT_TRIES) {
        // 目标还没出现时给一句反馈，否则气泡会「僵」在原地，看着像没反应
        if (tries >= 3 && ui.hint) ui.hint.textContent = "正在找这一步的入口…";
        window.setTimeout(() => {
          if (mine !== stepToken) return;
          showStep(tries + 1, mine);
        }, 160);
        return;
      }
      // 等不到入口：记下来在完成卡里明说，不让用户以为整段引导自己结束了
      missingSteps.push(current.title);
      stepIndex += 1;
    }
    if (stepIndex >= planned.length) {
      finish("done");
      return;
    }
    const target = targetOf(current);
    const hasTarget = isVisible(target);
    if (hasTarget) target.scrollIntoView({ block: "center", behavior: "smooth" });
    dialogSeen = false;
    root.classList.remove("is-suppressed");
    ui.count.textContent = `${stepIndex + 1}/${planned.length}`;

    const done = safeCall(current.already, false);
    currentMode = done ? "manual" : (current.mode || "click");
    // 没有目标的「已完成」步骤：遮罩铺满、气泡居中，像一张小结卡
    centered = done && !hasTarget;

    // 刚刚跳过的步骤在这里回显一次：跳过只作用在当前这一步，不是整段
    if (pendingNote) {
      ui.note.hidden = false;
      ui.note.textContent = pendingNote;
      pendingNote = "";
    } else {
      ui.note.hidden = true;
      ui.note.textContent = "";
    }
    if (done) {
      ui.title.textContent = current.doneTitle || current.title;
      ui.body.textContent = current.doneBody || current.body;
      ui.extra.hidden = true;
      ui.extra.innerHTML = "";
      ui.primary.hidden = false;
      ui.primary.textContent = current.doneAction || "下一步";
      ui.hint.textContent = "这一步已经完成了，点按钮往下看";
    } else {
      ui.title.textContent = current.title;
      ui.body.textContent = current.body;
      ui.extra.hidden = !current.extraHtml;
      ui.extra.innerHTML = current.extraHtml || "";
      ui.primary.hidden = current.mode !== "wait";
      ui.primary.textContent = current.primary || "继续";
      ui.hint.textContent = current.mode === "click" ? "点高亮处继续" : "完成后自动继续";
    }
    resetSkipState();
    window.setTimeout(track, 260);
  }

  function bind() {
    const exitBtn = root.querySelector(".cz-tour-quit");
    exitBtn.addEventListener("click", () => {
      // 退出＝放弃整段引导，第一下只「上膛」，3 秒内不补第二下就复位
      if (!exitArmed) {
        exitArmed = true;
        exitBtn.classList.add("is-armed");
        exitBtn.textContent = "再点一次退出";
        exitTimer = window.setTimeout(disarmExit, 3000);
        return;
      }
      finish("quit");
    });
    ui.skip.addEventListener("click", enterSkipConfirm);
    ui.keep.addEventListener("click", resetSkipState);
    ui.goskip.addEventListener("click", () => {
      if (ui.goskip.disabled) return;
      const at = stepIndex;
      if (current) {
        skippedNames.push(current.title);
        pendingNote = `已跳过「${current.title}」，只跳过这一步，后面的照旧。`;
      }
      resetSkipState();
      advance(at);
    });
    ui.primary.addEventListener("click", () => {
      // 已完成的步骤没有可点的目标，主按钮本身就是「下一步」
      if (currentMode === "manual") {
        advance(stepIndex);
        return;
      }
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
    planned = STEPS.slice();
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
    ui.skiprow = root.querySelector(".cz-tour-skiprow");
    ui.keep = root.querySelector(".cz-tour-keep");
    ui.confirm = root.querySelector(".cz-tour-confirm");
    ui.goskip = root.querySelector(".cz-tour-goskip");
    ui.note = root.querySelector(".cz-tour-note");
    ui.hint = root.querySelector(".cz-tour-hint");
    bind();
    stepIndex = 0;
    showStep();
    timer = window.setInterval(() => {
      track();
      if (current && currentMode === "wait" && !root.hidden) {
        let done = false;
        try {
          done = current.wait();
        } catch {
          done = false;
        }
        if (done) advance(stepIndex);
      }
    }, 220);
    window.addEventListener("resize", track);
    window.addEventListener("scroll", track, true);
  }

  // 等主界面渲染完成（首页初始 renderAll 是同步的，这里只兜住慢设备）
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
})();
