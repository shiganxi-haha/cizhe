/**
 * 遮词阅读器 · 跨设备同步
 *
 * 设计要点：
 * - 元数据进数据库（docs / records 两张表），正文包与原始 PDF 进对象存储。
 *   正文动辄上兆，塞进 jsonb 会让列表查询背上整篇文章；对象存储按需下载更合适。
 * - 记录表用 (owner_id, kind, record_id) 唯一，译文/批注/问答/概览共表，
 *   增量拉取只看 updated_at_ms 水位线。
 * - 删除走墓碑（deleted = true），避免"这台删了、那台又推回来"。
 * - 冲突一律取较新的一方：阅读进度单独取较大值，避免回退。
 */
window.CizheLibrary.ready.then(lib=>{
  "use strict";
  const localStorage=lib.storage;

  const bridge = window.CizheReaderBridge;
  if (!bridge) return;

  // 后端配置集中在 cloud.config.js，只包含可公开的前端凭据。
  const CLOUD_CONFIG = window.CIZHE_CLOUD_CONFIG || {};

  const TABLE_DOCS = "cizhe_reader_docs";
  const TABLE_RECORDS = "cizhe_reader_records";
  const META_KEY = "cizhe.reader.sync.v1";
  const DOC_CONFLICT = "owner_id,doc_id";
  const RECORD_CONFLICT = "owner_id,kind,record_id";
  const PUSH_DEBOUNCE = 1200;
  const PAGE_SIZE = 500;
  const STORAGE_PREFIX = "cizhe-reader";
  const PREFS_ID = "reader";

  const KIND_STORE = {
    translation: "translations",
    qa: "qaMessages",
    annotation: "annotations",
    summary: "summaries"
  };

  const state = {
    cloud: null,
    user: null,
    status: "signed-out",
    message: "",
    busy: false,
    pending: false,
    started: false,
    probed: false,
    timer: 0,
    retryTimer: 0,
    mode: "signin",
    view: "login",
    retryDelay: 4000,
    remoteDocs: new Map(),
    dirty: {
      docs: new Set(),
      content: new Set(),
      docDeletes: new Set(),
      records: new Map(),
      recordDeletes: new Map(),
      cleared: new Set(),
      prefs: false
    }
  };

  const els = {
    button: document.querySelector("#readerAccountButton"),
    buttonLabel: document.querySelector("#readerAccountLabel"),
    dialog: document.querySelector("#readerAccountDialog"),
    signedOut: document.querySelector("#readerSignedOutView"),
    loginForm: document.querySelector("#readerLoginForm"),
    signedIn: document.querySelector("#readerSignedInView"),
    email: document.querySelector("#readerAccountEmail"),
    password: document.querySelector("#readerAccountPassword"),
    verify: document.querySelector("#readerAccountVerify"),
    switchMode: document.querySelector("#readerAccountSwitchMode"),
    error: document.querySelector("#readerAccountError"),
    identity: document.querySelector("#readerAccountIdentity"),
    meta: document.querySelector("#readerAccountMeta"),
    syncNow: document.querySelector("#readerAccountSyncNow"),
    signOut: document.querySelector("#readerAccountSignOut"),
    close: document.querySelector("#closeReaderAccount"),
    dialogNote: document.querySelector("#readerAccountNote"),
    forgot: document.querySelector("#readerAccountForgot"),
    forgotPanel: document.querySelector("#readerForgotPanel"),
    forgotEmail: document.querySelector("#readerForgotEmail"),
    forgotError: document.querySelector("#readerForgotError"),
    forgotSubmit: document.querySelector("#readerForgotSubmit"),
    forgotBack: document.querySelector("#readerForgotBack"),
    newPasswordPanel: document.querySelector("#readerNewPasswordPanel"),
    newPassword: document.querySelector("#readerNewPassword"),
    newPassword2: document.querySelector("#readerNewPassword2"),
    newPasswordError: document.querySelector("#readerNewPasswordError"),
    newPasswordSubmit: document.querySelector("#readerNewPasswordSubmit")
  };

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  /* ---------------- 元数据 ---------------- */

  function readMeta() {
    try {
      return JSON.parse(localStorage.getItem(META_KEY) || "{}") || {};
    } catch {
      return {};
    }
  }

  function writeMeta(patch) {
    try {
      localStorage.setItem(META_KEY, JSON.stringify({ ...readMeta(), ...patch }));
    } catch {
      /* 隐私模式写不进去也不影响阅读 */
    }
  }

  function docMeta(docId) {
    const meta = readMeta();
    return (meta.docs && meta.docs[docId]) || null;
  }

  function setDocMeta(docId, value) {
    const meta = readMeta();
    const docs = { ...(meta.docs || {}) };
    if (value) docs[docId] = value;
    else delete docs[docId];
    writeMeta({ docs });
  }

  function dropDocMeta(docId) {
    setDocMeta(docId, null);
  }

  /* ---------------- 工具 ---------------- */

  // 云端错误可能是 Error、PostgREST 对象，或后端原样返回的 {error, error_description}。
  function errorDetail(error) {
    if (!error) return "";
    if (typeof error === "string") return error;
    return [error.message, error.error_description, error.error, error.code, error.details, error.hint]
      .filter((part) => typeof part === "string" && part.trim())
      .join(" ")
      .trim();
  }

  function describeError(error) {
    const raw = errorDetail(error);
    const code = String((error && (error.code || error.status)) || "").toLowerCase();
    if (/invalid.*(login|credential|password)|invalid_grant|invalid_credentials/i.test(raw) || code === "invalid_credentials") {
      return "邮箱或密码不对，再试一次";
    }
    if (/already.*(registered|exists)|user_already_exists|phone_exists/i.test(raw) || code === "user_already_exists") {
      return "这个邮箱已经注册过了，直接登录就行";
    }
    if (/password.*(short|length|weak)|weak_password/i.test(raw)) return "密码太短，至少 6 位";
    if (/rate limit|too many|over_.*rate/i.test(raw)) return "试得太频繁了，等一分钟再试";
    if (/email.*not.*confirmed|not.*confirmed/i.test(raw) || code === "email_not_confirmed") {
      return "这个邮箱还没验证：到 Supabase 后台关掉「Confirm email」，或先点邮件里的确认链接";
    }
    if (/email_address_invalid|invalid.*email|validation_failed/i.test(raw)) return "邮箱格式不对，换一个真实邮箱";
    if (/network|failed to fetch|timeout|abort|unavailable/i.test(raw)) return "网络不通，稍后自动重试";
    if (/payload|too large|413|quota|exceed/i.test(raw)) return "这篇文档太大，云端拒绝了这次上传";
    return raw || "同步失败，稍后自动重试";
  }

  function stampOf(kind, record) {
    if (!record) return 0;
    if (kind === "translation") return Number(record.updatedAt) || 0;
    if (kind === "annotation") return Number(record.updatedAt || record.createdAt) || 0;
    if (kind === "summary") return Number(record.createdAt) || 0;
    return Number(record.createdAt) || 0;
  }

  function recordKeyOf(kind, record) {
    if (!record) return "";
    if (kind === "translation") return String(record.key || "");
    if (kind === "summary") return String(record.key || "");
    return String(record.id || "");
  }

  function hashString(text) {
    let hash = 2166136261;
    const value = String(text || "");
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `${(hash >>> 0).toString(36)}-${value.length}`;
  }

  function contentSignature(doc) {
    return hashString([
      doc.text || "",
      doc.sourceHtml || "",
      JSON.stringify(doc.pdfLayout || [])
    ].join("\u0000"));
  }

  function fileSignature(fileRecord) {
    if (!fileRecord || !fileRecord.blob) return "";
    return `${fileRecord.blob.size || 0}-${fileRecord.fileName || ""}-${fileRecord.blob.type || ""}`;
  }

  function formatSyncTime(timestamp) {
    if (!timestamp) return "还没同步过";
    const diff = Date.now() - Number(timestamp);
    if (diff < 0 || diff < 60000) return "刚刚同步";
    if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前同步`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前同步`;
    return `${new Date(timestamp).toLocaleDateString("zh-CN")} 同步`;
  }

  function maskAccount(user) {
    if (user && user.email) return String(user.email);
    const phone = String((user && user.phone) || "").replace(/[^\d+]/g, "").replace(/^\+?86/, "");
    if (/^\d{11}$/.test(phone)) return `手机尾号 ${phone.slice(-4)}`;
    if (user && user.email) return String(user.email);
    if (user && user.name) return String(user.name);
    return "已登录";
  }

  /* ---------------- 云客户端 ---------------- */

  function ensureCloud(){return lib.cloud;}

  function userId() {
    return (state.user && state.user.id) || "";
  }

  function storagePath(docId, kind) {
    const suffix = kind === "file" ? "files" : "docs";
    return ensureCloud().storage.userPath(userId(), `${STORAGE_PREFIX}/${suffix}/${docId}${kind === "file" ? ".bin" : ".json"}`);
  }

  /* ---------------- 推送队列 ---------------- */

  function queueFor(map, type) {
    if (!map.has(type)) map.set(type, new Set());
    return map.get(type);
  }

  function noteChange(kind,payload={}) {
    if(!lib.account || !lib.active) return;
    const tx=lib.db.transaction(lib.LOG,"readwrite");
    tx.objectStore(lib.LOG).add({kind,payload});
    lib.settle(tx).then(()=>schedulePush()).catch(()=>bridge.toast("同步队列未保存，请检查空间。"));
  }
  // 只有整批上传确认后才删除相应的日志编号。同步中新增的改动留给下一轮。
  async function readLog(){
    const store=lib.db.transaction(lib.LOG).objectStore(lib.LOG);
    const [ids,items]=await Promise.all([lib.valueOf(store.getAllKeys()),lib.valueOf(store.getAll())]);
    for (const item of items) for(const entry of item.batch || [item]) remember(entry.kind,entry.payload);
    return ids;
  }
  async function acknowledge(ids) {
    if(!ids.length) return;
    const tx=lib.db.transaction(lib.LOG,"readwrite");
    for (const id of ids) tx.objectStore(lib.LOG).delete(id);
    await lib.settle(tx);
  }
  function remember(kind,payload) {
    const docId = payload && payload.docId;
    switch (kind) {
      case "doc":
        state.dirty.docDeletes.delete(docId);
        if (docId) state.dirty.docs.add(docId);
        break;
      case "doc-file":
      case "doc-content":
        state.dirty.docDeletes.delete(docId);
        if (docId) state.dirty.content.add(docId);
        break;
      case "doc-delete":
        if (docId) {
          state.dirty.docDeletes.add(docId);
          state.dirty.content.delete(docId);
          state.dirty.docs.delete(docId);
        }
        break;
      case "record": {
        const type = payload && payload.type;
        const id = payload && payload.id;
        state.dirty.recordDeletes.get(type)?.delete(id);
        if (KIND_STORE[type] && id) queueFor(state.dirty.records, type).add(id);
        break;
      }
      case "record-delete": {
        const type = payload && payload.type;
        const id = payload && payload.id;
        state.dirty.records.get(type)?.delete(id);
        if (KIND_STORE[type] && id) queueFor(state.dirty.recordDeletes, type).add(id);
        break;
      }
      case "records-cleared": {
        const type = payload && payload.type;
        if (KIND_STORE[type] && docId) state.dirty.cleared.add(`${type}:${docId}`);
        break;
      }
      case "prefs":
        state.dirty.prefs = true;
        break;
      default:
        return;
    }
  }

  function hasQueueWork() {
    if (state.dirty.docs.size || state.dirty.content.size) return true;
    if (state.dirty.docDeletes.size || state.dirty.cleared.size || state.dirty.prefs) return true;
    if ([...state.dirty.records.values()].some((set) => set.size)) return true;
    if ([...state.dirty.recordDeletes.values()].some((set) => set.size)) return true;
    return false;
  }

  function schedulePush(delay = PUSH_DEBOUNCE) {
    if (!state.user || bridge.isApplying?.()) return;
    window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => {
      runSync({ reason: "push" }).catch(() => {});
    }, delay);
  }

  function scheduleRetry() {
    window.clearTimeout(state.retryTimer);
    state.retryTimer = window.setTimeout(() => {
      runSync({ reason: "retry" }).catch(() => {});
    }, state.retryDelay);
    state.retryDelay = Math.min(state.retryDelay * 2, 60000);
  }

  function takeQueue() {
    const snapshot = {
      docs: [...state.dirty.docs],
      content: [...state.dirty.content],
      docDeletes: [...state.dirty.docDeletes],
      records: new Map([...state.dirty.records].map(([key, value]) => [key, [...value]])),
      recordDeletes: new Map([...state.dirty.recordDeletes].map(([key, value]) => [key, [...value]])),
      cleared: [...state.dirty.cleared],
      prefs: state.dirty.prefs
    };
    state.dirty.docs.clear();
    state.dirty.content.clear();
    state.dirty.docDeletes.clear();
    state.dirty.records.clear();
    state.dirty.recordDeletes.clear();
    state.dirty.cleared.clear();
    state.dirty.prefs = false;
    return snapshot;
  }

  function restoreQueue(snapshot) {
    for (const docId of snapshot.docs) state.dirty.docs.add(docId);
    for (const docId of snapshot.content) state.dirty.content.add(docId);
    for (const docId of snapshot.docDeletes) state.dirty.docDeletes.add(docId);
    for (const [type, ids] of snapshot.records) {
      const target = queueFor(state.dirty.records, type);
      for (const id of ids) target.add(id);
    }
    for (const [type, ids] of snapshot.recordDeletes) {
      const target = queueFor(state.dirty.recordDeletes, type);
      for (const id of ids) target.add(id);
    }
    for (const key of snapshot.cleared) state.dirty.cleared.add(key);
    state.dirty.prefs = state.dirty.prefs || snapshot.prefs;
  }

  /* ---------------- 数据库读写 ---------------- */

  async function upsertDocs(rows) {
    if (!rows.length) return;
    const cloud = ensureCloud();
    const { error } = await cloud.database
      .from(TABLE_DOCS)
      .upsert(rows.map(row=>({...row,owner_id:lib.account})),{onConflict:DOC_CONFLICT});
    if (error) throw error;
  }

  async function upsertRecords(rows) {
    if (!rows.length) return;
    const cloud = ensureCloud();
    for (let index = 0; index < rows.length; index += 200) {
      const batch = rows.slice(index, index + 200);
      const { error } = await cloud.database
        .from(TABLE_RECORDS)
        .upsert(batch.map(row=>({doc_id:"",...row,owner_id:lib.account})),{onConflict:RECORD_CONFLICT});
      if (error) throw error;
    }
  }

  async function fetchRows(table, since = 0) {
    const cloud = ensureCloud();
    const rows = [];
    let from = 0;
    while (true) {
      let query = cloud.database
        .from(table)
        .select("*")
        .order("updated_at_ms", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (since > 0) query = query.gt("updated_at_ms", since);
      const { data, error } = await query;
      if (error) throw error;
      const page = Array.isArray(data) ? data : [];
      if(!lib.active || page.some(row=>row.owner_id && row.owner_id!==lib.account)) throw new Error("账号已切换，请刷新。");
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }
    return rows;
  }

  /* ---------------- 存储读写 ---------------- */

  async function uploadJson(path, value) {
    const cloud = ensureCloud();
    const body = new Blob([JSON.stringify(value)], { type: "application/json" });
    const { error } = await cloud.storage.upload(path, body, {
      contentType: "application/json",
      upsert: true
    });
    if (error) throw error;
  }

  async function uploadFile(path, blob, mimeType) {
    const cloud = ensureCloud();
    const { error } = await cloud.storage.upload(path, blob, {
      contentType: mimeType || blob.type || "application/octet-stream",
      upsert: true
    });
    if (error) throw error;
  }

  async function downloadJson(path) {
    const cloud = ensureCloud();
    const { data, error } = await cloud.storage.download(path);
    if (error) throw error;
    const text = await data.text();
    return JSON.parse(text || "{}");
  }

  async function downloadBlob(path) {
    const cloud = ensureCloud();
    const { data, error } = await cloud.storage.download(path);
    if (error) throw error;
    return data;
  }

  async function removeObjects(paths) {
    const cloud = ensureCloud();
    try {
      await cloud.storage.remove(paths);
    } catch {
      /* 对象不存在或已被删除，不影响后续流程 */
    }
  }

  /* ---------------- 推送 ---------------- */

  async function buildDocRow(doc, contentVersion) {
    const file = await bridge.getDocumentFile(doc.id).catch(() => null);
    return {
      doc_id: doc.id,
      title: doc.title || "未命名文章",
      format: doc.format || "txt",
      created_at_ms: Number(doc.createdAt) || 0,
      updated_at_ms: Number(doc.updatedAt) || Date.now(),
      last_opened_at_ms: Number(doc.lastOpenedAt) || 0,
      progress: Math.min(1, Math.max(0, Number(doc.progress) || 0)),
      word_count: bridge.countWords ? bridge.countWords(doc.text || "") : 0,
      deleted: false,
      content_version: Number(contentVersion) || 0,
      file_name: (file && file.fileName) || null,
      file_mime: (file && file.mimeType) || null,
      file_size: (file && file.blob && file.blob.size) || 0,
      updated_at: new Date().toISOString()
    };
  }

  async function pushDocContent(docId) {
    const doc = await bridge.getDocument(docId);
    if (!doc) return;
    const known = docMeta(docId) || {};
    const signature = contentSignature(doc);
    const file = await bridge.getDocumentFile(docId).catch(() => null);
    const fileSig = fileSignature(file);
    let version = Number(known.contentVersion) || 0;
    let uploaded = false;

    if (!version || known.contentHash !== signature) {
      await uploadJson(storagePath(docId, "doc"), {
        v: 1,
        text: doc.text || "",
        sourceHtml: doc.sourceHtml || "",
        pdfLayout: doc.pdfLayout || [],
        savedAt: new Date().toISOString()
      });
      version += 1;
      uploaded = true;
    }

    if (fileSig && known.fileSig !== fileSig) {
      await uploadFile(storagePath(docId, "file"), file.blob, file.mimeType);
      uploaded = true;
    }

    const row = await buildDocRow(doc, version);
    await upsertDocs([row]);
    setDocMeta(docId, {
      contentVersion: version,
      contentHash: signature,
      fileSig
    });
    if (uploaded) state.remoteDocs.set(docId, row);
  }

  async function pushDocMeta(docId) {
    const doc = await bridge.getDocument(docId);
    if (!doc) return;
    const known = docMeta(docId);
    // 还没上传过正文：交给正文流程，避免先建一条没有内容的行
    if (!known || !known.contentVersion) {
      await pushDocContent(docId);
      return;
    }
    const row = await buildDocRow(doc, known.contentVersion);
    // 只更新元数据，文件相关列不传，避免把云端已有的文件信息覆盖成空
    delete row.file_name;
    delete row.file_mime;
    delete row.file_size;
    await upsertDocs([row]);
  }

  async function pushDocDeletes(ids) {
    if (!ids.length) return;
    const cloud = ensureCloud();
    const docRows = [];
    const recordRows = [];
    for (const docId of ids) {
      await removeObjects([storagePath(docId, "doc"), storagePath(docId, "file")]);
      const now = Date.now();
      docRows.push({
        doc_id: docId,
        title: "",
        format: "",
        deleted: true,
        content_version: 0,
        file_size: 0,
        updated_at_ms: now,
        updated_at: new Date().toISOString()
      });
      // 该文档下的译文、批注、问答、概览一并写墓碑，另一台设备才不会又推回来
      const { data, error } = await cloud.database
        .from(TABLE_RECORDS)
        .select("kind, record_id")
        .eq("doc_id", docId)
        .eq("deleted", false);
      if (error) throw error;
      for (const row of Array.isArray(data) ? data : []) {
        recordRows.push({
          kind: row.kind,
          record_id: row.record_id,
          doc_id: docId,
          payload: {},
          updated_at_ms: now,
          deleted: true,
          updated_at: new Date().toISOString()
        });
      }
      dropDocMeta(docId);
      state.remoteDocs.delete(docId);
    }
    await upsertDocs(docRows);
    if (recordRows.length) await upsertRecords(recordRows);
  }

  async function pushRecords(queue) {
    for (const [type, ids] of queue) {
      if (!ids.length) continue;
      const storeName = KIND_STORE[type];
      const list = await bridge.getByKeys(storeName, ids);
      const rows = list.map((record) => ({
        kind: type,
        record_id: recordKeyOf(type, record),
        doc_id:record.docId || "",
        payload: record,
        updated_at_ms: stampOf(type, record) || Date.now(),
        deleted: false,
        updated_at: new Date().toISOString()
      })).filter((row) => row.record_id);
      await upsertRecords(rows);
    }
  }

  async function pushRecordDeletes(queue) {
    const rows = [];
    const now = Date.now();
    for (const [type, ids] of queue) {
      for (const id of ids) {
        rows.push({
          kind: type,
          record_id: id,
          payload: {},
          updated_at_ms: now,
          deleted: true,
          updated_at: new Date().toISOString()
        });
      }
    }
    await upsertRecords(rows);
  }

  async function pushCleared(keys) {
    const cloud = ensureCloud();
    const rows = [];
    const now = Date.now();
    for (const key of keys) {
      const [type, docId] = key.split(":");
      if (!KIND_STORE[type] || !docId) continue;
      const { data, error } = await cloud.database
        .from(TABLE_RECORDS)
        .select("record_id")
        .eq("kind", type)
        .eq("doc_id", docId)
        .eq("deleted", false);
      if (error) throw error;
      for (const row of Array.isArray(data) ? data : []) {
        rows.push({
          kind: type,
          record_id: row.record_id,
          doc_id: docId,
          payload: {},
          updated_at_ms: now,
          deleted: true,
          updated_at: new Date().toISOString()
        });
      }
    }
    await upsertRecords(rows);
  }

  async function pushPrefs() {
    const prefs = bridge.readPrefs();
    const savedAt = Date.now();
    const payload = {
      settings: prefs.settings,
      readingActivity: prefs.readingActivity,
      lastDocumentId: prefs.lastDocumentId || "",
      savedAt
    };
    await upsertRecords([{
      kind: "prefs",
      record_id: PREFS_ID,
      doc_id:"",
      payload,
      updated_at_ms: savedAt,
      deleted: false,
      updated_at: new Date().toISOString()
    }]);
    writeMeta({ prefsAt: savedAt });
  }

  async function flushQueues() {
    const snapshot = takeQueue();
    try {
      if (snapshot.docDeletes.length) await pushDocDeletes(snapshot.docDeletes);
      // 正文先于元数据，保证第一次上传就能带上内容版本
      for (const docId of snapshot.content) await pushDocContent(docId);
      for(const docId of snapshot.docs) if(!snapshot.content.includes(docId)) await pushDocMeta(docId);
      if (snapshot.cleared.length) await pushCleared(snapshot.cleared);
      if (snapshot.records.size) await pushRecords(snapshot.records);
      if (snapshot.recordDeletes.size) await pushRecordDeletes(snapshot.recordDeletes);
      if (snapshot.prefs) await pushPrefs();
    } catch (error) {
      restoreQueue(snapshot);
      throw error;
    }
  }

  /* ---------------- 拉取 ---------------- */

  async function applyRemoteDoc(row, changed) {
    const cloud = ensureCloud();
    const docId = row.doc_id;
    if(state.dirty.docDeletes.has(docId)) return;
    const local = await bridge.getDocument(docId).catch(() => null);

    if (row.deleted) {
      if (local) {
        await bridge.deleteDocumentCascade(docId,true);
        changed.push(docId);
      }
      dropDocMeta(docId);
      state.remoteDocs.delete(docId);
      return;
    }

    const remoteStamp = Number(row.updated_at_ms) || 0;
    const remoteVersion = Number(row.content_version) || 0;

    if (!local) {
      let content = null;
      try {
        content = await downloadJson(storagePath(docId, "doc"));
      } catch {
        // 正文还没传上去（另一台正在上传），下次同步再取
        return;
      }
      const record = {
        id: docId,
        title: row.title || "未命名文章",
        text: content.text || "",
        format: row.format || content.format || "txt",
        sourceHtml: content.sourceHtml || "",
        pdfLayout: Array.isArray(content.pdfLayout) ? content.pdfLayout : [],
        createdAt: Number(row.created_at_ms) || remoteStamp || Date.now(),
        updatedAt: remoteStamp || Date.now(),
        progress: Number(row.progress) || 0,
        lastOpenedAt: Number(row.last_opened_at_ms) || 0
      };
      if (Number(row.file_size) > 0) {
        try {
          const blob = await downloadBlob(storagePath(docId, "file"));
          await bridge.putRecord("documentFiles", {
            docId,
            format: record.format,
            fileName: row.file_name || `${record.title}.${record.format}`,
            mimeType: row.file_mime || blob.type || "application/octet-stream",
            blob
          });
        } catch {
          /* 原始文件缺失不影响阅读正文 */
        }
      }
      await bridge.putRecord("documents", record);
      setDocMeta(docId, {
        contentVersion: remoteVersion,
        contentHash: contentSignature(record),
        fileSig: Number(row.file_size) > 0 ? await currentFileSig(docId) : ""
      });
      state.remoteDocs.set(docId, row);
      changed.push(docId);
      return;
    }

    const localStamp = Number(local.updatedAt) || 0;
    const known = docMeta(docId) || {};

    if (remoteStamp > localStamp + 800) {
      const next = { ...local };
      let touched = false;

      if (remoteVersion !== Number(known.contentVersion || 0)) {
        try {
          const content = await downloadJson(storagePath(docId, "doc"));
          next.text = content.text || next.text;
          next.sourceHtml = content.sourceHtml || "";
          next.pdfLayout = Array.isArray(content.pdfLayout) ? content.pdfLayout : next.pdfLayout;
          setDocMeta(docId, {
            contentVersion: remoteVersion,
            contentHash: contentSignature(next),
            fileSig: known.fileSig || ""
          });
          touched = true;
        } catch {
          /* 正文暂时取不到，先同步元数据 */
        }
      }

      const mergedProgress = Math.max(Number(local.progress) || 0, Number(row.progress) || 0);
      if (row.title && row.title !== next.title) {
        next.title = row.title;
        touched = true;
      }
      if (Math.abs(mergedProgress - (Number(next.progress) || 0)) > 0.001) {
        next.progress = mergedProgress;
        touched = true;
      }
      next.lastOpenedAt = Math.max(Number(next.lastOpenedAt) || 0, Number(row.last_opened_at_ms) || 0);
      if (touched) {
        next.updatedAt = remoteStamp;
        await bridge.putRecord("documents", next);
        changed.push(docId);
      }
      state.remoteDocs.set(docId, row);
      return;
    }

    if (localStamp > remoteStamp + 800) {
      // 本机更新，稍后推上去
      state.dirty.docs.add(docId);
      if (remoteVersion !== Number(known.contentVersion || 0)) state.dirty.content.add(docId);
    }
    state.remoteDocs.set(docId, row);
  }

  async function currentFileSig(docId) {
    const file = await bridge.getDocumentFile(docId).catch(() => null);
    return fileSignature(file);
  }

  async function pullDocs() {
    const rows = await fetchRows(TABLE_DOCS);
    const changed = [];
    const remoteIds = new Set();

    for (const row of rows) {
      if (!row.doc_id) continue;
      remoteIds.add(row.doc_id);
      await applyRemoteDoc(row, changed);
    }

    const localDocs = await bridge.listDocuments();
    for (const doc of localDocs) {
      if (remoteIds.has(doc.id)) continue;
      // 云端没有这篇：本机新建的，排队上传
      state.dirty.content.add(doc.id);
    }

    if (changed.length) {
      await bridge.refresh({ libraryChanged: true, documentIds: changed }).catch(() => {});
    }
    return rows.length;
  }

  async function pullRecords() {
    const meta = readMeta();
    const since = Number(meta.pulledRecordsAt) || 0;
    const rows = await fetchRows(TABLE_RECORDS, since);
    if (!rows.length) return 0;

    let maxStamp = since;
    const grouped = new Map();
    let prefsRow = null;

    for (const row of rows) {
      maxStamp = Math.max(maxStamp, Number(row.updated_at_ms) || 0);
      if (row.kind === "prefs") {
        if (!prefsRow || Number(row.updated_at_ms) > Number(prefsRow.updated_at_ms)) prefsRow = row;
        continue;
      }
      if (!KIND_STORE[row.kind] || !row.record_id) continue;
      if (!grouped.has(row.kind)) grouped.set(row.kind, []);
      grouped.get(row.kind).push(row);
    }

    bridge.setApplying(true);
    try {
      for (const [kind, list] of grouped) {
        const storeName = KIND_STORE[kind];
        const localMap = new Map();
        for (let index = 0; index < list.length; index += 400) {
          const chunk = list.slice(index, index + 400);
          const localList = await bridge.getByKeys(storeName, chunk.map((row) => row.record_id));
          for (const record of localList) localMap.set(recordKeyOf(kind, record), record);
        }
        const writes = [];
        const removals = [];
        for (const row of list) {
          if(state.dirty.recordDeletes.get(kind)?.has(row.record_id) || state.dirty.docDeletes.has(row.doc_id) || state.dirty.cleared.has(kind+":"+row.doc_id)) continue;
          const local = localMap.get(row.record_id);
          const localStamp = stampOf(kind, local);
          if(row.deleted && local && state.dirty.records.get(kind)?.has(row.record_id) && localStamp>Number(row.updated_at_ms || 0)) continue;
          if (row.deleted) {
            if (local) removals.push(row.record_id);
            continue;
          }
          const remoteStamp = Number(row.updated_at_ms) || 0;
          if (!local || remoteStamp > localStamp) {
            const payload = row.payload && typeof row.payload === "object" ? row.payload : null;
            if (!payload) continue;
            if (!payload.docId && row.doc_id) payload.docId = row.doc_id;
            writes.push(payload);
          }
        }
        if (writes.length) await bridge.putRecords(storeName, writes);
        for (const key of removals) await bridge.deleteRecord(storeName, key).catch(() => {});
      }

      if(prefsRow?.payload && !state.dirty.prefs){
        const remotePrefsAt = Number(prefsRow.payload.savedAt) || Number(prefsRow.updated_at_ms) || 0;
        const localPrefsAt = Number(readMeta().prefsAt) || 0;
        if (remotePrefsAt > localPrefsAt + 800) {
          bridge.applyPrefs(prefsRow.payload);
          writeMeta({ prefsAt: remotePrefsAt });
        }
      }
    } finally {
      bridge.setApplying(false);
    }

    writeMeta({ pulledRecordsAt: maxStamp });
    if (grouped.size) {
      await bridge.refresh({
        libraryChanged: true,
        documentIds: [bridge.currentDocumentId()].filter(Boolean)
      }).catch(() => {});
    }
    return rows.length;
  }

  async function pullAll() {
    await pullDocs();
    await pullRecords();
  }

  /* ---------------- 同步入口 ---------------- */

  async function runSync({ reason = "auto" } = {}) {
    if(!state.user || !lib.active || userId()!==lib.account) return;
    if (state.busy) {
      state.pending = true;
      return;
    }
    if (bridge.isApplying?.()) return;
    state.busy = true;
    setStatus("syncing");
    try {
      if(!await lib.validate()) return;
      const ids=await readLog();
      if (reason !== "push") await pullAll();
      await flushQueues();
      if(!lib.active) return;
      await acknowledge(ids);
      state.retryDelay = 4000;
      writeMeta({ lastSyncedAt: Date.now(), userId: userId() });
      setStatus("idle");
    } catch (error) {
      setStatus("error", describeError(error));
      if (reason !== "manual") scheduleRetry();
    } finally {
      state.busy = false;
      renderUi();
      if (state.pending) {
        state.pending = false;
        schedulePush(500);
      }
    }
  }

  function syncNow({ silent = false } = {}) {
    if (!state.user) {
      openDialog();
      return;
    }
    if (!silent) bridge.toast("正在同步…");
    runSync({ reason: "manual" }).then(() => {
      if (silent) return;
      if (state.status === "idle") bridge.toast("同步完成");
      else if (state.status === "error") bridge.toast(state.message || "同步失败", 5000);
    });
  }

  /* ---------------- 登录 ---------------- */

  function setStatus(status, message = "") {
    state.status = status;
    if (status === "error") state.message = message || state.message;
    else if (status !== "syncing") state.message = message || "";
    renderUi();
  }

  function setError(message) {
    if (els.error) els.error.textContent = message || "";
  }

  function setForgotError(message) {
    if (els.forgotError) els.forgotError.textContent = message || "";
  }

  function setNewPasswordError(message) {
    if (els.newPasswordError) els.newPasswordError.textContent = message || "";
  }

  function showView(view) {
    state.view = view;
    setError("");
    setForgotError("");
    setNewPasswordError("");
    if (view === "forgot" && els.forgotSubmit) els.forgotSubmit.textContent = "发送重置邮件";
    renderUi();
    const target =
      view === "forgot" ? els.forgotEmail : view === "newpass" ? els.newPassword : els.email;
    if (target) setTimeout(() => target.focus(), 40);
  }

  async function requestPasswordReset() {
    const cloud = ensureCloud();
    if (!cloud) {
      setForgotError(state.message || "登录组件没加载成功，检查网络后刷新页面");
      return;
    }
    const email = String((els.forgotEmail && els.forgotEmail.value) || "").trim();
    if (!EMAIL_RE.test(email)) {
      setForgotError("请输入正确的邮箱地址");
      return;
    }
    setForgotError("");
    state.busy = true;
    renderUi();
    const result = await cloud.auth.resetPasswordForEmail(email, `${location.origin}${location.pathname}`);
    state.busy = false;
    renderUi();
    if (result && result.error) {
      setForgotError(describeError(result.error));
      return;
    }
    if (els.forgotSubmit) els.forgotSubmit.textContent = "已发送 · 再发一次";
    if (bridge && typeof bridge.toast === "function") {
      bridge.toast("重置邮件已发出，去收件箱（和垃圾箱）看看");
    }
  }

  async function submitNewPassword() {
    const cloud = ensureCloud();
    if (!cloud) {
      setNewPasswordError(state.message || "登录组件没加载成功，检查网络后刷新页面");
      return;
    }
    const password = String((els.newPassword && els.newPassword.value) || "");
    const repeat = String((els.newPassword2 && els.newPassword2.value) || "");
    if (password.length < 6) {
      setNewPasswordError("密码至少 6 位");
      return;
    }
    if (password !== repeat) {
      setNewPasswordError("两次输入的密码不一致");
      return;
    }
    setNewPasswordError("");
    state.busy = true;
    renderUi();
    const result = await cloud.auth.updatePassword(password);
    state.busy = false;
    if (result && result.error) {
      renderUi();
      setNewPasswordError(describeError(result.error));
      return;
    }
    if (els.newPassword) els.newPassword.value = "";
    if (els.newPassword2) els.newPassword2.value = "";
    const user = (result && result.data && result.data.user) || null;
    state.view = "login";
    if (user) state.user = { ...(state.user || {}), ...user };
    renderUi();
    closeDialog();
    if (bridge && typeof bridge.toast === "function") {
      bridge.toast("密码已更新，正在同步");
    }
    if (state.user) await enterSignedIn(user || state.user);
  }

  async function detectRecoveryLink(){
    const result=lib.recovery;
    if(!result) return false;
    state.view=result.ok?"newpass":"forgot";
    if(result.ok) state.user=result.user;
    openDialog();
    if(!result.ok) setForgotError("重置链接无效或已失效，请重新申请。");
    return true;
  }

  function renderUi() {
    if (!els.button) return;
    // recovery 会话已建立，但界面要停在"设置新密码"，不能直接显示已登录面板。
    const settingPassword = state.view === "newpass";
    const signedIn = Boolean(state.user);
    const showSignedIn = signedIn && !settingPassword;
    els.button.classList.toggle("is-signed-in", signedIn);
    els.button.classList.toggle("is-syncing", state.status === "syncing");
    if (els.buttonLabel) {
      els.buttonLabel.textContent = signedIn
        ? (state.status === "syncing" ? "同步中" : state.status === "error" ? "待同步" : "已同步")
        : "登录";
    }
    if (els.dialog) {
      if (els.signedOut) els.signedOut.hidden = showSignedIn;
      if (els.signedIn) els.signedIn.hidden = !showSignedIn;
      if (signedIn) {
        if (els.identity) els.identity.textContent = `已登录 · ${maskAccount(state.user)}`;
        if (els.meta) {
          const meta = readMeta();
          const parts = [formatSyncTime(meta.lastSyncedAt)];
          if (state.status === "error" && state.message) parts.push(state.message);
          els.meta.textContent = parts.join(" · ");
        }
      }
      if (els.loginForm) els.loginForm.hidden = showSignedIn || state.view !== "login";
      if (els.forgotPanel) els.forgotPanel.hidden = showSignedIn || state.view !== "forgot";
      if (els.newPasswordPanel) els.newPasswordPanel.hidden = !settingPassword;
      if (els.forgotSubmit) els.forgotSubmit.disabled = state.busy;
      if (els.newPasswordSubmit) els.newPasswordSubmit.disabled = state.busy;
      if (els.verify) {
        els.verify.disabled = state.busy;
        if (!state.busy) els.verify.textContent = state.mode === "signup" ? "注册并登录" : "登录";
      }
      if (els.switchMode) {
        els.switchMode.textContent = state.mode === "signup" ? "已经有账号？去登录" : "还没有账号？注册一个";
      }
      if (els.syncNow) els.syncNow.disabled = state.busy;
    }
  }

  async function ensureAvailable() {
    if (state.probed) return;
    state.probed = true;
    try {
      const cloud = ensureCloud();
      if (!cloud) {
        state.probed = false;
        setError(state.message || "登录组件没加载成功，检查网络后刷新页面");
        return;
      }
      const { error } = await cloud.database.from(TABLE_DOCS).select("doc_id").limit(1);
      // 未登录时行级权限会挡掉这次探测，属于正常现象，不当成故障。
      const detail = errorDetail(error);
      const anonymous = !error || /40[13]|no session|permission|row-level|unauthor|jwt/i.test(detail);
      if (!anonymous) throw error;
    } catch (error) {
      // 网络抖动不锁表单，只提示一次，下次打开弹窗再探测。
      state.probed = false;
      setError(describeError(error));
    }
    renderUi();
  }

  function openDialog() {
    if (!els.dialog) return;
    if (state.view !== "newpass") state.view = "login";
    setError("");
    renderUi();
    if (!els.dialog.open) els.dialog.showModal();
    if (!state.user) ensureAvailable();
  }

  function closeDialog() {
    if (els.dialog && els.dialog.open) els.dialog.close();
  }

  async function submitCredentials() {
    const cloud = ensureCloud();
    if (!cloud) {
      setError(state.message || "登录组件没加载成功，检查网络后刷新页面");
      return;
    }
    const email = String((els.email && els.email.value) || "").trim();
    const password = String((els.password && els.password.value) || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setError("请输入正确的邮箱地址");
      return;
    }
    if (password.length < 6) {
      setError("密码至少 6 位");
      return;
    }
    setError("");
    state.busy = true;
    renderUi();
    const mode = state.mode;
    const result = mode === "signup"
      ? await cloud.auth.signUp({ email, password })
      : await cloud.auth.signInWithPassword({ email, password });
    state.busy = false;
    renderUi();
    if (result && result.error) {
      setError(describeError(result.error));
      return;
    }
    const user = (result && result.data && result.data.user) || null;
    if (!user) {
      setError(mode === "signup" ? "注册成功，但需要先点邮件里的确认链接（或让站长关掉 Confirm email）" : "登录没有完成，请重试");
      return;
    }
    if (els.password) els.password.value = "";
    await enterSignedIn(user);
    closeDialog();
  }

  function toggleAuthMode() {
    state.mode = state.mode === "signup" ? "signin" : "signup";
    setError("");
    renderUi();
  }

  async function enterSignedIn(user) {
    if(!user?.id || !await lib.changeProfile(user)) return;
    state.user = user || {};
    writeMeta({ userId: userId() });
    setStatus("syncing");
    await runSync({ reason: "login" });
    const localDocs = await bridge.listDocuments().catch(() => []);
    if (localDocs.length) {
      bridge.toast(`已连接账号，${localDocs.length} 篇文档在同步`);
    } else {
      bridge.toast("已连接账号，云端文档会出现在文档库");
    }
  }

  async function signOut(){
    try {
      window.clearTimeout(state.timer);window.clearTimeout(state.retryTimer);
      const answer=await ensureCloud()?.auth.signOut();
      if(answer?.error) throw answer.error;
      state.user=null;
      await lib.changeProfile(null);
    } catch(error){bridge.toast("未能退出，请重试。"+describeError(error));}
  }

  function bindEvents() {
    els.button?.addEventListener("click", openDialog);
    els.close?.addEventListener("click", closeDialog);
    els.verify?.addEventListener("click", submitCredentials);
    els.switchMode?.addEventListener("click", toggleAuthMode);
    els.forgot?.addEventListener("click", () => showView("forgot"));
    els.forgotBack?.addEventListener("click", () => showView("login"));
    els.forgotSubmit?.addEventListener("click", requestPasswordReset);
    els.newPasswordSubmit?.addEventListener("click", submitNewPassword);
    els.forgotEmail?.addEventListener("input", () => setForgotError(""));
    els.forgotEmail?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") requestPasswordReset();
    });
    els.newPassword2?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") submitNewPassword();
    });
    els.syncNow?.addEventListener("click", () => syncNow());
    els.signOut?.addEventListener("click", signOut);
    els.password?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") submitCredentials();
    });
  }

  async function init() {
    bindEvents();
    renderUi();
    const cloud = ensureCloud();
    if (!cloud) return;
    try {
      if (await detectRecoveryLink()) {
        state.started = true;
        return;
      }
      const { data: session } = await cloud.auth.getSession();
      if (!session || !session.user) {
        if (readMeta().userId) setStatus("signed-out");
        state.started = true;
        return;
      }
      state.started = true;
      await enterSignedIn(session.user);
    } catch (error) {
      setStatus("error", describeError(error));
    }
  }

  window.CizheReaderSync = {
    wake:()=>schedulePush(),
    reloadQueue:(replace)=>{if(replace) takeQueue();schedulePush(300);},
    noteChange,
    syncNow,
    state,
    refresh: () => runSync({ reason: "manual" })
  };

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.user && !state.busy) {
      runSync({ reason: "auto" }).catch(() => {});
    }
  });

  window.addEventListener("online", () => {
    if (state.user) runSync({ reason: "auto" }).catch(() => {});
  });

  window.setTimeout(init, 900);
}).catch(window.CizheLibrary.problem);
