window.CizheLibrary.ready.then(lib=>{
  "use strict";
  const localStorage=lib.storage;
  const learn=window.CizheLearning;

  const API_CONFIG_KEY = "cizhe.deepseek.v1";
  const READER_SETTINGS_KEY = "cizhe.reader.settings.v1";
  const LOOKUP_CACHE_KEY = "cizhe.reader.lookups.v1";
  const LAST_DOCUMENT_KEY = "cizhe.reader.last-document.v1";
  const READING_ACTIVITY_KEY = "cizhe.reader.activity.v1";
  const DOCUMENT_STORE = "documents";
  const DOCUMENT_FILES_STORE = "documentFiles";
  const TRANSLATION_STORE = "translations";
  const QA_MESSAGES_STORE = "qaMessages";
  const ANNOTATION_STORE = "annotations";
  const SUMMARY_STORE = "summaries";
  const LAYOUT_TEMPLATE_STORE = "layoutTemplates";
  const MAX_TEXT_BYTES = 1.5 * 1024 * 1024;
  const MAX_PDF_BYTES = 40 * 1024 * 1024;
  const MAX_DOCX_BYTES = 20 * 1024 * 1024;
  const PDFJS_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";
  const PDF_WORKER_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
  const MAMMOTH_URL = "https://cdn.jsdelivr.net/npm/mammoth@1.9.0/mammoth.browser.min.js";

  // 与首页共用同一份配置（cizhe.deepseek.v1），所以协议表也要一致。
  // protocol: openai → /chat/completions + Bearer；anthropic → /messages + x-api-key。
  const API_PRESETS = {
    deepseek: {
      label: "DeepSeek",
      protocol: "openai",
      baseUrl: "https://api.deepseek.com",
      model: "deepseek-chat",
      keyPlaceholder: "sk-...",
      keyUrl: "https://platform.deepseek.com/api_keys",
      keyUrlTitle: "打开 DeepSeek 开放平台",
      keyUrlHint: "登录后创建或管理 API Key",
      hint: "OpenAI 兼容协议 · 支持余额查询 · 国内最稳"
    },
    openai: {
      label: "OpenAI",
      protocol: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-5-mini",
      keyPlaceholder: "sk-proj-...",
      keyUrl: "https://platform.openai.com/api-keys",
      keyUrlTitle: "打开 OpenAI 平台",
      keyUrlHint: "创建 API Key，并确认账户有余额",
      hint: "OpenAI 兼容协议 · GPT-5 之后部分模型会自动换用 max_completion_tokens"
    },
    anthropic: {
      label: "Claude",
      protocol: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      model: "claude-haiku-5-5",
      keyPlaceholder: "sk-ant-api03-...",
      keyUrl: "https://console.anthropic.com/settings/keys",
      keyUrlTitle: "打开 Claude Console",
      keyUrlHint: "创建 API Key，并给账户充值",
      hint: "Claude Messages 协议 · 已带浏览器直连请求头"
    },
    gemini: {
      label: "Gemini",
      protocol: "openai",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-3.8-flash",
      keyPlaceholder: "AIza...",
      keyUrl: "https://aistudio.google.com/app/apikey",
      keyUrlTitle: "打开 Google AI Studio",
      keyUrlHint: "用 Google 账号创建 API Key",
      hint: "OpenAI 兼容协议 · 密钥是 AI Studio 的 AIza… 密钥"
    },
    moonshot: {
      label: "Moonshot",
      protocol: "openai",
      baseUrl: "https://api.moonshot.cn/v1",
      model: "moonshot-v1-8k",
      keyPlaceholder: "sk-...",
      keyUrl: "https://platform.moonshot.cn/console/api-keys",
      keyUrlTitle: "打开 Moonshot 开放平台",
      keyUrlHint: "登录后创建 API Key",
      hint: "OpenAI 兼容协议 · Kimi 的官方接口"
    },
    custom: {
      label: "自定义接口",
      protocol: "openai",
      baseUrl: "",
      model: "",
      keyPlaceholder: "sk-...（代理可留空）",
      keyUrl: "",
      keyUrlTitle: "",
      keyUrlHint: "",
      hint: "OpenAI 兼容协议 · 填任意 /chat/completions 地址"
    }
  };

  function apiProvider(preset) {
    return API_PRESETS[preset] || API_PRESETS.custom;
  }

  // 只用来在填错平台密钥时提醒一句，不阻止保存。
  const API_KEY_PREFIXES = {
    deepseek: "sk-",
    openai: "sk-",
    anthropic: "sk-ant-",
    gemini: "AIza",
    moonshot: "sk-",
    custom: ""
  };

  // 只用于输入框的下拉提示，用户仍然可以自己填任意模型名。
  const API_MODEL_HINTS = {
    deepseek: ["deepseek-chat", "deepseek-reasoner"],
    openai: ["gpt-6-luna", "gpt-5-mini", "gpt-5-nano", "gpt-5.1", "gpt-4o-mini"],
    anthropic: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-1"],
    gemini: ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-4-hydrogen"],
    moonshot: ["moonshot-v1-8k", "moonshot-v1-32k", "kimi-latest"],
    custom: []
  };

  function providerLabel(preset) {
    return apiProvider(preset).label;
  }

  const state = {
    api: loadApiConfig(),
    settings: loadReaderSettings(),
    lookups: loadLookupCache(),
    lookupPhonetic: "",
    document: null,
    blocks: [],
    outline: [],
    outlineModelRunning: false,
    outlineFullRunning: false,
    outlineFullAbort: null,
    outlineNoteDocId: null,
    translations: new Map(),
    annotations: new Map(),
    qaMessages: [],
    qaSelection: null,
    selected: null,
    result: null,
    lookupBusy: false,
    lookupAbort: null,
    lookupRequestId: 0,
    // 从选区批量挑词：一次模型调用 + 一份可勾选的候选表
    pickBusy: false,
    pickAbort: null,
    pickCandidates: [],
    pickText: "",
    pickBlockId: "",
    dbPromise: null,
    saveTimer: 0,
    toastTimer: 0,
    progressFrame: 0,
    // 上一次选择的文件：解析出空文本时用它做「重试导入」，不用再翻文件夹
    lastImportFile: null,
    translationRunning: false,
    translationAbort: null,
    // 上一次翻译是怎么停的（出错 / 用户停止）。finally 里会重算状态栏，
    // 不记下来就会被冲成「尚未翻译」，用户以为白翻了一场。
    translationNotice: null,
    qaStreaming: false,
    qaAbort: null,
    pendingAnnotationSelection: null,
    editingAnnotation: null,
    annotationColor: "yellow",
    searchTimer: 0,
    resizeTimer: 0,
    summary: null,
    summaryRunning: false,
    summaryAbort: null,
    libraryQuery: "",
    libraryDocuments: [],
    leftPanelVisible: true,
    rightPanelVisible: true,
    pdfDocument: null,
    pdfLoadingPromise: null,
    pdfBlockImageCache: new Map(),
    pdfPreviewObserver: null,
    pdfSourceScroll: null,
    pdfTranslationScroll: null,
    pdfSyncFrame: 0,
    pdfReadingAnchor: null,
    pdfScrollOrigin: "source",
    pdfProgrammatic: { side: null, until: 0 },
    pdfPendingSourceBlock: null,
    splitOriginalDocId: null,
    pdfUnavailable: false,
    splitSyncGuard: 0,
    splitSyncFrame: 0,
    linkedSentenceHighlight: null,
    syncApplying: false,
    surgery: false,
    surgeryBusy: false,
    surgeryTarget: null,
    regionDraft: null,
    regionBusy: false,
    regionPageRender: 0,
    regionDrawing: null,
    regionSelectedId: null,
    // 落在「不翻」框里的段落，翻译时整段跳过（表格、公式、参考文献）
    skipBlockIds: new Set()
  };

  let pdfjsPromise = null;
  let mammothPromise = null;

  const elements = {
    documentTitle: document.querySelector("#documentTitle"),
    libraryView: document.querySelector("#libraryView"),
    readerLayout: document.querySelector("#readerLayout"),
    libraryImportButton: document.querySelector("#libraryImportButton"),
    libraryEmptyImportButton: document.querySelector("#libraryEmptyImportButton"),
    libraryDocumentCount: document.querySelector("#libraryDocumentCount"),
    libraryWordCount: document.querySelector("#libraryWordCount"),
    libraryProgress: document.querySelector("#libraryProgress"),
    libraryAnnotationCount: document.querySelector("#libraryAnnotationCount"),
    libraryTodayCount: document.querySelector("#libraryTodayCount"),
    libraryVocabularySummary: document.querySelector("#libraryVocabularySummary"),
    librarySearchInput: document.querySelector("#librarySearchInput"),
    libraryDocumentGrid: document.querySelector("#libraryDocumentGrid"),
    libraryEmpty: document.querySelector("#libraryEmpty"),
    openDataManagementButton: document.querySelector("#openDataManagementButton"),
    welcomeView: document.querySelector("#welcomeView"),
    documentView: document.querySelector("#documentView"),
    articleTitle: document.querySelector("#articleTitle"),
    articleFormat: document.querySelector("#articleFormat"),
    articleWordCount: document.querySelector("#articleWordCount"),
    articleSavedAt: document.querySelector("#articleSavedAt"),
    documentBlocks: document.querySelector("#documentBlocks"),
    splitReader: document.querySelector("#splitReader"),
    pdfPairedView: document.querySelector("#pdfPairedView"),
    splitOriginalContent: document.querySelector("#splitOriginalContent"),
    splitTranslationContent: document.querySelector("#splitTranslationContent"),
    translationModeControl: document.querySelector("#translationModeControl"),
    translateDocumentButton: document.querySelector("#translateDocumentButton"),
    reparsePdfButton: document.querySelector("#reparsePdfButton"),
    surgeryButton: document.querySelector("#surgeryButton"),
    surgeryBar: document.querySelector("#surgeryBar"),
    surgeryHint: document.querySelector("#surgeryHint"),
    surgeryRestoreButton: document.querySelector("#surgeryRestoreButton"),
    surgeryDoneButton: document.querySelector("#surgeryDoneButton"),
    surgeryMenu: document.querySelector("#surgeryMenu"),
    surgeryMenuNote: document.querySelector("#surgeryMenuNote"),
    regionButton: document.querySelector("#regionButton"),
    regionEditor: document.querySelector("#regionEditor"),
    regionStage: document.querySelector("#regionStage"),
    regionCanvasWrap: document.querySelector("#regionCanvasWrap"),
    regionCanvas: document.querySelector("#regionCanvas"),
    regionOverlay: document.querySelector("#regionOverlay"),
    regionMode: document.querySelector("#regionMode"),
    regionHint: document.querySelector("#regionHint"),
    regionPageLabel: document.querySelector("#regionPageLabel"),
    regionPrevButton: document.querySelector("#regionPrevButton"),
    regionNextButton: document.querySelector("#regionNextButton"),
    regionSelection: document.querySelector("#regionSelection"),
    regionSelectionLabel: document.querySelector("#regionSelectionLabel"),
    regionCount: document.querySelector("#regionCount"),
    regionClearButton: document.querySelector("#regionClearButton"),
    regionResetButton: document.querySelector("#regionResetButton"),
    regionCancelButton: document.querySelector("#regionCancelButton"),
    regionApplyButton: document.querySelector("#regionApplyButton"),
    layoutTemplateNote: document.querySelector("#layoutTemplateNote"),
    layoutTemplateNoteText: document.querySelector("#layoutTemplateNoteText"),
    layoutTemplateUndoButton: document.querySelector("#layoutTemplateUndoButton"),
    layoutTemplateDismissButton: document.querySelector("#layoutTemplateDismissButton"),
    layoutTemplatesButton: document.querySelector("#layoutTemplatesButton"),
    layoutTemplatesDialog: document.querySelector("#layoutTemplatesDialog"),
    layoutTemplateList: document.querySelector("#layoutTemplateList"),
    layoutTemplateEmpty: document.querySelector("#layoutTemplateEmpty"),
    stopTranslationButton: document.querySelector("#stopTranslationButton"),
    translationStatus: document.querySelector("#translationStatus"),
    summaryButton: document.querySelector("#summaryButton"),
    readingProgressBar: document.querySelector("#readingProgressBar"),
    outlinePanel: document.querySelector("#outlinePanel"),
    leftPanelResizer: document.querySelector("#leftPanelResizer"),
    sidebarTabs: document.querySelector("#sidebarTabs"),
    outlineTabPane: document.querySelector("#outlineTabPane"),
    annotationsTabPane: document.querySelector("#annotationsTabPane"),
    annotationTabCount: document.querySelector("#annotationTabCount"),
    annotationCount: document.querySelector("#annotationCount"),
    annotationList: document.querySelector("#annotationList"),
    exportAnnotationsButton: document.querySelector("#exportAnnotationsButton"),
    outlineList: document.querySelector("#outlineList"),
    outlineModel: document.querySelector("#outlineModel"),
    outlineModelButton: document.querySelector("#outlineModelButton"),
    outlineModelNote: document.querySelector("#outlineModelNote"),
    outlineModelReask: document.querySelector("#outlineModelReask"),
    outlineModelUndo: document.querySelector("#outlineModelUndo"),
    outlineFullButton: document.querySelector("#outlineFullButton"),
    outlineFullReask: document.querySelector("#outlineFullReask"),
    outlineButton: document.querySelector("#outlineButton"),
    qaButton: document.querySelector("#qaButton"),
    searchButton: document.querySelector("#searchButton"),
    closeOutlineButton: document.querySelector("#closeOutlineButton"),
    fileInput: document.querySelector("#fileInput"),
    dropZone: document.querySelector("#dropZone"),
    chooseFileButton: document.querySelector("#chooseFileButton"),
    importProgress: document.querySelector("#importProgress"),
    importProgressTitle: document.querySelector("#importProgressTitle"),
    importProgressValue: document.querySelector("#importProgressValue"),
    importProgressBar: document.querySelector("#importProgressBar"),
    importProgressDetail: document.querySelector("#importProgressDetail"),
    importRetryButton: document.querySelector("#importRetryButton"),
    documentTitleInput: document.querySelector("#documentTitleInput"),
    pasteInput: document.querySelector("#pasteInput"),
    openPasteButton: document.querySelector("#openPasteButton"),
    documentsButton: document.querySelector("#documentsButton"),
    documentsDialog: document.querySelector("#documentsDialog"),
    documentLibrary: document.querySelector("#documentLibrary"),
    newDocumentButton: document.querySelector("#newDocumentButton"),
    endImportButton: document.querySelector("#endImportButton"),
    readingSettingsButton: document.querySelector("#readingSettingsButton"),
    readingSettingsDialog: document.querySelector("#readingSettingsDialog"),
    fontSizeRange: document.querySelector("#fontSizeRange"),
    fontSizeValue: document.querySelector("#fontSizeValue"),
    lineHeightRange: document.querySelector("#lineHeightRange"),
    lineHeightValue: document.querySelector("#lineHeightValue"),
    contentWidthRange: document.querySelector("#contentWidthRange"),
    contentWidthValue: document.querySelector("#contentWidthValue"),
    autoContentWidth: document.querySelector("#autoContentWidth"),
    resetReadingSettingsButton: document.querySelector("#resetReadingSettingsButton"),
    themeButton: document.querySelector("#themeButton"),
    lookupPanel: document.querySelector("#lookupPanel"),
    rightPanelResizer: document.querySelector("#rightPanelResizer"),
    lookupSheetHandle: document.querySelector("#lookupSheetHandle"),
    lookupEmpty: document.querySelector("#lookupEmpty"),
    lookupContent: document.querySelector("#lookupContent"),
    readerPanelTabs: document.querySelector("#readerPanelTabs"),
    hideRightPanelButton: document.querySelector("#hideRightPanelButton"),
    lookupPane: document.querySelector("#lookupPane"),
    qaPane: document.querySelector("#qaPane"),
    summaryPane: document.querySelector("#summaryPane"),
    lookupTerm: document.querySelector("#lookupTerm"),
    lookupPhonetic: document.querySelector("#lookupPhonetic"),
    lookupSpeakButton: document.querySelector("#lookupSpeakButton"),
    lookupContext: document.querySelector("#lookupContext"),
    closeLookupButton: document.querySelector("#closeLookupButton"),
    openApiFromEmptyButton: document.querySelector("#openApiFromEmptyButton"),
    configureApiButton: document.querySelector("#configureApiButton"),
    apiStateCard: document.querySelector("#apiStateCard"),
    apiStateTitle: document.querySelector("#apiStateTitle"),
    apiStateText: document.querySelector("#apiStateText"),
    generateWordButton: document.querySelector("#generateWordButton"),
    wordResult: document.querySelector("#wordResult"),
    resultMeaning: document.querySelector("#resultMeaning"),
    resultExample: document.querySelector("#resultExample"),
    resultExampleZh: document.querySelector("#resultExampleZh"),
    regenerateButton: document.querySelector("#regenerateButton"),
    addWordButton: document.querySelector("#addWordButton"),
    qaMessages: document.querySelector("#qaMessages"),
    qaEmpty: document.querySelector("#qaEmpty"),
    qaSelectionChip: document.querySelector("#qaSelectionChip"),
    qaSelectionText: document.querySelector("#qaSelectionText"),
    clearQaSelectionButton: document.querySelector("#clearQaSelectionButton"),
    qaForm: document.querySelector("#qaForm"),
    qaInput: document.querySelector("#qaInput"),
    qaModelHint: document.querySelector("#qaModelHint"),
    askQaButton: document.querySelector("#askQaButton"),
    stopQaButton: document.querySelector("#stopQaButton"),
    clearQaHistoryButton: document.querySelector("#clearQaHistoryButton"),
    generateSummaryButton: document.querySelector("#generateSummaryButton"),
    summaryRunning: document.querySelector("#summaryRunning"),
    summaryRunningTitle: document.querySelector("#summaryRunningTitle"),
    summaryRunningDetail: document.querySelector("#summaryRunningDetail"),
    stopSummaryButton: document.querySelector("#stopSummaryButton"),
    summaryStatus: document.querySelector("#summaryStatus"),
    summaryEmpty: document.querySelector("#summaryEmpty"),
    summaryContent: document.querySelector("#summaryContent"),
    summaryOverview: document.querySelector("#summaryOverview"),
    summaryKeyPoints: document.querySelector("#summaryKeyPoints"),
    summarySections: document.querySelector("#summarySections"),
    summaryTerms: document.querySelector("#summaryTerms"),
    selectionToolbar: document.querySelector("#selectionToolbar"),
    lookupSelectionButton: document.querySelector("#lookupSelectionButton"),
    translateSelectionButton: document.querySelector("#translateSelectionButton"),
    askSelectionButton: document.querySelector("#askSelectionButton"),
    highlightSelectionButton: document.querySelector("#highlightSelectionButton"),
    noteSelectionButton: document.querySelector("#noteSelectionButton"),
    pickDialog: document.querySelector("#pickDialog"),
    pickCloseButton: document.querySelector("#pickCloseButton"),
    pickCancelButton: document.querySelector("#pickCancelButton"),
    pickAddButton: document.querySelector("#pickAddButton"),
    pickSource: document.querySelector("#pickSource"),
    pickStatus: document.querySelector("#pickStatus"),
    pickList: document.querySelector("#pickList"),
    pickTag: document.querySelector("#pickTag"),
    annotationDialog: document.querySelector("#annotationDialog"),
    annotationForm: document.querySelector("#annotationForm"),
    annotationDialogTitle: document.querySelector("#annotationDialogTitle"),
    annotationQuote: document.querySelector("#annotationQuote"),
    annotationColors: document.querySelector("#annotationColors"),
    annotationNote: document.querySelector("#annotationNote"),
    deleteAnnotationButton: document.querySelector("#deleteAnnotationButton"),
    searchDialog: document.querySelector("#searchDialog"),
    searchInput: document.querySelector("#searchInput"),
    searchStatus: document.querySelector("#searchStatus"),
    searchResults: document.querySelector("#searchResults"),
    dataDialog: document.querySelector("#dataDialog"),
    dataDocumentCount: document.querySelector("#dataDocumentCount"),
    dataWordCount: document.querySelector("#dataWordCount"),
    dataAnnotationCount: document.querySelector("#dataAnnotationCount"),
    dataTranslationCount: document.querySelector("#dataTranslationCount"),
    exportFullBackupButton: document.querySelector("#exportFullBackupButton"),
    importFullBackupButton: document.querySelector("#importFullBackupButton"),
    fullBackupInput: document.querySelector("#fullBackupInput"),
    dataStatus: document.querySelector("#dataStatus"),
    apiDialog: document.querySelector("#apiDialog"),
    apiForm: document.querySelector("#apiForm"),
    apiPreset: document.querySelector("#apiPreset"),
    apiBaseUrl: document.querySelector("#apiBaseUrl"),
    apiBaseUrlGroup: document.querySelector("#apiBaseUrlGroup"),
    apiPlatformLink: document.querySelector("#apiPlatformLink"),
    apiPlatformTitle: document.querySelector("#apiPlatformTitle"),
    apiPlatformHint: document.querySelector("#apiPlatformHint"),
    apiPresetHint: document.querySelector("#apiPresetHint"),
    apiModel: document.querySelector("#apiModel"),
    apiModelOptions: document.querySelector("#apiModelOptions"),
    apiKey: document.querySelector("#apiKey"),
    apiKeyHint: document.querySelector("#apiKeyHint"),
    apiSaveKey: document.querySelector("#apiSaveKey"),
    apiTestStatus: document.querySelector("#apiTestStatus"),
    testApiButton: document.querySelector("#testApiButton"),
    toast: document.querySelector("#toast")
  };

  function makeId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  // 把本地改动通知给同步层（reader/sync.js）。同步层不存在或正在写入远端数据时直接跳过，
  // 任何异常都不允许影响本地保存。
  function notifySync(kind, payload) {
    if (state.syncApplying) return;
    const host = window.CizheReaderSync;
    if (!host || typeof host.noteChange !== "function") return;
    try {
      host.noteChange(kind, payload || {});
    } catch {
      /* 同步是附加能力，失败不能中断阅读 */
    }
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function loadJson(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key) || "") ?? fallback;
    } catch {
      return fallback;
    }
  }

  function loadApiConfig() {
    const stored = {
      preset: "deepseek",
      baseUrl: API_PRESETS.deepseek.baseUrl,
      model: API_PRESETS.deepseek.model,
      apiKey: "",
      saveKey:false,
      ...loadJson(API_CONFIG_KEY, {})
    };
    // 与首页保持一致：不认识的预设回落，避免协议判断走到 custom 而界面还显示旧值。
    if (!API_PRESETS[stored.preset]) stored.preset = "deepseek";
    if (!String(stored.baseUrl || "").trim()) stored.baseUrl = API_PRESETS[stored.preset].baseUrl;
    return stored;
  }

  // 第一次进阅读器时跟随生词卡的主题，避免从夜间卡片跳进来先撞上一片白。
  function preferredReaderTheme() {
    try {
      const shared = JSON.parse(localStorage.getItem("cizhe.settings.v1") || "{}");
      if (shared.theme === "night" || shared.theme === "black") return "dark";
      if (shared.theme === "system") {
        const darkChoice = shared.systemDark === "black" ? "black" : "night";
        const lightChoice = shared.systemLight === "plain" ? "plain" : "paper";
        const resolved = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
          ? darkChoice
          : lightChoice;
        return resolved === "night" || resolved === "black" ? "dark" : "light";
      }
      return "light";
    } catch (error) {
      return "light";
    }
  }

  function loadReaderSettings() {
    const stored = loadJson(READER_SETTINGS_KEY, {});
    const settings = {
      fontSize: 19,
      lineHeight: 1.85,
      contentWidth: 720,
      contentWidthMode: "auto",
      leftPanelWidth: 220,
      rightPanelWidth: 360,
      theme: "light",
      translationMode: "original",
      ...stored
    };
    if (!stored || (stored.theme !== "dark" && stored.theme !== "light")) settings.theme = preferredReaderTheme();
    return settings;
  }

  function loadLookupCache() {
    const cache = loadJson(LOOKUP_CACHE_KEY, {});
    return cache && typeof cache === "object" && !Array.isArray(cache) ? cache : {};
  }

  function saveApiConfig() {
    localStorage.setItem(API_CONFIG_KEY, JSON.stringify({
      preset: state.api.preset,
      baseUrl: state.api.baseUrl,
      model: state.api.model,
      apiKey: state.api.saveKey ? state.api.apiKey : "",
      saveKey: Boolean(state.api.saveKey)
    }));
  }

  function saveReaderSettings() {
    localStorage.setItem(READER_SETTINGS_KEY, JSON.stringify(state.settings));
    notifySync("prefs");
  }

  function saveLookupCache() {
    const entries = Object.entries(state.lookups)
      .sort((a, b) => (b[1].createdAt || 0) - (a[1].createdAt || 0))
      .slice(0, 300);
    state.lookups = Object.fromEntries(entries);
    localStorage.setItem(LOOKUP_CACHE_KEY, JSON.stringify(state.lookups));
  }

  function isApiConfigured() {
    const hasConnection = Boolean(state.api.baseUrl?.trim() && state.api.model?.trim());
    return hasConnection && (state.api.preset === "custom" || Boolean(state.api.apiKey?.trim()));
  }

  function applyReaderSettings() {
    const root = document.documentElement;
    root.dataset.theme = state.settings.theme;
    root.style.setProperty("--reader-font-size", `${state.settings.fontSize}px`);
    root.style.setProperty("--reader-line-height", state.settings.lineHeight);
    root.style.setProperty(
      "--reader-width",
      state.settings.contentWidthMode === "auto" ? "none" : `${state.settings.contentWidth}px`
    );
    root.style.setProperty("--left-panel-width", `${state.settings.leftPanelWidth}px`);
    root.style.setProperty("--right-panel-width", `${state.settings.rightPanelWidth}px`);
    elements.fontSizeRange.value = state.settings.fontSize;
    elements.lineHeightRange.value = state.settings.lineHeight;
    elements.contentWidthRange.value = state.settings.contentWidth;
    elements.autoContentWidth.checked = state.settings.contentWidthMode !== "fixed";
    elements.contentWidthRange.disabled = state.settings.contentWidthMode !== "fixed";
    elements.fontSizeValue.textContent = `${state.settings.fontSize}px`;
    elements.lineHeightValue.textContent = Number(state.settings.lineHeight).toFixed(2);
    elements.contentWidthValue.textContent = state.settings.contentWidthMode === "auto"
      ? "自动"
      : `${state.settings.contentWidth}px`;
  }

  function showToast(message, duration = 3200) {
    clearTimeout(state.toastTimer);
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    state.toastTimer = window.setTimeout(() => {
      elements.toast.classList.remove("is-visible");
    }, duration);
  }

  async function openDatabase(){return lib.db;}
  function logChange(tx,kind,payload) {
    if(!lib.account || state.syncApplying) return;
    tx.objectStore(lib.LOG).add({kind,payload});
  }

  async function saveDocument(documentRecord) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([DOCUMENT_STORE,lib.LOG], "readwrite");
      logChange(transaction,"doc", { docId: documentRecord.id });
      transaction.objectStore(DOCUMENT_STORE).put(documentRecord);
      transaction.oncomplete = () => {
        window.CizheReaderSync?.wake();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function getDocument(id) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(DOCUMENT_STORE, "readonly")
        .objectStore(DOCUMENT_STORE)
        .get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async function saveDocumentFile(fileRecord) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([DOCUMENT_FILES_STORE,lib.LOG], "readwrite");
      logChange(transaction,"doc-file", { docId: fileRecord.docId });
      transaction.objectStore(DOCUMENT_FILES_STORE).put(fileRecord);
      transaction.oncomplete = () => {
        window.CizheReaderSync?.wake();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function getDocumentFile(docId) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(DOCUMENT_FILES_STORE, "readonly")
        .objectStore(DOCUMENT_FILES_STORE)
        .get(docId);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async function getAllRecords(storeName) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(storeName, "readonly")
        .objectStore(storeName)
        .getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async function listDocuments() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(DOCUMENT_STORE, "readonly")
        .objectStore(DOCUMENT_STORE)
        .getAll();
      request.onsuccess = () => {
        resolve((request.result || []).sort((a, b) => b.updatedAt - a.updatedAt));
      };
      request.onerror = () => reject(request.error);
    });
  }

  async function listLayoutTemplates() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(LAYOUT_TEMPLATE_STORE, "readonly")
        .objectStore(LAYOUT_TEMPLATE_STORE)
        .getAll();
      request.onsuccess = () => {
        resolve((request.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
      };
      request.onerror = () => reject(request.error);
    });
  }

  async function saveLayoutTemplateRecord(template) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(LAYOUT_TEMPLATE_STORE, "readwrite");
      transaction.objectStore(LAYOUT_TEMPLATE_STORE).put(template);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function deleteLayoutTemplateRecord(id) {
    if (!id) return;
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(LAYOUT_TEMPLATE_STORE, "readwrite");
      transaction.objectStore(LAYOUT_TEMPLATE_STORE).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function getTranslations(docId) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(TRANSLATION_STORE, "readonly")
        .objectStore(TRANSLATION_STORE)
        .index("docId")
        .getAll(docId);
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async function saveTranslation(translation) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([TRANSLATION_STORE,lib.LOG], "readwrite");
      logChange(transaction,"record", { type: "translation", id: translation.key, docId: translation.docId });
      transaction.objectStore(TRANSLATION_STORE).put(translation);
      transaction.oncomplete = () => {
        window.CizheReaderSync?.wake();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function getQaMessages(docId) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(QA_MESSAGES_STORE, "readonly")
        .objectStore(QA_MESSAGES_STORE)
        .index("docId")
        .getAll(docId);
      request.onsuccess = () => resolve(
        (request.result || []).sort((a, b) => a.createdAt - b.createdAt)
      );
      request.onerror = () => reject(request.error);
    });
  }

  async function saveQaMessage(message) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([QA_MESSAGES_STORE,lib.LOG], "readwrite");
      logChange(transaction,"record", { type: "qa", id: message.id, docId: message.docId });
      transaction.objectStore(QA_MESSAGES_STORE).put(message);
      transaction.oncomplete = () => {
        window.CizheReaderSync?.wake();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function clearQaMessages(docId) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([QA_MESSAGES_STORE,lib.LOG], "readwrite");
      logChange(transaction,"records-cleared", { type: "qa", docId });
      const store = transaction.objectStore(QA_MESSAGES_STORE);
      const request = store.index("docId").openCursor(IDBKeyRange.only(docId));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        cursor.delete();
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => {
        window.CizheReaderSync?.wake();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function getAnnotations(docId) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(ANNOTATION_STORE, "readonly")
        .objectStore(ANNOTATION_STORE)
        .index("docId")
        .getAll(docId);
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async function getAllAnnotations() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(ANNOTATION_STORE, "readonly")
        .objectStore(ANNOTATION_STORE)
        .getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async function saveAnnotation(annotation) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([ANNOTATION_STORE,lib.LOG], "readwrite");
      logChange(transaction,"record", { type: "annotation", id: annotation.id, docId: annotation.docId });
      transaction.objectStore(ANNOTATION_STORE).put(annotation);
      transaction.oncomplete = () => {
        window.CizheReaderSync?.wake();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function deleteAnnotationRecord(id) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([ANNOTATION_STORE,lib.LOG], "readwrite");
      logChange(transaction,"record-delete", { type: "annotation", id });
      transaction.objectStore(ANNOTATION_STORE).delete(id);
      transaction.oncomplete = () => {
        window.CizheReaderSync?.wake();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function getSummaryRecords(docId) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(SUMMARY_STORE, "readonly")
        .objectStore(SUMMARY_STORE)
        .index("docId")
        .getAll(docId);
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async function getAllSummaries() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(SUMMARY_STORE, "readonly")
        .objectStore(SUMMARY_STORE)
        .getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async function saveSummaryRecord(summary) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([SUMMARY_STORE,lib.LOG], "readwrite");
      logChange(transaction,"record", { type: "summary", id: summary.key, docId: summary.docId });
      transaction.objectStore(SUMMARY_STORE).put(summary);
      transaction.oncomplete = () => {
        window.CizheReaderSync?.wake();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function deleteDocumentCascade(docId,remote=false) {
    const db = await openDatabase();
    const stores = [
      DOCUMENT_STORE,
      DOCUMENT_FILES_STORE,
      ANNOTATION_STORE,
      TRANSLATION_STORE,
      QA_MESSAGES_STORE,
      SUMMARY_STORE
    ];
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([...stores,lib.LOG], "readwrite");
      if(!remote) logChange(transaction,"doc-delete", { docId });
      transaction.objectStore(DOCUMENT_STORE).delete(docId);
      transaction.objectStore(DOCUMENT_FILES_STORE).delete(docId);
      for (const storeName of stores.slice(1).filter((name) => name !== DOCUMENT_FILES_STORE)) {
        const store = transaction.objectStore(storeName);
        const cursorRequest = store.index("docId").openCursor(IDBKeyRange.only(docId));
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor) return;
          cursor.delete();
          cursor.continue();
        };
      }
      transaction.oncomplete = () => {
        window.CizheReaderSync?.wake();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  function detectFormat(fileName, text) {
    if (/\.(md|markdown)$/i.test(fileName)) return "md";
    if (/\.txt$/i.test(fileName)) return "txt";
    if (/\.pdf$/i.test(fileName)) return "pdf";
    if (/\.docx$/i.test(fileName)) return "docx";
    return /^(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```)/m.test(text) ? "md" : "txt";
  }

  function formatLabel(format) {
    return {
      pdf: "PDF",
      docx: "DOCX",
      md: "MARKDOWN",
      txt: "TEXT"
    }[format] || "TEXT";
  }

  function hashText(text) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function compactReaderText(text) {
    return String(text || "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s\u00ad]+/g, "");
  }

  function textSimilarity(left, right) {
    const a = Array.from(compactReaderText(left));
    const b = Array.from(compactReaderText(right));
    if (!a.length && !b.length) return 1;
    if (!a.length || !b.length) return 0;
    if (a.length * b.length > 4000000) {
      return a.join("").slice(0, 500) === b.join("").slice(0, 500) ? 0.6 : 0;
    }
    let previous = new Uint16Array(b.length + 1);
    let next = new Uint16Array(b.length + 1);
    for (let i = 0; i < a.length; i += 1) {
      for (let j = 0; j < b.length; j += 1) {
        next[j + 1] = a[i] === b[j]
          ? previous[j] + 1
          : Math.max(previous[j + 1], next[j]);
      }
      [previous, next] = [next, previous];
    }
    return previous[b.length] / Math.max(a.length, b.length);
  }

  function compactTextMap(text) {
    const chars = [];
    const starts = [];
    const ends = [];
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      if (/\s/.test(char) || char === "\u00ad") continue;
      const normalized = char.normalize("NFKC").toLowerCase();
      for (let offset = 0; offset < normalized.length; offset += 1) {
        chars.push(normalized[offset]);
        starts.push(index);
        ends.push(index + 1);
      }
    }
    return { chars, starts, ends };
  }

  function alignSentenceAnchors(source, sentences) {
    const original = compactTextMap(source);
    const compact = original.chars.join("");
    let cursor = 0;
    return sentences.map((sentence) => {
      const needle = compactReaderText(sentence.source);
      let start = needle ? compact.indexOf(needle, cursor) : -1;
      if (start < 0 && needle) {
        start = compact.indexOf(needle);
        if (compact.indexOf(needle, start + 1) >= 0) start = -1;
      }
      if (start < 0) return { ...sentence, start: null, end: null };
      const end = start + needle.length;
      cursor = end;
      return {
        ...sentence,
        start,
        end,
        anchor: source.slice(original.starts[start], original.ends[end - 1])
      };
    });
  }

  function applyPdfBlockLayouts(blocks, layouts) {
    if (!Array.isArray(layouts) || !layouts.length) return;
    let layoutIndex = 0;
    const contentBlocks = blocks.filter((block) => block.type !== "page-break");
    for (const block of contentBlocks) {
      let match = null;
      for (let index = layoutIndex; index < layouts.length; index += 1) {
        const candidate = layouts[index];
        if (!candidate || candidate.page < block.page) continue;
        if (candidate.page > block.page) break;
        const candidateType = ["image", "formula"].includes(candidate.type)
          ? "image"
          : candidate.type;
        if (
          candidateType === block.type &&
          (block.type === "image" || textSimilarity(candidate.text, block.text) > 0.96)
        ) {
          match = { candidate, index };
          break;
        }
      }
      if (!match) {
        const candidate = layouts[layoutIndex];
        const candidateType = candidate && ["image", "formula"].includes(candidate.type)
          ? "image"
          : candidate?.type;
        if (
          candidate &&
          candidate.page === block.page &&
          candidateType === block.type &&
          (block.type === "image" || textSimilarity(candidate.text, block.text) > 0.7)
        ) {
          match = { candidate, index: layoutIndex };
        }
      }
      if (!match) continue;
      block.pdfLayout = match.candidate;
      layoutIndex = match.index + 1;
    }
  }

  function cleanInlineMarkdown(text) {
    return text
      // 目录降级时给行首的列表/引用标记加了转义（「1\. Introduction」），这里还原
      .replace(/^(\s*)\\([-*+>]|\d+\.)/, "$1$2")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__)(.*?)\1/g, "$2")
      .replace(/(\*|_)(.*?)\1/g, "$2")
      .replace(/`([^`]+)`/g, "$1");
  }

  function normalizeDocText(text) {
    return String(text || "").replace(/\r\n?/g, "\n");
  }

  // 段落手术要在原文里换刀，所以解析时顺手记下每个块在文档里占的字符区间。
  // 区间对着「归一化后的原文」，标题连 `## ` 一起算——切分时要整行替换，
  // 只替换文字会把标记符号丢掉，块类型就变了。
  function parseBlocksDetailed(text, docId) {
    const lines = normalizeDocText(text).split("\n");
    const offsets = [];
    let cursor = 0;
    for (const line of lines) {
      offsets.push(cursor);
      cursor += line.length + 1;
    }

    const blocks = [];
    let paragraph = [];
    let paragraphStart = -1;
    let paragraphEnd = -1;
    let codeLines = [];
    let codeStart = -1;
    let codeEnd = -1;
    let inCode = false;
    let currentPdfPage = null;

    const pushBlock = (type, content, level = 0, page = null, start = 0, end = 0) => {
      const index = blocks.length;
      blocks.push({
        blockId: `${docId}:${index}:${hashText(content.slice(0, 64))}`,
        index,
        type,
        level,
        text: content,
        page,
        range: { start, end }
      });
    };

    const pushParagraph = () => {
      const content = paragraph.join(" ").replace(/\s+/g, " ").trim();
      if (content && paragraphStart >= 0) {
        pushBlock(
          "paragraph",
          cleanInlineMarkdown(content),
          0,
          currentPdfPage,
          paragraphStart,
          paragraphEnd
        );
      }
      paragraph = [];
      paragraphStart = -1;
      paragraphEnd = -1;
    };

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const rawLine = lines[lineIndex];
      const line = rawLine.trimEnd();
      const lineStart = offsets[lineIndex];
      const lineEnd = lineStart + line.length;
      const assetMarker = line.match(/^\[\[CIZHE_ASSET:(\d+)\]\]$/);
      if (assetMarker) {
        pushParagraph();
        const assetId = Number(assetMarker[1]);
        pushBlock("image", "", 0, currentPdfPage, lineStart, lineEnd);
        blocks[blocks.length - 1].assetId = assetId;
        continue;
      }
      const pageMarker = line.match(/^\[\[CIZHE_PAGE:(\d+)\]\]$/);
      if (pageMarker) {
        pushParagraph();
        currentPdfPage = Number(pageMarker[1]);
        pushBlock("page-break", "", 0, currentPdfPage, lineStart, lineEnd);
        continue;
      }
      if (/^```/.test(line)) {
        if (inCode) {
          pushBlock("code", codeLines.join("\n"), 0, currentPdfPage, codeStart, codeEnd);
          codeLines = [];
          inCode = false;
        } else {
          pushParagraph();
          inCode = true;
          codeStart = lineStart;
          codeEnd = lineEnd;
        }
        continue;
      }

      if (inCode) {
        codeLines.push(rawLine);
        codeEnd = lineEnd;
        continue;
      }

      if (!line.trim()) {
        pushParagraph();
        continue;
      }

      const heading = line.match(/^(#{1,6})\s+(.+)$/);
      if (heading) {
        pushParagraph();
        pushBlock(
          "heading",
          cleanInlineMarkdown(heading[2].trim()),
          heading[1].length,
          currentPdfPage,
          lineStart,
          lineEnd
        );
        continue;
      }

      const list = line.match(/^\s*[-*+]\s+(.+)$/);
      if (list) {
        pushParagraph();
        pushBlock("list", cleanInlineMarkdown(list[1]), 0, currentPdfPage, lineStart, lineEnd);
        continue;
      }

      const ordered = line.match(/^\s*\d+\.\s+(.+)$/);
      if (ordered) {
        pushParagraph();
        pushBlock("list", cleanInlineMarkdown(ordered[1]), 0, currentPdfPage, lineStart, lineEnd);
        continue;
      }

      const quote = line.match(/^\s*>\s?(.*)$/);
      if (quote) {
        pushParagraph();
        pushBlock("quote", cleanInlineMarkdown(quote[1]), 0, currentPdfPage, lineStart, lineEnd);
        continue;
      }

      if (paragraphStart < 0) {
        paragraphStart = lineStart + (rawLine.length - rawLine.trimStart().length);
      }
      paragraphEnd = lineEnd;
      paragraph.push(line.trim());
    }

    if (inCode && codeLines.length) {
      pushBlock("code", codeLines.join("\n"), 0, currentPdfPage, codeStart, codeEnd);
    }
    pushParagraph();
    return { blocks };
  }

  function parseBlocks(text, docId) {
    return parseBlocksDetailed(text, docId).blocks;
  }

  // 紧跟在单词后面的标点，跟着单词一起放进按钮：按钮是原子内联元素，
  // 标点单独留在外面会被折到下一行开头（标题里「cancers: a」的冒号就会掉行）。
  const WORD_TRAILING = /^[,.;:!?%)\]'"’”\u3001\u3002\uff0c\uff1b\uff1a\uff1f\uff01\u201d\u2019\u300b\u300d\u300f\u3011\u2026]*/;

  function renderWordText(text) {
    const pattern = /[A-Za-z]+(?:['’\-][A-Za-z]+)*/g;
    let cursor = 0;
    let html = "";
    let match;
    while ((match = pattern.exec(text)) !== null) {
      html += escapeHtml(text.slice(cursor, match.index));
      const term = match[0];
      const after = match.index + term.length;
      const trailing = WORD_TRAILING.exec(text.slice(after))[0];
      const label = term + trailing;
      html += `<button class="reader-word" type="button" data-term="${escapeHtml(term)}">${escapeHtml(label)}</button>`;
      cursor = after + trailing.length;
      pattern.lastIndex = cursor;
    }
    html += escapeHtml(text.slice(cursor));
    return html;
  }

  function renderDocumentBlocks(blocks) {
    elements.documentBlocks.innerHTML = blocks.map((block) => {
      if (block.type === "page-break") {
        return `<div class="pdf-page-break" data-block-id="${escapeHtml(block.blockId)}"><span>PAGE ${block.page || ""}</span></div>`;
      }
      if (block.type === "image") {
        return `<figure class="reader-block reader-block-image" data-block-id="${escapeHtml(block.blockId)}" data-asset-id="${block.assetId ?? ""}">
          <span>PDF 原图 · 切换左右对照查看</span>
        </figure>
        <div class="block-translation" data-translation-for="${escapeHtml(block.blockId)}" hidden></div>`;
      }
      const content = block.type === "code"
        ? escapeHtml(block.text)
        : renderWordText(block.text);
      const headingClass = block.type === "heading" ? `block-heading level-${block.level}` : "";
      const tag = block.type === "heading" ? `h${block.level}` : "p";
      return `<${tag} class="reader-block ${block.type === "list" ? "block-list" : ""} ${block.type === "quote" ? "block-quote" : ""} ${block.type === "code" ? "block-code" : ""} ${headingClass}" data-block-id="${escapeHtml(block.blockId)}">${content}</${tag}>
        <div class="block-translation" data-translation-for="${escapeHtml(block.blockId)}" hidden></div>`;
    }).join("");
    if(state.document && state.blocks===blocks) refreshSectionButtons();
  }

  // 目录里同名条目很常见，来源有三种：
  // 1. 期刊页眉把论文标题在每一页顶部再印一遍（Science 系列尤其明显），于是标题连出两条；
  // 2. 同上，但页眉出现在正文几个章节之后，与首条不相邻（Mayer 就是这样）；
  // 3. 结构式摘要的 Background / Methods / Results 与正文章节同名。
  // 1、2 是排版噪声：与论文首条标题同名的一律并掉。3 是两个真实位置，保留但加序号，
  // 否则两条一模一样的条目根本分不清点哪个。
  function outlineEntries(headings) {
    const normalize = (text) => String(text || "").replace(/\s+/g, " ").trim();
    const kept = [];
    for (const block of headings) {
      const key = normalize(block.text);
      if (!key) continue;
      // 与论文大标题同名 = 页眉重印，不是章节
      if (kept.length && key === kept[0].key) continue;
      const previous = kept[kept.length - 1];
      if (previous && previous.key === key) continue;
      kept.push({ key, title: block.text, blockId: block.blockId, level: block.level });
    }
    const totals = new Map();
    for (const item of kept) totals.set(item.key, (totals.get(item.key) || 0) + 1);
    const counters = new Map();
    return kept.map((item) => {
      const total = totals.get(item.key);
      if (total < 2) return item;
      const nth = (counters.get(item.key) || 0) + 1;
      counters.set(item.key, nth);
      return { ...item, repeat: `${nth}/${total}` };
    });
  }

  function renderOutline(blocks) {
    const headings = blocks.filter((block) => block.type === "heading");
    state.outline = outlineEntries(headings);
    syncOutlineModelPanel();
    if (!state.outline.length) {
      elements.outlineList.innerHTML = state.document?.format === "pdf"
        ? `<p class="outline-empty">这篇文档没有识别出章节标题。可以让模型理一遍，或用「读全文重划目录」按全文重判，也可以用「框选排版」把标题区框出来重排。</p>`
        : `<p class="outline-empty">这篇文档没有标题。Markdown 中以 # 开头的行会出现在这里。</p>`;
      return;
    }
    elements.outlineList.innerHTML = state.outline.map((item) => `
      <button class="outline-item" data-block-id="${escapeHtml(item.blockId)}" data-level="${item.level}"${item.repeat ? ` data-repeat="${item.repeat}"` : ""}>
        ${escapeHtml(item.title)}
      </button>
    `).join("");
  }

  function syncOutlineModelPanel() {
    const isPdf = state.document?.format === "pdf";
    elements.outlineModel.hidden = !isPdf;
    if (!isPdf) return;
    // 换文档时把上一条提示清掉，否则会把上一篇的「模型改了 3 处」留在这一篇上
    if (state.outlineNoteDocId !== state.document.id) {
      state.outlineNoteDocId = state.document.id;
      setOutlineNote("");
    }
    const running = Boolean(state.outlineModelRunning);
    const fullRunning = Boolean(state.outlineFullRunning);
    const cached = running || fullRunning ? null : currentOutlineCache();
    elements.outlineModelButton.disabled = running || fullRunning;
    elements.outlineModelButton.textContent = running
      ? "模型正在读目录…"
      : (fullRunning ? "正在读全文…" : (cached ? "用上次的结果" : "让模型理一遍目录"));
    elements.outlineModelButton.title = cached
      ? `${cached.fromShared ? "同一份目录在别的文档里" : "上次"}问过模型（${formatCacheTime(cached.savedAt)}），点这里直接用那次的结果，不重新联网`
      : "只把标题候选行发给已配置的 AI 接口，不发送全文";
    if (elements.outlineModelReask) elements.outlineModelReask.hidden = !cached;

    // 读全文那条通道：跑起来时同一个按钮变成「停止」
    if (elements.outlineFullButton) {
      const fullCached = fullRunning ? null : currentFullOutlineCache();
      elements.outlineFullButton.disabled = running;
      elements.outlineFullButton.textContent = fullRunning
        ? "停止读全文"
        : (fullCached ? "用上次读全文的结果" : "读全文重划目录");
      elements.outlineFullButton.title = fullRunning
        ? "停下这一轮，目录不会改动"
        : (fullCached
          ? `上次读全文的结果（${formatCacheTime(fullCached.savedAt)}），点这里直接套用，不重新联网`
          : "把整篇正文分批发给 AI 读一遍，按全文重判章节与层级（比只发候选行准，也慢一些）");
      elements.outlineFullButton.classList.toggle("is-running", fullRunning);
      if (elements.outlineFullReask) {
        elements.outlineFullReask.hidden = fullRunning || !fullCached;
      }
    }
    elements.outlineModelUndo.hidden = !state.document?.textBackup;
    // 只是状态提示，不覆盖正在显示的消息
    if (elements.outlineModelNote.hidden) {
      const stamp = cached ? null : currentAppliedStamp();
      if (cached) {
        setOutlineNote(cached.fromShared
          ? `同一份目录之前在${cached.title ? `《${cached.title}》` : "别的文档"}里问过模型（${formatCacheTime(cached.savedAt)}），点按钮直接用那次结果。`
          : `上次问过模型（${formatCacheTime(cached.savedAt)}），点上面的按钮会直接用那次结果。`);
      } else if (stamp) {
        setOutlineNote(`这份目录是按 ${formatCacheTime(stamp.savedAt)} 的模型结果调过的（${stamp.changes} 处）。`);
      }
    }
  }

  function setOutlineNote(text, isError = false) {
    if (!text) {
      elements.outlineModelNote.hidden = true;
      elements.outlineModelNote.classList.remove("is-error");
      return;
    }
    elements.outlineModelNote.hidden = false;
    elements.outlineModelNote.textContent = text;
    elements.outlineModelNote.classList.toggle("is-error", Boolean(isError));
  }

  // ── 可选：让模型读一遍目录 ────────────────────────────────
  // 规则推理认不出的那几类（跨栏大标题和正文同号、表头挤进目录、层级判错），
  // 单靠坐标无解，但读文字能补一部分。只发候选行，不发全文。
  const OUTLINE_MODEL_LIMIT = 240;
  const OUTLINE_MODEL_NOISE = /^(figure|fig\.?|table|scheme|box|plate)\s*\d|^downloaded from|^brought to you by|^provided by\b/i;

  // 表格单元格也是「短、不带句号」的段落，混进候选会让模型把表格判成章节。
  // 这一条专门挡它们：带百分号、带 (n)、数字多于两个、以数字或符号开头、逗号成串。
  // 「Ref」是回归表里的参照组标记（Education level … Ref Ref），同样只可能出现在表格里。
  function looksLikeTableText(text) {
    if (/[%％]/.test(text)) return true;
    if (/\(\s*n\s*\)/i.test(text)) return true;
    if (/(?:^|\s)Ref(?:\s|$)/.test(text)) return true;
    if (/^[<>≥≤~±]?\s*\d/.test(text)) return true;
    if ((text.match(/\d+(?:[.,]\d+)?/g) || []).length >= 2) return true;
    if ((text.match(/,/g) || []).length >= 3) return true;
    if (/^[\d\s.,;:()\[\]|/\\+–—-]+$/.test(text)) return true;
    return false;
  }

  // 表格的行标签（Perceived threat、Health-related factor）本身就是干净的短语，
  // 文字上没法否掉，只能看周围：同一页、同一栏、同样字高、紧挨着的上下几块
  // 如果是数据行，那这一块就是表格里的标签，不是章节。
  function isTableLabel(block, blocks, index) {
    const layout = block.pdfLayout;
    const bounds = layout?.bounds;
    if (!layout || !bounds || bounds.height > 14) return false;
    let neighbours = 0;
    for (let offset = -3; offset <= 3; offset += 1) {
      if (!offset) continue;
      const other = blocks[index + offset];
      if (!other || other.type !== "paragraph") continue;
      const otherLayout = other.pdfLayout;
      const otherBounds = otherLayout?.bounds;
      if (!otherLayout || !otherBounds) continue;
      if (otherLayout.page !== layout.page || otherLayout.column !== layout.column) continue;
      if (Math.abs(otherBounds.x - bounds.x) > 3) continue;
      if (Math.abs(otherBounds.height - bounds.height) > 2) continue;
      if (!looksLikeTableText(other.text.trim())) continue;
      neighbours += 1;
      if (neighbours >= 2) return true;
    }
    return false;
  }

  // 表格在解析结果里是一架「梯子」：同一页、同一栏、同一个左边距，一行一块，
  // 行距恒定（约一行字高），连成五块以上，且多数行带数字。
  // 表格里的行标签（Perceived threat、Health-related factor）和章节名一样短、一样不带
  // 句号，光看文字分不出来，只能靠这个节奏认——Nhem 一篇因此多出 31 条假章节。
  function tableRowIndexes(blocks) {
    const inside = new Set();
    let run = [];
    const flush = () => {
      if (run.length >= 5) {
        const numeric = run.filter((block) => /\d|[%％]/.test(block.text)).length;
        if (numeric >= Math.ceil(run.length * 0.35)) {
          for (const block of run) inside.add(block.index);
        }
      }
      run = [];
    };
    for (const block of blocks) {
      const layout = block.pdfLayout;
      const bounds = layout?.bounds;
      if (!layout || !bounds || block.type === "page-break" || block.type === "image") {
        flush();
        continue;
      }
      const previous = run[run.length - 1];
      if (!previous) {
        run = [block];
        continue;
      }
      const prevLayout = previous.pdfLayout;
      const prevBounds = prevLayout.bounds;
      const step = Math.abs(bounds.y - prevBounds.y);
      const samePage = layout.page === prevLayout.page && layout.column === prevLayout.column;
      const sameMargin = Math.abs(bounds.x - prevBounds.x) <= 2.5;
      const singleLine = bounds.height > 0 && bounds.height <= 18 && prevBounds.height <= 18;
      if (samePage && sameMargin && singleLine && step >= bounds.height * 0.9 && step <= bounds.height * 3.2) {
        run.push(block);
      } else {
        flush();
        run = [block];
      }
    }
    flush();
    return inside;
  }

  function outlineCandidates(blocks) {
    const headings = [];
    const maybes = [];
    const tableRows = tableRowIndexes(blocks);
    for (let index = 0; index < blocks.length; index += 1) {
      const block = blocks[index];
      if (block.type === "heading") {
        headings.push(block);
        continue;
      }
      if (block.type !== "paragraph") continue;
      if (tableRows.has(block.index)) continue;
      if (isTableLabel(block, blocks, index)) continue;
      const text = block.text.trim();
      // 漏判的标题通常长这样：短、不以句号结尾、不像图注、不带链接
      if (text.length < 6 || text.length > 96) continue;
      if (/[.。!?！？;；,，]$/.test(text)) continue;
      // 连字符结尾是被折断的词（「perma-」），后面还有半句
      if (/[-–—]$/.test(text)) continue;
      if (OUTLINE_MODEL_NOISE.test(text)) continue;
      if (looksLikeTableText(text)) continue;
      if (/@|doi\.org|https?:\/\//i.test(text)) continue;
      // 多栏串行时段落会被切成一截一截。真正的章节名几乎不会小写开头，
      // 也很少以 and / of / the 这类词起头——那是上一行的下半句。
      if (/^[a-z]/.test(text)) continue;
      if (/^(?:and|or|but|of|in|on|at|for|with|to|the|a|an|that|which|from|by|as|is|are|was|were|these|this|its|their|we|our)\b/i.test(text)) continue;
      // 句子被图注切断时，上半句会单独成块（「Will climate change exacerbate」）。
      // 紧跟着的同一栏段落以小写起头，说明这句没写完，不是标题。
      // 只看紧挨着的一块：参考文献条目常常「首行大写、折行小写」，往后看四块会把
      // References 这种真标题一起误杀（Jackson 的 References 就是这么丢的）。
      const following = blocks[index + 1];
      if (
        following &&
        following.type === "paragraph" &&
        following.column === block.column &&
        /^[a-z]/.test(following.text.trim())
      ) continue;
      maybes.push(block);
    }
    // 标题全保留，余额再给「可能漏判」的正文行
    if (headings.length >= OUTLINE_MODEL_LIMIT) {
      return headings.slice(0, OUTLINE_MODEL_LIMIT);
    }
    return headings
      .concat(maybes)
      .sort((left, right) => left.index - right.index)
      .slice(0, OUTLINE_MODEL_LIMIT);
  }

  // ── 模型结果的本地缓存 ────────────────────────────────────
  // temperature 0 也不保证同一份文档两次结果一样（Abulizi 两次差一条 Publisher's note），
  // 用户点第二下看到目录又变了，会以为程序在乱改。所以把上一次的答案按文档存下来：
  // 候选行一字不差就复用上次的答案，文档一改（指纹对不上）自动失效。
  const OUTLINE_MODEL_CACHE_PREFIX = "cizhe.outlineModel.v1.";

  // 指纹吃的是「发给模型的那份东西」：行序 + 每行的当前层级 + 文字。
  // 只要这三样没变，模型该看到的输入就没变，上次的结论仍然成立。
  function outlineFingerprint(candidates) {
    let hash = 0x811c9dc5;
    for (const block of candidates) {
      const level = block.type === "heading" ? Math.min(3, block.level || 2) : 0;
      const line = `${level}\u0001${String(block.text || "").replace(/\s+/g, " ").trim()}\u0002`;
      for (let i = 0; i < line.length; i += 1) {
        hash = (hash ^ line.charCodeAt(i)) >>> 0;
        hash = Math.imul(hash, 0x01000193) >>> 0;
      }
    }
    return `${candidates.length}:${hash.toString(36)}`;
  }

  // 一条记录里放两样东西：
  //   pending —— 模型刚给的、还没应用的答案（指纹对得上就能一键再用）
  //   applied —— 已经按模型结果改过之后的指纹（只作标记：这份目录是模型调的）
  // 两者都靠指纹对号，文档一改就对不上，自动失效。
  function readOutlineModelRecord(docId) {
    if (!docId) return null;
    try {
      const raw = localStorage.getItem(OUTLINE_MODEL_CACHE_PREFIX + docId);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function writeOutlineModelRecord(docId, record) {
    if (!docId) return;
    try {
      localStorage.setItem(OUTLINE_MODEL_CACHE_PREFIX + docId, JSON.stringify(record));
    } catch {
      // 存不下就算了，下次照常问模型
    }
  }

  function saveOutlinePending(docId, fingerprint, savedAt, items) {
    // 只留 i/level 两个整数字段，别把模型多写的解释也塞进 localStorage
    const slim = items
      .map((item) => ({ i: Number(item?.i), level: Number(item?.level) }))
      .filter((item) => Number.isInteger(item.i) && Number.isInteger(item.level));
    writeOutlineModelRecord(docId, {
      ...(readOutlineModelRecord(docId) || {}),
      pending: { fingerprint, savedAt, items: slim }
    });
    // 再存一份「按内容指纹」的副本：同一篇论文换个文件名、重新导入一次，
    // 候选行还是一模一样，就不用再花一次模型调用。
    writeSharedOutline(fingerprint, {
      fingerprint,
      savedAt,
      items: slim,
      title: String(state.document?.title || "").slice(0, 80)
    });
  }

  const OUTLINE_SHARED_PREFIX = "cizhe.outlineModel.v2.shared.";

  function readSharedOutline(fingerprint) {
    if (!fingerprint) return null;
    try {
      const raw = localStorage.getItem(OUTLINE_SHARED_PREFIX + fingerprint);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.fingerprint !== fingerprint || !Array.isArray(parsed.items)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function writeSharedOutline(fingerprint, record) {
    if (!fingerprint) return;
    try {
      localStorage.setItem(OUTLINE_SHARED_PREFIX + fingerprint, JSON.stringify(record));
    } catch {
      // 存不下就算了
    }
  }

  function dropSharedOutline(fingerprint) {
    if (!fingerprint) return;
    try {
      localStorage.removeItem(OUTLINE_SHARED_PREFIX + fingerprint);
    } catch {
      // 忽略
    }
  }

  function saveOutlineApplied(docId, fingerprint, changes) {
    writeOutlineModelRecord(docId, {
      ...(readOutlineModelRecord(docId) || {}),
      applied: { fingerprint, savedAt: Date.now(), changes }
    });
  }

  function dropOutlineModelCache(docId) {
    if (!docId) return;
    try {
      localStorage.removeItem(OUTLINE_MODEL_CACHE_PREFIX + docId);
    } catch {
      // 忽略
    }
  }

  // 只丢掉「没应用的那次答案」。模型给的结论被守卫拦下时用得上：
  // 既然用不了，就别让下一次点击又撞回同一份错答案，直接重新问。
  function dropOutlinePending(docId) {
    const record = readOutlineModelRecord(docId);
    if (!record?.pending) return;
    const fingerprint = record.pending.fingerprint;
    delete record.pending;
    writeOutlineModelRecord(docId, record);
    // 同一份候选行在别处也别留着这份错答案
    dropSharedOutline(fingerprint);
  }

  // 当前这篇文档有没有「对得上号」的未应用结果
  function currentOutlineCache() {
    const doc = state.document;
    if (!doc || doc.format !== "pdf") return null;
    const candidates = outlineCandidates(state.blocks);
    if (!candidates.length) return null;
    const fingerprint = outlineFingerprint(candidates);
    const pending = readOutlineModelRecord(doc.id)?.pending;
    if (pending && Array.isArray(pending.items) && pending.fingerprint === fingerprint) {
      return pending;
    }
    const shared = readSharedOutline(fingerprint);
    return shared ? { ...shared, fromShared: true } : null;
  }

  // 当前这份目录是不是按模型的结果调过的
  function currentAppliedStamp() {
    const doc = state.document;
    if (!doc || doc.format !== "pdf") return null;
    const candidates = outlineCandidates(state.blocks);
    if (!candidates.length) return null;
    const applied = readOutlineModelRecord(doc.id)?.applied;
    if (!applied || typeof applied.fingerprint !== "string") return null;
    return applied.fingerprint === outlineFingerprint(candidates) ? applied : null;
  }

  function formatCacheTime(ms) {
    const date = new Date(Number(ms) || Date.now());
    return new Intl.DateTimeFormat("zh-CN", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  }

  async function requestOutlineReview(candidates) {
    const system = [
      "你是学术论文的结构编辑。输入是一篇论文按阅读顺序切出的候选行，每行四个字段：",
      "i = 行号，level = 当前判定（0 表示被当成正文），page = 页码，text = 这一行的文字。",
      "任务：判断哪些行是章节标题，并给出 1–3 级层级。",
      "",
      "规则：",
      "1. 只能改 level，不能增删行、不能改文字、不能合并行。",
      "2. level 0 = 不是标题。",
      "3. 1 级 = Abstract / Introduction / Methods / Results / Discussion / Conclusion / References 这类主章节，以及论文大标题。",
      "4. 2 级 = 主章节下的小节，3 级 = 更小的小节。带编号的按编号定：2.1 是 2 级，2.1.3 是 3 级。",
      "5. 表头、图注、作者与单位、页眉、脚注、参考文献条目、纯数字或符号行，一律 0。",
      "6. 普通句子（完整主谓、以句号结尾、或明显是半句）一律 0。宁可少判，不要滥判。",
      "7. 同一层的标题用同一个 level，层级要对齐。",
      "8. 上一行标题折下来的续行（小写开头、语法不完整）判 0，不要当成新标题。",
      "9. References、Bibliography、Literature cited、References and Notes、Declarations、",
      "   Additional information 是正文后面的固定大章节，一律 1 级：现在是 0 就改成 1，",
      "   是 2 级或 3 级也改成 1。",
      "10. Data availability、Ethics statement、Funding、Author contributions、Acknowledgements、",
      "    Conflict of interest、Supporting information、Supplementary material 这类声明，",
      "    已经是标题就保持原层级，不要升降级，也不要判 0。",
      "",
      `只返回合法 JSON，不要 Markdown、不要解释：{"items":[{"i":3,"level":2}]}`,
      '只列出 level 与当前不同的行；没有要改的就返回 {"items":[]}。'
    ].join("\n");
    const payload = {
      title: String(state.document?.title || ""),
      candidates: candidates.map((block, index) => ({
        i: index,
        level: block.type === "heading" ? Math.min(3, block.level || 2) : 0,
        page: block.page || 0,
        text: block.text.replace(/\s+/g, " ").slice(0, 150)
      }))
    };
    return requestChatCompletion([
      { role: "system", content: system },
      { role: "user", content: JSON.stringify(payload) }
    ], Math.max(900, Math.min(2400, candidates.length * 8)), state.api, null, { temperature: 0 });
  }

  // 模型回的东西先原样取出来（要存缓存），再单独换算成「哪一块改成几级」。
  function parseOutlineItems(content) {
    const parsed = parseModelJson(content);
    const items = Array.isArray(parsed?.items) ? parsed.items : null;
    if (!items) throw new Error("模型返回里没有 items 数组");
    return items;
  }

  // 参考文献、声明、补充材料这些后置章节，标题文本是固定的，不跟模型赌：
  // 认出来就钉在 1 级（模型把它判成正文、判成小节都拉回来）。
  const OUTLINE_BACK_MATTER_PIN = /^(?:references?|bibliography|literature cited|works cited|references and notes|declarations?|additional information|参考文献)$/i;
  // 下面这些本来就是标题时，不接受模型把它降成正文（Chen 有一次把 6 条声明全判 0）。
  const OUTLINE_BACK_MATTER_KEEP = /^(?:data availability(?: statement)?|availability of data and materials|ethics(?: statement| approval and consent to participate| considerations)?|statement of (?:research )?ethics|funding(?: statement)?|role of the funding source|author(?:s'?)? contributions|acknowledge?ments?|conflict of interest|competing interests|declaration of competing interest|supporting information|supplementary (?:material|information)|generative ai statement|use of generative ai)$/i;

  function outlineChangeKey(text) {
    return String(text || "").trim().replace(/[.:：]+$/, "");
  }

  function outlineChangesFromItems(items, candidates) {
    const titleBlock = candidates[0];
    const changes = new Map();
    for (const item of items) {
      const index = Number(item?.i);
      const level = Number(item?.level);
      if (!Number.isInteger(index) || !Number.isInteger(level)) continue;
      if (level < 0 || level > 3) continue;
      const block = candidates[index];
      if (!block) continue;
      const current = block.type === "heading" ? Math.min(3, block.level || 2) : 0;
      if (current === level) continue;
      // 三栏页的阅读顺序会把一句话切成几截（Obermeyer：「of chronic conditions. We then test…」
      // 「tive proxy for health yet still produced large…」）。这些碎片被提成标题最扎眼，
      // 而真正的章节名几乎不会以小写字母开头，所以只拦「提升」，不管原有标题。
      if (current === 0 && level > 0 && /^[a-z]/.test(String(block.text || "").trim())) continue;
      // 论文大标题是封面，模型说它不是标题也不照办
      if (block === titleBlock && block.type === "heading" && level === 0) continue;
      // 声明类小节的标题也不许降成正文
      if (level === 0 && block.type === "heading" &&
        OUTLINE_BACK_MATTER_KEEP.test(outlineChangeKey(block.text))) continue;
      changes.set(block.index, level);
    }
    for (const block of candidates) {
      if (!OUTLINE_BACK_MATTER_PIN.test(outlineChangeKey(block.text))) continue;
      const current = block.type === "heading" ? Math.min(3, block.level || 2) : 0;
      if (current === 1) changes.delete(block.index);
      else changes.set(block.index, 1);
    }
    return changes;
  }

  // 标题降级成正文后，行首的「1.」「-」「>」会被当成 Markdown 的列表/引用标记，
  // 标记连同后面的空格一起被吃掉，文档就少字符了（Yang 的 5 个编号章节降级后少 10 字）。
  // 前面加一个反斜杠转义，解析时再还原回来。
  function escapeBlockMarker(text) {
    const match = String(text).match(/^(\s*)([-*+]|\d+\.|>)(\s+)(?=\S)/);
    if (!match) return text;
    return `${match[1]}\\${match[2]}${match[3]}${text.slice(match[0].length)}`;
  }

  // 层级是写成 Markdown 前缀的，所以改层级 = 换掉这一块的行首标记。
  // 从后往前改，免得前面的替换挪动后面的字符偏移。
  function rewriteOutlineText(text, blocks, changes) {
    let next = text;
    const entries = [...changes.entries()].sort((left, right) => right[0] - left[0]);
    for (const [index, level] of entries) {
      const block = blocks[index];
      if (!block?.range) continue;
      const prefix = level > 0 ? `${"#".repeat(Math.min(3, level))} ` : "";
      const body = level > 0 ? block.text : escapeBlockMarker(block.text);
      next = next.slice(0, block.range.start) + `${prefix}${body}` + next.slice(block.range.end);
    }
    return next;
  }

  // 表格行与表行标签不许被提成标题。Nhem 的「Health-related Factor」是表头组名，
  // 同缩进的数据行都在它上下，几何上孤零零一块，模型读全文时爱把它当章节。
  // 判据与候选行那套共用（tableRowIndexes / isTableLabel），只拦「0 → 标题」这个方向，
  // 原有标题不受影响，用户手工提的标题也不走这里。
  function dropTablePromotions(changes) {
    const blocks = state.blocks;
    const tableRows = tableRowIndexes(blocks);
    let dropped = 0;
    for (const [index, level] of [...changes]) {
      if (level <= 0) continue;
      const position = blocks.findIndex((block) => block.index === index);
      if (position < 0) continue;
      const block = blocks[position];
      if (block.type === "heading") continue;
      if (tableRows.has(index) || isTableLabel(block, blocks, position)) {
        changes.delete(index);
        dropped += 1;
      }
    }
    return dropped;
  }

  // 把结论落到文档上。cachedAt 为 null 表示刚问回来的，否则是复用上次存下的结果。
  async function applyOutlineChanges(changes, docId, cachedAt = null, label = "") {
    if (state.document?.id !== docId) return;
    const who = cachedAt ? `上次问模型的结果（${formatCacheTime(cachedAt)}）` : (label || "模型");
    const droppedTable = dropTablePromotions(changes);
    if (!changes.size) {
      if (droppedTable) {
        setOutlineNote(`${who}把 ${droppedTable} 处表格行当成了标题，已忽略；目录没有改动`);
        return;
      }
      setOutlineNote(cachedAt
        ? `用的是 ${formatCacheTime(cachedAt)} 那次的结果：模型当时认为这份目录不需要改。`
        : `${who}看完了，认为这份目录不需要改`);
      return;
    }
    const headingBefore = state.blocks.filter((block) => block.type === "heading").length;
    const headingAfter = state.blocks.filter((block) => {
      const next = changes.has(block.index)
        ? changes.get(block.index)
        : (block.type === "heading" ? block.level : 0);
      return next > 0;
    }).length;
    let approved = false;
    if (headingBefore >= 3 && headingAfter === 0) {
      // 全部判 0 有两种可能：模型读岔了（该拦），或者这篇的「标题」本来就是被拆开的
      // 论文大标题（Vassar：Science 三栏首页，标题与正文同字号，还被切进正文里）。
      // 后者删掉比留着三条残句干净，但不能静默改：条数多、或散落在多页时一律拦下；
      // 只在「全都集中在同一页且条数不多」时交给用户点头，点「还原原排版」也回得来。
      const victims = state.blocks.filter((block) => block.type === "heading");
      const pages = new Set(victims.map((block) => block.page));
      const concentrated = victims.length <= 6 && pages.size === 1 && !pages.has(null) &&
        !pages.has(undefined);
      if (!concentrated) {
        throw new Error(
          `${who}认为这 ${headingBefore} 条都不是章节标题，已忽略这次结果`
        );
      }
      const preview = victims.slice(0, 4)
        .map((block) => `· ${block.text.replace(/\s+/g, " ").trim().slice(0, 42)}`)
        .join("\n");
      if (!window.confirm(
        `${who}认为这 ${headingBefore} 条（都在第 ${[...pages][0]} 页）都不是章节标题，` +
        `删掉后目录会是空的：\n\n${preview}\n\n要应用吗？可用「还原原排版」撤销。`
      )) {
        setOutlineNote("已取消，目录没有改动");
        return;
      }
      approved = true;
    }
    // 一次改太多说明它可能读岔了，先让用户点头（上面全删那步已经问过就不再问）。
    // 读全文那条通道本来就常常一次改十几处，所以不只报个数，还把前几条「从几级到几级」列出来。
    if (!approved && changes.size >= 8) {
      const preview = [...changes.entries()]
        .slice(0, 6)
        .map(([index, level]) => {
          const block = state.blocks[index];
          const before = block?.type === "heading" ? Math.min(3, block.level || 2) : 0;
          const text = String(block?.text || "").replace(/\s+/g, " ").trim().slice(0, 34);
          return `· ${before}→${level} ${text}`;
        })
        .join("\n");
      const more = changes.size > 6 ? `\n… 还有 ${changes.size - 6} 处` : "";
      if (!window.confirm(
        `${who}想调整 ${changes.size} 处层级：\n\n${preview}${more}\n\n应用吗？（可用「还原原排版」撤销）`
      )) {
        setOutlineNote("已取消，目录没有改动");
        return;
      }
    }
    const focusIndex = Math.min(...changes.keys());
    const text = rewriteOutlineText(state.document.text, state.blocks, changes);
    await commitSurgery({ text, focusIndex }, `目录已按模型结果调整 ${changes.size} 处`);
    // 记下「改成什么样了」的指纹：重开时能说清这份目录是模型调的，撤销后自动消失
    // （确认文档真的换过再记，免得 commitSurgery 提前返回时留下一个假的标记）
    if (state.document?.text === text) {
      saveOutlineApplied(docId, outlineFingerprint(outlineCandidates(state.blocks)), changes.size);
    }
    const ignored = droppedTable ? `（另有 ${droppedTable} 处表格行被忽略）` : "";
    setOutlineNote(cachedAt
      ? `按上次的结果（${formatCacheTime(cachedAt)}）改了 ${changes.size} 处层级${ignored}`
      : `${who}改了 ${changes.size} 处层级${ignored}`);
  }

  async function runOutlineModel({ reuseCache = true } = {}) {
    if (!state.document || state.outlineModelRunning || state.outlineFullRunning) return;
    if (!isApiConfigured()) {
      openApiDialog();
      showToast("先配置 AI 接口");
      return;
    }
    if (state.translationRunning) {
      showToast("先等当前翻译结束");
      return;
    }
    if (state.surgeryBusy || state.surgery) {
      showToast("先退出「重切段落」再让模型理目录");
      return;
    }
    const docId = state.document.id;
    const candidates = outlineCandidates(state.blocks);
    if (!candidates.length) {
      setOutlineNote("这篇文档没有可供判断的行", true);
      return;
    }
    const fingerprint = outlineFingerprint(candidates);
    if (reuseCache) {
      const cached = currentOutlineCache();
      if (cached) {
        // 应用要走一次重切+存档，中间有几百毫秒，先把「正在按上次的结果改」显示出来，
        // 免得那一瞬间还挂着「上次问过模型…」
        setOutlineNote(`正在按 ${formatCacheTime(cached.savedAt)} 那次的结果调整…`);
        try {
          await applyOutlineChanges(
            outlineChangesFromItems(cached.items, candidates),
            docId,
            cached.savedAt
          );
        } catch (error) {
          const message = error?.message || "上次的结果没法应用";
          setOutlineNote(message, true);
          showToast(message, 4200);
        }
        return;
      }
    }
    state.outlineModelRunning = true;
    syncOutlineModelPanel();
    setOutlineNote(`已把 ${candidates.length} 行候选发给模型，等它读完…`);
    try {
      const content = await requestOutlineReview(candidates);
      if (state.document?.id !== docId) return;
      const items = parseOutlineItems(content);
      // 先把答案存下来再动文档：万一后面用户取消，下次点还能拿同一份
      saveOutlinePending(docId, fingerprint, Date.now(), items);
      await applyOutlineChanges(outlineChangesFromItems(items, candidates), docId);
    } catch (error) {
      // 这份结论用不上（被守卫拦下或模型没答好），别留着让下一次点击又撞回同一份
      dropOutlinePending(docId);
      const message = error?.message || "模型没有给出可用结果";
      setOutlineNote(message, true);
      showToast(message, 4200);
    } finally {
      state.outlineModelRunning = false;
      syncOutlineModelPanel();
    }
  }

  // ── 读全文理目录 ─────────────────────────────────────────
  // 上面那条通道只发「候选行」（约一两千 token），模型看不到正文，遇到
  // 「表格里的行标签」和「真章节」长得一样时只能猜。这条通道把整篇切块后的
  // 全文发过去，每行 `i|page|level|text`，让它按全文语义重判标题与层级。
  // 长文按字符切批，批与批之间带上上一批末尾的标题做接续；多批时最后再对齐一次层级。
  const OUTLINE_FULL_CHUNK_CHARS = 100000;
  const OUTLINE_FULL_MAX_CHUNKS = 16;
  const OUTLINE_FULL_CONSENT_KEY = "cizhe.outlineFullConsent.v1";
  const OUTLINE_FULL_CACHE_PREFIX = "cizhe.outlineModel.v3.full.";
  // 单批字符上限，测试里可以调小来验多批 + 层级对齐
  let outlineFullChunkLimit = OUTLINE_FULL_CHUNK_CHARS;

  function outlineFullBlocks(blocks) {
    return blocks.filter((block) =>
      block.type !== "page-break" &&
      block.type !== "image" &&
      String(block.text || "").trim()
    );
  }

  function outlineFullLevel(block) {
    return block.type === "heading" ? Math.min(3, block.level || 2) : 0;
  }

  function outlineFullChars(blocks) {
    let total = 0;
    for (const block of blocks) total += String(block.text || "").length;
    return total;
  }

  // 指纹跟候选行那条通道分开：同一篇文档两条通道各存一份答案，互不覆盖。
  function outlineFullFingerprint(blocks) {
    return `F${outlineFingerprint(blocks)}`;
  }

  function outlineFullLine(block, index) {
    const text = String(block.text || "").replace(/\s+/g, " ").trim();
    return `${index}|${block.page || 0}|${outlineFullLevel(block)}|${text}`;
  }

  // 按字符数切批，只在块的边界切，免得把一句话劈成两半。
  function chunkOutlineBlocks(blocks) {
    const chunks = [];
    let current = [];
    let chars = 0;
    for (const block of blocks) {
      const size = String(block.text || "").length + 12;
      if (current.length && chars + size > outlineFullChunkLimit) {
        chunks.push(current);
        current = [];
        chars = 0;
      }
      current.push(block);
      chars += size;
    }
    if (current.length) chunks.push(current);
    return chunks;
  }

  function outlineFullSystemPrompt(batch) {
    const lines = [
      "你是学术论文的结构编辑。输入是同一篇论文按阅读顺序切块后的全文，每行四个字段，用竖线分隔：",
      "i|page|level|text —— i 是块号（从 0 起，全篇唯一），page 是页码，level 是当前判定（0 = 正文，1–3 = 标题级别），text 是这一块的文字。",
      "",
      "任务：读完全文，判断哪些块是章节标题、各是几级。",
      "",
      "规则：",
      "1. 只能改 level：不能增删块号、不能改文字、不能把两块并成一块。",
      "2. level 0 = 不是标题；1 级 = 主章节或论文大标题；2 级 = 小节；3 级 = 更小的小节。",
      "3. 主章节既包括编号的（1、2、3，以及 2.1 这种带编号的小节），也包括无编号的惯用章节（Abstract、Introduction、Materials and Methods、Results、Discussion、Conclusions、References 等）。",
      "4. 层级看语义也看编号：2.1 是 2 级，2.1.3 是 3 级。全文只有两层时不要硬造第三层；也不要为了迁就个别条目把整篇压成一层。",
      "5. 这些一律判 0：表头与表格单元格、图注与表注、作者与单位、页眉页脚、脚注、参考文献条目、纯数字或符号行，以及其他明显的正文句子。",
      "6. 标题折行时只有第一行算标题，续行判 0。",
      "7. 正文之后的固定章节 —— References、Bibliography、Literature cited、References and Notes、Declarations、Additional information、参考文献 —— 一律 1 级。",
      "8. Data availability、Ethics statement、Funding、Author contributions、Acknowledgements、Conflict of interest、Supporting information、Supplementary material 这类声明，已经是标题就保持原级别，不要升降，也不要判 0。",
      "9. 拿不准的一律判 0：少判一个标题，比多判一个假章节好。",
      "",
      '只返回合法 JSON，不要 Markdown、不要解释：{"items":[{"i":12,"level":1}]}',
      '只列出 level 与你看到的 level 不同的块；没有要改的就返回 {"items":[]}。'
    ];
    if (batch && batch.total > 1) {
      lines.push("");
      lines.push(`注意：这是全文的第 ${batch.no}/${batch.total} 批，只覆盖第 ${batch.from}–${batch.to} 页，看到的不是全文。`);
      lines.push("不要因为「这一批里没有 1 级章节」就把小节抬成主章节；层级按编号和全文惯例判断。");
      if (batch.carry) lines.push(`上一批末尾出现过的标题：${batch.carry}`);
    }
    return lines.join("\n");
  }

  async function requestOutlineFullChunk(chunk, batch, signal) {
    const body = chunk.map((block, offset) => outlineFullLine(block, batch.start + offset)).join("\n");
    const content = await requestChatCompletion(
      [
        { role: "system", content: outlineFullSystemPrompt(batch) },
        { role: "user", content: body }
      ],
      Math.max(3000, Math.min(8000, chunk.length * 6)),
      state.api,
      signal,
      { temperature: 0, timeoutMs: 240000 }
    );
    return parseOutlineItems(content);
  }

  // 已经确定是标题的那些块（原有标题 + 本批新提的），拿去对齐层级。
  function fullHeadingSet(merged, blocks) {
    const base = new Map();
    blocks.forEach((block, index) => {
      const level = outlineFullLevel(block);
      if (level > 0) base.set(index, level);
    });
    for (const [index, level] of merged) {
      if (level > 0) base.set(index, level);
      else base.delete(index);
    }
    return [...base.entries()].map(([i, level]) => ({ i, level }));
  }

  // 各批是分开判断的，同一层可能一批叫 1 级、另一批叫 2 级。这里让模型对着
  // 整份标题列表统一一次。返回的是「每条的最终级别」，不是差量。
  async function normalizeFullLevels(headings, blocks, signal) {
    if (headings.length < 4) return headings;
    const body = headings
      .slice()
      .sort((left, right) => left.i - right.i)
      .map((item) => `${item.i}|${item.level}|${String(blocks[item.i]?.text || "").replace(/\s+/g, " ").slice(0, 60)}`)
      .join("\n");
    const system = [
      "你在给一篇论文的目录收口。下面是分开读的各批挑出的标题，按出现顺序排列，每行：i|level|text。",
      "各批独立判断，所以同一层的标题可能用了不同级别，也可能出现层级跳跃（有 3 级却没有对应的 2 级）。",
      "",
      "任务：",
      "1. 统一层级：同级对齐，层级不跳；出现 3 级就必须先有对应的 2 级。",
      "2. 明显不是标题的（表头、图注、正文句子）改成 0。",
      "3. 每一行都要给出最终的 level，不能漏行、不能省行、不能加新行。",
      "4. 不要改块号，不要改文字。",
      "",
      '只返回合法 JSON：{"items":[{"i":12,"level":1}]}'
    ].join("\n");
    const content = await requestChatCompletion(
      [
        { role: "system", content: system },
        { role: "user", content: body }
      ],
      Math.max(2000, Math.min(8000, headings.length * 8)),
      state.api,
      signal,
      { temperature: 0, timeoutMs: 120000 }
    );
    const parsed = parseOutlineItems(content);
    const levels = new Map();
    for (const item of parsed) {
      const index = Number(item?.i);
      const level = Number(item?.level);
      if (!Number.isInteger(index) || !Number.isInteger(level)) continue;
      if (level < 0 || level > 3) continue;
      levels.set(index, level);
    }
    // 少给的行按「漏写」处理：宁可放弃这次对齐，也不能凭缺失把真标题降成正文
    if (levels.size < Math.ceil(headings.length * 0.8)) return headings;
    return [...levels.entries()].map(([i, level]) => ({ i, level }));
  }

  function readFullOutline(docId) {
    if (!docId) return null;
    try {
      const raw = localStorage.getItem(OUTLINE_FULL_CACHE_PREFIX + docId);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.fingerprint !== "string" || !Array.isArray(parsed.items)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function writeFullOutline(docId, record) {
    if (!docId) return;
    try {
      localStorage.setItem(OUTLINE_FULL_CACHE_PREFIX + docId, JSON.stringify(record));
    } catch {
      // 存不下就算了，下次重新读
    }
  }

  function saveFullOutlinePending(docId, fingerprint, items) {
    const slim = items
      .map((item) => ({ i: Number(item?.i), level: Number(item?.level) }))
      .filter((item) => Number.isInteger(item.i) && Number.isInteger(item.level));
    writeFullOutline(docId, { fingerprint, savedAt: Date.now(), items: slim });
  }

  function currentFullOutlineCache() {
    const doc = state.document;
    if (!doc || doc.format !== "pdf") return null;
    const record = readFullOutline(doc.id);
    if (!record) return null;
    const fingerprint = outlineFullFingerprint(outlineFullBlocks(state.blocks));
    return record.fingerprint === fingerprint ? record : null;
  }

  // 第一次读全文前说清楚要发什么：整篇文字（含参考文献、作者单位、脚注）。
  function confirmFullTextScope(blocks, chunkCount) {
    try {
      if (localStorage.getItem(OUTLINE_FULL_CONSENT_KEY)) return true;
    } catch {
      // 读不了 localStorage 就每次都问
    }
    const chars = outlineFullChars(blocks);
    const ok = window.confirm(
      "读全文会把这一篇的整段文字（含参考文献、作者单位、脚注，共约 " +
      `${chars} 字${chunkCount > 1 ? `，分 ${chunkCount} 批发` : ""}）发送给你配置的 AI 接口。\n\n` +
      "只发送文字，不上传文件本身，也不会发送别的文档。\n\n继续吗？（只问这一次）"
    );
    if (!ok) return false;
    try {
      localStorage.setItem(OUTLINE_FULL_CONSENT_KEY, "1");
    } catch {
      // 忽略
    }
    return true;
  }

  async function runOutlineFull({ reuseCache = true } = {}) {
    if (!state.document || state.outlineFullRunning) return;
    if (state.outlineModelRunning) {
      showToast("先等当前这一次问完");
      return;
    }
    if (!isApiConfigured()) {
      openApiDialog();
      showToast("先配置 AI 接口");
      return;
    }
    if (state.translationRunning) {
      showToast("先等当前翻译结束");
      return;
    }
    if (state.surgeryBusy || state.surgery) {
      showToast("先退出「重切段落」再让模型读全文");
      return;
    }
    const docId = state.document.id;
    const blocks = outlineFullBlocks(state.blocks);
    if (blocks.length < 4) {
      setOutlineNote("这篇文档的文字太少，不用读全文", true);
      return;
    }
    if (reuseCache) {
      const cached = currentFullOutlineCache();
      if (cached) {
        setOutlineNote(`正在按 ${formatCacheTime(cached.savedAt)} 那次读全文的结果调整…`);
        try {
          await applyOutlineChanges(
            outlineChangesFromItems(cached.items, blocks),
            docId,
            cached.savedAt
          );
        } catch (error) {
          const message = error?.message || "上次读全文的结果没法应用";
          setOutlineNote(message, true);
          showToast(message, 4200);
        }
        return;
      }
    }
    const chunks = chunkOutlineBlocks(blocks);
    if (chunks.length > OUTLINE_FULL_MAX_CHUNKS) {
      setOutlineNote(`这篇有 ${blocks.length} 块，超出单次读全文的上限`, true);
      return;
    }
    if (!confirmFullTextScope(blocks, chunks.length)) {
      setOutlineNote("已取消，没有发出任何内容");
      return;
    }

    const fingerprint = outlineFullFingerprint(blocks);
    const controller = new AbortController();
    state.outlineFullRunning = true;
    state.outlineFullAbort = controller;
    state.outlineNoteDocId = docId;
    syncOutlineModelPanel();
    const chars = outlineFullChars(blocks);
    try {
      const merged = new Map();
      let start = 0;
      for (let no = 0; no < chunks.length; no += 1) {
        const chunk = chunks[no];
        const from = chunk[0]?.page || 1;
        const to = chunk[chunk.length - 1]?.page || from;
        setOutlineNote(chunks.length > 1
          ? `全文 ${chars} 字，分 ${chunks.length} 批读，正在读第 ${no + 1} 批（第 ${from}–${to} 页）…`
          : `全文 ${chars} 字，正在读…`);
        const carry = [...merged.entries()]
          .filter(([, level]) => level > 0)
          .slice(-4)
          .map(([index]) => String(blocks[index]?.text || "").replace(/\s+/g, " ").slice(0, 36))
          .filter(Boolean)
          .join("；");
        const items = await requestOutlineFullChunk(
          chunk,
          { no: no + 1, total: chunks.length, start, from, to, carry },
          controller.signal
        );
        // 只认这一批里的块号：模型偶尔会顺手给别的批次的号
        for (const item of items) {
          const index = Number(item?.i);
          const level = Number(item?.level);
          if (!Number.isInteger(index) || !Number.isInteger(level)) continue;
          if (index < start || index >= start + chunk.length) continue;
          if (level < 0 || level > 3) continue;
          merged.set(index, level);
        }
        start += chunk.length;
      }
      if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");

      let items = [...merged.entries()].map(([i, level]) => ({ i, level }));
      if (chunks.length > 1) {
        setOutlineNote(`${chunks.length} 批读完了，正在把各批的层级对齐…`);
        const headings = fullHeadingSet(merged, blocks);
        const normalized = await normalizeFullLevels(headings, blocks, controller.signal);
        // 没对齐成功（返回行数不够）就退回各批的原判定
        items = normalized === headings ? items : normalized;
      }
      if (state.document?.id !== docId) return;
      // 先把答案存下来再动文档：万一后面用户取消，下次点还能拿同一份
      saveFullOutlinePending(docId, fingerprint, items);
      await applyOutlineChanges(outlineChangesFromItems(items, blocks), docId, null, "读全文的模型");
    } catch (error) {
      if (error?.name === "AbortError") {
        setOutlineNote("已停止读全文，目录没有改动");
      } else {
        try {
          localStorage.removeItem(OUTLINE_FULL_CACHE_PREFIX + docId);
        } catch {
          // 忽略
        }
        const message = formatApiError(error);
        setOutlineNote(`读全文失败：${message}`, true);
        showToast(message, 4200);
      }
    } finally {
      state.outlineFullRunning = false;
      state.outlineFullAbort = null;
      syncOutlineModelPanel();
    }
  }

  function switchSidebarTab(tab) {
    const target = tab === "annotations" ? "annotations" : "outline";
    elements.sidebarTabs.querySelectorAll("[data-sidebar-tab]").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.sidebarTab === target);
    });
    elements.outlineTabPane.hidden = target !== "outline";
    elements.annotationsTabPane.hidden = target !== "annotations";
  }

  function renderAnnotations() {
    const annotations = [...state.annotations.values()]
      .sort((a, b) => b.createdAt - a.createdAt);
    const count = annotations.length;
    elements.annotationTabCount.textContent = String(count);
    elements.annotationCount.textContent = String(count);
    elements.exportAnnotationsButton.disabled = count === 0;
    if (!count) {
      elements.annotationList.innerHTML = `<p class="annotation-empty">选中正文中的文字后，可以添加高亮或批注。批注会保存在当前设备。</p>`;
      return;
    }
    elements.annotationList.innerHTML = annotations.map((annotation) => `
      <article class="annotation-item" data-annotation-id="${escapeHtml(annotation.id)}" data-color="${escapeHtml(annotation.color)}">
        <p class="annotation-item-quote">${escapeHtml(annotation.quote)}</p>
        ${annotation.note ? `<p class="annotation-item-note">${escapeHtml(annotation.note)}</p>` : ""}
        <div class="annotation-item-meta">
          <span>${new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric" }).format(new Date(annotation.createdAt))}</span>
          <button class="annotation-delete-mini" type="button" data-delete-annotation="${escapeHtml(annotation.id)}">删除</button>
        </div>
      </article>
    `).join("");
  }

  function exportAnnotationsMarkdown() {
    if (!state.document || !state.annotations.size) {
      showToast("当前文档还没有批注");
      return;
    }
    const colorNames = {
      yellow: "黄色",
      green: "绿色",
      blue: "蓝色",
      pink: "粉色"
    };
    const blockIndex = new Map(state.blocks.map((block) => [block.blockId, block.index]));
    const annotations = [...state.annotations.values()].sort((a, b) =>
      (blockIndex.get(a.blockId) ?? 0) - (blockIndex.get(b.blockId) ?? 0) ||
      a.range.start - b.range.start
    );
    const lines = [
      `# ${state.document.title} · 批注`,
      "",
      `- 导出时间：${new Intl.DateTimeFormat("zh-CN", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }).format(new Date())}`,
      `- 批注数量：${annotations.length}`,
      ""
    ];
    annotations.forEach((annotation, index) => {
      const paragraph = (blockIndex.get(annotation.blockId) ?? 0) + 1;
      lines.push(`## ${index + 1}. 第 ${paragraph} 段`);
      lines.push("");
      lines.push(`- 颜色：${colorNames[annotation.color] || annotation.color}`);
      lines.push("");
      lines.push(annotation.quote.split(/\r?\n/).map((line) => `> ${line}`).join("\n"));
      if (annotation.note) {
        lines.push("");
        lines.push("**备注：**");
        lines.push("");
        lines.push(annotation.note);
      }
      lines.push("");
    });
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeTitle = state.document.title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 60) || "文档";
    link.href = url;
    link.download = `${safeTitle}-批注.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    showToast("批注 Markdown 已导出");
  }

  function getAnnotationBlockElement(annotation) {
    return elements.documentBlocks.querySelector(
      `[data-block-id="${CSS.escape(annotation.blockId)}"]`
    );
  }

  function applyAnnotationHighlight(annotation) {
    const block = getAnnotationBlockElement(annotation);
    if (!block) return;
    const start = Math.max(0, annotation.range.start);
    const end = Math.max(start, annotation.range.end);
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const targets = [];
    let position = 0;
    let node;
    while ((node = walker.nextNode())) {
      const length = node.nodeValue.length;
      const nodeStart = position;
      const nodeEnd = position + length;
      if (end > nodeStart && start < nodeEnd) {
        targets.push({
          node,
          localStart: Math.max(0, start - nodeStart),
          localEnd: Math.min(length, end - nodeStart)
        });
      }
      position = nodeEnd;
    }

    for (const target of targets) {
      let targetNode = target.node;
      let localStart = target.localStart;
      let localEnd = target.localEnd;
      if (localStart > 0) {
        targetNode = targetNode.splitText(localStart);
        localEnd -= localStart;
      }
      if (localEnd < targetNode.nodeValue.length) {
        targetNode.splitText(localEnd);
      }
      const mark = document.createElement("mark");
      mark.className = `annotation-highlight color-${annotation.color}`;
      mark.dataset.annotationId = annotation.id;
      targetNode.parentNode.insertBefore(mark, targetNode);
      mark.appendChild(targetNode);
    }
  }

  function updateAnnotationMark(annotation) {
    elements.documentBlocks.querySelectorAll(
      `[data-annotation-id="${CSS.escape(annotation.id)}"]`
    ).forEach((mark) => {
      mark.className = `annotation-highlight color-${annotation.color}`;
    });
    renderSplitView();
  }

  function removeAnnotationMarks(annotationId) {
    elements.documentBlocks.querySelectorAll(
      `[data-annotation-id="${CSS.escape(annotationId)}"]`
    ).forEach((mark) => {
      mark.replaceWith(...mark.childNodes);
    });
    renderSplitView();
  }

  async function loadAnnotations() {
    state.annotations = new Map();
    if (!state.document) {
      renderAnnotations();
      return;
    }
    try {
      const annotations = await getAnnotations(state.document.id);
      for (const annotation of annotations) {
        state.annotations.set(annotation.id, annotation);
      }
      for (const annotation of annotations) {
        applyAnnotationHighlight(annotation);
      }
      renderSplitView();
    } catch {
      state.annotations = new Map();
    }
    renderAnnotations();
  }

  function annotationsOverlap(selection) {
    return [...state.annotations.values()].some(
      (annotation) =>
        annotation.blockId === selection.blockId &&
        selection.range.start < annotation.range.end &&
        selection.range.end > annotation.range.start
    );
  }

  function setAnnotationDialogColor(color) {
    state.annotationColor = color;
    elements.annotationColors.querySelectorAll("[data-annotation-color]").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.annotationColor === color);
    });
  }

  function openAnnotationDialog(annotation = null) {
    state.editingAnnotation = annotation;
    if (annotation) {
      elements.annotationDialogTitle.textContent = "编辑批注";
      elements.annotationQuote.textContent = annotation.quote;
      elements.annotationNote.value = annotation.note || "";
      elements.deleteAnnotationButton.hidden = false;
      setAnnotationDialogColor(annotation.color);
    } else {
      const selection = state.pendingAnnotationSelection;
      if (!selection) {
        showToast("先在正文中选中一段文字");
        return;
      }
      elements.annotationDialogTitle.textContent = "添加批注";
      elements.annotationQuote.textContent = selection.text;
      elements.annotationNote.value = "";
      elements.deleteAnnotationButton.hidden = true;
      setAnnotationDialogColor(state.annotationColor || "yellow");
    }
    elements.annotationDialog.showModal();
  }

  async function saveAnnotationFromDialog() {
    if (state.editingAnnotation) {
      const annotation = state.editingAnnotation;
      annotation.note = elements.annotationNote.value.trim();
      annotation.color = state.annotationColor;
      annotation.updatedAt = Date.now();
      await saveAnnotation(annotation);
      updateAnnotationMark(annotation);
      renderAnnotations();
      elements.annotationDialog.close();
      showToast("批注已更新");
      return;
    }

    const selection = state.pendingAnnotationSelection;
    if (!selection) return;
    if (annotationsOverlap(selection)) {
      showToast("这段文字已有标注，请先编辑或删除原标注");
      return;
    }
    const annotation = {
      id: makeId(),
      docId: state.document.id,
      blockId: selection.blockId,
      range: { start: selection.start, end: selection.end },
      color: state.annotationColor,
      note: elements.annotationNote.value.trim(),
      quote: selection.text,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    state.annotations.set(annotation.id, annotation);
    await saveAnnotation(annotation);
    applyAnnotationHighlight(annotation);
    renderSplitView();
    renderAnnotations();
    elements.annotationDialog.close();
    state.pendingAnnotationSelection = null;
    showToast(annotation.note ? "批注已保存" : "高亮已保存");
  }

  async function quickHighlightSelection() {
    const selection = state.pendingAnnotationSelection;
    if (!selection) {
      showToast("先在正文中选中一段文字");
      return;
    }
    if (annotationsOverlap(selection)) {
      showToast("这段文字已有标注");
      return;
    }
    const annotation = {
      id: makeId(),
      docId: state.document.id,
      blockId: selection.blockId,
      range: { start: selection.start, end: selection.end },
      color: "yellow",
      note: "",
      quote: selection.text,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    state.annotations.set(annotation.id, annotation);
    await saveAnnotation(annotation);
    applyAnnotationHighlight(annotation);
    renderSplitView();
    renderAnnotations();
    elements.selectionToolbar.hidden = true;
    window.getSelection()?.removeAllRanges();
    state.pendingAnnotationSelection = null;
    showToast("已添加高亮");
  }

  async function deleteAnnotationById(id) {
    if (!window.confirm("删除这个标注？")) return;
    await deleteAnnotationRecord(id).catch(() => {});
    state.annotations.delete(id);
    removeAnnotationMarks(id);
    renderAnnotations();
    elements.annotationDialog.close();
    showToast("标注已删除");
  }

  function jumpToAnnotation(annotation) {
    if (state.settings.translationMode === "translated") setTranslationMode("paired");
    const visibleRoot = getVisibleOriginalRoot();
    const marks = [...visibleRoot.querySelectorAll(
      `[data-annotation-id="${CSS.escape(annotation.id)}"]`
    )];
    const target = marks[0] || getVisibleOriginalBlock(annotation.blockId);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    marks.forEach((mark) => mark.classList.add("is-focused"));
    window.setTimeout(() => {
      marks.forEach((mark) => mark.classList.remove("is-focused"));
    }, 1600);
    if (window.matchMedia("(max-width: 1199px)").matches) {
      elements.outlinePanel.classList.remove("is-open");
    }
  }

  function openSearchDialog() {
    if (!state.document) {
      showToast("先导入一篇文档");
      return;
    }
    elements.searchInput.value = "";
    elements.searchStatus.textContent = "输入关键词开始搜索";
    elements.searchResults.innerHTML = "";
    elements.searchDialog.showModal();
    window.setTimeout(() => elements.searchInput.focus(), 80);
  }

  function formatSearchSnippet(text, query) {
    const escaped = escapeHtml(text);
    const pattern = new RegExp(escapeRegex(escapeHtml(query)), "gi");
    return escaped.replace(pattern, (match) => `<mark>${match}</mark>`);
  }

  function runDocumentSearch() {
    const query = elements.searchInput.value.trim();
    if (!query) {
      elements.searchStatus.textContent = "输入关键词开始搜索";
      elements.searchResults.innerHTML = "";
      return;
    }
    const lowerQuery = query.toLowerCase();
    const matches = [];
    for (const block of state.blocks) {
      const lowerText = block.text.toLowerCase();
      const firstIndex = lowerText.indexOf(lowerQuery);
      if (firstIndex < 0) continue;
      const occurrences = lowerText.split(lowerQuery).length - 1;
      const start = Math.max(0, firstIndex - 65);
      const end = Math.min(block.text.length, firstIndex + query.length + 100);
      const prefix = start > 0 ? "…" : "";
      const suffix = end < block.text.length ? "…" : "";
      matches.push({
        block,
        occurrences,
        snippet: `${prefix}${block.text.slice(start, end)}${suffix}`
      });
    }
    elements.searchStatus.textContent = matches.length
      ? `找到 ${matches.length} 个包含“${query}”的段落`
      : `没有找到“${query}”`;
    elements.searchResults.innerHTML = matches.length
      ? matches.slice(0, 100).map((match) => `
          <button class="search-result" type="button" data-search-block="${escapeHtml(match.block.blockId)}">
            <span class="search-result-meta">
              <span>第 ${match.block.index + 1} 段 · ${match.block.type === "heading" ? "标题" : "正文"}</span>
              <span>${match.occurrences} 处匹配</span>
            </span>
            <p class="search-result-snippet">${formatSearchSnippet(match.snippet, query)}</p>
          </button>
        `).join("")
      : `<p class="search-empty">换一个关键词试试，搜索会覆盖标题和全部正文段落。</p>`;
  }

  function jumpToSearchResult(blockId) {
    if (state.settings.translationMode === "translated") setTranslationMode("paired");
    const block = getVisibleOriginalBlock(blockId);
    if (!block) return;
    elements.searchDialog.close();
    block.scrollIntoView({ behavior: "smooth", block: "center" });
    block.classList.remove("block-flash");
    requestAnimationFrame(() => block.classList.add("block-flash"));
  }

  function countWords(text) {
    return (text.match(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g) || []).length;
  }

  function isTranslatableBlock(block) {
    return !["code", "page-break"].includes(block.type) &&
      /[A-Za-z]/.test(block.text) &&
      block.text.trim().length > 1;
  }

  // 真正要送翻译的段落：能翻的，且没有被框成「不翻」的
  function translatableBlocks() {
    return state.blocks.filter(
      (block) => isTranslatableBlock(block) && !isNoTranslateBlock(block)
    );
  }

  function skippedTranslatableCount() {
    return countSkippedTranslatable(state.skipBlockIds);
  }

  function translationCacheKey(block) {
    if (!state.document) return "";
    return [
      state.document.id,
      block.blockId,
      state.api.model,
      hashText(block.text)
    ].join("|");
  }

  function getCachedTranslationEntry(block) {
    return state.translations.get(translationCacheKey(block)) || null;
  }

  function getCachedTranslation(block) {
    const entry = getCachedTranslationEntry(block);
    return entry?.text || "";
  }

  async function loadCachedTranslations() {
    state.translations = new Map();
    if (!state.document) {
      renderTranslations();
      syncTranslationControls();
      return;
    }
    try {
      const cached = await getTranslations(state.document.id);
      for (const entry of cached) {
        if (entry.model === state.api.model && entry.sourceHash === hashText(
          state.blocks.find((block) => block.blockId === entry.blockId)?.text || ""
        )) {
          state.translations.set(entry.key, entry);
        }
      }
    } catch {
      state.translations = new Map();
    }
    renderTranslations();
    syncTranslationControls();
  }

  function renderTranslations() {
    // 对照方式只听用户的：窗口变窄不再偷偷改成「上下对照」。
    // 以前这里小于 1200 就降级，窄屏点左右对照会被立刻弹回上下，看起来像按钮失灵。
    const mode = state.settings.translationMode || "original";
    const isPdf = state.document?.format === "pdf";
    elements.documentView.classList.toggle("is-split-mode", mode === "split");
    elements.documentBlocks.hidden = mode === "split";
    const usePdfPairs = mode === "split" && isPdf;
    const immersive = usePdfPairs;
    if (!usePdfPairs) {
      state.pdfSourceScroll = null;
      state.pdfTranslationScroll = null;
    }
    const wasPdfSplit = document.documentElement.classList.contains("is-pdf-split");
    document.documentElement.classList.toggle("is-pdf-split", immersive);
    if (immersive && !wasPdfSplit) {
      setLeftPanelVisible(false);
      setRightPanelVisible(false);
    }
    elements.splitReader.hidden = mode !== "split" || usePdfPairs;
    elements.pdfPairedView.hidden = !immersive;
    elements.translationModeControl.querySelectorAll("button").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.translationMode === mode);
    });
    const byBlock=new Map(state.blocks.map(b=>[b.blockId,b]));
    const byTranslation=new Map([...elements.documentBlocks.querySelectorAll("[data-translation-for]")].map(el=>[el.dataset.translationFor,el]));
    elements.documentBlocks.querySelectorAll(".reader-block").forEach((blockElement) => {
      const block=byBlock.get(blockElement.dataset.blockId);
      if (!block) return;
      const translation = getCachedTranslationEntry(block);
      const container=byTranslation.get(block.blockId);
      if (!container) return;
      renderTranslationContent(container, block, translation);
      container.hidden = (!translation && !isNoTranslateBlock(block)) || mode === "original";
      blockElement.classList.toggle("is-translation-hidden", mode === "translated" && Boolean(translation) && !isNoTranslateBlock(block));
    });
    if (mode === "split") {
      if (usePdfPairs) renderPdfPairedView();
      else renderSplitView();
    }
  }

  function setTranslationMode(mode) {
    if (!["original", "paired", "split", "translated"].includes(mode)) return;
    clearLinkedSentence();
    state.splitSyncGuard = 0;
    state.pdfProgrammatic = { side: null, until: 0 };
    state.pdfPendingSourceBlock = null;
    state.settings.translationMode = mode;
    saveReaderSettings();
    renderTranslations();
  }

  function renderSplitView() {
    if (elements.splitReader.hidden) return;
    const originalScroll = elements.splitOriginalContent.scrollTop;
    const translationScroll = elements.splitTranslationContent.scrollTop;
    const translationFragment = document.createDocumentFragment();
    for (const block of state.blocks) {
      if (block.type === "page-break") continue;
      const translation = getCachedTranslationEntry(block);
      translationFragment.appendChild(createSplitTranslationElement(block, translation));
    }
    elements.splitTranslationContent.replaceChildren(translationFragment);

    if (state.document.format === "docx" && state.document.sourceHtml) {
      renderDocxOriginal();
    } else {
      const originalFragment = document.createDocumentFragment();
      for (const block of state.blocks) {
        const blockElement = elements.documentBlocks.querySelector(
          `[data-block-id="${CSS.escape(block.blockId)}"]`
        );
        if (!blockElement) continue;
        const originalClone = blockElement.cloneNode(true);
        originalClone.classList.remove("is-translation-hidden");
        originalFragment.appendChild(originalClone);
      }
      elements.splitOriginalContent.replaceChildren(originalFragment);
    }
    requestAnimationFrame(() => {
      elements.splitOriginalContent.scrollTop = originalScroll;
      elements.splitTranslationContent.scrollTop = translationScroll;
    });
  }

  function renderTranslationContent(container, block, translation) {
    container.replaceChildren();
    const skipped = isNoTranslateBlock(block);
    container.classList.toggle("is-no-translate", skipped);
    if (skipped) {
      // 表格、公式这类硬翻出来只会更乱，这里只留一句说明，原文照常显示
      container.textContent = translation?.text
        ? "已标记不翻译（旧译文保留，去掉标记即可恢复）"
        : "已标记不翻译";
      return;
    }
    if (!translation) return;
    const sentences = Array.isArray(translation.sentences)
      ? translation.sentences.filter((sentence) => sentence?.target)
      : [];
    if (!sentences.length) {
      container.textContent = translation.text || "";
      return;
    }
    sentences.forEach((sentence, index) => {
      const span = document.createElement("span");
      span.className = "translation-sentence";
      span.dataset.translationSentence = String(index);
      if (Number.isInteger(sentence.start)) {
        span.dataset.sourceStart = String(sentence.start);
      }
      if (Number.isInteger(sentence.end)) {
        span.dataset.sourceEnd = String(sentence.end);
      }
      span.textContent = sentence.target;
      container.appendChild(span);
      if (index < sentences.length - 1) container.appendChild(document.createTextNode(" "));
    });
  }

  function createSplitTranslationElement(block, translation) {
    if (block.type === "image") {
      const figure = document.createElement("figure");
      figure.className = "split-translation-block pdf-visual-block";
      figure.dataset.splitBlockId = block.blockId;
      const layout = block.pdfLayout;
      if (layout?.bounds && layout.pageWidth) {
        const left = Math.max(0, Math.min(48, layout.bounds.x / layout.pageWidth * 100));
        const width = Math.max(
          22,
          Math.min(100 - left, layout.bounds.width / layout.pageWidth * 100)
        );
        figure.style.setProperty("--source-left", `${left}%`);
        figure.style.setProperty("--source-width", `${width}%`);
      }
      const image = document.createElement("img");
      image.alt = block.pdfLayout?.assetKind === "formula" ? "公式原图" : "文档原图";
      image.hidden = true;
      const status = document.createElement("span");
      status.className = "pdf-visual-status";
      status.textContent = "原图加载中…";
      figure.append(image, status);
      void hydratePdfBlockImage(figure, block);
      return figure;
    }
    const element = document.createElement(
      block.type === "heading" ? "h3" : block.type === "quote" ? "blockquote" : block.type === "code" ? "pre" : "p"
    );
    element.className = [
      "split-translation-block",
      block.type === "heading" ? "split-translation-heading" : "",
      block.type === "list" ? "split-translation-list" : "",
      block.type === "quote" ? "split-translation-quote" : "",
      block.type === "code" ? "split-translation-code" : "",
      translation ? "" : "split-translation-missing"
    ].filter(Boolean).join(" ");
    element.dataset.splitBlockId = block.blockId;
    element.dataset.sourceText = block.text.slice(0, 180);
    if (block.type === "code") {
      element.textContent = block.text;
    } else if (isNoTranslateBlock(block)) {
      element.classList.add("split-translation-skipped");
      element.textContent = "已标记不翻译";
    } else if (translation) {
      renderTranslationContent(element, block, translation);
    } else {
      element.textContent = "尚未翻译";
    }
    return element;
  }

  async function hydratePdfBlockImage(figure, block) {
    if (!block.pdfLayout?.bounds || !state.pdfDocument) return;
    const image = figure.querySelector("img");
    const status = figure.querySelector(".pdf-visual-status");
    if (!image) return;
    const key = `${state.document?.id}:${block.blockId}`;
    try {
      let dataUrl = state.pdfBlockImageCache.get(key);
      if (!dataUrl) {
        const pdfjs = await loadPdfJs();
        const page = await state.pdfDocument.getPage(block.pdfLayout.page);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2.4, Math.max(1, 1100 / base.width));
        const viewport = page.getViewport({ scale });
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const full = document.createElement("canvas");
        full.width = Math.floor(viewport.width * ratio);
        full.height = Math.floor(viewport.height * ratio);
        const context = full.getContext("2d");
        await page.render({
          canvasContext: context,
          viewport,
          transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0]
        }).promise;
        const bounds = block.pdfLayout.bounds;
        const [x1, y1, x2, y2] = viewport.convertToViewportRectangle([
          bounds.x,
          bounds.y,
          bounds.x + bounds.width,
          bounds.y + bounds.height
        ]);
        const left = Math.max(0, Math.min(x1, x2) * ratio - 2);
        const top = Math.max(0, Math.min(y1, y2) * ratio - 2);
        const width = Math.max(1, Math.min(full.width - left, Math.abs(x2 - x1) * ratio + 4));
        const height = Math.max(1, Math.min(full.height - top, Math.abs(y2 - y1) * ratio + 4));
        const crop = document.createElement("canvas");
        crop.width = Math.ceil(width);
        crop.height = Math.ceil(height);
        crop.getContext("2d").drawImage(
          full,
          left,
          top,
          width,
          height,
          0,
          0,
          crop.width,
          crop.height
        );
        dataUrl = crop.toDataURL("image/jpeg", 0.92);
        state.pdfBlockImageCache.set(key, dataUrl);
      }
      image.src = dataUrl;
      image.hidden = false;
      status?.remove();
    } catch {
      if (status) status.textContent = "原图暂时无法显示";
    }
  }

  function getPdfPageGroups() {
    const groups = new Map();
    let currentPage = 1;
    for (const block of state.blocks) {
      if (block.type === "page-break") {
        currentPage = block.page || currentPage;
        if (!groups.has(currentPage)) groups.set(currentPage, []);
        continue;
      }
      if (!groups.has(currentPage)) groups.set(currentPage, []);
      if (
        (block.text || block.type === "image") &&
        !["code", "page-break"].includes(block.type)
      ) {
        groups.get(currentPage).push(block);
      }
    }
    return groups;
  }

  function renderPdfPairedView() {
    if (elements.pdfPairedView.hidden) return;
    const groups = getPdfPageGroups();
    const pageCount = state.pdfDocument?.numPages || Math.max(1, ...groups.keys());
    const shell = document.createElement("div");
    shell.className = "pdf-synced-reader";

    const sourcePane = document.createElement("section");
    sourcePane.className = "pdf-synced-pane pdf-synced-source";
    const sourceHeader = document.createElement("header");
    sourceHeader.className = "pdf-synced-header";
    sourceHeader.innerHTML = "<span>ORIGINAL PDF</span><strong>原文</strong>";
    const sourceScroll = document.createElement("div");
    sourceScroll.className = "pdf-synced-scroll";
    sourceScroll.dataset.pdfScroll = "source";
    sourceScroll.addEventListener(
      "scroll",
      () => syncPdfScroll("source"),
      { passive: true }
    );
    sourcePane.append(sourceHeader, sourceScroll);

    const translationPane = document.createElement("section");
    translationPane.className = "pdf-synced-pane pdf-synced-translation";
    const translationHeader = document.createElement("header");
    translationHeader.className = "pdf-synced-header";
    translationHeader.innerHTML = "<span>TRANSLATION</span><strong>中文译文</strong>";
    const translationScroll = document.createElement("div");
    translationScroll.className = "pdf-synced-scroll";
    translationScroll.dataset.pdfScroll = "translation";
    translationScroll.addEventListener(
      "scroll",
      () => syncPdfScroll("translation"),
      { passive: true }
    );
    translationPane.append(translationHeader, translationScroll);

    shell.append(sourcePane, translationPane);
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const sourcePage = document.createElement("section");
      sourcePage.className = "pdf-synced-source-page";
      sourcePage.dataset.pdfPage = String(pageNumber);
      const sourceLabel = document.createElement("span");
      sourceLabel.className = "pdf-pair-page-label";
      sourceLabel.textContent = `ORIGINAL · PAGE ${pageNumber}`;
      const preview = document.createElement("div");
      preview.className = "pdf-preview-page";
      preview.dataset.pdfPage = String(pageNumber);
      sourcePage.append(sourceLabel, preview);
      sourceScroll.appendChild(sourcePage);

      const translationPage = document.createElement("section");
      translationPage.className = "pdf-synced-translation-page";
      translationPage.dataset.translationPage = String(pageNumber);
      const translationLabel = document.createElement("span");
      translationLabel.className = "pdf-pair-page-label";
      translationLabel.textContent = `TRANSLATION · PAGE ${pageNumber}`;
      translationPage.appendChild(translationLabel);
      const pageBlocks = groups.get(pageNumber) || [];
      if (pageBlocks.length) {
        for (const block of pageBlocks) {
          translationPage.appendChild(
            createSplitTranslationElement(block, getCachedTranslationEntry(block))
          );
        }
      } else {
        const empty = document.createElement("p");
        empty.className = "split-translation-block split-translation-missing";
        empty.textContent = "这一页没有可翻译文字。";
        translationPage.appendChild(empty);
      }
      translationScroll.appendChild(translationPage);
    }
    if (!state.blocks.some((block) => block.pdfLayout)) {
      translationScroll.prepend(createSplitNotice(
        "重新导入这份 PDF 后，可启用原页点词、句级定位和双向滚动。"
      ));
    }
    elements.pdfPairedView.replaceChildren(shell);
    state.pdfSourceScroll = sourceScroll;
    state.pdfTranslationScroll = translationScroll;

    if (state.pdfDocument) {
      setupPdfPreviewObserver();
      requestAnimationFrame(() => {
        const blockId = state.pdfReadingAnchor?.blockId;
        if (blockId) revealPdfSourceBlock(blockId, false);
      });
    } else if (!state.pdfUnavailable) {
      elements.pdfPairedView.querySelectorAll(".pdf-preview-page").forEach((preview) => {
        preview.replaceChildren(createSplitNotice("正在准备原始 PDF 页面…"));
      });
      ensurePdfDocument().then((pdf) => {
        if (!pdf) state.pdfUnavailable = true;
        if (!elements.pdfPairedView.hidden) renderPdfPairedView();
      }).catch(() => {
        state.pdfUnavailable = true;
        renderPdfPairedView();
      });
    } else {
      elements.pdfPairedView.querySelectorAll(".pdf-synced-source-page").forEach((source) => {
        source.replaceChildren(createSplitNotice("未找到原版 PDF 文件。旧版导入的文档需要重新导入一次。"));
      });
    }
  }

  function setupPdfPreviewObserver() {
    if (state.pdfPreviewObserver) state.pdfPreviewObserver.disconnect();
    state.pdfPreviewObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) renderPdfPreviewPage(entry.target);
      }
    }, {
      root: state.pdfSourceScroll,
      rootMargin: "420px 0px"
    });
    elements.pdfPairedView.querySelectorAll(".pdf-preview-page")
      .forEach((page) => state.pdfPreviewObserver.observe(page));
  }

  function createSplitNotice(message) {
    const notice = document.createElement("div");
    notice.className = "split-source-notice";
    notice.textContent = message;
    return notice;
  }

  function renderTextOriginalFallback(message) {
    const fragment = document.createDocumentFragment();
    fragment.appendChild(createSplitNotice(message));
    for (const block of state.blocks) {
      const blockElement = elements.documentBlocks.querySelector(
        `[data-block-id="${CSS.escape(block.blockId)}"]`
      );
      if (!blockElement) continue;
      const clone = blockElement.cloneNode(true);
      clone.classList.remove("is-translation-hidden");
      fragment.appendChild(clone);
    }
    elements.splitOriginalContent.replaceChildren(fragment);
  }

  async function ensurePdfDocument() {
    if (state.pdfDocument) return state.pdfDocument;
    if (!state.document || state.document.format !== "pdf") return null;
    if (state.pdfLoadingPromise) return state.pdfLoadingPromise;
    state.pdfLoadingPromise = (async () => {
      const fileRecord = await getDocumentFile(state.document.id);
      if (!fileRecord?.blob) return null;
      const pdfjs = await loadPdfJs();
      const data = new Uint8Array(await fileRecord.blob.arrayBuffer());
      state.pdfDocument = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
      return state.pdfDocument;
    })().catch(() => null);
    return state.pdfLoadingPromise;
  }

  async function renderPdfPreviewPage(container) {
    if (!state.pdfDocument || container.dataset.rendered === "true" || container.dataset.rendering === "true") return;
    container.dataset.rendering = "true";
    try {
      const pdfjs = await loadPdfJs();
      const pageNumber = Number(container.dataset.pdfPage);
      const page = await state.pdfDocument.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const width = Math.max(320, container.clientWidth - 24);
      const scale = width / baseViewport.width;
      const viewport = page.getViewport({ scale });
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const surface = document.createElement("div");
      surface.className = "pdf-page-surface";
      surface.style.width = `${viewport.width}px`;
      surface.style.height = `${viewport.height}px`;
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      const context = canvas.getContext("2d");
      await page.render({
        canvasContext: context,
        viewport,
        transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0]
      }).promise;
      const textContent = await page.getTextContent();
      const textLayer = document.createElement("div");
      textLayer.className = "pdf-text-layer";
      textLayer.setAttribute("aria-label", `PDF 第 ${pageNumber} 页文字`);
      const textSpans = [];
      for (const item of textContent.items) {
        if (typeof item.str !== "string" || !item.str.trim()) continue;
        const transform = pdfjs.Util.transform(viewport.transform, item.transform);
        const fontHeight = Math.max(1, Math.hypot(transform[2], transform[3]));
        const span = document.createElement("span");
        span.textContent = item.str;
        span.style.left = `${transform[4]}px`;
        span.style.top = `${transform[5] - fontHeight}px`;
        span.style.fontSize = `${fontHeight}px`;
        span.style.fontFamily = "sans-serif";
        textLayer.appendChild(span);
        textSpans.push({ span, width: Math.max(1, item.width * viewport.scale) });
      }
      const blockLayer = document.createElement("div");
      blockLayer.className = "pdf-block-layer";
      for (const block of state.blocks) {
        if (!block.pdfLayout?.bounds || block.pdfLayout.page !== pageNumber) continue;
        const bounds = block.pdfLayout.bounds;
        const [x1, y1, x2, y2] = viewport.convertToViewportRectangle([
          bounds.x,
          bounds.y,
          bounds.x + bounds.width,
          bounds.y + bounds.height
        ]);
        const hit = document.createElement("div");
        hit.className = "pdf-block-hit";
        hit.dataset.pdfBlockId = block.blockId;
        hit.dataset.pdfBlockText = block.text.slice(0, 180);
        hit.style.left = `${Math.min(x1, x2)}px`;
        hit.style.top = `${Math.min(y1, y2)}px`;
        hit.style.width = `${Math.max(2, Math.abs(x2 - x1))}px`;
        hit.style.height = `${Math.max(2, Math.abs(y2 - y1))}px`;
        blockLayer.appendChild(hit);
      }
      surface.append(canvas, textLayer, blockLayer);
      container.replaceChildren(surface);
      for (const { span, width: targetWidth } of textSpans) {
        const measured = span.getBoundingClientRect().width;
        if (measured > 0) span.style.transform = `scaleX(${targetWidth / measured})`;
      }
      container.dataset.rendered = "true";
      container.classList.add("is-rendered");
      state.pdfPreviewObserver?.unobserve(container);
      renderPdfSentenceHighlight();
      const pendingBlockId = state.pdfPendingSourceBlock;
      const pendingBlock = pendingBlockId
        ? state.blocks.find((item) => item.blockId === pendingBlockId)
        : null;
      if (
        pendingBlock?.pdfLayout?.page === pageNumber &&
        state.pdfSourceScroll?.contains(container)
      ) {
        requestAnimationFrame(() => {
          void revealPdfSourceBlock(pendingBlockId, false);
        });
      }
      if (state.pdfScrollOrigin === "source" && !elements.pdfPairedView.hidden) {
        const delay = Math.max(0, state.pdfProgrammatic.until - performance.now() + 30);
        window.setTimeout(() => {
          if (state.pdfScrollOrigin === "source") syncPdfScroll("source");
        }, delay);
      }
    } finally {
      delete container.dataset.rendering;
    }
  }

  function compactDomMap(root) {
    const chars = [];
    const positions = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = node.textContent || "";
      for (let offset = 0; offset < text.length; offset += 1) {
        const char = text[offset];
        if (/\s/.test(char) || char === "\u00ad") continue;
        chars.push(char.normalize("NFKC").toLowerCase());
        positions.push({ node, offset, length: 1 });
      }
    }
    return { chars, positions };
  }

  function rangeForCompactSpan(root, start, end) {
    if (!root || !Number.isInteger(start) || !Number.isInteger(end) || end <= start) {
      return null;
    }
    const map = compactDomMap(root);
    if (start < 0 || end > map.positions.length) return null;
    const first = map.positions[start];
    const last = map.positions[end - 1];
    if (!first || !last) return null;
    const range = document.createRange();
    range.setStart(first.node, first.offset);
    range.setEnd(last.node, last.offset + last.length);
    return range;
  }

  function clearLinkedSentence() {
    state.linkedSentenceHighlight = null;
    if (typeof CSS !== "undefined" && CSS.highlights) {
      CSS.highlights.delete("cizhe-linked-sentence");
    }
    elements.splitOriginalContent.querySelectorAll(".sentence-source-fallback")
      .forEach((element) => element.classList.remove("sentence-source-fallback"));
    elements.pdfPairedView.querySelectorAll(".pdf-sentence-highlight")
      .forEach((element) => element.remove());
  }

  function renderPdfSentenceHighlight() {
    elements.pdfPairedView.querySelectorAll(".pdf-sentence-highlight")
      .forEach((element) => element.remove());
    elements.pdfPairedView.querySelectorAll(".is-sentence-focus")
      .forEach((element) => element.classList.remove("is-sentence-focus"));
    const link = state.linkedSentenceHighlight;
    if (!link || state.document?.format !== "pdf") return;
    const block = state.blocks.find((item) => item.blockId === link.blockId);
    if (!block?.pdfLayout) return;
    const preview = elements.pdfPairedView.querySelector(
      `.pdf-preview-page[data-pdf-page="${block.pdfLayout.page}"]`
    );
    if (!preview?.classList.contains("is-rendered")) {
      if (preview) renderPdfPreviewPage(preview);
      return;
    }
    const surface = preview.querySelector(".pdf-page-surface");
    const textLayer = preview.querySelector(".pdf-text-layer");
    if (!surface || !textLayer) return;
    const pageMap = compactDomMap(textLayer);
    const pageText = pageMap.chars.join("");
    const blockText = compactReaderText(block.text);
    const blockStart = pageText.indexOf(blockText);
    const range = blockStart >= 0
      ? rangeForCompactSpan(
          textLayer,
          blockStart + link.start,
          blockStart + link.end
        )
      : null;
    if (!range) {
      const hit = surface.querySelector(
        `[data-pdf-block-id="${CSS.escape(block.blockId)}"]`
      );
      if (hit) hit.classList.add("is-sentence-focus");
      return;
    }
    const surfaceRect = surface.getBoundingClientRect();
    for (const rect of range.getClientRects()) {
      if (!rect.width || !rect.height) continue;
      const highlight = document.createElement("span");
      highlight.className = "pdf-sentence-highlight";
      highlight.style.left = `${rect.left - surfaceRect.left}px`;
      highlight.style.top = `${rect.top - surfaceRect.top}px`;
      highlight.style.width = `${rect.width}px`;
      highlight.style.height = `${rect.height}px`;
      surface.querySelector(".pdf-block-layer")?.appendChild(highlight);
    }
  }

  function renderTextSentenceHighlight() {
    if (typeof CSS !== "undefined" && CSS.highlights) {
      CSS.highlights.delete("cizhe-linked-sentence");
    }
    elements.splitOriginalContent.querySelectorAll(".sentence-source-fallback")
      .forEach((element) => element.classList.remove("sentence-source-fallback"));
    const link = state.linkedSentenceHighlight;
    if (!link || state.document?.format === "pdf") return;
    const root = elements.splitReader.hidden
      ? elements.documentBlocks
      : elements.splitOriginalContent;
    const block = root.querySelector(
      `[data-block-id="${CSS.escape(link.blockId)}"]`
    ) || elements.splitOriginalContent.querySelector(
      `[data-block-id="${CSS.escape(link.blockId)}"]`
    );
    if (!block) return;
    const range = rangeForCompactSpan(block, link.start, link.end);
    if (
      range &&
      typeof CSS !== "undefined" &&
      CSS.highlights &&
      typeof Highlight !== "undefined"
    ) {
      CSS.highlights.set("cizhe-linked-sentence", new Highlight(range));
    } else {
      block.classList.add("sentence-source-fallback");
    }
  }

  function setLinkedSentence(blockId, start, end) {
    clearLinkedSentence();
    if (!blockId || !Number.isInteger(start) || !Number.isInteger(end)) return;
    state.linkedSentenceHighlight = { blockId, start, end };
    renderPdfSentenceHighlight();
    renderTextSentenceHighlight();
  }

  function translationSentenceLink(event) {
    const sentence = event.target.closest(".translation-sentence");
    if (!sentence) return null;
    const block = sentence.closest("[data-split-block-id]");
    return {
      sentence,
      blockId: block?.dataset.splitBlockId || "",
      start: Number(sentence.dataset.sourceStart),
      end: Number(sentence.dataset.sourceEnd)
    };
  }

  function flashReaderBlock(element) {
    if (!element) return;
    element.classList.remove("block-flash");
    requestAnimationFrame(() => element.classList.add("block-flash"));
  }

  function scrollWithin(root, target, ratio = 0.28, behavior = "smooth") {
    if (!root || !target) return;
    const rootRect = root.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const top = root.scrollTop + targetRect.top - rootRect.top -
      Math.max(20, (root.clientHeight - targetRect.height) * ratio);
    root.scrollTo({ top: Math.max(0, top), behavior });
  }

  function pdfTranslationElement(blockId) {
    return state.pdfTranslationScroll?.querySelector(
      `[data-split-block-id="${CSS.escape(blockId)}"]`
    ) || null;
  }

  function pdfSourceHit(blockId) {
    return state.pdfSourceScroll?.querySelector(
      `[data-pdf-block-id="${CSS.escape(blockId)}"]`
    ) || null;
  }

  function clearPdfSyncHighlights() {
    elements.pdfPairedView.querySelectorAll(".is-sync-anchor")
      .forEach((element) => element.classList.remove("is-sync-anchor"));
  }

  function clearAutoLocatedTranslation() {
    elements.pdfPairedView.querySelectorAll(".is-auto-located")
      .forEach((element) => element.classList.remove("is-auto-located"));
  }

  function markPdfSyncPair(blockId) {
    clearPdfSyncHighlights();
    // 不要在这里清句级高亮：定位一次会连带触发滚动同步，同步又回头清掉刚点亮的句子，
    // 用户只看到整块绿框、看不到是哪一句。句级高亮由它自己的定时器收尾。
    pdfSourceHit(blockId)?.classList.add("is-sync-anchor");
    pdfTranslationElement(blockId)?.classList.add("is-sync-anchor");
  }

  function locatePdfSelectionTranslation(blockId, selectedText) {
    if (
      !blockId ||
      state.document?.format !== "pdf" ||
      state.settings.translationMode !== "split"
    ) {
      return;
    }
    const block = state.blocks.find((item) => item.blockId === blockId);
    const translation = block ? getCachedTranslationEntry(block) : null;
    focusReaderBlock(blockId);
    const translated = pdfTranslationElement(blockId);
    if (!translated) return;
    clearAutoLocatedTranslation();
    const needle = compactReaderText(selectedText);
    const indexes = translation?.sentences?.length && needle
      ? translation.sentences.flatMap((sentence, index) => {
          const source = compactReaderText(sentence.source);
          return source && (source.includes(needle) || needle.includes(source))
            ? [index]
            : [];
        })
      : [];
    const targets = indexes.length
      ? indexes.map((index) => translated.querySelector(
          `[data-translation-sentence="${index}"]`
        )).filter(Boolean)
      : [translated];
    targets.forEach((element) => element.classList.add("is-auto-located"));
    window.clearTimeout(state.pdfLocateTimer);
    state.pdfLocateTimer = window.setTimeout(() => clearAutoLocatedTranslation(), 2800);
    if (targets[0] && state.pdfTranslationScroll) {
      state.pdfProgrammatic = { side: "translation", until: performance.now() + 520 };
      scrollWithin(state.pdfTranslationScroll, targets[0], 0.45);
    }
  }

  function matchTranslationSentences(entry, selected) {
    const sentences = entry?.sentences || [];
    const needle = compactReaderText(selected?.term || "");
    if (!needle) return [];
    const indexes = [];
    sentences.forEach((sentence, index) => {
      if (!sentence?.target) return;
      const source = compactReaderText(sentence.source || "");
      if (!source) return;
      if (source.includes(needle) || needle.includes(source)) indexes.push(index);
    });
    if (indexes.length) return indexes;
    // 跨句选中（「第一句。 第二句的前半截」）时两句都「不包含」选区，整句判据会全部落空，
    // 只能滚到段落、点不到句子。这里按词重叠挑最接近的一句，够长（≥3 个实词）才认。
    const words = new Set(
      (String(selected?.term || "").toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [])
    );
    if (words.size < 3) return [];
    const scored = [];
    sentences.forEach((sentence, index) => {
      if (!sentence?.target) return;
      const own = (String(sentence.source || "").toLowerCase().match(/[a-z][a-z'-]{2,}/g) || []);
      if (!own.length) return;
      const shared = own.filter((word) => words.has(word)).length;
      scored.push({ index, score: shared / own.length });
    });
    scored.sort((left, right) => right.score - left.score);
    return scored.length && scored[0].score >= 0.3 ? [scored[0].index] : [];
  }

  function revealPairedTranslation(blockId, selected) {
    const blockElement = elements.documentBlocks.querySelector(
      `.reader-block[data-block-id="${CSS.escape(blockId)}"]`
    );
    const container = elements.documentBlocks.querySelector(
      `[data-translation-for="${CSS.escape(blockId)}"]`
    );
    elements.documentBlocks.querySelectorAll(".translation-sentence.is-auto-located")
      .forEach((element) => element.classList.remove("is-auto-located"));
    const block = state.blocks.find((item) => item.blockId === blockId);
    const entry = block ? getCachedTranslationEntry(block) : null;
    const translationVisible = Boolean(container && !container.hidden);
    const base = translationVisible ? container : blockElement;
    if (!base) return;
    let firstSentence = null;
    if (translationVisible && entry?.sentences?.length) {
      matchTranslationSentences(entry, selected).forEach((index) => {
        const sentence = container.querySelector(
          `.translation-sentence[data-translation-sentence="${index}"]`
        );
        if (!sentence) return;
        sentence.classList.add("is-auto-located");
        if (!firstSentence) firstSentence = sentence;
      });
    }
    (firstSentence || base).scrollIntoView({ block: "center", behavior: "smooth" });
    flashReaderBlock(base);
  }

  // 左右对照里定位：滚动右栏到对应段，按句子高亮（和 PDF 那套行为对齐）
  function revealSplitTranslation(blockId, selected) {
    const target = elements.splitTranslationContent.querySelector(
      `[data-split-block-id="${CSS.escape(blockId)}"]`
    );
    if (!target) return false;
    elements.splitTranslationContent.querySelectorAll(".is-auto-located")
      .forEach((element) => element.classList.remove("is-auto-located"));
    const block = state.blocks.find((item) => item.blockId === blockId);
    const entry = block ? getCachedTranslationEntry(block) : null;
    let firstSentence = null;
    if (entry?.sentences?.length) {
      matchTranslationSentences(entry, selected).forEach((index) => {
        const sentence = target.querySelector(
          `.translation-sentence[data-translation-sentence="${index}"]`
        );
        if (!sentence) return;
        sentence.classList.add("is-auto-located");
        if (!firstSentence) firstSentence = sentence;
      });
    }
    const anchor = firstSentence || target;
    anchor.classList.add("is-auto-located");
    scrollWithin(elements.splitTranslationContent, anchor, 0.4);
    window.setTimeout(() => anchor.classList.remove("is-auto-located"), 2600);
    return true;
  }

  // ---------- 划词双向定位 ----------
  // 原文 → 译文：对照模式下选一句就滚过去（T01f 之前这条路径根本没有入口）
  function scheduleAutoLocate(blockId, text) {
    const mode = state.settings.translationMode;
    if (mode !== "split" && mode !== "paired") return;
    const words = (String(text || "").match(/[A-Za-z][A-Za-z'-]*/g) || []).length;
    if (words < 3) return;
    const now = performance.now();
    if (now - (state.autoLocateAt || 0) < 260) return;
    state.autoLocateAt = now;
    window.setTimeout(() => {
      if (state.selected?.blockId !== blockId) return;
      autoLocateTranslation(blockId, text);
    }, 80);
  }

  function autoLocateTranslation(blockId, text) {
    const mode = state.settings.translationMode;
    const isPdf = state.document?.format === "pdf";
    if (mode === "split") {
      if (isPdf && !elements.pdfPairedView.hidden) {
        locatePdfSelectionTranslation(blockId, text);
      } else {
        revealSplitTranslation(blockId, { term: text });
      }
      return;
    }
    if (mode === "paired") revealPairedTranslation(blockId, { term: text });
  }

  // 译文容器：split 的右栏、paired 里紧跟在原文块后的译文块、PDF 对照的译文栏。
  // 不能用「选区是否在原文根容器内」来判：paired 的译文块就住在 #documentBlocks 里，
  // 和原文同根，在译文里划词会被当成原文选区（中文又过不了字母校验），最后静默无反应。
  function selectionInTranslationPane(selection) {
    const node = selection?.anchorNode;
    const element = node && (node.nodeType === 1 ? node : node.parentElement);
    if (!element?.closest) return false;
    return Boolean(element.closest(
      "#splitTranslationContent, .split-translation-block, .block-translation[data-translation-for], .pdf-synced-translation"
    ));
  }

  // 译文 → 原文：选区落在译文容器里，取它挂在哪个段落（以及哪一句）上
  function translationSideAnchor(selection) {
    const anchor = selection?.anchorNode;
    const element = anchor && (anchor.nodeType === 1 ? anchor : anchor.parentElement);
    if (!element?.closest) return null;
    const block = element.closest("[data-split-block-id]") ||
      element.closest("[data-translation-for]");
    if (!block) return null;
    const sentence = element.closest("[data-translation-sentence]");
    const index = sentence ? Number(sentence.dataset.translationSentence) : null;
    return {
      blockId: block.dataset.splitBlockId || block.dataset.translationFor || "",
      index: Number.isInteger(index) ? index : null
    };
  }

  function scheduleSourceLocate(side) {
    if (!side?.blockId) return;
    const now = performance.now();
    if (now - (state.sourceLocateAt || 0) < 260) return;
    state.sourceLocateAt = now;
    window.setTimeout(() => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed) return;
      void locateSourceFromTranslation(side.blockId, side.index);
    }, 130);
  }

  async function locateSourceFromTranslation(blockId, index) {
    const block = state.blocks.find((item) => item.blockId === blockId);
    if (!block) return;
    const entry = getCachedTranslationEntry(block);
    const sentence = Number.isInteger(index) ? entry?.sentences?.[index] : null;
    const isPdf = state.document?.format === "pdf";
    if (isPdf && !elements.pdfPairedView.hidden) {
      await revealPdfSourceBlock(blockId);
    } else {
      const target = getVisibleOriginalBlock(blockId);
      if (target) {
        if (elements.splitReader.hidden) {
          target.scrollIntoView({ block: "center", behavior: "smooth" });
        } else {
          scrollWithin(elements.splitOriginalContent, target, 0.32);
        }
        flashReaderBlock(target);
      }
    }
    if (sentence && Number.isInteger(sentence.start)) {
      setLinkedSentence(blockId, sentence.start, sentence.end);
      const anchorBlock = isPdf ? null : getVisibleOriginalBlock(blockId);
      if (anchorBlock) {
        const range = rangeForCompactSpan(anchorBlock, sentence.start, sentence.end);
        alignSentenceInView(
          elements.splitReader.hidden ? null : elements.splitOriginalContent,
          anchorBlock,
          range
        );
      }
    }
  }

  // 段内定位：一块比视口还高时，「块顶对齐」只让人看到段首，句子在段尾就等于没定到。
  // 这里按句子的真实位置再滚一次；块没超过视口就不动，交给块对齐那一套。
  function alignSentenceInView(container, element, range, ratio = 0.45) {
    if (!element || !range || !element.getBoundingClientRect) return;
    if (element.getBoundingClientRect().height <= (container ? container.clientHeight : window.innerHeight)) {
      return;
    }
    const rangeRect = range.getBoundingClientRect();
    if (!rangeRect || !rangeRect.height) return;
    if (container) {
      const rect = container.getBoundingClientRect();
      // 落在容器里会连带触发左右栏滚动同步，先把同步闸门拉上，免得它按块顶把句子又拽出去
      state.splitSyncGuard = performance.now() + 650;
      container.scrollTo({
        top: Math.max(0, container.scrollTop + rangeRect.top - rect.top -
          (container.clientHeight - rangeRect.height) * ratio),
        behavior: "smooth"
      });
      return;
    }
    window.scrollTo({
      top: Math.max(0, window.scrollY + rangeRect.top -
        (window.innerHeight - rangeRect.height) * ratio),
      behavior: "smooth"
    });
  }

  function locateSelectionTranslation() {
    const selected = state.selected;
    if (!selected?.blockId) {
      showToast("没能定位到段落，换个位置再选一次", 3000);
      return;
    }
    const mode = state.settings.translationMode;
    if (mode !== "split" && mode !== "paired") {
      // 以前这里会顺手切到对照模式，现在只提醒，改不改由用户决定。
      showToast("先点「上下对照」或「左右对照」，再选这句话定位译文", 4200);
      return;
    }
    const isPdf = state.document?.format === "pdf";
    const block = state.blocks.find((item) => item.blockId === selected.blockId);
    const entry = block ? getCachedTranslationEntry(block) : null;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (isPdf && mode === "split" && !elements.pdfPairedView.hidden) {
          locatePdfSelectionTranslation(selected.blockId, selected.term);
        } else if (mode === "split" && revealSplitTranslation(selected.blockId, selected)) {
          // 左右对照：右栏直接滚到对应译文
        } else {
          revealPairedTranslation(selected.blockId, selected);
        }
      });
    });
    if (!entry) showToast("这一段还没有译文，先点「翻译全文」再回来定位", 3600);
  }

  async function revealPdfSourceBlock(blockId, smooth = true) {
    const block = state.blocks.find((item) => item.blockId === blockId);
    if (!block || !state.pdfSourceScroll) return;
    let hit = pdfSourceHit(blockId);
    if (!hit && block.pdfLayout) {
      state.pdfPendingSourceBlock = blockId;
      const page = state.pdfSourceScroll.querySelector(
        `.pdf-synced-source-page[data-pdf-page="${block.pdfLayout.page}"]`
      );
      if (page) {
        scrollWithin(state.pdfSourceScroll, page, 0.08, smooth ? "smooth" : "auto");
        const preview = page.querySelector(".pdf-preview-page");
        if (preview) await renderPdfPreviewPage(preview);
        for (let attempt = 0; attempt < 8 && !hit; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 35));
          hit = pdfSourceHit(blockId);
        }
      }
    }
    if (!hit) return;
    if (state.pdfPendingSourceBlock === blockId) {
      state.pdfPendingSourceBlock = null;
    }
    scrollWithin(state.pdfSourceScroll, hit, 0.5, smooth ? "smooth" : "auto");
    hit.classList.add("is-sync-anchor");
    hit.classList.add("is-sentence-focus");
    window.setTimeout(() => hit.classList.remove("is-sentence-focus"), 1200);
  }

  function revealPdfTranslationBlock(blockId, smooth = true) {
    const translated = pdfTranslationElement(blockId);
    if (!translated || !state.pdfTranslationScroll) return;
    scrollWithin(
      state.pdfTranslationScroll,
      translated,
      0.5,
      smooth ? "smooth" : "auto"
    );
    translated.classList.add("is-sync-anchor");
    flashReaderBlock(translated);
  }

  function pdfPaneAnchor(root, origin) {
    if (!root) return "";
    const selector = origin === "source"
      ? ".pdf-block-hit[data-pdf-block-id]"
      : "[data-split-block-id]";
    const rootRect = root.getBoundingClientRect();
    const top = rootRect.top + 12;
    const bottom = rootRect.bottom - 12;
    const focusY = rootRect.top + rootRect.height * 0.5;
    const nodes = Array.from(root.querySelectorAll(selector))
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.bottom > top && rect.top < bottom;
      });
    const node = nodes.sort((left, right) => {
      const leftRect = left.getBoundingClientRect();
      const rightRect = right.getBoundingClientRect();
      return Math.abs((leftRect.top + leftRect.bottom) / 2 - focusY) -
        Math.abs((rightRect.top + rightRect.bottom) / 2 - focusY);
    })[0];
    if (!node) return "";
    return origin === "source"
      ? node.dataset.pdfBlockId
      : node.dataset.splitBlockId;
  }

  function syncPdfScroll(origin) {
    const now = performance.now();
    if (
      elements.pdfPairedView.hidden ||
      !state.pdfSourceScroll ||
      !state.pdfTranslationScroll ||
      (
        now < state.pdfProgrammatic.until &&
        ["both", origin].includes(state.pdfProgrammatic.side)
      )
    ) {
      return;
    }
    state.pdfScrollOrigin = origin;
    cancelAnimationFrame(state.pdfSyncFrame);
    state.pdfSyncFrame = requestAnimationFrame(() => {
      const blockId = pdfPaneAnchor(
        origin === "source" ? state.pdfSourceScroll : state.pdfTranslationScroll,
        origin
      );
      if (!blockId) return;
      state.pdfReadingAnchor = { blockId };
      markPdfSyncPair(blockId);
      state.pdfProgrammatic = {
        side: origin === "source" ? "translation" : "source",
        until: performance.now() + 520
      };
      if (origin === "source") revealPdfTranslationBlock(blockId);
      else void revealPdfSourceBlock(blockId);
    });
  }

  function focusReaderBlock(blockId) {
    if (!blockId) return;
    if (state.document?.format === "pdf" && state.settings.translationMode === "split") {
      elements.pdfPairedView.querySelectorAll(".pdf-block-hit.is-sentence-focus")
        .forEach((element) => element.classList.remove("is-sentence-focus"));
      state.pdfReadingAnchor = { blockId };
      markPdfSyncPair(blockId);
      state.pdfProgrammatic = { side: "both", until: performance.now() + 800 };
      void revealPdfSourceBlock(blockId);
      revealPdfTranslationBlock(blockId);
      return;
    }
    const translated = elements.splitTranslationContent.querySelector(
      `[data-split-block-id="${CSS.escape(blockId)}"]`
    );
    flashReaderBlock(translated);
    scrollWithin(elements.splitTranslationContent, translated);
  }

  function pdfBlockAtPoint(surface, clientX, clientY) {
    return Array.from(surface.querySelectorAll(".pdf-block-hit"))
      .find((hit) => {
        const rect = hit.getBoundingClientRect();
        return clientX >= rect.left - 3 &&
          clientX <= rect.right + 3 &&
          clientY >= rect.top - 3 &&
          clientY <= rect.bottom + 3;
      }) || null;
  }

  function wordAtCaret(range) {
    if (!range || range.startContainer.nodeType !== Node.TEXT_NODE) return "";
    const text = range.startContainer.textContent || "";
    let offset = Math.min(range.startOffset, Math.max(0, text.length - 1));
    const isWord = (char) => /[A-Za-z'’-]/.test(char || "");
    if (!isWord(text[offset]) && isWord(text[offset - 1])) offset -= 1;
    if (!isWord(text[offset])) return "";
    let start = offset;
    let end = offset + 1;
    while (start > 0 && isWord(text[start - 1])) start -= 1;
    while (end < text.length && isWord(text[end])) end += 1;
    const word = text.slice(start, end)
      .replace(/^[-’']+|[-’']+$/g, "")
      .trim();
    return /[A-Za-z]/.test(word) ? word : "";
  }

  function handlePdfTextClick(event) {
    if (window.getSelection()?.toString().trim()) return;
    const surface = event.target.closest(".pdf-page-surface");
    if (!surface) return;
    const hit = pdfBlockAtPoint(surface, event.clientX, event.clientY);
    const block = hit
      ? state.blocks.find((item) => item.blockId === hit.dataset.pdfBlockId)
      : null;
    let range = document.caretRangeFromPoint
      ? document.caretRangeFromPoint(event.clientX, event.clientY)
      : null;
    if (!range && document.caretPositionFromPoint) {
      const position = document.caretPositionFromPoint(event.clientX, event.clientY);
      if (position) {
        range = document.createRange();
        range.setStart(position.offsetNode, position.offset);
        range.collapse(true);
      }
    }
    const term = wordAtCaret(range);
    clearLinkedSentence();
    surface.querySelectorAll(".pdf-block-hit.is-sentence-focus")
      .forEach((element) => element.classList.remove("is-sentence-focus"));
    hit?.classList.add("is-sentence-focus");
    if (block) locatePdfSelectionTranslation(block.blockId, term || block.text);
    if (term && block) {
      openLookup(term,extractSentence(block.text,term),block.blockId);
    }
  }

  function handleTranslationSentenceOver(event) {
    const link = translationSentenceLink(event);
    if (!link) return;
    setLinkedSentence(link.blockId, link.start, link.end);
  }

  function handleTranslationClick(event) {
    if (window.getSelection()?.toString().trim()) return;
    const link = translationSentenceLink(event);
    const block = event.target.closest("[data-split-block-id]");
    if (!block) return;
    if (link && Number.isInteger(link.start)) {
      setLinkedSentence(link.blockId, link.start, link.end);
    }
    focusReaderBlock(block.dataset.splitBlockId);
  }

  function splitPaneAnchor(root, selector) {
    const nodes = Array.from(root.querySelectorAll(selector));
    if (!nodes.length) return null;
    const rootRect = root.getBoundingClientRect();
    const focusY = rootRect.top + rootRect.height * 0.38;
    const node = nodes.find((element) => {
      const rect = element.getBoundingClientRect();
      return rect.bottom > focusY;
    }) || nodes[nodes.length - 1];
    return {
      id: selector.includes("split-block-id")
        ? node.dataset.splitBlockId
        : node.dataset.blockId
    };
  }

  function syncSplitScroll(origin) {
    if (elements.splitReader.hidden || performance.now() < state.splitSyncGuard) return;
    cancelAnimationFrame(state.splitSyncFrame);
    state.splitSyncFrame = requestAnimationFrame(() => {
      const source = origin === "source"
        ? elements.splitOriginalContent
        : elements.splitTranslationContent;
      const target = origin === "source"
        ? elements.splitTranslationContent
        : elements.splitOriginalContent;
      const selector = origin === "source"
        ? ".reader-block[data-block-id]"
        : ".split-translation-block[data-split-block-id]";
      const anchor = splitPaneAnchor(source, selector);
      if (!anchor?.id) return;
      const counterpart = origin === "source"
        ? target.querySelector(`[data-split-block-id="${CSS.escape(anchor.id)}"]`)
        : target.querySelector(`[data-block-id="${CSS.escape(anchor.id)}"]`);
      if (!counterpart) return;
      state.splitSyncGuard = performance.now() + 650;
      // 锚点按 38% 高度取、落点也按 38% 放，来回滚才不会被自己拽得上下漂
      scrollWithin(target, counterpart, 0.38);
    });
  }

  function renderDocxOriginal() {
    const dom = new DOMParser().parseFromString(state.document.sourceHtml, "text/html");
    dom.querySelectorAll("script, style, iframe, object, embed, form, input, button, textarea").forEach((node) => node.remove());
    dom.querySelectorAll("*").forEach((element) => {
      for (const attribute of [...element.attributes]) {
        if (/^on/i.test(attribute.name)) element.removeAttribute(attribute.name);
        if (["href", "src"].includes(attribute.name) && /^\s*javascript:/i.test(attribute.value)) {
          element.removeAttribute(attribute.name);
        }
      }
    });
    const wrapper = document.createElement("div");
    wrapper.className = "docx-source-content";
    wrapper.innerHTML = dom.body.innerHTML;
    makeWordsInteractive(wrapper);
    elements.splitOriginalContent.replaceChildren(wrapper);
  }

  function makeWordsInteractive(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest("button, script, style")) continue;
      if (/[A-Za-z]+(?:['’\-][A-Za-z]+)*/.test(node.nodeValue)) textNodes.push(node);
    }
    for (const textNode of textNodes) {
      const text = textNode.nodeValue;
      const pattern = /[A-Za-z]+(?:['’\-][A-Za-z]+)*/g;
      let cursor = 0;
      let match;
      const fragment = document.createDocumentFragment();
      while ((match = pattern.exec(text)) !== null) {
        fragment.appendChild(document.createTextNode(text.slice(cursor, match.index)));
        const after = match.index + match[0].length;
        const trailing = WORD_TRAILING.exec(text.slice(after))[0];
        const word = document.createElement("button");
        word.type = "button";
        word.className = "reader-word";
        word.dataset.term = match[0];
        word.textContent = match[0] + trailing;
        fragment.appendChild(word);
        cursor = after + trailing.length;
        pattern.lastIndex = cursor;
      }
      fragment.appendChild(document.createTextNode(text.slice(cursor)));
      textNode.replaceWith(fragment);
    }
  }

  function syncTranslationControls() {
    const blocks = translatableBlocks();
    const translated = blocks.filter((block) => getCachedTranslation(block)).length;
    const skipped = skippedTranslatableCount();
    elements.documentBlocks.classList.toggle("is-translating", state.translationRunning);
    elements.stopTranslationButton.hidden = !state.translationRunning;
    elements.translateDocumentButton.hidden = state.translationRunning;
    elements.reparsePdfButton.hidden = state.document?.format !== "pdf";
    elements.reparsePdfButton.disabled = state.translationRunning;
    elements.surgeryButton.disabled = state.translationRunning;
    elements.translateDocumentButton.disabled = state.translationRunning || blocks.length === 0;
    elements.translateDocumentButton.textContent = translated > 0 && translated < blocks.length
      ? "继续翻译"
      : "翻译全文";
    if (state.translationRunning) return;
    const progress = !blocks.length
      ? (skipped ? `全部 ${skipped} 段都标记了不翻` : "没有可翻译段落")
      : translated
        ? `${translated} / ${blocks.length} 段已翻译${skipped ? ` · ${skipped} 段不翻` : ""}`
        : skipped
          ? `尚未翻译 · ${skipped} 段不翻`
          : "尚未翻译";
    const notice = state.translationNotice &&
      state.translationNotice.docId === state.document?.id
      ? state.translationNotice.text
      : "";
    // 上次是中断停下的，把原因留在状态栏：只亮几秒的提示条容易被错过
    elements.translationStatus.textContent = notice
      ? (translated ? `${notice} · ${progress}` : notice)
      : progress;
  }

  function translatePayloadBlocks(parsed, blocks) {
    if (!Array.isArray(parsed.items)) throw new Error("翻译结果缺少 items 数组");
    const byId = new Map(parsed.items.map((item) => [String(item.id), item]));
    return blocks.map((block, index) => {
      const item = byId.get(String(index + 1));
      if (!item) return { block, text: "", sentences: [] };
      if (Array.isArray(item.sentences) && item.sentences.length) {
        const pairs = item.sentences
          .map((sentence) => ({
            source: String(sentence?.source || "").trim(),
            target: String(sentence?.target || "").trim()
          }))
          .filter((sentence) => sentence.source && sentence.target);
        const sourceText = pairs.map((sentence) => sentence.source).join(" ");
        if (
          !pairs.length ||
          textSimilarity(sourceText, block.text) < 0.55
        ) {
          return { block, text: "", sentences: [] };
        }
        const sentences = alignSentenceAnchors(block.text, pairs);
        return {
          block,
          sentences,
          text: sentences.map((sentence) => sentence.target).join(" ")
        };
      }
      const text = String(item.text || "").trim();
      return {
        block,
        text,
        sentences: text
          ? [{ source: block.text, target: text, start: 0, end: null, anchor: block.text }]
          : []
      };
    });
  }

  async function translateBlockBatch(blocks, signal) {
    const system = `你是专业英文到简体中文翻译器。
把输入的每个段落按英文原句准确翻译成简体中文，并保持原意、语气和专业术语。
只返回合法 JSON，不要 Markdown，不要解释：
{"items":[{"id":"段落ID","sentences":[{"source":"英文原句","target":"中文译句"}]}]}
要求：
1. id 必须与输入完全一致。
2. 每个段落都返回，不合并、不遗漏段落。
3. sentences 必须按原文顺序覆盖整段，每项对应一个英文句子；不能把整段塞进一个句子，除非它本来只有一句。
4. source 尽量逐字保留输入原文，只修正明确的 PDF 提取错误，如多余空格、断词和错位上下标；不确定时保持原样。
5. 一句英文可以翻译成多句中文，但必须放在同一个 target 中。不要合并两个 source。
6. 标题也要翻译，但不要增加 Markdown 符号。
7. 不要添加译注、总结或解释。`;
    const retryHint = `

注意：你上一次的回答不是合法 JSON（或缺少 items）。这次只输出一个 JSON 对象本身，
不要 Markdown 代码块、不要前缀后缀、不要换行之外的任何说明。`;
    const payload = JSON.stringify({
      targetLanguage: "简体中文",
      paragraphs: blocks.map((block, index) => ({
        id: String(index + 1),
        text: block.text
      }))
    });
    const baseTokens = Math.max(1800, blocks.length * 760);
    let lastError = null;
    // 一批回答坏了就整篇停下太亏（Science 三栏的 Vassar、Mayer 常在第 3 批踩到）：
    // 先按原样重问一次，第二次还坏才把错误交给上层决定「跳过这一批」。
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const content = await requestChatCompletion([
        { role: "system", content: attempt ? system + retryHint : system },
        { role: "user", content: payload }
      ], attempt ? Math.min(8000, Math.round(baseTokens * 1.6)) : baseTokens, state.api, signal);
      try {
        return translatePayloadBlocks(parseModelJson(content), blocks);
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        lastError = error;
      }
    }
    throw lastError || new Error("模型没有返回有效 JSON");
  }

  async function translateDocument() {
    if (!state.document || state.translationRunning) return;
    if (!isApiConfigured()) {
      openApiDialog();
      showToast("先配置 AI 接口");
      return;
    }
    const blocks = translatableBlocks();
    // 重切后可能出现「只保留了一半译文」的段落，这类也要重新翻译
    const missing = blocks.filter((block) => {
      const entry = getCachedTranslationEntry(block);
      return !entry?.text || entry.partial;
    });
    if (!blocks.length) {
      showToast("这篇文档没有可翻译的文字");
      return;
    }
    if (!missing.length) {
      // 译文早在缓存里：不碰用户选好的对照方式，只告诉他去哪儿看。
      const watching = ["paired", "split", "translated"].includes(state.settings.translationMode);
      showToast(
        watching
          ? "全部段落已有缓存译文"
          : "全部段落已有缓存译文，点「上下对照」或「左右对照」查看",
        watching ? 3200 : 5200
      );
      return;
    }

    const docId = state.document.id;
    state.translationRunning = true;
    state.translationAbort = new AbortController();
    state.translationNotice = null;
    syncTranslationControls();
    // 一次请求能翻多少段是配置项，进度里要把「还要发几次请求、大概多久」说清楚，
    // 否则长篇文档看起来像卡住了。
    const batchSize = Math.min(20, Math.max(1, Number(state.api.batchSize) || 8));
    const totalBatches = Math.ceil(missing.length / batchSize);
    const perBatchSec = 9;
    if (totalBatches >= 8) {
      showToast(
        `共 ${missing.length} 段，约 ${totalBatches} 次请求，预计 ${Math.max(1, Math.round((totalBatches * perBatchSec) / 60))} 分钟`,
        "",
        null,
        6000
      );
    }
    let completed = 0;
    // 未返回的段落数（不是批次数：一批里也可能只丢一段）
    let failedBlocks = 0;
    let consecutiveFailures = 0;
    let lastBatchError = null;
    try {
      for (let index = 0; index < missing.length; index += batchSize) {
        if (state.translationAbort.signal.aborted) throw new DOMException("Aborted", "AbortError");
        const batch = missing.slice(index, index + batchSize);
        const batchNo = Math.floor(index / batchSize) + 1;
        const leftMinutes = ((totalBatches - batchNo + 1) * perBatchSec) / 60;
        const leftLabel = leftMinutes < 1 ? "不到 1 分钟" : `约 ${Math.ceil(leftMinutes)} 分钟`;
        elements.translationStatus.textContent = `正在翻译 ${Math.min(index + batch.length, missing.length)} / ${missing.length} · 第 ${batchNo}/${totalBatches} 批 · 还剩${leftLabel}`;
        let results = null;
        try {
          results = await translateBlockBatch(batch, state.translationAbort.signal);
        } catch (batchError) {
          if (batchError?.name === "AbortError") throw batchError;
          // 一批坏了不该把整篇拖停：记下这几段，接着翻下一批，最后一起提示。
          lastBatchError = batchError;
          failedBlocks += batch.length;
          consecutiveFailures += 1;
          // 但要是连续两批都失败、而且一段都没翻成，基本是 key、地址或额度的问题，
          // 再翻下去只是把同一份错误重放几十遍。
          if (!completed && consecutiveFailures >= 2) throw batchError;
          elements.translationStatus.textContent =
            `第 ${batchNo}/${totalBatches} 批没返回，跳过它继续翻后面的`;
          continue;
        }
        consecutiveFailures = 0;
        for (const item of results) {
          if (!item.text) {
            failedBlocks += 1;
            continue;
          }
          const key = translationCacheKey(item.block);
          const entry = {
            key,
            docId: state.document.id,
            blockId: item.block.blockId,
            sourceHash: hashText(item.block.text),
            model: state.api.model,
            text: item.text,
            sentences: item.sentences || [],
            updatedAt: Date.now()
          };
          state.translations.set(key, entry);
          await saveTranslation(entry);
          completed += 1;
        }
        renderTranslations();
        syncTranslationControls();
      }
      if (completed) {
        // 翻完不替用户换对照方式：他选的是左右就继续左右。
        const watching = ["paired", "split", "translated"].includes(state.settings.translationMode);
        showToast(
          watching
            ? `已翻译 ${completed} 个段落并保存到本机`
            : `已翻译 ${completed} 个段落并保存到本机，点「上下对照」或「左右对照」查看`,
          watching ? 3200 : 5200
        );
      } else {
        throw lastBatchError || new Error("模型没有返回可用译文");
      }
      if (failedBlocks) {
        showToast(`有 ${failedBlocks} 个段落未返回，点「继续翻译」可补上`, 5200);
      }
    } catch (error) {
      if (error?.name === "AbortError") {
        state.translationNotice = { docId, text: "已停止" };
        showToast("翻译已停止，已完成的译文会保留");
      } else {
        state.translationNotice = {
          docId,
          text: `翻译中断：${formatApiError(error)}`
        };
        showToast(formatApiError(error), 5000);
      }
    } finally {
      state.translationRunning = false;
      state.translationAbort = null;
      renderTranslations();
      syncTranslationControls();
    }
  }

  // 重新解析后块序号全变，译文要按原文哈希重新挂一遍（与段落手术共用同一套迁移）
  async function migrateTranslationsAfterReparse(documentId, text) {
    return migrateTranslationsForBlocks(documentId, parseBlocks(text, documentId));
  }

  // ——— 段落手术：手动切开 / 合并 / 移动 ———
  // PDF 抽出来的段落偶尔把两栏、两段粘成一块，也可能顺序反了。这里让用户直接
  // 在原文上换刀，改的是文档正文本身；译文按句子跟着走，不用重新调模型。
  // 关键点：块 id 里带序号，切一刀后面所有块的 id 都会往后挪，所以每次动完都要
  // 按「原文哈希」把译文重新挂到新块上，并把挂不上的旧记录清掉。

  const SURGERY_TYPES = new Set(["paragraph", "heading", "list", "quote"]);

  function isSurgeryBlock(block) {
    return Boolean(block?.range) && SURGERY_TYPES.has(block.type);
  }

  function surgeryPrefix(block) {
    if (block.type === "heading") {
      return `${"#".repeat(Math.min(6, Math.max(1, block.level || 2)))} `;
    }
    if (block.type === "list") return "- ";
    if (block.type === "quote") return "> ";
    return "";
  }

  function splitBlockText(text, blocks, index, cut) {
    const block = blocks[index];
    if (!isSurgeryBlock(block)) return null;
    const length = block.text.length;
    if (cut <= 0 || cut >= length) return null;
    const left = block.text.slice(0, cut).trimEnd();
    const right = block.text.slice(cut).trimStart();
    if (left.length < 2 || right.length < 2) return null;
    const prefix = surgeryPrefix(block);
    const replacement = `${prefix}${left}\n\n${prefix}${right}`;
    return {
      text: text.slice(0, block.range.start) + replacement + text.slice(block.range.end),
      block,
      left,
      right
    };
  }

  // ——— 段内提句为标题 ———
  // PDF 常把「章节标题 + 正文」并成一段（三栏 Science 的 Obermeyer 最典型），
  // 模型只能看见这一整段，候选行里根本没有标题可挑。这里让用户点一下标题的
  // 起始词，把从这个词到句末的部分单独提成标题，前后各自成段。
  // 标题太长（一眼不是标题）或只有一两个词时不提，免得误点一下把正文切碎。
  const PROMOTE_TITLE_MAX = 120;
  // 句号后面跟缩写点的情况（「e.g.」「Fig.」「et al.」），这些不是句子边界
  const PROMOTE_ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|et al|Fig|Figs|Eq|Eqs|vs|No|Dr|Mr|Ms|Prof|approx|ca|cf|pp|Ref|Tab)\.$/i;
  const SENTENCE_BREAK = /[.!?。！？][)"'”’\]]?(?=\s+|$)/g;

  function sentenceEndAt(source, from) {
    SENTENCE_BREAK.lastIndex = from;
    let match;
    while ((match = SENTENCE_BREAK.exec(source))) {
      const end = match.index + match[0].length;
      if (PROMOTE_ABBREVIATION.test(source.slice(Math.max(0, match.index - 12), end))) continue;
      return end;
    }
    return source.length;
  }

  // PDF 元数据的字段名常被抽进正文（Obermeyer 首页就是「Title Dissecting racial bias…」）。
  // 从标题第一个词点「从这句起成为标题」后，切口前那截只剩一个标签词；它不是正文，
  // 提标题时顺手丢掉，别让正文里多一行孤零零的 Title。
  const PROMOTE_META_LABEL = /^(?:title|subtitle|author(?:'?s|\(s\)|s)?|source|subject|keywords?|journal|doi|running title)\s*[:：]?$/i;

  // 文档里标题用哪一级，就照着用哪一级：提上来的标题要和现有章节同级
  function promoteHeadingLevel(blocks) {
    const tally = new Map();
    for (const block of blocks) {
      if (block.type !== "heading") continue;
      const level = Math.min(3, Math.max(1, block.level || 2));
      tally.set(level, (tally.get(level) || 0) + 1);
    }
    let level = 2;
    let best = 0;
    for (const [value, count] of [...tally].sort((a, b) => a[0] - b[0])) {
      if (count > best) {
        best = count;
        level = value;
      }
    }
    // 全篇只有一个一级大标题时（多数论文封面），章节还是用二级，别跟刊名一样大
    if (level === 1 && tally.get(1) === 1) level = 2;
    return level;
  }

  function promoteCandidate(block, cut) {
    if (!isSurgeryBlock(block) || block.type === "heading") return null;
    const source = block.text;
    if (source.length < 12) return null;
    const start = Math.max(0, Math.min(cut, source.length));
    // 只接受词首：点在词中间（前一个字符还是字母）会把词劈成两半
    if (start > 0 && /[A-Za-z0-9]/.test(source[start - 1])) return null;
    const end = sentenceEndAt(source, start);
    const title = source.slice(start, end).trim();
    if (!title || title.length > PROMOTE_TITLE_MAX) return null;
    if (title.split(/\s+/).length < 2) return null;
    return { start, end, title };
  }

  function promoteBlockText(text, blocks, index, cut) {
    const block = blocks[index];
    const candidate = promoteCandidate(block, cut);
    if (!candidate) return null;
    const source = block.text;
    const { start, end, title } = candidate;
    const before = source.slice(0, start).trim();
    const after = source.slice(end).trim();
    // 切口前只剩元数据字段名（Title / Author / Keywords…）就不留它
    const keptBefore = Boolean(before) && !PROMOTE_META_LABEL.test(before);
    const level = promoteHeadingLevel(blocks);
    const prefix = `${"#".repeat(level)} `;
    const chunks = [];
    const texts = [];
    const cuts = [];
    if (keptBefore) {
      chunks.push(`${surgeryPrefix(block)}${before}`);
      texts.push(before);
      cuts.push(start);
    }
    chunks.push(`${prefix}${title}`);
    texts.push(title);
    if (after) {
      chunks.push(after);
      texts.push(after);
      cuts.push(end);
    }
    return {
      text: text.slice(0, block.range.start) + chunks.join("\n\n") + text.slice(block.range.end),
      block,
      texts,
      cuts,
      level,
      title,
      before: keptBefore ? before : "",
      after
    };
  }

  function mergeBlockText(text, blocks, index) {
    const current = blocks[index];
    const previous = blocks[index - 1];
    if (!isSurgeryBlock(current) || !isSurgeryBlock(previous)) return null;
    if (previous.range.start >= current.range.start) return null;
    // 中间夹着分页标记或原图标记时不动：吞掉标记会让页码和原页对不上
    const between = text.slice(previous.range.end, current.range.start);
    if (between.includes("[[CIZHE_")) return null;
    const merged = `${previous.text} ${current.text}`.replace(/\s+/g, " ").trim();
    if (!merged) return null;
    // 合并后沿用上一段的块类型：把正文并进标题就还是标题，并进列表项就还是列表项
    const prefix = surgeryPrefix(previous);
    return {
      text: text.slice(0, previous.range.start) + `${prefix}${merged}` + text.slice(current.range.end),
      block: previous,
      current,
      left: previous.text,
      right: current.text,
      merged
    };
  }

  function swapBlockText(text, blocks, index, delta) {
    const neighbor = blocks[index + delta];
    const block = blocks[index];
    if (!isSurgeryBlock(block) || !isSurgeryBlock(neighbor)) return null;
    if (Math.abs(neighbor.index - block.index) !== 1) return null;
    const first = delta < 0 ? neighbor : block;
    const second = delta < 0 ? block : neighbor;
    const between = text.slice(first.range.end, second.range.start);
    if (between.includes("[[CIZHE_")) return null;
    const firstRaw = text.slice(first.range.start, first.range.end);
    const secondRaw = text.slice(second.range.start, second.range.end);
    return {
      text: text.slice(0, first.range.start) + secondRaw + between + firstRaw + text.slice(second.range.end),
      block,
      neighbor
    };
  }

  // 译文是「句对」的集合。切分时按句子归属分家，切在句子中间就把那半句算给
  // 起始的一侧，另一侧标记为不完整（下次点翻译全文会补齐）。
  function locateSentenceRanges(source, sentences) {
    let cursor = 0;
    return sentences.map((sentence) => {
      const needle = String(sentence.anchor || sentence.source || "");
      if (!needle) return null;
      let start = source.indexOf(needle, Math.max(0, cursor - 6));
      if (start < 0) start = source.indexOf(needle);
      if (start < 0) return null;
      cursor = start + needle.length;
      return { start, end: cursor };
    });
  }

  function buildSplitTranslation(entry, source, cut, leftText, rightText) {
    const sentences = Array.isArray(entry.sentences)
      ? entry.sentences.filter((sentence) => sentence?.target)
      : [];
    if (!sentences.length) return null;
    const ranges = locateSentenceRanges(source, sentences);
    const left = [];
    const right = [];
    let straddled = false;
    sentences.forEach((sentence, index) => {
      const range = ranges[index];
      const start = range ? range.start : (index === 0 ? 0 : cut);
      if (range && range.start < cut && range.end > cut) straddled = true;
      (start < cut ? left : right).push(sentence);
    });
    const make = (text, subset, partial) => {
      // 一半完全没有句子（比如切口正好落在句号后、下一句是空行）就不生成空译文，
      // 让那一半照常显示「尚未翻译」，由「继续翻译」补上
      if (!text || !subset.length) return null;
      const aligned = alignSentenceAnchors(text, subset.map((sentence) => ({
        source: sentence.source,
        target: sentence.target
      })));
      return {
        ...entry,
        key: "",
        blockId: "",
        sourceHash: hashText(text),
        text: aligned.map((sentence) => sentence.target).join(" "),
        sentences: aligned,
        partial: partial || Boolean(entry.partial),
        updatedAt: Date.now()
      };
    };
    return [
      make(leftText, left, straddled),
      make(rightText, right, straddled)
    ];
  }

  // 一刀切成两段时按句子归属分家；提标题可能切出三段（正文 / 标题 / 正文），
  // 所以再写一个多段版本：cuts 是升序的切口，texts 是每段的新文本。
  function buildSlicedTranslation(entry, source, cuts, texts) {
    const sentences = Array.isArray(entry?.sentences)
      ? entry.sentences.filter((sentence) => sentence?.target)
      : [];
    if (!sentences.length) return null;
    const ranges = locateSentenceRanges(source, sentences);
    const buckets = texts.map(() => []);
    const partial = texts.map(() => Boolean(entry?.partial));
    sentences.forEach((sentence, position) => {
      const range = ranges[position];
      const start = range ? range.start : (position === 0 ? 0 : cuts[cuts.length - 1] || 0);
      let slot = 0;
      while (slot < cuts.length && start >= cuts[slot]) slot += 1;
      buckets[Math.min(slot, texts.length - 1)].push(sentence);
      if (!range) return;
      cuts.forEach((cut, cutIndex) => {
        if (range.start >= cut || range.end <= cut) return;
        partial[cutIndex] = true;
        if (cutIndex + 1 < partial.length) partial[cutIndex + 1] = true;
      });
    });
    return texts.map((text, slot) => {
      const subset = buckets[slot];
      // 这一段一句完整译文都没有（刚好落在切口上的半句）就留空，
      // 让界面显示「尚未翻译」，由「继续翻译」补齐
      if (!text || !subset.length) return null;
      const aligned = alignSentenceAnchors(text, subset.map((sentence) => ({
        source: sentence.source,
        target: sentence.target
      })));
      return {
        ...entry,
        key: "",
        blockId: "",
        sourceHash: hashText(text),
        text: aligned.map((sentence) => sentence.target).join(" "),
        sentences: aligned,
        partial: partial[slot],
        updatedAt: Date.now()
      };
    });
  }

  function buildMergedTranslation(leftEntry, rightEntry, mergedText) {
    const sentences = [
      ...(Array.isArray(leftEntry?.sentences) ? leftEntry.sentences : []),
      ...(Array.isArray(rightEntry?.sentences) ? rightEntry.sentences : [])
    ].filter((sentence) => sentence?.target);
    if (!sentences.length) return null;
    const aligned = alignSentenceAnchors(mergedText, sentences.map((sentence) => ({
      source: sentence.source,
      target: sentence.target
    })));
    return {
      ...(leftEntry || rightEntry),
      key: "",
      blockId: "",
      sourceHash: hashText(mergedText),
      text: aligned.map((sentence) => sentence.target).join(" "),
      sentences: aligned,
      partial: !leftEntry?.text || !rightEntry?.text,
      updatedAt: Date.now()
    };
  }

  async function migrateTranslationsForBlocks(docId, blocks, seeds = []) {
    const model = state.api.model;
    const cached = (await getTranslations(docId)).filter((entry) => entry.model === model);
    if (!cached.length && !seeds.length) return 0;
    const pool = new Map();
    const enqueue = (entry) => {
      if (!entry?.sourceHash) return;
      const list = pool.get(entry.sourceHash) || [];
      list.push(entry);
      pool.set(entry.sourceHash, list);
    };
    // 同一段文字在文档里出现多次时，先写的先配对，顺序才不会错乱
    [...cached]
      .sort((left, right) => (left.updatedAt || 0) - (right.updatedAt || 0))
      .forEach(enqueue);
    seeds.forEach(enqueue);
    const keep = new Set();
    let matched = 0;
    for (const block of blocks.filter(isTranslatableBlock)) {
      const sourceHash = hashText(block.text);
      const queue = pool.get(sourceHash);
      if (!queue?.length) continue;
      const entry = queue.shift();
      const key = [docId, block.blockId, model, sourceHash].join("|");
      if (entry.key !== key || entry.blockId !== block.blockId) {
        await saveTranslation({
          ...entry,
          key,
          docId,
          blockId: block.blockId,
          sourceHash,
          model
        });
      }
      keep.add(key);
      matched += 1;
    }
    await pruneTranslations(docId, keep);
    return matched;
  }

  async function pruneTranslations(docId, keepKeys) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(TRANSLATION_STORE, "readwrite");
      const store = transaction.objectStore(TRANSLATION_STORE);
      const request = store.index("docId").openCursor(IDBKeyRange.only(docId));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const entry = cursor.value;
        if (entry.model === state.api.model && !keepKeys.has(entry.key)) cursor.delete();
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }

  // 批注是按 blockId + 字符偏移挂的，块序号一变就全飘了。用引文重新定位一次。
  async function moveAnnotationsToBlocks(blocks) {
    if (!state.annotations.size) return 0;
    const known = new Set(blocks.map((block) => block.blockId));
    let moved = 0;
    for (const annotation of state.annotations.values()) {
      if (known.has(annotation.blockId)) continue;
      const quote = String(annotation.quote || "").trim();
      if (!quote) continue;
      const match = blocks.find((block) => block.text.includes(quote));
      if (!match) continue;
      const start = match.text.indexOf(quote);
      annotation.blockId = match.blockId;
      annotation.range = { start, end: start + quote.length };
      await saveAnnotation(annotation);
      moved += 1;
    }
    return moved;
  }

  async function commitSurgery(plan, message) {
    if (state.surgeryBusy || !state.document) return;
    state.surgeryBusy = true;
    try {
      const docId = state.document.id;
      const record = { ...state.document, text: plan.text, updatedAt: Date.now() };
      // 第一次动刀时留一份原文，用户后悔了可以整篇还原
      if (!record.textBackup) record.textBackup = state.document.text;
      const blocks = parseBlocks(plan.text, docId);
      applyPdfBlockLayouts(blocks, record.pdfLayout);
      const seeds = (plan.seeds || [])
        .map(({ blockIndex, entry }) => {
          const block = blocks[blockIndex];
          if (!block || !entry) return null;
          return {
            ...entry,
            key: "",
            docId,
            blockId: "",
            sourceHash: hashText(block.text),
            model: state.api.model
          };
        })
        .filter(Boolean);
      const migrated = await migrateTranslationsForBlocks(docId, blocks, seeds);
      await moveAnnotationsToBlocks(blocks);
      state.document = record;
      state.blocks = blocks;
      await saveDocument(record);
      notifySync("doc-content", { docId });
      // 段落改了，「不翻」框对应的块要重新算一遍
      refreshSkipBlockIds();
      syncRegionButtonLabel();
      state.translations = new Map();
      renderDocumentBlocks(blocks);
      renderOutline(blocks);
      elements.articleWordCount.textContent =
        `${countWords(record.text).toLocaleString("en-US")} words`;
      await loadCachedTranslations();
      renderTranslations();
      syncTranslationControls();
      renderAnnotations();
      closeSurgeryMenu();
      syncSurgeryBar();
      const target = blocks[plan.focusIndex] ||
        blocks[Math.min(plan.focusIndex, blocks.length - 1)];
      if (target) {
        const element = elements.documentBlocks.querySelector(
          `[data-block-id="${CSS.escape(target.blockId)}"]`
        );
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "center" });
          flashReaderBlock(element);
        }
      }
      showToast(migrated ? `${message} · 带走 ${migrated} 段译文` : message, 3600);
    } catch (error) {
      showToast(error?.message || "这一段没能重排", 4200);
    } finally {
      state.surgeryBusy = false;
    }
  }

  // regions：不传 → 沿用这份文档已有的框；传 null → 回到自动排版。
  async function reparsePdfDocument(regionsArg) {
    if (!state.document || state.document.format !== "pdf") {
      showToast("当前文档不是 PDF");
      return false;
    }
    if (state.translationRunning) {
      showToast("请先停止或等待当前翻译完成");
      return false;
    }
    const regions = regionsArg === undefined
      ? cloneRegionMap(state.document.pdfRegions)
      : cloneRegionMap(regionsArg);
    const usingRegions = countRegions(regions) > 0;
    const fileRecord = await getDocumentFile(state.document.id);
    if (!fileRecord?.blob) {
      showToast("没有找到原始 PDF 文件，请重新导入这份文档", 5000);
      return false;
    }
    const button = elements.reparsePdfButton;
    const previousDocument = state.document;
    const previousProgress = state.document.progress || 0;
    button.disabled = true;
    button.textContent = "正在解析 PDF…";
    elements.translationStatus.textContent = usingRegions
      ? "正在按框选重排…"
      : "正在重新解析 PDF 版面…";
    try {
      const parsed = await parsePdfFile(fileRecord.blob, (progress, title, detail) => {
        button.textContent = `解析 ${Math.round(progress * 100)}%`;
        elements.translationStatus.textContent = detail || title;
      }, usingRegions ? { regions } : {});
      const record = {
        ...previousDocument,
        text: parsed.text,
        pdfLayout: parsed.pdfLayout || [],
        progress: previousProgress,
        updatedAt: Date.now()
      };
      if (parsed.layoutSignature) record.layoutSignature = parsed.layoutSignature;
      if (usingRegions) {
        record.pdfRegions = regions;
      } else {
        delete record.pdfRegions;
        // 明确「回到自动排版」时，之前套用的版式提示也该一起退掉
        if (regionsArg === null) delete record.layoutTemplate;
      }
      // 重新解析已经换了正文，「还原上次重切」这份备份就对不上了
      delete record.textBackup;
      const migrated = await migrateTranslationsAfterReparse(
        previousDocument.id,
        parsed.text
      );
      await saveDocument(record);
      notifySync("doc-content", { docId: record.id });
      await showDocument(record);
      const pages = usingRegions
        ? Object.keys(regions).filter((page) => regionListFor(regions, page).length).length
        : 0;
      showToast(
        usingRegions
          ? `已按 ${pages} 页的框选重排${migrated ? `，保留 ${migrated} 段译文` : ""}`
          : migrated
            ? `PDF 已重新解析，并保留 ${migrated} 段已有译文`
            : "PDF 版面、图片和段落坐标已重新解析"
      );
      renderLayoutTemplateNote();
      return true;
    } catch (error) {
      showToast(error?.message || "PDF 重新解析失败", 5000);
      elements.translationStatus.textContent = "PDF 解析失败";
      button.disabled = false;
      button.textContent = "重新解析 PDF";
      return false;
    }
  }

  function switchReaderPanel(tab, openPanel = false) {
    const target = ["lookup", "qa", "summary"].includes(tab) ? tab : "lookup";
    elements.readerPanelTabs.querySelectorAll("[data-reader-panel]").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.readerPanel === target);
    });
    elements.lookupPane.hidden = target !== "lookup";
    elements.qaPane.hidden = target !== "qa";
    elements.summaryPane.hidden = target !== "summary";
    if (openPanel) setRightPanelVisible(true);
    if (target === "qa") {
      elements.qaModelHint.textContent = isApiConfigured()
        ? state.api.model
        : "尚未配置接口";
      window.setTimeout(() => elements.qaInput.focus(), 120);
    }
  }

  function openQaPanel() {
    if (!state.document) {
      showToast("先导入一篇文档");
      return;
    }
    switchReaderPanel("qa", true);
  }

  function renderQaSelection() {
    const selection = state.qaSelection;
    elements.qaSelectionChip.hidden = !selection;
    elements.qaSelectionText.textContent = selection?.text || "";
  }

  function formatAnswerHtml(content, citations = []) {
    const citationMap = new Map(citations.map((citation) => [String(citation.number), citation]));
    const pattern = /\[(\d+)\]/g;
    let cursor = 0;
    let html = "";
    let match;
    const formatText = (text) => escapeHtml(text).replace(/\n/g, "<br>");
    while ((match = pattern.exec(content)) !== null) {
      html += formatText(content.slice(cursor, match.index));
      const citation = citationMap.get(match[1]);
      if (citation) {
        html += `<button class="citation-badge" type="button" data-citation-block="${escapeHtml(citation.blockId)}" title="${escapeHtml(citation.label)}">[${match[1]}]</button>`;
      } else {
        html += escapeHtml(match[0]);
      }
      cursor = match.index + match[0].length;
    }
    html += formatText(content.slice(cursor));
    return html;
  }

  function renderQaMessages() {
    elements.qaMessages.querySelectorAll(".qa-message").forEach((message) => message.remove());
    elements.qaEmpty.hidden = state.qaMessages.length > 0;
    const fragment = document.createDocumentFragment();
    for (const message of state.qaMessages) {
      const article = document.createElement("article");
      article.className = `qa-message ${message.role === "user" ? "is-user" : "is-assistant"}`;
      article.dataset.messageId = message.id;
      const role = document.createElement("span");
      role.className = "qa-role";
      role.textContent = message.role === "user" ? "YOU" : providerLabel(state.api.preset);
      const answer = document.createElement("div");
      answer.className = "qa-answer";
      answer.innerHTML = message.content
        ? formatAnswerHtml(message.content, message.citations || [])
        : "正在检索相关段落…";
      article.append(role, answer);
      if (message.streaming) article.classList.add("is-streaming");
      fragment.appendChild(article);
    }
    elements.qaMessages.appendChild(fragment);
    elements.qaMessages.scrollTop = elements.qaMessages.scrollHeight;
  }

  function syncQaControls() {
    elements.askQaButton.disabled = state.qaStreaming || !state.document;
    elements.stopQaButton.hidden = !state.qaStreaming;
    elements.qaInput.disabled = state.qaStreaming;
    elements.qaModelHint.textContent = isApiConfigured()
      ? state.api.model
      : "尚未配置接口";
  }

  async function loadQaHistory() {
    if (!state.document) {
      state.qaMessages = [];
      renderQaMessages();
      return;
    }
    try {
      state.qaMessages = await getQaMessages(state.document.id);
    } catch {
      state.qaMessages = [];
    }
    renderQaMessages();
    syncQaControls();
  }

  function tokenizeQuery(text) {
    const stop = new Set([
      "the", "and", "for", "that", "this", "with", "what", "which", "from",
      "are", "was", "were", "has", "have", "does", "did", "how", "why",
      "about", "into", "can", "could", "would", "should", "document", "article"
    ]);
    const tokens = new Set(
      (String(text).toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [])
        .filter((term) => !stop.has(term))
    );
    const chineseSegments = String(text).match(/[\u3400-\u9fff]{2,}/g) || [];
    for (const segment of chineseSegments) {
      for (let index = 0; index < segment.length - 1; index += 1) {
        tokens.add(segment.slice(index, index + 2));
      }
    }
    return [...tokens];
  }

  function retrieveRelevantBlocks(question, excludedIds = new Set()) {
    const candidates = state.blocks.filter(
      (block) => !["code", "page-break"].includes(block.type) && block.text.trim() && !excludedIds.has(block.blockId)
    );
    const queryTerms = tokenizeQuery(question);
    const isSummaryRequest = /总结|概括|摘要|主要结论|summar|overview|main point/i.test(question);
    if (!queryTerms.length || isSummaryRequest) {
      if (isSummaryRequest) {
        return candidates
          .filter((block, index) =>
            block.type === "heading" ||
            index === 0 ||
            index === Math.floor(candidates.length / 2) ||
            index === candidates.length - 1
          )
          .slice(0, 8);
      }
      return candidates.slice(0, 4);
    }

    const lowerTexts = candidates.map((block) => block.text.toLowerCase());
    const documentFrequency = new Map();
    for (const term of queryTerms) {
      documentFrequency.set(
        term,
        lowerTexts.reduce((count, text) => count + (text.includes(term) ? 1 : 0), 0)
      );
    }
    const scored = candidates.map((block, index) => {
      const text = lowerTexts[index];
      let score = 0;
      for (const term of queryTerms) {
        const occurrences = text.split(term).length - 1;
        if (!occurrences) continue;
        const idf = Math.log(1 + candidates.length / (1 + documentFrequency.get(term)));
        score += (1 + Math.log(occurrences)) * idf;
      }
      if (block.type === "heading") score += 0.2;
      return { block, score };
    }).filter((item) => item.score > 0);

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 7)
      .map((item) => item.block);
  }

  function buildQaContext(question) {
    const selectedIndex = state.qaSelection?.blockId
      ? state.blocks.findIndex((block) => block.blockId === state.qaSelection.blockId)
      : -1;
    const selectedBlocks = [];
    if (selectedIndex >= 0) {
      for (const offset of [-1, 0, 1]) {
        const block = state.blocks[selectedIndex + offset];
        if (block && !["code", "page-break"].includes(block.type)) selectedBlocks.push(block);
      }
    }
    const excluded = new Set(selectedBlocks.map((block) => block.blockId));
    const retrieved = retrieveRelevantBlocks(question, excluded);
    const contextBlocks = [...selectedBlocks, ...retrieved].slice(0, 10);
    const citations = contextBlocks.map((block, index) => ({
      number: index + 1,
      blockId: block.blockId,
      label: `第 ${block.index + 1} 段${block.type === "heading" ? "（标题）" : ""}`,
      text: block.text
    }));
    return {
      citations,
      contextText: citations.map(
        (citation) => `[${citation.number}]（${citation.label}）\n${citation.text}`
      ).join("\n\n")
    };
  }

  async function streamChatCompletion(messages, maxTokens, signal, onDelta) {
    const protocol = apiProvider(state.api.preset).protocol;
    const request = buildApiRequest(state.api, messages, maxTokens, true);
    const retryable = (status) => status === 408 || status === 425 || status === 429 || status >= 500;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    // 流式请求只在还没有吐出任何字之前重试：一旦开始输出，重来会打乱已经显示的内容。
    let response = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      let networkError = null;
      try {
        response = await fetch(request.endpoint, {
          method: "POST",
          headers: request.headers,
          signal,
          body: JSON.stringify(request.body)
        });
      } catch (error) {
        networkError = error;
      }
      if (!networkError && response.ok) break;
      if (!networkError) {
        if (!retryable(response.status) || attempt === 2) {
          const raw = await response.text();
          let data = {};
          try {
            data = JSON.parse(raw);
          } catch {
            data = {};
          }
          throw new Error(`API 请求失败：${apiErrorMessage(data, raw, response.status)}`);
        }
        await response.text().catch(() => "");
      }
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      if (attempt === 2) throw networkError || new Error("无法连接 AI 接口");
      await wait(900 * 2 ** attempt + Math.random() * 300);
    }
    if (!response || !response.ok) throw new Error("无法连接 AI 接口");
    if (!response.body) {
      const fallback = await response.json();
      const content = protocol === "anthropic"
        ? (fallback?.content || []).filter((part) => part?.type === "text").map((part) => part.text).join("")
        : fallback?.choices?.[0]?.message?.content || "";
      onDelta(content);
      return content;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let content = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundaryMatch;
      while ((boundaryMatch = buffer.match(/\r?\n\r?\n/))) {
        const boundary = boundaryMatch.index;
        const event = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + boundaryMatch[0].length);
        for (const line of event.split(/\r?\n/)) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const data = JSON.parse(payload);
            // Claude 的流事件是 content_block_delta，增量在 delta.text；OpenAI 在 choices[0].delta.content。
            const delta = protocol === "anthropic"
              ? (data?.type === "content_block_delta" ? data?.delta?.text : "")
              : data?.choices?.[0]?.delta?.content;
            if (data?.type === "error") throw new Error(data?.error?.message || "接口返回了错误");
            if (delta) {
              content += delta;
              onDelta(content);
            }
          } catch (error) {
            if (error instanceof SyntaxError) continue;
            throw error;
          }
        }
      }
    }
    return content;
  }

  async function askDocumentQuestion() {
    if (state.qaStreaming || !state.document) return;
    const question = elements.qaInput.value.trim();
    if (!question) {
      elements.qaInput.focus();
      showToast("先输入一个问题");
      return;
    }
    if (!isApiConfigured()) {
      openApiDialog();
      showToast("先配置 AI 接口");
      return;
    }

    const context = buildQaContext(question);
    if (!context.citations.length) {
      showToast("文档中没有找到可用的回答内容");
      return;
    }
    const userMessage = {
      id: makeId(),
      docId: state.document.id,
      role: "user",
      content: question,
      createdAt: Date.now(),
      citations: []
    };
    const assistantMessage = {
      id: makeId(),
      docId: state.document.id,
      role: "assistant",
      content: "",
      createdAt: Date.now() + 1,
      citations: context.citations,
      streaming: true
    };
    state.qaMessages.push(userMessage, assistantMessage);
    state.qaStreaming = true;
    state.qaAbort = new AbortController();
    elements.qaInput.value = "";
    renderQaMessages();
    syncQaControls();
    saveQaMessage(userMessage).catch(() => {});

    const system = `你是严谨的文档阅读助手。只能依据提供的文档片段回答，不要引入外部知识。
如果片段不足以回答，直接说“文档中未提及”，不要猜测。
引用规则：
1. 每个结论后使用 [n] 标注来源。
2. n 只能来自下方片段编号，多个来源可写 [1][3]。
3. 不要在回答中列出或复制片段编号以外的虚假来源。
4. 使用简体中文，回答清晰、简洁。`;
    const selectionText = state.qaSelection?.text
      ? `\n\n【用户选中的原文】\n${state.qaSelection.text}`
      : "";
    const userPrompt = `【文档片段】\n${context.contextText}${selectionText}\n\n【问题】\n${question}`;
    let renderFrame = 0;
    let content = "";
    try {
      content = await streamChatCompletion(
        [
          { role: "system", content: system },
          { role: "user", content: userPrompt }
        ],
        1800,
        state.qaAbort.signal,
        (nextContent) => {
          assistantMessage.content = nextContent;
          if (renderFrame) return;
          renderFrame = requestAnimationFrame(() => {
            renderFrame = 0;
            renderQaMessages();
          });
        }
      );
      if (!content.trim()) throw new Error("模型没有返回内容");
      assistantMessage.content = content.trim();
      assistantMessage.streaming = false;
      await saveQaMessage(assistantMessage);
      state.qaSelection = null;
      renderQaSelection();
    } catch (error) {
      if (error?.name === "AbortError") {
        assistantMessage.content = `${content.trim() || "回答已停止。"}\n\n（已停止）`;
        assistantMessage.streaming = false;
        await saveQaMessage(assistantMessage).catch(() => {});
      } else {
        state.qaMessages = state.qaMessages.filter((message) => message.id !== assistantMessage.id);
        showToast(formatApiError(error), 5000);
      }
    } finally {
      if (renderFrame) cancelAnimationFrame(renderFrame);
      state.qaStreaming = false;
      state.qaAbort = null;
      renderQaMessages();
      syncQaControls();
    }
  }

  function summaryCacheKey() {
    if (!state.document) return "";
    return `${state.document.id}|${state.api.model}|${hashText(state.document.text)}`;
  }

  function renderSummary(summary, statusText = "") {
    state.summary = summary || null;
    elements.summaryEmpty.hidden = Boolean(summary);
    elements.summaryContent.hidden = !summary;
    elements.generateSummaryButton.textContent = summary ? "重新生成" : "生成概览";
    elements.summaryStatus.textContent = statusText || (
      summary ? "概览已保存在本机" : "尚未生成文档概览"
    );
    if (!summary) return;

    elements.summaryOverview.textContent = summary.overview || "暂无摘要";
    elements.summaryKeyPoints.innerHTML = (summary.keyPoints || [])
      .map((point) => `<li>${escapeHtml(point)}</li>`)
      .join("");
    elements.summarySections.innerHTML = (summary.sections || []).length
      ? summary.sections.map((section) => `
          <article class="summary-section">
            <h4>${escapeHtml(section.title || "未命名章节")}</h4>
            <p>${escapeHtml(section.summary || "")}</p>
            ${(section.points || []).length
              ? `<ul class="summary-section-points">${section.points
                .map((point) => `<li>${escapeHtml(point)}</li>`)
                .join("")}</ul>`
              : ""}
          </article>
        `).join("")
      : `<p class="annotation-empty">暂无章节提纲。</p>`;
    elements.summaryTerms.innerHTML = (summary.terms || []).length
      ? summary.terms.map((item) => `
          <div class="summary-term">
            <div>
              <strong>${escapeHtml(item.term)}</strong>
              <span>${escapeHtml(item.meaning || "释义由 AI 生成")}</span>
            </div>
            <button type="button" data-summary-term="${escapeHtml(item.term)}" data-summary-meaning="${escapeHtml(item.meaning || "")}" ${wordExists(item.term) ? "disabled" : ""}>
              ${wordExists(item.term) ? "已在词库" : "加入遮词"}
            </button>
          </div>
        `).join("")
      : `<p class="annotation-empty">暂无关键术语。</p>`;
  }

  function syncSummaryControls() {
    elements.generateSummaryButton.disabled = state.summaryRunning || !state.document;
    elements.stopSummaryButton.hidden = !state.summaryRunning;
    elements.summaryRunning.hidden = !state.summaryRunning;
  }

  function normalizeSummaryData(data) {
    return {
      overview: String(data?.overview || "").trim(),
      keyPoints: Array.isArray(data?.keyPoints)
        ? data.keyPoints.map((point) => String(point).trim()).filter(Boolean).slice(0, 8)
        : [],
      sections: Array.isArray(data?.sections)
        ? data.sections.map((section) => ({
          title: String(section?.title || "").trim(),
          summary: String(section?.summary || "").trim(),
          points: Array.isArray(section?.points)
            ? section.points.map((point) => String(point).trim()).filter(Boolean).slice(0, 6)
            : []
        })).filter((section) => section.title || section.summary).slice(0, 20)
        : [],
      terms: Array.isArray(data?.terms)
        ? data.terms.map((item) => ({
          term: String(item?.term || "").trim(),
          meaning: String(item?.meaning || "").trim()
        })).filter((item) => item.term).slice(0, 16)
        : []
    };
  }

  function buildSummaryChunks() {
    const maxChars = 13000;
    const chunks = [];
    let currentTitle = "文档开头";
    let currentText = [];
    let currentLength = 0;
    const flush = () => {
      if (!currentText.length) return;
      chunks.push({
        index: chunks.length + 1,
        title: currentTitle,
        text: currentText.join("\n\n")
      });
      currentText = [];
      currentLength = 0;
    };
    for (const block of state.blocks) {
      if (["code", "page-break"].includes(block.type)) continue;
      if (block.type === "heading") currentTitle = block.text;
      const addition = block.text.trim();
      if (!addition) continue;
      if (currentLength + addition.length > maxChars && currentText.length) flush();
      currentText.push(addition);
      currentLength += addition.length + 2;
    }
    flush();
    return chunks;
  }

  async function loadSummaryCache() {
    state.summary = null;
    if (!state.document) {
      renderSummary(null);
      syncSummaryControls();
      return;
    }
    try {
      const records = await getSummaryRecords(state.document.id);
      const cached = records.find((record) => record.key === summaryCacheKey());
      if (cached?.data) {
        renderSummary(cached.data, "已从本机缓存恢复概览");
      } else {
        renderSummary(null);
      }
    } catch {
      renderSummary(null);
    }
    syncSummaryControls();
  }

  async function generateDocumentSummary() {
    if (!state.document || state.summaryRunning) return;
    if (!isApiConfigured()) {
      openApiDialog();
      showToast("先配置 AI 接口");
      return;
    }
    const chunks = buildSummaryChunks();
    if (!chunks.length) {
      showToast("文档中没有可总结的文字");
      return;
    }

    state.summaryRunning = true;
    state.summaryAbort = new AbortController();
    syncSummaryControls();
    elements.summaryRunningTitle.textContent = "正在分析文档";
    elements.summaryRunningDetail.textContent = `共 ${chunks.length} 个内容批次。`;
    elements.summaryStatus.textContent = "正在生成概览…";

    try {
      let finalData;
      if (chunks.length === 1) {
        const response = await requestChatCompletion([
          {
            role: "system",
            content: `你是严谨的长文档总结助手。只能根据文本内容生成简体中文概览。
只返回合法 JSON，不要 Markdown 或解释：
{"overview":"全文摘要","keyPoints":["核心要点"],"sections":[{"title":"章节标题","summary":"章节摘要","points":["要点"]}],"terms":[{"term":"英文术语","meaning":"中文解释"}]}
要求：摘要忠实、不引入外部知识；术语优先选择理解全文所需的关键概念。`
          },
          {
            role: "user",
            content: JSON.stringify({
              mode: "single",
              title: state.document.title,
              text: chunks[0].text
            })
          }
        ], 2400, state.api, state.summaryAbort.signal);
        finalData = normalizeSummaryData(parseModelJson(response));
      } else {
        const chunkSummaries = [];
        for (let index = 0; index < chunks.length; index += 1) {
          if (state.summaryAbort.signal.aborted) throw new DOMException("Aborted", "AbortError");
          elements.summaryRunningDetail.textContent = `正在提炼第 ${index + 1} / ${chunks.length} 部分…`;
          const response = await requestChatCompletion([
            {
              role: "system",
              content: `你负责提炼长文档的一个部分。只根据提供内容用简体中文写摘要。
只返回 JSON：{"title":"章节标题","summary":"简洁摘要","points":["要点"],"terms":[{"term":"英文术语","meaning":"中文解释"}]}
不要补充外部信息，不要使用 Markdown。`
            },
            {
              role: "user",
              content: JSON.stringify({
                mode: "chunk",
                title: chunks[index].title,
                text: chunks[index].text
              })
            }
          ], 1500, state.api, state.summaryAbort.signal);
          const parsedChunk = parseModelJson(response);
          chunkSummaries.push({
            title: String(parsedChunk.title || chunks[index].title).trim(),
            summary: String(parsedChunk.summary || parsedChunk.overview || "").trim(),
            points: Array.isArray(parsedChunk.points)
              ? parsedChunk.points.map((point) => String(point).trim()).filter(Boolean).slice(0, 6)
              : [],
            terms: Array.isArray(parsedChunk.terms)
              ? parsedChunk.terms.map((item) => ({
                term: String(item?.term || "").trim(),
                meaning: String(item?.meaning || "").trim()
              })).filter((item) => item.term).slice(0, 8)
              : []
          });
        }

        elements.summaryRunningDetail.textContent = "正在汇总章节摘要和关键术语…";
        const response = await requestChatCompletion([
          {
            role: "system",
            content: `你负责汇总一组章节摘要，形成全文概览。只能依据提供的摘要。
只返回 JSON：{"overview":"全文摘要","keyPoints":["核心要点"],"sections":[{"title":"章节标题","summary":"章节摘要","points":["要点"]}],"terms":[{"term":"英文术语","meaning":"中文解释"}]}
使用简体中文，不要引入外部知识或 Markdown。`
          },
          {
            role: "user",
            content: JSON.stringify({
              mode: "final",
              title: state.document.title,
              chunks: chunkSummaries
            })
          }
        ], 2400, state.api, state.summaryAbort.signal);
        finalData = normalizeSummaryData(parseModelJson(response));
      }

      if (!finalData.overview && !finalData.keyPoints.length) {
        throw new Error("模型没有返回有效的概览内容");
      }
      const record = {
        key: summaryCacheKey(),
        docId: state.document.id,
        model: state.api.model,
        contentHash: hashText(state.document.text),
        data: finalData,
        createdAt: Date.now()
      };
      await saveSummaryRecord(record);
      renderSummary(finalData, `概览已生成并保存 · ${chunks.length} 个批次`);
      showToast("文档概览已生成");
    } catch (error) {
      if (error?.name === "AbortError") {
        elements.summaryStatus.textContent = "概览生成已停止";
        showToast("概览生成已停止");
      } else {
        elements.summaryStatus.textContent = "概览生成失败";
        showToast(formatApiError(error), 5000);
      }
    } finally {
      state.summaryRunning = false;
      state.summaryAbort = null;
      syncSummaryControls();
    }
  }

  async function openSummaryPanel(autoGenerate = true) {
    if (!state.document) {
      showToast("先导入一篇文档");
      return;
    }
    switchReaderPanel("summary", true);
    syncSummaryControls();
    if (!state.summary && autoGenerate) await generateDocumentSummary();
  }

  const ui=id=>document.getElementById(id);
  const reviewDialog=ui("readingPractice");
  let resumePoint=null,returnTarget=null,groups=[],currentRows=[],pressTarget=null;
  const practice=CizheRecall.make({
    lib,host:ui("readerRecallHost"),
    onExit(){
      if(reviewDialog.open) reviewDialog.close();
      const resume=resumePoint, target=returnTarget;
      resumePoint=returnTarget=null;
      if(target){
        if(window.matchMedia("(max-width:980px)").matches) closeLookup();
        locateSource(target);
      }else if(resume && resume.id===state.document?.id){
        window.scrollTo({top:resume.y,behavior:"instant"});
        elements.splitOriginalContent.scrollTop=resume.left;
        elements.splitTranslationContent.scrollTop=resume.right;
        pressTarget?.focus({preventScroll:true});
      }
    },
    onLocate(c){returnTarget=c;}
  });
  function startReaderPractice(rows,medical=false){
    if(!rows.length) {showToast("先在正文里点词或选中短语，收下想练的原句。");return;}
    pressTarget=document.activeElement;
    resumePoint={id:state.document?.id,y:window.scrollY,left:elements.splitOriginalContent.scrollTop,right:elements.splitTranslationContent.scrollTop};
    returnTarget=null;
    reviewDialog.showModal();reviewDialog.scrollTop=0;
    practice.open(rows,{medical,label:rows.length===1?"练这句":"读完练习"});
  }
  function refreshSectionButtons(){
    if(!state.document || elements.readerLayout.hidden || !state.blocks.length){
      ui("practiceRecent").hidden=true;return;
    }
    const docId=state.document.id;
    const recent=[];
    const byBlock=new Map();
    groups=[];
    let group;
    for(const block of state.blocks) {
      if(!group || block.type==="heading" || block.type==="page-break"){
        group={index:groups.length,rows:[],kind:block.type==="page-break"?"本页":"本节"};
        groups.push(group);
      }
      byBlock.set(block.blockId,group);
      if(block.type!=="page-break") group.last=block.blockId;
    }
    for(const word of lib.snapshot.words){
      if(word.status==="deleted" || !Array.isArray(word.contexts) || !word.contexts.some(c=>c?.docId===docId)) continue;
      learn.contexts(word).forEach((c,index)=>{
        if(c.docId!==docId || !c.text) return;
        const entry={word,index,at:new Date(c.createdAt || word.createdAt || 0).getTime()};
        recent.push(entry);
        byBlock.get(c.blockId)?.rows.push(entry);
      });
    }
    const top=list=>list.sort((a,b)=>b.at-a.at).slice(0,3);
    currentRows=top(recent);
    const count=currentRows.length;
    const header=ui("practiceRecent");
    header.textContent=`练 ${count} 句`;
    header.hidden=!count;
    const end=ui("practiceEnd");
    end.hidden=!count;
    end.textContent=`练最近 ${count} 句`;
    elements.documentBlocks.querySelectorAll(".review-section").forEach(el=>el.remove());
    if(!count || groups.length<2) return;
    const anchors=new Map([...elements.documentBlocks.querySelectorAll("[data-translation-for]")].map(el=>[el.dataset.translationFor,el]));
    for (const item of groups){
      if(!item.last || !item.rows.length) continue;
      const anchor=anchors.get(item.last);
      if(!anchor) continue;
      const button=document.createElement("button");
      button.type="button";button.className="review-section";button.dataset.section=String(item.index);
      button.textContent=`${item.kind}收了 ${item.rows.length} 句　练${item.rows.length>3?"最近":""} ${Math.min(3,item.rows.length)} 句 →`;
      item.rows=top(item.rows);
      anchor.after(button);
    }
  }
  function fallbackQuote(c,reason){
    ui("clipFallback").hidden=false;
    ui("clipReason").textContent=reason;
    ui("clipText").textContent=c?.text || "本机没有这条摘录，请回到原来的词卡查看。";
    ui("clipFallback").scrollIntoView({block:"center",behavior:"instant"});
  }
  function locateSource(c){
    if(!c || !state.document || state.document.id!==c.docId) return fallbackQuote(c,"这篇文档没有保存在当前空间，以下是收词时保留的摘录。");
    const norm=s=>String(s || "").replace(/\s+/g," ").trim().toLowerCase();
    const valid=block=>block && (!c.text || norm(block.text).includes(norm(c.text)));
    const exact=state.blocks.find(b=>b.blockId===c.blockId);
    const matches=!valid(exact) && c.text ? state.blocks.filter(valid):[];
    const block=valid(exact)?exact:matches.length===1?matches[0]:null;
    if(!block) return fallbackQuote(c,"文章排版或内容有变化，暂时无法确定原段。保留的原句如下。");
    if(state.settings.translationMode==="translated" || !getVisibleOriginalBlock(block.blockId)){
      state.settings.translationMode="original";renderTranslations();
    }
    const target=getVisibleOriginalBlock(block.blockId);
    if(!target) return fallbackQuote(c,"暂时没有找到这一段。以下是你保存的摘录。");
    ui("clipFallback").hidden=true;
    target.classList.remove("block-flash","return-passage");
    target.setAttribute("tabindex","-1");
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"center",behavior:"instant"});
    target.classList.add("return-passage");
    const raw=target.textContent.trim();
    const base=Number.isInteger(c.quoteAt) && raw.slice(c.quoteAt,c.quoteAt+c.text.length)===c.text ? c.quoteAt : raw.indexOf(c.text);
    const from=base+Number(c.start || 0),until=base+Number(c.end || 0);
    const words=base<0 || !c.text || until<=from ? [] : [...target.querySelectorAll("button.reader-word")].filter(word=>{
      const at=beforeWord(target,word);
      return at>=from && at<until;
    });
    for(const word of words) word.classList.add("return-word");
    if(words[0]) words[0].scrollIntoView({block:"center",behavior:"instant"});
    setTimeout(()=>{
      target.classList.remove("return-passage");
      for(const word of words) word.classList.remove("return-word");
    },4800);
  }
  async function openRequestedPage(){
    const params=new URLSearchParams(location.search);
    const id=params.get("doc"),card=params.get("card");
    if(params.get("backup")==="1"){await showLibraryView();await openDataManagement();return;}
    if(!id) return restoreLastDocument();
    const w=lib.snapshot.words.find(w=>w.id===card),c=learn.contexts(w)[Number(params.get("clip") || 0)];
    const item=c?.docId===id ? c : {docId:id,blockId:params.get("at")};
    const doc=await getDocument(id).catch(()=>null);
    if(!doc){await showLibraryView();fallbackQuote(item,"当前空间没有这篇文档。可以查看摘录，或从完整备份恢复原文。");}
    else {
      await showDocument(doc);
      requestAnimationFrame(()=>requestAnimationFrame(()=>{if(doc.id===state.document?.id) locateSource(item);}));
    }
    history.replaceState(null,"",location.pathname);
  }
  function wireReader(){
    const toggle=ui("readerMore"),panel=ui("readerMorePanel");
    ui("readerApiShortcut").addEventListener("click",()=>openApiDialog());
    function openMore(yes) {
      panel.classList.toggle("is-open",yes);
      toggle.setAttribute("aria-expanded",String(yes));
    }
    toggle.addEventListener("click",()=>openMore(!panel.classList.contains("is-open")));
    document.addEventListener("click",e=>{if(!toggle.contains(e.target)) openMore(false);});
    document.addEventListener("keydown",e=>{if(e.key==="Escape" && panel.classList.contains("is-open")){openMore(false);toggle.focus();}});
    ui("readerClosePractice").addEventListener("click",()=>practice.exit());
    reviewDialog.addEventListener("cancel",e=>{e.preventDefault();practice.exit();});
    reviewDialog.addEventListener("click",e=>{if(e.target===reviewDialog && e.clientX<reviewDialog.getBoundingClientRect().left) practice.exit();});
    ui("dismissExcerpt").addEventListener("click",()=>ui("clipFallback").hidden=true);
    ui("practiceThis").addEventListener("click",()=>{
      const word=wordEntry(state.selected?.term);
      if(!word) return;
      const index=learn.contexts(word).findIndex(c=>c.docId===state.document?.id && c.text===state.selected.context && c.blockId===state.selected.blockId);
      startReaderPractice([{word,index:Math.max(0,index)}],ui("paperCapture").checked);
    });
    for(const id of ["practiceEnd","practiceRecent"]) ui(id).addEventListener("click",()=>startReaderPractice(currentRows));
    elements.documentBlocks.addEventListener("click",e=>{
      const el=e.target.closest(".review-section");
      if(el) startReaderPractice(groups[Number(el.dataset.section)]?.rows || []);
    });
    ui("savePhrase").addEventListener("click",()=>{
      if(!state.selected) return;
      const {term,context,blockId}=state.selected;
      elements.selectionToolbar.hidden=true;window.getSelection()?.removeAllRanges();
      lookupPassage(term,context,blockId,state.selected.offset);
      ui("paperCapture").checked=true;
    });
    ui("offlineLookup").addEventListener("click",async()=>{
      const selection=state.selected;
      if(!selection) return;
      const old=elements.resultMeaning.value;
      const button=ui("offlineLookup");
      button.disabled=true;button.textContent="查询中…";
      try {
        const entry=await localWordEntry(selection.term);
        if(selection!==state.selected) return;
        if(entry.phonetic && !state.lookupPhonetic){
          setLookupPhonetic(entry.phonetic);
          if(state.result && typeof state.result==="object" && !state.result.phonetic) state.result.phonetic=entry.phonetic;
        }
        const meaning=entry.meaning;
        if(!meaning) {showToast("本机词表暂未收录，可以手动填写或先收下。");return;}
        if(old!==elements.resultMeaning.value || old && !window.confirm("用词表释义替换正在填写的内容？")) return;
        elements.resultMeaning.value=meaning;
        reflectLookup();
      } finally{button.disabled=false;button.textContent="查本机词表";}
    });
    if(new URLSearchParams(location.search).get("onboard")==="1") document.body.classList.add("tour-running");
    lib.onChange((record,origin)=>{if(origin!=="review") refreshSectionButtons();});
  }
  async function addSummaryTerm(term,meaning) {
    if(!term || wordExists(term)) return;
    const block=state.blocks.find(b=>learn.matches(b.text,term).length);
    const word=newReaderWord({term,meaning,blockId:block?.blockId,context:block?extractSentence(block.text,term):"",
      source:`阅读器摘要 · ${state.document?.title || "未命名文章"}`});
    try {
      await captureWords([word]);
      renderSummary(state.summary,"关键术语已加入遮词");
      showToast(`“${term}”已加入遮词词库`);
    } catch {showToast("该术语没有保存，请检查空间后重试。");}
  }

  function jumpToCitation(blockId) {
    const block = getVisibleOriginalBlock(blockId);
    if (!block) return;
    if (state.settings.translationMode === "translated") setTranslationMode("paired");
    block.scrollIntoView({ behavior: "smooth", block: "center" });
    block.classList.remove("block-flash");
    requestAnimationFrame(() => block.classList.add("block-flash"));
    if (window.matchMedia("(max-width: 980px)").matches) {
      elements.lookupPanel.classList.remove("is-open");
    }
  }

  async function openDocumentText({
    title,
    text,
    format,
    existingId = null,
    progress = 0,
    sourceFile = null,
    sourceHtml = "",
    pdfLayout = [],
    pdfRegions = null,
    skipRegions = null,
    layoutSignature = null,
    layoutTemplate = null
  }) {
    const bytes = new Blob([text]).size;
    if (bytes > MAX_TEXT_BYTES) {
      showToast("第一版单篇文档建议不超过 1.5 MB，请先拆分后再导入");
      return;
    }
    const cleanText = text.trim();
    if (!cleanText) {
      showToast("文档内容为空");
      return;
    }

    const now = Date.now();
    const id = existingId || makeId();
    const record = {
      id,
      title: title?.trim() || "未命名文章",
      text: cleanText,
      format: format || detectFormat("", cleanText),
      sourceHtml: sourceHtml || "",
      pdfLayout: Array.isArray(pdfLayout) ? pdfLayout : [],
      createdAt: existingId ? undefined : now,
      updatedAt: now,
      progress: progress || 0
    };
    if (pdfRegions && countRegions(pdfRegions)) record.pdfRegions = cloneRegionMap(pdfRegions);
    if (skipRegions && countRegions(skipRegions)) record.skipRegions = cloneRegionMap(skipRegions);
    if (layoutSignature) record.layoutSignature = layoutSignature;
    if (layoutTemplate) {
      record.layoutTemplate = { ...layoutTemplate, appliedAt: now, dismissed: false };
    }
    if (!record.createdAt) {
      const old = await getDocument(id);
      record.createdAt = old?.createdAt || now;
      record.progress = old?.progress || 0;
    }
    await saveDocument(record);
    if (sourceFile) {
      await saveDocumentFile({
        docId: id,
        format: record.format,
        fileName: sourceFile.name || `${record.title}.${record.format}`,
        mimeType: sourceFile.type || "application/octet-stream",
        blob: sourceFile
      });
    }
    notifySync("doc-content", { docId: id });
    await showDocument(record);
  }

  async function showDocument(record) {
    await flushProgress();
    dropProgress();
    const token=restoreToken;
    localStorage.setItem(LAST_DOCUMENT_KEY,record.id);
    showReaderWorkspace();
    if (state.translationAbort) state.translationAbort.abort();
    if (state.qaAbort) state.qaAbort.abort();
    if (state.summaryAbort) state.summaryAbort.abort();
    state.translationRunning = false;
    state.translationAbort = null;
    state.qaStreaming = false;
    state.qaAbort = null;
    state.summaryRunning = false;
    state.summaryAbort = null;
    if (state.pdfPreviewObserver) state.pdfPreviewObserver.disconnect();
    state.pdfPreviewObserver = null;
    state.pdfDocument = null;
    state.pdfLoadingPromise = null;
    state.pdfBlockImageCache = new Map();
    state.pdfSourceScroll = null;
    state.pdfTranslationScroll = null;
    state.pdfReadingAnchor = null;
    state.pdfScrollOrigin = "source";
    state.pdfProgrammatic = { side: null, until: 0 };
    state.pdfPendingSourceBlock = null;
    state.splitOriginalDocId = null;
    state.pdfUnavailable = false;
    state.splitSyncGuard = 0;
    state.surgery = false;
    state.surgeryTarget = null;
    elements.documentView.classList.remove("is-surgery");
    closeSurgeryMenu();
    if (state.regionDraft) closeRegionEditor();
    clearLinkedSentence();
    state.qaMessages = [];
    state.qaSelection = null;
    state.document = record;
    record.lastOpenedAt = Date.now();
    saveDocument(record).catch(() => {});
    recordReadingActivity(record.id);
    state.blocks = parseBlocks(record.text, record.id);
    applyPdfBlockLayouts(state.blocks, record.pdfLayout);
    refreshSkipBlockIds();
    state.translations = new Map();
    state.annotations = new Map();
    state.summary = null;
    state.pendingAnnotationSelection = null;
    state.selected = null;
    state.result = null;
    elements.documentTitle.textContent = record.title;
    elements.articleTitle.textContent = record.title;
    elements.articleFormat.textContent = formatLabel(record.format);
    elements.reparsePdfButton.hidden = record.format !== "pdf";
    elements.reparsePdfButton.disabled = false;
    elements.reparsePdfButton.textContent = "重新解析 PDF";
    elements.regionButton.hidden = record.format !== "pdf";
    elements.regionButton.classList.remove("is-selected");
    syncRegionButtonLabel();
    renderLayoutTemplateNote();
    // DOCX 的原文用的是另一套 HTML，切分后两边会对不上，所以只给 PDF/TXT/MD 开
    elements.surgeryButton.hidden = record.format === "docx";
    elements.surgeryButton.classList.remove("is-selected");
    elements.articleWordCount.textContent = `${countWords(record.text).toLocaleString("en-US")} words`;
    elements.articleSavedAt.textContent = new Intl.DateTimeFormat("zh-CN", {
      month: "short",
      day: "numeric"
    }).format(new Date(record.updatedAt));
    renderDocumentBlocks(state.blocks);
    renderOutline(state.blocks);
    elements.welcomeView.hidden = true;
    elements.documentView.hidden = false;
    closeLookup();
    updateApiState();
    renderTranslations();
    syncTranslationControls();
    syncSurgeryBar();
    renderQaSelection();
    renderQaMessages();
    syncQaControls();
    renderAnnotations();
    renderSummary(null);
    switchReaderPanel("lookup");
    loadCachedTranslations().catch(() => {});
    loadQaHistory().catch(() => {});
    loadAnnotations().catch(() => {});
    loadSummaryCache().catch(() => {});
    window.scrollTo({top:0,behavior:"instant"});
    requestAnimationFrame(()=>{
      if(restoreToken!==token || state.document?.id!==record.id || elements.readerLayout.hidden) return;
      restoreProgress(record.progress);
      requestAnimationFrame(()=>{if(token===restoreToken) readingReady=true;});
    });
  }

  function showWelcome() {
    flushProgress();dropProgress();
    showReaderWorkspace();
    if (state.translationAbort) state.translationAbort.abort();
    if (state.qaAbort) state.qaAbort.abort();
    if (state.summaryAbort) state.summaryAbort.abort();
    state.translationRunning = false;
    state.translationAbort = null;
    state.qaStreaming = false;
    state.qaAbort = null;
    state.summaryRunning = false;
    state.summaryAbort = null;
    if (state.pdfPreviewObserver) state.pdfPreviewObserver.disconnect();
    state.pdfPreviewObserver = null;
    state.pdfDocument = null;
    state.pdfLoadingPromise = null;
    state.pdfBlockImageCache = new Map();
    state.pdfSourceScroll = null;
    state.pdfTranslationScroll = null;
    state.pdfReadingAnchor = null;
    state.pdfScrollOrigin = "source";
    state.pdfProgrammatic = { side: null, until: 0 };
    state.pdfPendingSourceBlock = null;
    state.splitOriginalDocId = null;
    state.pdfUnavailable = false;
    state.splitSyncGuard = 0;
    clearLinkedSentence();
    state.document = null;
    state.blocks = [];
    state.outline = [];
    state.translations = new Map();
    state.annotations = new Map();
    state.summary = null;
    state.pendingAnnotationSelection = null;
    state.qaMessages = [];
    state.qaSelection = null;
    elements.documentTitle.textContent = "轻读模式";
    document.documentElement.classList.remove("is-pdf-split");
    state.surgery = false;
    state.surgeryTarget = null;
    elements.documentView.classList.remove("is-surgery");
    elements.surgeryBar.hidden = true;
    closeSurgeryMenu();
    elements.reparsePdfButton.hidden = true;
    elements.reparsePdfButton.disabled = false;
    elements.reparsePdfButton.textContent = "重新解析 PDF";
    elements.regionButton.hidden = true;
    elements.regionButton.classList.remove("is-selected");
    if (state.regionDraft) closeRegionEditor();
    elements.documentView.hidden = true;
    elements.welcomeView.hidden = false;
    elements.outlineList.innerHTML = `<p class="outline-empty">导入文档后，这里会显示标题目录。</p>`;
    elements.readingProgressBar.style.width = "0%";
    elements.dropZone.hidden = false;
    elements.importProgress.hidden = true;
    closeLookup();
    renderQaSelection();
    renderQaMessages();
    syncQaControls();
    renderAnnotations();
    renderSummary(null);
    syncSummaryControls();
    syncTranslationControls();
    window.scrollTo({ top: 0 });
  }

  async function restoreLastDocument() {
    const id = localStorage.getItem(LAST_DOCUMENT_KEY);
    if (!id) {
      await showLibraryView();
      return;
    }
    try {
      const record = await getDocument(id);
      if (record) await showDocument(record);
      else await showLibraryView();
    } catch {
      await showLibraryView();
    }
  }

  let readingReady=false,restoreToken=0,pendingProgress=null;
  function dropProgress(){
    clearTimeout(state.saveTimer);
    cancelAnimationFrame(state.progressFrame);
    pendingProgress=null;
    state.progressFrame=0;
    restoreToken++;
    readingReady=false;
  }
  async function flushProgress(){
    if (state.progressFrame && readingReady) updateReadingProgress();
    clearTimeout(state.saveTimer);
    const job=pendingProgress;
    pendingProgress=null;
    if(!job || state.document?.id!==job.docId) return;
    const updatedAt=Date.now();
    state.document.progress=job.value;state.document.updatedAt=updatedAt;
    try {
      const tx=lib.db.transaction([DOCUMENT_STORE,lib.LOG],"readwrite"),done=lib.settle(tx);
      const docs=tx.objectStore(DOCUMENT_STORE),req=docs.get(job.docId);
      req.onsuccess=()=>{
        if (!req.result) return;
        docs.put({...req.result,progress:job.value,updatedAt});
        logChange(tx,"doc",{docId:job.docId});
      };
      await done;window.CizheReaderSync?.wake();
    } catch { showToast("阅读进度还没保存，请检查浏览器空间。"); }
  }
  function restoreProgress(progress) {
    const max=Math.max(0,document.documentElement.scrollHeight-window.innerHeight);
    const ratio=Math.max(0,Math.min(1,Number(progress)||0));
    window.scrollTo({top:max*ratio,behavior:"instant"});
    elements.readingProgressBar.style.width=`${Math.round(ratio*100)}%`;
  }
  function updateReadingProgress(){
    if (!readingReady || !state.document || elements.readerLayout.hidden || !elements.libraryView.hidden || elements.documentView.hidden) return;
    const max=document.documentElement.scrollHeight-window.innerHeight;
    if(max<=0) return;
    const value=Math.min(1,Math.max(0,window.scrollY/max));
    elements.readingProgressBar.style.width=`${Math.round(value*100)}%`;
    if(!pendingProgress && Math.abs((state.document.progress||0)-value)*max<2) return;
    pendingProgress={docId:state.document.id,value};
    clearTimeout(state.saveTimer);
    state.saveTimer=window.setTimeout(flushProgress,650);
  }
  window.addEventListener("pagehide",flushProgress);
  window.addEventListener("cizhe-profile-leaving",flushProgress);
  document.addEventListener("visibilitychange",()=>{if(document.hidden) flushProgress();});
  window.addEventListener("cizhe-storage-error",()=>showToast("阅读记录保存失败。请检查存储空间。"));
  window.addEventListener("cizhe-reading-reset",()=>{
    dropProgress();state.document=null;
    showLibraryView();showToast("另一页刚刚恢复了备份，文档库已刷新。");
  });

  // 同一段中可能多次出现目标词。以点选或划选的偏移为准，再用整词和词形作为回退。
  function sentenceAt(blockText,term,offset=0){
    const text=String(blockText || "");
    const all=learn.matches(text,term);
    if(!all.length) return {text:text.slice(0,360).trim()};
    const distance=hit=>Math.abs(hit.start-offset);
    const exact=all.find(hit=>hit.start===offset);
    const hit=exact || all.reduce((best,item)=>distance(item)<distance(best)?item:best);
    let start=hit.start,end=hit.end;
    const stopAt=i=>/[!?。！？\n]/.test(text[i]) || text[i]==="." && !/\d/.test(text[i+1] || "");
    while(start>0 && !stopAt(start-1)) start--;
    while(end<text.length && !stopAt(end)) end++;
    if(end<text.length) end++;
    // 长句也要覆盖选中的词，优先沿单词边界截取前后文。
    if(end-start>480){
      const span=Math.max(480,hit.end-hit.start+100);
      start=Math.max(start,Math.min(hit.start-Math.floor((span-hit.end+hit.start)/2),end-span));
      if(start>0 && !/\s/.test(text[start-1])) while(start<hit.start && !/\s/.test(text[start])) start++;
      if(end>start+span){
        end=start+span;
        while(end>hit.end && !/\s/.test(text[end])) end--;
      }
    }
    while(start<hit.start && /\s/.test(text[start])) start++;
    return {text:text.slice(start,end).trim(),start:hit.start-start,end:hit.end-start,surface:hit.value,quoteAt:start};
  }
  function extractSentence(blockText,term) {return sentenceAt(blockText,term).text;}
  function lookupPassage(term,text,blockId,offset){
    const clip=sentenceAt(text,term,offset);
    openLookup(term,clip.text,blockId,clip);
  }
  function beforeWord(block,word) {
    if(!block || !word || !block.contains(word)) return 0;
    const range=document.createRange();
    range.selectNodeContents(block);
    range.setEndBefore(word);
    return Math.max(0,range.toString().length-(block.textContent.length-block.textContent.trimStart().length));
  }
  function highlightTermInContext(context,term,position){
    if(Number.isInteger(position?.start) && position.end<=context.length){
      return learn.decorate(context,[{...position,value:context.slice(position.start,position.end)}],hit=>"<mark>"+learn.safe(hit.value)+"</mark>");
    }
    return learn.highlight(context,term);
  }

  function getVisibleOriginalRoot() {
    if (!elements.pdfPairedView.hidden) {
      // 容器是 .pdf-synced-source（.pdf-pair-source 是旧类名，早就没元素了）。
      // 写错的话整个 pdfPairedView 都算「原文根」，在译文栏里选词会被当成原文选区。
      return elements.pdfPairedView.querySelector(".pdf-synced-source") || elements.pdfPairedView;
    }
    return elements.splitReader.hidden
      ? elements.documentBlocks
      : elements.splitOriginalContent;
  }

  function getVisibleOriginalBlock(blockId) {
    if (!elements.pdfPairedView.hidden) {
      return elements.pdfPairedView.querySelector(
        `[data-pdf-block-id="${CSS.escape(blockId)}"]`
      );
    }
    return getVisibleOriginalRoot().querySelector(
      `[data-block-id="${CSS.escape(blockId)}"]`
    );
  }

  const LOOKUP_WORD_BOOKS = ["medical", "cet6", "cet4", "kaoyan", "gaokao"];
  let lookupBookIndexPromise = null;

  function normalizePhonetic(value) {
    return String(value || "").trim().replace(/^[/\[\s]+/, "").replace(/[/\]\s]+$/, "").trim();
  }

  // 本机词表五本书同读：释义取第二列，音标取第三列。和 learn.dictionary 的区别是它只留了释义。
  function lookupBookIndex() {
    if (!lookupBookIndexPromise) {
      lookupBookIndexPromise = (async () => {
        const base = new URL("../data/wordbooks/", location.href);
        const rows = await Promise.all(LOOKUP_WORD_BOOKS.map(async (file) => {
          try {
            const response = await fetch(new URL(file + ".txt", base));
            return response.ok ? await response.text() : "";
          } catch { return ""; }
        }));
        const index = new Map();
        for (const content of rows) {
          for (const line of content.split("\n")) {
            const [rawTerm, rawMeaning, rawPhonetic] = line.split("\t");
            const key = String(rawTerm || "").trim().toLowerCase().replace(/\s+/g, " ");
            if (!key) continue;
            const meaning = String(rawMeaning || "").trim();
            const phonetic = normalizePhonetic(rawPhonetic);
            if (!meaning && !phonetic) continue;
            const prev = index.get(key);
            if (!prev) index.set(key, { meaning, phonetic });
            else {
              if (!prev.meaning && meaning) prev.meaning = meaning;
              if (!prev.phonetic && phonetic) prev.phonetic = phonetic;
            }
          }
        }
        return index;
      })();
    }
    return lookupBookIndexPromise;
  }

  async function localWordEntry(term) {
    try {
      const index = await lookupBookIndex();
      const key = String(term || "").trim().toLowerCase().replace(/\s+/g, " ");
      return index.get(key) || { meaning: "", phonetic: "" };
    } catch {
      return { meaning: "", phonetic: "" };
    }
  }

  function speak(text) {
    const clean = String(text || "").trim();
    if (!clean) return false;
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      showToast("当前浏览器不支持朗读");
      return false;
    }
    try { speechSynthesis.cancel(); } catch {}
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = "en-US";
    utterance.rate = 0.88;
    try {
      const voices = speechSynthesis.getVoices?.() || [];
      const voice = voices.find((item) => /^en[-_]US\b/i.test(item.lang)) || voices.find((item) => /^en\b/i.test(item.lang));
      if (voice) utterance.voice = voice;
    } catch {}
    speechSynthesis.speak(utterance);
    return true;
  }

  function setLookupPhonetic(value, { replace = false } = {}) {
    const next = normalizePhonetic(value);
    if (!next) return;
    if (state.lookupPhonetic && !replace) return;
    state.lookupPhonetic = next;
    if (elements.lookupPhonetic) {
      elements.lookupPhonetic.textContent = `/${next}/`;
      elements.lookupPhonetic.hidden = false;
    }
  }

  function clearLookupPhonetic() {
    state.lookupPhonetic = "";
    if (elements.lookupPhonetic) {
      elements.lookupPhonetic.textContent = "";
      elements.lookupPhonetic.hidden = true;
    }
    elements.lookupSpeakButton?.classList.remove("is-speaking");
  }

  function openLookup(term,context,blockId="",position={}) {
    const clean = String(term || "").replace(/\s+/g, " ").trim();
    if (!clean || !/[A-Za-z]/.test(clean)) {
      showToast("请选择一个英文单词或短语");
      return;
    }
    state.lookupRequestId += 1;
    const lookupToken = state.lookupRequestId;
    if (state.lookupAbort) state.lookupAbort.abort();
    state.lookupAbort = null;
    state.lookupBusy = false;
    state.selected={term:clean,context:context || "",blockId,position};
    state.result = null;
    switchReaderPanel("lookup");
    setRightPanelVisible(true);
    elements.lookupTerm.textContent = clean;
    clearLookupPhonetic();
    elements.lookupSpeakButton?.setAttribute("aria-label", `朗读 ${clean}`);
    elements.lookupContext.innerHTML = context
      ? highlightTermInContext(context,clean,position)
      : "没有可用的上下文。";
    elements.lookupEmpty.hidden = true;
    elements.lookupContent.hidden = false;
    elements.wordResult.hidden = true;
    elements.generateWordButton.disabled = false;
    elements.generateWordButton.querySelector("span")?.remove();
    elements.lookupPanel.classList.add("is-open");
    updateApiState();
    ui("paperCapture").checked=false;
    elements.lookupContent.querySelector(".added-examples").open=false;

    const scrollBox=elements.lookupContent.closest(".lookup-pane");
    if(scrollBox) scrollBox.scrollTop=0;
    elements.lookupPanel.scrollTop=0;
    const cacheKey = clean.toLowerCase();
    const cached = state.lookups[cacheKey];
    const local=wordEntry(clean);
    const saved=learn.contexts(local).find(c=>c.text===context && c.docId===state.document?.id && (!blockId || !c.blockId || c.blockId===blockId));
    state.result=saved || cached || local || {};
    fillResult(state.result);
    setLookupPhonetic(state.result?.phonetic);
    const selection=state.selected;
    localWordEntry(clean).then(entry=>{
      if(!entry || state.selected!==selection || state.lookupRequestId!==lookupToken) return;
      if(entry.phonetic && !state.lookupPhonetic){
        setLookupPhonetic(entry.phonetic);
        if(state.result && typeof state.result==="object" && !state.result.phonetic) state.result.phonetic=entry.phonetic;
      }
      if(!entry.meaning || location.protocol.startsWith("file")) return;
      if(elements.resultMeaning.value || document.activeElement===elements.resultMeaning || elements.addWordButton.disabled) return;
      elements.resultMeaning.value=entry.meaning;
      reflectLookup();
    }).catch(()=>{});

    elements.generateWordButton.textContent="用 AI 补充释义与例句";
  }

  function closeLookup() {
    state.lookupRequestId += 1;
    if (state.lookupAbort) state.lookupAbort.abort();
    state.lookupAbort = null;
    state.lookupBusy = false;
    state.selected = null;
    state.result = null;
    elements.lookupPanel.classList.remove("is-open");
    clearLookupPhonetic();
    try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch {}
    elements.lookupEmpty.hidden = false;
    elements.lookupContent.hidden = true;
    elements.wordResult.hidden = true;
    elements.selectionToolbar.hidden = true;
    elements.documentView.querySelectorAll(".reader-word.is-active")
      .forEach((word) => word.classList.remove("is-active"));
  }

  function updateApiState() {
    const configured = isApiConfigured();
    const provider = providerLabel(state.api.preset);
    elements.apiStateCard.classList.toggle("is-configured", configured);
    elements.apiStateTitle.textContent = configured ? `${provider} 已连接` : `${provider} 尚未连接`;
    elements.apiStateText.textContent = configured
      ? `${state.api.model} · 点击可修改接口`
      : "配置 API 后，可以直接生成释义与例句。";
    elements.configureApiButton.textContent = configured ? "修改" : "去配置";
    elements.generateWordButton.disabled = state.lookupBusy;
    if (elements.qaModelHint) {
      elements.qaModelHint.textContent = configured ? state.api.model : `${provider} 尚未配置`;
    }
  }

  function fillResult(result) {
    elements.wordResult.hidden = false;
    elements.resultMeaning.value = result.meaning || "";
    elements.resultExample.value = result.example || "";
    elements.resultExampleZh.value = result.exampleZh || "";
    reflectLookup();
  }

  function readResultForm() {
    return {
      term: state.selected?.term || "",
      phonetic: state.lookupPhonetic || "",
      meaning: elements.resultMeaning.value.trim(),
      example: elements.resultExample.value.trim(),
      exampleZh: elements.resultExampleZh.value.trim()
    };
  }

  async function generateLookup(showSuccessToast = true) {
    if (!state.selected || state.lookupBusy) return;
    if (!isApiConfigured()) {
      openApiDialog();
      showToast("先配置 AI 接口");
      return;
    }

    const requestId = ++state.lookupRequestId;
    const selected = { ...state.selected };
    state.lookupBusy = true;
    state.lookupAbort = new AbortController();
    elements.generateWordButton.disabled = true;
    elements.generateWordButton.textContent = "正在生成…";
    try {
      const content = await requestChatCompletion([
        {
          role: "system",
          content: `你是面向中文母语英语学习者的词典编辑。
根据单词或短语以及上下文，生成适合学习的中文释义和例句。
只返回合法 JSON，不要 Markdown，不要解释：
{"term":"原词","phonetic":"通用 IPA 音标，只写音标本身，不要斜杠或方括号；短语可留空","meaning":"简洁中文释义，含词性","example":"自然英文例句，包含目标词或正确词形","exampleZh":"例句准确中文翻译"}
若选中内容是短语，把它作为一个整体解释。`
        },
        {
          role: "user",
          content: JSON.stringify({
            term: state.selected.term,
            context: state.selected.context
          })
        }
      ], 700, state.api, state.lookupAbort.signal);
      if (requestId !== state.lookupRequestId || state.selected?.term !== selected.term) return;
      const parsed = parseModelJson(content);
      const aiPhonetic = normalizePhonetic(parsed.phonetic);
      if (aiPhonetic && !state.lookupPhonetic) setLookupPhonetic(aiPhonetic);
      const result = {
        term: selected.term,
        phonetic: state.lookupPhonetic || aiPhonetic,
        meaning: String(parsed.meaning || "").trim(),
        example: String(parsed.example || "").trim(),
        exampleZh: String(parsed.exampleZh || "").trim(),
        createdAt: Date.now()
      };
      if (!result.meaning && !result.example) throw new Error("模型没有返回可用的释义或例句");
      state.result = result;
      state.lookups[result.term.toLowerCase()] = result;
      saveLookupCache();
      fillResult(result);
      if (showSuccessToast) showToast("释义和例句已生成");
    } catch (error) {
      if (requestId === state.lookupRequestId && error?.name !== "AbortError") {
        showToast(formatApiError(error), 5000);
      }
    } finally {
      if (requestId === state.lookupRequestId) {
        state.lookupBusy = false;
        state.lookupAbort = null;
        elements.generateWordButton.disabled = false;
        elements.generateWordButton.textContent = "重新生成释义与例句";
      }
    }
  }

  function wordEntry(term) {
    const value=String(term || "").trim().toLowerCase();
    return lib.snapshot.words.find(w=>lib.key(w)===value);
  }
  function wordExists(term) {return Boolean(wordEntry(term));}
  function readingClip({term,context,meaning,blockId,source,position}){
    const block=state.blocks.find(b=>b.blockId===blockId) || (context && state.blocks.find(b=>b.text.includes(context)));
    const at=block ? state.blocks.indexOf(block) : -1;
    const heading=at>=0 && state.blocks.slice(0,at+1).reverse().find(b=>b.type==="heading");
    const hits=learn.matches(context || "",term);
    const match=hits.find(hit=>hit.start===position?.start && hit.end===position?.end) || hits[0];
    return learn.clip({text:context,meaning,source,docId:state.document?.id,blockId:block?.blockId || blockId,
      title:state.document?.title,page:block?.pageNumber || block?.pdfPage || block?.page,section:heading?.text,
      surface:match?.value,start:match?.start,end:match?.end,quoteAt:position?.quoteAt,createdAt:new Date().toISOString()});
  }
  function newReaderWord({term,context="",meaning="",example="",exampleZh="",phonetic="",blockId="",tag="",source,position}){
    source=source || `阅读器 · ${state.document?.title || "未命名文章"}`;
    const c=readingClip({term,context,meaning,blockId,source,position});
    return {id:makeId(),term,phonetic:normalizePhonetic(phonetic),context,meaning,source,example,exampleZh,tag,contexts:c?[c]:[],
      status:"active",createdAt:new Date().toISOString(),statusChangedAt:null};
  }
  async function captureWords(candidates){
    const {results}=await lib.change(words=>{
      const results=candidates.map(next=>learn.store(words,next));
      return {words,results,skip:results.every(item=>["same","deleted"].includes(item.kind))};
    },{origin:"reader"});
    return results;
  }
  function reflectLookup(){
    const old=wordEntry(state.selected?.term);
    const b=elements.addWordButton,again=document.getElementById("returnToReview"),tryNow=document.getElementById("practiceThis");
    if(!b || !state.selected) return;
    const selected=newReaderWord({...readResultForm(),...state.selected});
    const same=old && learn.contexts(old).some(c=>learn.contexts(selected).some(x=>learn.signature(x)===learn.signature(c)));
    const hasMeaning=Boolean(elements.resultMeaning.value.trim());
    b.disabled=old?.status==="deleted";
    b.textContent=b.disabled?"已移除，请先恢复":same?"更新这句的释义":old?"已收过 · 加上这句":hasMeaning?"加入遮词":"先收下，稍后补";
    if(again) {again.hidden=!["known","deleted"].includes(old?.status);again.textContent=old?.status==="deleted"?"恢复到生词卡":"放进下一轮";}
    if(tryNow) tryNow.hidden=!same || old.status==="deleted";
  }
  async function addLookupWord() {
    if(!state.selected || elements.addWordButton.disabled) return;
    const selection=state.selected;
    const word=newReaderWord({...readResultForm(),...selection});
    if(ui("paperCapture").checked) word.medical=learn.medicalType(word);
    elements.addWordButton.disabled=true;
    try {
      const [{kind}]=await captureWords([word]);
      if(selection!==state.selected) return;
      reflectLookup();
      const labels={new:"已收下",updated:"释义已更新",same:"这句话已经收过了",attached:"已添加到原词卡",deleted:"请先恢复这个词"};
      showToast(labels[kind]+(word.meaning || kind!=="new"?"":" · 可以稍后补释义"));
      elements.addWordButton.textContent=kind==="deleted"?"已移除":"已收下";
      elements.addWordButton.disabled=true;
    } catch {elements.addWordButton.disabled=false;showToast("没有保存成功，请检查空间后重试。填写的内容还在。");}
  }
  async function returnToReview() {
    const id=wordEntry(state.selected?.term)?.id;
    if(!id) return;
    try {
      await lib.change(words=>{
        const w=words.find(row=>row.id===id);
        if(!w) throw new Error("该词已移除");
        w.status="active";w.statusChangedAt=w.updatedAt=lib.dateAfter(w);
        if(w.review) w.review={...w.review,due:0};
        return {words};
      });
      reflectLookup();showToast("已放进下一轮");
    } catch {showToast("未能更新词卡，请重试。");}
  }

  // ---------- 从一段里挑词（T13）----------
  // 一段话里有十来个生词时，一个个查太慢。长选区直接交给模型挑，
  // 勾选后一次性入库并打同一个标签——回生词卡按标签就只背这一批。
  const PICK_MAX_WORDS = 8;

  function selectionLooksLikePassage(text) {
    const clean = String(text || "").trim();
    const words = clean.split(/\s+/).filter(Boolean);
    return clean.length > 120 || words.length >= 6;
  }

  function pickTagDefault() {
    const title = String(state.document?.title || "").trim();
    if (title) return title.slice(0, 24);
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    return `抽词 ${mm}-${dd}`;
  }

  function storedWordTerms() {
    try {
      const words=lib.snapshot.words;
      return new Set((Array.isArray(words) ? words : [])
        .map((word) => String(word.term || "").toLowerCase())
        .filter(Boolean));
    } catch {
      return new Set();
    }
  }

  // 模型有时把原形给回来，而原文里是变形（cortex / cortices）。
  // 精确找不到就按词首五字母定位：既能认出变形，也不会把编出来的词放进来。
  function pickWordInText(text, term) {
    return learn.matches(text,term)[0]?.start ?? -1;
  }

  function pickSentenceFor(text, term) {
    const at = pickWordInText(text, term);
    if (at < 0) return String(text || "").slice(0, 280).trim();
    let start = at;
    let end = at + Math.max(1, String(term || "").length);
    while (start > 0 && !/[.!?。！？]/.test(text[start - 1])) start -= 1;
    while (end < text.length && !/[.!?。！？]/.test(text[end])) end += 1;
    if (end < text.length) end += 1;
    return text.slice(start, end).trim().slice(0, 360);
  }

  function normalizePickCandidates(parsed, text, existing) {
    const list = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed?.words) ? parsed.words : Array.isArray(parsed?.items) ? parsed.items : []);
    const seen = new Set();
    const out = [];
    for (const item of list) {
      const term = String(item?.term || item?.word || "").trim();
      if (!/^[A-Za-z][A-Za-z'-]{2,}$/.test(term)) continue;
      const key = term.toLowerCase();
      if (seen.has(key) || pickWordInText(text, term) < 0) continue;
      seen.add(key);
      const already = existing.has(key);
      out.push({
        term,
        meaning: String(item?.meaning || item?.zh || "").trim().slice(0, 40),
        existing: already,
        checked: !already
      });
      if (out.length >= PICK_MAX_WORDS) break;
    }
    return out;
  }

  function renderPickList() {
    if (!state.pickCandidates.length) {
      elements.pickList.innerHTML = "";
      return;
    }
    elements.pickList.innerHTML = state.pickCandidates.map((item, index) => `
      <div class="pick-item ${item.existing ? "is-existing" : ""}">
        <input type="checkbox" data-pick-index="${index}" ${item.checked ? "checked" : ""} ${item.existing ? "disabled" : ""}
          aria-label="${escapeHtml(item.term)}">
        <span class="pick-term">${escapeHtml(item.term)}</span>
        <input class="pick-meaning" type="text" data-pick-meaning="${index}" value="${escapeHtml(item.meaning)}"
          maxlength="40" placeholder="${item.existing ? "已在词库" : "补一句中文释义"}"
          ${item.existing ? "disabled" : ""} aria-label="${escapeHtml(item.term)} 的释义">
      </div>
    `).join("");
  }

  function syncPickFromDom() {
    elements.pickList.querySelectorAll("[data-pick-index]").forEach((box) => {
      const item = state.pickCandidates[Number(box.dataset.pickIndex)];
      if (item && !item.existing) item.checked = box.checked;
    });
    elements.pickList.querySelectorAll("[data-pick-meaning]").forEach((input) => {
      const item = state.pickCandidates[Number(input.dataset.pickMeaning)];
      if (item && !item.existing) item.meaning = input.value.trim().slice(0, 40);
    });
  }

  function updatePickStatus() {
    if (!state.pickCandidates.length) return;
    const ready = state.pickCandidates.filter((item) => item.checked).length;
    elements.pickStatus.hidden = false;
    elements.pickStatus.textContent = `挑出 ${state.pickCandidates.length} 个，已选 ${ready} 个`;
    elements.pickAddButton.disabled = ready === 0;
  }

  function closePickDialog() {
    if (state.pickAbort) {
      state.pickAbort.abort();
      state.pickAbort = null;
    }
    state.pickBusy = false;
    elements.pickDialog?.close();
  }

  function openPickDialog() {
    const text = String(state.selected?.term || "").trim();
    if (!text) return;
    if (!isApiConfigured()) {
      showToast("先配好接口，才能从整段里挑词");
      openApiDialog();
      return;
    }
    state.pickText = text;
    state.pickBlockId = state.selected?.blockId || "";
    state.pickCandidates = [];
    elements.selectionToolbar.hidden = true;
    window.getSelection()?.removeAllRanges();
    elements.pickSource.textContent = `${text.slice(0, 220)}${text.length > 220 ? "…" : ""}`;
    elements.pickList.innerHTML = "";
    elements.pickStatus.hidden = false;
    elements.pickStatus.textContent = "正在挑…";
    elements.pickTag.value = pickTagDefault();
    elements.pickAddButton.disabled = true;
    elements.pickDialog.showModal();
    runPickWords();
  }

  async function runPickWords() {
    if (state.pickAbort) state.pickAbort.abort();
    const controller = new AbortController();
    state.pickAbort = controller;
    state.pickBusy = true;
    const system = [
      "你是英语教学助手，读者是中国的基础医学与科研人员。",
      "从给定段落里挑出最值得记住的词：专业术语、学术动词、低频形容词。",
      "排除常见虚词、初高中基础词，以及段落里只作普通名词用的词。",
      `最多 ${PICK_MAX_WORDS} 个。term 用原文里的拼写，meaning 用简体中文，不超过 20 字。`,
      '只输出 JSON：{"words":[{"term":"...","meaning":"..."}]}'
    ].join("\n");
    try {
      const content = await requestChatCompletion(
        [
          { role: "system", content: system },
          { role: "user", content: state.pickText.slice(0, 1600) }
        ],
        700,
        state.api,
        controller.signal,
        { timeoutMs: 60000 }
      );
      if (controller.signal.aborted) return;
      const parsed = parseModelJson(content);
      state.pickCandidates = normalizePickCandidates(parsed, state.pickText, storedWordTerms());
      if (!state.pickCandidates.length) {
        elements.pickStatus.hidden = false;
        elements.pickStatus.textContent = "这段里没挑出值得背的新词";
        elements.pickAddButton.disabled = true;
        return;
      }
      renderPickList();
      updatePickStatus();
    } catch (error) {
      if (error?.name === "AbortError") return;
      elements.pickStatus.hidden = false;
      elements.pickStatus.textContent = formatApiError(error);
      elements.pickAddButton.disabled = true;
    } finally {
      if (state.pickAbort === controller) state.pickAbort = null;
      state.pickBusy = false;
    }
  }

  async function addPickedWords() {
    syncPickFromDom();
    const chosen = state.pickCandidates.filter((item) => item.checked && !item.existing);
    if (!chosen.length) {
      showToast("先勾选要加入的词");
      return;
    }
    const tag=String(elements.pickTag.value || "").trim().slice(0,24);
    const candidates=chosen.map(item=>newReaderWord({term:item.term,meaning:item.meaning,tag,
      blockId:state.selected?.blockId,context:pickSentenceFor(state.pickText,item.term)}));
    try{
      const results=await captureWords(candidates);
      const added=results.filter(r=>r.kind==="new").length;
      closePickDialog();
      showToast(`已加入 ${added} 个词${tag?"，标签「"+tag+"」":""}`);
    } catch { showToast("没有写入词库，已保留选择。请检查本机空间后重试。"); }
  }

  function getChatEndpoint(baseUrl) {
    const trimmed = String(baseUrl || "").trim().replace(/\/+$/, "");
    if (!trimmed) return "";
    return /\/chat\/completions$/i.test(trimmed) ? trimmed : `${trimmed}/chat/completions`;
  }

  function getMessagesEndpoint(baseUrl) {
    const trimmed = String(baseUrl || "").trim().replace(/\/+$/, "");
    if (!trimmed) return "";
    if (/\/messages$/i.test(trimmed)) return trimmed;
    if (/\/v1$/i.test(trimmed)) return `${trimmed}/messages`;
    return `${trimmed}/v1/messages`;
  }

  // 组装请求：Claude 把 system 提到顶层、用 x-api-key；其余走 OpenAI 兼容格式。
  function buildApiRequest(config, messages, maxTokens, stream, options = {}) {
    const provider = apiProvider(config.preset);
    if (provider.protocol === "anthropic") {
      const systemText = messages
        .filter((message) => message.role === "system")
        .map((message) => message.content)
        .join("\n\n")
        .trim();
      const turns = messages
        .filter((message) => message.role !== "system")
        .map((message) => ({ role: message.role, content: message.content }));
      const body = {
        model: config.model,
        max_tokens: maxTokens,
        temperature: Number.isFinite(options.temperature) ? options.temperature : 0.2,
        messages: turns.length ? turns : [{ role: "user", content: "ping" }],
        stream: Boolean(stream)
      };
      if (systemText) body.system = systemText;
      return {
        endpoint: getMessagesEndpoint(config.baseUrl),
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true"
        },
        body
      };
    }
    const headers = { "Content-Type": "application/json" };
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
    return {
      endpoint: getChatEndpoint(config.baseUrl),
      headers,
      body: {
        model: config.model,
        messages,
        temperature: Number.isFinite(options.temperature) ? options.temperature : 0.2,
        max_tokens: maxTokens,
        stream: Boolean(stream)
      }
    };
  }

  function adjustBodyForModel(body, errorText) {
    const text = String(errorText || "").toLowerCase();
    const next = { ...body };
    let changed = false;
    if (text.includes("max_completion_tokens") && next.max_tokens !== undefined) {
      next.max_completion_tokens = next.max_tokens;
      delete next.max_tokens;
      changed = true;
    }
    if (text.includes("temperature") && next.temperature !== undefined) {
      delete next.temperature;
      changed = true;
    }
    return changed ? next : null;
  }

  function apiErrorMessage(data, raw, status) {
    const detail = data?.error?.message || data?.message || String(raw || "").slice(0, 200);
    if (detail) return detail;
    if (status === 401 || status === 403) return `鉴权失败（HTTP ${status}），请检查 API 密钥`;
    if (status === 404) return `接口地址或模型不存在（HTTP ${status}）`;
    if (status === 429) return "请求过于频繁或额度不足（HTTP 429）";
    return `HTTP ${status}`;
  }

  function extractApiText(data, protocol) {
    if (protocol === "anthropic") {
      if (data?.type === "error") throw new Error(data?.error?.message || "Claude 返回了错误");
      const parts = Array.isArray(data?.content) ? data.content : [];
      const text = parts
        .filter((part) => part?.type === "text" && typeof part.text === "string")
        .map((part) => part.text)
        .join("")
        .trim();
      if (text) return text;
      if (data?.stop_reason === "max_tokens") throw new Error("模型输出被 max_tokens 截断");
      throw new Error("接口响应中没有模型输出");
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === "string" && content.trim()) return content.trim();
    if (Array.isArray(content)) {
      const joined = content.map((part) => part?.text || "").join("").trim();
      if (joined) return joined;
    }
    if (data?.choices?.[0]?.finish_reason === "length") throw new Error("模型输出被 max_tokens 截断");
    throw new Error("接口响应中没有模型输出");
  }

  async function requestChatCompletion(messages, maxTokens = 700, config = state.api, externalSignal = null, options = {}) {
    const protocol = apiProvider(config.preset).protocol;
    const controller = new AbortController();
    // 读全文的输入是整篇，一次要几十秒；留够时间，别用翻译那条 90 秒的口子
    const timeout = setTimeout(() => controller.abort(), Number(options.timeoutMs) || 90000);
    const abortFromExternal = () => controller.abort();
    externalSignal?.addEventListener("abort", abortFromExternal, { once: true });
    try {
      let request = buildApiRequest(config, messages, maxTokens, false, options);
      const sendOnce = async () => {
        const response = await fetch(request.endpoint, {
          method: "POST",
          headers: request.headers,
          signal: controller.signal,
          body: JSON.stringify(request.body)
        });
        const raw = await response.text();
        let data = {};
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          data = {};
        }
        return { response, raw, data };
      };

      const sleep = (ms) => new Promise((resolve, reject) => {
        if (controller.signal.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        };
        const timer = setTimeout(() => {
          controller.signal.removeEventListener("abort", onAbort);
          resolve();
        }, ms);
        controller.signal.addEventListener("abort", onAbort, { once: true });
      });

      // 翻译是批量的，一次 429 就让整篇停下太亏；退避重试三次再放弃这一批。
      const retryable = (status) => status === 408 || status === 425 || status === 429 || status >= 500;
      const backoff = (attempt) => 900 * 2 ** attempt + Math.random() * 300;
      const send = async () => {
        for (let attempt = 0; ; attempt += 1) {
          try {
            const out = await sendOnce();
            if (out.response.ok || attempt >= 2 || !retryable(out.response.status)) return out;
            await sleep(backoff(attempt));
          } catch (error) {
            if (error?.name === "AbortError" || attempt >= 2) throw error;
            await sleep(backoff(attempt));
          }
        }
      };

      let result = await send();
      // 有些模型会连着报两个参数问题（先说 max_tokens，再说不收 temperature），所以最多重试两次。
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (result.response.ok || result.response.status !== 400 || protocol !== "openai") break;
        const retryBody = adjustBodyForModel(request.body, result.data?.error?.message || result.raw);
        if (!retryBody) break;
        request = { ...request, body: retryBody };
        result = await send();
      }
      if (!result.response.ok) {
        throw new Error(`API 请求失败：${apiErrorMessage(result.data, result.raw, result.response.status)}`);
      }
      return extractApiText(result.data, protocol);
    } finally {
      clearTimeout(timeout);
      externalSignal?.removeEventListener("abort", abortFromExternal);
    }
  }

  function parseModelJson(content) {
    const cleaned = String(content || "")
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    const candidates = [cleaned];
    if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1));
    for (const candidate of candidates) {
      try {
        return JSON.parse(candidate);
      } catch {
        // Try the next candidate.
      }
    }
    throw new Error("模型没有返回有效 JSON");
  }

  function formatApiError(error) {
    if (error?.name === "AbortError") return "请求超时，请检查网络后重试";
    const message = String(error?.message || "未知错误");
    if (/failed to fetch|networkerror|load failed/i.test(message)) {
      return "无法连接接口，请检查网络、API 地址和跨域支持";
    }
    return message;
  }

  function openApiDialog() {
    elements.apiPreset.value = API_PRESETS[state.api.preset] ? state.api.preset : "deepseek";
    elements.apiBaseUrl.value = state.api.baseUrl || apiProvider(state.api.preset).baseUrl;
    elements.apiModel.value = state.api.model || "";
    elements.apiKey.value = state.api.apiKey || "";
    elements.apiSaveKey.checked = state.api.saveKey !== false;
    syncApiPresetFields();
    setApiStatus("");
    elements.apiDialog.showModal();
  }

  function readApiForm() {
    const preset = elements.apiPreset.value;
    return {
      preset,
      baseUrl: elements.apiBaseUrl.value.trim() || apiProvider(preset).baseUrl,
      model: elements.apiModel.value.trim(),
      apiKey: elements.apiKey.value.trim(),
      saveKey: elements.apiSaveKey.checked
    };
  }

  function syncApiPresetFields() {
    const presetName = elements.apiPreset.value;
    const provider = apiProvider(presetName);
    elements.apiBaseUrlGroup.hidden = false;
    elements.apiBaseUrl.placeholder = provider.baseUrl || "https://your-proxy.example.com/v1";
    elements.apiKey.placeholder = provider.keyPlaceholder;
    elements.apiModel.placeholder = provider.model || "模型名称";
    elements.apiPresetHint.textContent = provider.hint;
    if (elements.apiModelOptions) {
      elements.apiModelOptions.innerHTML = (API_MODEL_HINTS[presetName] || [])
        .map((model) => `<option value="${model}"></option>`)
        .join("");
    }
    if (provider.keyUrl) {
      elements.apiPlatformLink.hidden = false;
      elements.apiPlatformLink.href = provider.keyUrl;
      elements.apiPlatformTitle.textContent = provider.keyUrlTitle;
      elements.apiPlatformHint.textContent = provider.keyUrlHint;
    } else {
      elements.apiPlatformLink.hidden = true;
      elements.apiPlatformLink.removeAttribute("href");
    }
    updateKeyPrefixHint();
  }

  function updateKeyPrefixHint() {
    const presetName = elements.apiPreset.value;
    const provider = apiProvider(presetName);
    const expected = API_KEY_PREFIXES[presetName] || "";
    const value = elements.apiKey.value.trim();
    const mismatch = Boolean(value && expected && !value.startsWith(expected));
    elements.apiKeyHint.hidden = !mismatch;
    elements.apiKeyHint.textContent = mismatch
      ? `这串密钥不像 ${provider.label} 的：以 ${expected} 开头才对，填错平台会报鉴权失败。`
      : "";
  }

  function validateApiConfig(config) {
    if (!config.baseUrl) throw new Error("请填写 API 地址");
    if (!config.model) throw new Error("请填写模型名称");
    try {
      new URL(config.baseUrl);
    } catch {
      throw new Error("API 地址格式不正确");
    }
  }

  function setApiStatus(message, type = "") {
    elements.apiTestStatus.textContent = message;
    elements.apiTestStatus.classList.toggle("is-success", type === "success");
    elements.apiTestStatus.classList.toggle("is-error", type === "error");
  }

  function saveApiSettings(event) {
    event.preventDefault();
    const config = readApiForm();
    try {
      validateApiConfig(config);
    } catch (error) {
      setApiStatus(error.message, "error");
      return;
    }
    state.api = config;
    saveApiConfig();
    elements.apiDialog.close();
    updateApiState();
    if (state.document) loadCachedTranslations().catch(() => {});
    if (state.document) loadSummaryCache().catch(() => {});
    showToast(`${providerLabel(config.preset)} 设置已保存`);
  }

  async function testApiConnection() {
    const config = readApiForm();
    try {
      validateApiConfig(config);
    } catch (error) {
      setApiStatus(error.message, "error");
      return;
    }
    if (config.preset !== "custom" && !config.apiKey) {
      setApiStatus(`${providerLabel(config.preset)} 需要填写 API 密钥`, "error");
      return;
    }
    elements.testApiButton.disabled = true;
    setApiStatus("正在连接…");
    try {
      const result = await requestChatCompletion([
        { role: "system", content: "Reply with only: OK" },
        { role: "user", content: "ping" }
      ], 10, config);
      if (!result) throw new Error("接口返回了空内容");
      setApiStatus("连接成功，模型已响应", "success");
    } catch (error) {
      setApiStatus(formatApiError(error), "error");
    } finally {
      elements.testApiButton.disabled = false;
    }
  }

  function setImportProgress(progress, title, detail, isError = false) {
    const percent = Math.max(0, Math.min(100, Math.round(progress * 100)));
    elements.importProgress.hidden = false;
    elements.importProgress.classList.toggle("is-error", Boolean(isError));
    elements.importProgressTitle.textContent = title;
    elements.importProgressValue.textContent = isError ? "—" : `${percent}%`;
    elements.importProgressBar.style.width = `${percent}%`;
    elements.importProgressDetail.textContent = detail;
  }

  function hideImportProgress(delay = 0) {
    window.setTimeout(() => {
      elements.importProgress.hidden = true;
      elements.importProgressBar.style.width = "0%";
    }, delay);
  }

  async function loadPdfJs() {
    if (pdfjsPromise) return pdfjsPromise;
    pdfjsPromise = import(PDFJS_URL).then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
      return pdfjs;
    }).catch((error) => {
      pdfjsPromise = null;
      throw new Error(`PDF 引擎加载失败：${error.message}`);
    });
    return pdfjsPromise;
  }

  function median(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return 0;
    return sorted[Math.floor(sorted.length / 2)];
  }

  // 字体名带字重（"Times-Bold"、"SourceSansPro-Semibold"）。子集化字体有时只剩
  // "g_d0_f3" 这种代号，那就当作没有信息，绝不据此判断。
  const PDF_BOLD_FONT = /bold|black|heavy|semibold|demi|[-_ ]bd\b/i;

  function isBoldSegment(segment, text) {
    const total = String(text || "").length;
    if (!total) return false;
    let boldChars = 0;
    for (const item of segment) {
      if (!PDF_BOLD_FONT.test(item.font || "")) continue;
      boldChars += String(item.text || "").trim().length;
    }
    return boldChars / total >= 0.6;
  }

  function groupPdfLines(items) {
    const usable = items
      .filter((item) => typeof item.str === "string" && item.str.trim())
      .map((item) => ({
        text: item.str,
        x: Number(item.transform?.[4] || 0),
        y: Number(item.transform?.[5] || 0),
        width: Number(item.width || 0),
        height: Math.max(1, Math.abs(Number(item.height || item.transform?.[3] || 10))),
        // 字体名里常常带着字重（"SourceSansPro-Bold"）。同字号靠加粗分标题的期刊
        // 只能靠这条认出来；认不出也不影响别的判断。
        font: String(item.fontName || "")
      }))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    if (!usable.length) return [];

    const bodySize = median(usable.map((item) => item.height)) || 10;
    const tolerance = Math.max(2.2, bodySize * 0.42);
    const lines = [];
    for (const item of usable) {
      let line = lines[lines.length - 1];
      if (!line || Math.abs(line.y - item.y) > tolerance) {
        line = { y: item.y, height: item.height, items: [] };
        lines.push(line);
      }
      line.items.push(item);
      line.height = Math.max(line.height, item.height);
    }

    const lineText = (line) => {
      line.items.sort((a, b) => a.x - b.x);
      let text = "";
      let previousEnd = null;
      for (const item of line.items) {
        const value = item.text;
        if (!text) {
          text = value.trimEnd();
        } else if (
          // __glue：上标/脚注记号并回原行，紧贴前一个字写（"10−8" 而不是 "10 −8"）
          !item.__glue &&
          previousEnd !== null &&
          item.x - previousEnd > Math.max(1.5, line.height * 0.12) &&
          !/[\s\u3000-\u9fff]$/.test(text) &&
          !/^[\s\u3000-\u9fff]/.test(value)
        ) {
          text += ` ${value.trimEnd()}`;
        } else {
          text += value.trimEnd();
        }
        previousEnd = item.x + item.width;
      }
      return text.replace(/\s+/g, " ").trim();
    };
    // 切块阈值：并排的两段文字、表格单元格之间要切开。注意它只比常规词间距大一点，
    // 两端对齐的行会被撑到接近这个值，那种情况由后面的 __pdfMates 判据兜住
    // （同一基线上被切成好几截的单行不成标题），这里不冒险放宽，否则左右栏会粘连。
    const splitGap = Math.max(7, median(usable.map((item) => item.height)) * 0.75);
    const splitLines = [];
    for (const source of lines) {
      const ordered = [...source.items].sort((a, b) => a.x - b.x);
      let segment = [];
      let previousEnd = null;
      const flush = () => {
        if (!segment.length) return;
        const line = {
          y: source.y,
          height: Math.max(...segment.map((item) => item.height)),
          items: segment
        };
        line.text = lineText(line);
        line.bold = isBoldSegment(segment, line.text);
        if (line.text) splitLines.push(line);
        segment = [];
      };
      for (const item of ordered) {
        if (previousEnd !== null && item.x - previousEnd > splitGap) flush();
        segment.push(item);
        previousEnd = item.x + item.width;
      }
      flush();
    }
    // 上面按 y 聚行时已经把 3–5 磅内的上标并进了正文行（tolerance 放到了 0.62 倍
    // 字高，行距 10 磅不会因此粘连）。偏移更大、或者被切块阈值切成两截的上标
    // 还会漏下来：它会被表格合并当成「格子」（"P = 1.80 × | −8"）或推到下一段开头
    // （"−5 10 )"）。这里再把漏网的并回紧邻的那一截，用 __glue 标记拼接时不插空格。
    const spanOf = (line) => ({
      left: Math.min(...line.items.map((item) => item.x)),
      right: Math.max(...line.items.map((item) => item.x + item.width))
    });
    const isSuperscript = (line) => {
      const text = String(line.text || "").trim();
      if (!text || text.length > 4) return false;
      if (line.height > bodySize * 0.82) return false;
      // 只认带正负号的幂次（"−8"、"−96"、"×10⁻⁵" 的那一段）。
      // 不认纯数字与单字母：作者单位的脚注编号、表格角标全是纯数字，并回正文会粘成
      // "USA.13Department"、"Artto143,"（Anttila 作者页整页都是这种）。
      return /^[−–\-+]\d{1,3}$/.test(text);
    };
    const absorbed = new Set();
    for (let index = 0; index < splitLines.length; index += 1) {
      const fragment = splitLines[index];
      if (absorbed.has(index) || !isSuperscript(fragment)) continue;
      const fragSpan = spanOf(fragment);
      const fragText = String(fragment.text || "").trim();
      const dashless = (value) => value.replace(/[\u2010-\u2015\u2212]/g, "-");
      // 找宿主：同一视觉行内、y 只差几磅、且碎片落在它的横向范围里。
      // 不看「贴右端」——上标常落在长行中间（"8.81 × 10|−8), migraine and TS…"），
      // 按右端判会把整行判成不合格；并入后 lineText 按 x 排序，自然插在 "10" 后面。
      let hostIndex = -1;
      let duplicate = false;
      let bestScore = Infinity;
      for (let cursor = 0; cursor < splitLines.length && hostIndex < 0; cursor += 1) {
        if (cursor === index || absorbed.has(cursor)) continue;
        const host = splitLines[cursor];
        if (host.height < bodySize * 0.9) continue;
        if (String(host.text || "").replace(/\s+/g, "").length < 2) continue;
        const dy = Math.abs(host.y - fragment.y);
        if (dy > Math.max(3.4, bodySize * 0.6)) continue;
        const hostSpan = spanOf(host);
        if (fragSpan.left < hostSpan.left - 1 || fragSpan.left > hostSpan.right + 1) continue;
        // 行尾已经写着同样的上标（PDF 把同一个上标印了两遍）→ 丢掉这份，别拼成 "10−22−22"。
        // 只认「以它收尾」：行中间出现同一个数字太常见（"P = 0.26" 里的 26），
        // 按「包含」判会把正文里真正的上标当重复丢掉（Anttila 少过 1800 字）。
        if (dashless(String(host.text || "").trim()).endsWith(dashless(fragText))) duplicate = true;
        if (dy < bestScore) {
          bestScore = dy;
          hostIndex = cursor;
        }
      }
      if (hostIndex < 0) continue;
      if (duplicate) {
        absorbed.add(index);
        continue;
      }
      const host = splitLines[hostIndex];
      for (const item of fragment.items) item.__glue = true;
      host.items.push(...fragment.items);
      host.text = lineText(host);
      absorbed.add(index);
    }
    return splitLines
      .filter((_, index) => !absorbed.has(index))
      .sort((a, b) => b.y - a.y || a.items[0].x - b.items[0].x);
  }

  function pdfLineSpan(line) {
    const left = Math.min(...line.items.map((item) => item.x));
    const right = Math.max(...line.items.map((item) => item.x + item.width));
    return { left, right };
  }

  // 两条行在横向上的重叠占窄的那条的比例。双栏正文左右两栏是 0，居中折行的
  // 标题接近 1。
  function pdfSpanOverlap(left, right) {
    const from = Math.max(left.left, right.left);
    const to = Math.min(left.right, right.right);
    if (to <= from) return 0;
    const narrow = Math.min(left.right - left.left, right.right - right.left);
    return narrow > 0 ? (to - from) / narrow : 0;
  }

  // 一页里常常并存几种版式：顶部通栏标题、中间双栏正文、底部通栏图注。
  // 先按横向空白带切成几段，再逐段判断是不是双栏——通栏元素会糊住栏缝，
  // 整页一刀切会让整页退化成「按 y 排」，左右栏就交替了。
  function splitPdfSegments(lines) {
    if (!lines.length) return [];
    const bodyHeight = median(lines.map((line) => line.height)) || 10;
    const tolerance = Math.max(2.2, bodyHeight * 0.42);
    const gapLimit = Math.max(bodyHeight * 2.6, 26);
    const sorted = [...lines].sort((left, right) => right.y - left.y);
    const segments = [];
    let current = [sorted[0]];
    for (let index = 1; index < sorted.length; index += 1) {
      const previous = sorted[index - 1];
      const line = sorted[index];
      if (previous.y - line.y > gapLimit + tolerance) {
        segments.push(current);
        current = [line];
      } else {
        current.push(line);
      }
    }
    segments.push(current);
    return segments;
  }

  // 用「行区间投影」找栏缝：某个 x 上被覆盖的行数明显偏少，就是栏间空白。
  // 比按整页中线切更稳：左右栏不等宽、有页边注时，中线会偏。
  // 三栏页有两条栏缝，这里返回全部而不是只挑最宽的一条——只挑一条会把三栏当两栏，
  // 同一基线上的三行正文被拼进同一行（「…for label patients. Specifically, for
  // patients…」连成一句），三栏因此错乱得比双栏更厉害。
  function detectPdfGutters(lines) {
    if (lines.length < 8) return null;
    const boxes = lines.map(pdfLineSpan);
    const minX = Math.min(...boxes.map((box) => box.left));
    const maxX = Math.max(...boxes.map((box) => box.right));
    const span = maxX - minX;
    // 门槛用的宽度不能取原始 max-min：一页里只要有一行伸到页边外（图注、竖排字、
    // 旋转过的标签）就会把 span 撑大，按比例算出来的栏缝门槛跟着变高，真栏缝被漏掉。
    // 取 3%–97% 分位当作「正文版心宽度」，原始 minX/maxX 仍用于分栏边界。
    const quantile = (values, ratio) => {
      const sorted = [...values].sort((left, right) => left - right);
      const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * ratio)));
      return sorted[index];
    };
    const guardSpan = Math.max(
      1,
      quantile(boxes.map((box) => box.right), 0.97) - quantile(boxes.map((box) => box.left), 0.03)
    );
    if (span < 120) return null;

    // 栏缝统计只看「像正文」的行：插图里的坐标轴标签、图例是成片的短小字，
    // 它们会把两条栏缝之间的空白填满，让三栏页看起来像两栏甚至单栏。
    const probeHeight = median(lines.map((line) => line.height || 0)) || 10;
    const probeFlags = lines.map((line, index) => {
      const box = boxes[index];
      const width = box.right - box.left;
      return (line.height || 0) >= probeHeight * 0.85 || width >= guardSpan * 0.22;
    });
    const probeCount = probeFlags.filter(Boolean).length;
    if (probeCount < 6) return null;

    const size = Math.ceil(span) + 1;
    const delta = new Int32Array(size + 1);
    for (let index = 0; index < boxes.length; index += 1) {
      if (!probeFlags[index]) continue;
      const box = boxes[index];
      const start = Math.max(0, Math.floor(box.left - minX));
      const end = Math.min(size, Math.ceil(box.right - minX));
      if (end > start) {
        delta[start] += 1;
        delta[end] -= 1;
      }
    }
    const coverage = new Int32Array(size);
    let running = 0;
    for (let index = 0; index < size; index += 1) {
      running += delta[index];
      coverage[index] = running;
    }

    // 允许少量通栏行横穿栏缝，不算被填满
    const limit = Math.max(2, Math.round(probeCount * 0.06));
    const gaps = [];
    let start = -1;
    for (let index = 0; index < size; index += 1) {
      if (coverage[index] <= limit) {
        if (start < 0) start = index;
      } else if (start >= 0) {
        gaps.push([start + minX, index + minX]);
        start = -1;
      }
    }
    if (start >= 0) gaps.push([start + minX, size + minX]);

    // 栏缝宽度的门槛按「版心宽度」算（12pt 栏缝在 490pt 版心里是 2.4%）。
    const minGap = Math.max(8, guardSpan * 0.02);
    // 页边留白不算栏缝；但门槛不能太靠里，三栏页的第一条缝就在 1/3 处
    const candidates = gaps
      .filter(([left, right]) =>
        right - left >= minGap &&
        left > minX + guardSpan * 0.12 &&
        right < maxX - guardSpan * 0.12
      )
      .map(([left, right]) => ({ left, right, center: (left + right) / 2 }))
      .sort((left, right) => left.left - right.left);

    // 同一处空白可能被几个长词打断成两段，挨得近的并成一条缝
    const gutters = [];
    for (const gap of candidates) {
      const last = gutters[gutters.length - 1];
      if (last && gap.left - last.right < Math.max(6, guardSpan * 0.012)) {
        last.right = Math.max(last.right, gap.right);
        last.center = (last.left + last.right) / 2;
        continue;
      }
      gutters.push(gap);
    }
    if (!gutters.length) return null;

    // 每条缝两侧都要放得下一栏正文，否则那是插图的留白、不是栏缝
    const minColumn = Math.max(48, guardSpan * 0.22);
    const kept = [];
    let edge = minX;
    for (const gutter of gutters) {
      if (gutter.center - edge < minColumn) continue;
      kept.push(gutter);
      edge = gutter.center;
    }
    while (kept.length && maxX - kept[kept.length - 1].center < minColumn) kept.pop();
    if (!kept.length) return null;

    // 每栏都得有足够的行：一幅大图旁边的空白不该被当成栏
    const bounds = [minX, ...kept.map((gutter) => gutter.center), maxX];
    const counts = new Array(bounds.length - 1).fill(0);
    for (const box of boxes) {
      const center = (box.left + box.right) / 2;
      let lane = 0;
      while (lane < kept.length && center >= kept[lane].center) lane += 1;
      counts[lane] += 1;
    }
    const floor = Math.max(3, Math.round(lines.length * 0.1));
    if (counts.some((count) => count < floor)) return null;

    // 栏内每一行都要接近满栏宽：封面表单那类「标签 + 横线」会被这条挡掉
    const widthOf = (line) => {
      const { left, right } = pdfLineSpan(line);
      return right - left;
    };
    const fills = [];
    for (let lane = 0; lane < counts.length; lane += 1) {
      const laneWidth = bounds[lane + 1] - bounds[lane];
      const inLane = lines.filter((line) => {
        const box = pdfLineSpan(line);
        const center = (box.left + box.right) / 2;
        let index = 0;
        while (index < kept.length && center >= kept[index].center) index += 1;
        return index === lane;
      });
      // 用 0.75 分位而不是中位数：被插图占住的栏里，图内轴标签、图例都是短行，
      // 会把这栏的「行宽中位数」压到 10%，看着像「这一栏不是正文」。
      const widths = inLane.map(widthOf).sort((left, right) => left - right);
      const wide = widths.length ? widths[Math.min(widths.length - 1, Math.round((widths.length - 1) * 0.75))] : 0;
      fills.push(laneWidth > 1 ? wide / laneWidth : 0);
    }
    // 被插图占住的栏只有零星几行（图内文字），不能因为「这一栏的行不够满栏宽」
    // 就把整页退回单栏——那样标题、图注、正文会被按同一个 y 拼在一起。
    // 只有「行不少、却几乎都不是满栏宽」的栏才可疑（封面表单、目录页）。
    const suspect = fills.some(
      (fill, lane) => counts[lane] >= lines.length * 0.2 && fill < 0.35
    );
    if (suspect) {
      return null;
    }

    return { gutters: kept, centers: bounds, count: kept.length + 1 };
  }

  // 表格里的点线（"......"、"———"）是独立的一格，既不是字，也不该拼进行文本。
  const PDF_DOTTED_CELL = /^[.·•…\-_—–]{2,}$/;

  // 章节标题（尤其 "REFERENCES AND NOTES"）不能并进表格：一旦加了 " | "，
  // 整块就匹配不上章节词，目录里会丢掉这一节。作者行常常和 Abstract 落在
  // 同一基线上（首页作者信息被 PDF 拆成「名字 / 上标 / 逗号」几块），
  // 所以这几类固定章节名要单独挡一下。
  const PDF_TABLE_HEADING_LIKE = /^(?:\d+(?:\.\d+)*\.?\s+)?(?:abstract|introduction|background|objectives?|aims?|methods?|materials?(?:\s+and\s+methods)?|results?|discussion|conclusions?|references?(?:\s+and\s+notes)?|bibliography|literature cited|works cited|acknowledge?ments?|declarations?|additional information|funding|author contributions?|data availability(?:\s+statement)?|ethics(?:\s+statement)?|conflicts? of interest|competing interests|supporting information|supplementary material|generative ai statement)(?:[\s:(].*)?$/i;

  // 一格内容是数字为主，还是像句子。表格的格子几乎都是数字、括号百分比，
  // 正文句子不会——这是「点线表」和「无点线表」都能用的一条判据。
  function pdfTableCellDensity(text) {
    const chars = String(text || "").replace(/\s+/g, "");
    if (!chars) return 0;
    return chars.replace(/[^\d]/g, "").length / chars.length;
  }

  // 表格的行在 PDF 里本来就是「几个格子横排在同一基线上」。递归分栏会把这些
  // 格子当成不同栏的正文，一张表被拆成左右两半（左半表全部行、右半表全部行），
  // 或者一页表切出上百块。这里先把同一基线上的格子拼回一行（"a | b | c"），
  // 再交给后面的流程——横跨栏缝的一行会被当成通栏行，表格区于是按 y 读，
  // 不再按栏读。点线表和无点线表走的是同一条路：不看点线，只看并排与内容。
  function mergePdfTableRows(lines) {
    if (lines.length < 10) return lines;
    const bodySize = median(lines.map((line) => line.height || 0)) || 10;
    const boxes = lines.map(pdfLineSpan);
    const minX = Math.min(...boxes.map((box) => box.left));
    const maxX = Math.max(...boxes.map((box) => box.right));
    const span = Math.max(1, maxX - minX);
    if (span < 120) return lines;

    const tolerance = Math.max(2.4, bodySize * 0.55);
    const bands = [];
    for (const line of [...lines].sort((left, right) => right.y - left.y)) {
      const band = bands[bands.length - 1];
      if (band && Math.abs(band.y - line.y) <= tolerance) band.items.push(line);
      else bands.push({ y: line.y, items: [line] });
    }

    const rows = bands.map((band) => {
      const cells = band.items
        .filter((line) => !PDF_DOTTED_CELL.test(String(line.text || "").trim()))
        .filter((line) => String(line.text || "").trim())
        .sort((left, right) => pdfLineSpan(left).left - pdfLineSpan(right).left);
      const text = cells.map((line) => String(line.text || "").trim()).join(" ");
      const cellBoxes = cells.map(pdfLineSpan);
      const widths = cellBoxes.map((box) => box.right - box.left);
      const longCells = cells.filter((line) => String(line.text || "").trim().length > 40).length;
      const headingLike = cells.some((line) => {
        const cell = String(line.text || "").trim();
        return cell.length <= 40 && PDF_TABLE_HEADING_LIKE.test(cell);
      });
      // 同一基线上字号差一大截：一边是标题（或正文），一边是表格小字。
      // 那不是一行格子——标题被并进表格行就丢了（Lu 的 "Nonlinear target-volume…"）。
      const cellHeights = cells.map((line) => line.height || 0);
      const tall = cellHeights.length ? Math.max(...cellHeights) : 0;
      const short = cellHeights.length ? Math.min(...cellHeights) : 0;
      const bigCell = tall >= bodySize * 1.15 && short > 0 && tall / short >= 1.3;
      const plainRow = headingLike || bigCell;
      // 「像格子」：一行里数字密密麻麻；或者两格以上、每格都远窄于版心且都很短。
      // 三栏正文也是三块并排，但每块都是一整句、字数远超 40，靠「每块都短」
      // 就排除掉了。等宽的表格列（列宽一样）也算：三格以上就不用再要求列宽参差。
      const variance = widths.length > 1 ? Math.max(...widths) / Math.max(1, Math.min(...widths)) : 1;
      // 表头的第二行没有数据：`(n=515) | (n=193) | (n=322)` 的样本量，
      // 或者 `1 2` 这样的上标编号。按数字密度算它们会被当成数据行，
      // 把上下两行表头切成两块（Walton 第 7 页、Yusuf 第 6 页）。
      const headerFragment = cells.length > 0 && cells.every((line) => {
        const cell = String(line.text || "").trim();
        return /^\(\s*n\s*=\s*[\d,]+[^)]*\)$/i.test(cell) || /^\d{1,2}[\s*†‡§]*$/.test(cell);
      });
      // 正文换行的收尾与表格格子不一样：断词连字符、逗号分号、没写完的运算符。
      // 三栏页里同一基线上每栏各一截，几何上和三格表一模一样（都是「三块并排、都窄」），
      // 只能靠收尾判——不判的话正文会被并成「1.42 × 10−22 | for all migraine; …」
      // （Anttila 第 6 页）。
      // 不把「以 of / the 结尾」算进来：参考文献每条换行都停在这儿，一算就整页不合并，
      // 编号和正文被拆开，编号随后被当噪声丢掉（McCauley 第 9 页少了 70–111 的序号）。
      const prose = cells.some((line) => {
        const cell = String(line.text || "").trim();
        if (cell.length < 20) return false;
        // 参考文献条目不算正文：它们每条都带序号、都以逗号收尾，按正文判会整页不合并，
        // 三栏的条目顺序会被按栏读打乱（McCauley 第 9 页的 70–111 号）。
        if (/^\d+[.)]\s/.test(cell) || /\bdoi:|\bpmid:/.test(cell)) return false;
        return /[a-z]-$/.test(cell) || /[,;]$/.test(cell) || /[×+=÷−/]$/.test(cell);
      });
      return {
        band,
        cells,
        headingLike,
        plainRow,
        headerFragment,
        prose,
        dense: !plainRow && !headerFragment && pdfTableCellDensity(text) >= 0.18,
        narrow: cells.length >= 2 &&
          widths.every((width) => width < span * 0.45) &&
          longCells === 0 &&
          (variance >= 1.5 || cells.length >= 3 || cells.some((line) => pdfTableCellDensity(line.text) >= 0.18)),
        width: cellBoxes.length
          ? Math.max(...cellBoxes.map((box) => box.right)) -
            Math.min(...cellBoxes.map((box) => box.left))
          : 0
      };
    });
    for (const row of rows) row.seed = row.cells.length > 0 && !row.prose && (row.dense || row.narrow);
    // 只有「并排的格子」才算表格的种子。单格的行哪怕数字再多也不认：论文正文里
    // 「62.3%（38/61）」这样的行到处都是，一行一块会把整段正文拆成一行一块。
    // 双栏页左右两栏的正文行常常正好落在同一基线上，两块各占半页、中间是栏缝——
    // 那不是并排的格子，不认。
    // 再加一条：格子的左边界得在别的行里重复出现（真的成列）。作者行、单位行也会
    // 被 PDF 拆成「名字 / 上标 / 逗号」几块，短、窄、参差，看着像表格，但它们只在
    // 一行里出现，没有列。
    const alignTolerance = Math.max(1.6, bodySize * 1.4);
    const seedRows = rows.filter((row) => row.cells.length >= 2 && row.seed && !row.plainRow);
    const leftsOf = (row) => row.cells.map((line) => pdfLineSpan(line).left);
    // 真的「成列」的左边界：同一条 x 上至少两行都有窄格。宽格（整栏正文）不算，
    // 否则右栏正文一堆行都是同一个左边，会被当成表格的一列。
    const columnVotes = new Map();
    const voteKey = (left) => Math.round(left / alignTolerance);
    for (const row of seedRows) {
      for (const cell of row.cells) {
        const box = pdfLineSpan(cell);
        if (box.right - box.left >= span * 0.35) continue;
        const key = voteKey(box.left);
        columnVotes.set(key, (columnVotes.get(key) || 0) + 1);
      }
    }
    const columnKeys = new Set(
      [...columnVotes.entries()].filter(([, count]) => count >= 2).map(([key]) => key)
    );
    const inColumn = (cell) => columnKeys.has(voteKey(pdfLineSpan(cell).left));
    for (const row of rows) row.core = false;
    for (const row of seedRows) {
      const own = leftsOf(row);
      const twoColumnText = row.cells.length === 2 && row.cells.some((line) => {
        const box = pdfLineSpan(line);
        return box.right - box.left >= span * 0.4;
      });
      if (twoColumnText) continue;
      // 一行格子里只要有一格不在列上（旁边那一栏的正文正好同基线），这一带就不能
      // 当表格行合并——否则那一栏的正文和标题会被拼进表格（Lu 第 4 页）。
      if (!row.cells.every(inColumn)) continue;
      // 格子里出现以句号收尾的长句，说明那是旁边一栏的正文被同基线带上来了
      const sentenceCell = row.cells.some((cell) => {
        const text = String(cell.text || "").trim();
        return text.length > 25 && /[.;]$/.test(text);
      });
      if (sentenceCell) continue;
      const aligned = seedRows.some((other) => {
        if (other === row) return false;
        const theirs = leftsOf(other);
        return own.filter((x) => theirs.some((y) => Math.abs(x - y) <= alignTolerance)).length >= 2;
      });
      row.core = aligned;
    }

    // 表格区里还有几行不是「数字格」：表头、分组标题、总计行。它们紧挨着种子，
    // 本身短、窄、不带句末标点——按这个认，不按距离往外扩：正文段落的第一行
    // 也短也宽，一旦被吞成表格行，整页正文都会被拆成一行一块。
    const rowSpan = (row) => {
      const boxes = row.cells.map(pdfLineSpan);
      return boxes.length
        ? { left: Math.min(...boxes.map((box) => box.left)), right: Math.max(...boxes.map((box) => box.right)) }
        : null;
    };
    const isCaption = (row) => {
      if (row.plainRow) return false;
      const text = row.cells.map((line) => String(line.text || "").trim()).join(" ").trim();
      if (!text || text.length > 60) return false;
      if (row.width > span * 0.55) return false;
      return !/[.;:]$/.test(text);
    };
    const inTable = new Array(rows.length).fill(false);
    for (let index = 0; index < rows.length; index += 1) inTable[index] = Boolean(rows[index].core);
    // 两遍：第二遍才看得到第一遍刚认进来的那一行（"Age group" 要借 "(years)" 的外框）。
    for (let pass = 0; pass < 2; pass += 1) {
      let changed = false;
      for (let index = 0; index < rows.length; index += 1) {
        if (inTable[index] || !isCaption(rows[index])) continue;
        const own = rowSpan(rows[index]);
        const touches = (neighbor) => {
          const other = neighbor && rowSpan(neighbor);
          return Boolean(other) && own.right > other.left - 1 && own.left < other.right + 1;
        };
        // 还得和表格横向重叠：右栏正文、折行标题的 left 落在表格外面，
        // 它们只是碰巧和表格某一行同基线，不能算表头（Lu 第 4 页）。
        const above = index > 0 && inTable[index - 1] && rows[index - 1].core && touches(rows[index - 1]);
        const below = index < rows.length - 1 && inTable[index + 1] && rows[index + 1].core &&
          touches(rows[index + 1]);
        // 一种例外：表头第一列的组名被单独抬高几像素（"Age group" 在 "(years)" 上方，
        // 右边几格在下一行）。它和紧邻那一行横向不重叠，却正好落在表格区左边界上，
        // 按「附近表格行的外框」再认一次。只对单格行网开一面：多格的图注/正文仍要求
        // 与表格严格横向重叠（Lu 第 4 页的折行标题就是这么挡住的）。
        const regionOf = (center) => {
          let left = Infinity;
          let right = -Infinity;
          for (let k = -2; k <= 2; k += 1) {
            const other = rows[center + k];
            if (center + k === index || !other || !inTable[center + k] || !other.cells.length) continue;
            if (Math.abs(other.band.y - rows[index].band.y) > bodySize * 2.2) continue;
            const box = rowSpan(other);
            if (!box) continue;
            left = Math.min(left, box.left);
            right = Math.max(right, box.right);
          }
          return left === Infinity ? null : { left, right };
        };
        const inRegion = (region) => Boolean(region) &&
          own.right > region.left - 2 && own.left < region.right + 2;
        const lone = rows[index].cells.length === 1;
        const nearAbove = index > 0 && inTable[index - 1] ? regionOf(index - 1) : null;
        const nearBelow = index < rows.length - 1 && inTable[index + 1] ? regionOf(index + 1) : null;
        if (above || below || (lone && (inRegion(nearAbove) || inRegion(nearBelow)))) {
          inTable[index] = true;
          changed = true;
        }
      }
      if (!changed) break;
    }

    if (!inTable.some(Boolean)) return lines;

    // 跨行格子：一个格子折成两三行时，多出来的那几行分居数字行上下、横向居中对齐。
    // 它们是同一格，不是两条独立的行——不并回去，「B-cell NHL, DLBCL NOS, /
    // 1 | 10.58 | … / BCL, PMBC…」会被拆成三块（Yusuf 第 6 页的 ICANS 表）。
    // 只认「上下各一行、单格、中心对齐、短且不带句末标点」，分组标题（"CRS"）
    // 没有成对的另一半，不会被误吞。
    const consumedRows = new Set();
    const cellCenter = (line) => {
      const box = pdfLineSpan(line);
      return (box.left + box.right) / 2;
    };
    const continuationLine = (line) => {
      const text = String(line.text || "").trim();
      return text.length > 0 && text.length < 40 && !/[.;:!?]$/.test(text);
    };
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (!inTable[index] || row.cells.length < 2 || consumedRows.has(index)) continue;
      const above = rows[index - 1];
      const below = rows[index + 1];
      if (!above || !below || above.cells.length !== 1 || below.cells.length !== 1) continue;
      if (consumedRows.has(index - 1) || consumedRows.has(index + 1)) continue;
      if (!continuationLine(above.cells[0]) || !continuationLine(below.cells[0])) continue;
      if (Math.abs(cellCenter(above.cells[0]) - cellCenter(below.cells[0])) > bodySize * 0.5) continue;
      // 折行那几行是同一格：给它们一个共同的桶（左边第一格的 x），
      // 拼接时用空格而不是 " | "，读出来是 "B-cell NHL, DLBCL NOS, BCL, PMBC…"。
      const anchor = Math.min(
        pdfLineSpan(above.cells[0]).left,
        pdfLineSpan(below.cells[0]).left
      );
      above.cells[0].__pdfCellAnchor = anchor;
      below.cells[0].__pdfCellAnchor = anchor;
      row.cells = [...row.cells, above.cells[0], below.cells[0]];
      consumedRows.add(index - 1);
      consumedRows.add(index + 1);
    }

    // 表格区里按「行组」输出：连续的非数字带（跨两行的表头、分组标题）并成一组，
    // 数字带各自一组。组内按「列」分桶、桶内自上而下拼接——表头折成两行时
    // 「Age group」与「(years)」接成「Age group (years)」，不会被拆成两块。
    const output = [];
    let group = null;
    const flushGroup = () => {
      if (!group) return;
      const cells = group.rows.flatMap((row) => row.cells);
      const buckets = [];
      for (const cell of [...cells].sort(
        (left, right) => pdfLineSpan(left).left - pdfLineSpan(right).left
      )) {
        const left = Number.isFinite(cell.__pdfCellAnchor)
          ? cell.__pdfCellAnchor
          : pdfLineSpan(cell).left;
        const bucket = buckets[buckets.length - 1];
        if (bucket && Math.abs(bucket.left - left) <= bodySize * 1.2) {
          bucket.cells.push(cell);
        } else {
          buckets.push({ left, cells: [cell] });
        }
      }
      const columns = buckets
        .map((bucket) => bucket.cells
          .sort((left, right) => right.y - left.y)
          .map((cell) => String(cell.text || "").trim())
          .filter(Boolean)
          .join(" "))
        .filter(Boolean);
      const text = columns.join(" | ");
      if (text) {
        const items = cells.flatMap((cell) => cell.items || []);
        output.push({
          ...cells[0],
          y: Math.max(...group.rows.map((row) => row.band.y)),
          height: median(cells.map((cell) => cell.height || 0)) || cells[0].height,
          items,
          text,
          bold: cells.every((cell) => cell.bold),
          __pdfTableRow: true,
          __nc: cells.length
        });
      }
      group = null;
    };
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (consumedRows.has(index)) continue;
      if (!inTable[index] || !row.cells.length) {
        // 没被并进表格的带原样返回（点线格子也留着，交给后面的噪声判断）
        flushGroup();
        output.push(...row.band.items);
        continue;
      }
      if (group && !row.dense && !group.dense) {
        group.rows.push(row);
        continue;
      }
      flushGroup();
      group = { dense: row.dense, rows: [row] };
    }
    flushGroup();
    return output.sort((left, right) => right.y - left.y);
  }

  // 一行到底该「单独成块」还是「可以跟上下行并段」：
  // - mergePdfTableRows 产出的整行（__nc）是表格真行，一格都不能并；
  // - 老的行级标记 markPdfTableRows 只用来保护文献序号（"8. T. Mai…"），
  //   长句（图注、被图区糊住的正文）照常合并，否则图注会被拆成一行一块。
  function isHardPdfTableRow(line) {
    if (!line || !line.__pdfTableRow) return false;
    if (line.__nc) return true;
    const text = String(line.text || "").trim();
    return text.length < 60 || /^\d+[.)]\s/.test(text);
  }

  // 一页的阅读顺序：先按栏缝切栏，栏内再按大空白切段，最后逐段从上到下。
  // 只拿「整页最宽的一条缝」分栏时，被宽图或跨两栏的摘要挡住的那条缝找不到，
  // 那一栏的正文就会和左边一栏按同一个 y 交错拼进同一行（「…for label patients.
  // Specifically, for patients…」）。改成逐层递归：每一层只看自己这块里的空白，
  // 跨栏的宽行用来分隔上下两块，不再参与排序。
  function orderPdfRegion(lines, depth, found) {
    const plain = (list) => [...list].sort((a, b) => b.y - a.y || a.left - b.left);
    const decorated = lines
      .map((line) => {
        const { left, right } = pdfLineSpan(line);
        return { ...line, left, right, center: (left + right) / 2 };
      });
    if (decorated.length < 3 || depth > 4) return plain(decorated);

    const layout = detectPdfGutters(decorated);
    if (layout && layout.gutters && layout.gutters.length) {
      const gutters = layout.gutters;
      for (const gutter of gutters) found.push(gutter);
      const isWide = (line) => gutters.some(
        (gutter) => line.left < gutter.left - 2 && line.right > gutter.right + 2
      );
      const laneOf = (line) => {
        let index = 0;
        while (index < gutters.length && line.center >= gutters[index].center) index += 1;
        return index;
      };
      const wides = decorated.filter(isWide);
      if (!wides.length) {
        const lanes = Array.from({ length: gutters.length + 1 }, () => []);
        for (const line of decorated) lanes[laneOf(line)].push(line);
        return lanes.flatMap((lane) => orderPdfRegion(lane, depth + 1, found));
      }
      // 这一层有跨栏的行（通栏图注、跨两栏的摘要）：退回「按带读」的老办法，
      // 跨栏行把两侧正文隔开。不往栏里递归——跨栏行的纵向范围里还夹着别的栏的行，
      // 递归时既可能被两次收进来（整段重复），也可能一次都没收（整段丢掉）。
      return orderPdfSegment(decorated, layout);
    }

    // 没有栏缝：在最大的横向空白处切开，上下各自递归。纯单栏页切出来的顺序
    // 与「整块按 y 从上到下」相同，只是让上半页有机会再单独找栏缝。
    if (decorated.length >= 8) {
      const sorted = plain(decorated);
      const bodyHeight = median(decorated.map((line) => line.height || 0)) || 10;
      const minGap = Math.max(bodyHeight * 1.6, 14);
      let cut = -1;
      let best = 0;
      for (let index = 1; index < sorted.length; index += 1) {
        const gap = sorted[index - 1].y - sorted[index].y;
        if (gap >= minGap && gap > best) {
          best = gap;
          cut = index;
        }
      }
      if (cut > 0) {
        return [
          ...orderPdfRegion(sorted.slice(0, cut), depth + 1, found),
          ...orderPdfRegion(sorted.slice(cut), depth + 1, found)
        ];
      }
    }
    return plain(decorated);
  }

  // 用本页递归里找到的全部栏缝统一标栏位：跨缝的行是 "wide"，其余记第几栏。
  // 同一个栏缝在不同区域里测得会差几 pt，按中心距合并成一条。
  function labelPdfColumns(lines, gutters) {
    const merged = [];
    for (const gutter of [...gutters].sort((left, right) => left.center - right.center)) {
      const last = merged[merged.length - 1];
      const slack = Math.max(6, gutter.right - gutter.left);
      if (last && Math.abs(last.center - gutter.center) < slack) {
        last.left = Math.min(last.left, gutter.left);
        last.right = Math.max(last.right, gutter.right);
        last.center = (last.left + last.right) / 2;
        continue;
      }
      merged.push({ ...gutter });
    }
    return lines.map((line) => {
      const { left, right } = pdfLineSpan(line);
      const wide = !merged.length || merged.some(
        (gutter) => left < gutter.left - 2 && right > gutter.right + 2
      );
      if (wide) return { ...line, left, right, column: "wide" };
      const center = (left + right) / 2;
      let lane = 0;
      while (lane < merged.length && center >= merged[lane].center) lane += 1;
      return { ...line, left, right, column: `c${lane}` };
    });
  }

  // 栏位用 "c0"/"c1"/"c2" 表示，跨过任意一条栏缝的块是 "wide"。
  function orderPdfSegment(lines, layout) {
    if (!layout) return lines.map((line) => ({ ...line, column: "wide" }));
    const eps = 2;
    const gutters = layout.gutters || [];
    const decorated = lines.map((line) => {
      const { left, right } = pdfLineSpan(line);
      const wide = gutters.some(
        (gutter) => left < gutter.left - eps && right > gutter.right + eps
      );
      let column = "wide";
      if (!wide) {
        const center = (left + right) / 2;
        let lane = 0;
        while (lane < gutters.length && center >= gutters[lane].center) lane += 1;
        column = `c${lane}`;
      }
      return { ...line, left, right, column };
    });
    const tolerance = Math.max(2.2, median(lines.map((line) => line.height)) * 0.42) * 1.6;
    const bands = [];
    for (const line of [...decorated].sort((left, right) => right.y - left.y)) {
      const band = bands[bands.length - 1];
      if (!band || Math.abs(band.y - line.y) > tolerance) {
        bands.push({ y: line.y, lines: [line] });
      } else {
        band.lines.push(line);
      }
    }

    const ordered = [];
    const laneCount = gutters.length + 1;
    let lanes = Array.from({ length: laneCount }, () => []);
    const laneOf = (line) => {
      const index = Number(String(line.column).slice(1));
      return Number.isFinite(index) && index >= 0 && index < laneCount ? index : 0;
    };
    const flushColumns = () => {
      for (const lane of lanes) lane.sort((a, b) => b.y - a.y || a.left - b.left);
      for (const lane of lanes) ordered.push(...lane);
      lanes = Array.from({ length: laneCount }, () => []);
    };
    for (const band of bands) {
      const wides = band.lines
        .filter((line) => line.column === "wide")
        .sort((left, right) => left.left - right.left);
      const columns = band.lines.filter((line) => line.column !== "wide");
      if (wides.length) {
        flushColumns();
        ordered.push(...wides, ...columns.sort((left, right) => left.left - right.left));
      } else {
        for (const line of columns) lanes[laneOf(line)].push(line);
      }
    }
    flushColumns();
    return ordered;
  }

  // 页眉页脚会跟着正文一起被翻译成「Mahmoodpour et al. 10.3389/...」这种句子。
  // 只认最外侧的一条窄带，且要求是短行，避免把贴边的正文误删。
  function isPdfMarginLine(line, pageWidth, pageHeight) {
    if (!pageHeight) return false;
    const inHeader = line.y > pageHeight * 0.945;
    const inFooter = line.y < pageHeight * 0.055;
    if (!inHeader && !inFooter) return false;
    const { left, right } = pdfLineSpan(line);
    return line.text.length <= 90 && right - left < pageWidth * 0.7;
  }

  // 期刊首页那一块「模板信息」：侧栏的 EDITED BY / CITATION、页脚的版权声明、
  // 底部的收稿日期与作者单位。它们字号比正文小、行比正文短、左边对齐成一列，
  // 译出来是一串机构名和人名，没有一句能读。认出来就整块跳过。
  const PDF_FRONT_MATTER_LABELS = /^(doi\b|https?:\/\/(dx\.)?doi\.org|received\s*[:：]|revised\s*[:：]|accepted\s*[:：]|published(\s+online)?\s*[:：]|submitted\s*[:：]|approved\s*[:：]|cite this\b|check for updates\b|corresponding author\b|keywords?\b|copyright\b|©|licen[cs]e[ds]?\b|open access\b|edited by\b|reviewed by\b|specialty section\b|article type\b|funding\b|competing interests?\b|conflicts? of interest\b|author contributions?\b|data availability\b|supplementary\b|abbreviations?\b|academic editor\b|associate editor\b|handling editor\b|收稿日期|修回日期|录用日期|基金项目|作者简介|通信作者|通讯作者|中图分类号|文献标识码|文章编号)/i;
  const PDF_ARTICLE_TYPES = /^(original research|research article|research|review|mini-?review|short communication|brief communication|letter|letters|perspective|editorial|comment|correspondence|article|protocol|case report|technical note|rapid communication)$/i;
  // 「关键词：xxx」这种「标签 + 内容」在版式里是两行。标签那行字号特别小，
  // 首页模板清理会把它当元数据删掉，只剩一串没头没尾的词。所以先把它接回去。
  const PDF_CONTENT_LABEL = /^(key\s*-?\s*words?|关键词|关键字)\s*[:：]?$/i;
  // 出版社水印：整行只有下载来源、网址或「on 某月某日, 某年」，且每页都重复。
  // 必须整行匹配——正文里也会出现日期，那不是水印。
  // 同一块水印会被按栏重复印几次，拼成一行就是「Downloaded fromDownloaded from…」，
  // 所以重复部分要能吃掉。
  const PDF_WATERMARK_LINE = /^(?:(?:downloaded from|this article (?:is|has been|was) (?:downloaded|cited|viewed)|terms of use)[\s]*)+$|^https?:\/\/(?:www\.)?(?:science|sciencemag|nature|jamanetwork|bmj|nejm|cell|thelancet|pnas|frontiersin|plos|springer|wiley|tandfonline|sciencedirect|ieee)\b\S*$|^on (?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2}, \d{4}$/i;
  const PDF_CAPTION_START = /^(fig(ure)?\.?|table|scheme|chart|box|plate|图|表|附图|附表)\s*\d/i;

  function pdfFrontMatterLines(lines, pageWidth, pageHeight, pageNumber) {
    const dropped = new Set();
    // 只在首页做。第 2 页起是正文与插图，图注的字号与元数据一样小，
    // 在那里动手会误删图注。
    if (pageNumber !== 1) return dropped;
    if (lines.length < 12 || !pageWidth || !pageHeight) return dropped;
    // 横向页面是幻灯片或折页，没有「正文」这回事，一律不动
    if (pageWidth >= pageHeight) return dropped;

    // 正文字号取「够长的行」的上四分位：标题会把中位数拉高，短行会把中位数拉低。
    // 长行太少说明这一页不是文章页（封面、幻灯片），估出来的「正文」是不可信的。
    const longLines = lines.filter((line) => line.text.length >= 45);
    if (longLines.length < 8) return dropped;
    const heights = longLines.map((line) => line.height).filter(Number.isFinite).sort((a, b) => a - b);
    const bodyHeight = heights.length
      ? heights[Math.min(heights.length - 1, Math.round((heights.length - 1) * 0.75))]
      : 10;

    const boxes = lines.map((line) => ({ line, ...pdfLineSpan(line) }));
    const contentLeft = Math.min(...boxes.map((box) => box.left));
    const contentRight = Math.max(...boxes.map((box) => box.right));
    const contentWidth = Math.max(1, contentRight - contentLeft);

    // 作者单位常常压成一行：「…Boston, MA, USA.2Department of…」——
    // 正文不会在句号后紧跟数字再接大写字母，这个特征很干净。
    const affiliationPattern = /\.\s*\d{1,2}[A-Z]/g;
    for (const box of boxes) {
      if (box.line.height > bodyHeight * 0.95 || box.line.text.length < 40) continue;
      if ((box.line.text.match(affiliationPattern) || []).length >= 2) {
        dropped.add(box.line);
      }
    }

    // 首页最底下那条窄带里，比正文小的字就是脚注/单位/版权——
    // 这里不管宽度，因为单位常排成三栏，一行横跨整页。
    const footnoteTop = pageHeight * 0.1;
    for (const box of boxes) {
      if (box.line.y >= footnoteTop) continue;
      if (box.line.height > bodyHeight * 0.87) continue;
      if (PDF_CAPTION_START.test(box.line.text.trim())) continue;
      dropped.add(box.line);
    }

    const candidates = [];
    for (const box of boxes) {
      const text = box.line.text.trim();
      if (!text || text.length > 150) continue;
      if (PDF_CAPTION_START.test(text)) continue;
      // 关键词标签后面跟着正文要保留的词，删了它那行就成了没头没尾的字
      if (PDF_CONTENT_LABEL.test(text)) continue;
      const width = box.right - box.left;
      if (width > contentWidth * 0.62) continue;
      const labelled =
        PDF_FRONT_MATTER_LABELS.test(text) || PDF_ARTICLE_TYPES.test(text);
      if (box.line.height > bodyHeight * 0.87 && !labelled) continue;
      candidates.push({ ...box, labelled });
    }
    if (candidates.length < 3) return dropped;

    // 同一条 y 上有好几块候选并排 —— 那是表格单元格，不是元数据
    const bandTolerance = Math.max(2.2, bodyHeight * 0.5);
    const bands = [];
    for (const candidate of [...candidates].sort((a, b) => b.line.y - a.line.y)) {
      const band = bands[bands.length - 1];
      if (!band || Math.abs(band.y - candidate.line.y) > bandTolerance) {
        bands.push({ y: candidate.line.y, items: [candidate] });
      } else {
        band.items.push(candidate);
      }
    }
    const soloBands = bands.filter((band) => band.items.length === 1).length;
    if (soloBands / bands.length < 0.55) return dropped;

    // 先按左边距聚成「列」，再在列内按纵向断开。侧栏元数据会和正文段落交错，
    // 逐行往后接会把同一列切成一堆碎片。
    const columns = [];
    for (const candidate of [...candidates].sort((a, b) => a.left - b.left)) {
      let column = columns.find((item) => Math.abs(item.left - candidate.left) <= bodyHeight * 1.6);
      if (!column) {
        column = { left: candidate.left, items: [] };
        columns.push(column);
      }
      column.items.push(candidate);
    }
    const runs = [];
    for (const column of columns) {
      let run = null;
      for (const candidate of [...column.items].sort((a, b) => b.line.y - a.line.y)) {
        if (run && run.previousY - candidate.line.y <= bodyHeight * 2.6) {
          run.items.push(candidate);
          run.previousY = candidate.line.y;
        } else {
          run = { items: [candidate], previousY: candidate.line.y };
          runs.push(run);
        }
      }
    }

    for (const run of runs) {
      const labelled = run.items.some((item) => item.labelled);
      const width =
        Math.max(...run.items.map((item) => item.right)) -
        Math.min(...run.items.map((item) => item.left));
      const accept =
        run.items.length >= 3 ||
        (run.items.length >= 2 && labelled) ||
        (run.items.length === 1 && labelled && width < contentWidth * 0.35);
      if (accept) run.items.forEach((item) => dropped.add(item.line));
    }

    // 作者名后的上标（1、2、*、†）紧贴元数据块，一并清掉
    const markers = [];
    for (const candidate of candidates) {
      if (dropped.has(candidate.line)) continue;
      if (!/^[\d*\u2020\u2021\u00a7\s,\u2013-]{1,6}$/.test(candidate.line.text.trim())) continue;
      if (candidate.line.height > bodyHeight * 0.8) continue;
      for (const line of dropped) {
        if (Math.abs(line.y - candidate.line.y) <= bodyHeight * 1.6) {
          markers.push(candidate.line);
          break;
        }
      }
    }
    markers.forEach((line) => dropped.add(line));
    return dropped;
  }

  function orderPdfLines(lines, pageWidth = 0, pageHeight = 0, pageNumber = 0) {
    if (lines.length < 4) return lines;
    const margin = pageHeight
      ? lines.filter((line) => !isPdfMarginLine(line, pageWidth, pageHeight))
      : lines;
    const pool = margin.length >= 4 ? margin : lines;
    const frontMatter = pdfFrontMatterLines(pool, pageWidth, pageHeight, pageNumber);
    const body = (frontMatter.size
      ? pool.filter((line) => !frontMatter.has(line))
      : pool)
      // 出版社的水印在每一页都印一遍（"Downloaded from" + 网址 + "on February 12,
      // 2020"）。三栏页里它正好落在栏与栏之间，被当成正文续行拼进句子中间，
      // 读出来是「…a useful framework through http://science.sciencemag.org/
      // which to understand…」。整行匹配才删，正文里的日期不会碰到。
      .filter((line) => !PDF_WATERMARK_LINE.test(String(line.text || "").trim()));
    // 整页几乎都是模板信息时，剩下几行（标题、副标题）不能被一起丢掉
    if (body.length < 4) {
      return frontMatter.size ? [...body].sort((a, b) => b.y - a.y) : body;
    }
    const ordered = [];
    const guttersFound = [];
    // 表格先按行拼回来，再分栏：格子不再被当成两栏正文拆成左右两半。
    // 拼过的行横跨栏缝，递归分栏会把这一层当成「有跨栏行」而按 y 读，
    // 表格区于是保持一行一行往下走。
    const rows = mergePdfTableRows(body);
    for (const segment of splitPdfSegments(rows)) {
      ordered.push(...orderPdfRegion(segment, 0, guttersFound));
    }
    return labelPdfColumns(ordered, guttersFound);
  }

  // 同一页上并排的两段文字（左右各一个图注、图区把栏缝糊住所以没分出栏）：
  // 按 y 排会读成「左1 右1 左2 右2」，两段话被搅成一团（Sepers 第 3 页的
  // Fig. 1 与 Fig. 2 图注）。这里把「同一基线上各自成列、左边界反复出现」的
  // 连续几行按列重排：先读完左边一整段，再读右边一整段。
  // 只认「左边界在别处也出现」的两段——一行折成左右两截时，右截的起点随
  // 排版位置乱跑，不会成列，不会被误重排（Vassar 第 4 页的图注）。
  function pdfRegroupParallelLanes(lines, bodySize) {
    if (lines.length < 6) return lines;
    const tolerance = Math.max(1.6, bodySize * 0.35);
    const laneKey = (line) => Math.round(pdfLineSpan(line).left / Math.max(2, bodySize * 0.6));
    const votes = new Map();
    for (const line of lines) {
      const key = laneKey(line);
      votes.set(key, (votes.get(key) || 0) + 1);
    }
    const repeated = (line) => (votes.get(laneKey(line)) || 0) >= 3;
    const readBand = (from) => {
      const head = lines[from];
      const band = [head];
      let cursor = from + 1;
      while (cursor < lines.length && !isHardPdfTableRow(lines[cursor]) &&
        Math.abs(lines[cursor].y - head.y) <= tolerance) {
        band.push(lines[cursor]);
        cursor += 1;
      }
      return { band, next: cursor };
    };
    const out = [];
    let index = 0;
    while (index < lines.length) {
      const head = lines[index];
      if (isHardPdfTableRow(head)) {
        out.push(head);
        index += 1;
        continue;
      }
      const first = readBand(index);
      const band = first.band;
      const disjoint = band.every((line, at) => at === 0 ||
        pdfLineSpan(band[at - 1]).right <= pdfLineSpan(line).left + 2);
      const lanes = band.length >= 2 && disjoint && band.every(repeated);
      if (!lanes) {
        out.push(...band);
        index = first.next;
        continue;
      }
      const signature = band.map(laneKey).join(",");
      const groups = [band];
      let next = first.next;
      while (next < lines.length && !isHardPdfTableRow(lines[next])) {
        const more = readBand(next);
        if (more.band.length !== band.length) break;
        if (more.band.map(laneKey).join(",") !== signature) break;
        groups.push(more.band);
        next = more.next;
      }
      if (groups.length < 2) {
        out.push(...band);
        index = first.next;
        continue;
      }
      for (let lane = 0; lane < band.length; lane += 1) {
        for (const group of groups) out.push(group[lane]);
      }
      index = next;
    }
    return out;
  }

  function pdfLayoutBounds(lines) {
    if (!lines.length) return null;
    let left = Infinity;
    let right = -Infinity;
    let bottom = Infinity;
    let top = -Infinity;
    for (const line of lines) {
      const lineLeft = line.items.length
        ? Math.min(...line.items.map((item) => item.x))
        : 0;
      const lineRight = line.items.length
        ? Math.max(...line.items.map((item) => item.x + item.width))
        : 0;
      left = Math.min(left, lineLeft);
      right = Math.max(right, lineRight);
      bottom = Math.min(bottom, line.y - line.height * 0.2);
      top = Math.max(top, line.y + line.height * 0.86);
    }
    if (![left, right, bottom, top].every(Number.isFinite)) return null;
    return {
      x: left,
      y: bottom,
      width: Math.max(1, right - left),
      height: Math.max(1, top - bottom)
    };
  }

  function isPdfFormulaLine(line) {
    if (!line?.text || line.text.length > 180) return false;
    // 正文句子里也带等号、乘号（"rg = 0.26, P = 8.81 × 10−8"）。只数符号会把整段正文
    // 判成公式块——公式块不翻译，读者就丢掉一句话。四个以上英文词的行按正文走。
    const words = line.text.match(/[A-Za-z]{2,}/g) || [];
    if (words.length >= 4) return false;
    const math = line.text.match(/[=+−×÷∑∫√∞≈≠≤≥πθαβγλμσΦΔ∂∇]/g) || [];
    const startsAsEquation = /^[A-Za-z0-9_{}^()[\]|]+\s*=/.test(line.text.trim());
    return startsAsEquation ||
      (math.length >= 3 && math.length / Math.max(1, line.text.length) > 0.035);
  }

  // 按「字数」加权的行高中位数：谁的字多谁说了算。表格单元格、参考文献这些行数不少
  // 但每行只有几个字，用「每行等权」的中位数会把正文基准拉到 7pt，于是 9pt 的正文
  // 越过 1.28 倍线，整页正文都被判成标题（目录里几百条）。
  function weightMedianHeight(lines) {
    const buckets = new Map();
    for (const line of lines) {
      const key = Math.round(line.height * 10) / 10;
      const weight = Math.max(1, String(line.text || "").length);
      buckets.set(key, (buckets.get(key) || 0) + weight);
    }
    if (!buckets.size) return 0;
    const entries = [...buckets.entries()].sort((a, b) => a[0] - b[0]);
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    let acc = 0;
    for (const [height, weight] of entries) {
      acc += weight;
      if (acc >= total / 2) return height;
    }
    return entries[entries.length - 1][0];
  }

  // ── 通读全文，再定结构 ───────────────────────────────────────────────
  // 逐页判断只知道「这一页里谁大谁小」：表格表头比正文大一点就成了章节，跨页重复
  // 的页眉、参考文献条目、目录页的引导点也一样。所以先按文档顺序把每一行读一遍，
  // 得出正文字号、标题字号阶梯、编号文法、章节词表、表格行、重复行、参考文献起点，
  // 再回头给每一行定性。定性的结果写在行上（__pdfHeading），排版时只管照着用。
  const PDF_TOC_LEADER = /\.{4,}|…{2,}/;
  const PDF_CAPTION_LINE = /^(fig(?:ure)?s?\.?|table|scheme|chart|box|plate|map|equation|图|表|附图|附表|式)\s*[\dIVX一二三四五六七八九十]/i;
  const PDF_REFERENCE_HEAD = /^(references?(?:\s+and\s+notes)?|bibliography|literature cited|works cited|参考文献)$/;
  const PDF_POST_REFERENCE_HEAD = /^(appendix|appendices|supplementary|supplemental|acknowledg|author contributions?|funding|conflicts? of interest|data availability|ethics|附录|致谢|作者贡献|基金|利益冲突|数据可用性)/;
  // 期刊论文的章节名高度固定，这一张表基本能覆盖：认出它就等于拿到了一级章节。
  const PDF_SECTION_WORDS = new Set([
    "abstract", "summary", "introduction", "background", "related work", "literature review",
    "materials and methods", "methods", "method", "methodology", "materials", "subjects",
    "study design", "data collection", "statistical analysis", "results", "findings",
    "discussion", "conclusion", "conclusions", "concluding remarks", "limitations",
    "references", "bibliography", "literature cited", "acknowledgements", "acknowledgments",
    "acknowledgement", "acknowledgment", "appendix", "appendices", "supplementary material",
    "author contributions", "funding", "conflict of interest", "conflicts of interest",
    "data availability", "data availability statement", "code availability",
    "generative ai statement", "ethics statement",
    "摘要", "引言", "前言", "背景", "方法", "材料与方法", "结果", "讨论", "结论", "参考文献", "致谢", "附录"
  ]);

  // 这些是论文的「一级章节」。表里没列到的（Statistal analysis、Study design、
  // Data collection…）是被一级章节包住的下一层，没有编号时按二级算。
  const PDF_PRIMARY_SECTIONS = new Set([
    "abstract", "summary", "introduction", "background", "materials and methods",
    "methods", "methodology", "results", "discussion", "conclusion", "conclusions",
    "concluding remarks", "references", "bibliography", "literature cited",
    "acknowledgements", "acknowledgments", "acknowledgement", "acknowledgment",
    "appendix", "appendices", "supplementary material", "author contributions",
    "funding", "conflict of interest", "conflicts of interest", "data availability",
    "data availability statement", "code availability", "generative ai statement",
    "ethics statement",
    "摘要", "引言", "前言", "方法", "材料与方法", "结果", "讨论", "结论", "参考文献", "致谢", "附录"
  ]);

  // 去掉编号、引导点和标点，只留下「这一行说的是哪个章节」。
  function pdfSectionText(text) {
    return String(text || "")
      .replace(PDF_TOC_LEADER, " ")
      .replace(/^\s*(?:\d{1,2}(?:[.．]\d{1,2}){0,3}[.．、]?\s*|[IVX]{1,4}[.．]\s*|[A-Z][.．]\s+|[一二三四五六七八九十]{1,3}[、.．]\s*|（[一二三四五六七八九十]{1,3}）\s*)/, "")
      .replace(/^第[一二三四五六七八九十]{1,3}[章节部分]\s*/, "")
      .replace(/[:：.。]+$/, "")
      .replace(/[^A-Za-z\u4e00-\u9fff\s&+\-]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  // 编号深度即层级深度：「2」是一级，「2.3」是二级。三个条件缺一不可——
  // 数字后面必须有分隔（「97th percentile」不是编号），去掉编号后必须以大写或
  // 汉字起头（「44 years), mid-life…」是断行），纯数字编号的行还必须短。
  function pdfNumberingDepth(text) {
    const value = String(text || "").trim();
    if (!value || value.length > 90) return 0;
    const match = value.match(/^(\d{1,2}(?:[.．]\d{1,2}){0,3})(?:[.．、)]\s*|\s+)(?=[A-Za-z\u4e00-\u9fff])/);
    if (match) {
      const rest = value.slice(match[0].length).trim();
      if (!rest || !/^[A-Z\u4e00-\u9fff]/.test(rest)) return 0;
      const dotted = /[.．]/.test(match[1]);
      if (!dotted && value.length > 45) return 0;
      return Math.min(3, match[1].split(/[.．]/).length);
    }
    if (/^[IVX]{1,4}[.．]\s*[A-Z][a-z]/.test(value) && isHeadingPhrase(value)) return 1;
    if (/^[A-Z][.．]\s+[A-Z][a-z]/.test(value) && isHeadingPhrase(value)) return 1;
    if (/^[一二三四五六七八九十]{1,3}[、.．]/.test(value)) return 1;
    if (/^（[一二三四五六七八九十]{1,3}）/.test(value)) return 2;
    if (/^第[一二三四五六七八九十]{1,3}[章节部分]/.test(value)) return 1;
    return 0;
  }

  // 「A. Introduction」是字母编号，「J. Clin. Epidemiol. 56, 221–229 (2003).」是文献条目。
  // 区别在于后者带卷期页码，且不是一个短词组。
  function isHeadingPhrase(text) {
    const value = String(text || "").trim();
    if (value.length > 60) return false;
    if (/\d/.test(value)) return false;
    return value.split(/\s+/).length <= 8;
  }

  // 「R E S E A R C H」「S C I E N C E」这类刊头把字距拉得很开，拆开看每个词都是
  // 一个字母。正文里不会有这种行。
  function isPdfLetterspaced(text) {
    const tokens = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (tokens.length < 3) return false;
    const singles = tokens.filter((token) => token.length === 1).length;
    return singles / tokens.length >= 0.7;
  }

  // 「E. Trancik, Chi-Jen Yang, Ken Caldeira*」——三个以上逗号分开的人名，
  // 不管字号多大都不是章节标题。
  function looksLikeAuthorLine(text) {
    const value = String(text || "").trim();
    if (value.length > 120) return false;
    const parts = value
      .replace(/[*\u2020\u2021\u00a7\d]/g, "")
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length < 3) return false;
    const named = parts.filter(
      (part) => /^[A-Z][a-z]+(?:[- ][A-Z][a-z]+)?(?:\s+[A-Z]\.)?$/.test(part) || /^[A-Z]\.\s/.test(part)
    );
    return named.length >= parts.length - 1;
  }

  // 上标、脚注记号、表格分隔符常常单独占一行（"+"、"†"、"|"）。它们不该打断
  // 标题的接续，也不该在正文里单独成段。
  function isPdfNoiseLine(line) {
    const text = String(line?.text || "").trim();
    return Boolean(text) && text.length <= 2 && !/[\p{L}\p{N}]/u.test(text);
  }

  // 一行里的字可能大小不一：段首下沉的大写字母会把 line.height 撑到 60pt。
  // 按「字数」取中位字号，这行才算回了正文。
  function pdfLineSize(line) {
    const items = line.items || [];
    if (!items.length) return line.height;
    const buckets = new Map();
    let total = 0;
    for (const item of items) {
      const weight = Math.max(1, String(item.text || "").trim().length);
      const key = Math.round(item.height * 2) / 2;
      buckets.set(key, (buckets.get(key) || 0) + weight);
      total += weight;
    }
    let acc = 0;
    for (const [height, weight] of [...buckets.entries()].sort((left, right) => left[0] - right[0])) {
      acc += weight;
      if (acc >= total / 2) return height;
    }
    return line.height;
  }

  // 同一行 y 上并排好几块、且这些块的左边界在好几行里反复出现 —— 那是表格，
  // 不是章节。单栏页里的三格表、双栏页里横跨整行的表都吃这条。
  function markPdfTableRows(page, bodySize) {
    const lines = page.lines || [];
    const width = page.pageWidth || 0;
    if (lines.length < 6 || !width) return;
    const tolerance = Math.max(2.4, bodySize * 0.55);
    const bands = [];
    for (const line of [...lines].sort((left, right) => right.y - left.y)) {
      const band = bands[bands.length - 1];
      if (band && Math.abs(band.y - line.y) <= tolerance) band.items.push(line);
      else bands.push({ y: line.y, items: [line] });
    }
    for (const band of bands) {
      for (const line of band.items) {
        line.__pdfMates = band.items.filter((other) => other.column === line.column).length;
      }
    }
    const families = new Map();
    for (const band of bands) {
      if (band.items.length < 2) continue;
      // 不同栏里的两块是双栏正文，横向并排的才是表格
      if (new Set(band.items.map((line) => line.column)).size > 1) continue;
      const lefts = band.items
        .map((line) => pdfLineSpan(line).left)
        .sort((left, right) => left - right);
      const key = lefts.map((left) => Math.round((left / width) * 60)).join("|");
      const family = families.get(key) || { bands: [] };
      family.bands.push(band);
      families.set(key, family);
    }
    for (const family of families.values()) {
      const columns = family.bands[0].items.length;
      // 三格以上的表格位置一重复就是表；两格的要多重复几次才敢认
      const enough = columns >= 3 ? family.bands.length >= 2 : family.bands.length >= 3;
      if (!enough) continue;
      for (const band of family.bands) {
        for (const line of band.items) line.__pdfTableRow = true;
      }
    }
  }

  function buildPdfDocumentModel(pages) {
    const all = [];
    for (const page of pages) {
      for (const line of page.lines || []) {
        line.__pdfHeading = 0;
        line.__pdfIndex = all.length;
        line.__pdfSize = pdfLineSize(line);
        line.__pdfPage = page.pageNumber || 0;
        all.push(line);
      }
    }
    if (!all.length) return { bodySize: 10, lines: all };
    const bodySize = weightMedianHeight(
      all.map((line) => ({ height: line.__pdfSize, text: line.text }))
    ) || 10;

    // 行距：同一栏里「上一行基线 − 本行基线 − 字高」。段落内约 0.2 字高，
    // 章节标题上下各留将近一个字高。只作为辅助证据，不单独定标题。
    for (const page of pages) {
      const lines = page.lines || [];
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        const previous = lines[index - 1];
        const next = lines[index + 1];
        const sameColumn = (other) => Boolean(other) && other.column === line.column;
        line.__pdfGap = sameColumn(previous)
          ? Math.max(0, previous.y - line.y - line.height)
          : 999;
        line.__pdfGapNext = sameColumn(next)
          ? Math.max(0, line.y - next.y - next.height)
          : 999;
      }
    }

    // 跨页重复：页眉会把刊名印在每页同一位置，数字（页码、卷期）先抹掉再比。
    const repeats = new Map();
    for (const page of pages) {
      const seen = new Set();
      for (const line of page.lines || []) {
        const key = String(line.text || "")
          .replace(/\d+/g, "#")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
        if (!key || key.length > 90 || seen.has(key)) continue;
        seen.add(key);
        repeats.set(key, (repeats.get(key) || 0) + 1);
      }
    }
    for (const line of all) {
      const key = String(line.text || "")
        .replace(/\d+/g, "#")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
      line.__pdfRepeat = repeats.get(key) || 1;
    }

    // 标题字号阶梯：比正文大、且「字数占比」极低的那几档。用字数而不是行数，
    // 因为表格单元格行数多但每行没几个字，用行数会把表头字号扶正。
    const totalChars = all.reduce((sum, line) => sum + String(line.text || "").length, 0) || 1;
    const sizeStats = new Map();
    for (const line of all) {
      const key = Math.round(line.__pdfSize * 2) / 2;
      const length = String(line.text || "").length;
      const stat = sizeStats.get(key) || { key, count: 0, chars: 0, long: 0 };
      stat.count += 1;
      stat.chars += length;
      if (length >= 50) stat.long += 1;
      sizeStats.set(key, stat);
    }
    const tiers = [...sizeStats.values()]
      .filter((stat) => stat.key > bodySize * 1.12)
      .filter((stat) => stat.chars / totalChars <= 0.08)
      .filter((stat) => stat.long <= Math.max(2, stat.count * 0.35))
      .sort((left, right) => right.key - left.key);
    const tierRank = new Map();
    tiers.slice(0, 3).forEach((stat, index) => tierRank.set(stat.key, index + 1));

    for (const page of pages) markPdfTableRows(page, bodySize);

    // 参考文献之后不再有正文章节，只剩附录一类。光看标题不可靠——「REFERENCES」
    // 在 Science 里每页页眉都印，所以要看它后面是不是真的跟着一串文献条目。
    let referencesFrom = -1;
    for (let index = 0; index < all.length; index += 1) {
      const text = String(all[index].text || "").trim();
      if (text.length > 40) continue;
      if (!PDF_REFERENCE_HEAD.test(pdfSectionText(text))) continue;
      let entries = 0;
      for (let cursor = index + 1; cursor < Math.min(all.length, index + 16); cursor += 1) {
        if (/^(?:\d{1,3}[.、)]|\[\d{1,3}\])\s*\S/.test(String(all[cursor].text || "").trim())) {
          entries += 1;
        }
      }
      if (entries >= 4) {
        referencesFrom = all[index].__pdfIndex;
        break;
      }
    }

    // 首页上第一章节标题之前的一切（刊头、作者、单位、投稿日期）都不是章节。
    // 唯一例外是文档标题——它是首页字号最大的那一行。
    const firstPage = pages[0];
    const firstSectionIndex = (() => {
      for (const line of firstPage?.lines || []) {
        const text = String(line.text || "").trim();
        if (text.length <= 40 && PDF_SECTION_WORDS.has(pdfSectionText(text))) {
          return line.__pdfIndex;
        }
      }
      return -1;
    })();

    // 论文大标题常常折成三五行、字号一样。其中排得满的那几行字数超过 40，就掉出了
    // 「短行当标题」的判据，标题于是被拆成两段：目录里只剩前半句，后面跟一个碎片
    // （「…evaluating the」+「patients」、「…and lifestyle behaviours」+「countries」）。
    // 这里把首页第一章节之前、与最大字号同档且行距紧的连续几行整体认成标题，
    // 排版阶段会把它们接回一条。
    const titleRun = new Set();
    if (firstPage && firstSectionIndex >= 0) {
      const top = [];
      for (const line of firstPage.lines || []) {
        if (line.__pdfIndex >= firstSectionIndex) break;
        const text = String(line.text || "").trim();
        if (text.length < 2) continue;
        if (isPdfLetterspaced(text) || looksLikeAuthorLine(text)) continue;
        top.push(line);
      }
      let seed = null;
      for (const line of top) {
        if (String(line.text).trim().length < 12) continue;
        if (line.__pdfSize < bodySize * 1.15) continue;
        if (!seed || line.__pdfSize > seed.__pdfSize) seed = line;
      }
      if (seed) {
        const size = seed.__pdfSize;
        const sameSize = (line) => line && Math.abs(line.__pdfSize - size) <= 0.6;
        // 标题行距按标题字号算（16pt 的标题行距约 18pt，用正文字高去卡会一步都扩不出去）
        const lineGap = Math.max(bodySize * 0.9, size * 1.8);
        const lines = firstPage.lines || [];
        const index = lines.indexOf(seed);
        let from = index;
        let to = index;
        while (from > 0 && sameSize(lines[from - 1]) && lines[from - 1].y - lines[from].y < lineGap) from -= 1;
        while (to < lines.length - 1 && sameSize(lines[to + 1]) && lines[to].y - lines[to + 1].y < lineGap) to += 1;
        for (let cursor = from; cursor <= to; cursor += 1) titleRun.add(lines[cursor]);
      }
    }

    const candidates = [];
    for (const line of all) {
      const text = String(line.text || "").trim();
      if (!text || text.length > 130) continue;
      if (titleRun.has(line)) {
        candidates.push({ line, level: 1, depth: 0, tier: 1 });
        continue;
      }
      if (PDF_CAPTION_LINE.test(text) || PDF_TOC_LEADER.test(text)) continue;
      if (/@|doi\.org|https?:\/\//i.test(text)) continue;
      if (!/[A-Za-z\u4e00-\u9fff]/.test(text)) continue;
      if (text.replace(/[^\u4e00-\u9fffa-zA-Z]/g, "").length < 2) continue;
      // 「R E S E A R C H」这类字距拉开的刊头：过半的词是单字母
      if (isPdfLetterspaced(text)) continue;
      if (looksLikeAuthorLine(text)) continue;
      // 标题不以句号结尾；长句加句号说明这是正文被并进了标题行
      if (text.length > 45 && /[.]$/.test(text)) continue;

      const normal = pdfSectionText(text);
      const section = PDF_SECTION_WORDS.has(normal);
      const depth = pdfNumberingDepth(text);
      const ratio = line.__pdfSize / bodySize;
      const tier = tierRank.get(Math.round(line.__pdfSize * 2) / 2) || 0;
      const isolated = line.__pdfGap >= bodySize * 0.42 &&
        line.__pdfGapNext >= bodySize * 0.42;

      if (referencesFrom >= 0 && line.__pdfIndex > referencesFrom &&
        !PDF_POST_REFERENCE_HEAD.test(normal)) continue;
      // 表格单元格可以是任何字，包括「Results」「0. Not at all」，一律不算章节
      if (line.__pdfTableRow) continue;
      // 两端对齐的行会被按词切成一截一截（「This study has some limitations.」在
      // 9.8pt 正文里被拆成 7 段）。其中「limitations.」单独一行，正好撞上章节词表，
      // 就成了一个正文中间冒出来的二级标题。判据：同一基线上同栏还有别的块，
      // 且这一行只有一个词 —— 那不是标题，是被切出来的词。
      if ((line.__pdfMates || 0) >= 2 && !/\s/.test(String(line.text || "").trim())) continue;
      // 一个小写词还带句号（"…see Supplementary / materials."）：那是排版把正文切开
      // 留下的半个词，不是章节名。真实标题不会是小写单词加句号。
      if (/^[a-z]/.test(text) && !/\s/.test(text) && /[.]$/.test(text)) continue;
      if (line.__pdfRepeat >= 3 && !section && !depth) continue;
      // 比正文还小的「章节名」是版权页/补充材料里的栏目，不该进目录。
      // 字号小一大截的行（表格行、文献条目、图注）连编号都不作数。
      if (section && depth === 0 && ratio < 0.9) continue;
      if (!section && ratio < 0.85) continue;
      // 首页第一章节之前只留最大的那一行（标题），作者和单位全部出局
      if (firstSectionIndex >= 0 && line.__pdfIndex < firstSectionIndex &&
        tier > 1) continue;

      let level = 0;
      if (section) {
        level = depth || (PDF_PRIMARY_SECTIONS.has(normal) ? 1 : 2);
      } else if (depth && (ratio >= 1.02 || tier || isolated)) {
        // 「2 Varenicline, bupropion…」既比正文小，也不独立成行 —— 那是表格行
        level = depth;
      } else if (tier && ratio >= 1.1 &&
        (isolated || text.length <= 40 || ratio >= 1.5)) {
        // 大字号（正文 1.5 倍以上）本身就说明是标题，不必再靠「短行」或「上下留白」：
        // 折行标题的第一行常排满整行、行距又紧，两条都不满足，只剩第二行进了目录。
        level = tier;
      } else if (line.bold && ratio >= 0.98 && isolated &&
        text.length <= 70 && /^[A-Z\u4e00-\u9fff]/.test(text) && !/[:：]$/.test(text)) {
        // 同字号靠加粗分节的期刊：短、独立成行、首字母大写、不带冒号
        level = 2;
      }
      if (!level) continue;
      candidates.push({ line, level, depth: depth || 0, tier });
    }

    // 标题之前的一切都是刊头、作者、单位（"UC Berkeley"、"RESEARCH ARTICLE"）。
    // 标题 = 前两页里最大的候选字号（折成几行的标题都算）。只丢掉纯靠字号认出来
    // 的那几行——带编号或章节名的行不可能是元数据。
    let titleSize = 0;
    for (const item of candidates) {
      if (item.line.__pdfPage > 3 || item.line.text.length < 12) continue;
      titleSize = Math.max(titleSize, item.line.__pdfSize);
    }
    if (titleSize >= bodySize * 1.3) {
      const isTitle = (item) => item.line.__pdfSize >= titleSize * 0.9;
      const titleIndex = candidates.findIndex(
        (item) => item.line.__pdfPage <= 3 && isTitle(item)
      );
      if (titleIndex > 0) {
        const kept = candidates.filter((item, index) => index >= titleIndex || isTitle(item));
        candidates.length = 0;
        candidates.push(...kept);
      }
    }

    // 期刊首页的图形摘要会把文章标题折成两行印在图里，正文首页再完整印一遍。
    // 两处的文字与字号一模一样，只是页不同；排版阶段每处又会折行合并成一条，
    // 目录里于是成为「完整标题」+「完整标题」两条（图形摘要那处若没合并，还要多两条）。
    // 只在首页三页内、非章节词之间去重，留页码大的那份——正文页比图解页可信。
    const candidateKey = (item) => String(item.line.text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
      .trim();
    const byKey = new Map();
    for (const item of candidates) {
      if (item.depth || item.line.__pdfPage > 3) continue;
      const key = candidateKey(item);
      if (key.length < 15) continue;
      if (PDF_SECTION_WORDS.has(pdfSectionText(item.line.text))) continue;
      const list = byKey.get(key) || [];
      list.push(item);
      byKey.set(key, list);
    }
    const redundant = new Set();
    for (const list of byKey.values()) {
      if (list.length < 2) continue;
      const sizes = new Set(list.map((item) => Math.round((item.line.__pdfSize || 0) * 2) / 2));
      if (sizes.size > 1) continue;
      const keepPage = Math.max(...list.map((item) => item.line.__pdfPage));
      for (const item of list) {
        if (item.line.__pdfPage < keepPage) redundant.add(item);
      }
    }
    if (redundant.size) {
      const kept = candidates.filter((item) => !redundant.has(item));
      candidates.length = 0;
      candidates.push(...kept);
    }

    // 编号深度映射成层级：有的文档从「1.1」起编，最小深度应当是第 1 级。
    const depths = candidates.map((item) => item.depth).filter(Boolean);
    const baseDepth = depths.length ? Math.min(...depths) : 1;
    let previousLevel = 0;
    for (const item of candidates) {
      let level = item.depth
        ? Math.max(1, item.depth - baseDepth + 1)
        : item.level;
      level = Math.max(1, Math.min(3, level));
      // 层级不跳级：1 之后直接出现 3，按 2 处理
      if (previousLevel) level = Math.min(level, previousLevel + 1);
      item.line.__pdfHeading = level;
      previousLevel = level;
    }

    return { bodySize, lines: all };
  }

  const PDF_SENTENCE_END = /[.!?。！？:：;；"'”’)\]]$/;

  // 通栏的图注/表格说明横在栏间时，同一段会被切成「上半句 → 图注 → 下半句」。
  // 这里把同栏、被一两行通栏块隔开、且下半句以小写接续的块接回一段。
  // 不搬动图注，只合并文字与包围盒，所以阅读顺序里图注仍在原位。
  function pdfJoinSplitBlocks(layout, bodyHeight) {
    for (let index = 0; index < layout.length; index += 1) {
      const head = layout[index];
      if (head.type !== "heading" && head.type !== "paragraph") continue;
      // 表格行不是被图表切断的半句话，别拿它当上下半句的接头
      if (head.table) continue;
      if (head.column === "wide") continue;
      if (PDF_SENTENCE_END.test(head.text)) continue;
      let target = -1;
      let bridges = 0;
      for (let probe = index + 1; probe < Math.min(layout.length, index + 5); probe += 1) {
        const block = layout[probe];
        if (block.column === head.column) {
          if (block.type === head.type) target = probe;
          break;
        }
        // 表格行是硬边界：表上表下的两段正文不是同一句
        if (block.table) break;
        // 只跨通栏、单行或两行、像图注/表格说明的块
        if (block.type !== "paragraph" || block.column !== "wide") break;
        if (block.bounds.height > bodyHeight * 2.6) break;
        if (block.text.length > 320) break;
        bridges += 1;
      }
      // 中间没有图注就是两个相邻的块，不属于本次要修的情况（否则会把
      // 「2 Materials and methods」和「2.1 General information」并成一条）
      if (target < 0 || !bridges) continue;
      const tail = layout[target];
      // 下半句必须小写起头；大写或编号开头说明是新句子、新章节，不能接
      if (!/^[a-z(（[]/.test(tail.text)) continue;
      if (head.type === "heading" && Math.abs(head.bounds.height - tail.bounds.height) > 1.6) continue;
      const bottomGap = head.bounds.y - (tail.bounds.y + tail.bounds.height);
      if (bottomGap < -1 || bottomGap > bodyHeight * 14) continue;
      head.text = `${head.text} ${tail.text}`.replace(/\s+/g, " ").trim();
      head.bounds = pdfUnionBounds(head.bounds, tail.bounds);
      layout.splice(target, 1);
      index -= 1; // 同一段可能跨过多条图注，接完再看一遍
    }
  }

  function pdfUnionBounds(left, right) {
    const x = Math.min(left.x, right.x);
    const y = Math.min(left.y, right.y);
    const right1 = Math.max(left.x + left.width, right.x + right.width);
    const top = Math.max(left.y + left.height, right.y + right.height);
    return { x, y, width: right1 - x, height: top - y };
  }

  // 把带坐标的行拼成版式块：折行标题接成一个，段落按行距断段。
  function pdfLinesToLayout(lines, page, model = null) {
    if (!lines.length) return [];
    // 「关键词：xxx」这种「标签 + 内容」在版式里是两行。标签那行字号特别小，
    // 首页模板清理会把它当元数据删掉，只剩一串没头没尾的词。所以先把它接回去。
    const merged = [];
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const next = lines[index + 1];
      const labelled = PDF_CONTENT_LABEL.test(String(line.text || "").trim());
      const gap = next ? line.y - next.y : Infinity;
      const reach = Math.max(6, line.height || 0, next?.height || 0) * 2.4;
      if (labelled && next && line.column === next.column && gap > 0 && gap <= reach) {
        merged.push({
          ...next,
          items: [...(line.items || []), ...(next.items || [])],
          text: `${String(line.text).trim().replace(/[:：]$/, "")}: ${next.text}`
        });
        index += 1;
        continue;
      }
      merged.push(line);
    }
    lines = merged;

    lines = pdfRegroupParallelLanes(lines, median(lines.map((line) => line.height)) || 10);

    // 同一基线上的碎片先拼回一行：中间夹着一个上标记号时，PDF 会把
    // 「…for CIN2 detection」拆成三段，基线却完全一样。
    const baseline = [];
    for (const line of lines) {
      const last = baseline[baseline.length - 1];
      const tolerance = Math.max(1.5, (line.height || 10) * 0.25);
      // 标题行与同基线的正文行（双栏页常见）字号差一倍，拼在一起就成了
      // 「…Amyloid Precursor has an acidic pH optimum (14, 15).」这种假标题。
      const sizeGap = Math.abs((last?.height || 0) - (line.height || 0));
      const sameSize = sizeGap <= Math.max(1.2, (line.height || 10) * 0.22);
      if (last && last.column === line.column && sameSize && Math.abs(last.y - line.y) <= tolerance) {
        last.text = `${last.text} ${line.text}`.replace(/\s+/g, " ").trim();
        last.items = [...(last.items || []), ...(line.items || [])];
        continue;
      }
      baseline.push(line);
    }
    lines = baseline;

    const bodyHeight = median(lines.map((line) => line.height)) || 10;
    // 断段仍用本页中位数（大字段落不该黏成一整块）；判标题用通读得到的文档基准。
    const document = model && model.bodySize ? model : buildPdfDocumentModel([{ lines }]);
    const paragraphThreshold = Math.max(bodyHeight * 1.55, 6);
    // 版心宽度：判断上一行标题是不是「排满了才折行」。排满的行接下一行是同一标题，
    // 只占一小截的行说明标题已经结束，后面那行是新章节。
    const spans = lines.map((line) => pdfLineSpan(line));
    const contentWidth = Math.max(
      1,
      Math.max(...spans.map((span) => span.right)) - Math.min(...spans.map((span) => span.left))
    );
    const layout = [];
    let current = [];
    let previousLine = null;
    // 折行的标题在 PDF 里是好几行，逐行 push 会变成一串独立标题：
    // 每行都带一整段标题间距，目录也会被拆成好几条。
    let headingRun = null;

    const push = (type, text, level = 0, sourceLines = current) => {
      const clean = text.trim();
      if (!clean) return;
      layout.push({
        type,
        level,
        text: clean,
        page,
        column: sourceLines[0]?.column || "wide",
        bounds: pdfLayoutBounds(sourceLines)
      });
    };
    const flush = () => {
      const sourceLines = current;
      if (sourceLines.length) {
        push(
          "paragraph",
          // 上标/脚注记号（「+」「†」「*」）常常单独占一个基线。它后面接空格会变成
          // markdown 的项目符号（「+ CIN2 detection」→ 丢掉那个加号），所以紧贴着写。
          sourceLines.reduce((text, line, index) => {
            if (!index) return line.text;
            return isPdfNoiseLine(sourceLines[index - 1]) ? `${text}${line.text}` : `${text} ${line.text}`;
          }, ""),
          0,
          sourceLines
        );
      }
      current = [];
      headingRun = null;
    };

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex];
      const headingTail = headingRun;
      headingRun = null;
      if (previousLine && previousLine.column !== line.column) flush();
      if (isPdfNoiseLine(line)) {
        // 记号和前后文一起当段落，但不切断标题的接续，也不算「上一行」
        current.push(line);
        headingRun = headingTail;
        continue;
      }
      if (isHardPdfTableRow(line)) {
        // 表格的行本来就是「一行 = 一个块」：不再按行距和上下行合并，
        // 否则表头会被并进上一段、几行数据被并成一块。格子已在这一行里
        // 用 " | " 拼好，顺序是从左到右。
        flush();
        const before = layout.length;
        push("paragraph", line.text, 0, [line]);
        if (layout.length > before) layout[layout.length - 1].table = true;
        previousLine = line;
        continue;
      }
      if (isPdfFormulaLine(line)) {
        flush();
        push("formula", line.text, 0, [line]);
        previousLine = line;
        continue;
      }
      const gap = previousLine ? previousLine.y - line.y : 0;
      // 通读阶段已经给每一行定了性，这里只照着用
      const headingLevel = Number(line.__pdfHeading) || 0;
      const isHeading = headingLevel > 0;
      const isList = /^[•·▪◦\-–]\s+/.test(line.text) || /^\d+[.)]\s+/.test(line.text);
      // 行距偶尔会比正文字距大一点点，不能就此断段：上一句没有句末标点、
      // 下一行又是小写开头时，是同一句被排版拉开了，不是新段落。
      const continuesSentence = Boolean(previousLine) &&
        !/[.!?。！？:：;；"'”’)\]]$/.test(previousLine.text.trim()) &&
        /^[a-z0-9(（[]/.test(line.text.trim());
      if (isHeading) {
        // 折行标题：同一栏、字距正常、且新行不像新章节（不以下一节编号开头），
        // 就跟上一行接成同一个标题。双栏页上的大标题居中排，几行可能被分到
        // 不同的「栏」里——它们的横向范围重叠得多，也算同一段。
        const span = pdfLineSpan(line);
        const previousSpan = previousLine ? pdfLineSpan(previousLine) : null;
        const overlap = previousSpan ? pdfSpanOverlap(previousSpan, span) : 0;
        // 只合并字号明显大于常规正文的标题。只大一点点的行（表格页上常被误判成
        // 标题）不去动它，免得把整段正文并成一条又长又粗的「标题」。
        // 续行不一定被模型判成同一级（「3.1 Association of age, JAM3/PAX1」有编号，
        // 折下来的「methylation with cervical lesion severity」没有），所以这里不比
        // 层级，只比字号——同一标题的几行字号一定一样。
        const sameSize = previousLine
          ? Math.abs((previousLine.__pdfSize || 0) - (line.__pdfSize || 0)) <=
            Math.max(0.5, (previousLine.__pdfSize || 0) * 0.06)
          : false;
        const canExtend = Boolean(headingTail) && Boolean(previousLine) &&
          (previousLine.column === line.column || overlap >= 0.6) &&
          sameSize &&
          gap > -1.5 && gap <= previousLine.height * 1.45 &&
          previousSpan.right - previousSpan.left >= contentWidth * 0.3 &&
          !/^\d+(\.\d+)*\.?\s/.test(line.text.trim()) &&
          !/[.。!?！？]$/.test(headingTail.block.text);
        if (canExtend) {
          headingTail.lines.push(line);
          headingTail.block.text = `${headingTail.block.text} ${line.text}`.replace(/\s+/g, " ").trim();
          headingTail.block.bounds = pdfLayoutBounds(headingTail.lines);
          headingRun = headingTail;
        } else {
          // 通栏标题折成三行、行间又混进正文时（双栏页的阅读顺序会这样），
          // 上一行不是标题，「接上一行」就接不上。这时沿 layout 往回找最近一个
          // 同字号、横向重叠的标题块，把它接上去——否则目录里是三条半截标题。
          // 折行标题的下一行，未必「紧挨着上一行」：标题在几栏之间居中排，
          // 末行会被分到另一栏，基线也可能和旁边的短标记重合。所以接不上时
          // 沿 layout 回看最近同字号的标题块（含正在接的那一块）再接一次。
          let adopted = null;
          {
            const ownSpan = { left: pdfLineSpan(line).left, right: pdfLineSpan(line).right };
            const ownSize = line.height || 0;
            const pool = [];
            if (headingTail && headingTail.block) pool.push(headingTail.block);
            for (let back = layout.length - 1; back >= 0 && back >= layout.length - 6; back -= 1) {
              pool.push(layout[back]);
            }
            for (const block of pool) {
              if (!block || block.type !== "heading" || block.page !== page) continue;
              if (!block.bounds || Math.abs((block.__headingSize || 0) - ownSize) > 1.6) continue;
              // 上一行标题得是「排满了才折行」的那种：Abstract、Introduction 这类
              // 短标题居左排一小截，后面的章节名不能被接上去。
              if (block.bounds.width < contentWidth * 0.3) continue;
              const ownWidth = ownSpan.right - ownSpan.left;
              // 短行默认不接：短标题排一小截就结束了。唯一的例外是上文那一行本身
              // 就是大字号论文标题（正文 1.5 倍以上）——标题折下来的末行常常只有
              // 一两个词、还被排版挤到一边（"…Cannabinoid CB2 / Receptors"）。
              if (ownWidth < contentWidth * 0.2 &&
                (block.__headingSize || 0) < bodyHeight * 1.5) continue;
              if (/[.。!?！？]$/.test(block.text)) continue;
              // 回看接续比「紧挨着上一行」宽得多，必须挡住真正的下一个章节：
              // 「2.1 General information」不能接到「2 Materials and methods」后面。
              if (/^\d+(?:\.\d+)*\.?\s/.test(String(line.text || "").trim())) continue;
              const blockSpan = { left: block.bounds.x, right: block.bounds.x + block.bounds.width };
              if (pdfSpanOverlap(blockSpan, ownSpan) < 0.6) continue;
              const blockTop = block.bounds.y + block.bounds.height;
              if (line.y > blockTop + 1 || block.bounds.y - line.y > ownSize * 6) continue;
              adopted = block;
              break;
            }
          }
          if (adopted) {
            adopted.text = `${adopted.text} ${line.text}`.replace(/\s+/g, " ").trim();
            adopted.bounds = pdfUnionBounds(adopted.bounds, pdfLayoutBounds([line]));
            headingRun = { block: adopted, lines: [line] };
          } else {
            flush();
            push("heading", line.text, headingLevel, [line]);
            layout[layout.length - 1].__headingSize = line.height || 0;
            headingRun = { block: layout[layout.length - 1], lines: [line] };
          }
        }
        previousLine = line;
        continue;
      }
      // 按列重排后，换列时 y 会往回跳（上一段的末行在下、这一段的头行在上），
      // 那不是同一段被拉开，而是另一列的开头——必须断段。
      const laneSwitch = Boolean(previousLine) && gap < -Math.max(bodyHeight * 0.6, 4);
      if (isList || laneSwitch || (previousLine && gap > paragraphThreshold && !continuesSentence)) {
        flush();
        if (isList) {
          // 只剥项目符号：数字序号要留着。参考文献每条都带序号（70. 71. 72.），
          // 剥掉以后整页文献只剩「F. Ferrario et al., …」，序号全丢、也没法引用。
          push(
            "list",
            line.text.replace(/^[•·▪◦\-–]\s+/, ""),
            0,
            [line]
          );
        } else {
          current.push(line);
        }
      } else {
        current.push(line);
      }
      previousLine = line;
    }
    flush();
    pdfJoinSplitBlocks(layout, bodyHeight);
    return layout;
  }

  function pdfLayoutToMarkdown(layout) {
    return layout.map((block) => {
      if (["image", "formula"].includes(block.type)) {
        return `[[CIZHE_ASSET:${block.assetId ?? 0}]]`;
      }
      if (block.type === "heading") return `${"#".repeat(block.level || 2)} ${block.text}`;
      if (block.type === "list") return `- ${block.text}`;
      return block.text;
    }).join("\n\n");
  }

  function multiplyPdfMatrix(left, right) {
    const [a, b, c, d, e, f] = left;
    const [g, h, i, j, k, l] = right;
    return [
      a * g + b * i,
      a * h + b * j,
      c * g + d * i,
      c * h + d * j,
      e * g + f * i + k,
      e * h + f * j + l
    ];
  }

  function pdfImageBounds(matrix) {
    const points = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1]
    ].map(([x, y]) => [
      matrix[0] * x + matrix[2] * y + matrix[4],
      matrix[1] * x + matrix[3] * y + matrix[5]
    ]);
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys)
    };
  }

  async function pdfImageLayouts(pdfjs, page, pageNumber) {
    try {
      const operators = await page.getOperatorList();
      const imageOps = new Set([
        pdfjs.OPS.paintImageXObject,
        pdfjs.OPS.paintImageXObjectRepeat,
        pdfjs.OPS.paintInlineImageXObject,
        pdfjs.OPS.paintImageMaskXObject,
        pdfjs.OPS.paintImageMaskXObjectRepeat
      ]);
      let matrix = [1, 0, 0, 1, 0, 0];
      const stack = [];
      const viewport = page.getViewport({ scale: 1 });
      const layouts = [];
      const pathBoxes = [];
      for (let index = 0; index < operators.fnArray.length; index += 1) {
        const operation = operators.fnArray[index];
        const args = operators.argsArray[index];
        if (operation === pdfjs.OPS.save) {
          stack.push(matrix);
        } else if (operation === pdfjs.OPS.restore) {
          matrix = stack.pop() || [1, 0, 0, 1, 0, 0];
        } else if (operation === pdfjs.OPS.transform) {
          matrix = multiplyPdfMatrix(matrix, args);
        } else if (operation === pdfjs.OPS.constructPath) {
          const rect = args?.[2];
          if (!Array.isArray(rect) || rect.length !== 4) continue;
          const [x1, y1, x2, y2] = rect.map(Number);
          // minMax 是路径在 PDF 用户坐标里的外框（y 向上）。先按当前变换矩阵落位，
          // 再用 viewport 换成页面坐标（y 向下）。少了这一步，所有路径都挤在 (0,0)，
          // 矢量插图永远认不出来——Science 的 Fig. 2 五联图就是这样漏成正文的。
          const corners = [[x1, y1], [x2, y1], [x1, y2], [x2, y2]]
            .map(([px, py]) => [
              matrix[0] * px + matrix[2] * py + matrix[4],
              matrix[1] * px + matrix[3] * py + matrix[5]
            ]);
          const xs = corners.map(([px]) => px);
          const ys = corners.map(([, py]) => py);
          const raw = {
            x: Math.min(...xs),
            y: Math.min(...ys),
            width: Math.max(...xs) - Math.min(...xs),
            height: Math.max(...ys) - Math.min(...ys)
          };
          if (
            raw.width < 2 ||
            raw.height < 2 ||
            raw.x < -5 ||
            raw.y < -5 ||
            raw.x + raw.width < 0 ||
            raw.y + raw.height < 0 ||
            raw.x > viewport.width ||
            raw.y > viewport.height
          ) {
            continue;
          }
          // 栏缝装饰线、页边框这类又细又长的路径不是图：混进聚类会把整页串成一个
          // 「大图」，最后被「整页图不显示」那条规则整页丢掉，页面里的插图和图内标签
          // 就全成了正文（Science 的 REVIEW SUMMARY 首页就是这样）。
          if (
            raw.width < viewport.width * 0.05 ||
            raw.height < viewport.height * 0.03
          ) {
            continue;
          }
          const x = Math.max(0, raw.x);
          const y = Math.max(0, raw.y);
          pathBoxes.push({
            x,
            y,
            width: Math.min(viewport.width - x, raw.width),
            height: Math.min(viewport.height - y, raw.height)
          });
        } else if (imageOps.has(operation)) {
          const bounds = pdfImageBounds(matrix);
          if (
            bounds.width < 36 ||
            bounds.height < 24 ||
            bounds.width > viewport.width * 0.96 ||
            bounds.height > viewport.height * 0.96
          ) {
            continue;
          }
          layouts.push({
            type: "image",
            level: 0,
            text: "",
            page: pageNumber,
            bounds,
            assetKind: "image"
          });
        }
      }
      const vectorClusters = [];
      for (const box of pathBoxes) {
        let target = vectorClusters.find((cluster) => {
          const horizontalGap = Math.max(
            0,
            Math.max(cluster.x, box.x) -
              Math.min(cluster.x + cluster.width, box.x + box.width)
          );
          const verticalGap = Math.max(
            0,
            Math.max(cluster.y, box.y) -
              Math.min(cluster.y + cluster.height, box.y + box.height)
          );
          return horizontalGap <= 18 && verticalGap <= 18;
        });
        if (!target) {
          target = { ...box, count: 1 };
          vectorClusters.push(target);
          continue;
        }
        const x = Math.min(target.x, box.x);
        const y = Math.min(target.y, box.y);
        target.width = Math.max(target.x + target.width, box.x + box.width) - x;
        target.height = Math.max(target.y + target.height, box.y + box.height) - y;
        target.x = x;
        target.y = y;
        target.count += 1;
      }
      const vectorLayouts = vectorClusters
        .filter((cluster) =>
          cluster.count >= 8 &&
          cluster.width >= viewport.width * 0.12 &&
          cluster.height >= viewport.height * 0.06
        )
        .map((cluster) => ({
          type: "image",
          level: 0,
          text: "",
          page: pageNumber,
          bounds: {
            x: cluster.x,
            y: cluster.y,
            width: cluster.width,
            height: cluster.height
          },
          assetKind: "figure"
        }));
      const merged = [];
      for (const layout of layouts.concat(vectorLayouts)) {
        let target = merged.find((candidate) => {
          const left = candidate.bounds;
          const right = layout.bounds;
          const horizontalGap = Math.max(
            0,
            Math.max(left.x, right.x) -
              Math.min(left.x + left.width, right.x + right.width)
          );
          const verticalGap = Math.max(
            0,
            Math.max(left.y, right.y) -
              Math.min(left.y + left.height, right.y + right.height)
          );
          const verticalOverlap = Math.max(
            0,
            Math.min(left.y + left.height, right.y + right.height) -
              Math.max(left.y, right.y)
          );
          const sameFigureBand =
            verticalOverlap >= Math.min(left.height, right.height) * 0.55 &&
            left.height >= viewport.height * 0.1 &&
            right.height >= viewport.height * 0.1;
          return sameFigureBand || (horizontalGap <= 80 && verticalGap <= 80);
        });
        if (!target) {
          target = { ...layout, bounds: { ...layout.bounds } };
          merged.push(target);
          continue;
        }
        const left = target.bounds;
        const right = layout.bounds;
        const x1 = Math.min(left.x, right.x);
        const y1 = Math.min(left.y, right.y);
        target.bounds = {
          x: x1,
          y: y1,
          width: Math.max(left.x + left.width, right.x + right.width) - x1,
          height: Math.max(left.y + left.height, right.y + right.height) - y1
        };
      }
      return merged
        .map((layout) => {
          const bounds = layout.bounds;
          const fullWidthFigure =
            bounds.width >= viewport.width * 0.18 &&
            bounds.height >= viewport.height * 0.12;
          const x = Math.max(0, bounds.x - 10);
          const y = Math.max(0, bounds.y - 10);
          const figureX = fullWidthFigure
            ? viewport.width * 0.055
            : Math.max(0, x);
          const figureWidth = fullWidthFigure
            ? viewport.width * 0.89
            : bounds.width + 20;
          return {
            ...layout,
            assetKind: "figure",
            // 展示框为了裁干净会往外扩到近乎整幅宽；判断「这一行是不是图里的字」
            // 必须用没扩过的原始框，否则旁边栏里的正文也会被算进图里。
            sourceBounds: { ...layout.bounds },
            bounds: {
              x: figureX,
              y,
              width: Math.min(viewport.width - figureX, figureWidth),
              height: Math.min(viewport.height - y, bounds.height + 20)
            }
          };
        })
        .filter((layout) =>
          layout.bounds.width < viewport.width * 0.92 &&
          layout.bounds.height < viewport.height * 0.92
        );
    } catch {
      return [];
    }
  }

  // 段落顺序在上一步（orderPdfLines）已经定好，这里只做两件事：
  // 把图表块按纵向位置插回文本流；让跨栏块把左右两列断开。
  function orderPdfLayoutBlocks(blocks, viewport) {
    if (blocks.length < 2) return blocks;
    const figures = blocks.filter((block) => !block.column);
    const contentBlocks = blocks.filter((block) => block.column);
    if (!contentBlocks.length) return blocks;
    for (const figure of figures) {
      const figureBottom = figure.bounds ? figure.bounds.y : 0;
      const index = contentBlocks.findIndex(
        (block) => block.bounds && block.bounds.y + block.bounds.height < figureBottom
      );
      contentBlocks.splice(index < 0 ? contentBlocks.length : index, 0, {
        ...figure,
        column: "wide"
      });
    }
    if (!contentBlocks.some((block) => block.column !== "wide")) {
      return contentBlocks;
    }

    const ordered = [];
    // 栏数不固定：双栏、三栏页都要按 c0 → c1 → c2 的顺序出，不能把第三栏并进第二栏
    const lanes = new Map();
    const laneKey = (block) => {
      const match = /^c(\d+)$/.exec(String(block.column || ""));
      return match ? Number(match[1]) : -1;
    };
    const appendToLane = (block) => {
      const key = laneKey(block);
      if (!lanes.has(key)) lanes.set(key, []);
      lanes.get(key).push(block);
    };
    const flushColumns = () => {
      for (const key of [...lanes.keys()].sort((left, right) => left - right)) {
        ordered.push(...lanes.get(key));
      }
      lanes.clear();
    };
    for (const block of contentBlocks) {
      if (block.column === "wide") {
        flushColumns();
        ordered.push(block);
      } else {
        appendToLane(block);
      }
    }
    flushColumns();
    return ordered;
  }

  function figureContainsBlock(figure, block) {
    if (!figure.bounds || !block.bounds) return false;
    const left = Math.max(figure.bounds.x, block.bounds.x);
    const right = Math.min(
      figure.bounds.x + figure.bounds.width,
      block.bounds.x + block.bounds.width
    );
    const bottom = Math.max(figure.bounds.y, block.bounds.y);
    const top = Math.min(
      figure.bounds.y + figure.bounds.height,
      block.bounds.y + block.bounds.height
    );
    if (right <= left || top <= bottom) return false;
    const overlap = (right - left) * (top - bottom);
    const area = Math.max(1, block.bounds.width * block.bounds.height);
    return overlap / area >= 0.45;
  }

  // ---------- 同版式修复：按页面几何认版式 ----------
  // 同一本期刊的 PDF：页面尺寸、正文四边、栏数几乎一致。把这些量算成指纹，
  // 就能把一份文档上做过的框选/不翻修复，套到下一篇同版式的论文上。
  // 只看几何，不看标题文字——换一篇、换一年，版式没变就能用。

  function quantile(values, fraction) {
    const sorted = values.filter(Number.isFinite).sort((left, right) => left - right);
    if (!sorted.length) return 0;
    const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * fraction)));
    return sorted[index];
  }

  function pdfColumnCount(lines) {
    if (lines.length < 16) return 1;
    const segments = splitPdfSegments(lines).sort((left, right) => right.length - left.length);
    const main = segments[0];
    if (!main || main.length < 12) return 1;
    // 栏缝检测本身已经按「每条缝两侧放得下一栏、每栏都有行」筛过，
    // 找到几条缝就是几栏，不再用左右两半各找一次的办法数
    return detectPdfGutters(main)?.count || 1;
  }

  // 正文四边用分位数取，避免页眉、页码、边注把边界带跑
  function pdfPageBodyRatios(entry) {
    const { lines, pageWidth, pageHeight } = entry;
    if (!lines.length || !pageWidth || !pageHeight) return null;
    const spans = lines.map(pdfLineSpan);
    const bottoms = lines.map((line) => line.y);
    const tops = lines.map((line) => line.y + line.height);
    return {
      left: quantile(spans.map((span) => span.left), 0.1) / pageWidth,
      right: quantile(spans.map((span) => span.right), 0.9) / pageWidth,
      bottom: quantile(bottoms, 0.06) / pageHeight,
      top: quantile(tops, 0.94) / pageHeight
    };
  }

  const JOURNAL_LABEL_HINT = /(BMC\s+[A-Z][\w&'-]*(?:\s+[A-Z][\w&'-]*)?|PLOS\s+\w+|PloS\s+\w+|Frontiers\s+in\s+[\w'-]+(?:\s+[\w'-]+)?|Scientific Reports|Nature(?:\s+[A-Z][\w-]+)?|Science|JAMA(?:\s+[A-Z][\w-]+)?|BMJ(?:\s+[A-Z][\w-]+)?|The Lancet(?:\s+[A-Z][\w-]+)?|NEJM|Cell|Proceedings of the National Academy of Sciences)/;

  function cleanLayoutLabel(text) {
    return String(text || "")
      .replace(/https?:\/\/\S+/gi, "")
      .replace(/\s{2,}/g, " ")
      .replace(/^[\s|·•-]+|[\s|·•-]+$/g, "")
      .trim();
  }

  function layoutLabelFromPages(pages, columns) {
    const first = pages[0];
    const lines = [...(first?.lines || [])]
      .sort((left, right) => right.y - left.y)
      .slice(0, 12)
      .map((line) => cleanLayoutLabel(line.text))
      .filter(Boolean);
    // 期刊名比作者页眉更适合当版式的名字（BMC 的页眉是「Jackson et al. BMC Medicine」）
    const hint = lines.map((text) => text.match(JOURNAL_LABEL_HINT)?.[0]).find(Boolean);
    if (hint) return `${hint.replace(/\s+$/, "")} · ${columns} 栏`;
    const candidate = lines.find((text) =>
      text.length <= 48 &&
      !/^\d+$/.test(text) &&
      !/^(research article|original article|review|reports?|letters?|articles?)$/i.test(text) &&
      !/^[A-Z][\w.'-]+(?:\s+et al\.?|\s+and\s+[A-Z])/.test(text)
    );
    return `${candidate || "未命名版式"} · ${columns} 栏`;
  }

  function layoutSignatureKey(signature) {
    if (!signature) return "";
    return [
      Math.round(signature.width),
      Math.round(signature.height),
      signature.columns,
      Math.round(signature.left * 100),
      Math.round(signature.right * 100),
      Math.round(signature.bottom * 100),
      Math.round(signature.top * 100)
    ].join("-");
  }

  function layoutSignatureFromPages(pages) {
    if (!pages.length) return null;
    // 首页常有封面、期刊横幅、作者信息，几何和正文页不一样；优先看第 2–4 页
    const pool = pages.length > 1 ? pages.slice(1, 4) : pages;
    const width = median(pool.map((page) => page.pageWidth));
    const height = median(pool.map((page) => page.pageHeight));
    if (!width || !height) return null;
    const boxes = pool.map(pdfPageBodyRatios).filter(Boolean);
    if (!boxes.length) return null;
    const signature = {
      width: Math.round(width * 10) / 10,
      height: Math.round(height * 10) / 10,
      columns: Math.max(1, Math.min(4, Math.round(median(pool.map((page) => pdfColumnCount(page.lines)))))),
      left: Math.round(median(boxes.map((box) => box.left)) * 1000) / 1000,
      right: Math.round(median(boxes.map((box) => box.right)) * 1000) / 1000,
      bottom: Math.round(median(boxes.map((box) => box.bottom)) * 1000) / 1000,
      top: Math.round(median(boxes.map((box) => box.top)) * 1000) / 1000,
      pageCount: pages.length
    };
    signature.label = layoutLabelFromPages(pages, signature.columns);
    signature.key = layoutSignatureKey(signature);
    return signature;
  }

  function layoutSignaturesMatch(left, right) {
    if (!left || !right) return false;
    if (Math.abs(Number(left.width) - Number(right.width)) > 4) return false;
    if (Math.abs(Number(left.height) - Number(right.height)) > 4) return false;
    if (Number(left.columns) !== Number(right.columns)) return false;
    return ["left", "right", "bottom", "top"].every((field) =>
      Math.abs(Number(left[field]) - Number(right[field])) <= 0.025
    );
  }

  const LAYOUT_BOX_EPSILON = 0.012;

  function normalizedPageSizes(record) {
    const sizes = {};
    for (const block of record?.pdfLayout || []) {
      const page = Number(block.page);
      if (!page || sizes[page]) continue;
      const width = Number(block.pageWidth);
      const height = Number(block.pageHeight);
      if (width > 0 && height > 0) sizes[page] = { width, height };
    }
    return sizes;
  }

  function normalizeRegionList(list, size) {
    return (list || [])
      .filter((region) => Number(region?.width) > 0 && Number(region?.height) > 0)
      .map((region) => ({
        x: Number(region.x) / size.width,
        y: Number(region.y) / size.height,
        w: Number(region.width) / size.width,
        h: Number(region.height) / size.height
      }));
  }

  function boxesEqual(left, right, epsilon = LAYOUT_BOX_EPSILON) {
    return Math.abs(left.x - right.x) <= epsilon &&
      Math.abs(left.y - right.y) <= epsilon &&
      Math.abs(left.w - right.w) <= epsilon &&
      Math.abs(left.h - right.h) <= epsilon;
  }

  // 同一位置、同一顺序的框出现在过半页面 → 当成「每页都一样」的框。
  // 这样换一篇页数不同的论文时，仍能把这套框铺到每一页。
  function splitRepeatingBoxes(byPage) {
    const pages = Object.keys(byPage).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    if (!pages.length) return { repeat: [], pages: {} };
    const threshold = Math.max(2, Math.ceil(pages.length * 0.6));
    const longest = Math.max(...pages.map((page) => byPage[page].length));
    const repeating = new Set();
    for (let index = 0; index < longest; index += 1) {
      const boxes = pages.map((page) => byPage[page][index]).filter(Boolean);
      if (boxes.length < threshold) continue;
      if (boxes.every((box) => boxesEqual(box, boxes[0]))) repeating.add(index);
    }
    const repeat = [...repeating].sort((left, right) => left - right).map((index) => byPage[pages[0]][index]);
    const rest = {};
    for (const page of pages) {
      const kept = byPage[page].filter((_, index) => !repeating.has(index));
      if (kept.length) rest[page] = kept;
    }
    return { repeat, pages: rest };
  }

  function layoutTemplatePayload(record) {
    if (!record?.layoutSignature || record.format !== "pdf") return null;
    const sizes = normalizedPageSizes(record);
    const pages = Object.keys(sizes).map(Number).filter(Number.isFinite);
    if (!pages.length) return null;
    const collect = (map) => {
      const byPage = {};
      for (const page of pages) {
        const list = normalizeRegionList(regionListFor(map, page), sizes[page]);
        if (list.length) byPage[page] = list;
      }
      return splitRepeatingBoxes(byPage);
    };
    const layout = collect(record.pdfRegions);
    const skip = collect(record.skipRegions);
    const hasBoxes = layout.repeat.length || Object.keys(layout.pages).length ||
      skip.repeat.length || Object.keys(skip.pages).length;
    return hasBoxes ? { layout, skip } : null;
  }

  // 用户框完一次就记一套：下次同版式的 PDF 进来，不用再框
  async function rememberLayoutTemplate(record) {
    const payload = layoutTemplatePayload(record);
    if (!payload) return null;
    const signature = record.layoutSignature;
    const templates = await listLayoutTemplates();
    const existing = templates.find((template) => layoutSignaturesMatch(template.signature, signature));
    const now = Date.now();
    const title = String(record.title || "未命名").slice(0, 60);
    const previousSources = existing?.sources || [];
    const isNewSource = !previousSources.some((item) => item?.id === record.id);
    const sources = previousSources.filter((item) => item && item.id !== record.id);
    sources.unshift({ id: record.id, title, at: now });
    const template = {
      id: existing?.id || makeId(),
      key: layoutSignatureKey(signature),
      signature,
      label: signature.label || existing?.label || "未命名版式",
      layout: payload.layout,
      skip: payload.skip,
      sources: sources.slice(0, 12),
      docCount: (Number(existing?.docCount) || previousSources.length || 0) + (isNewSource ? 1 : 0),
      auto: existing?.auto !== false,
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };
    await saveLayoutTemplateRecord(template);
    return template;
  }

  async function findLayoutTemplate(signature) {
    if (!signature) return null;
    const templates = await listLayoutTemplates();
    return templates
      .filter((template) => template.auto !== false)
      .filter((template) => layoutSignaturesMatch(template.signature, signature))
      .sort((left, right) =>
        (Number(right.docCount) || 0) - (Number(left.docCount) || 0) ||
        (Number(right.updatedAt) || 0) - (Number(left.updatedAt) || 0)
      )[0] || null;
  }

  function scaleTemplateBox(box, page) {
    return {
      id: makeId(),
      x: box.x * page.pageWidth,
      y: box.y * page.pageHeight,
      width: Math.max(1, box.w * page.pageWidth),
      height: Math.max(1, box.h * page.pageHeight)
    };
  }

  // 首页和正文页版式不同（大标题、作者信息常横跨整页），
  // 「每页都一样」的框只铺到第 2 页起；首页只用它自己存下来的框。
  // 「不翻」框不受这条限制：页眉、页脚在首页也一样。
  function templateRegionsFor(template, pages, kind) {
    const map = {};
    if (!template) return map;
    const part = template[kind] || {};
    const repeat = part.repeat || [];
    const perPage = part.pages || {};
    for (const page of pages) {
      const number = page.pageNumber;
      const list = [];
      if (repeat.length && (kind === "skip" || number > 1)) {
        for (const box of repeat) list.push(scaleTemplateBox(box, page));
      }
      for (const box of perPage[number] || []) list.push(scaleTemplateBox(box, page));
      if (list.length) map[number] = list;
    }
    return map;
  }

  async function parsePdfFile(file, reportProgress = setImportProgress, options = {}) {
    const fixedRegions = options.regions || null;
    reportProgress(0.04, "正在加载 PDF 引擎", "首次使用需要下载解析组件。");
    const pdfjs = await loadPdfJs();
    reportProgress(0.1, "正在读取 PDF", "正在检查文档与页面。");
    let pdf;
    try {
      pdf = await pdfjs.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        isEvalSupported: false
      }).promise;
    } catch (error) {
      if (/password/i.test(error?.message || "")) {
        throw new Error("暂不支持带密码的 PDF");
      }
      throw new Error(`无法打开 PDF：${error?.message || "文件可能已损坏"}`);
    }

    const pageTexts = [];
    let pdfLayout = [];

    // 第一遍：只把每一页读成行，不排版。标题层级要看整篇才判得准，
    // 逐页排版的人没有「全文」这个概念，表格表头和页眉就会被当成章节。
    // 行和页面尺寸先留着：等整篇读完、算出「版式指纹」，再决定这一页按谁的框排。
    const rawPages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageViewport = page.getViewport({ scale: 1 });
      const rawLines = groupPdfLines(content.items);
      rawPages.push({
        pageNumber,
        pageWidth: pageViewport.width,
        pageHeight: pageViewport.height,
        lines: rawLines
      });
      reportProgress(
        0.1 + (pageNumber / pdf.numPages) * 0.52,
        `正在通读第 ${pageNumber} / ${pdf.numPages} 页`,
        "先读完整篇，再决定哪些是章节、各在第几层。"
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    const layoutSignature = layoutSignatureFromPages(rawPages);
    let regionMap = fixedRegions;
    let skipRegions = options.skipRegions ? cloneRegionMap(options.skipRegions) : {};
    let templateApplied = null;
    let skipFromTemplate = false;
    // 导入时先看有没有同版式修复可套：有就按它的框排，不再走自动版面分析
    if (!regionMap && typeof options.resolveRegions === "function") {
      try {
        const resolved = await options.resolveRegions(layoutSignature, rawPages);
        const resolvedLayout = resolved?.regions && countRegions(resolved.regions)
          ? cloneRegionMap(resolved.regions)
          : null;
        const resolvedSkip = resolved?.skipRegions && countRegions(resolved.skipRegions)
          ? cloneRegionMap(resolved.skipRegions)
          : null;
        // 只存了「不翻」框的模板也要生效：它不改正文，但翻译要跳过这些段
        if (resolvedLayout || resolvedSkip) {
          regionMap = resolvedLayout || null;
          if (resolvedSkip) {
            skipRegions = resolvedSkip;
            skipFromTemplate = true;
          }
          if (resolved.template) {
            templateApplied = {
              id: resolved.template.id,
              label: resolved.template.label || "同版式修复",
              docCount: Number(resolved.template.docCount) || 1
            };
          }
        }
      } catch (error) {
        console.warn("[layout] 同版式修复套用失败，按自动排版继续", error);
      }
    }

    const pages = [];
    const droppedRegionPages = [];
    for (const entry of rawPages) {
      const { pageNumber, pageWidth, pageHeight } = entry;
      const pageRegions = regionMap ? regionListFor(regionMap, pageNumber) : [];
      let lines;
      if (pageRegions.length) {
        // 框过的页只听用户的：只保留框内内容，按框的顺序排。
        const kept = applyPdfRegions(entry.lines, pageRegions);
        // 守卫：框只捞到零星几行，说明这套框和这一页对不上，别把整页正文丢掉
        if (entry.lines.length >= 40 && kept.length < entry.lines.length * 0.12) {
          droppedRegionPages.push(pageNumber);
          lines = orderPdfLines(entry.lines, pageWidth, pageHeight, pageNumber);
        } else {
          lines = kept;
        }
      } else {
        lines = orderPdfLines(entry.lines, pageWidth, pageHeight, pageNumber);
      }
      pages.push({ pageNumber, pageWidth, pageHeight, lines });
    }

    if (droppedRegionPages.length && regionMap) {
      // 被守卫拦下的页不再算「框过的页」，免得下次重排又把正文切没
      regionMap = cloneRegionMap(regionMap);
      for (const page of droppedRegionPages) delete regionMap[page];
      if (!countRegions(regionMap)) regionMap = null;
    }
    if (droppedRegionPages.length && templateApplied) {
      templateApplied = regionMap
        ? { ...templateApplied, droppedPages: droppedRegionPages.length }
        : null;
    }
    if (!regionMap && !skipFromTemplate) templateApplied = null;

    reportProgress(0.66, "正在梳理文档结构", "正在根据全文判断章节层级。");
    const model = buildPdfDocumentModel(pages);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // 第二遍：照结构模型排版，并取出插图。
    for (const entry of pages) {
      const { pageNumber, pageWidth, pageHeight, lines } = entry;
      const page = await pdf.getPage(pageNumber);
      const figures = await pdfImageLayouts(pdfjs, page, pageNumber);
      // 图里画着的短标签（"Golgi"、"50 µm"、"A"）已经随插图一起显示，留着就是重复，
      // 先按「行」丢掉。必须在合并成段之前丢：图注被拆成一行一块时按块判断会把
      // 每一行都当成图内文字，合并成一段之后又整段被吞（Sepers 第 3、4 页丢 800 字）。
      // 判据是「短」：图注每行都是一整句、正文更不用说，四十字以上的行一律保留。
      // 正文口径按本页行高中的中位数算：整页图、图注、页脚都不占多数。
      const bodySize = median(lines.map((line) => line.height)) || 10;
      const keptLines = lines.filter((line) => {
        const text = String(line.text || "").trim();
        const bounds = pdfLayoutBounds([line]);
        if (!bounds) return true;
        const figure = figures.find((item) =>
          figureContainsBlock({ bounds: item.sourceBounds || item.bounds }, { bounds }));
        if (!figure) return true;
        // 图里的标签都很短（"Golgi"、"50 µm"、"A"、"CER"）；正文一行最短也有
        // 四十来字，双栏页也一样。以连字符收尾的是被排版折断的续行（"In-"），
        // 不能按短行丢掉。
        if (text.length < 30 && !/-$/.test(text)) return false;
        // 长一点的图内标签（"Mesoscale processes (~100 to 1000 km)"、"Electric systems
        // dynamics"）按字数认不出来，但字号比正文小一截、行也窄：图注是整幅宽的长行，
        // 不会掉进这条。Science 首页的图形摘要就是被这类标签插进正文的。
        const tinyLabel = line.height <= bodySize * 0.88 &&
          bounds.width < (figure.bounds.width || 1) * 0.55;
        if (tinyLabel) return false;
        // 矢量图的轴标签与图例没有位图可截，只能按行认：
        // 「A Hypertension: …」这种面板字母开头，或一行里三个以上独立数字
        // （"0 10 20 30 40" 的刻度）。两者都不带句末标点——图注带。
        const noStop = !/[.;:!?]$/.test(text);
        if (noStop) {
          const numerals = (text.match(/(?:^|\s)[−-]?\d+(?:\.\d+)?(?=\s|$|%)/g) || []).length;
          const panelMark = /^[A-H]\s+[A-Z][a-z]/.test(text);
          if (panelMark || numerals >= 3) return false;
        }
        return true;
      });
      const textLayout = pdfLinesToLayout(keptLines, pageNumber, model);
      const pageLayout = orderPdfLayoutBlocks(
        textLayout.concat(figures),
        { width: pageWidth, height: pageHeight }
      );
      pageLayout.forEach((block, index) => {
        block.pageWidth = pageWidth;
        block.pageHeight = pageHeight;
        if (["image", "formula"].includes(block.type)) block.assetId = index;
      });
      const pageText = pdfLayoutToMarkdown(pageLayout);
      if (pageText) pageTexts.push(`[[CIZHE_PAGE:${pageNumber}]]\n${pageText}`);
      pdfLayout = pdfLayout.concat(pageLayout);
      reportProgress(
        0.7 + (pageNumber / pdf.numPages) * 0.28,
        `正在整理第 ${pageNumber} / ${pdf.numPages} 页`,
        "长文档可能需要一些时间，请保持页面开启。"
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const text = pageTexts.join("\n\n").trim();
    if (text.length < 80) {
      throw new Error("没有提取到有效文字；扫描版 PDF 暂不支持");
    }
    return {
      text,
      pageCount: pdf.numPages,
      pdfLayout,
      layoutSignature,
      regions: regionMap && countRegions(regionMap) ? regionMap : null,
      skipRegions: countRegions(skipRegions) ? skipRegions : null,
      templateApplied
    };
  }

  function loadMammoth() {
    if (window.mammoth) return Promise.resolve(window.mammoth);
    if (mammothPromise) return mammothPromise;
    mammothPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = MAMMOTH_URL;
      script.async = true;
      script.onload = () => window.mammoth ? resolve(window.mammoth) : reject(new Error("DOCX 引擎加载失败"));
      script.onerror=()=>{script.remove();reject(new Error("无法下载 DOCX 解析组件"));};
      document.head.appendChild(script);
    }).catch(error=>{mammothPromise=null;throw error;});
    return mammothPromise;
  }

  function docxHtmlToText(html) {
    const dom = new DOMParser().parseFromString(html, "text/html");
    const output = [];
    const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();

    for (const node of dom.body.children) {
      const tag = node.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        const text = clean(node.textContent);
        if (text) output.push(`${"#".repeat(Number(tag[1]))} ${text}`);
        continue;
      }
      if (tag === "p") {
        const text = clean(node.textContent);
        if (text) output.push(text);
        continue;
      }
      if (tag === "ul" || tag === "ol") {
        for (const item of node.querySelectorAll(":scope > li")) {
          const text = clean(item.textContent);
          if (text) output.push(`- ${text}`);
        }
        continue;
      }
      if (tag === "blockquote") {
        const text = clean(node.textContent);
        if (text) output.push(`> ${text}`);
        continue;
      }
      if (tag === "pre") {
        const text = node.textContent.trim();
        if (text) output.push(`\`\`\`\n${text}\n\`\`\``);
        continue;
      }
      if (tag === "table") {
        for (const row of node.querySelectorAll("tr")) {
          const cells = [...row.querySelectorAll(":scope > th, :scope > td")]
            .map((cell) => clean(cell.textContent))
            .filter(Boolean);
          if (cells.length) output.push(cells.join(" | "));
        }
        continue;
      }
      const text = clean(node.textContent);
      if (text) output.push(text);
    }
    return output.join("\n\n").trim();
  }

  async function parseDocxFile(file) {
    setImportProgress(0.08, "正在加载 DOCX 引擎", "首次使用需要下载文档解析组件。");
    const mammoth = await loadMammoth();
    setImportProgress(0.38, "正在读取 DOCX", "正在提取标题、段落和表格。");
    const result = await mammoth.convertToHtml({ arrayBuffer: file });
    setImportProgress(0.82, "正在整理阅读段落", "图片和复杂浮动排版暂不显示。");
    const text = docxHtmlToText(result.value);
    if (!text) throw new Error("DOCX 中没有提取到可阅读文字");
    return { text, html: result.value, warnings: result.messages || [] };
  }

  // pdf.js 的报错是英文的（Invalid PDF structure），直接摊给用户等于没说
  function importErrorMessage(error) {
    const raw = String(error?.message || "").trim();
    if (/invalid pdf structure|invalidpdf|missing pdf|bad pdf/i.test(raw)) {
      return "这个 PDF 打不开：文件可能损坏，或者只下载了一半。重试一次，或换一份文件。";
    }
    if (/password/i.test(raw)) {
      return "这个 PDF 有密码保护，需要先解除密码再导入。";
    }
    if (/engine|engine load|pdf 引擎/i.test(raw)) {
      return raw || "PDF 解析组件没加载起来，检查网络后重试。";
    }
    return raw || "无法读取这个文件";
  }

  // 导入没成时把原因和「重试导入」放到用户看得见的地方。
  // 入口可能在文档列表页（那里的进度框是隐藏的），所以没在读文档时退回欢迎页；
  // 正在读文档就不打断，只留提示条。
  function presentImportFailure(title, detail) {
    if (elements.documentView.hidden) {
      showWelcome();
    }
    elements.dropZone.hidden = false;
    setImportProgress(0, title, detail, true);
    elements.importProgress.hidden = false;
    elements.importRetryButton.hidden = !state.lastImportFile;
  }

  async function handleFile(file) {
    if (!file) return;
    const format = detectFormat(file.name, "");
    if (!/\.(txt|md|markdown|pdf|docx)$/i.test(file.name)) {
      showToast("支持 TXT、Markdown、PDF 和 DOCX 文件");
      return;
    }
    if (format === "pdf" && file.size > MAX_PDF_BYTES) {
      showToast("PDF 超过 40 MB，请先压缩或拆分");
      return;
    }
    if (format === "docx" && file.size > MAX_DOCX_BYTES) {
      showToast("DOCX 超过 20 MB，请先压缩或拆分");
      return;
    }
    if (["txt", "md"].includes(format) && file.size > MAX_TEXT_BYTES) {
      showToast("文件超过 1.5 MB，请先拆分后再导入");
      return;
    }
    try {
      elements.dropZone.hidden = true;
      elements.importRetryButton.hidden = true;
      // 解析偶尔会卡住或吐出空文本（30 篇连跑时真遇到过），留着文件才能一键重试
      state.lastImportFile = file;
      const startedAt = Date.now();
      let text = "";
      let sourceFile = null;
      let sourceHtml = "";
      let pdfLayout = [];
      let pageCount = 0;
      let layoutSignature = null;
      let layoutTemplate = null;
      let pdfRegions = null;
      let skipRegions = null;
      if (format === "pdf") {
        // 先算版式指纹，再看有没有同版式修复可套；有就一次解析到位，不做两遍
        const parsed = await parsePdfFile(file, setImportProgress, {
          resolveRegions: async (signature, pages) => {
            const template = await findLayoutTemplate(signature);
            if (!template) return null;
            return {
              regions: templateRegionsFor(template, pages, "layout"),
              skipRegions: templateRegionsFor(template, pages, "skip"),
              template
            };
          }
        });
        text = parsed.text;
        pdfLayout = parsed.pdfLayout || [];
        pageCount = parsed.pageCount || 0;
        sourceFile = file;
        layoutSignature = parsed.layoutSignature || null;
        layoutTemplate = parsed.templateApplied || null;
        pdfRegions = parsed.regions || null;
        skipRegions = parsed.skipRegions || null;
      } else if (format === "docx") {
        const parsed = await parseDocxFile(file);
        text = parsed.text;
        sourceHtml = parsed.html;
      } else {
        setImportProgress(0.3, "正在读取文本", "正在准备阅读段落。");
        text = await file.text();
      }
      // 读出空白就别落文档：否则用户看到一片空白，不知道是扫描件、解析超时还是点错了
      if (!String(text || "").replace(/\s+/g, "")) {
        console.warn("[import] 没有读出文字", {
          file: file.name,
          pages: pageCount,
          blocks: pdfLayout.length,
          ms: Date.now() - startedAt
        });
        presentImportFailure(
          "没有读出文字",
          format === "pdf"
            ? "这篇 PDF 可能是扫描件，或者解析时超时了。点下面「重试导入」再来一次；还是不行就换一份带文本层的 PDF。"
            : "这个文件里没有可读的文字，换一份再试。"
        );
        showToast("没有读出文字，可能是扫描件或解析超时", 5200);
        return;
      }
      const title = file.name.replace(/\.(txt|md|markdown|pdf|docx)$/i, "");
      await openDocumentText({
        title,
        text,
        format,
        sourceFile,
        sourceHtml,
        pdfLayout,
        pdfRegions,
        skipRegions,
        layoutSignature,
        layoutTemplate
      });
      showToast("文档已导入");
      hideImportProgress(350);
    } catch (error) {
      const message = importErrorMessage(error);
      presentImportFailure("导入失败", message);
      showToast(message, 5000);
    } finally {
      if (!elements.documentView.hidden) {
        elements.dropZone.hidden = false;
      }
    }
  }

  async function openPastedText() {
    const text = elements.pasteInput.value.trim();
    if (!text) {
      elements.pasteInput.focus();
      showToast("先粘贴一段英文文本");
      return;
    }
    await openDocumentText({
      title: elements.documentTitleInput.value.trim() || "未命名文章",
      text,
      format: detectFormat("", text)
    });
    elements.pasteInput.value = "";
    elements.documentTitleInput.value = "";
  }

  function todayKey() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function recordReadingActivity(docId) {
    const activity = loadJson(READING_ACTIVITY_KEY, {});
    const key = todayKey();
    const day = activity[key] && typeof activity[key] === "object" ? activity[key] : {};
    const docIds = new Set(Array.isArray(day.docIds) ? day.docIds : []);
    docIds.add(docId);
    activity[key] = { docIds: [...docIds] };
    const recentKeys = Object.keys(activity).sort().slice(-90);
    const trimmed = Object.fromEntries(recentKeys.map((date) => [date, activity[date]]));
    localStorage.setItem(READING_ACTIVITY_KEY, JSON.stringify(trimmed));
    notifySync("prefs");
  }

  function showReaderWorkspace() {
    elements.libraryView.hidden = true;
    elements.readerLayout.hidden = false;
  }

  function setLeftPanelVisible(visible) {
    state.leftPanelVisible = visible;
    const overlayMode = window.matchMedia("(max-width: 1199px)").matches;
    elements.readerLayout.classList.toggle("is-left-hidden", !visible);
    elements.outlinePanel.classList.toggle("is-open", visible && overlayMode);
    updateReaderMaximized();
  }

  function toggleLeftPanel() {
    if (window.matchMedia("(max-width: 1199px)").matches) {
      const opening = !elements.outlinePanel.classList.contains("is-open");
      setLeftPanelVisible(opening);
      return;
    }
    setLeftPanelVisible(!state.leftPanelVisible);
  }

  function setRightPanelVisible(visible) {
    state.rightPanelVisible = visible;
    const overlayMode = window.matchMedia("(max-width: 980px)").matches;
    elements.readerLayout.classList.toggle("is-right-hidden", !visible);
    elements.lookupPanel.classList.toggle("is-open", visible && overlayMode);
    updateReaderMaximized();
  }

  function updateReaderMaximized() {
    elements.readerLayout.classList.toggle(
      "is-maximized",
      !state.leftPanelVisible && !state.rightPanelVisible
    );
  }

  function clampPanelWidth(side, width) {
    const viewportWidth = window.innerWidth;
    if (side === "left") {
      const max = Math.min(420, Math.max(180, viewportWidth - state.settings.rightPanelWidth - 440));
      return Math.round(Math.min(max, Math.max(180, width)));
    }
    const leftWidth = state.leftPanelVisible && viewportWidth >= 1200
      ? state.settings.leftPanelWidth
      : 0;
    const max = Math.min(560, Math.max(280, viewportWidth - leftWidth - 440));
    return Math.round(Math.min(max, Math.max(280, width)));
  }

  function setPanelWidth(side, width, persist = false) {
    const value = clampPanelWidth(side, width);
    if (side === "left") state.settings.leftPanelWidth = value;
    else state.settings.rightPanelWidth = value;
    document.documentElement.style.setProperty(
      side === "left" ? "--left-panel-width" : "--right-panel-width",
      `${value}px`
    );
    if (persist) saveReaderSettings();
  }

  function startPanelResize(side, event) {
    if (window.matchMedia("(max-width: 980px)").matches) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = side === "left"
      ? state.settings.leftPanelWidth
      : state.settings.rightPanelWidth;
    document.body.classList.add("is-resizing-panels");

    const onMove = (moveEvent) => {
      const delta = moveEvent.clientX - startX;
      setPanelWidth(side, side === "left" ? startWidth + delta : startWidth - delta);
    };
    const onUp = () => {
      document.body.classList.remove("is-resizing-panels");
      saveReaderSettings();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  async function showLibraryView() {
    await flushProgress();
    dropProgress();
    if (state.translationAbort) state.translationAbort.abort();
    if (state.qaAbort) state.qaAbort.abort();
    if (state.summaryAbort) state.summaryAbort.abort();
    state.translationRunning = false;
    state.qaStreaming = false;
    state.summaryRunning = false;
    ui("practiceRecent").hidden=true;
    document.documentElement.classList.remove("is-pdf-split");
    elements.readerLayout.hidden = true;
    elements.libraryView.hidden = false;
    elements.documentTitle.textContent = "阅读文档库";
    elements.lookupPanel.classList.remove("is-open");
    elements.outlinePanel.classList.remove("is-open");
    window.scrollTo({ top: 0 });
    await renderLibrary();
  }

  function getWordLibraryStats() {
    try {
      const words=lib.snapshot.words;
      if (!Array.isArray(words)) return { total: 0, known: 0 };
      return {
        total: words.filter((word) => word.status !== "deleted").length,
        known: words.filter((word) => word.status === "known").length
      };
    } catch {
      return { total: 0, known: 0 };
    }
  }

  async function renderLibrary() {
    let documents = [];
    let annotations = [];
    let summaries = [];
    try {
      [documents, annotations, summaries] = await Promise.all([
        listDocuments(),
        getAllAnnotations(),
        getAllSummaries()
      ]);
    } catch {
      // Keep the library usable even when one aggregate query fails.
    }
    const annotationCounts = new Map();
    for (const annotation of annotations) {
      annotationCounts.set(annotation.docId, (annotationCounts.get(annotation.docId) || 0) + 1);
    }
    const summaryDocIds = new Set(summaries.map((summary) => summary.docId));
    state.libraryDocuments = documents.map((document) => ({
      ...document,
      wordCount: countWords(document.text),
      annotationCount: annotationCounts.get(document.id) || 0,
      hasSummary: summaryDocIds.has(document.id),
      progress: Math.max(0, Math.min(1, Number(document.progress || 0)))
    })).sort((a, b) =>
      (b.lastOpenedAt || b.updatedAt) - (a.lastOpenedAt || a.updatedAt)
    );

    const empty=state.libraryDocuments.length===0;
    elements.libraryView.classList.toggle("is-empty",empty);
    if(empty) {elements.librarySearchInput.value="";state.libraryQuery="";}
    const totalWords = state.libraryDocuments.reduce((sum, document) => sum + document.wordCount, 0);
    const averageProgress = state.libraryDocuments.length
      ? state.libraryDocuments.reduce((sum, document) => sum + document.progress, 0) / state.libraryDocuments.length
      : 0;
    const activity = loadJson(READING_ACTIVITY_KEY, {});
    const today = activity[todayKey()];
    const wordStats = getWordLibraryStats();
    elements.libraryDocumentCount.textContent = state.libraryDocuments.length.toLocaleString("zh-CN");
    elements.libraryWordCount.textContent = totalWords.toLocaleString("en-US");
    elements.libraryProgress.textContent = `${Math.round(averageProgress * 100)}%`;
    elements.libraryAnnotationCount.textContent = annotations.length.toLocaleString("zh-CN");
    elements.libraryTodayCount.textContent = String(new Set(today?.docIds || []).size);
    elements.libraryVocabularySummary.textContent = `生词库 ${wordStats.total} 个 · 已掌握 ${wordStats.known} 个`;
    renderLibraryDocuments();
  }

  function renderLibraryDocuments() {
    const query = state.libraryQuery.trim().toLowerCase();
    const documents = query
      ? state.libraryDocuments.filter((document) => document.title.toLowerCase().includes(query))
      : state.libraryDocuments;
    elements.libraryDocumentGrid.innerHTML = documents.map((document) => {
      const progress = Math.round(document.progress * 100);
      const date = new Intl.DateTimeFormat("zh-CN", {
        month: "short",
        day: "numeric"
      }).format(new Date(document.lastOpenedAt || document.updatedAt));
      return `
        <article class="library-document-card" data-library-doc="${escapeHtml(document.id)}">
          <div class="library-card-top">
            <span class="format-badge">${formatLabel(document.format)}</span>
            <div class="library-card-menu">
              <button type="button" data-rename-library-doc="${escapeHtml(document.id)}">重命名</button>
              <button type="button" data-delete-library-doc="${escapeHtml(document.id)}">删除</button>
            </div>
          </div>
          <h3>${escapeHtml(document.title)}</h3>
          <div class="library-card-meta">
            <span>${document.wordCount.toLocaleString("en-US")} words</span>
            <span>${document.annotationCount} 条批注</span>
            <span>${document.hasSummary ? "已有 AI 概览" : "暂无概览"}</span>
          </div>
          <div class="library-card-progress">
            <div class="library-card-progress-heading">
              <span>阅读进度</span>
              <strong>${progress}%</strong>
            </div>
            <div class="library-progress-track"><span style="width:${progress}%"></span></div>
          </div>
          <div class="library-card-actions">
            <span>最近阅读 ${date}</span>
            <button class="library-continue-button" type="button" data-open-library-doc="${escapeHtml(document.id)}">继续阅读</button>
          </div>
        </article>
      `;
    }).join("");
    elements.libraryEmpty.hidden = documents.length > 0 || Boolean(query);
    elements.libraryEmpty.querySelector(".primary-button").hidden = Boolean(query);
    if (query && !documents.length) {
      elements.libraryEmpty.hidden = false;
      elements.libraryEmpty.querySelector("h2").textContent = "没有匹配的文档";
      elements.libraryEmpty.querySelector("p").textContent = "换一个标题关键词试试。";
    } else {
      elements.libraryEmpty.querySelector("h2").textContent = "手边只有一段英文？";
      elements.libraryEmpty.querySelector("p").textContent = "粘贴一段原文就能开始。阅读进度和批注会保存在这台设备上。";
    }
  }

  async function openLibraryDocument(docId) {
    try {
      const doc = await getDocument(docId);
      if (!doc) throw new Error();
      await showDocument(doc);
    } catch {
      showToast("无法打开这篇文档");
    }
  }

  async function deleteLibraryDocument(docId) {
    const doc = state.libraryDocuments.find((document) => document.id === docId);
    if (!doc || !window.confirm(`删除“${doc.title}”及其批注、译文和问答记录？`)) return;
    await deleteDocumentCascade(docId).catch(() => {});
    dropOutlineModelCache(docId);
    if (localStorage.getItem(LAST_DOCUMENT_KEY) === docId) {
      localStorage.removeItem(LAST_DOCUMENT_KEY);
    }
    if (state.document?.id === docId) {
      state.document = null;
      elements.documentTitle.textContent = "阅读文档库";
    }
    showToast("文档已删除");
    await renderLibrary();
  }

  async function renameLibraryDocument(docId) {
    const doc = await getDocument(docId);
    if (!doc) return;
    const title = window.prompt("输入新的文档标题", doc.title);
    if (!title?.trim() || title.trim() === doc.title) return;
    doc.title = title.trim();
    doc.updatedAt = Date.now();
    await saveDocument(doc);
    if (state.document?.id === docId) {
      state.document.title = doc.title;
      elements.documentTitle.textContent = doc.title;
      elements.articleTitle.textContent = doc.title;
    }
    showToast("文档已重命名");
    await renderLibrary();
  }

  function setDataStatus(message, type = "") {
    elements.dataStatus.textContent = message;
    elements.dataStatus.classList.toggle("is-success", type === "success");
    elements.dataStatus.classList.toggle("is-error", type === "error");
  }

  async function collectBackupData() {
    await flushProgress();
    const tx=lib.db.transaction([...backupStores.map(s=>s[0]),lib.BOOK,lib.PREFS]);
    const [documents,documentFilesRaw,translations,qaMessages,annotations,summaries,book,activity]=await Promise.all([
      ...backupStores.map(s=>lib.valueOf(tx.objectStore(s[0]).getAll())),
      lib.valueOf(tx.objectStore(lib.BOOK).get("words")),
      lib.valueOf(tx.objectStore(lib.PREFS).get(READING_ACTIVITY_KEY))
    ]);
    const words=lib.parseList(book.words);
    const documentFiles = await Promise.all(documentFilesRaw.map(async (file) => ({
      docId: file.docId,
      format: file.format,
      fileName: file.fileName,
      mimeType: file.mimeType,
      dataUrl: file.blob ? await blobToDataUrl(file.blob) : ""
    })));
    return {
      format: "cizhe-full-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        documents,
        documentFiles,
        translations,
        qaMessages,
        annotations,
        summaries,
        words,
        readingActivity: JSON.parse(activity || "{}")
      }
    };
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function renderDataStats() {
    await lib.refresh();
    const [documents, translations, annotations, summaries] = await Promise.all([
      getAllRecords(DOCUMENT_STORE),
      getAllRecords(TRANSLATION_STORE),
      getAllRecords(ANNOTATION_STORE),
      getAllRecords(SUMMARY_STORE)
    ]);
    const wordStats = getWordLibraryStats();
    elements.dataDocumentCount.textContent = documents.length;
    elements.dataWordCount.textContent = wordStats.total;
    elements.dataAnnotationCount.textContent = annotations.length;
    elements.dataTranslationCount.textContent = translations.length;
    void summaries;
  }

  async function openDataManagement() {
    setDataStatus(lib.account?"只备份当前账号在本机的内容。恢复的资料会在联网时参与同步。":"备份本机访客数据。登录后可在账号空间手动导入这份备份。");
    await renderDataStats().catch(() => {});
    await showRestoreOption().catch(()=>{});
    elements.dataDialog.showModal();
  }

  // 旧版 JSON 仍可单独恢复。超过单文件上限时，整组文件先校验齐全才开始事务。
  const backupLimit=100*1024*1024;
  const safetyKey="beforeReplace.v1";
  const backupFields=["documents","documentFiles","translations","qaMessages","annotations","summaries","words","readingActivity"];
  const backupLinks=new Set();
  const fileJson=data=>new Blob([JSON.stringify(data)],{type:"application/json;charset=utf-8"});
  function clearBackupLinks(){
    for(const url of backupLinks) URL.revokeObjectURL(url);
    backupLinks.clear();
    ui("backupParts").replaceChildren();
    ui("backupParts").hidden=true;
  }
  function makeBackupFiles(backup){
    const chunks=[];
    const add=(key,rows)=>{
      const meta=fileJson({key,rows});
      if(meta.size<=backupLimit-2048){chunks.push(meta);return;}
      if(!Array.isArray(rows) || rows.length<=1) throw new Error("单条数据过大，无法生成可恢复的备份。原资料未改动，请保留原文件。");
      const mid=Math.ceil(rows.length/2);
      add(key,rows.slice(0,mid));add(key,rows.slice(mid));
    };
    // 先按字段分组，避免一次拼出包含全部 PDF 原件的超大字符串。
    for(const key of backupFields){
      if(key==="documentFiles" && backup.data[key].length){
        for(const file of backup.data[key]) add(key,[file]);
      }else add(key,backup.data[key]);
    }
    if(chunks.reduce((sum,b)=>sum+b.size,0)<=backupLimit-2048) return [fileJson(backup)];
    const bins=[];let bin=[],bytes=0;
    for(const blob of chunks){
      if(bytes+blob.size+bin.length+2048>backupLimit){bins.push(bin);bin=[];bytes=0;}
      bin.push(blob);bytes+=blob.size;
    }
    if(bin.length) bins.push(bin);
    const set=lib.uid();
    return bins.map((group,index)=>{
      const head=JSON.stringify({format:"cizhe-full-part",version:1,exportedAt:backup.exportedAt,set,part:index+1,total:bins.length});
      const body=[head.slice(0,-1)+',"chunks":['];
      group.forEach((chunk,i)=>{if(i) body.push(",");body.push(chunk);});
      return new Blob([...body,"]}"],{type:"application/json;charset=utf-8"});
    });
  }
  async function parseBackupFiles(files){
    if(files.some(file=>file.size>backupLimit)) throw new Error("单个文件超过 100 MB。请从新版重新导出分卷。");
    const parts=new Map();
    let id="",exportedAt="";
    for(const file of files){
      const json=JSON.parse((await file.text()).replace(/^\uFEFF/,""));
      if(files.length===1 && json?.format==="cizhe-full-backup") return json;
      if(json?.format!=="cizhe-full-part" || json.version!==1 || !json.set || !Array.isArray(json.chunks)){
        throw new Error("请只选一份完整备份，或同时选择同一组的所有分卷。");
      }
      if(!id){id=json.set;exportedAt=json.exportedAt;}
      if(json.set!==id || !Number.isInteger(json.part) || json.part<1 || json.part>files.length || json.total!==files.length ||
         parts.has(json.part) || json.exportedAt!==exportedAt) throw new Error("分卷不完整或来自不同备份。请同时选中同一组的全部文件。");
      parts.set(json.part,json.chunks);
    }
    const data={};
    for(let i=1;i<=parts.size;i++){
      for(const {key,rows} of parts.get(i)){
        if(!backupFields.includes(key)) throw new Error("无法识别备份中的数据类型。");
        if(key==="readingActivity"){
          if(!rows || typeof rows!=="object" || Array.isArray(rows) || data[key]) throw new Error("阅读记录不完整。");
          data[key]=rows;
        }else{
          if(!Array.isArray(rows)) throw new Error("分卷内容不完整。");
          data[key] ||= [];
          for(const row of rows) data[key].push(row);
        }
      }
    }
    if(backupFields.some(k=>!Object.hasOwn(data,k))) throw new Error("分卷内缺少数据，未改动本机资料。");
    return {format:"cizhe-full-backup",version:1,exportedAt,data};
  }
  async function exportFullBackup(){
    elements.exportFullBackupButton.disabled=true;
    clearBackupLinks();
    setDataStatus("正在整理本机数据…");
    try{
      const backup=await collectBackupData();
      const parts=makeBackupFiles(backup);
      const day=backup.exportedAt.slice(0,19).replace(/[T:]/g,"-");
      const box=ui("backupParts");
      for(const [index,blob] of parts.entries()){
        const url=URL.createObjectURL(blob);
        const link=document.createElement("a");
        link.href=url;
        link.download="遮词完整备份-"+day+(parts.length>1?"-分卷"+(index+1)+"共"+parts.length:"")+".json";
        link.textContent="下载第 "+(index+1)+" 份  ·  "+(blob.size/1048576).toFixed(1)+" MB";
        box.append(link);
        if(parts.length===1){
          link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
        }else backupLinks.add(url);
      }
      if(parts.length>1){
        const tip=document.createElement("p");
        tip.textContent="资料较多，已分成 "+parts.length+" 份。请逐一下载，恢复时一次选中全部文件。";
        box.prepend(tip);box.hidden=false;box.scrollIntoView({block:"nearest"});
        setDataStatus("请下载并保留全部 "+parts.length+" 份。关闭此窗口后可以重新生成。");
      }else{
        setDataStatus("已生成完整备份，请在下载目录中确认文件。未包含 API 密钥。","success");
        showToast("完整备份已导出");
      }
    }catch(error){setDataStatus(error.message || "备份导出失败","error");}
    finally{elements.exportFullBackupButton.disabled=false;}
  }
  async function showRestoreOption(){
    const tx=lib.db.transaction(lib.PREFS);
    const exists=await lib.valueOf(tx.objectStore(lib.PREFS).getKey(safetyKey));
    ui("lastReplacement").hidden=!exists;
  }
  function bindBackupOptions(){
    elements.dataDialog.addEventListener("close",clearBackupLinks);
    ui("discardRollback").addEventListener("click",async()=>{
      if(!window.confirm("删除这台设备上替换前的数据副本？当前词库和文档不受影响。"))return;
      try{
        const tx=lib.db.transaction(lib.PREFS,"readwrite"),done=lib.settle(tx);
        tx.objectStore(lib.PREFS).delete(safetyKey);
        await done;
        ui("lastReplacement").hidden=true;
        setDataStatus("已删除替换前的副本。");
      }catch{setDataStatus("未能删除副本，请重试。","error");}
    });
    ui("rollbackReplace").addEventListener("click",async()=>{
      const btn=ui("rollbackReplace");
      if(btn.disabled) return;
      btn.disabled=true;
      try{
        const copy=await lib.valueOf(lib.db.transaction(lib.PREFS).objectStore(lib.PREFS).get(safetyKey));
        if(!copy) throw new Error("未找到该副本，请重新打开备份窗口。");
        const message="恢复到 "+new Date(copy.at).toLocaleString("zh-CN")+" 的本机资料？共 "+copy.data.documents.length+" 篇文档、"+copy.data.words.length+" 个词。当前资料会成为新的恢复副本。"+(lib.account?"账号同步可能再次合并云端数据。":"");
        if(!window.confirm(message)) return;
        await flushProgress();
        await restoreAll(copy.data,"replace");
        dropProgress();state.document=null;state.libraryQuery="";elements.librarySearchInput.value="";
        elements.dataDialog.close();
        await showLibraryView();
        showToast("已恢复替换前的本机资料");
      }catch(error){setDataStatus(error.message || "恢复失败，请重试。","error");}
      finally{btn.disabled=false;}
    });
  }

  function mergeReadingActivity(current, incoming) {
    const merged = { ...(current || {}) };
    for (const [date, day] of Object.entries(incoming || {})) {
      const docIds = new Set([
        ...(Array.isArray(merged[date]?.docIds) ? merged[date].docIds : []),
        ...(Array.isArray(day?.docIds) ? day.docIds : [])
      ]);
      merged[date] = { docIds: [...docIds] };
    }
    const keys = Object.keys(merged).sort().slice(-90);
    return Object.fromEntries(keys.map((key) => [key, merged[key]]));
  }

  const backupStores=[
    [DOCUMENT_STORE,"id",doc=>Math.max(Number(doc.updatedAt)||0,Number(doc.lastOpenedAt)||0),"doc-content"],
    [DOCUMENT_FILES_STORE,"docId",()=>1,"doc-file"],
    [TRANSLATION_STORE,"key",r=>Number(r.updatedAt||0),"translation"],
    [QA_MESSAGES_STORE,"id",r=>Number(r.createdAt||0),"qa"],
    [ANNOTATION_STORE,"id",r=>Number(r.updatedAt||r.createdAt||0),"annotation"],
    [SUMMARY_STORE,"key",r=>Number(r.createdAt||0),"summary"]
  ];
  async function restoreAll(incoming,mode) {
    lib.parseList(incoming.words);
    const ids=incoming.words.map(w=>w.id).filter(Boolean);
    if(new Set(ids).size!==ids.length) throw new Error("备份中有重复的词卡标识，已取消导入。");
    if(incoming.words.some(w=>w.contexts && (!Array.isArray(w.contexts) || w.contexts.some(c=>!c || typeof c.text!=="string")))) throw new Error("词卡中的原句记录不完整，未改动本机数据。");
    for(const [store,key] of backupStores) {
      if(!Array.isArray(incoming[store]) || incoming[store].some(r=>typeof r?.[key]!=="string" || !r[key].trim())) throw new Error(`备份中的 ${store} 缺少标识。未更改本机数据。`);
      if(new Set(incoming[store].map(r=>r[key])).size!==incoming[store].length) throw new Error("备份中存在重复记录，请检查文件。");
    }
    if(incoming.documents.some(d=>typeof d.text!=="string")) throw new Error("备份中有文档缺少正文。");
    const prefs=new Map(), replace=mode==="replace";
    let count=0;
    const {record}=await lib.change((current,tx)=>{
      const reading=tx.objectStore(lib.PREFS);
      const prior=replace?{at:Date.now(),data:{words:current}}:null;
      const journal=tx.objectStore(lib.LOG);
      if(replace) journal.clear();
      const changes=[{kind:"prefs",payload:{}}];
      const activity=reading.get(READING_ACTIVITY_KEY);
      activity.onsuccess=()=>{
        let prev={};
        try{prev=JSON.parse(activity.result || "{}");} catch {}
        if(prior) prior.data.readingActivity=prev;
        const value=JSON.stringify(mergeReadingActivity(replace ? {}:prev,incoming.readingActivity));
        reading.put(value,READING_ACTIVITY_KEY);
        prefs.set(READING_ACTIVITY_KEY,value);
      };
      let done=0;
      const acceptedDocs=new Set();
      for(const [name,id,stamp,kind] of backupStores) {
        const store=tx.objectStore(name);
        const request=store.getAll();
        request.onsuccess=()=>{
          if(prior) prior.data[name]=request.result;
          const old=replace ? [] : request.result;
          const existing=new Map(old.map(r=>[r[id],r]));
          if(replace) store.clear();
          for(const row of incoming[name]){
            const previous=existing.get(row[id]);
            if(previous && (stamp(previous)>stamp(row) || name===DOCUMENT_FILES_STORE && !acceptedDocs.has(row.docId))) continue;
            store.put(row);
            existing.set(row[id],row);
            if(name===DOCUMENT_STORE) acceptedDocs.add(row.id);
            const isDoc=kind.startsWith("doc-");
            changes.push(isDoc ? {kind,payload:{docId:row[id]}}:{kind:"record",payload:{type:kind,id:row[id],docId:row.docId}});
          }
          if(name===DOCUMENT_STORE){
            count=existing.size;
            const first=[...existing.values()].sort((a,b)=>(b.lastOpenedAt||b.updatedAt)-(a.lastOpenedAt||a.updatedAt))[0]?.id || null;
            prefs.set(LAST_DOCUMENT_KEY,first);
            reading.put(first,LAST_DOCUMENT_KEY);
          }
          if(++done===backupStores.length){
            if(prior && (current.length || backupStores.some(([k])=>prior.data[k].length) || Object.keys(prior.data.readingActivity || {}).length)){
              // 与替换处于同一事务。空间不足或任一表失败时，新旧资料整体回滚。
              reading.put(prior,safetyKey);
            }
            if(lib.account) journal.add({batch:changes});
          }
        };
      }
      return {words:lib.merge(replace ? []:current,incoming.words)};
    },{origin:"restore",stores:[...backupStores.map(s=>s[0]),lib.PREFS,lib.LOG],notify:{reset:true}});
    lib.setReadingPrefs(prefs);
    window.CizheReaderSync?.reloadQueue(replace);
    return {count,words:record.words};
  }

  async function importFullBackup(input) {
    const files=Array.from(input || []);
    if(!files.length || elements.importFullBackupButton.disabled)return;
    const mode = document.querySelector('[name="dataImportMode"]:checked')?.value || "merge";
    elements.importFullBackupButton.disabled=true;
    setDataStatus("正在检查备份…");
    try {
      const parsed=await parseBackupFiles(files);
      if (parsed?.format !== "cizhe-full-backup" || parsed?.version !== 1 || !parsed?.data) {
        throw new Error("不是有效的遮词完整备份文件");
      }
      const incoming = parsed.data;
      const arrays = ["documents", "translations", "qaMessages", "annotations", "summaries", "words"];
      for (const field of arrays) {
        if (!Array.isArray(incoming[field])) throw new Error(`备份缺少 ${field} 数据`);
      }
      if(incoming.documentFiles && (!Array.isArray(incoming.documentFiles) || incoming.documentFiles.some(f=>!f?.docId || !/^data:[^,]*;base64,/i.test(f.dataUrl || "")))) throw new Error("文档附件不完整，已取消恢复。");
      const incomingDocumentFiles = await Promise.all(
        (Array.isArray(incoming.documentFiles) ? incoming.documentFiles : [])
          .filter((record) => record?.docId && record?.dataUrl)
          .map(async (record) => ({
            docId: record.docId,
            format: record.format,
            fileName: record.fileName,
            mimeType: record.mimeType || "application/octet-stream",
            blob: await dataUrlToBlob(record.dataUrl)
          }))
      );

      if(mode==="replace"){
        const message="将用 "+incoming.documents.length+" 篇文档、"+incoming.words.length+" 个词替换本机资料。会在当前空间保留最近一次替换前的副本，空间不足将取消。"+(lib.account?"账号资料还会参与同步。":"")+"确认替换？";
        if(!window.confirm(message)){setDataStatus("已取消替换，原有资料未变。");return;}
      }
      setDataStatus("正在写入本机数据…");
      await flushProgress();
      const {words,count}=await restoreAll({...incoming,documentFiles:incomingDocumentFiles},mode);
      dropProgress();
      state.document = null;
      state.libraryQuery = "";
      elements.librarySearchInput.value = "";
      await renderDataStats();
      setDataStatus(
        `${mode === "merge" ? "合并" : "恢复"}完成：${count} 篇文档、${words.length} 个生词。`,
        "success"
      );
      showToast("完整备份已导入");
      elements.dataDialog.close();
      await showLibraryView();
    } catch (error) {
      const cause=error.name==="QuotaExceededError"?"本机可用空间不足。请先释放设备空间，保留原浏览器数据。":error.message;
      setDataStatus(cause || "没有完成恢复，请检查备份后重试。", "error");
    } finally {
      elements.importFullBackupButton.disabled=false;
      elements.fullBackupInput.value = "";
    }
  }

  async function dataUrlToBlob(dataUrl) {
    const response = await fetch(dataUrl);
    return response.blob();
  }

  function updateSelectionToolbar(event) {
    window.setTimeout(() => {
      const selection = window.getSelection();
      const text = selection?.toString().replace(/\s+/g, " ").trim() || "";
      if (!selection || selection.isCollapsed || !text || !selection.rangeCount) {
        elements.selectionToolbar.hidden = true;
        return;
      }
      const selectionRoot = getVisibleOriginalRoot();
      // 译文侧划词不弹查词条（中文查词没有意义）：反过来把原文滚过去、标出对应句子，
      // 这才是「在译文里看到一句、想知道原文怎么写」时真正需要的动作。
      if (selectionInTranslationPane(selection) || !selectionRoot.contains(selection.anchorNode)) {
        elements.selectionToolbar.hidden = true;
        const side = translationSideAnchor(selection);
        if (side?.blockId) scheduleSourceLocate(side);
        return;
      }
      if (text.length > 800 || !/[A-Za-z]/.test(text)) {
        elements.selectionToolbar.hidden = true;
        return;
      }

      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      let block = (range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement)?.closest("[data-block-id]");
      let blockId = block?.dataset.blockId || "";
      let context = block?.textContent?.trim() || text;
      if (!blockId && state.document?.format === "pdf") {
        const surface = (range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement)?.closest(".pdf-page-surface");
        const hit = surface
          ? pdfBlockAtPoint(
              surface,
              rect.left + rect.width / 2,
              rect.top + rect.height / 2
            )
          : null;
        const pdfBlock = hit
          ? state.blocks.find((item) => item.blockId === hit.dataset.pdfBlockId)
          : null;
        if (pdfBlock) {
          blockId = pdfBlock.blockId;
          context = pdfBlock.text;
        }
      }
      if (block) {
        const prefixRange = document.createRange();
        prefixRange.selectNodeContents(block);
        prefixRange.setEnd(range.startContainer, range.startOffset);
        const start = prefixRange.toString().length;
        state.pendingAnnotationSelection = {
          blockId: block.dataset.blockId,
          text,
          start,
          end: start + range.toString().length,
          context: block.textContent.trim()
        };
      } else {
        state.pendingAnnotationSelection = null;
      }
      const leading=block ? block.textContent.length-block.textContent.trimStart().length : 0;
      const selectionText=range.toString();
      const offset=(state.pendingAnnotationSelection?.start || 0)-leading+selectionText.length-selectionText.trimStart().length;
      state.selected={term:text,context,blockId,offset:Math.max(0,offset)};
      // 对照模式下选中一句话，直接把另一侧滚到对应位置；只选一两个词是查词，不跳。
      if (blockId) scheduleAutoLocate(blockId, text);
      // 长选区拿去查词没有意义：同一个按钮改成「从这段挑词」，一次抓一把生词。
      const passage = selectionLooksLikePassage(text) && Boolean(blockId);
      ui("savePhrase").hidden=!passage || text.length>180;
      const lookupLabel = elements.lookupSelectionButton.querySelector(".selection-label");
      if (lookupLabel) lookupLabel.textContent = passage ? "从这段挑词" : "查这个词组";
      elements.lookupSelectionButton.hidden = false;
      elements.askSelectionButton.hidden = false;
      elements.translateSelectionButton.hidden =
        !blockId || text.length > 120 || state.settings.translationMode === "original";
      elements.selectionToolbar.hidden = false;
      const toolbarWidth = elements.selectionToolbar.offsetWidth || 320;
      const top = Math.max(76, rect.top - 50);
      const left = Math.min(
        window.innerWidth - toolbarWidth - 10,
        Math.max(10, rect.left + rect.width / 2 - toolbarWidth / 2)
      );
      elements.selectionToolbar.style.top = `${top}px`;
      elements.selectionToolbar.style.left = `${left}px`;
    }, event.type === "touchend" ? 120 : 10);
  }

  // ---------- 框选排版：在原页上画框，框的先后就是正文顺序 ----------
  function cloneRegionMap(source) {
    const out = {};
    for (const [page, list] of Object.entries(source || {})) {
      if (!Array.isArray(list) || !list.length) continue;
      out[page] = list.map((region) => ({
        id: region.id || makeId(),
        x: Number(region.x) || 0,
        y: Number(region.y) || 0,
        width: Math.max(1, Number(region.width) || 0),
        height: Math.max(1, Number(region.height) || 0)
      }));
    }
    return out;
  }

  function regionListFor(map, page) {
    return map?.[page] || map?.[String(page)] || [];
  }

  // 编辑器有两种用法：重排正文（画实线框）和标记不翻（画虚线框），各存一份
  function activeRegionMap(draft) {
    if (!draft) return {};
    return draft.mode === "skip" ? draft.skipRegions : draft.regions;
  }

  function countRegions(map) {
    return Object.values(map || {})
      .reduce((total, list) => total + (Array.isArray(list) ? list.length : 0), 0);
  }

  function firstRegionPage(map) {
    return Object.keys(map || {})
      .filter((page) => regionListFor(map, page).length)
      .map(Number)
      .filter((page) => Number.isFinite(page))
      .sort((left, right) => left - right)[0] || 0;
  }

  // ---------- 不翻：框住的表格、公式、参考文献不送翻译 ----------
  // 框和块的边界都用 PDF 点（左下角原点），所以不需要再换算；
  // 块有没有被框住，看「中心点落在框里」或者「大半个块压在框里」，
  // 后者是为了跨栏的长段落只框住一部分时也能生效。
  function skipBlockIds(blocks, map) {
    const ids = new Set();
    if (!countRegions(map)) return ids;
    for (const block of blocks) {
      const bounds = block.pdfLayout?.bounds;
      if (!bounds) continue;
      const boxes = regionListFor(map, block.pdfLayout.page);
      if (!boxes.length) continue;
      for (const box of boxes) {
        const left = Math.max(box.x, bounds.x);
        const right = Math.min(box.x + box.width, bounds.x + bounds.width);
        const bottom = Math.max(box.y, bounds.y);
        const top = Math.min(box.y + box.height, bounds.y + bounds.height);
        if (right <= left || top <= bottom) continue;
        const centerX = bounds.x + bounds.width / 2;
        const centerY = bounds.y + bounds.height / 2;
        const centered = centerX > box.x && centerX < box.x + box.width &&
          centerY > box.y && centerY < box.y + box.height;
        const overlap = ((right - left) * (top - bottom)) /
          Math.max(1, bounds.width * bounds.height);
        if (centered || overlap >= 0.34) {
          ids.add(block.blockId);
          break;
        }
      }
    }
    return ids;
  }

  function isNoTranslateBlock(block) {
    return Boolean(block) && state.skipBlockIds.has(block.blockId);
  }

  // 只有「本来会送去翻译」的段落才算一段不翻：图片块也会落在框里，但它本来就不翻
  function countSkippedTranslatable(ids) {
    return state.blocks.filter(
      (block) => ids.has(block.blockId) && isTranslatableBlock(block)
    ).length;
  }

  function refreshSkipBlockIds() {
    state.skipBlockIds = skipBlockIds(state.blocks, state.document?.skipRegions);
    return state.skipBlockIds.size;
  }

  function syncRegionButtonLabel() {
    const record = state.document;
    if (!record || record.format !== "pdf") {
      elements.regionButton.textContent = "框选排版";
      return;
    }
    const parts = [];
    if (countRegions(record.pdfRegions || {})) parts.push("已重排");
    if (countRegions(record.skipRegions || {})) {
      parts.push(`不翻 ${state.skipBlockIds.size} 段`);
    }
    elements.regionButton.textContent = parts.length
      ? `框选排版 · ${parts.join(" · ")}`
      : "框选排版";
  }

  // 框选之后，一页里只有框内的行进入正文，顺序就是框的先后。
  // 一块内容只归第一个命中它的框，重叠的框不会把同一行抄两遍。
  function applyPdfRegions(lines, regions) {
    if (!regions?.length) return lines;
    const consumed = new Set();
    const ordered = [];
    for (const region of regions) {
      const left = region.x;
      const right = region.x + region.width;
      const bottom = region.y;
      const top = region.y + region.height;
      const inside = [];
      for (const line of lines) {
        if (consumed.has(line)) continue;
        const span = pdfLineSpan(line);
        const centerX = (span.left + span.right) / 2;
        const centerY = line.y + line.height * 0.3;
        if (centerX < left || centerX > right || centerY < bottom || centerY > top) continue;
        inside.push(line);
        consumed.add(line);
      }
      ordered.push(...orderPdfRegionLines(inside));
    }
    return ordered;
  }

  // 框内如果还分栏（比如把整块正文框在一起），仍按栏走；但不再剔除页边和首页模板，
  // 因为框选本身就是用户明确说「这些我要」。
  function orderPdfRegionLines(lines) {
    if (lines.length < 4) return [...lines].sort((a, b) => b.y - a.y || a.x - b.x);
    const ordered = [];
    for (const segment of splitPdfSegments(lines)) {
      ordered.push(...orderPdfSegment(segment, detectPdfGutters(segment)));
    }
    return ordered;
  }

  function regionAnchorPage() {
    const total = state.pdfDocument?.numPages || 1;
    const anchor = state.blocks.find(
      (block) => block.blockId === state.pdfReadingAnchor?.blockId
    );
    const page = Number(anchor?.pdfLayout?.page) || 1;
    return Math.min(total, Math.max(1, page));
  }

  async function openRegionEditor() {
    if (!state.document) return;
    if (state.document.format !== "pdf") {
      showToast("框选排版只用于 PDF");
      return;
    }
    if (state.translationRunning) {
      showToast("等这一轮翻译结束再框选，不然译文会对不上");
      return;
    }
    const pdf = await ensurePdfDocument();
    if (!pdf) {
      showToast("没有找到原始 PDF 文件，请重新导入这份文档", 5000);
      return;
    }
    const layoutBoxes = countRegions(state.document.pdfRegions || {});
    const skipBoxes = countRegions(state.document.skipRegions || {});
    // 只用过「不翻」的人再进来，直接停在上次那套框上
    const mode = skipBoxes && !layoutBoxes ? "skip" : "layout";
    // 重开时阅读位置可能已经滚到别页，框却留在原来那页；
    // 当前页没有框时先跳到第一个有框的页，免得看起来像「标记丢了」
    const anchor = regionAnchorPage();
    const boxed = firstRegionPage(mode === "skip" ? state.document.skipRegions : state.document.pdfRegions);
    const page = !regionListFor(mode === "skip" ? state.document.skipRegions : state.document.pdfRegions, anchor)
      ? boxed || anchor
      : anchor;
    state.regionDraft = {
      page: Math.min(pdf.numPages, Math.max(1, page)),
      pages: pdf.numPages,
      mode,
      regions: cloneRegionMap(state.document.pdfRegions),
      skipRegions: cloneRegionMap(state.document.skipRegions),
      viewport: null,
      pageWidth: 0,
      pageHeight: 0
    };
    state.regionSelectedId = null;
    state.regionDrawing = null;
    elements.regionEditor.hidden = false;
    elements.regionButton.classList.add("is-selected");
    document.body.classList.add("is-region-editing");
    await renderRegionPage();
  }

  function closeRegionEditor() {
    state.regionDraft = null;
    state.regionDrawing = null;
    state.regionSelectedId = null;
    elements.regionOverlay.replaceChildren();
    elements.regionEditor.hidden = true;
    elements.regionButton.classList.remove("is-selected");
    document.body.classList.remove("is-region-editing");
  }

  async function renderRegionPage() {
    const draft = state.regionDraft;
    if (!draft || !state.pdfDocument) return;
    const token = (state.regionPageRender += 1);
    const page = await state.pdfDocument.getPage(draft.page);
    if (token !== state.regionPageRender) return;
    const base = page.getViewport({ scale: 1 });
    // 手机上布局视口有时比可视区宽，别让画布跟着撑出去
    const available = Math.min(elements.regionStage.clientWidth, window.innerWidth);
    const stageWidth = Math.max(260, available - 36);
    const scale = Math.min(2.4, stageWidth / base.width);
    const viewport = page.getViewport({ scale });
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const canvas = elements.regionCanvas;
    canvas.width = Math.floor(viewport.width * ratio);
    canvas.height = Math.floor(viewport.height * ratio);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    elements.regionCanvasWrap.style.width = `${viewport.width}px`;
    elements.regionCanvasWrap.style.height = `${viewport.height}px`;
    const context = canvas.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    await page.render({
      canvasContext: context,
      viewport,
      transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0]
    }).promise;
    if (token !== state.regionPageRender) return;
    draft.viewport = viewport;
    draft.pageWidth = base.width;
    draft.pageHeight = base.height;
    renderRegionOverlay();
    syncRegionChrome();
  }

  function displayRectFor(region, viewport) {
    const [x1, y1, x2, y2] = viewport.convertToViewportRectangle([
      region.x,
      region.y,
      region.x + region.width,
      region.y + region.height
    ]);
    return {
      left: Math.min(x1, x2),
      top: Math.min(y1, y2),
      width: Math.max(1, Math.abs(x2 - x1)),
      height: Math.max(1, Math.abs(y2 - y1))
    };
  }

  function renderRegionOverlay() {
    const draft = state.regionDraft;
    if (!draft?.viewport) return;
    const fragment = document.createDocumentFragment();
    const isSkip = draft.mode === "skip";
    regionListFor(activeRegionMap(draft), draft.page).forEach((region, index) => {
      const rect = displayRectFor(region, draft.viewport);
      const box = document.createElement("div");
      box.className = "region-box";
      if (isSkip) box.classList.add("is-skip");
      box.dataset.regionId = region.id;
      box.style.left = `${rect.left}px`;
      box.style.top = `${rect.top}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;
      if (region.id === state.regionSelectedId) box.classList.add("is-selected");
      const badge = document.createElement("span");
      badge.className = "region-badge";
      badge.textContent = isSkip ? "不" : String(index + 1);
      box.appendChild(badge);
      fragment.appendChild(box);
    });
    elements.regionOverlay.replaceChildren(fragment);
  }

  function renderRegionDraftBox() {
    const draw = state.regionDrawing;
    let node = elements.regionOverlay.querySelector(".region-draft");
    if (!draw) {
      node?.remove();
      return;
    }
    if (!node) {
      node = document.createElement("div");
      node.className = "region-draft";
      elements.regionOverlay.appendChild(node);
    }
    node.style.left = `${draw.left}px`;
    node.style.top = `${draw.top}px`;
    node.style.width = `${Math.max(1, draw.width)}px`;
    node.style.height = `${Math.max(1, draw.height)}px`;
  }

  function syncRegionChrome() {
    const draft = state.regionDraft;
    if (!draft) return;
    const isSkip = draft.mode === "skip";
    elements.regionPageLabel.textContent = `第 ${draft.page} / ${draft.pages} 页`;
    elements.regionPrevButton.disabled = draft.page <= 1;
    elements.regionNextButton.disabled = draft.page >= draft.pages;
    elements.regionMode?.querySelectorAll("[data-region-mode]").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.regionMode === draft.mode);
    });
    elements.regionHint.textContent = isSkip
      ? "把表格、公式、参考文献框起来：这些段落不送去翻译，原文照常显示，旧译文保留但不显示。"
      : "在原页上拖出矩形，拖的先后就是正文顺序；框外的内容不会进入正文。";
    const map = activeRegionMap(draft);
    const list = regionListFor(map, draft.page);
    if (isSkip) {
      const marked = countSkippedTranslatable(skipBlockIds(state.blocks, draft.skipRegions));
      elements.regionCount.textContent =
        `本页 ${list.length} 个框 · 全篇 ${countRegions(draft.skipRegions)} 个 · 标了 ${marked} 段`;
    } else {
      elements.regionCount.textContent =
        `本页 ${list.length} 个框 · 全篇 ${countRegions(draft.regions)} 个`;
    }
    const selectedIndex = list.findIndex((region) => region.id === state.regionSelectedId);
    elements.regionSelection.hidden = selectedIndex < 0;
    if (selectedIndex >= 0) {
      elements.regionSelectionLabel.textContent = isSkip
        ? `第 ${selectedIndex + 1} 个不翻框`
        : `第 ${selectedIndex + 1} 框`;
      elements.regionSelection.querySelector('[data-region-action="up"]').disabled = selectedIndex === 0;
      elements.regionSelection.querySelector('[data-region-action="down"]').disabled =
        selectedIndex === list.length - 1;
    }
    elements.regionApplyButton.disabled = state.regionBusy;
    elements.regionApplyButton.textContent = isSkip ? "保存标记" : "应用并重排";
    elements.regionResetButton.textContent = isSkip ? "清除全部不翻" : "还原自动排版";
    elements.regionResetButton.disabled = state.regionBusy ||
      (isSkip
        ? countRegions(draft.skipRegions) === 0
        : (countRegions(draft.regions) === 0 &&
          countRegions(state.document?.pdfRegions || {}) === 0));
  }

  // 切到「标记不翻」时不重排正文，只是换一套框，所以不用重解析 PDF
  function setRegionMode(mode) {
    const draft = state.regionDraft;
    if (!draft || !["layout", "skip"].includes(mode)) return;
    if (draft.mode === mode) return;
    draft.mode = mode;
    state.regionSelectedId = null;
    renderRegionOverlay();
    syncRegionChrome();
  }

  function regionPointFromEvent(event) {
    const rect = elements.regionOverlay.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function handleRegionPointerDown(event) {
    if (!state.regionDraft || state.regionBusy) return;
    const box = event.target.closest(".region-box");
    if (box) {
      state.regionSelectedId = box.dataset.regionId;
      renderRegionOverlay();
      syncRegionChrome();
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const point = regionPointFromEvent(event);
    state.regionSelectedId = null;
    state.regionDrawing = {
      startX: point.x,
      startY: point.y,
      left: point.x,
      top: point.y,
      width: 0,
      height: 0
    };
    elements.regionOverlay.setPointerCapture?.(event.pointerId);
    elements.regionOverlay.classList.add("is-drawing");
    renderRegionDraftBox();
    event.preventDefault();
  }

  function handleRegionPointerMove(event) {
    const draw = state.regionDrawing;
    if (!draw) return;
    const point = regionPointFromEvent(event);
    draw.left = Math.min(draw.startX, point.x);
    draw.top = Math.min(draw.startY, point.y);
    draw.width = Math.abs(point.x - draw.startX);
    draw.height = Math.abs(point.y - draw.startY);
    renderRegionDraftBox();
  }

  function handleRegionPointerUp() {
    const draw = state.regionDrawing;
    if (!draw) return;
    state.regionDrawing = null;
    elements.regionOverlay.classList.remove("is-drawing");
    renderRegionDraftBox();
    const draft = state.regionDraft;
    if (!draft?.viewport || draw.width < 12 || draw.height < 12) return;
    const [ax, ay] = draft.viewport.convertToPdfPoint(draw.left, draw.top);
    const [bx, by] = draft.viewport.convertToPdfPoint(
      draw.left + draw.width,
      draw.top + draw.height
    );
    const region = {
      id: makeId(),
      x: Math.min(ax, bx),
      y: Math.min(ay, by),
      width: Math.abs(bx - ax),
      height: Math.abs(by - ay)
    };
    const map = activeRegionMap(draft);
    map[draft.page] = [...regionListFor(map, draft.page), region];
    state.regionSelectedId = region.id;
    renderRegionOverlay();
    syncRegionChrome();
  }

  function moveSelectedRegion(direction) {
    const draft = state.regionDraft;
    if (!draft) return;
    const map = activeRegionMap(draft);
    const list = [...regionListFor(map, draft.page)];
    const index = list.findIndex((region) => region.id === state.regionSelectedId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    map[draft.page] = list;
    renderRegionOverlay();
    syncRegionChrome();
  }

  function deleteSelectedRegion() {
    const draft = state.regionDraft;
    if (!draft) return;
    const map = activeRegionMap(draft);
    map[draft.page] = regionListFor(map, draft.page)
      .filter((region) => region.id !== state.regionSelectedId);
    state.regionSelectedId = null;
    renderRegionOverlay();
    syncRegionChrome();
  }

  async function gotoRegionPage(page) {
    const draft = state.regionDraft;
    if (!draft) return;
    const next = Math.min(draft.pages, Math.max(1, page));
    if (next === draft.page) return;
    draft.page = next;
    state.regionSelectedId = null;
    elements.regionOverlay.replaceChildren();
    await renderRegionPage();
  }

  async function applyRegionLayout(regions) {
    if (state.regionBusy) return;
    state.regionBusy = true;
    try {
      const ok = await reparsePdfDocument(regions);
      // 用户亲手框出来的顺序，就是这套版式以后该有的样子：记下来，下一篇同版式直接用
      if (ok && regions && countRegions(regions)) {
        // 已经从「自动套用」变成「用户自己改过」了，旧提示不再准确
        if (state.document?.layoutTemplate) {
          const cleaned = { ...state.document };
          delete cleaned.layoutTemplate;
          state.document = cleaned;
          await saveDocument(cleaned).catch(() => {});
        }
        const template = await rememberLayoutTemplate(state.document).catch(() => null);
        if (template) {
          showToast(`框选已保存，并记成「${template.label}」；同版式 PDF 导入时会自动套用`, 5600);
          renderLayoutTemplateNote();
        }
      }
    } finally {
      state.regionBusy = false;
      if (state.regionDraft) {
        syncRegionChrome();
      }
    }
  }

  // 「不翻」只改文档记录，不动正文，所以不用重解析 PDF，点一下就生效
  async function applySkipMarks(map) {
    const record = state.document;
    if (!record) return;
    const clean = cloneRegionMap(map);
    const ids = skipBlockIds(state.blocks, clean);
    const marked = countSkippedTranslatable(ids);
    if (countRegions(clean) && !ids.size) {
      showToast("这些框里没有可翻译的段落，换个位置或画大一点", 4600);
      return;
    }
    if (countRegions(clean) && !marked) {
      showToast("框里只有图片或代码，本来就不翻译，不用再标", 4600);
      return;
    }
    const next = { ...record, updatedAt: Date.now() };
    if (countRegions(clean)) next.skipRegions = clean;
    else delete next.skipRegions;
    await saveDocument(next);
    state.document = next;
    state.skipBlockIds = ids;
    renderTranslations();
    syncTranslationControls();
    syncRegionButtonLabel();
    let template = null;
    if (countRegions(clean)) {
      template = await rememberLayoutTemplate(next).catch(() => null);
    }
    showToast(marked
      ? `已标记 ${marked} 段不翻译${template ? `，并记成「${template.label}」` : ""}`
      : "已取消全部不翻标记", template ? 5200 : 3200);
  }

  // 自动套用之后在正文上方留一条提示：用户得知道这篇的正文被谁重排过，
  // 以及后悔时从哪儿退回去（撤销只影响这一篇，不删保存的版式）。
  function renderLayoutTemplateNote() {
    const record = state.document;
    const info = record?.layoutTemplate;
    const layoutBoxes = countRegions(record?.pdfRegions || {});
    const skipBoxes = countRegions(record?.skipRegions || {});
    const show = Boolean(info && !info.dismissed && record?.format === "pdf" && (layoutBoxes || skipBoxes));
    elements.layoutTemplateNote.hidden = !show;
    if (!show) return;
    const parts = [];
    if (layoutBoxes) parts.push(`重排 ${layoutBoxes} 框`);
    if (skipBoxes) parts.push(`不翻 ${skipBoxes} 框`);
    elements.layoutTemplateNoteText.textContent =
      `${info.label} · 已自动套用${parts.length ? `（${parts.join("、")}）` : ""}`;
  }

  function templateBoxCount(part) {
    if (!part) return 0;
    const repeat = Array.isArray(part.repeat) ? part.repeat.length : 0;
    const pages = Object.values(part.pages || {})
      .reduce((total, list) => total + (Array.isArray(list) ? list.length : 0), 0);
    return repeat + pages;
  }

  async function renderLayoutTemplates() {
    if (!elements.layoutTemplateList) return;
    const templates = await listLayoutTemplates();
    elements.layoutTemplateEmpty.hidden = templates.length > 0;
    elements.layoutTemplateList.replaceChildren();
    for (const template of templates) {
      const row = document.createElement("div");
      row.className = "layout-template-row";
      const main = document.createElement("div");
      main.className = "layout-template-main";
      const title = document.createElement("strong");
      title.textContent = template.label || "未命名版式";
      const meta = document.createElement("span");
      const layoutCount = templateBoxCount(template.layout);
      const skipCount = templateBoxCount(template.skip);
      const pieces = [
        `来源 ${Number(template.docCount) || (template.sources || []).length || 1} 篇`,
        layoutCount ? `重排 ${layoutCount} 框` : "",
        skipCount ? `不翻 ${skipCount} 框` : "",
        template.auto === false ? "自动套用已关" : "自动套用已开"
      ].filter(Boolean);
      meta.textContent = pieces.join(" · ");
      main.append(title, meta);
      const actions = document.createElement("div");
      actions.className = "layout-template-actions";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "small-text-button";
      toggle.textContent = template.auto === false ? "开启自动" : "关闭自动";
      toggle.addEventListener("click", async () => {
        const next = { ...template, auto: template.auto === false, updatedAt: Date.now() };
        await saveLayoutTemplateRecord(next);
        await renderLayoutTemplates();
        showToast(next.auto ? "这篇版式会继续自动套用" : "已关掉自动套用，之后导入同版式 PDF 不再自动用");
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "small-text-button danger-button";
      remove.textContent = "删除";
      remove.addEventListener("click", async () => {
        if (!window.confirm(`删除「${template.label || "未命名版式"}」这套修复？已经套用过的文档不受影响。`)) return;
        await deleteLayoutTemplateRecord(template.id);
        await renderLayoutTemplates();
        showToast("已删除这套版式修复");
      });
      actions.append(toggle, remove);
      row.append(main, actions);
      elements.layoutTemplateList.append(row);
    }
  }

  function syncSurgeryBar() {
    if (!elements.surgeryBar) return;
    const on = state.surgery && Boolean(state.document);
    elements.surgeryBar.hidden = !on;
    if (!on) return;
    const count = state.blocks.filter(isSurgeryBlock).length;
    elements.surgeryHint.textContent = !count
      ? "这篇文档没有可切的段落。"
      : state.document.format === "pdf"
        ? "点段落里的一个词：从它前面切开，或把这一句提成标题；也可以合并、上移下移。重新解析 PDF 会按原文件覆盖这些改动。"
        : "点段落里的一个词：从它前面切开，或把这一句提成标题；也可以合并、上移下移。译文会跟着段落走。";
    elements.surgeryRestoreButton.hidden = !state.document.textBackup;
  }

  function setSurgeryMode(enabled) {
    if (!state.document) return;
    const next = Boolean(enabled);
    if (next === state.surgery) return;
    state.surgery = next;
    elements.documentView.classList.toggle("is-surgery", next);
    elements.surgeryButton.classList.toggle("is-selected", next);
    closeSurgeryMenu();
    if (next) {
      // 手术不替用户换对照方式：切开后 renderTranslations 会重建左右两栏，
      // 译文照样能对着看。只在「原文」模式下提醒一句去哪儿看译文。
      if (state.settings.translationMode === "original") {
        showToast("切开的段落会立刻重排；想看译文有没有跟上，点「上下对照」或「左右对照」", 4600);
      }
    }
    syncSurgeryBar();
  }

  function closeSurgeryMenu() {
    state.surgeryTarget = null;
    if (elements.surgeryMenu) elements.surgeryMenu.hidden = true;
    elements.documentBlocks.querySelectorAll(".is-surgery-word")
      .forEach((word) => word.classList.remove("is-surgery-word"));
  }

  // 块的正文字符偏移：渲染时每个词被包成按钮，但文本节点拼起来仍然等于 block.text
  function wordOffsetInBlock(blockElement, word) {
    let total = 0;
    const walker = document.createTreeWalker(blockElement, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (word.contains(node)) return total;
      total += node.nodeValue.length;
    }
    return -1;
  }

  function positionSurgeryMenu(word) {
    const rect = word.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      elements.surgeryMenu.hidden = true;
      return;
    }
    elements.surgeryMenu.hidden = false;
    const width = elements.surgeryMenu.offsetWidth || 210;
    const height = elements.surgeryMenu.offsetHeight || 150;
    const left = Math.max(
      10,
      Math.min(window.innerWidth - width - 10, rect.left + rect.width / 2 - width / 2)
    );
    let top = rect.bottom + 8;
    if (top + height > window.innerHeight - 10) top = Math.max(10, rect.top - height - 8);
    elements.surgeryMenu.style.left = `${left}px`;
    elements.surgeryMenu.style.top = `${top}px`;
  }

  function openSurgeryMenu(word, block, cut) {
    const index = block.index;
    const canSplit = cut > 0 && cut < block.text.length && isSurgeryBlock(block);
    const canMerge = isSurgeryBlock(block) && isSurgeryBlock(state.blocks[index - 1]);
    const canUp = canMerge;
    const canDown = isSurgeryBlock(block) && isSurgeryBlock(state.blocks[index + 1]);
    const promote = promoteCandidate(block, cut);
    const trimmed = promote ? promote.title.replace(/[.。]$/, "") : "";
    elements.surgeryMenu.querySelectorAll("[data-surgery-action]").forEach((button) => {
      const action = button.dataset.surgeryAction;
      button.disabled =
        (action === "split" && !canSplit) ||
        (action === "promote" && !promote) ||
        (action === "merge" && !canMerge) ||
        (action === "up" && !canUp) ||
        (action === "down" && !canDown);
    });
    const kind = block.type === "heading" ? "标题" : block.type === "list" ? "列表项" : "正文";
    elements.surgeryMenuNote.textContent = promote
      ? `${kind} · 第 ${index + 1} 块 ·「${trimmed.length > 24 ? `${trimmed.slice(0, 24)}…` : trimmed}」`
      : `${kind} · 第 ${index + 1} 块`;
    elements.documentBlocks.querySelectorAll(".is-surgery-word")
      .forEach((item) => item.classList.remove("is-surgery-word"));
    word.classList.add("is-surgery-word");
    state.surgeryTarget = { blockId: block.blockId, index, cut };
    positionSurgeryMenu(word);
  }

  async function performSurgery(action) {
    const target = state.surgeryTarget;
    if (!target || !state.document || state.surgeryBusy) return;
    if (state.translationRunning) {
      showToast("正在翻译，先停止或等这一批跑完再切");
      return;
    }
    const docId = state.document.id;
    const text = normalizeDocText(state.document.text);
    const { blocks } = parseBlocksDetailed(text, docId);
    const index = blocks.findIndex((block) => block.blockId === target.blockId);
    if (index < 0) {
      closeSurgeryMenu();
      showToast("这一段已经变了，重新点一个位置");
      return;
    }
    const block = blocks[index];

    if (action === "split") {
      const result = splitBlockText(text, blocks, index, target.cut);
      if (!result) {
        showToast("这个位置切不开，换一个词试试");
        return;
      }
      const nextBlocks = parseBlocks(result.text, docId);
      if (nextBlocks.length !== blocks.length + 1) {
        showToast("这一段没能切开，位置可能不合适");
        return;
      }
      const entry = getCachedTranslationEntry(block);
      const seeds = [];
      let partial = false;
      if (entry?.text) {
        const split = buildSplitTranslation(
          entry,
          block.text,
          target.cut,
          nextBlocks[index].text,
          nextBlocks[index + 1].text
        );
        if (split?.[0]) seeds.push({ blockIndex: index, entry: split[0] });
        if (split?.[1]) seeds.push({ blockIndex: index + 1, entry: split[1] });
        partial = seeds.some(({ entry: item }) => item.partial);
      }
      await commitSurgery(
        { text: result.text, focusIndex: index, seeds },
        partial ? "已切成两段，切口在句子中间" : "已切成两段"
      );
      return;
    }

    if (action === "promote") {
      const result = promoteBlockText(text, blocks, index, target.cut);
      if (!result) {
        showToast("这里提不出标题：换个起始词，或这一句太长", 4600);
        return;
      }
      const nextBlocks = parseBlocks(result.text, docId);
      if (nextBlocks.length !== blocks.length + result.texts.length - 1) {
        showToast("这一句没能提成标题，位置可能不合适");
        return;
      }
      const titleIndex = index + (result.before ? 1 : 0);
      const entry = getCachedTranslationEntry(block);
      const seeds = [];
      let partial = false;
      if (entry?.text) {
        const sliced = buildSlicedTranslation(entry, block.text, result.cuts, result.texts);
        sliced?.forEach((item, offset) => {
          if (!item) return;
          if (item.partial) partial = true;
          seeds.push({ blockIndex: index + offset, entry: item });
        });
      }
      await commitSurgery(
        { text: result.text, focusIndex: titleIndex, seeds },
        partial ? "已提成标题，切口落在句子中间，译文可能要补" : "已提成标题"
      );
      return;
    }

    if (action === "merge") {
      const result = mergeBlockText(text, blocks, index);
      if (!result) {
        showToast("这两段中间隔着分页或原图标记，先切分再合并");
        return;
      }
      const nextBlocks = parseBlocks(result.text, docId);
      const mergedIndex = index - 1;
      if (nextBlocks.length !== blocks.length - 1) {
        showToast("这两段合并不了，中间可能有排版标记");
        return;
      }
      const mergedEntry = buildMergedTranslation(
        getCachedTranslationEntry(blocks[index - 1]),
        getCachedTranslationEntry(block),
        nextBlocks[mergedIndex]?.text || result.merged
      );
      const seeds = mergedEntry ? [{ blockIndex: mergedIndex, entry: mergedEntry }] : [];
      await commitSurgery({ text: result.text, focusIndex: mergedIndex, seeds }, "已合并成一段");
      return;
    }

    if (action === "up" || action === "down") {
      const delta = action === "up" ? -1 : 1;
      const result = swapBlockText(text, blocks, index, delta);
      if (!result) {
        showToast("这一动会跨过分页或原图标记，先切开再挪");
        return;
      }
      await commitSurgery(
        { text: result.text, focusIndex: index + delta },
        action === "up" ? "已上移一段" : "已下移一段"
      );
    }
  }

  function confirmRestoreSurgery() {
    if (!state.document?.textBackup) return;
    if (window.confirm("把这篇文档还原成刚解析出来的排版？之后的切分和目录调整都会撤销。")) {
      restoreSurgeryBackup();
    }
  }

  async function restoreSurgeryBackup() {
    const record = state.document;
    if (!record?.textBackup) return;
    const next = { ...record, text: record.textBackup, updatedAt: Date.now() };
    delete next.textBackup;
    const blocks = parseBlocks(next.text, record.id);
    applyPdfBlockLayouts(blocks, next.pdfLayout);
    await migrateTranslationsForBlocks(record.id, blocks);
    await moveAnnotationsToBlocks(blocks);
    state.document = next;
    state.blocks = blocks;
    await saveDocument(next);
    notifySync("doc-content", { docId: record.id });
    refreshSkipBlockIds();
    syncRegionButtonLabel();
    state.translations = new Map();
    renderDocumentBlocks(blocks);
    renderOutline(blocks);
    elements.articleWordCount.textContent =
      `${countWords(next.text).toLocaleString("en-US")} words`;
    await loadCachedTranslations();
    renderTranslations();
    syncTranslationControls();
    renderAnnotations();
    closeSurgeryMenu();
    syncSurgeryBar();
    // 文档回原状了，目录面板的状态提示要重新算：
    // 「模型调过」的标记该消失，没应用的那次结果又该回到手上
    setOutlineNote("");
    syncOutlineModelPanel();
    showToast("已还原成解析出来的原始排版");
  }

  function handleOriginalContentClick(event) {
    if (state.surgery) {
      const word = event.target.closest("[data-term]");
      const blockElement = word?.closest("[data-block-id]");
      const block = blockElement
        ? state.blocks.find((item) => item.blockId === blockElement.dataset.blockId)
        : null;
      if (word && block) {
        const cut = wordOffsetInBlock(blockElement, word);
        if (cut >= 0) {
          openSurgeryMenu(word, block, cut);
          return;
        }
      }
      closeSurgeryMenu();
      return;
    }
    const selectedText = window.getSelection()?.toString().trim();
    if (selectedText) return;
    const annotationMark = event.target.closest("[data-annotation-id]");
    if (annotationMark) {
      const annotation = state.annotations.get(annotationMark.dataset.annotationId);
      if (annotation) openAnnotationDialog(annotation);
      return;
    }
    const word = event.target.closest("[data-term]");
    if (!word) return;
    const block = word.closest("[data-block-id]") ||
      word.closest("p, h1, h2, h3, h4, h5, h6, li, blockquote, td");
    const blockText = block?.textContent?.trim() || "";
    elements.documentView.querySelectorAll(".reader-word.is-active")
      .forEach((item) => item.classList.remove("is-active"));
    word.classList.add("is-active");
    elements.selectionToolbar.hidden = true;
    if (
      state.settings.translationMode === "split" &&
      state.document?.format !== "pdf" &&
      block?.dataset.blockId
    ) {
      focusReaderBlock(block.dataset.blockId);
    }
    lookupPassage(word.dataset.term,blockText,block?.dataset.blockId,beforeWord(block,word));
  }

  function bindEvents() {
    window.addEventListener("resize", () => {
      clearTimeout(state.resizeTimer);
      state.resizeTimer = window.setTimeout(() => {
        if (state.document) renderTranslations();
      }, 140);
    }, { passive: true });
    elements.chooseFileButton.addEventListener("click", () => elements.fileInput.click());
    elements.importRetryButton.addEventListener("click", () => {
      if (!state.lastImportFile) return;
      handleFile(state.lastImportFile);
    });
    elements.fileInput.addEventListener("change", () => {
      handleFile(elements.fileInput.files[0]);
      elements.fileInput.value = "";
    });
    ["dragenter", "dragover"].forEach((name) => {
      elements.dropZone.addEventListener(name, (event) => {
        event.preventDefault();
        elements.dropZone.classList.add("is-dragging");
      });
    });
    ["dragleave", "drop"].forEach((name) => {
      elements.dropZone.addEventListener(name, (event) => {
        event.preventDefault();
        elements.dropZone.classList.remove("is-dragging");
      });
    });
    elements.dropZone.addEventListener("drop", (event) => {
      handleFile(event.dataTransfer.files[0]);
    });
    elements.openPasteButton.addEventListener("click", openPastedText);
    elements.endImportButton.addEventListener("click", showWelcome);
    elements.newDocumentButton.addEventListener("click", () => {
      elements.documentsDialog.close();
      showReaderWorkspace();
      showWelcome();
    });
    elements.libraryImportButton.addEventListener("click", () => {
      showWelcome();
      elements.fileInput.click();
    });
    elements.libraryEmptyImportButton.addEventListener("click",()=>{
      showWelcome();
      elements.pasteInput.focus({preventScroll:true});
      elements.pasteInput.scrollIntoView({block:"center"});
    });
    elements.openDataManagementButton.addEventListener("click", openDataManagement);
    bindBackupOptions();
    elements.exportFullBackupButton.addEventListener("click", exportFullBackup);
    elements.importFullBackupButton.addEventListener("click", () => elements.fullBackupInput.click());
    elements.fullBackupInput.addEventListener("change", () => importFullBackup(elements.fullBackupInput.files));
    elements.librarySearchInput.addEventListener("input", () => {
      state.libraryQuery = elements.librarySearchInput.value;
      renderLibraryDocuments();
    });
    elements.libraryDocumentGrid.addEventListener("click", (event) => {
      const renameButton = event.target.closest("[data-rename-library-doc]");
      if (renameButton) {
        renameLibraryDocument(renameButton.dataset.renameLibraryDoc);
        return;
      }
      const deleteButton = event.target.closest("[data-delete-library-doc]");
      if (deleteButton) {
        deleteLibraryDocument(deleteButton.dataset.deleteLibraryDoc);
        return;
      }
      const card = event.target.closest("[data-library-doc]");
      if (card) openLibraryDocument(card.dataset.libraryDoc);
    });

    elements.documentBlocks.addEventListener("click", handleOriginalContentClick);
    elements.surgeryButton.addEventListener("click", () => setSurgeryMode(!state.surgery));
    elements.surgeryDoneButton.addEventListener("click", () => setSurgeryMode(false));
    elements.surgeryRestoreButton.addEventListener("click", confirmRestoreSurgery);
    elements.outlineModelUndo.addEventListener("click", confirmRestoreSurgery);
    elements.surgeryMenu.addEventListener("click", (event) => {
      const button = event.target.closest("[data-surgery-action]");
      if (!button || button.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      void performSurgery(button.dataset.surgeryAction);
    });
    document.addEventListener("pointerdown", (event) => {
      if (!state.surgeryTarget) return;
      if (elements.surgeryMenu.contains(event.target)) return;
      if (event.target.closest?.("[data-term]")) return;
      closeSurgeryMenu();
    }, true);
    window.addEventListener("scroll", () => {
      // 菜单跟着词走：滚动时重新定位，词滚出视野才收起来
      if (!state.surgeryTarget) return;
      const word = elements.documentBlocks.querySelector(".is-surgery-word");
      if (!word) {
        closeSurgeryMenu();
        return;
      }
      positionSurgeryMenu(word);
    }, { passive: true, capture: true });
    elements.splitOriginalContent.addEventListener("click", handleOriginalContentClick);
    elements.splitTranslationContent.addEventListener("click", handleTranslationClick);
    elements.pdfPairedView.addEventListener("click", (event) => {
      handleTranslationClick(event);
      handlePdfTextClick(event);
    });
    elements.splitTranslationContent.addEventListener("pointerover", handleTranslationSentenceOver);
    elements.pdfPairedView.addEventListener("pointerover", handleTranslationSentenceOver);
    elements.splitTranslationContent.addEventListener("pointerleave", clearLinkedSentence);
    elements.pdfPairedView.addEventListener("pointerleave", clearLinkedSentence);
    elements.splitOriginalContent.addEventListener("scroll", () => syncSplitScroll("source"), { passive: true });
    elements.splitTranslationContent.addEventListener("scroll", () => syncSplitScroll("translation"), { passive: true });

    elements.documentBlocks.addEventListener("mouseup", updateSelectionToolbar);
    elements.documentBlocks.addEventListener("touchend", updateSelectionToolbar);
    elements.splitOriginalContent.addEventListener("mouseup", updateSelectionToolbar);
    elements.splitOriginalContent.addEventListener("touchend", updateSelectionToolbar);
    elements.splitTranslationContent.addEventListener("mouseup", updateSelectionToolbar);
    elements.splitTranslationContent.addEventListener("touchend", updateSelectionToolbar);
    elements.pdfPairedView.addEventListener("mouseup", updateSelectionToolbar);
    elements.pdfPairedView.addEventListener("touchend", updateSelectionToolbar);
    elements.lookupSelectionButton.addEventListener("click", () => {
      if (!state.selected) return;
      if (selectionLooksLikePassage(state.selected.term) && state.selected.blockId) {
        openPickDialog();
        return;
      }
      elements.selectionToolbar.hidden = true;
      window.getSelection()?.removeAllRanges();
      lookupPassage(state.selected.term,state.selected.context,state.selected.blockId,state.selected.offset);
    });
    elements.pickCloseButton.addEventListener("click", closePickDialog);
    elements.pickCancelButton.addEventListener("click", closePickDialog);
    elements.pickAddButton.addEventListener("click", addPickedWords);
    elements.pickList.addEventListener("change", () => {
      syncPickFromDom();
      updatePickStatus();
    });
    elements.pickList.addEventListener("input", () => {
      syncPickFromDom();
    });
    elements.translateSelectionButton.addEventListener("click", () => {
      if (!state.selected?.blockId) return;
      elements.selectionToolbar.hidden = true;
      window.getSelection()?.removeAllRanges();
      locateSelectionTranslation();
    });
    elements.askSelectionButton.addEventListener("click", () => {
      if (!state.selected) return;
      state.qaSelection = {
        text: state.selected.term,
        blockId: state.selected.blockId
      };
      renderQaSelection();
      elements.selectionToolbar.hidden = true;
      window.getSelection()?.removeAllRanges();
      switchReaderPanel("qa", true);
    });
    elements.highlightSelectionButton.addEventListener("click", quickHighlightSelection);
    elements.noteSelectionButton.addEventListener("click", () => {
      if (!state.pendingAnnotationSelection) {
        showToast("先在正文中选中一段文字");
        return;
      }
      openAnnotationDialog();
    });

    elements.lookupSpeakButton?.addEventListener("click", () => {
      const term = state.selected?.term;
      if (!term) return;
      elements.lookupSpeakButton.classList.add("is-speaking");
      window.setTimeout(() => elements.lookupSpeakButton?.classList.remove("is-speaking"), 1200);
      speak(term);
    });
    elements.generateWordButton.addEventListener("click", generateLookup);
    elements.regenerateButton.addEventListener("click", generateLookup);
    elements.addWordButton.addEventListener("click", addLookupWord);
    document.getElementById("returnToReview")?.addEventListener("click",returnToReview);
    for(const field of [elements.resultMeaning,elements.resultExample,elements.resultExampleZh]) field.addEventListener("input",reflectLookup);
    lib.onChange(()=>{
      if(!elements.libraryView.hidden) renderLibrary().catch(()=>{});
      if(state.selected && !elements.wordResult.hidden) reflectLookup();
    });
    elements.closeLookupButton.addEventListener("click", closeLookup);
    elements.lookupSheetHandle.addEventListener("click", closeLookup);

    elements.translationModeControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-translation-mode]");
      if (button) setTranslationMode(button.dataset.translationMode);
    });
    elements.translateDocumentButton.addEventListener("click", translateDocument);
    elements.reparsePdfButton.addEventListener("click", () => reparsePdfDocument());
    elements.regionButton.addEventListener("click", () => {
      if (state.regionDraft) closeRegionEditor();
      else openRegionEditor();
    });
    elements.regionPrevButton.addEventListener("click", () => {
      gotoRegionPage((state.regionDraft?.page || 1) - 1);
    });
    elements.regionNextButton.addEventListener("click", () => {
      gotoRegionPage((state.regionDraft?.page || 1) + 1);
    });
    elements.regionCancelButton.addEventListener("click", closeRegionEditor);
    elements.regionMode?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-region-mode]");
      if (button) setRegionMode(button.dataset.regionMode);
    });
    elements.regionClearButton.addEventListener("click", () => {
      const draft = state.regionDraft;
      if (!draft) return;
      activeRegionMap(draft)[draft.page] = [];
      state.regionSelectedId = null;
      renderRegionOverlay();
      syncRegionChrome();
    });
    elements.regionResetButton.addEventListener("click", () => {
      const draft = state.regionDraft;
      if (!draft) return;
      if (draft.mode === "skip") {
        draft.skipRegions = {};
        state.regionSelectedId = null;
        renderRegionOverlay();
        syncRegionChrome();
        showToast("已清空全部不翻框，点「保存标记」生效", 3600);
        return;
      }
      if (!countRegions(state.document?.pdfRegions || {})) {
        showToast("这篇文档还没有框选记录");
        return;
      }
      closeRegionEditor();
      applyRegionLayout(null);
    });
    elements.regionApplyButton.addEventListener("click", () => {
      const draft = state.regionDraft;
      if (!draft) return;
      if (draft.mode === "skip") {
        const map = cloneRegionMap(draft.skipRegions);
        closeRegionEditor();
        applySkipMarks(map).catch((error) => {
          showToast(error?.message || "标记没保存成功", 4200);
        });
        return;
      }
      const regions = cloneRegionMap(draft.regions);
      if (!countRegions(regions)) {
        showToast("先至少框出一块内容");
        return;
      }
      closeRegionEditor();
      applyRegionLayout(regions);
    });
    elements.regionSelection.addEventListener("click", (event) => {
      const button = event.target.closest("[data-region-action]");
      if (!button) return;
      const action = button.dataset.regionAction;
      if (action === "up") moveSelectedRegion(-1);
      else if (action === "down") moveSelectedRegion(1);
      else if (action === "delete") deleteSelectedRegion();
    });
    elements.regionOverlay.addEventListener("pointerdown", handleRegionPointerDown);
    elements.regionOverlay.addEventListener("pointermove", handleRegionPointerMove);
    elements.regionOverlay.addEventListener("pointerup", handleRegionPointerUp);
    elements.regionOverlay.addEventListener("pointercancel", handleRegionPointerUp);
    elements.layoutTemplatesButton?.addEventListener("click", () => {
      renderLayoutTemplates().catch(() => {});
      elements.layoutTemplatesDialog.showModal();
    });
    elements.layoutTemplateDismissButton?.addEventListener("click", async () => {
      const record = state.document;
      if (!record?.layoutTemplate) return;
      const next = { ...record, layoutTemplate: { ...record.layoutTemplate, dismissed: true } };
      state.document = next;
      renderLayoutTemplateNote();
      await saveDocument(next).catch(() => {});
    });
    elements.layoutTemplateUndoButton?.addEventListener("click", async () => {
      if (!state.document || state.document.format !== "pdf") return;
      if (state.translationRunning) {
        showToast("等这轮翻译结束再撤销，不然译文会对不上");
        return;
      }
      const next = { ...state.document, updatedAt: Date.now() };
      delete next.pdfRegions;
      delete next.skipRegions;
      delete next.layoutTemplate;
      await saveDocument(next);
      state.document = next;
      state.skipBlockIds = new Set();
      renderLayoutTemplateNote();
      await reparsePdfDocument(null);
      renderLayoutTemplateNote();
    });
    window.addEventListener("resize", () => {
      if (!state.regionDraft) return;
      clearTimeout(state.regionResizeTimer);
      state.regionResizeTimer = window.setTimeout(() => {
        if (state.regionDraft && !state.regionDrawing) renderRegionPage();
      }, 240);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && state.regionDraft) {
        closeRegionEditor();
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && state.regionSelectedId) {
        if (document.activeElement?.tagName === "INPUT") return;
        event.preventDefault();
        deleteSelectedRegion();
      }
    });
    elements.stopTranslationButton.addEventListener("click", () => {
      if (state.translationAbort) state.translationAbort.abort();
    });

    elements.qaButton.addEventListener("click", openQaPanel);
    elements.summaryButton.addEventListener("click", () => openSummaryPanel(true));
    elements.searchButton.addEventListener("click", openSearchDialog);
    elements.searchInput.addEventListener("input", () => {
      clearTimeout(state.searchTimer);
      state.searchTimer = window.setTimeout(runDocumentSearch, 120);
    });
    elements.searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        runDocumentSearch();
        elements.searchResults.querySelector("[data-search-block]")?.click();
      }
    });
    elements.searchResults.addEventListener("click", (event) => {
      const result = event.target.closest("[data-search-block]");
      if (result) jumpToSearchResult(result.dataset.searchBlock);
    });
    elements.readerPanelTabs.addEventListener("click", (event) => {
      const button = event.target.closest("[data-reader-panel]");
      if (button) switchReaderPanel(button.dataset.readerPanel);
    });
    elements.qaForm.addEventListener("submit", (event) => {
      event.preventDefault();
      askDocumentQuestion();
    });
    elements.qaInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        askDocumentQuestion();
      }
    });
    elements.stopQaButton.addEventListener("click", () => {
      if (state.qaAbort) state.qaAbort.abort();
    });
    elements.clearQaSelectionButton.addEventListener("click", () => {
      state.qaSelection = null;
      renderQaSelection();
    });
    elements.clearQaHistoryButton.addEventListener("click", async () => {
      if (!state.document || !state.qaMessages.length) return;
      if (!window.confirm("清空这篇文档的全部问答记录？")) return;
      await clearQaMessages(state.document.id).catch(() => {});
      state.qaMessages = [];
      renderQaMessages();
    });
    elements.qaMessages.addEventListener("click", (event) => {
      const citation = event.target.closest("[data-citation-block]");
      if (citation) jumpToCitation(citation.dataset.citationBlock);
    });
    elements.generateSummaryButton.addEventListener("click", generateDocumentSummary);
    elements.stopSummaryButton.addEventListener("click", () => {
      if (state.summaryAbort) state.summaryAbort.abort();
    });
    elements.summaryTerms.addEventListener("click", (event) => {
      const button = event.target.closest("[data-summary-term]");
      if (!button) return;
      addSummaryTerm(button.dataset.summaryTerm, button.dataset.summaryMeaning || "");
    });

    elements.sidebarTabs.addEventListener("click", (event) => {
      const button = event.target.closest("[data-sidebar-tab]");
      if (button) switchSidebarTab(button.dataset.sidebarTab);
    });
    elements.annotationList.addEventListener("click", (event) => {
      const deleteButton = event.target.closest("[data-delete-annotation]");
      if (deleteButton) {
        event.stopPropagation();
        deleteAnnotationById(deleteButton.dataset.deleteAnnotation);
        return;
      }
      const item = event.target.closest("[data-annotation-id]");
      if (!item) return;
      const annotation = state.annotations.get(item.dataset.annotationId);
      if (annotation) jumpToAnnotation(annotation);
    });
    elements.annotationForm.addEventListener("submit", (event) => {
      event.preventDefault();
      saveAnnotationFromDialog().catch((error) => showToast(error.message || "无法保存批注"));
    });
    elements.annotationColors.addEventListener("click", (event) => {
      const button = event.target.closest("[data-annotation-color]");
      if (button) setAnnotationDialogColor(button.dataset.annotationColor);
    });
    elements.deleteAnnotationButton.addEventListener("click", () => {
      if (state.editingAnnotation) deleteAnnotationById(state.editingAnnotation.id);
    });
    elements.exportAnnotationsButton.addEventListener("click", exportAnnotationsMarkdown);

    [elements.openApiFromEmptyButton, elements.configureApiButton].forEach((button) => {
      button.addEventListener("click", openApiDialog);
    });
    elements.apiForm.addEventListener("submit", saveApiSettings);
    elements.testApiButton.addEventListener("click", testApiConnection);
    elements.apiPreset.addEventListener("change", () => {
      const preset = API_PRESETS[elements.apiPreset.value];
      if (preset && elements.apiPreset.value !== "custom") {
        elements.apiBaseUrl.value = preset.baseUrl;
        elements.apiModel.value = preset.model;
      }
      syncApiPresetFields();
    });
    elements.apiKey.addEventListener("input", updateKeyPrefixHint);

    document.querySelectorAll("[data-close-dialog]").forEach((button) => {
      button.addEventListener("click", () => {
        document.querySelector(`#${button.dataset.closeDialog}`)?.close();
      });
    });
    document.querySelectorAll(".app-dialog").forEach((dialog) => {
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
    });

    elements.documentsButton.addEventListener("click", showLibraryView);
    elements.documentLibrary.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-open-doc]");
      if (!button) return;
      const row = button.closest("[data-doc-id]");
      try {
        const doc = await getDocument(row.dataset.docId);
        if (!doc) throw new Error();
        elements.documentsDialog.close();
        await showDocument(doc);
      } catch {
        showToast("无法打开这篇文档");
      }
    });

    elements.outlineButton.addEventListener("click", toggleLeftPanel);
    elements.closeOutlineButton.addEventListener("click", () => {
      setLeftPanelVisible(false);
    });
    elements.leftPanelResizer.addEventListener("pointerdown", (event) => startPanelResize("left", event));
    elements.rightPanelResizer.addEventListener("pointerdown", (event) => startPanelResize("right", event));
    elements.leftPanelResizer.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      setPanelWidth(
        "left",
        state.settings.leftPanelWidth + (event.key === "ArrowRight" ? 12 : -12),
        true
      );
    });
    elements.rightPanelResizer.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      setPanelWidth(
        "right",
        state.settings.rightPanelWidth + (event.key === "ArrowLeft" ? 12 : -12),
        true
      );
    });
    elements.outlineModelButton.addEventListener("click", () => {
      runOutlineModel();
    });
    elements.outlineModelReask.addEventListener("click", () => {
      runOutlineModel({ reuseCache: false });
    });
    elements.outlineFullButton?.addEventListener("click", () => {
      // 跑着的时候这个按钮是「停止」
      if (state.outlineFullRunning) {
        state.outlineFullAbort?.abort();
        return;
      }
      runOutlineFull();
    });
    elements.outlineFullReask?.addEventListener("click", () => {
      runOutlineFull({ reuseCache: false });
    });
    elements.outlineList.addEventListener("click", (event) => {
      const item = event.target.closest("[data-block-id]");
      if (!item) return;
      const block = getVisibleOriginalBlock(item.dataset.blockId);
      if (!block) return;
      block.scrollIntoView({ behavior: "smooth", block: "start" });
      block.classList.remove("block-flash");
      requestAnimationFrame(() => block.classList.add("block-flash"));
      if (window.matchMedia("(max-width: 1199px)").matches) {
        setLeftPanelVisible(false);
      }
    });
    elements.hideRightPanelButton.addEventListener("click", () => setRightPanelVisible(false));

    elements.readingSettingsButton.addEventListener("click", () => {
      elements.readingSettingsDialog.showModal();
    });
    elements.fontSizeRange.addEventListener("input", () => {
      state.settings.fontSize = Number(elements.fontSizeRange.value);
      saveReaderSettings();
      applyReaderSettings();
    });
    elements.lineHeightRange.addEventListener("input", () => {
      state.settings.lineHeight = Number(elements.lineHeightRange.value);
      saveReaderSettings();
      applyReaderSettings();
    });
    elements.contentWidthRange.addEventListener("input", () => {
      state.settings.contentWidth = Number(elements.contentWidthRange.value);
      saveReaderSettings();
      applyReaderSettings();
    });
    elements.autoContentWidth.addEventListener("change", () => {
      state.settings.contentWidthMode = elements.autoContentWidth.checked ? "auto" : "fixed";
      saveReaderSettings();
      applyReaderSettings();
    });
    elements.resetReadingSettingsButton.addEventListener("click", () => {
      state.settings.fontSize = 19;
      state.settings.lineHeight = 1.85;
      state.settings.contentWidth = 720;
      state.settings.contentWidthMode = "auto";
      saveReaderSettings();
      applyReaderSettings();
    });
    elements.themeButton.addEventListener("click", () => {
      state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
      saveReaderSettings();
      applyReaderSettings();
    });

    window.addEventListener("scroll", () => {
      if (state.progressFrame) return;
      state.progressFrame = requestAnimationFrame(() => {
        state.progressFrame = 0;
        updateReadingProgress();
      });
    }, { passive: true });
    document.addEventListener("mousedown", (event) => {
      if (!elements.selectionToolbar.contains(event.target)) {
        elements.selectionToolbar.hidden = true;
      }
    });
    document.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f" && state.document) {
        event.preventDefault();
        openSearchDialog();
      }
    });
  }

  /* ---------------- 跨设备同步的读写桥 ---------------- */

  const SYNC_STORE_KEYS = {
    [DOCUMENT_STORE]: "id",
    [DOCUMENT_FILES_STORE]: "docId",
    [TRANSLATION_STORE]: "key",
    [QA_MESSAGES_STORE]: "id",
    [ANNOTATION_STORE]: "id",
    [SUMMARY_STORE]: "key"
  };

  function rawPut(storeName, record) {
    return openDatabase().then((db) => new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      transaction.objectStore(storeName).put(record);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => reject(transaction.error);
    }));
  }

  function rawDelete(storeName, key) {
    return openDatabase().then((db) => new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      transaction.objectStore(storeName).delete(key);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => reject(transaction.error);
    }));
  }

  function rawDeleteByDoc(storeName, docId) {
    return openDatabase().then((db) => new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      const request = transaction.objectStore(storeName).index("docId").openCursor(IDBKeyRange.only(docId));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        cursor.delete();
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => reject(transaction.error);
    }));
  }

  function rawGetByKeys(storeName, keys) {
    if (!keys.length) return Promise.resolve([]);
    // 注意：不要用 getAll(keys)。Chrome 对"键数组"形式的查询会返回空结果，
    // 这里逐条 get 再在一个事务里聚合，行为稳定。
    return openDatabase().then((db) => new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, "readonly");
      const store = transaction.objectStore(storeName);
      const results = [];
      for (const key of keys) {
        const request = store.get(key);
        request.onsuccess = () => {
          if (request.result !== undefined) results.push(request.result);
        };
      }
      transaction.oncomplete = () => resolve(results);
      transaction.onerror = () => reject(transaction.error);
    }));
  }

  function rawPutMany(storeName, records) {
    if (!records.length) return Promise.resolve(true);
    return openDatabase().then((db) => new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      const store = transaction.objectStore(storeName);
      for (const record of records) store.put(record);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => reject(transaction.error);
    }));
  }

  function bridgeSetApplying(value) {
    state.syncApplying = Boolean(value);
  }

  function bridgeApplySettings(incoming) {
    if (!incoming || typeof incoming !== "object") return;
    state.settings = { ...state.settings, ...incoming };
    saveReaderSettings();
    applyReaderSettings();
  }

  function bridgeReadPrefs() {
    return {
      settings: { ...state.settings },
      readingActivity: loadJson(READING_ACTIVITY_KEY, {}),
      lastDocumentId: localStorage.getItem(LAST_DOCUMENT_KEY) || ""
    };
  }

  function bridgeApplyPrefs(prefs) {
    if (!prefs || typeof prefs !== "object") return;
    if (prefs.settings && typeof prefs.settings === "object") {
      state.settings = { ...state.settings, ...prefs.settings };
      localStorage.setItem(READER_SETTINGS_KEY, JSON.stringify(state.settings));
      applyReaderSettings();
    }
    if (prefs.readingActivity && typeof prefs.readingActivity === "object") {
      localStorage.setItem(READING_ACTIVITY_KEY, JSON.stringify(prefs.readingActivity));
    }
    if (prefs.lastDocumentId && !localStorage.getItem(LAST_DOCUMENT_KEY)) {
      localStorage.setItem(LAST_DOCUMENT_KEY, prefs.lastDocumentId);
    }
  }

  async function bridgeRefresh({ libraryChanged = false, documentIds = [] } = {}) {
    if (libraryChanged && !elements.libraryView.hidden) {
      await renderLibrary().catch(() => {});
    }
    const currentId = state.document?.id;
    if (!currentId || !documentIds.includes(currentId)) return;
    const fresh = await getDocument(currentId).catch(() => null);
    if (!fresh) {
      // 云端已删除当前文档
      state.document = null;
      elements.documentTitle.textContent = "阅读文档库";
      await showLibraryView().catch(() => {});
      return;
    }
    if (state.translationRunning || state.qaStreaming || state.summaryRunning) return;
    await showDocument(fresh).catch(() => {});
  }

  window.CizheReaderBridge = {
    stores: {
      documents: DOCUMENT_STORE,
      documentFiles: DOCUMENT_FILES_STORE,
      translations: TRANSLATION_STORE,
      qaMessages: QA_MESSAGES_STORE,
      annotations: ANNOTATION_STORE,
      summaries: SUMMARY_STORE
    },
    storeKeys: SYNC_STORE_KEYS,
    setApplying: bridgeSetApplying,
    listDocuments,
    getDocument,
    getDocumentFile,
    getAllRecords,
    getTranslations,
    getQaMessages,
    getAnnotations,
    getSummaryRecords,
    putRecord: rawPut,
    putRecords: rawPutMany,
    getByKeys: rawGetByKeys,
    deleteRecord: rawDelete,
    deleteByDoc: rawDeleteByDoc,
    deleteDocumentCascade,
    readPrefs: bridgeReadPrefs,
    applyPrefs: bridgeApplyPrefs,
    applySettings: bridgeApplySettings,
    refresh: bridgeRefresh,
    currentDocumentId: () => state.document?.id || null,
    libraryVisible: () => !elements.libraryView.hidden,
    toast: (message, duration) => showToast(message, duration),
    countWords,
    formatLabel,
    hashText
  };

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  // 阅读器和生词卡同源：在 iOS 上申请持久化存储，Safari 才不会把「七天没访问」
  // 的站点数据整片清空（译文、批注、文档都在这份存储里）。
  function ensurePersistentStorage() {
    try {
      if (!navigator.storage?.persist) return;
      navigator.storage.persisted?.().then((already) => {
        if (!already) navigator.storage.persist().catch(() => {});
      }).catch(() => {});
    } catch {
      /* 不支持就算了 */
    }
  }

  // ---------- 划词翻译（阅读器 v102）：文档里选中英文词/短语 → 就地弹译文 → 一键进生词卡 ----------
  // 触发、定位、浮层都在 vendor/selection-translate.js（和首页同一份内核、同一套样式）；
  // 阅读器只接两件自己的事：上下文与段落定位（sentenceAt / blockId）、写库（newReaderWord + captureWords）。
  const SELECTION_SOURCE_PREFIX = "划词 · ";
  const SELECTION_ONLINE_KEY = "cizhe.consent.mymemory.v1";

  function selectionIgnored(el) {
    if (!el || !el.closest) return true;
    // 只在「原文」里生效：译文栏、查词面板、选区工具条、弹窗、输入框里都不弹
    if (el.closest("#lookupPanel, #selectionToolbar, dialog, [role='dialog'], .cz-tour-card, .cz-tour-blocker,"
      + " input, textarea, select, [contenteditable='true']")) return true;
    let root = null;
    try { root = getVisibleOriginalRoot(); } catch { root = null; }
    return !root || !root.contains(el);
  }

  function selectionBlockContext(range, term) {
    const node = range.commonAncestorContainer;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el) return { context: "", meta: {} };
    const block = el.closest("[data-block-id]");
    let blockId = block?.dataset.blockId || "";
    let blockText = block?.textContent || "";
    let offset = 0;
    if (blockId && block) {
      try {
        const pre = range.cloneRange();
        pre.selectNodeContents(block);
        pre.setEnd(range.startContainer, range.startOffset);
        offset = Math.max(0, pre.toString().length - (blockText.length - blockText.trimStart().length));
      } catch { offset = 0; }
    } else if (state.document?.format === "pdf") {
      // PDF 的文字层不在 DOM 段落里：和 updateSelectionToolbar 一样，按选区落点找段落
      const surface = el.closest(".pdf-page-surface");
      const rect = range.getBoundingClientRect();
      const hit = surface ? pdfBlockAtPoint(surface, rect.left + rect.width / 2, rect.top + rect.height / 2) : null;
      const pdfBlock = hit ? state.blocks.find((item) => item.blockId === hit.dataset.pdfBlockId) : null;
      if (pdfBlock) { blockId = pdfBlock.blockId; blockText = pdfBlock.text || ""; }
    }
    if (!blockId || !blockText) return { context: "", meta: {} };
    const clip = sentenceAt(blockText, term, offset);
    return {
      context: clip.text || "",
      meta: {
        blockId,
        start: Number.isInteger(clip.start) ? clip.start : undefined,
        end: Number.isInteger(clip.end) ? clip.end : undefined,
        quoteAt: Number.isInteger(clip.quoteAt) ? clip.quoteAt : undefined
      }
    };
  }

  function selectionExists(term) {
    const word = wordEntry(term);
    if (!word) return null;
    return { status: word.status === "deleted" ? "deleted" : word.status === "known" ? "known" : "active" };
  }

  // 本机词表优先；用户在首页勾过「允许联网查询」时，查不到再问 MyMemory（只发这个词，不发原句）。
  async function selectionLookup(term) {
    let local = "";
    try { local = (await localWordEntry(term)).meaning || ""; } catch { local = ""; }
    if (local) return { text: local, source: "local" };
    let consent = false;
    try { consent = localStorage.getItem(SELECTION_ONLINE_KEY) === "yes"; } catch { consent = false; }
    if (!consent) return { text: "", limited: false, source: "" };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(term)}&langpair=en%7Czh-CN`;
      const response = await fetch(url, { signal: controller.signal, referrerPolicy: "no-referrer", credentials: "omit" });
      if (response.status === 429) return { text: "", limited: true, source: "limited" };
      if (!response.ok) return { text: "", limited: false, source: "" };
      const data = await response.json();
      if (Number(data?.responseStatus) === 429) return { text: "", limited: true, source: "limited" };
      const translated = String(data?.responseData?.translatedText || "").trim();
      if (!translated || translated.toLowerCase() === term.toLowerCase()) return { text: "", limited: false, source: "" };
      const box = document.createElement("textarea");
      box.innerHTML = translated;
      return { text: box.value.slice(0, 120), limited: false, source: "online" };
    } catch {
      return { text: "", limited: false, source: "" };
    } finally {
      clearTimeout(timer);
    }
  }

  async function addSelectionWord({ term, meaning, context, meta = {} }) {
    const existing = wordEntry(term);
    if (existing && existing.status !== "active") {
      await lib.change((words) => {
        const w = words.find((row) => row.id === existing.id);
        if (!w) throw new Error("该词已移除");
        w.status = "active";
        w.statusChangedAt = w.updatedAt = lib.dateAfter(w);
        if (!w.meaning && meaning) w.meaning = meaning;
        return { words };
      }, { origin: "reader" });
      showToast(`已移回生词卡 · ${term}`);
      return { added: true, restored: true, word: existing };
    }
    const source = `${SELECTION_SOURCE_PREFIX}${state.document?.title || "文档"}`;
    const word = newReaderWord({
      term,
      context: context || "",
      meaning: meaning || "",
      blockId: meta.blockId || "",
      position: Number.isInteger(meta.start) ? { start: meta.start, end: meta.end, quoteAt: meta.quoteAt } : {},
      source
    });
    word.category = "划词";
    const [result] = await captureWords([word]);
    if (!result) return { added: false, reason: "error" };
    if (result.kind === "deleted") return { added: false, reason: "removed", word: result.word };
    if (result.kind === "same") return { added: false, reason: "known", word: result.word };
    const fresh = result.kind === "new";
    showToast(fresh ? `已加入生词卡 · ${term}` : `已补上这句原句 · ${term}`);
    return { added: true, merged: !fresh, word: result.word };
  }

  function installSelectionTranslate() {
    if (!window.CizheSelection) return;
    window.CizheSelection.mount({
      root: document.body,
      source: () => `${SELECTION_SOURCE_PREFIX}${state.document?.title || "文档"}`,
      sourceLabels: { local: "本机词表", online: "联网 · MyMemory" },
      ignore: selectionIgnored,
      missNote() {
        let consent = false;
        try { consent = localStorage.getItem(SELECTION_ONLINE_KEY) === "yes"; } catch { consent = false; }
        return consent
          ? "本机词表没收录，联网也没查到"
          : "本机词表没收录 · 可先收下，稍后在生词卡里补释义";
      },
      locate: selectionBlockContext,
      lookup: selectionLookup,
      exists: selectionExists,
      add: addSelectionWord,
      onOpen() { location.assign(new URL("../?view=study", location.href).href); }
    });
  }

  wireReader();
  applyReaderSettings();
  const apiDeepLink = new URLSearchParams(location.search).get("api") === "1";
  elements.outlineList.innerHTML = `<p class="outline-empty">导入文档后，这里会显示标题目录。</p>`;
  bindEvents();
  installSelectionTranslate();
  syncTranslationControls();
  syncQaControls();
  syncSummaryControls();
  openRequestedPage().catch(()=>showLibraryView());
  if (apiDeepLink) {
    window.setTimeout(openApiDialog, 160);
  }
  registerServiceWorker();
  ensurePersistentStorage();
  // 本地测试脚本靠这个钩子直接摸内部状态；线上域名不挂，免得把内部对象暴露给页面
  if (location.hostname === "127.0.0.1" || location.hostname === "localhost") {
    window.__czDebug = {
      blocks: () => state.blocks,
      candidates: () => outlineCandidates(state.blocks),
      document: () => state.document,
      surgery: (action) => performSurgery(action),
      target: (blockId, cut) => {
        const block = state.blocks.find((item) => item.blockId === blockId);
        if (!block) return null;
        state.surgeryTarget = { blockId, index: block.index, cut };
        return block;
      },
      setSurgery: (on) => setSurgeryMode(on),
      blocksFrom: (text) => parseBlocks(text, state.document?.id || "debug"),
      // 读全文那条通道：测试里能拿到要发的行、批数和指纹，也能直接触发
      fullBlocks: () => outlineFullBlocks(state.blocks),
      fullChunks: () => chunkOutlineBlocks(outlineFullBlocks(state.blocks)).map((chunk) => chunk.length),
      setFullChunkLimit: (chars) => {
        outlineFullChunkLimit = Number(chars) > 0 ? Number(chars) : OUTLINE_FULL_CHUNK_CHARS;
      },
      fullFingerprint: () => outlineFullFingerprint(outlineFullBlocks(state.blocks)),
      fullCache: () => readFullOutline(state.document?.id),
      runFull: (options) => runOutlineFull(options || {}),
      fullRunning: () => state.outlineFullRunning,
      promotePreview: (blockId, cut) => {
        const block = state.blocks.find((item) => item.blockId === blockId);
        return block ? promoteCandidate(block, cut) : null;
      },
      // 同版式修复：测试里直接设一套框（等同用户在编辑器里画），再走真实保存路径
      applyRegions: (regions) => applyRegionLayout(cloneRegionMap(regions)),
      applySkip: (regions) => applySkipMarks(cloneRegionMap(regions)),
      templates: () => listLayoutTemplates(),
      templateFor: (signature) => findLayoutTemplate(signature),
      rememberTemplate: () => rememberLayoutTemplate(state.document),
      signature: () => state.document?.layoutSignature,
      pageSizes: () => normalizedPageSizes(state.document)
    };
  }
}).catch(window.CizheLibrary.problem);
