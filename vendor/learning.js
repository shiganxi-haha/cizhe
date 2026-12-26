/* Both pages use the same context model, masking rules and review intervals. */
(() => {
  "use strict";
  const text=(s,n=8192)=>String(s ?? "").trim().slice(0,n);
  const norm=s=>text(s).toLowerCase().replace(/\s+/g," ");
  const int=(n,max=100000000)=>Math.max(0,Math.min(max,Math.floor(Number(n)||0)));
  const safe=s=>String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  function clip(raw,fallback={}) {
    if (!raw || typeof raw!=="object") return null;
    const quote=text(raw.text || raw.context);
    const source=text(raw.source || fallback.source,500);
    const video=/^字幕\s*·\s*YouTube\/([\w-]{11})(?:\s*·\s*(\d{1,3}:\d{2}(?::\d{2})?))?$/i.exec(source);
    const item={text:quote,source,meaning:text(raw.meaning ?? fallback.meaning,2000)};
    if(raw.docId) {
      item.docId=text(raw.docId,200);item.blockId=text(raw.blockId,250);
      item.title=text(raw.title || source.replace(/^阅读器(摘要)?\s*·\s*/,""),300);
      if(raw.page) item.page=int(raw.page);
      if(raw.section) item.section=text(raw.section,250);
    }
    if(raw.sample && ["harbor","coffee"].includes(raw.sample)) item.sample=raw.sample;
    if(raw.surface) item.surface=text(raw.surface,180);
    if(Number.isInteger(raw.quoteAt) && raw.quoteAt>=0) item.quoteAt=int(raw.quoteAt);
    if(Number.isInteger(raw.start) && raw.start>=0 && Number.isInteger(raw.end) && raw.end>raw.start && raw.end<=quote.length){
      item.start=raw.start;item.end=raw.end;
      item.surface=quote.slice(raw.start,raw.end);
    }
    if (raw.createdAt) item.createdAt=raw.createdAt;
    if(raw.videoId && /^youtube$/i.test(raw.site) && /^[\w-]{11}$/.test(raw.videoId) || video) {
      item.site="YouTube";item.videoId=video?.[1] || raw.videoId;
      item.at=int(raw.at ?? video?.[2]?.split(":").reduce((a,b)=>a*60+Number(b),0),604800);
    }
    return quote || item.videoId ? item : null;
  }
  const signature=c=>[norm(c.text),c.docId || c.videoId || c.sample || norm(c.source),c.blockId || "",c.at || 0].join("\u0001");
  function contexts(w){
    const rows=[],seen=new Set();
    const add=c=>{if(!c) return;const k=signature(c);if(!seen.has(k)) {seen.add(k);rows.push(c);}};
    if(Array.isArray(w?.contexts)) for (const raw of w.contexts) add(clip(raw,w));
    const legacy=clip({text:w?.context,source:w?.source,meaning:w?.meaning});
    if(legacy && !rows.some(c=>norm(c.text)===norm(legacy.text) && norm(c.source)===norm(legacy.source))) add(legacy);
    return rows;
  }
  // 只保留已移除语境的本机匹配标识，不在删除记录里复制原句全文。
  function contextKey(c){
    const str=signature(c);
    let a=0x811c9dc5,b=5381;
    for(let i=0;i<str.length;i++){
      a=Math.imul(a^str.charCodeAt(i),16777619);
      b=Math.imul(b,33)^str.charCodeAt(i);
    }
    return [str.length,a>>>0,b>>>0].map(n=>n.toString(36)).join("-");
  }
  function removedClips(...words){
    const removed=new Map();
    for(const word of words) if(Array.isArray(word?.removedClips)){
      for(const c of word.removedClips) if(c && typeof c.key==="string" && /^[\da-z-]{3,36}$/.test(c.key) && Number.isSafeInteger(c.at) && c.at>0){
        removed.set(c.key,Math.max(removed.get(c.key) || 0,c.at));
      }
    }
    return [...removed].map(([key,at])=>({key,at}));
  }
  function recordEdits(w,rows){
    const old=contexts(w);
    const keep=new Set(rows.map(signature));
    const now=Date.now();
    const gone=old.filter(c=>!keep.has(signature(c))).map(c=>({key:contextKey(c),at:now}));
    const removed=removedClips(w,{removedClips:gone});
    if(!removed.length) return;
    w.removedClips=removed;
    for(const c of rows){
      const past=removed.find(entry=>entry.key===contextKey(c));
      if(past && !(Date.parse(c.createdAt)>past.at)) c.createdAt=new Date(Math.max(now,past.at+1)).toISOString();
    }
  }
  function union(...words) {
    const rows=new Map();
    const excluded=new Map(removedClips(...words).map(c=>[c.key,c.at]));
    for(const w of words) {
      for(const c of contexts(w)) {
        const deletedAt=excluded.size && excluded.get(contextKey(c));
        if(deletedAt && !(Date.parse(c.createdAt)>deletedAt)) continue;
        const k=signature(c),old=rows.get(k);
        if(!old) rows.set(k,c);
        else if(!old.meaning && c.meaning) old.meaning=c.meaning;
      }
    }
    return [...rows.values()];
  }
  function fields(word) {
    const res={};
    if(word?.contexts?.length) res.contexts=contexts(word);
    if(word?.removedClips?.length) res.removedClips=removedClips(word);
    if(word?.review && typeof word.review==="object"){
      const r=word.review;
      res.review={last:int(r.last,8640000000000000),due:int(r.due,8640000000000000),level:int(r.level,6),
        count:int(r.count),misses:int(r.misses),hints:int(r.hints,2),outcome:r.outcome==="again"?"again":"recall",index:int(r.index)};
    }
    if(["term","short","phrase","pair"].includes(word?.medical)) res.medical=word.medical;
    return res;
  }
  function append(w,raw) {
    const entry=clip(raw,w);
    if(!entry) return "same";
    const list=contexts(w),old=list.find(c=>signature(c)===signature(entry));
    if(old && (!entry.meaning || old.meaning===entry.meaning)) return "same";
    if(old) {
      old.meaning=entry.meaning;
      if(old===list[0]) w.meaning=entry.meaning;
    } else {
      const prior=removedClips(w).find(c=>c.key===contextKey(entry));
      if(prior) entry.createdAt=new Date(Math.max(Date.now(),prior.at+1)).toISOString();
      list.push(entry);
    }
    w.contexts=list;
    if(!w.meaning && entry.meaning) w.meaning=entry.meaning;
    if(!w.context) {w.context=entry.text;w.source=entry.source;}
    return old ? "updated":"attached";
  }
  function store(words,candidate) {
    const w=words.find(x=>norm(x.term)===norm(candidate.term));
    if(w) {
      if(w.status==="deleted") return {kind:"deleted",word:w};
      let kind="same";
      if(candidate.medical && !w.medical){w.medical=candidate.medical;kind="updated";}
      for(const c of contexts(candidate)) {
        const action=append(w,c);
        if(action!=="same") kind=action;
      }
      if(!w.meaning && candidate.meaning){w.meaning=candidate.meaning;kind="updated";}
      if(kind!=="same") w.updatedAt=new Date().toISOString();
      return {kind,word:w};
    }
    words.push(candidate);
    return {kind:"new",word:candidate};
  }
  const irregular={be:["am","is","are","was","were","been","being"],have:["has","had","having"],do:["does","did","done","doing"],go:["goes","gone","went","going"],take:["took","taken","taking","takes"],see:["saw","seen","seeing","sees"],give:["gave","given","giving","gives"],bring:["brought","bringing","brings"],find:["found","finding","finds"],make:["made","making","makes"],lead:["led","leads","leading"],write:["wrote","written","writes","writing"],run:["ran","runs","running"],rise:["rose","risen","rises","rising"],fall:["fell","fallen","falls","falling"],leave:["left","leaves","leaving"],show:["shown","shows","showed","showing"],child:["children"],analysis:["analyses"],diagnosis:["diagnoses"],cortex:["cortices"],index:["indices","indexes"],matrix:["matrices"],criterion:["criteria"],phenomenon:["phenomena"]};
  function forms(term){
    const word=norm(term),set=new Set([word]);
    if(!/^[a-z]{3,}$/.test(word) || /^[A-Z0-9-]{2,}$/.test(term)) return [...set];
    if(Object.hasOwn(irregular,word)) return [...set,...irregular[word]];
    if(/[^aeiou]y$/.test(word)){set.add(word.slice(0,-1)+"ies");set.add(word.slice(0,-1)+"ied");}
    else {set.add(word+(/(?:s|x|z|ch|sh)$/.test(word)?"es":"s"));set.add(word+(/e$/.test(word)?"d":"ed"));}
    set.add(word.replace(/(?<!e)e$/,"")+"ing");
    if(/[^aeiou][aeiou][b-dgk-mnpr-t]$/.test(word)) {
      set.add(word+word.at(-1)+"ed");set.add(word+word.at(-1)+"ing");
    }
    return [...set];
  }
  const rx=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/\s+/g,"\\s+").replace(/['’]/g,"['’]").replace(/-/g,"[-‐‑–]");
  function matches(value,term,surface="") {
    const t=text(term,300);
    if(!t) return [];
    const options=new Set([t,...forms(t)]);
    if(surface && text(surface,300)) options.add(text(surface,300));
    const m=t.match(/^([a-z]+)(\s+.+)$/i);
    if(m) for(const part of forms(m[1])) options.add(part+m[2]);
    const choices=[...options].sort((a,b)=>b.length-a.length).map(rx).join("|");
    const pat=new RegExp("(?<![\\p{Script=Latin}\\p{N}_])(?:"+choices+")(?![\\p{Script=Latin}\\p{N}_])","giu");
    return [...String(value).matchAll(pat)].map(hit=>({start:hit.index,end:hit.index+hit[0].length,value:hit[0]}));
  }
  function decorate(sentence,hits,paint) {
    let i=0,s="";
    for(const hit of hits){s+=safe(sentence.slice(i,hit.start))+paint(hit);i=hit.end;}
    return s+safe(sentence.slice(i));
  }
  function highlight(sentence,term,surface=""){
    return decorate(sentence,matches(sentence,term,surface),hit=>"<mark>"+safe(hit.value)+"</mark>");
  }
  const connectors=new Set("in on with from to for by of into as at over after between against through during without under due than".split(" "));
  function medicalType(w) {
    if(w.medical) return w.medical;
    const term=text(w.term);
    if(/^(?=.*[A-Z])[A-Z0-9/+-]{2,14}s?$/.test(term) || /^[a-z]?[A-Z]{2,}\d*$/.test(term)) return "short";
    if(term.split(/\s+/).some(p=>connectors.has(norm(p))) && term.includes(" ")) return "pair";
    return /\s/.test(term)?"phrase":"term";
  }
  function target(sentence,w,c,medical=false) {
    const all=matches(sentence,w.term,c?.surface);
    if(medical && medicalType(w)==="pair"){
      const sub=all.flatMap(h=>[...h.value.matchAll(/\S+/g)].filter(m=>connectors.has(norm(m[0])))
        .map(m=>({start:h.start+m.index,end:h.start+m.index+m[0].length,value:m[0]})));
      if(sub.length) return sub;
    }
    return all;
  }
  const DAY=86400000, intervals=[1,3,7,14,30,60,90];
  function grade(w,outcome,hints=0,index=0,now=Date.now()) {
    const r=w.review || {},again=outcome==="again";
    const streak=r.outcome==="recall" ? int(r.level,6):0;
    // 提前练习不会在同一天反复拉长间隔。提示后缩短间隔，未回忆起十分钟后再试。
    const level=again || hints>1 ? 0 : hints===1 ? Math.max(0,streak-1) :
      r.outcome==="recall" && r.due<=now ? Math.min(streak+1,6) : streak;
    const delay=again?600000:intervals[level]*DAY;
    return {last:now,due:now+delay,count:int(r.count)+1,misses:int(r.misses)+(again?1:0),level,hints:int(hints,2),index,outcome:again?"again":"recall"};
  }
  const due=(w,now=Date.now())=>!w.review?.due || Number(w.review.due)<=now;
  function schedule(words,now=Date.now()){
    return words.filter(w=>(!w.status || w.status==="active") && due(w,now))
      .sort((a,b)=>(a.review?.due || Infinity)-(b.review?.due || Infinity) || Number(Boolean(b.starred))-Number(Boolean(a.starred)));
  }
  function interval(r){
    if(!r) return "未练习";
    if(r.outcome==="again") return "10 分钟后";
    return intervals[int(r.level,6)]===1?"明天":intervals[int(r.level,6)]+" 天后";
  }
  function media(c){
    if(c.site==="YouTube" && /^[\w-]{11}$/.test(c.videoId)) return "https://www.youtube.com/watch?v="+c.videoId+"&t="+Math.max(0,int(c.at,604800)-3)+"s";
    return "";
  }
  const wordbookBase=new URL("../data/wordbooks/",document.currentScript.src);
  let dictionaryPromise;
  async function dictionary(term){
    if(!dictionaryPromise) dictionaryPromise=(async()=>{
      const rows=await Promise.all(["medical","cet6","cet4","kaoyan","gaokao"].map(async file=>{
        try{
          const r=await fetch(new URL(file+".txt",wordbookBase));
          if(r.ok) return r.text();
        }catch{}
        return "";
      }));
      const index=new Map();
      for(const content of rows) for(const line of content.split("\n")){
        const [word,gloss]=line.split("\t"),k=norm(word);
        if(gloss && k && !index.has(k)) index.set(k,gloss.trim());
      }
      if(!index.size) dictionaryPromise=null;
      return index;
    })();
    return (await dictionaryPromise).get(norm(term)) || "";
  }
  window.CizheLearning=Object.freeze({clip,contexts,signature,union,append,store,fields,forms,matches,safe,decorate,highlight,medicalType,target,grade,due,schedule,interval,media,dictionary,removedClips,recordEdits});
})();
