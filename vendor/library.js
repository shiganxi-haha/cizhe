/* 遮词 63 / 阅读器 101。两个页面先确定用户，再打开同一份本地数据。 */
(() => {
  "use strict";
  let root;
  const ownerKey = "cizhe.profile.legacy.v1", changeKey = "cizhe.profile.changed.v1";
  const wordKey = "cizhe.words.v1", storeKey = "cizhe.words.store.v1";
  const readerKeys = ["cizhe.reader.activity.v1","cizhe.reader.last-document.v1"];
  const BOOK = "library", LOG = "outbox", PREFS = "readingPrefs";
  const clone = value => typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  const key = item => String(item?.term || "").trim().toLowerCase().replace(/\s+/g, " ");
  const uid = () => crypto.randomUUID?.() || Date.now() + "-" + Math.random().toString(36).slice(2);
  const stamp = word => Math.max(0, ...["updatedAt","createdAt","statusChangedAt"].map(k => new Date(word?.[k] || 0).getTime() || 0));
  const dateAfter = word => new Date(Math.max(Date.now(), Math.min(stamp(word), Date.now()+86400000)+1)).toISOString();
  const parseList = value => {
    const list = typeof value === "string" ? JSON.parse(value) : value ?? [];
    if (!Array.isArray(list) || list.some(w => !key(w) || typeof w.term !== "string")) throw new Error("词库格式异常，已保留旧数据。请先导出或检查备份。");
    return list;
  };
  const settle = tx => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error("本地保存中断，改动没有写入。"));
  });
  const valueOf = req => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  let db, cloud, account="", prefix="", channel, switching=false, snapshot = {revision:0,words:[]};
  const listeners = new Set(), prefs = new Map();
  const personal = name => prefix + name;
  const storage = {
    getItem(name) { return readerKeys.includes(name) ? (prefs.get(name) ?? null) : root.getItem(personal(name)); },
    setItem(name, value) {
      if (!readerKeys.includes(name)) return root.setItem(personal(name), value);
      savePref(name, String(value));
    },
    removeItem(name) {
      if (!readerKeys.includes(name)) return root.removeItem(personal(name));
      savePref(name, null);
    }
  };
  function savePref(name,value) {
    const prev = prefs.get(name);
    if (prev === value) return;
    const tx = db.transaction(PREFS,"readwrite");
    tx.objectStore(PREFS).put(value,name);
    prefs.set(name,value);
    settle(tx).catch(() => {
      if (prefs.get(name) === value) prefs.set(name,prev);
      window.dispatchEvent(new CustomEvent("cizhe-storage-error"));
    });
  }
  function problem(error) {
    let box = document.getElementById("databaseWarning");
    if (!box) {
      box=document.createElement("section");
      box.id="databaseWarning"; box.setAttribute("role","alert");
      box.style.cssText="position:fixed;z-index:2147483647;inset:0;background:#faf8ef;color:#172f29;padding:15vh max(24px,calc((100% - 480px)/2));font:17px/1.8 system-ui;overflow:auto";
      document.body.append(box);
    }
    const title=document.createElement("h2"), note=document.createElement("p"), retry=document.createElement("button");
    title.textContent="暂时无法打开本机数据";
    note.textContent=(error?.message || "浏览器阻止了本地存储。")+" 请关闭其他旧版遮词标签页，检查浏览器空间和网站存储权限，再重试。不要清除网站数据。";
    retry.textContent="重新打开"; retry.onclick=()=>location.reload();
    box.replaceChildren(title,note,retry);
  }
  function profileId(meta) {
    try { return JSON.parse(root.getItem(meta) || "{}")?.userId || ""; }
    catch { return ""; }
  }
  function openDb() {
    return new Promise((resolve,reject) => {
      const request=indexedDB.open(personal("cizhe-reader"),8);
      request.onblocked=()=>problem(new Error("请先关闭仍在使用旧数据库的页面。"));
      request.onerror=()=>reject(request.error);
      request.onupgradeneeded=()=>{
        const d=request.result;
        const create=(name,primary,indices={})=>{
          if(d.objectStoreNames.contains(name)) return;
          const store=d.createObjectStore(name,primary ? {keyPath:primary}:undefined);
          Object.entries(indices).forEach(([n,k])=>store.createIndex(n,k));
        };
        create("documents","id",{updatedAt:"updatedAt"});
        create("documentFiles","docId");
        create("translations","key",{docId:"docId",updatedAt:"updatedAt"});
        create("qaMessages","id",{docId:"docId",createdAt:"createdAt"});
        create("annotations","id",{docId:"docId",blockId:"blockId",createdAt:"createdAt"});
        create("summaries","key",{docId:"docId",createdAt:"createdAt"});
        create("layoutTemplates","id",{signature:"key",updatedAt:"updatedAt"});
        create(BOOK); create(PREFS);
        if (!d.objectStoreNames.contains(LOG)) d.createObjectStore(LOG,{autoIncrement:true});
      };
      request.onsuccess=()=>{
        request.result.onversionchange=()=>{ request.result.close(); problem(new Error("本地数据版本已更新。")); };
        document.getElementById("databaseWarning")?.remove(); resolve(request.result);
      };
    });
  }
  async function legacyRows() {
    const local = parseList(storage.getItem(wordKey));
    if (storage.getItem(storeKey)!=="idb") return local;
    const old = await valueOf(indexedDB.open(personal("cizhe-store")));
    try {
      if (!old.objectStoreNames.contains("kv")) throw new Error("未找到旧版数据库中的词库。");
      const rows = await valueOf(old.transaction("kv").objectStore("kv").get("words"));
      if (rows == null) throw new Error("未读取到旧版数据库中的词库。");
      return merge(parseList(rows),local);
    } finally { old.close(); }
  }
  function merge(a,b) {
    const out = new Map();
    for(const w of [...a,...b]){
      const k=key(w); if (!k) continue;
      const prev=out.get(k);
      if(!prev) out.set(k,{...w,id:w.id || uid()});
      else {
        const [winner,other]=stamp(w)>stamp(prev) ? [w,prev] : [prev,w];
        const merged={...winner,id:prev.id || winner.id || uid()};
        const learn=window.CizheLearning;
        const contexts=learn.union(winner,other);
        const removed=learn.removedClips(winner,other);
        if(contexts.length || removed.length) merged.contexts=contexts;
        if(removed.length){
          merged.removedClips=removed;
          if(merged.context && !contexts.some(c=>c.text===merged.context)){
            const first=contexts[0];
            merged.context=first?.text || "";
            if(first){merged.source=first.source;merged.meaning=first.meaning || "";}
          }
        }
        if((other.review?.last || 0)>(winner.review?.last || 0)) merged.review=other.review;
        out.set(k,merged);
      }
    }
    return [...out.values()];
  }
  async function migrate() {
    const previous=await valueOf(db.transaction(BOOK).objectStore(BOOK).get("words"));
    const rows=previous ? null : await legacyRows();
    const tx=db.transaction([BOOK,PREFS],"readwrite"), done=settle(tx);
    const book=tx.objectStore(BOOK), before=book.get("words"), settings=tx.objectStore(PREFS);
    before.onsuccess=()=>{
      snapshot=before.result || {revision:1,words:merge([],rows),dirty:false};
      if (!before.result) book.put(snapshot,"words");
    };
    for (const name of readerKeys) {
      const req=settings.get(name);
      req.onsuccess=()=>{
        const val=req.result===undefined ? root.getItem(personal(name)) : req.result;
        if (req.result===undefined) settings.put(val,name);
        prefs.set(name,val);
      };
    }
    await done;
    // 旧版文件、旧词库及标志均不删除，事务成功后只读新版。不要再用旧版打开同一站点。
  }
  function applyDelta(words,before,after) {
    const base=new Map(before.map(w=>[w.id,w])), current=new Map(words.map(w=>[w.id,w]));
    const ids=new Set(after.map(w=>w.id)), byTerm=new Map(words.map(w=>[key(w),w.id]));
    let conflict=false;
    for(const [id,old] of base) if(!ids.has(id)) {
      const row=current.get(id);
      if (row && stamp(row)<=stamp(old)) {current.delete(id);byTerm.delete(key(row));}
      else if(row) conflict=true;
    }
    for(const item of after){
      const old=base.get(item.id), row=current.get(item.id);
      if(!old) {
        const dup=byTerm.get(key(item));
        if(dup && dup!==item.id) {
          const kept=current.get(dup);
          const ctx=window.CizheLearning?.union(kept,item);
          if(ctx?.length) current.set(dup,{...kept,contexts:ctx,updatedAt:dateAfter(kept)});
          conflict=true; continue;
        }
        if(!row) {current.set(item.id,item);byTerm.set(key(item),item.id);}
        continue;
      }
      if(JSON.stringify(old)===JSON.stringify(item)) continue;
      if(!row) {conflict=true; continue;}
      const updated={...row};
      for(const field of new Set([...Object.keys(old),...Object.keys(item)])){
        const a=JSON.stringify(old[field]), b=JSON.stringify(item[field]);
        if(a===b || field==="updatedAt") continue;
        if(field==="contexts" && JSON.stringify(row[field])!==a) updated[field]=window.CizheLearning.union(item,row);
        else if(field==="removedClips") updated[field]=window.CizheLearning.removedClips(item,row);
        else if(field==="term" && byTerm.has(key(item)) && byTerm.get(key(item))!==item.id) conflict=true;
        else if(field==="review" && JSON.stringify(row[field])!==a && row.review?.last>=(item.review?.last || 0)) conflict=true;
        else if(field in item) updated[field]=item[field];
        else delete updated[field];
      }
      updated.updatedAt=dateAfter(row);
      current.set(item.id,updated);
    }
    const order=new Set([...after.map(w=>w.id),...current.keys()]);
    return {words:[...order].map(id=>current.get(id)).filter(Boolean),conflict};
  }
  function publish(record, origin) {
    if(record.revision<snapshot.revision) return;
    snapshot=record;
    for (const fn of listeners) {
      try {fn(record, origin);} catch(e) {console.error(e);}
    }
  }
  const ping = info => {
    channel?.postMessage(info);
    if(!channel) try {storage.setItem("cizhe.library.ping",uid());} catch {}
  };
  async function refresh() {
    const record=await valueOf(db.transaction(BOOK).objectStore(BOOK).get("words"));
    if(record && record.revision>snapshot.revision) publish(record,"peer");
    return snapshot;
  }
  // 读取、应用本次修改、写回都在一笔事务中。广播只负责刷新界面。
  async function change(mutator,{origin="local",dirty=true,expected,stores=[],notify={}}={}) {
    const tx=db.transaction([BOOK,...stores],"readwrite"), done=settle(tx);
    const book=tx.objectStore(BOOK), request=book.get("words");
    let next,result,error;
    request.onsuccess=()=>{
      try {
        const prev=request.result;
        if (expected!==undefined && prev.revision!==expected) throw new Error("其他页面刚刚更改了词库。请刷新后重新确认。");
        result=mutator(prev.words,tx,prev) || {};
        if (result.skip) { next=prev; return; }
        const words=parseList(result.words || prev.words);
        next={...prev,revision:prev.revision+1,words,dirty:result.queueOnly ? prev.dirty : Boolean(account && (dirty || prev.dirty && result.conflict))};
        if(result.pending) next.pending=result.pending;
        if(result.seen) next.seen=result.seen;
        book.put(next,"words");
      } catch(e){error=e;tx.abort();}
    };
    try {await done;} catch(e){ throw error || e; }
    if(!result.skip) {publish(next,origin);ping({words:true,...notify});}
    else if(next.revision>snapshot.revision) publish(next,"peer");
    return {...result,record:next};
  }
  async function confirmUpload(revision) {
    const tx=db.transaction(BOOK,"readwrite"), done=settle(tx), book=tx.objectStore(BOOK);
    const req=book.get("words");
    let saved=false;
    req.onsuccess=()=>{
      if(req.result?.revision===revision){
        saved=true;
        if(req.result.dirty) book.put({...req.result,dirty:false},"words");
      }
    };
    await done;
    if(saved && snapshot.revision===revision) snapshot.dirty=false;
    return saved;
  }
  async function changeProfile(user, announce=true) {
    const id=user?.id || "";
    if(id===account || switching) return id===account && !switching;
    switching=true;
    document.documentElement.style.visibility="hidden";
    window.dispatchEvent(new Event("cizhe-profile-leaving"));
    if(announce) try { root.setItem(changeKey,uid()); } catch {}
    // 等已提交给数据库的工作完成；后续页面重新读取会话，绝不借用上个账号的数据。
    try {await settle(db.transaction(Array.from(db.objectStoreNames),"readwrite"));} catch {}
    location.reload();
    return false;
  }
  async function validate() {
    if (!cloud) return account==="";
    const {data,error}=await cloud.auth.getSession();
    if(error) throw error;
    return changeProfile(data?.user,false);
  }
  async function start() {
    root=window.localStorage;
    let recovery=null;
    try {
      cloud=window.CizheCloud?.createCloud?.(window.CIZHE_CLOUD_CONFIG || {});
    } catch {cloud=null;}
    if(new URLSearchParams(location.hash.slice(1)).get("type")==="recovery"){
      // 在选择数据空间前处理密码重置，避免登录事件触发刷新并中断设置新密码。
      const hash=location.hash;
      history.replaceState(null,"",location.pathname+location.search);
      recovery={ok:false};
      try {
        const result=await cloud?.auth.adoptRecovery(hash);
        const user=result?.data?.session?.user || result?.data?.user;
        if(!result?.error && user?.id) recovery={ok:true,user};
      } catch {}
    }
    if(cloud){
      const {data,error}=await cloud.auth.getSession();
      if(error) throw new Error("无法确认当前账号，请联网后再试。");
      account=data?.user?.id || "";
      if(recovery?.ok && recovery.user.id!==account) recovery={ok:false};
    }
    let legacy=root.getItem(ownerKey);
    if (legacy===null) {
      const owners=new Set([profileId("cizhe.sync.v1"),profileId("cizhe.reader.sync.v1")].filter(Boolean));
      // 没有可靠归属或两个页面曾登录不同账号时，旧版数据只进本机访客，不能推给任意新账户。
      legacy=owners.size===1 ? [...owners][0] : "";
      try {root.setItem(ownerKey,legacy);} catch {
        if (legacy || account) throw new Error("本机空间不足，暂时无法记录旧数据的归属。");
      }
    }
    prefix=legacy===account ? "" : "cizhe.user."+(account?"id-"+encodeURIComponent(account):"guest")+".";
    db=await openDb();
    await migrate();
    const update=async event=>{
      if(event?.data?.reset){
        for(const name of readerKeys) prefs.set(name,await valueOf(db.transaction(PREFS).objectStore(PREFS).get(name)));
        window.dispatchEvent(new Event("cizhe-reading-reset"));
      }
      await refresh();
    };
    if(typeof BroadcastChannel==="function") {
      channel=new BroadcastChannel(personal("cizhe.library.8"));
      channel.onmessage=event=>update(event).catch(problem);
    }
    window.addEventListener("storage",event=>{
      if(event.key===changeKey) validate().catch(problem);
      if(event.key===personal("cizhe.library.ping")) update().catch(problem);
    });
    window.addEventListener("pageshow",event=>{ if(event.persisted) validate().then(ok=>ok&&refresh()).catch(problem); });
    document.addEventListener("visibilitychange",()=>{
      if(!document.hidden) validate().then(ok=>ok&&refresh()).catch(()=>{});
    });
    cloud?.raw?.auth?.onAuthStateChange((event,session)=>{
      if (["SIGNED_OUT","SIGNED_IN","USER_UPDATED"].includes(event) && (session?.user?.id || "")!==account) {
        setTimeout(()=>validate().catch(problem),100);
      }
    });
    return Object.freeze({
      account,cloud,recovery,personal,db,storage,stamp,clone,merge,key,uid,dateAfter,settle,valueOf,changeProfile,validate,change,
      applyDelta,refresh,confirmUpload,parseList,BOOK,LOG,PREFS,readerKeys,
      get snapshot(){return snapshot;},
      get active(){return !switching;},
      setReadingPrefs(values){for(const [k,v] of values) prefs.set(k,v);},
      onChange(callback){ listeners.add(callback);return ()=>listeners.delete(callback); }
    });
  }
  const ready=Promise.resolve().then(start);
  ready.catch(problem);
  window.CizheLibrary={ready,problem};
})();
