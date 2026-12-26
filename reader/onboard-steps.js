// 遮词阅读器 · 新手引导步骤
//
// 只描述「做什么、怎么算完成」，交互由 vendor/onboard.js 负责。
// 从使用教程的“重看阅读器引导”进入。
// 完成判定全部读现有 DOM，不碰 reader/app.js 的状态。
(() => {
  "use strict";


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
    flagKey:"cizhe.reader.onboard.v1",
    revisit:"可从使用教程再次打开阅读器引导",
    steps:[
      {
        id:"sample",target:"#readerSampleButton",title:"从一小段英文开始",
        body:"点击后会在这台设备的文档库里加入一篇示例。自己的文档也可以点词、划短语。",
        mode:"wait",primary:"读示例",allowSkip:true,
        wait:()=>visible("#documentView"),already:()=>visible("#documentView"),
        doneTitle:"已打开文档",doneBody:"可以直接在当前文章里练一次收词。",doneAction:"下一步"
      },
      {
        id:"lookup",target:"#documentBlocks .reader-word",title:"点选一个英文单词",
        body:"查词时会保留原句。本机词表有释义时会自动填入，你也可以自己改。",mode:"wait",allowSkip:true,
        primary:"点这个词",wait:()=>visible("#lookupContent")
      },
      {
        id:"capture",target:"#addWordButton",title:"收下刚刚读到的句子",
        body:"点击后会保存到你的词库。没有释义也可以先收下。如果只想试读，跳过这一步即可。",
        mode:"wait",allowSkip:true,primary:"保存这句",
        wait:()=>$("#addWordButton")?.textContent==="已收下",
        already:()=>!$("#practiceThis")?.hidden,doneTitle:"词库里已经有这句了",
        doneBody:"以后还可以继续收集同一个词在其他句子里的意思。",doneAction:"完成"
      }
    ]
  };
})();
