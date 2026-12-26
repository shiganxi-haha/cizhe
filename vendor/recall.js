/* 原句练习。与词卡、阅读器使用同一个事件与数据接口，示例只保存在当前页面。 */
(() => {
  "use strict";
  const L=window.CizheLearning, esc=L.safe;
  const icon=name=>`<svg class="ci-ico" aria-hidden="true" viewBox="0 0 24 24"><use href="#ci-${name}"/></svg>`;
  const btn=(id,css,label,extra="")=>`<button type="button" data-recall="${id}" class="${css}" ${extra}>${label}</button>`;
  const picture=c=>{
    const art=c.sample==="coffee"?"morning":c.sample==="harbor"?"harbor":c.videoId?"film":"notes";
    return `<svg aria-hidden="true" class="ci-scene" viewBox="0 0 380 236"><use href="#ci-${art}"/></svg>`;
  };
  const time=t=>[t>=3600 ? Math.floor(t/3600):null,Math.floor(t/60)%60,t%60].filter(n=>n!==null).map(n=>String(n).padStart(2,"0")).join(":");
  const demo=[
    ["linger","ˈlɪŋɡər","动词",
      ["We liked to linger on the pier after the last ferry had gone.","逗留，迟迟不走","末班渡船走后，我们爱在码头多待一会儿。"],
      ["The smell of coffee can linger long after the cup is empty.","久久不散","咖啡喝完很久了，香气还久久不散。"]],
    ["drift","drɪft","动词",
      ["Paper boats began to drift out to sea.","漂流，缓缓漂移","纸船开始慢慢漂向大海。"],
      ["My thoughts drift back to the coast.","思绪飘向","我的思绪又飘回了海边。"]],
    ["faint","feɪnt","形容词",
      ["Across the water, a faint light flickered in a window.","微弱的，昏暗的","水对岸，一扇窗里闪着微弱的灯光。"],
      ["I hear the faint hum of a passing train.","隐约的，轻微的","我隐约听见列车驶过的低鸣。"]]
  ].map(([term,phonetic,part,harbor,coffee],i)=>({
    id:"sample-"+i,term,phonetic,part,meaning:harbor[1],status:"active",
    contexts:[harbor,coffee].map(([text,meaning,zh],j)=>({text,meaning,zh,source:j?"Coffee at Dawn":"The Last Ferry",sample:j?"coffee":"harbor"}))
  }));
  const paperExamples=[
    ["associated with","Higher exposure was associated with a greater risk of recurrence.","与……相关","pair"],
    ["RCT","The trial was designed as a multicentre RCT.","随机对照试验","short"],
    ["primary outcome","The primary outcome was assessed at twelve weeks.","主要结局指标","phrase"]
  ].map(([term,context,meaning,medical],i)=>({term,context,meaning,medical,status:"active",source:"论文表达示例",id:"example-"+i}));
  const kindLabels={short:"缩写",pair:"固定搭配",phrase:"术语短语",term:"术语"};
  const list=w=>w.part && w.id.startsWith("sample-") ? w.contexts : L.contexts(w);
  const sampleBook=c=>c.sample==="harbor"?"末班渡船":"清晨的咖啡";
  function describe(c) {
    if(c.videoId) return "YouTube · "+time(c.at);
    return c.title || c.source || "个人词卡";
  }
  function make({lib,host,onExit,onLocate,onEdit,onNext,onLibrary}) {
    host.innerHTML=`<div id="cizhe-recall"><div id="ci-content"></div><div class="ci-live" id="ci-announce" aria-live="polite" aria-atomic="true"></div></div>`;
    const main=host.querySelector("#ci-content"),live=host.querySelector("#ci-announce");
    let round=[],past=[],cursor=0,isDemo=false,busy=false,opened=false,hints=0,used=0;
    let paired=false,reading=null,paper=false,whole=false,side=0,welcome=false,notice="",groupName="",forcedToken=null;
    const current=()=>round[Math.min(cursor,round.length-1)];
    const active=()=>round.length>0 && !host.hidden;
    const done=()=>cursor>=round.length;
    const waiting=()=>past.filter(x=>x.outcome!=="recall");
    function reset(){
      opened=false;hints=0;used=0;paired=false;reading=null;whole=false;forcedToken=null;
      side=current()?.index || 0;
    }
    function open(items=[],options={}) {
      if(busy) return;
      isDemo=Boolean(options.demo);
      paper=Boolean(options.medical);
      welcome=Boolean(options.welcome);
      groupName=options.label || "";
      if(isDemo) items=paper?paperExamples:demo;
      round=items.slice(0,30).map(item=>{
        const word=lib.clone(item.word || item);
        const count=Math.max(1,list(word).length);
        return {word,index:(item.index ?? (word.review?word.review.index+1:0))%count};
      });
      if(!round.length) return;
      host.hidden=false;cursor=0;past=[];notice="";
      reset();
      if(options.pair && list(current().word).length>=2){paired=true;used=2;}
      paint(options.focus===false?"":"header");
    }
    function exit(){
      if(busy) return;
      host.hidden=true;round=[];past=[];
      main.replaceChildren();
      onExit?.();
    }
    function heading(){
      const dots=round.length<=6 ? round.map((_,i)=>`<i class="${i<cursor?"is-done":i===cursor?"is-current":""}"></i>`).join("") : "";
      return `<div class="ci-line"><h2 tabindex="-1" class="ci-kicker" data-title>${done()?"本轮完成":paper?"论文练习":esc(groupName)||"原句练习"}${isDemo?' <span class="ci-tag">示例</span>':""}</h2>
        <div class="ci-status"><span class="ci-dashes" aria-hidden="true">${dots}</span>${Math.min(round.length,cursor+1)} / ${round.length}</div></div>`;
    }
    function sourceButton(c,i,cls="ci-outline"){
      const url=L.media(c);
      if(url) return `<a class="${cls}" href="${esc(url)}" rel="noopener noreferrer" target="_blank" title="从原句前 3 秒开始，在新标签页打开">回看 ${time(c.at)} ${icon("arr")}</a>`;
      if(c.sample && isDemo || c.docId && onLocate) return btn("source",cls,"回到原文"+icon("arr"),`data-index="${i}"`);
      if(!isDemo && onEdit) return btn("edit",cls,(c.text?"编辑词卡":"补充原句")+icon("arr"));
      return "";
    }
    function aside(w,c,all) {
      const n=all.length;
      const pos=c.page ? "第 "+c.page+" 页" : c.section || (c.sample?sampleBook(c):"");
      const description=c.sample ? "示例短文" : isDemo?"示例原句":c.videoId?"从原句前 3 秒开始":c.text ? n>1?"第 "+(side+1)+" / "+n+" 个语境":"已保存的原句":"普通词卡";
      const title=describe(c);
      const safeLabel=value=>opened || done() ? esc(value):L.decorate(value,L.matches(value,w.term,c.surface),()=>"···");
      const protectedTitle=safeLabel(title);
      return `<aside class="ci-reference" aria-label="原句出处">
        <div class="ci-art">${picture(c)}</div>
        <div class="ci-meta"><span class="ci-knot">${icon("tick")}${c.videoId?"视频字幕":c.text?"原句出处":"词卡来源"}${paper?" · "+kindLabels[L.medicalType(w)]:""}</span>
        <h2>${protectedTitle}</h2><span class="ci-small">${pos?safeLabel(pos)+" · ":""}${description}</span></div>
        <div class="ci-ref-controls">${sourceButton(c,side)}
          ${n>1 && !done()?btn("another","ci-link",(opened?"换一句再试":"换个语境")+icon("loop")):""}
          ${n>1 && (opened || done())? btn("compare","ci-link","两句对照"+icon("next")):""}
          ${!n && !isDemo && !onEdit ? '<span class="ci-small">可回到生词卡补上原句。</span>':""}
        </div></aside>`;
    }
    function footer(){
      const help=isDemo?"示例练习不写入词库":paper?"按选中的术语或搭配练习":"练完可以只重练没把握的词";
      const info=notice || (past.length?`已想起 ${past.length-waiting().length} 个 · 待再练 ${waiting().length} 个`:help);
      return `<footer class="ci-tail"><p class="ci-remarks">${icon("leaves")}${esc(info)}</p>
        <div class="ci-tail-tools">${past.length?btn("undo","ci-link",icon("undo")+"撤销"):""}
        ${!done()?btn("skip","ci-link","跳过"):""}
        ${!welcome?btn("exit","ci-link",onLocate && !onEdit?"继续阅读":"退出练习"):""}</div></footer>`;
    }
    function body(w,c) {
      const term=w.term, sentence=c.text || "";
      const full=L.matches(sentence,term,c.surface);
      let hits=L.target(sentence,w,c,paper && !whole);
      const partial=paper && L.medicalType(w)==="pair" && !whole && hits[0]?.value!==full[0]?.value;
      const plain=!hits.length;
      const phrase=plain && paper ? term : sentence;
      if(plain && paper) hits=L.target(term,w,{},!whole);
      if(forcedToken!==null && phrase) {
        const tokens=[...phrase.matchAll(/\S+/gu)];
        const token=tokens[forcedToken];
        if(token) hits=[{start:token.index,end:token.index+token[0].length,value:token[0]}];
      }
      const selected=hits.find(hit=>hit.start===c.start && hit.end===c.end);
      const answer=selected?.value || hits[0]?.value || term;
      const meaning=c.meaning || w.meaning || "";
      const letters=[...answer].filter(letter=>/\p{L}/u.test(letter)).length;
      const clue=answer.slice(0,1);
      const paintBlank=hit=>{
        if(opened) return "<mark>"+esc(hit.value)+"</mark>";
        const filled=hints?esc(hit.value[0])+" ·".repeat(Math.min(8,Math.max(1,hit.value.length-1))):"?";
        return btn("reveal","ci-hole",`<span aria-hidden="true">${filled}</span>`,'aria-label="揭开答案"');
      };
      let quote,hint;
      if(plain && !paper) {
        quote=opened ? "<mark>"+esc(term)+"</mark>" : meaning?esc(meaning):esc(term);
        hint=meaning?"没有可定位的原句，试着回忆英文。":"尚未补充释义，可先编辑这张卡。";
      } else {
        quote=L.decorate(phrase,hits,paintBlank);
        hint=forcedToken!==null?"回忆你选中的部分":partial?"补全搭配中的介词":paper?"回忆这处"+kindLabels[L.medicalType(w)]:"回忆一下原句中的"+(w.part || (term.includes(" ")?"短语":"词"));
      }
      if(hints===1) hint=`首字母 ${clue} · 共 ${letters} 个字母`;
      if(hints===2) hint=(!plain || paper) && meaning ? meaning : `开头是 ${answer.slice(0,Math.min(2,Math.max(1,answer.length-1)))}… · 结尾是 ${answer.slice(-1)}`;
      const ipa=w.phonetic?`<span class="ci-phonetic" lang="en">/${esc(w.phonetic.replace(/^\/|\/$/g,""))}/</span>`:"";
      const different=answer.toLowerCase()!==term.toLowerCase()?`<strong lang="en">${esc(term)}</strong>`:"";
      const detail=opened?`<div class="ci-part">${different}${ipa}<strong>${esc(meaning || "释义待补")}</strong></div>
        ${c.zh?' <p class="ci-translation">'+esc(c.zh)+'</p>':""}
        ${!isDemo ? '<p class="ci-translation">想起来了 · '+L.interval(L.grade(w,"recall",used,side))+'复习　稍后再练 · 10 分钟后</p>':""}`
        : `<p class="ci-cue ${hints?"ci-hint":""}">${esc(hint)}</p>`;
      const choose=(paper || full.length>1 && !isDemo) && phrase?`<details class="ci-select"><summary>选择遮挡位置</summary>
        <div>${[...phrase.matchAll(/\S+/gu)].map((m,i)=>btn("token","ci-link",esc(m[0]),`data-n="${i}" aria-pressed="${i===forcedToken}"`)).join("")}</div>
        ${btn("whole","ci-link","遮整个词条")}${L.medicalType(w)==="pair"?btn("prep","ci-link","只遮介词"):""}</details>`:"";
      const buttons=opened?btn("miss","ci-outline",icon("repeat")+"稍后再练")+btn("know","ci-primary",icon("check")+"想起来了"):
        btn("hint","ci-outline",icon("idea")+["给点提示",(!plain || paper) && meaning?"提示词义":"再提示","收起提示"][hints])+btn("reveal","ci-primary","揭开答案"+icon("arr"));
      const amount=phrase.length>210 ? 23:phrase.length>115?27:34;
      return `<div class="ci-focus" style="--ci-type:${amount}px"><p class="ci-quote" lang="en" style="--ci-blank:${Math.min(7,Math.max(2.3,answer.length*.52+.32))}em">${quote}</p>
        <div class="ci-answer">${detail}</div></div>
        <div class="ci-actions">${buttons}</div>${choose}`;
    }
    function wrapup(){
      const misses=waiting().length;
      const next=onNext && !isDemo ? onNext(true) : 0;
      const label=misses ? `还有 ${misses} 个词可以再练` : "这一轮都想起来了";
      const action=misses ? btn("retry","ci-primary",`只练这 ${misses} 个`+icon("arr")) :
        next ? btn("next","ci-primary","下一组"+icon("arr")) : btn("restart","ci-primary","再来一轮"+icon("repeat"));
      const other=misses? btn("restart","ci-outline","整组重练"):!welcome?btn("exit","ci-outline",onEdit?"回到生词卡":"继续阅读"):btn("library","ci-outline","导入我的词");
      return `<div class="ci-wrapup"><h2 class="ci-donehead">${label}</h2>
        <p class="ci-small">${isDemo?"示例不会加入个人词库。":misses?"跳过的词仍在待练列表。标记稍后再练的词，10 分钟后重新到期。":"下次复习时间已保存。词卡仍在词库里。"}</p>
        <div class="ci-tray">${past.map(x=>`<span class="${x.outcome==="recall"?"":"ci-once"}">${icon(x.outcome==="recall"?"check":"repeat")}${esc(x.item.word.term)}${!isDemo?" · "+(x.outcome==="skip"?"跳过":L.interval(x.review)):""}</span>`).join("")}</div></div>
        <div class="ci-actions">${other+action}</div>`;
    }
    function comparison(w,all) {
      return `<div class="ci-line ci-pair-head"><h2 data-title tabindex="-1">${esc(w.term)}</h2>${btn("back","ci-link","返回练习"+icon("next"))}</div>
      <div class="ci-pairs">${[side,(side+1)%all.length].map(i=>{
        const c=all[i];
        return `<article class="ci-pair"><div class="ci-group"><div class="ci-tiny-art">${picture(c)}</div>
        <div><h3 class="ci-knot">${esc(describe(c))}</h3><p class="ci-small">${c.sample?sampleBook(c):"语境 "+(i+1)}</p></div></div>
        <p class="ci-snippet" lang="en">${L.highlight(c.text,w.term,c.surface)}</p>
        <p class="ci-kicker">${esc(c.meaning || w.meaning || "释义待补")}</p>
        <p class="ci-small">${esc(c.zh || "")}</p>
        <div class="ci-pair-actions">${sourceButton(c,i,"ci-link")}${btn("choose","ci-link","用这句练习",`data-index="${i}"`)}</div></article>`;
      }).join("")}</div>`;
    }
    function readSample(w,c) {
      const side=c.sample==="harbor"?0:1;
      return `<article class="ci-reading"><div class="ci-line"><h2 data-title tabindex="-1">${esc(c.source)}</h2>${btn("back","ci-link","返回练习"+icon("next"))}</div>
        <p class="ci-small">${sampleBook(c)} · 示例短文</p>
        <div class="ci-prose">${demo.map(x=>"<p>"+L.highlight(x.contexts[side].text,w.term)+"</p>").join("")}</div></article>`;
    }
    function paint(focus="",message="") {
      if(!active()) return;
      const w=current().word,all=list(w),c=all[side] || {text:"",source:w.source,meaning:w.meaning};
      main.innerHTML=reading ? readSample(w,reading):paired && all.length>=2 ?comparison(w,all):
        `<section class="ci-practice-area"><div class="ci-grid"><div class="ci-leaf">${heading()}${done()?wrapup():body(w,c)}</div>${aside(w,c,all)}</div>${footer()}</section>`;
      live.textContent=message || (done()?"本轮完成":opened?w.term+"，"+(c.meaning || w.meaning || ""):hints?main.querySelector(".ci-cue")?.textContent || "":"");
      if(focus) {
        const el=focus==="header"?main.querySelector("[data-title]"):main.querySelector('[data-recall="'+focus+'"]:not(.ci-hole)');
        el?.focus({preventScroll:true});
        const box=el?.getBoundingClientRect();
        if(box && (box.top<65 || box.top>innerHeight-90)) host.scrollIntoView({block:"start",behavior:"instant"});
      }
    }
    async function rate(outcome){
      if(done()) return;
      const item=current();
      item.index=side;
      const {word}=item;
      let old=word.review,review;
      if(outcome!=="skip"){
        if(isDemo) review=L.grade(word,outcome,used,side);
        else {
          const result=await lib.change(words=>{
            const w=words.find(x=>x.id===word.id);
            if(!w || w.status==="deleted" || w.term!==word.term) throw new Error("词卡已经发生变化，请退出练习后重试。");
            old=w.review;
            review=L.grade(w,outcome,used,side);
            w.review=review;
            w.updatedAt=lib.dateAfter(w);
            return {words};
          },{origin:"review"});
          if(!result.record) return;
        }
        word.review=review;
      }
      past.push({item,old,review,outcome});
      cursor++;
      notice=outcome==="skip"?"已跳过，不改变复习时间":isDemo?"":"已保存 · "+L.interval(review)+"复习";
      reset();
      paint("header",done()?"本轮完成":notice || "下一句");
    }
    async function undo(){
      const last=past.at(-1); if(!last) return;
      if(last.outcome!=="skip" && !isDemo){
        await lib.change(words=>{
          const w=words.find(x=>x.id===last.item.word.id);
          if(!w || w.review?.last!==last.review.last) throw new Error("这个词已有新的练习记录，已保留最新进度。");
          if(last.old) w.review=last.old;
          else delete w.review;
          w.updatedAt=lib.dateAfter(w);
          return {words};
        },{origin:"review"});
      }
      last.item.word.review=last.old;
      past.pop();cursor--;reset();notice="已撤销上一步";paint("header",notice);
    }
    function again(retry) {
      const subset=retry?waiting():past;
      round=subset.map(({item})=>({word:item.word,index:(item.index+1)%Math.max(1,list(item.word).length)}));
      past=[];cursor=0;notice="";reset();paint("header");
    }
    async function choose(button) {
      const action=button.dataset.recall;
      if(!active() || busy) return;
      const {word}=current(),all=list(word),c=all[Number(button.dataset.index ?? side)];
      notice="";
      if(action==="exit") return exit();
      if(action==="library") {exit();onLibrary?.();return;}
      if(action==="next"){exit();onNext?.(false);return;}
      if(action==="edit"){exit();onEdit?.(word.id);return;}
      if(action==="source" && !c?.sample && onLocate) {
        if(onLocate(c,word)!==false) exit();
        return;
      }
      if(action==="retry" || action==="restart") return again(action==="retry");
      if(["skip","miss","know","undo"].includes(action)) {
        busy=true;
        main.setAttribute("aria-busy","true");
        try {
          if(action==="undo") await undo();
          else await rate(action==="skip"?"skip":action==="miss"?"again":"recall");
        }catch(error){notice=error.message || "未保存，请重试。";paint("",notice);}
        finally {busy=false;main.removeAttribute("aria-busy");}
        return;
      }
      if(action==="hint"){hints=(hints+1)%3;used=Math.max(used,hints);paint("hint");return;}
      if(action==="reveal"){opened=true;paint("know");return;}
      if(action==="compare"){paired=true;paint("header");return;}
      if(action==="source"){reading=c;used=2;paint("header");return;}
      if(action==="back"){if(reading) reading=null;else paired=false;paint("header");return;}
      if(action==="choose" || action==="another") {
        const at=action==="choose"?Number(button.dataset.index):(side+1)%all.length;
        reset();side=at;paint("header");
      }
      if(["whole","prep","token"].includes(action)){
        forcedToken=action==="token"?Number(button.dataset.n):null;
        whole=action==="whole";opened=false;hints=0;paint("header");
      }
    }
    main.addEventListener("click",event=>{const b=event.target.closest("[data-recall]"); if(b) choose(b);});
    main.addEventListener("keydown",event=>{
      if(event.key==="Escape" && (reading || paired)){event.preventDefault();event.stopPropagation();if(reading) reading=null;else paired=false;paint("header");}
    });
    return {open,exit,active,isDemo:()=>isDemo,isBusy:()=>busy};
  }
  window.CizheRecall={make};
})();
