// 遮词阅读器 · 新手引导步骤
//
// 只描述「做什么、怎么算完成」，交互由 vendor/onboard.js 负责。
// 触发条件：没读过任何文档（没有 last-document 记录）且没写过完成标记。
// 完成判定全部读现有 DOM，不碰 reader/app.js 的状态。
(() => {
  "use strict";

  const LAST_DOC_KEY = "cizhe.reader.last-document.v1";

  const SAMPLE_TITLE = "示例 · A Slow Morning";
  const SAMPLE_TEXT = [
    "Steam rose from the kettle while the city was still quiet. Mira liked this hour, before the streets filled with traffic and the bakery on the corner began to hum. She poured her coffee, opened the window, and listened to the first birds.",
    "On the table lay a letter she had been avoiding for three days. It was not bad news, exactly; it was simply unexpected. Her old teacher had written to ask whether she would come back and teach for one term.",
    "Mira read the letter again. She remembered the dusty chalk, the wooden desks, the students who pretended not to care. Then she picked up a pen and wrote one word at the top of the page: yes."
  ].join("\n\n");

  const $ = (selector) => document.querySelector(selector);
  const visible = (selector) => {
    const el = $(selector);
    return Boolean(el && !el.hidden);
  };

  // 示例文章走的是「粘贴导入」这条既有管线，不另建一条写库路径
  function openSample() {
    const paste = $("#pasteInput");
    const title = $("#documentTitleInput");
    const start = $("#openPasteButton");
    if (!paste || !start) return;
    paste.value = SAMPLE_TEXT;
    if (title) title.value = SAMPLE_TITLE;
    start.click();
  }

  ["#readerSampleButton", "#readerSampleInline"].forEach((selector) => {
    const button = $(selector);
    if (button) button.addEventListener("click", openSample);
  });

  window.CIZHE_ONBOARD = {
    flagKey: "cizhe.reader.onboard.v1",
    revisit: "教程页底部有「重看阅读器引导」",
    gate: () => Boolean(localStorage.getItem(LAST_DOC_KEY)),
    steps: [
      {
        id: "sample",
        target: "#readerSampleButton, #readerSampleInline",
        title: "先读一篇示例短文",
        body: "后面的步骤都在这篇文档里，所以这一步不能跳过。点一下，会打开一篇一百多词的小文章，专门用来试手感。",
        mode: "wait",
        allowSkip: false,
        primary: "读这篇示例",
        wait: () => visible("#documentView"),
        already: () => visible("#documentView"),
        doneTitle: "文档已经打开了",
        doneBody: "当前正在读一篇文档，这一步不用再做，点「下一步」往下看。",
        doneAction: "下一步"
      },
      {
        id: "lookup",
        target: "#documentBlocks .reader-word",
        title: "点一个词查释义",
        body: "读到生词直接点它，右侧（手机上是下方）会打开查词面板。后面几步都在这个面板里，所以这一步不能跳过。",
        mode: "wait",
        allowSkip: false,
        primary: "点这个词",
        wait: () => visible("#lookupContent")
      },
      {
        id: "api",
        target: "#configureApiButton",
        title: "配好 AI",
        body: "释义、例句、全文翻译都靠它。DeepSeek、ChatGPT、Claude、Gemini 都能接，密钥只存在这台设备上。",
        mode: "wait",
        allowSkip: false,
        primary: "去配置",
        extraHtml: '<a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener">还没有 key？DeepSeek 最省事 →</a>',
        wait: () => Boolean($("#apiStateCard.is-configured")),
        already: () => Boolean($("#apiStateCard.is-configured")),
        doneTitle: "AI 已经配好了",
        doneBody: "检测到接口已配置，这一步不用再做，点「下一步」往下看。",
        doneAction: "下一步"
      },
      {
        id: "generate",
        target: "#generateWordButton",
        title: "生成释义与例句",
        body: "点「生成释义与例句」，AI 会按这个词的上下文给出释义、英文例句和例句翻译。",
        mode: "wait",
        allowSkip: true,
        primary: "生成释义",
        wait: () => visible("#wordResult"),
        already: () => visible("#wordResult"),
        doneTitle: "释义已经在了",
        doneBody: "这个词已经有释义和例句，点「下一步」往下看。",
        doneAction: "下一步"
      },
      {
        id: "add",
        target: "#addWordButton",
        title: "加入遮词",
        body: "点「加入遮词」，这个词就进词库了。回到首页就能看到它，用遮挡模式自测。",
        mode: "wait",
        allowSkip: true,
        primary: "加入遮词",
        wait: () => /已在词库|已加入/.test($("#addWordButton")?.textContent || ""),
        already: () => /已在词库|已加入/.test($("#addWordButton")?.textContent || ""),
        doneTitle: "已经在词库里了",
        doneBody: "这个词已经在词库中，点「完成」收尾。",
        doneAction: "完成"
      }
    ]
  };
})();
